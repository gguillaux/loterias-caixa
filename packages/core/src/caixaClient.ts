import { getGameConfig } from './games.js';
import type { Draw, FetchJsonFn, GameId, PrizeTier } from './types.js';

export const CAIXA_API_BASE = 'https://servicebus2.caixa.gov.br/portaldeloterias/api';

export class CaixaApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly url?: string,
  ) {
    super(message);
    this.name = 'CaixaApiError';
  }
}

export function buildCaixaUrl(game: GameId, concurso?: number): string {
  getGameConfig(game);
  if (concurso !== undefined) {
    if (!Number.isInteger(concurso) || concurso < 1) {
      throw new Error(`Invalid concurso number: ${concurso}`);
    }
    return `${CAIXA_API_BASE}/${game}/${concurso}`;
  }
  return `${CAIXA_API_BASE}/${game}`;
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function createTimeoutSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export const defaultFetchJson: FetchJsonFn = async (url: string, signal?: AbortSignal) => {
  const timeout = createTimeoutSignal(DEFAULT_REQUEST_TIMEOUT_MS, signal);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: timeout.signal,
    });

    if (!res.ok) {
      throw new CaixaApiError(`Caixa API HTTP ${res.status} for ${url}`, res.status, url);
    }
    return await res.json();
  } finally {
    timeout.cleanup();
  }
};

/**
 * Strictly parses DD/MM/YYYY strings into ISO YYYY-MM-DD.
 * Returns null for empty or invalid values (e.g. Lotomania #1 dataProximoConcurso = "").
 */
export function parseCaixaDate(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[3]}-${match[2]}-${match[1]}`;
}

function toFiniteNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function parseNumberList(raw: unknown, game: GameId): number[] {
  if (!Array.isArray(raw)) return [];
  const cfg = getGameConfig(game);
  const nums: number[] = [];
  for (const item of raw) {
    const n = typeof item === 'number' ? Math.trunc(item) : Number.parseInt(String(item), 10);
    if (Number.isInteger(n) && n >= cfg.minNumber && n <= cfg.maxNumber) {
      nums.push(n);
    }
  }
  return nums;
}

function parsePrizeTiers(raw: unknown): PrizeTier[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry, idx) => {
    const rec = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const description = typeof rec.descricaoFaixa === 'string' ? rec.descricaoFaixa.trim() : '';
    const hitsMatch = /(\d+)\s*acerto/i.exec(description);
    let hits: number | null = hitsMatch ? Number.parseInt(hitsMatch[1] ?? '', 10) : null;
    if (hits === null || !Number.isInteger(hits)) {
      if (/\bsena\b/i.test(description)) hits = 6;
      else if (/\bquina\b/i.test(description)) hits = 5;
      else if (/\bquadra\b/i.test(description)) hits = 4;
      else hits = null;
    }
    return {
      faixa: toFiniteNumber(rec.faixa) || idx + 1,
      description,
      hits: hits !== null && Number.isInteger(hits) ? hits : null,
      winners: Math.max(0, Math.trunc(toFiniteNumber(rec.numeroDeGanhadores))),
      prize: Math.max(0, toFiniteNumber(rec.valorPremio)),
    };
  });
}

export function parseCaixaDraw(game: GameId, payload: unknown): Draw {
  const cfg = getGameConfig(game);
  if (!payload || typeof payload !== 'object') {
    throw new CaixaApiError(`Invalid payload for ${game}`);
  }
  const rec = payload as Record<string, unknown>;
  const concurso = Math.trunc(toFiniteNumber(rec.numero));
  if (concurso < 1) {
    throw new CaixaApiError(`Missing or invalid concurso number for ${game}`);
  }

  const parsedNumbers = parseNumberList(rec.listaDezenas, game);
  const uniqueSorted = Array.from(new Set(parsedNumbers)).sort((a, b) => a - b);
  if (uniqueSorted.length !== cfg.drawSize) {
    throw new CaixaApiError(
      `Expected ${cfg.drawSize} drawn numbers for ${game} #${concurso}, got ${uniqueSorted.length}`,
    );
  }

  const orderParsed = parseNumberList(rec.dezenasSorteadasOrdemSorteio, game);
  const drawOrder = orderParsed.length === cfg.drawSize ? orderParsed : [...uniqueSorted];

  const date = parseCaixaDate(typeof rec.dataApuracao === 'string' ? rec.dataApuracao : null);
  if (!date) {
    throw new CaixaApiError(`Invalid draw date for ${game} #${concurso}`);
  }

  const nextDate = parseCaixaDate(
    typeof rec.dataProximoConcurso === 'string' ? rec.dataProximoConcurso : null,
  );

  return {
    game,
    concurso,
    date,
    nextDate,
    numbers: uniqueSorted,
    drawOrder,
    accumulated: Boolean(rec.acumulado),
    totalCollected: Math.max(0, toFiniteNumber(rec.valorArrecadado)),
    estimatedNextPrize: Math.max(0, toFiniteNumber(rec.valorEstimadoProximoConcurso)),
    accumulatedNextPrize: Math.max(0, toFiniteNumber(rec.valorAcumuladoProximoConcurso)),
    prizeTiers: parsePrizeTiers(rec.listaRateioPremio),
    location: typeof rec.nomeMunicipioUFSorteio === 'string' ? rec.nomeMunicipioUFSorteio.trim() : '',
  };
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.message.includes('aborted'));
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

