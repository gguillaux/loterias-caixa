import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  GAME_IDS,
  fetchConcursoList,
  fetchLatestDraw,
  sortAndDeduplicateDraws,
} from '../packages/core/dist/index.js';

function parseArgs(argv) {
  const args = {
    outDir: '.cache/loterias-data',
    seedUrl: '',
    maxFetch: 250,
    concurrency: 3,
    chunkSize: 500,
    recentSize: 120,
    source: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--out-dir' && next) {
      args.outDir = next;
      i++;
    } else if (key === '--seed-url' && next) {
      args.seedUrl = next.replace(/\/+$/, '');
      i++;
    } else if (key === '--max-fetch' && next) {
      args.maxFetch = Math.max(0, Number.parseInt(next, 10) || 0);
      i++;
    } else if (key === '--concurrency' && next) {
      args.concurrency = Math.max(1, Number.parseInt(next, 10) || 3);
      i++;
    } else if (key === '--chunk-size' && next) {
      args.chunkSize = Math.max(50, Number.parseInt(next, 10) || 500);
      i++;
    } else if (key === '--recent-size' && next) {
      args.recentSize = Math.max(10, Number.parseInt(next, 10) || 120);
      i++;
    } else if (key === '--source' && next) {
      args.source = next.trim().toLowerCase();
      i++;
    }
  }
  return args;
}

