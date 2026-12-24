import type { GameConfig, GameId } from './types.js';

export const GAMES: Record<GameId, GameConfig> = {
  lotofacil: {
    id: 'lotofacil',
    name: 'Lotofácil',
    minNumber: 1,
    maxNumber: 25,
    numberCount: 25,
    drawSize: 15,
    defaultBetSize: 15,
    minBetSize: 15,
    maxBetSize: 20,
    gridRows: 5,
    gridCols: 5,
    prizeHits: [15, 14, 13, 12, 11],
    accentColor: '#930089',
    sumBucketSize: 15,
  },
  lotomania: {
    id: 'lotomania',
    name: 'Lotomania',
    minNumber: 0,
    maxNumber: 99,
    numberCount: 100,
    drawSize: 20,
    defaultBetSize: 50,
    minBetSize: 50,
    maxBetSize: 50,
    gridRows: 10,
    gridCols: 10,
    prizeHits: [20, 19, 18, 17, 16, 15, 0],
    accentColor: '#f78100',
    sumBucketSize: 80,
  },
  megasena: {
    id: 'megasena',
    name: 'Mega-Sena',
    minNumber: 1,
    maxNumber: 60,
    numberCount: 60,
    drawSize: 6,
    defaultBetSize: 6,
    minBetSize: 6,
    maxBetSize: 20,
    gridRows: 6,
    gridCols: 10,
    prizeHits: [6, 5, 4],
    accentColor: '#209869',
    sumBucketSize: 25,
  },
};

export const GAME_IDS: GameId[] = ['lotofacil', 'lotomania', 'megasena'];

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAMES, value);
}

export function getGameConfig(game: GameId): GameConfig {
  const cfg = GAMES[game];
  if (!cfg) {
    throw new Error(`Unsupported game: ${String(game)}`);
  }
  return cfg;
}

export function formatNumber(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Maps a draw number to a compact 0-based index [0 .. numberCount - 1].
 * Lotofácil: 1 -> 0, ..., 25 -> 24
 * Lotomania: 0 -> 0, ..., 99 -> 99
 */
export function numberToIndex(game: GameId, n: number): number {
  return n - GAMES[game].minNumber;
}

export function indexToNumber(game: GameId, idx: number): number {
  return idx + GAMES[game].minNumber;
}

/**
 * Returns the numbers ordered as on Caixa's physical betting card.
 * Lotofácil (5×5): 01..25
 * Lotomania (10×10): 01..99, 00 (00 sits at bottom-right)
 */
export function getGridNumbers(game: GameId): number[] {
  const cfg = GAMES[game];
  if (game === 'lotomania') {
    const arr: number[] = [];
    for (let i = 1; i <= 99; i++) arr.push(i);
    arr.push(0);
    return arr;
  }
  const arr: number[] = [];
  for (let i = cfg.minNumber; i <= cfg.maxNumber; i++) arr.push(i);
  return arr;
}

const FRAME_SETS: Partial<Record<GameId, Set<number>>> = {};

/**
 * Border ("Moldura") numbers of the physical betting grid.
 * Lotofácil: 16 border numbers out of 25.
 * Lotomania: 36 border numbers out of 100.
 */
export function getFrameSet(game: GameId): Set<number> {
  const cached = FRAME_SETS[game];
  if (cached) return cached;

  const cfg = GAMES[game];
  const grid = getGridNumbers(game);
  const frame = new Set<number>();
  for (let r = 0; r < cfg.gridRows; r++) {
    for (let c = 0; c < cfg.gridCols; c++) {
      if (r === 0 || r === cfg.gridRows - 1 || c === 0 || c === cfg.gridCols - 1) {
        const val = grid[r * cfg.gridCols + c];
        if (val !== undefined) {
          frame.add(val);
        }
      }
    }
  }
  FRAME_SETS[game] = frame;
  return frame;
}

export const PRIMES = new Set<number>([
  2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97,
]);

export const FIBONACCI = new Set<number>([1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
