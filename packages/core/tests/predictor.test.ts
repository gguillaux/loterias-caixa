import { describe, expect, it } from 'vitest';
import {
  computePrediction,
  generateSmartBets,
  runBetsBacktest,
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

describe('runBetsBacktest', () => {
  it('produces different results for different bet sets and seeds', () => {
    const draws = createDeterministicDraws(40);
    const betA = [Array.from({ length: 15 }, (_, i) => i + 1)];
    const betB = [Array.from({ length: 15 }, (_, i) => i + 11)];

    const rA1 = runBetsBacktest('lotofacil', betA, draws, { testDraws: 20, seed: 10 });
    const rA2 = runBetsBacktest('lotofacil', betA, draws, { testDraws: 20, seed: 10 });
    const rA3 = runBetsBacktest('lotofacil', betA, draws, { testDraws: 20, seed: 99 });
    const rB = runBetsBacktest('lotofacil', betB, draws, { testDraws: 20, seed: 10 });

    expect(rA1.evaluatedDraws).toBe(20);
    expect(rA1).toEqual(rA2);
    expect(rA1.series).not.toEqual(rB.series);
    expect(rA1.randomAvgHits).not.toBe(rA3.randomAvgHits);
  });

  it('counts Lotomania 0-hit prize tier only for complete 50-number bets', () => {
    const draw: Draw = {
      game: 'lotomania',
      concurso: 1,
      date: '2026-01-01',
      nextDate: null,
      numbers: Array.from({ length: 20 }, (_, i) => i + 50), // 50..69
      drawOrder: Array.from({ length: 20 }, (_, i) => i + 50),
      accumulated: false,
      totalCollected: 0,
      estimatedNextPrize: 0,
      accumulatedNextPrize: 0,
      prizeTiers: [],
      location: 'SP',
    };

    const fullBet = [Array.from({ length: 50 }, (_, i) => i)]; // 00..49 -> 0 hits
    const fullRes = runBetsBacktest('lotomania', fullBet, [draw], { testDraws: 1, seed: 5 });
    expect(fullRes.modelTierCounts[0]).toBe(1);
    expect(fullRes.modelTotalPrizeHits).toBe(1);

    const shortBet = [[0, 1, 2, 3, 4]]; // incomplete -> 0 hits must NOT count as prize
    const shortRes = runBetsBacktest('lotomania', shortBet, [draw], { testDraws: 1, seed: 5 });
    expect(shortRes.modelTierCounts[0]).toBe(0);
    expect(shortRes.modelTotalPrizeHits).toBe(0);
  });

  it('supports Mega-Sena prediction, smart bets (6 and 10 numbers), and backtesting', () => {
    const draws: Draw[] = [];
    let state = 77;
    const rand = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let c = 1; c <= 45; c++) {
      const pool = Array.from({ length: 60 }, (_, i) => i + 1);
      const picked: number[] = [];
      for (let i = 0; i < 6; i++) {
        picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
      }
      picked.sort((a, b) => a - b);
      draws.push({
        game: 'megasena',
        concurso: c,
        date: '2026-01-01',
        nextDate: null,
        numbers: picked,
        drawOrder: picked,
        accumulated: false,
        totalCollected: 0,
        estimatedNextPrize: 0,
        accumulatedNextPrize: 0,
        prizeTiers: [],
        location: 'SP',
      });
    }

    const pred = computePrediction('megasena', draws, { model: 'ensemble' });
    expect(pred.numbers).toHaveLength(60);

    const bets6 = generateSmartBets('megasena', pred, draws[draws.length - 1]!, {
      count: 3,
      betSize: 6,
      seed: 1,
    });
    const bets10 = generateSmartBets('megasena', pred, draws[draws.length - 1]!, {
      count: 2,
      betSize: 10,
      seed: 2,
    });
    expect(bets6).toHaveLength(3);
    expect(bets6[0]?.numbers).toHaveLength(6);
    expect(bets10).toHaveLength(2);
    expect(bets10[0]?.numbers).toHaveLength(10);

    const wf = runWalkForwardBacktest('megasena', draws, {
      model: 'ensemble',
      testDraws: 15,
      betSize: 6,
      seed: 3,
    });
    expect(wf.evaluatedDraws).toBe(15);

    const bb = runBetsBacktest(
      'megasena',
      bets10.map((b) => b.numbers),
      draws,
      { testDraws: 15, seed: 4 },
    );
    expect(bb.evaluatedDraws).toBe(15);
    expect(bb.betSize).toBe(10);
  });
});
