import { fetchConcursoList, fetchLatestDraw, type Draw, type GameId } from '@loterias/core';
import { getDrawConcursoSet, saveDrawsBatch, setMeta } from '../storage/db';
import { fetchCaixaJson, isElectronApp } from './platform';

export type SyncMode = 'recent' | 'full';

export interface SyncProgress {
  game: GameId;
  mode: SyncMode;
  fetched: number;
  total: number;
  latestConcurso: number;
  status: 'fetching_latest' | 'syncing' | 'done' | 'cancelled' | 'error';
  message?: string;
}

export interface SyncResult {
  fetched: number;
  latestConcurso: number;
  cancelled: boolean;
  usedStaticFallback?: boolean;
  skippedCount?: number;
}

interface StaticChunkInfo {
  start: number;
  end: number;
  count: number;
  file: string;
}

interface StaticGameManifest {
  latestConcurso: number;
  oldestConcurso: number;
  totalDraws: number;
  recentFile: string;
  recentStart: number;
  recentCount: number;
  chunks: StaticChunkInfo[];
}

interface StaticDataManifest {
  version: number;
  generatedAt: string;
  chunkSize: number;
  games: Partial<Record<GameId, StaticGameManifest>>;
}

function getStaticDataBaseUrl(): string {
  const base = import.meta.env.BASE_URL ?? '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}data`;
}

function isSafeRelFile(relFile: string): boolean {
  return (
    typeof relFile === 'string' &&
    relFile.length > 0 &&
    !relFile.startsWith('/') &&
    !relFile.includes('..') &&
    !relFile.includes('\\') &&
    /^[a-z0-9/_-]+\.json$/i.test(relFile)
  );
}

