import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { DatabaseSnapshot, Draw, GameId, SavedBet } from '@loterias/core';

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
    for (const d of draws) {
      if (
        d &&
        (d.game === 'lotofacil' || d.game === 'lotomania') &&
        typeof d.concurso === 'number' &&
        Array.isArray(d.numbers)
      ) {
        await tx.store.put(d);
        drawsImported++;
      }
    }
    await tx.done;
  }

  if (savedBets.length > 0) {
    const tx = db.transaction('saved_bets', 'readwrite');
    for (const b of savedBets) {
      if (
        b &&
        typeof b.id === 'string' &&
        (b.game === 'lotofacil' || b.game === 'lotomania') &&
        Array.isArray(b.numbers)
      ) {
        await tx.store.put(b);
        betsImported++;
      }
    }
    await tx.done;
  }

  return { drawsImported, betsImported };
}