async function fetchWithRetry(
  url: string,
  fetchJson: FetchJsonFn,
  signal?: AbortSignal,
  maxRetries = 3,
  retryBaseDelayMs = 300,
): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      return await fetchJson(url, signal);
    } catch (err) {
      if (isAbortError(err)) throw err;
      lastError = err;
      const status =
        err instanceof CaixaApiError
          ? err.status
          : err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : undefined;
      if (status !== undefined && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < maxRetries) {
        const backoff =
          Math.min(8000, retryBaseDelayMs * 2 ** attempt) + Math.floor(Math.random() * 150);
        await delay(backoff, signal);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function fetchLatestDraw(
  game: GameId,
  fetchJson: FetchJsonFn = defaultFetchJson,
  signal?: AbortSignal,
): Promise<Draw> {
  const url = buildCaixaUrl(game);
  const data = await fetchWithRetry(url, fetchJson, signal);
  return parseCaixaDraw(game, data);
}

export async function fetchDraw(
  game: GameId,
  concurso: number,
  fetchJson: FetchJsonFn = defaultFetchJson,
  signal?: AbortSignal,
): Promise<Draw> {
  const url = buildCaixaUrl(game, concurso);
  const data = await fetchWithRetry(url, fetchJson, signal);
  return parseCaixaDraw(game, data);
}

export interface FetchRangeOptions {
  concurrency?: number;
  batchSize?: number;
  batchDelayMs?: number;
  retryBaseDelayMs?: number;
  skipFailed?: boolean;
  fetchJson?: FetchJsonFn;
  signal?: AbortSignal;
  onBatch?: (draws: Draw[], completed: number, total: number) => Promise<void> | void;
  onError?: (concurso: number, err: unknown) => void;
  maxRetries?: number;
}

/**
 * Fetches an arbitrary list of concurso numbers with bounded concurrency and incremental batches.
 */
export async function fetchConcursoList(
  game: GameId,
  concursos: number[],
  options: FetchRangeOptions = {},
): Promise<Draw[]> {
  if (concursos.length === 0) return [];
  const {
    concurrency = 6,
    batchSize = 20,
    batchDelayMs = 0,
    retryBaseDelayMs = 300,
    skipFailed = false,
    fetchJson = defaultFetchJson,
    signal,
    onBatch,
    onError,
    maxRetries = 3,
  } = options;

  const total = concursos.length;
  const collected: Draw[] = [];
  let completed = 0;

  for (let i = 0; i < total; i += batchSize) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const chunk = concursos.slice(i, i + batchSize);
    const batchResults: Draw[] = [];
    let cursor = 0;

    const workerCount = Math.min(concurrency, chunk.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < chunk.length) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const idx = cursor++;
        const concurso = chunk[idx];
        if (concurso === undefined) continue;
        const url = buildCaixaUrl(game, concurso);
        try {
          const raw = await fetchWithRetry(url, fetchJson, signal, maxRetries, retryBaseDelayMs);
          const draw = parseCaixaDraw(game, raw);
          batchResults.push(draw);
        } catch (err) {
          if (isAbortError(err) || signal?.aborted || !skipFailed) {
            throw err;
          }
          onError?.(concurso, err);
        }
      }
    });

    await Promise.all(workers);
    batchResults.sort((a, b) => a.concurso - b.concurso);
    collected.push(...batchResults);
    completed += chunk.length;

    if (onBatch) {
      await onBatch(batchResults, completed, total);
    }

    if (batchDelayMs > 0 && i + batchSize < total) {
      await delay(batchDelayMs, signal);
    }
  }

  return collected.sort((a, b) => a.concurso - b.concurso);
}

/**
 * Fetches all draws in [startConcurso, endConcurso] inclusive (newest-first option supported).
 */
export async function fetchDrawRange(
  game: GameId,
  startConcurso: number,
  endConcurso: number,
  options: FetchRangeOptions & { newestFirst?: boolean } = {},
): Promise<Draw[]> {
  if (endConcurso < startConcurso) return [];
  const list: number[] = [];
  if (options.newestFirst) {
    for (let c = endConcurso; c >= startConcurso; c--) list.push(c);
  } else {
    for (let c = startConcurso; c <= endConcurso; c++) list.push(c);
  }
  return fetchConcursoList(game, list, options);
}
