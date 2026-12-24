import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { getGameConfig, isGameId, type DatabaseSnapshot, type Draw, type GameId, type PrizeTier, type SavedBet } from '@loterias/core';

interface MetaRecord {
  key: string;
  value: unknown;
}

interface LoteriasDBSchema extends DBSchema {
  draws: {
    key: [GameId, number];
    value: Draw;
    indexes: {
      'by-game': GameId;
    };
  };
  saved_bets: {
    key: string;
    value: SavedBet;
    indexes: {
      'by-game': GameId;
    };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<LoteriasDBSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<LoteriasDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<LoteriasDBSchema>('loterias-caixa-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('draws')) {
          const drawsStore = db.createObjectStore('draws', { keyPath: ['game', 'concurso'] });
          drawsStore.createIndex('by-game', 'game');
        }
        if (!db.objectStoreNames.contains('saved_bets')) {
          const betsStore = db.createObjectStore('saved_bets', { keyPath: 'id' });
          betsStore.createIndex('by-game', 'game');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllDraws(game: GameId): Promise<Draw[]> {
  const db = await getDb();
  const draws = await db.getAllFromIndex('draws', 'by-game', game);
  return draws.sort((a, b) => a.concurso - b.concurso);
}

export async function getDrawConcursoSet(game: GameId): Promise<Set<number>> {
  const db = await getDb();
  const keys = await db.getAllKeysFromIndex('draws', 'by-game', game);
  const set = new Set<number>();
  for (const key of keys) {
    if (Array.isArray(key) && typeof key[1] === 'number') {
      set.add(key[1]);
    }
  }
  return set;
}

export async function saveDrawsBatch(draws: Draw[]): Promise<void> {
  if (draws.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('draws', 'readwrite');
  for (const draw of draws) {
    await tx.store.put(draw);
  }
  await tx.done;
}

export async function clearGameDraws(game: GameId): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('draws', 'readwrite');
  const keys = await tx.store.index('by-game').getAllKeys(game);
  for (const k of keys) {
    await tx.store.delete(k);
  }
  await tx.done;
}

export async function getSavedBets(game: GameId): Promise<SavedBet[]> {
  const db = await getDb();
  const bets = await db.getAllFromIndex('saved_bets', 'by-game', game);
  return bets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function putSavedBet(bet: SavedBet): Promise<void> {
  const db = await getDb();
  await db.put('saved_bets', bet);
}

export async function deleteSavedBet(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('saved_bets', id);
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDb();
  const rec = await db.get('meta', key);
  return rec?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('meta', key);
}

export async function exportDatabaseSnapshot(): Promise<DatabaseSnapshot> {
  const db = await getDb();
  const [draws, savedBets] = await Promise.all([db.getAll('draws'), db.getAll('saved_bets')]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    draws,
    savedBets,
  };
}

function isValidGame(value: unknown): value is GameId {
  return isGameId(value);
}

function toSafeNonNegNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function sanitizeNumberArray(raw: unknown, game: GameId): number[] {
  if (!Array.isArray(raw)) return [];
  const cfg = getGameConfig(game);
  const valid = new Set<number>();
  for (const item of raw) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= cfg.minNumber && item <= cfg.maxNumber) {
      valid.add(item);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

function sanitizePrizeTiers(raw: unknown): PrizeTier[] {
  if (!Array.isArray(raw)) return [];
  const tiers: PrizeTier[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    tiers.push({
      faixa: typeof rec.faixa === 'number' && Number.isInteger(rec.faixa) && rec.faixa > 0 ? rec.faixa : i + 1,
      description: typeof rec.description === 'string' ? rec.description.slice(0, 120) : '',
      hits: typeof rec.hits === 'number' && Number.isInteger(rec.hits) && rec.hits >= 0 ? rec.hits : null,
      winners: Math.trunc(toSafeNonNegNumber(rec.winners)),
      prize: toSafeNonNegNumber(rec.prize),
    });
  }
  return tiers;
}

function sanitizeImportedDraw(raw: unknown): Draw | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!isValidGame(rec.game)) return null;
  if (typeof rec.concurso !== 'number' || !Number.isInteger(rec.concurso) || rec.concurso < 1) return null;
  if (typeof rec.date !== 'string' || rec.date.trim().length === 0) return null;

  const cfg = getGameConfig(rec.game);
  const numbers = sanitizeNumberArray(rec.numbers, rec.game);
  if (numbers.length !== cfg.drawSize) return null;

  const rawOrder = sanitizeNumberArray(rec.drawOrder, rec.game);
  const drawOrder =
    Array.isArray(rec.drawOrder) &&
    rec.drawOrder.length === cfg.drawSize &&
    rawOrder.length === cfg.drawSize
      ? (rec.drawOrder as number[])
      : [...numbers];

  return {
    game: rec.game,
    concurso: rec.concurso,
    date: rec.date.trim(),
    nextDate: typeof rec.nextDate === 'string' && rec.nextDate.trim().length > 0 ? rec.nextDate.trim() : null,
    numbers,
    drawOrder,
    accumulated: Boolean(rec.accumulated),
    totalCollected: toSafeNonNegNumber(rec.totalCollected),
    estimatedNextPrize: toSafeNonNegNumber(rec.estimatedNextPrize),
    accumulatedNextPrize: toSafeNonNegNumber(rec.accumulatedNextPrize),
    prizeTiers: sanitizePrizeTiers(rec.prizeTiers),
    location: typeof rec.location === 'string' ? rec.location.slice(0, 120) : '',
  };
}

function sanitizeImportedBet(raw: unknown): SavedBet | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== 'string' || rec.id.trim().length === 0) return null;
  if (!isValidGame(rec.game)) return null;

  const numbers = sanitizeNumberArray(rec.numbers, rec.game);
  if (numbers.length === 0) return null;

  return {
    id: rec.id.trim().slice(0, 120),
    game: rec.game,
    name:
      typeof rec.name === 'string' && rec.name.trim().length > 0
        ? rec.name.trim().slice(0, 80)
        : 'Aposta',
    numbers,
    createdAt:
      typeof rec.createdAt === 'string' && rec.createdAt.trim().length > 0
        ? rec.createdAt
        : new Date().toISOString(),
  };
}

export async function importDatabaseSnapshot(snapshot: unknown): Promise<{
  drawsImported: number;
  betsImported: number;
}> {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Invalid snapshot JSON');
  }
  const data = snapshot as Partial<DatabaseSnapshot>;
  const draws = Array.isArray(data.draws) ? data.draws : [];
  const savedBets = Array.isArray(data.savedBets) ? data.savedBets : [];

  const db = await getDb();
  let drawsImported = 0;
  let betsImported = 0;

  if (draws.length > 0) {
    const tx = db.transaction('draws', 'readwrite');
    for (const raw of draws) {
      const sanitized = sanitizeImportedDraw(raw);
      if (sanitized) {
        await tx.store.put(sanitized);
        drawsImported++;
      }
    }
    await tx.done;
  }

  if (savedBets.length > 0) {
    const tx = db.transaction('saved_bets', 'readwrite');
    for (const raw of savedBets) {
      const sanitized = sanitizeImportedBet(raw);
      if (sanitized) {
        await tx.store.put(sanitized);
        betsImported++;
      }
    }
    await tx.done;
  }

  return { drawsImported, betsImported };
}
