import { fetchConcursoList, fetchLatestDraw, type Draw, type GameId } from '@loterias/core';
import { getDrawConcursoSet, saveDrawsBatch, setMeta } from '../storage/db';
import { fetchCaixaJson } from './platform';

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

  const latest = await fetchLatestDraw(game, fetchCaixaJson, signal);
  const existing = await getDrawConcursoSet(game);
  await saveDrawsBatch([latest]);
  existing.add(latest.concurso);

  const targetStart = mode === 'full' ? 1 : Math.max(1, latest.concurso - 119);
  const missing: number[] = [];
  // Fetch newest-first so recent statistics become populated immediately
  for (let c = latest.concurso - 1; c >= targetStart; c--) {
    if (!existing.has(c)) {
      missing.push(c);
    }
  }

  // If we already have some draws and user clicked 'recent', still catch up any gap to latest
  if (mode === 'recent' && existing.size > 1) {
    let maxExisting = 0;
    for (const c of existing) {
      if (c > maxExisting && c < latest.concurso) maxExisting = c;
    }
    const recentGapStart = Math.max(1, maxExisting + 1);
    if (recentGapStart < targetStart) {
      for (let c = targetStart - 1; c >= recentGapStart; c--) {
        if (!existing.has(c)) missing.push(c);
      }
    }
  }

  await setMeta(`latest_api_${game}`, latest.concurso);
  await setMeta(`last_sync_${game}`, new Date().toISOString());

  if (missing.length === 0) {
    onProgress({
      game,
      mode,
      fetched: 1,
      total: 1,
      latestConcurso: latest.concurso,
      status: 'done',
    });
    return { fetched: 1, latestConcurso: latest.concurso, cancelled: false };
  }

  const total = missing.length;
  let fetched = 0;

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
      concurrency: 6,
      batchSize: 20,
      fetchJson: fetchCaixaJson,
      signal,
      onBatch: async (batch: Draw[], completed: number) => {
        await saveDrawsBatch(batch);
        fetched = completed;
        onProgress({
          game,
          mode,
          fetched,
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
        fetched,
        total,
        latestConcurso: latest.concurso,
        status: 'cancelled',
      });
      return { fetched, latestConcurso: latest.concurso, cancelled: true };
    }
    throw err;
  }

  await setMeta(`last_sync_${game}`, new Date().toISOString());
  onProgress({
    game,
    mode,
    fetched,
    total,
    latestConcurso: latest.concurso,
    status: 'done',
  });
  return { fetched: fetched + 1, latestConcurso: latest.concurso, cancelled: false };
}
