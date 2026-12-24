import { describe, expect, it } from 'vitest';
import { computeStats, getFrameSet, getGridNumbers } from '../src/index.js';
import type { Draw } from '../src/types.js';

function makeDraw(game: 'lotofacil' | 'lotomania', concurso: number, numbers: number[]): Draw {
  return {
    game,
    concurso,
    date: `2026-01-${String((concurso % 28) + 1).padStart(2, '0')}`,
    nextDate: null,
    numbers: [...numbers].sort((a, b) => a - b),
    drawOrder: numbers,
    accumulated: false,
    totalCollected: 1000,
    estimatedNextPrize: 2000,
    accumulatedNextPrize: 0,
    prizeTiers: [{ faixa: 1, description: '15 acertos', hits: game === 'lotofacil' ? 15 : 20, winners: 1, prize: 500 }],
    location: 'SP',
  };
}

describe('grid and frame mapping', () => {
  it('places Lotomania 00 at bottom-right (index 99) and counts 36 border numbers', () => {
    const grid = getGridNumbers('lotomania');
    expect(grid).toHaveLength(100);
    expect(grid[0]).toBe(1);
    expect(grid[99]).toBe(0);
    const frame = getFrameSet('lotomania');
    expect(frame.size).toBe(36);
    expect(frame.has(0)).toBe(true);
    expect(frame.has(1)).toBe(true);
    expect(frame.has(55)).toBe(false);
  });

  it('has 16 border numbers for Lotofácil 5x5 grid', () => {
    const frame = getFrameSet('lotofacil');
    expect(frame.size).toBe(16);
    expect(frame.has(1)).toBe(true);
    expect(frame.has(25)).toBe(true);
    expect(frame.has(13)).toBe(false);
  });
});

