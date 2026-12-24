import { describe, expect, it } from 'vitest';
import {
  checkBetAgainstHistory,
  exportBetsCsv,
  parseBetsCsv,
  parseNumberInput,
} from '../src/index.js';
import type { Draw } from '../src/types.js';

describe('checkBetAgainstHistory', () => {
  it('counts Lotomania 0-hit prize tier as winning', () => {
    const draws: Draw[] = [
      {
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
      },
      {
        game: 'lotomania',
        concurso: 2,
        date: '2026-01-02',
        nextDate: null,
        numbers: Array.from({ length: 20 }, (_, i) => i), // 00..19
        drawOrder: Array.from({ length: 20 }, (_, i) => i),
        accumulated: false,
        totalCollected: 0,
        estimatedNextPrize: 0,
        accumulatedNextPrize: 0,
        prizeTiers: [],
        location: 'SP',
      },
    ];

    const bet = Array.from({ length: 50 }, (_, i) => i); // 00..49
    const summary = checkBetAgainstHistory('lotomania', bet, draws);

    expect(summary.isCompleteBet).toBe(true);
    expect(summary.totalDrawsChecked).toBe(2);
    expect(summary.tierCounts[0]).toBe(1); // draw #1 had 0 hits!
    expect(summary.tierCounts[20]).toBe(1); // draw #2 had 20 hits!
    expect(summary.latestHitCount).toBe(20);
    expect(summary.bestHitCount).toBe(20);
  });

  it('does not count 0-hit prize tier for incomplete Lotomania bets', () => {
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

    const incomplete = checkBetAgainstHistory('lotomania', [1, 2, 3, 4, 5], [draw]);
    expect(incomplete.isCompleteBet).toBe(false);
    expect(incomplete.latestHitCount).toBe(0);
    expect(incomplete.tierCounts[0]).toBe(0);
  });

  it('counts Lotofácil 11..15 hit tiers accurately', () => {
    const draw: Draw = {
      game: 'lotofacil',
      concurso: 100,
      date: '2026-01-01',
      nextDate: null,
      numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      drawOrder: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      accumulated: false,
      totalCollected: 0,
      estimatedNextPrize: 0,
      accumulatedNextPrize: 0,
      prizeTiers: [],
      location: 'SP',
    };
    const bet = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 24, 25];
    const summary = checkBetAgainstHistory('lotofacil', bet, [draw]);
    expect(summary.latestHitCount).toBe(13);
    expect(summary.tierCounts[13]).toBe(1);
    expect(summary.tierCounts[14]).toBe(0);
  });
});

describe('CSV and manual parsing', () => {
  it('parses labeled and plain CSV rows and skips headers', () => {
    const csv = [
      'Nome,B1,B2,B3,B4,B5',
      'Aposta1,01,02,03,04,05,06,07,08,09,10,11,12,13,14,15',
      '00;02;04;06;08;10;12;14;16;18;20;22;24;25',
    ].join('\n');

    const lf = parseBetsCsv('lotofacil', csv);
    expect(lf).toHaveLength(2);
    expect(lf[0]?.name).toBe('Aposta1');
    expect(lf[0]?.numbers).toHaveLength(15);
    // 00 is filtered out for Lotofácil
    expect(lf[1]?.numbers).not.toContain(0);

    const exported = exportBetsCsv([
      { id: '1', game: 'lotomania', name: 'ZeroTest', numbers: [0, 5, 99], createdAt: '2026-01-01' },
    ]);
    expect(exported).toBe('ZeroTest,00,05,99');

    const formulaExport = exportBetsCsv([
      {
        id: '2',
        game: 'megasena',
        name: '=HYPERLINK("http://evil")',
        numbers: [1, 2, 3, 4, 5, 6],
        createdAt: '2026-01-01',
      },
      {
        id: '3',
        game: 'megasena',
        name: '+1+1',
        numbers: [7, 8, 9, 10, 11, 12],
        createdAt: '2026-01-01',
      },
    ]);
    expect(formulaExport.split('\n')).toEqual([
      '\'=HYPERLINK("http://evil"),01,02,03,04,05,06',
      '\'+1+1,07,08,09,10,11,12',
    ]);
  });

  it('parses freeform number input preserving Lotomania 00', () => {
    expect(parseNumberInput('lotomania', '00 05, 99; 105 - 00')).toEqual([0, 5, 99]);
  });

  it('rejects incomplete rows when strictBetSize is enabled', () => {
    const csv = [
      'Short,01,02,03,04,05,06',
      'Full,' + Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')).join(','),
    ].join('\n');

    expect(parseBetsCsv('lotofacil', csv, { strictBetSize: true })).toHaveLength(1);
    expect(parseBetsCsv('lotofacil', csv, { strictBetSize: true })[0]?.name).toBe('Full');
    expect(parseBetsCsv('lotomania', csv, { strictBetSize: true })).toHaveLength(0);
  });

  it('checks Mega-Sena Quadra, Quina, Sena and strictBetSize (6..20)', () => {
    const draw: Draw = {
      game: 'megasena',
      concurso: 3099,
      date: '2026-12-15',
      nextDate: null,
      numbers: [28, 30, 33, 43, 51, 57],
      drawOrder: [57, 28, 43, 30, 51, 33],
      accumulated: false,
      totalCollected: 0,
      estimatedNextPrize: 0,
      accumulatedNextPrize: 0,
      prizeTiers: [],
      location: 'SP',
    };
    const res = checkBetAgainstHistory('megasena', [1, 2, 28, 30, 33, 43], [draw]);
    expect(res.isCompleteBet).toBe(true);
    expect(res.latestHitCount).toBe(4);
    expect(res.tierCounts[4]).toBe(1);
    expect(res.tierCounts[5]).toBe(0);
    expect(res.tierCounts[6]).toBe(0);

    const csv = ['Short,01,02,03,04,05', 'Valid,01,02,03,04,05,06'].join('\n');
    expect(parseBetsCsv('megasena', csv, { strictBetSize: true })).toHaveLength(1);
  });
});
