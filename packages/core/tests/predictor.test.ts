import { describe, expect, it } from 'vitest';
import {
  computePrediction,
  generateSmartBets,
  runWalkForwardBacktest,
} from '../src/index.js';
import type { Draw } from '../src/types.js';

function createDeterministicDraws(count: number): Draw[] {
  const draws: Draw[] = [];
  let state = 42;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let c = 1; c <= count; c++) {
    const pool = Array.from({ length: 25 }, (_, i) => i + 1);
    const chosen: number[] = [];
    for (let i = 0; i < 15; i++) {
      const idx = Math.floor(rand() * pool.length);
      chosen.push(pool.splice(idx, 1)[0]!);
    }
    chosen.sort((a, b) => a - b);
    draws.push({
      game: 'lotofacil',
      concurso: c,
      date: '2026-01-01',
      nextDate: null,
      numbers: chosen,
      drawOrder: chosen,
      accumulated: false,
      totalCollected: 0,
      estimatedNextPrize: 0,
      accumulatedNextPrize: 0,
      prizeTiers: [],
      location: 'SP',
    });
  }
  return draws;
}

describe('computePrediction', () => {
  const draws = createDeterministicDraws(60);

  it.each(['frequency', 'overdue', 'markov', 'ensemble'] as const)(
    'returns bounded normalized scores [0..100] and full ranking for %s',
    (model) => {
      const report = computePrediction('lotofacil', draws, { model });
      expect(report.numbers).toHaveLength(25);
      expect(report.numbers[0]?.rank).toBe(1);
      expect(report.numbers[24]?.rank).toBe(25);
      for (const item of report.numbers) {
        expect(item.score).toBeGreaterThanOrEqual(0);
        expect(item.score).toBeLessThanOrEqual(100);
        expect(item.reasons.length).toBeGreaterThan(0);
      }
    },
  );
});

describe('generateSmartBets', () => {
  it('generates unique tickets respecting fixed, excluded, and odd/even constraints', () => {
    const draws = createDeterministicDraws(50);
    const pred = computePrediction('lotofacil', draws, { model: 'ensemble' });
    const bets = generateSmartBets('lotofacil', pred, draws[draws.length - 1]!, {
      count: 6,
      betSize: 15,
      seed: 123,
      constraints: {
        fixedNumbers: [1, 2],
        excludedNumbers: [25],
        oddMin: 6,
        oddMax: 9,
      },
    });

    expect(bets).toHaveLength(6);
    const keys = new Set<string>();
    for (const bet of bets) {
      expect(bet.numbers).toHaveLength(15);
      expect(bet.numbers).toContain(1);
      expect(bet.numbers).toContain(2);
      expect(bet.numbers).not.toContain(25);
      expect(bet.oddCount).toBeGreaterThanOrEqual(6);
      expect(bet.oddCount).toBeLessThanOrEqual(9);
      const key = bet.numbers.join(',');
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
  });
});

describe('runWalkForwardBacktest', () => {
  it('is deterministic and evaluates strictly requested draw window', () => {
    const draws = createDeterministicDraws(80);
    const r1 = runWalkForwardBacktest('lotofacil', draws, {
      model: 'ensemble',
      testDraws: 30,
      seed: 99,
    });
    const r2 = runWalkForwardBacktest('lotofacil', draws, {
      model: 'ensemble',
      testDraws: 30,
      seed: 99,
    });

    expect(r1.evaluatedDraws).toBe(30);
    expect(r1).toEqual(r2);
    expect(r1.modelAvgHits).toBeGreaterThan(0);
    expect(r1.randomAvgHits).toBeGreaterThan(0);
  });

  it('handles discontinuous concurso gaps cleanly without NaN or inflated scores', () => {
    const first = createDeterministicDraws(25);
    const second = createDeterministicDraws(25).map((d) => ({ ...d, concurso: d.concurso + 500 }));
    const gapped = [...first, ...second];

    const pred = computePrediction('lotofacil', gapped, { model: 'ensemble' });
    expect(pred.numbers).toHaveLength(25);
    for (const item of pred.numbers) {
      expect(Number.isFinite(item.score)).toBe(true);
      expect(item.score).toBeGreaterThanOrEqual(0);
      expect(item.score).toBeLessThanOrEqual(100);
    }

    const bt = runWalkForwardBacktest('lotofacil', gapped, {
      model: 'ensemble',
      testDraws: 30,
      seed: 7,
    });
    // For 50 total draws, minWarmup = min(30, floor(50/2)) = 25, leaving 25 evaluated draws.
    expect(bt.evaluatedDraws).toBe(25);
    expect(Number.isFinite(bt.modelAvgHits)).toBe(true);
    expect(Number.isFinite(bt.randomAvgHits)).toBe(true);
  });

  it('keeps high overdue score when empirical meanGap is 0 (consecutive hits followed by long delay)', () => {
    const base = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
    const draws: Draw[] = [];
    for (let c = 1; c <= 17; c++) {
      // Number 1 appears ONLY in draws 1 and 2 (gap = 0), then absent for 15 draws
      const nums = c <= 2 ? [1, ...base.slice(0, 14)] : base;
      draws.push({
        game: 'lotofacil',
        concurso: c,
        date: '2026-01-01',
        nextDate: null,
        numbers: [...nums].sort((a, b) => a - b),
        drawOrder: nums,
        accumulated: false,
        totalCollected: 0,
        estimatedNextPrize: 0,
        accumulatedNextPrize: 0,
        prizeTiers: [],
        location: 'SP',
      });
    }
    const report = computePrediction('lotofacil', draws, { model: 'overdue' });
    const num1 = report.numbers.find((n) => n.number === 1)!;
    expect(num1.factors.overdue).toBeGreaterThan(70);
  });
});