async function fetchStaticManifest(signal?: AbortSignal): Promise<StaticDataManifest | null> {
  if (isElectronApp()) return null;
  try {
    const res = await fetch(`${getStaticDataBaseUrl()}/manifest.json`, {
      cache: 'no-cache',
      signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as StaticDataManifest;
    if (!data || typeof data !== 'object' || !data.games) return null;
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    return null;
  }
}

async function fetchStaticDraws(relFile: string, signal?: AbortSignal): Promise<Draw[] | null> {
  if (!isSafeRelFile(relFile)) return null;
  try {
    const res = await fetch(`${getStaticDataBaseUrl()}/${relFile}`, {
      cache: 'no-cache',
      signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    const data = await res.json();
    return Array.isArray(data) ? (data as Draw[]) : null;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    return null;
  }
}

function countExistingInRange(existing: Set<number>, start: number, end: number): number {
  let count = 0;
  for (const concurso of existing) {
    if (concurso >= start && concurso <= end) count++;
  }
  return count;
}

export async function syncGameDraws(
  game: GameId,
  mode: SyncMode,
  onProgress: (progress: SyncProgress) => void,
  signal?: AbortSignal,
): Promise<SyncResult> {
  onProgress({
    game,
    mode,
    fetched: 0,
    total: 0,
    latestConcurso: 0,
    status: 'fetching_latest',
  });

  const existing = await getDrawConcursoSet(game);
  let staticSaved = 0;
  let staticGame: StaticGameManifest | null = null;

  // Phase 1: Incremental same-origin static dataset sync (zero CORS / zero anti-bot throttling)
  const manifest = await fetchStaticManifest(signal);
  staticGame = manifest?.games?.[game] ?? null;

  if (staticGame) {
    if (mode === 'recent') {
      const haveInRecent = countExistingInRange(
        existing,
        staticGame.recentStart,
        staticGame.latestConcurso,
      );
      if (haveInRecent < staticGame.recentCount && isSafeRelFile(staticGame.recentFile)) {
        const recentDraws = await fetchStaticDraws(staticGame.recentFile, signal);
        if (recentDraws && recentDraws.length > 0) {
          const fresh = recentDraws.filter((d) => !existing.has(d.concurso));
          if (fresh.length > 0) {
            await saveDrawsBatch(fresh);
            for (const d of fresh) existing.add(d.concurso);
            staticSaved += fresh.length;
          }
        }
      }
    } else {
      const neededChunks = (staticGame.chunks ?? []).filter((chunk) => {
        if (!isSafeRelFile(chunk.file)) return false;
        const have = countExistingInRange(existing, chunk.start, chunk.end);
        return have < chunk.count;
      });
      if (neededChunks.length > 0) {
        onProgress({
          game,
          mode,
          fetched: 0,
          total: neededChunks.length,
          latestConcurso: staticGame.latestConcurso,
          status: 'syncing',
        });
        for (let i = 0; i < neededChunks.length; i++) {
          if (signal?.aborted) {
            onProgress({
              game,
              mode,
              fetched: staticSaved,
              total: staticSaved,
              latestConcurso: staticGame.latestConcurso,
              status: 'cancelled',
            });
            return { fetched: staticSaved, latestConcurso: staticGame.latestConcurso, cancelled: true };
          }
          const chunk = neededChunks[i]!;
          const chunkDraws = await fetchStaticDraws(chunk.file, signal);
          if (chunkDraws && chunkDraws.length > 0) {
            const fresh = chunkDraws.filter((d) => !existing.has(d.concurso));
            if (fresh.length > 0) {
              await saveDrawsBatch(fresh);
              for (const d of fresh) existing.add(d.concurso);
              staticSaved += fresh.length;
            }
          }
          onProgress({
            game,
            mode,
            fetched: i + 1,
            total: neededChunks.length,
            latestConcurso: staticGame.latestConcurso,
            status: 'syncing',
          });
        }
      }
    }

    if (staticSaved > 0 || existing.size > 0) {
      await setMeta(`latest_api_${game}`, staticGame.latestConcurso);
      await setMeta(`last_sync_${game}`, new Date().toISOString());
    }
  }

  // Phase 2: Incremental live tail sync directly from Caixa API
  let latest: Draw;
  try {
    latest = await fetchLatestDraw(game, fetchCaixaJson, signal);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      onProgress({
        game,
        mode,
        fetched: staticSaved,
        total: staticSaved,
        latestConcurso: staticGame?.latestConcurso ?? 0,
        status: 'cancelled',
      });
      return {
        fetched: staticSaved,
        latestConcurso: staticGame?.latestConcurso ?? 0,
        cancelled: true,
      };
    }
    if (staticGame && existing.size > 0) {
      onProgress({
        game,
        mode,
        fetched: staticSaved,
        total: staticSaved,
        latestConcurso: staticGame.latestConcurso,
        status: 'done',
      });
      return {
        fetched: staticSaved,
        latestConcurso: staticGame.latestConcurso,
        cancelled: false,
        usedStaticFallback: true,
      };
    }
    throw err;
  }

  let liveSaved = 0;
  if (!existing.has(latest.concurso)) {
    await saveDrawsBatch([latest]);
    existing.add(latest.concurso);
    liveSaved++;
  }

  const targetStart = mode === 'full' ? 1 : Math.max(1, latest.concurso - 119);
  const missing: number[] = [];
  // Fetch newest-first so recent statistics become populated immediately.
  for (let c = latest.concurso - 1; c >= targetStart; c--) {
    if (!existing.has(c)) {
      missing.push(c);
    }
  }

  await setMeta(`latest_api_${game}`, latest.concurso);
  await setMeta(`last_sync_${game}`, new Date().toISOString());

  if (missing.length === 0) {
    onProgress({
      game,
      mode,
      fetched: Math.max(1, staticSaved + liveSaved),
      total: Math.max(1, staticSaved + liveSaved),
      latestConcurso: latest.concurso,
      status: 'done',
    });
    return {
      fetched: staticSaved + liveSaved,
      latestConcurso: latest.concurso,
      cancelled: false,
    };
  }

  const total = missing.length;
  let completed = 0;
  let skippedCount = 0;
  const isBrowser = !isElectronApp();

  onProgress({
    game,
    mode,
    fetched: 0,
    total,
    latestConcurso: latest.concurso,
    status: 'syncing',
  });

  try {
    await fetchConcursoList(game, missing, {
      concurrency: isBrowser ? 2 : 6,
      batchSize: isBrowser ? 10 : 20,
      batchDelayMs: isBrowser ? 250 : 0,
      maxRetries: isBrowser ? 5 : 3,
      retryBaseDelayMs: isBrowser ? 700 : 300,
      skipFailed: isBrowser,
      fetchJson: fetchCaixaJson,
      signal,
      onError: () => {
        skippedCount++;
      },
      onBatch: async (batch: Draw[], doneCount: number) => {
        if (batch.length > 0) {
          await saveDrawsBatch(batch);
          liveSaved += batch.length;
        }
        completed = doneCount;
        onProgress({
          game,
          mode,
          fetched: completed,
          total,
          latestConcurso: latest.concurso,
          status: 'syncing',
        });
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      onProgress({
        game,
        mode,
        fetched: staticSaved + liveSaved,
        total,
        latestConcurso: latest.concurso,
        status: 'cancelled',
      });
      return {
        fetched: staticSaved + liveSaved,
        latestConcurso: latest.concurso,
        cancelled: true,
      };
    }
    if (staticGame && existing.size > 0) {
      onProgress({
        game,
        mode,
        fetched: staticSaved + liveSaved,
        total,
        latestConcurso: latest.concurso,
        status: 'done',
      });
      return {
        fetched: staticSaved + liveSaved,
        latestConcurso: latest.concurso,
        cancelled: false,
        usedStaticFallback: true,
      };
    }
    throw err;
  }

  await setMeta(`last_sync_${game}`, new Date().toISOString());
  onProgress({
    game,
    mode,
    fetched: completed,
    total,
    latestConcurso: latest.concurso,
    status: 'done',
  });
  return {
    fetched: staticSaved + liveSaved,
    latestConcurso: latest.concurso,
    cancelled: false,
    skippedCount: skippedCount > 0 ? skippedCount : undefined,
  };
}