describe('computeStats', () => {
  it('preserves Lotofácil 60% mean frequency invariant and computes delays accurately', () => {
    const draws: Draw[] = [
      makeDraw('lotofacil', 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      makeDraw('lotofacil', 2, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]),
      makeDraw('lotofacil', 3, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 21, 22, 23, 24, 25]),
    ];

    const report = computeStats('lotofacil', draws, 'all');
    expect(report.totalDraws).toBe(3);

    const meanFreq =
      report.numberStats.reduce((acc, s) => acc + s.frequency, 0) / report.numberStats.length;
    expect(meanFreq).toBeCloseTo(0.6, 8);

    const num11 = report.numberStats.find((s) => s.number === 11)!;
    expect(num11.count).toBe(2);
    expect(num11.currentDelay).toBe(1);

    const num1 = report.numberStats.find((s) => s.number === 1)!;
    expect(num1.currentDelay).toBe(0);
    expect(num1.maxGap).toBe(1);
    expect(num1.meanGap).toBe(1);

    // Repeat count: draw 1->2 shares 5 numbers (11..15); draw 2->3 shares 5 numbers (21..25)
    expect(report.summaryMetrics.avgRepeat).toBeCloseTo(5, 8);
  });

  it('respects windowSize and deduplicates duplicate concursos', () => {
    const draws = [
      makeDraw('lotofacil', 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      makeDraw('lotofacil', 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      makeDraw('lotofacil', 2, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
      makeDraw('lotofacil', 3, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]),
    ];

    const full = computeStats('lotofacil', draws, 'all');
    expect(full.totalDraws).toBe(3);

    const win2 = computeStats('lotofacil', draws, 2);
    expect(win2.totalDraws).toBe(2);
    expect(win2.numberStats.find((s) => s.number === 1)?.count).toBe(0);
    expect(win2.numberStats.find((s) => s.number === 1)?.currentDelay).toBe(2);
  });

  it('applies finite-population correction to chi-square statistic', () => {
    // 10 identical draws: numbers 1..15 appear 10 times, 16..25 appear 0 times.
    // Raw chi2 = 15*(10-6)^2/6 + 10*(0-6)^2/6 = 40 + 60 = 100
    // FPC for Lotofácil (N=25, k=15) = (25-1)/(25-15) = 2.4 -> corrected = 240
    const draws = Array.from({ length: 10 }, (_, i) =>
      makeDraw('lotofacil', i + 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
    );
    const report = computeStats('lotofacil', draws, 'all');
    expect(report.chiSquare.statistic).toBeCloseTo(240, 6);
    expect(report.chiSquare.pValue).toBeLessThan(0.001);
    expect(report.chiSquare.isUniform).toBe(false);
  });

  it('ignores non-consecutive gaps for repeats, transitions, and delay calculations', () => {
    const draws = [
      makeDraw('lotofacil', 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      makeDraw('lotofacil', 2, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]), // repeat = 15
      // Gap from 2 -> 100 must NOT count as repeat, Markov transition, or gap=97!
      makeDraw('lotofacil', 100, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]),
      makeDraw('lotofacil', 101, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]), // repeat = 15
    ];
    const report = computeStats('lotofacil', draws, 'all');

    // Only 1->2 (15) and 100->101 (15) are consecutive; 2->100 (5) must be skipped
    expect(report.summaryMetrics.avgRepeat).toBeCloseTo(15, 8);

    // Number 1 was absent throughout trailing contiguous block [100, 101] -> currentDelay = 2 (not 99)
    const num1 = report.numberStats.find((s) => s.number === 1)!;
    expect(num1.currentDelay).toBe(2);
    expect(num1.maxGap).toBe(2);
    expect(num1.meanGap).toBe(0);

    // Number 16 appeared in 100 & 101 -> delay = 0, meanGap = 0
    const num16 = report.numberStats.find((s) => s.number === 16)!;
    expect(num16.currentDelay).toBe(0);
    expect(num16.meanGap).toBe(0);

    // Transitions from number 1 should only come from 1->2 (so 16..25 never follow 1)
    const followersOf1 = report.transitionTopNext[1] ?? [];
    expect(followersOf1.every((n) => n <= 15)).toBe(true);
  });

  it('tracks leadGap in secondary contiguous blocks and avoids zero overdueRatio', () => {
    const draws = [
      makeDraw('lotofacil', 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      makeDraw('lotofacil', 2, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      // Second contiguous block: 100..103 where number 1 only appears at 103 (leadGap = 3)
      makeDraw('lotofacil', 100, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
      makeDraw('lotofacil', 101, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
      makeDraw('lotofacil', 102, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
      makeDraw('lotofacil', 103, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
    ];
    const report = computeStats('lotofacil', draws, 'all');
    const num1 = report.numberStats.find((s) => s.number === 1)!;
    expect(num1.maxGap).toBe(3);

    // Number 16 appeared in 100..102 (meanGap=0) and is absent in 103 (currentDelay=1)
    const num16 = report.numberStats.find((s) => s.number === 16)!;
    expect(num16.currentDelay).toBe(1);
    expect(num16.overdueRatio).toBeGreaterThan(0);
  });

  it('supports Mega-Sena 6x10 grid, 28 frame numbers, 10% mean freq, and prizeTierStats', () => {
    const grid = getGridNumbers('megasena');
    expect(grid).toHaveLength(60);
    expect(grid[0]).toBe(1);
    expect(grid[59]).toBe(60);
    expect(getFrameSet('megasena').size).toBe(28);

    const makeMega = (
      concurso: number,
      numbers: number[],
      senaWinners: number,
      senaPrize: number,
      quinaPrize: number,
    ): Draw => ({
      game: 'megasena',
      concurso,
      date: `2026-01-${String(concurso).padStart(2, '0')}`,
      nextDate: null,
      numbers,
      drawOrder: numbers,
      accumulated: senaWinners === 0,
      totalCollected: 1000000,
      estimatedNextPrize: 5000000,
      accumulatedNextPrize: 0,
      prizeTiers: [
        { faixa: 1, description: '6 acertos', hits: 6, winners: senaWinners, prize: senaPrize },
        { faixa: 2, description: '5 acertos', hits: 5, winners: 10, prize: quinaPrize },
        { faixa: 3, description: '4 acertos', hits: 4, winners: 100, prize: 800 },
      ],
      location: 'SP',
    });

    const draws: Draw[] = [
      makeMega(1, [1, 2, 3, 4, 5, 6], 0, 0, 40000), // accumulated -> excluded from avg/median Sena
      makeMega(2, [7, 8, 9, 10, 11, 12], 1, 10000000, 50000),
      makeMega(3, [13, 14, 15, 16, 17, 18], 2, 20000000, 60000),
      makeMega(4, [19, 20, 21, 22, 23, 24], 1, 60000000, 70000),
    ];

    const report = computeStats('megasena', draws, 'all');
    const meanFreq =
      report.numberStats.reduce((acc, s) => acc + s.frequency, 0) / report.numberStats.length;
    expect(meanFreq).toBeCloseTo(0.1, 8);

    const sena = report.prizeTierStats.find((p) => p.hits === 6)!;
    expect(sena.drawsWithTier).toBe(4);
    expect(sena.drawsWithWinners).toBe(3);
    expect(sena.winDrawRate).toBeCloseTo(0.75, 8);
    expect(sena.avgPrizeWhenWon).toBeCloseTo(30000000, 4);
    expect(sena.medianPrizeWhenWon).toBeCloseTo(20000000, 4);
    expect(sena.minPrizeWhenWon).toBe(10000000);
    expect(sena.maxPrizeWhenWon).toBe(60000000);
    expect(sena.maxPrizeConcurso).toBe(4);
    expect(sena.totalPaid).toBe(10000000 + 2 * 20000000 + 60000000);

    const quina = report.prizeTierStats.find((p) => p.hits === 5)!;
    expect(quina.avgPrizeWhenWon).toBeCloseTo(55000, 4);
    expect(quina.medianPrizeWhenWon).toBeCloseTo(55000, 4);
  });
});