const REQUEST_HEADERS = {
  Accept: 'application/json',
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

async function fetchJsonWithTimeout(url, signal, timeoutMs = 15_000) {
  const ac = new AbortController();
  const onExternalAbort = () => ac.abort();
  const timer = setTimeout(() => ac.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
  if (signal) {
    if (signal.aborted) ac.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: REQUEST_HEADERS,
      signal: ac.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} for ${url}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

function normalizeHerokuPayload(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const tiers = Array.isArray(raw.premiacoes)
    ? raw.premiacoes.map((p, idx) => ({
        faixa: p?.faixa ?? idx + 1,
        descricaoFaixa: typeof p?.descricao === 'string' ? p.descricao : '',
        numeroDeGanhadores: p?.ganhadores ?? 0,
        valorPremio: p?.valorPremio ?? 0,
      }))
    : [];
  const rawLocation = typeof raw.local === 'string' ? raw.local : '';
  const location = rawLocation.includes(' em ')
    ? rawLocation.split(' em ').slice(1).join(' em ').trim()
    : rawLocation.trim();
  return {
    numero: raw.concurso,
    dataApuracao: raw.data,
    dataProximoConcurso: raw.dataProximoConcurso ?? '',
    listaDezenas: Array.isArray(raw.dezenas) ? raw.dezenas : [],
    dezenasSorteadasOrdemSorteio: Array.isArray(raw.dezenasOrdemSorteio)
      ? raw.dezenasOrdemSorteio
      : Array.isArray(raw.dezenas)
        ? raw.dezenas
        : [],
    acumulado: Boolean(raw.acumulou),
    valorArrecadado: raw.valorArrecadado ?? 0,
    valorEstimadoProximoConcurso: raw.valorEstimadoProximoConcurso ?? 0,
    valorAcumuladoProximoConcurso: raw.valorAcumuladoProximoConcurso ?? 0,
    nomeMunicipioUFSorteio: location,
    listaRateioPremio: tiers,
  };
}

const SOURCES = [
  {
    name: 'caixa',
    buildUrl: (game, concurso) =>
      `https://servicebus2.caixa.gov.br/portaldeloterias/api/${game}${concurso ? `/${concurso}` : ''}`,
    normalize: (raw) => raw,
  },
  {
    name: 'guidi',
    buildUrl: (game, concurso) =>
      `https://api.guidi.dev.br/loteria/${game}/${concurso ?? 'ultimo'}`,
    normalize: (raw) => raw,
  },
  {
    name: 'heroku',
    buildUrl: (game, concurso) =>
      `https://loteriascaixa-api.herokuapp.com/api/${game}/${concurso ?? 'latest'}`,
    normalize: normalizeHerokuPayload,
  },
];

let activeSourceIndex = 0;

function parseCaixaApiTarget(caixaUrl) {
  const match = /\/portaldeloterias\/api\/(lotofacil|lotomania|megasena)(?:\/(\d+))?$/.exec(caixaUrl);
  if (!match) return null;
  return { game: match[1], concurso: match[2] ?? undefined };
}

async function fetchCaixaWithMirrorFallback(url, signal) {
  const target = parseCaixaApiTarget(url);
  if (!target) {
    return fetchJsonWithTimeout(url, signal);
  }
  let lastError;
  for (let idx = activeSourceIndex; idx < SOURCES.length; idx++) {
    const source = SOURCES[idx];
    const sourceUrl = source.buildUrl(target.game, target.concurso);
    try {
      const raw = await fetchJsonWithTimeout(sourceUrl, signal);
      return source.normalize(raw);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      const status = err?.status;
      if (status === 403) {
        if (idx >= activeSourceIndex && idx + 1 < SOURCES.length) {
          activeSourceIndex = idx + 1;
          console.log(
            `[source] ${source.name} returned HTTP 403; failing over to ${SOURCES[activeSourceIndex].name}`,
          );
        }
        continue;
      }
      const isTransient = status === 429 || (status !== undefined && status >= 500) || status === undefined;
      if (isTransient && idx + 1 < SOURCES.length) {
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error(`All lottery data sources failed for ${target.game}`);
}

async function readJsonIfExists(filePath) {
  try {
    const text = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function getChunkRange(concurso, chunkSize) {
  const start = Math.floor((concurso - 1) / chunkSize) * chunkSize + 1;
  return { start, end: start + chunkSize - 1 };
}

function chunkFileName(game, start, end) {
  return `${game}/chunk-${String(start).padStart(4, '0')}-${String(end).padStart(4, '0')}.json`;
}

function countInRange(drawsMap, start, end) {
  let count = 0;
  for (const concurso of drawsMap.keys()) {
    if (concurso >= start && concurso <= end) count++;
  }
  return count;
}

async function loadLocalDraws(outDir, game, localManifest) {
  const map = new Map();
  const gameManifest = localManifest?.games?.[game];
  const chunkFiles = Array.isArray(gameManifest?.chunks)
    ? gameManifest.chunks.map((c) => c.file)
    : [];

  if (chunkFiles.length === 0) {
    // Fallback: scan local directory in case manifest.json was missing
    try {
      const entries = await fs.readdir(path.join(outDir, game));
      for (const name of entries) {
        if (/^chunk-\d+-\d+\.json$/.test(name)) {
          chunkFiles.push(`${game}/${name}`);
        }
      }
    } catch {
      // Directory doesn't exist yet
    }
  }

  for (const relFile of chunkFiles) {
    const data = await readJsonIfExists(path.join(outDir, relFile));
    if (Array.isArray(data)) {
      for (const draw of data) {
        if (draw && typeof draw.concurso === 'number') {
          map.set(draw.concurso, draw);
        }
      }
    }
  }
  return map;
}

async function seedFromRemote(seedUrl, remoteManifest, game, drawsMap) {
  const remoteGame = remoteManifest?.games?.[game];
  if (!remoteGame || !Array.isArray(remoteGame.chunks)) return 0;
  let merged = 0;

  for (const chunk of remoteGame.chunks) {
    if (!chunk?.file || typeof chunk.start !== 'number' || typeof chunk.end !== 'number') {
      continue;
    }
    const localCount = countInRange(drawsMap, chunk.start, chunk.end);
    if (localCount >= (chunk.count ?? 0)) {
      continue;
    }
    try {
      const url = `${seedUrl}/${chunk.file}`;
      const data = await fetchJsonWithTimeout(url, undefined, 20_000);
      if (Array.isArray(data)) {
        for (const draw of data) {
          if (draw && typeof draw.concurso === 'number' && !drawsMap.has(draw.concurso)) {
            drawsMap.set(draw.concurso, draw);
            merged++;
          }
        }
      }
    } catch (err) {
      console.warn(`[${game}] Could not seed chunk ${chunk.file}: ${err.message}`);
    }
  }
  return merged;
}

async function writeJsonIfChanged(filePath, value) {
  const next = JSON.stringify(value);
  try {
    const prev = await fs.readFile(filePath, 'utf-8');
    if (prev === next) return false;
  } catch {
    // File does not exist yet
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, next, 'utf-8');
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.source) {
    const forcedIdx = SOURCES.findIndex((s) => s.name === args.source);
    if (forcedIdx >= 0) {
      activeSourceIndex = forcedIdx;
      console.log(`[source] Starting from forced source: ${SOURCES[activeSourceIndex].name}`);
    } else {
      console.warn(`[source] Unknown --source "${args.source}", using default chain`);
    }
  }
  await fs.mkdir(args.outDir, { recursive: true });

  const localManifest = await readJsonIfExists(path.join(args.outDir, 'manifest.json'));
  let remoteManifest = null;
  if (args.seedUrl) {
    try {
      remoteManifest = await fetchJsonWithTimeout(`${args.seedUrl}/manifest.json`, undefined, 15_000);
    } catch (err) {
      console.warn(`[seed] No remote manifest at ${args.seedUrl}: ${err.message}`);
    }
  }

  const nextManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    chunkSize: args.chunkSize,
    games: {},
  };

  for (const game of GAME_IDS) {
    const drawsMap = await loadLocalDraws(args.outDir, game, localManifest);
    const localStartCount = drawsMap.size;

    const seededCount = args.seedUrl
      ? await seedFromRemote(args.seedUrl, remoteManifest, game, drawsMap)
      : 0;
    if (seededCount > 0) {
      console.log(`[${game}] Seeded ${seededCount} draws from remote static data`);
    }

    let latest = null;
    try {
      latest = await fetchLatestDraw(game, fetchCaixaWithMirrorFallback);
      drawsMap.set(latest.concurso, latest);
    } catch (err) {
      console.warn(`[${game}] Failed to fetch latest draw from Caixa: ${err.message}`);
    }

    let fetchedCount = 0;
    let skippedCount = 0;

    if (latest && args.maxFetch > 0) {
      const toFetch = [];
      const recentStart = Math.max(1, latest.concurso - args.recentSize + 1);

      // Priority 1: ensure recent window is complete (newest-first)
      for (let c = latest.concurso - 1; c >= recentStart && toFetch.length < args.maxFetch; c--) {
        if (!drawsMap.has(c)) toFetch.push(c);
      }

      // Priority 2: incrementally backfill older missing draws (newest-first)
      if (toFetch.length < args.maxFetch) {
        for (let c = recentStart - 1; c >= 1 && toFetch.length < args.maxFetch; c--) {
          if (!drawsMap.has(c)) toFetch.push(c);
        }
      }

      if (toFetch.length > 0) {
        console.log(
          `[${game}] Fetching ${toFetch.length} incremental draw(s) (latest #${latest.concurso}, cached ${drawsMap.size})`,
        );
        const fetchedDraws = await fetchConcursoList(game, toFetch, {
          concurrency: args.concurrency,
          batchSize: 15,
          batchDelayMs: 200,
          maxRetries: 4,
          retryBaseDelayMs: 600,
          skipFailed: true,
          fetchJson: fetchCaixaWithMirrorFallback,
          onError: (concurso, err) => {
            skippedCount++;
            console.warn(`[${game}] Skipped #${concurso}: ${err?.message ?? err}`);
          },
        });
        for (const d of fetchedDraws) {
          drawsMap.set(d.concurso, d);
        }
        fetchedCount = fetchedDraws.length;
      } else {
        console.log(`[${game}] Already up to date at #${latest.concurso} (0 draws fetched)`);
      }
    } else if (!latest) {
      console.log(`[${game}] Preserving ${drawsMap.size} cached draws (API unavailable)`);
    }

    const allDraws = sortAndDeduplicateDraws(Array.from(drawsMap.values()));
    if (allDraws.length === 0) {
      console.warn(`[${game}] No draws available to write`);
      continue;
    }

    // Partition into deterministic chunks
    const chunkBuckets = new Map();
    for (const draw of allDraws) {
      const { start, end } = getChunkRange(draw.concurso, args.chunkSize);
      const key = `${start}-${end}`;
      let bucket = chunkBuckets.get(key);
      if (!bucket) {
        bucket = { start, end, draws: [] };
        chunkBuckets.set(key, bucket);
      }
      bucket.draws.push(draw);
    }

    const chunks = [];
    let chunksWritten = 0;
    const sortedBuckets = Array.from(chunkBuckets.values()).sort((a, b) => b.start - a.start);
    for (const bucket of sortedBuckets) {
      const file = chunkFileName(game, bucket.start, bucket.end);
      const changed = await writeJsonIfChanged(path.join(args.outDir, file), bucket.draws);
      if (changed) chunksWritten++;
      chunks.push({
        start: bucket.start,
        end: bucket.end,
        count: bucket.draws.length,
        file,
      });
    }

    const recentDraws = allDraws.slice(-args.recentSize);
    const recentFile = `${game}/recent.json`;
    await writeJsonIfChanged(path.join(args.outDir, recentFile), recentDraws);

    const oldestDraw = allDraws[0];
    const newestDraw = allDraws[allDraws.length - 1];
    nextManifest.games[game] = {
      latestConcurso: newestDraw.concurso,
      oldestConcurso: oldestDraw.concurso,
      totalDraws: allDraws.length,
      recentFile,
      recentStart: recentDraws[0].concurso,
      recentCount: recentDraws.length,
      chunks,
    };

    console.log(
      `[${game}] Saved ${allDraws.length} draws (was ${localStartCount}, +${fetchedCount} fetched, ${skippedCount} skipped, ${chunksWritten} chunk(s) written)`,
    );
  }

  if (
    Object.keys(nextManifest.games).length === 0 &&
    localManifest?.games &&
    Object.keys(localManifest.games).length > 0
  ) {
    console.warn('[sync-static-data] Preserving previous non-empty manifest.json');
    return;
  }

  await fs.writeFile(
    path.join(args.outDir, 'manifest.json'),
    JSON.stringify(nextManifest, null, 2),
    'utf-8',
  );
  console.log(`[done] Manifest written to ${path.join(args.outDir, 'manifest.json')}`);
}

main().catch((err) => {
  console.error('[sync-static-data] Unexpected error:', err);
  process.exitCode = 1;
});
