import { describe, expect, it, vi } from 'vitest';
import {
  CaixaApiError,
  fetchDrawRange,
  parseCaixaDate,
  parseCaixaDraw,
  sortAndDeduplicateDraws,
} from '../src/index.js';

describe('parseCaixaDate', () => {
  it('parses DD/MM/YYYY into ISO YYYY-MM-DD', () => {
    expect(parseCaixaDate('21/12/2026')).toBe('2026-12-21');
    expect(parseCaixaDate('02/10/1999')).toBe('1999-10-02');
  });

  it('returns null for empty or invalid dates', () => {
    expect(parseCaixaDate('')).toBeNull();
    expect(parseCaixaDate(null)).toBeNull();
    expect(parseCaixaDate('31/02/2026')).toBeNull();
    expect(parseCaixaDate('2026-12-21')).toBeNull();
  });
});

describe('parseCaixaDraw', () => {
  it('parses real-format Lotofácil payload and sorts numbers', () => {
    const payload = {
      numero: 3860,
      dataApuracao: '21/12/2026',
      dataProximoConcurso: '22/12/2026',
      listaDezenas: ['02', '03', '04', '05', '07', '09', '10', '12', '16', '17', '18', '19', '20', '22', '25'],
      dezenasSorteadasOrdemSorteio: ['22', '12', '20', '02', '16', '03', '05', '19', '25', '07', '18', '10', '17', '04', '09'],
      acumulado: false,
      valorArrecadado: 20000000,
      valorEstimadoProximoConcurso: 1800000,
      valorAcumuladoProximoConcurso: 0,
      nomeMunicipioUFSorteio: 'SÃO PAULO, SP',
      listaRateioPremio: [
        { faixa: 1, descricaoFaixa: '15 acertos', numeroDeGanhadores: 2, valorPremio: 3013673.46 },
        { faixa: 5, descricaoFaixa: '11 acertos', numeroDeGanhadores: 500000, valorPremio: 6.0 },
      ],
    };

    const draw = parseCaixaDraw('lotofacil', payload);
    expect(draw.concurso).toBe(3860);
    expect(draw.date).toBe('2026-12-21');
    expect(draw.nextDate).toBe('2026-12-22');
    expect(draw.numbers).toHaveLength(15);
    expect(draw.drawOrder[0]).toBe(22);
    expect(draw.prizeTiers[0]?.hits).toBe(15);
    expect(draw.prizeTiers[1]?.hits).toBe(11);
  });

  it('handles Lotomania #1 edge cases (00 ball, empty nextDate, 6 prize tiers)', () => {
    const payload = {
      numero: 1,
      dataApuracao: '02/10/1999',
      dataProximoConcurso: '',
      listaDezenas: [
        '00', '06', '11', '14', '16', '21', '22', '25', '32', '33',
        '34', '46', '61', '70', '73', '78', '88', '89', '90', '95',
      ],
      dezenasSorteadasOrdemSorteio: [
        '16', '11', '88', '32', '25', '00', '70', '78', '73', '61',
        '90', '89', '46', '95', '06', '33', '34', '21', '14', '22',
      ],
      acumulado: true,
      valorArrecadado: 0,
      valorEstimadoProximoConcurso: 0,
      valorAcumuladoProximoConcurso: 0,
      listaRateioPremio: [
        { faixa: 1, descricaoFaixa: '20 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
        { faixa: 6, descricaoFaixa: '0 acertos', numeroDeGanhadores: 1, valorPremio: 12000 },
      ],
    };

    const draw = parseCaixaDraw('lotomania', payload);
    expect(draw.concurso).toBe(1);
    expect(draw.nextDate).toBeNull();
    expect(draw.numbers).toContain(0);
    expect(draw.numbers[0]).toBe(0);
    expect(draw.prizeTiers).toHaveLength(2);
    expect(draw.prizeTiers[1]?.hits).toBe(0);
  });

  it('rejects wrong number count', () => {
    expect(() =>
      parseCaixaDraw('lotofacil', {
        numero: 10,
        dataApuracao: '01/01/2026',
        listaDezenas: ['01', '02', '03'],
      }),
    ).toThrow(CaixaApiError);
  });
});

describe('sortAndDeduplicateDraws', () => {
  it('deduplicates strictly by concurso and sorts ascending', () => {
    const base = {
      game: 'lotofacil' as const,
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
    const result = sortAndDeduplicateDraws([
      { ...base, concurso: 3 },
      { ...base, concurso: 1, location: 'BA' },
      { ...base, concurso: 1, location: 'SP' },
      { ...base, concurso: 2 },
    ]);
    expect(result.map((d) => d.concurso)).toEqual([1, 2, 3]);
    expect(result[0]?.location).toBe('SP');
  });
});

describe('fetchDrawRange', () => {
  it('batches requests and retries transient failures', async () => {
    let failOnce = true;
    const mockFetch = vi.fn(async (url: string) => {
      const concurso = Number(url.split('/').pop());
      if (concurso === 2 && failOnce) {
        failOnce = false;
        throw new CaixaApiError('temporary 503', 503, url);
      }
      return {
        numero: concurso,
        dataApuracao: '01/01/2026',
        dataProximoConcurso: '',
        listaDezenas: Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
        dezenasSorteadasOrdemSorteio: Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
        acumulado: false,
        listaRateioPremio: [],
      };
    });

    const batches: number[] = [];
    const draws = await fetchDrawRange('lotofacil', 1, 5, {
      concurrency: 2,
      batchSize: 2,
      fetchJson: mockFetch,
      onBatch: (b) => {
        batches.push(b.length);
      },
    });

    expect(draws.map((d) => d.concurso)).toEqual([1, 2, 3, 4, 5]);
    expect(batches).toEqual([2, 2, 1]);
    expect(mockFetch).toHaveBeenCalledTimes(6);
  });

  it('fails fast without retrying on HTTP 404 errors', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      throw new CaixaApiError('Not found', 404, url);
    });

    await expect(
      fetchDrawRange('lotofacil', 99999, 99999, { fetchJson: mockFetch }),
    ).rejects.toThrow('Not found');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('parses real-format Mega-Sena #3099 and #1 payloads plus Sena/Quina/Quadra fallback', () => {
    const latest = parseCaixaDraw('megasena', {
      numero: 3099,
      dataApuracao: '15/12/2026',
      dataProximoConcurso: '01/01/2027',
      listaDezenas: ['28', '30', '33', '43', '51', '57'],
      dezenasSorteadasOrdemSorteio: ['57', '28', '43', '30', '51', '33'],
      acumulado: false,
      valorArrecadado: 35925480,
      valorEstimadoProximoConcurso: 1000000000,
      valorAcumuladoProximoConcurso: 0,
      listaRateioPremio: [
        { faixa: 1, descricaoFaixa: '6 acertos', numeroDeGanhadores: 1, valorPremio: 15317036.35 },
        { faixa: 2, descricaoFaixa: '5 acertos', numeroDeGanhadores: 18, valorPremio: 58231.21 },
        { faixa: 3, descricaoFaixa: '4 acertos', numeroDeGanhadores: 1883, valorPremio: 795.2 },
      ],
    });
    expect(latest.game).toBe('megasena');
    expect(latest.numbers).toEqual([28, 30, 33, 43, 51, 57]);
    expect(latest.prizeTiers.map((t) => t.hits)).toEqual([6, 5, 4]);

    const first = parseCaixaDraw('megasena', {
      numero: 1,
      dataApuracao: '11/03/1996',
      dataProximoConcurso: '',
      listaDezenas: ['04', '05', '30', '33', '41', '52'],
      acumulado: true,
      listaRateioPremio: [
        { faixa: 1, descricaoFaixa: 'Sena', numeroDeGanhadores: 0, valorPremio: 0 },
        { faixa: 2, descricaoFaixa: 'Quina', numeroDeGanhadores: 17, valorPremio: 39158.92 },
        { faixa: 3, descricaoFaixa: 'Quadra', numeroDeGanhadores: 2016, valorPremio: 330.21 },
      ],
    });
    expect(first.nextDate).toBeNull();
    expect(first.prizeTiers.map((t) => t.hits)).toEqual([6, 5, 4]);
  });

  it('skips failed draws when skipFailed is enabled and calls onError', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      const concurso = Number(url.split('/').pop());
      if (concurso === 2) {
        throw new CaixaApiError('Transient failure', 503, url);
      }
      return {
        numero: concurso,
        dataApuracao: '01/01/2026',
        dataProximoConcurso: '',
        listaDezenas: Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
        dezenasSorteadasOrdemSorteio: Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
        acumulado: false,
        listaRateioPremio: [],
      };
    });

    const failed: number[] = [];
    const draws = await fetchDrawRange('lotofacil', 1, 3, {
      concurrency: 2,
      batchSize: 3,
      maxRetries: 1,
      retryBaseDelayMs: 1,
      skipFailed: true,
      fetchJson: mockFetch,
      onError: (concurso) => failed.push(concurso),
    });

    expect(draws.map((d) => d.concurso)).toEqual([1, 3]);
    expect(failed).toEqual([2]);
  });

  it('still propagates AbortError immediately even when skipFailed is enabled', async () => {
    const ac = new AbortController();
    const mockFetch = vi.fn(async () => {
      ac.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    await expect(
      fetchDrawRange('lotofacil', 1, 2, {
        skipFailed: true,
        signal: ac.signal,
        fetchJson: mockFetch,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
