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
});
