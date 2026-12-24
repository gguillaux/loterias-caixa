import { formatNumber, getFrameSet, getGameConfig, indexToNumber, numberToIndex } from './games.js';
import { sortAndDeduplicateDraws } from './stats.js';
import type {
  BacktestResult,
  BacktestSeriesPoint,
  BetConstraints,
  Draw,
  EnsembleWeights,
  GameId,
  GeneratedBet,
  NumberPrediction,
  PredictionModelId,
  PredictionReport,
} from './types.js';

export const DEFAULT_ENSEMBLE_WEIGHTS: EnsembleWeights = {
  frequency: 0.4,
  overdue: 0.35,
  markov: 0.25,
};

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeWeights(model: PredictionModelId, weights?: EnsembleWeights): EnsembleWeights {
  if (model === 'frequency') return { frequency: 1, overdue: 0, markov: 0 };
  if (model === 'overdue') return { frequency: 0, overdue: 1, markov: 0 };
  if (model === 'markov') return { frequency: 0, overdue: 0, markov: 1 };

  const w = weights ?? DEFAULT_ENSEMBLE_WEIGHTS;
  const sum = Math.max(0, w.frequency) + Math.max(0, w.overdue) + Math.max(0, w.markov);
  if (sum <= 0) return { ...DEFAULT_ENSEMBLE_WEIGHTS };
  return {
    frequency: Math.max(0, w.frequency) / sum,
    overdue: Math.max(0, w.overdue) / sum,
    markov: Math.max(0, w.markov) / sum,
  };
}

function minMaxNormalize(values: Float64Array): Float64Array {
  const out = new Float64Array(values.length);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] ?? 0;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  if (span <= 1e-12) {
    out.fill(50);
    return out;
  }
  for (let i = 0; i < values.length; i++) {
    out[i] = (((values[i] ?? 0) - min) / span) * 100;
  }
  return out;
}

interface FactorArrays {
  freqNorm: Float64Array;
  overdueNorm: Float64Array;
  markovNorm: Float64Array;
  overdueRatio: Float64Array;
}

function computeFactorArrays(game: GameId, draws: Draw[], decay: number): FactorArrays {
  const cfg = getGameConfig(game);
  const N = cfg.numberCount;
  const total = draws.length;
  const expectedFreq = cfg.drawSize / N;
  const defaultMeanGap = (1 - expectedFreq) / expectedFreq;

  const ewma = new Float64Array(N);
  const lastSeenConcurso = new Int32Array(N).fill(-1);
  const gapSums = new Float64Array(N);
  const gapCounts = new Float64Array(N);
  const transitionCounts = new Float64Array(N * N);
  const transitionTotals = new Float64Array(N);
  const prevPresence = new Uint8Array(N);
  let prevConcurso = -1;
  let lastContiguousStartConcurso = -1;
  let ewmaTotal = 0;

  for (let dIdx = 0; dIdx < total; dIdx++) {
    const draw = draws[dIdx]!;
    const age = total - 1 - dIdx;
    const weight = Math.exp(-decay * age);
    ewmaTotal += weight;

    const isConsecutive = prevConcurso !== -1 && draw.concurso === prevConcurso + 1;
    if (!isConsecutive) {
      lastContiguousStartConcurso = draw.concurso;
      prevPresence.fill(0);
    }

    const nums = draw.numbers;
    if (isConsecutive) {
      for (let p = 0; p < N; p++) {
        if (prevPresence[p] !== 1) continue;
        transitionTotals[p] = (transitionTotals[p] ?? 0) + 1;
        const offset = p * N;
        for (let i = 0; i < nums.length; i++) {
          const cIdx = numberToIndex(game, nums[i]!);
          transitionCounts[offset + cIdx] = (transitionCounts[offset + cIdx] ?? 0) + 1;
        }
      }
    }

    prevPresence.fill(0);
    for (let i = 0; i < nums.length; i++) {
      const idx = numberToIndex(game, nums[i]!);
      prevPresence[idx] = 1;
      ewma[idx] = (ewma[idx] ?? 0) + weight;

      const prevSeenConcurso = lastSeenConcurso[idx] ?? -1;
      if (prevSeenConcurso >= lastContiguousStartConcurso) {
        gapSums[idx] = (gapSums[idx] ?? 0) + (draw.concurso - prevSeenConcurso - 1);
        gapCounts[idx] = (gapCounts[idx] ?? 0) + 1;
      }
      lastSeenConcurso[idx] = draw.concurso;
    }
    prevConcurso = draw.concurso;
  }

  const freqRaw = new Float64Array(N);
  const overdueRaw = new Float64Array(N);
  const overdueRatio = new Float64Array(N);
  const markovRaw = new Float64Array(N);

  const lastDrawNums = total > 0 ? draws[total - 1]!.numbers : [];
  const latestConcurso = total > 0 ? draws[total - 1]!.concurso : -1;
  const laplaceAlpha = 1;

  for (let idx = 0; idx < N; idx++) {
    freqRaw[idx] = ewmaTotal > 0 ? (ewma[idx] ?? 0) / ewmaTotal : expectedFreq;

    const lastConcurso = lastSeenConcurso[idx] ?? -1;
    const currentDelay =
      total === 0
        ? 0
        : lastConcurso >= lastContiguousStartConcurso
          ? latestConcurso - lastConcurso
          : latestConcurso - lastContiguousStartConcurso + 1;
    const gCount = gapCounts[idx] ?? 0;
    const smoothedMeanGap = ((gapSums[idx] ?? 0) + defaultMeanGap) / (gCount + 1);
    const ratio = smoothedMeanGap > 0 ? currentDelay / smoothedMeanGap : 0;
    overdueRatio[idx] = ratio;
    overdueRaw[idx] = 1 - Math.exp(-ratio);

    if (lastDrawNums.length > 0) {
      let sumProb = 0;
      for (let k = 0; k < lastDrawNums.length; k++) {
        const srcIdx = numberToIndex(game, lastDrawNums[k]!);
        const tot = transitionTotals[srcIdx] ?? 0;
        const hits = transitionCounts[srcIdx * N + idx] ?? 0;
        // Laplace-smoothed conditional probability P(idx at t+1 | srcIdx at t)
        sumProb += (hits + laplaceAlpha * expectedFreq) / (tot + laplaceAlpha);
      }
      markovRaw[idx] = sumProb / lastDrawNums.length;
    } else {
      markovRaw[idx] = expectedFreq;
    }
  }

  return {
    freqNorm: minMaxNormalize(freqRaw),
    overdueNorm: minMaxNormalize(overdueRaw),
    markovNorm: minMaxNormalize(markovRaw),
    overdueRatio,
  };
}

export interface ComputePredictionOptions {
  model: PredictionModelId;
  weights?: EnsembleWeights;
  decay?: number;
}

export function computePrediction(
  game: GameId,
  allDraws: Draw[],
  options: ComputePredictionOptions,
): PredictionReport {
  const cfg = getGameConfig(game);
  const draws = sortAndDeduplicateDraws(allDraws);
  const weights = normalizeWeights(options.model, options.weights);
  const decay = options.decay ?? 0.015;
  const factors = computeFactorArrays(game, draws, decay);

  const N = cfg.numberCount;
  const combinedRaw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    combinedRaw[i] =
      weights.frequency * (factors.freqNorm[i] ?? 50) +
      weights.overdue * (factors.overdueNorm[i] ?? 50) +
      weights.markov * (factors.markovNorm[i] ?? 50);
  }
  const combinedScores = minMaxNormalize(combinedRaw);

  // Convert scores to a normalized marginal probability summing to drawSize (for UI display)
  let expSum = 0;
  const softWeights = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const w = 0.5 + (combinedScores[i] ?? 50) / 100;
    softWeights[i] = w;
    expSum += w;
  }

  const predictions: NumberPrediction[] = [];
  for (let i = 0; i < N; i++) {
    const num = indexToNumber(game, i);
    const freqScore = Math.round((factors.freqNorm[i] ?? 50) * 10) / 10;
    const overdueScore = Math.round((factors.overdueNorm[i] ?? 50) * 10) / 10;
    const markovScore = Math.round((factors.markovNorm[i] ?? 50) * 10) / 10;
    const score = Math.round((combinedScores[i] ?? 50) * 10) / 10;
    const probability = expSum > 0 ? ((softWeights[i] ?? 1) / expSum) * cfg.drawSize : cfg.drawSize / N;

    const reasons: string[] = [];
    if (freqScore >= 70) reasons.push('hot_recent');
    else if (freqScore <= 30) reasons.push('cold_recent');
    if ((factors.overdueRatio[i] ?? 0) >= 1.25) reasons.push('overdue_above_avg');
    if (markovScore >= 70) reasons.push('strong_markov_affinity');
    if (reasons.length === 0) reasons.push('balanced_signal');

    predictions.push({
      number: num,
      label: formatNumber(num),
      score,
      probability: Math.min(0.99, Math.max(0.01, probability)),
      rank: 0,
      factors: {
        frequency: freqScore,
        overdue: overdueScore,
        markov: markovScore,
      },
      reasons,
    });
  }

  const ranked = [...predictions].sort((a, b) => b.score - a.score || a.number - b.number);
  for (let r = 0; r < ranked.length; r++) {
    ranked[r]!.rank = r + 1;
  }

  const lastDraw = draws[draws.length - 1] ?? null;

  return {
    game,
    model: options.model,
    basedOnDraws: draws.length,
    latestConcurso: lastDraw?.concurso ?? null,
    weights,
    numbers: ranked,
  };
}

export interface GenerateBetsOptions {
  count: number;
  betSize?: number;
  temperature?: number;
  constraints?: BetConstraints;
  seed?: number;
}

function weightedSampleWithoutReplacement(
  pool: Array<{ number: number; weight: number }>,
  k: number,
  rng: () => number,
): number[] {
  const available = pool.slice();
  const picked: number[] = [];
  for (let i = 0; i < k && available.length > 0; i++) {
    let totalW = 0;
    for (const item of available) totalW += item.weight;
    let r = rng() * totalW;
    let chosenIdx = available.length - 1;
    for (let j = 0; j < available.length; j++) {
      r -= available[j]!.weight;
      if (r <= 0) {
        chosenIdx = j;
        break;
      }
    }
    const chosen = available.splice(chosenIdx, 1)[0];
    if (chosen) picked.push(chosen.number);
  }
  return picked;
}

/**
 * Generates unique candidate bets using model-weighted sampling without replacement
 * and optional structural constraints (odd/even, sum, frame/center, repeats).
 */
export function generateSmartBets(
  game: GameId,
  prediction: PredictionReport,
  latestDraw: Draw | null,
  options: GenerateBetsOptions,
): GeneratedBet[] {
  const cfg = getGameConfig(game);
  const betSize = Math.max(
    cfg.minBetSize,
    Math.min(cfg.maxBetSize, Math.trunc(options.betSize ?? cfg.defaultBetSize)),
  );
  const count = Math.max(1, Math.min(50, Math.trunc(options.count)));
  const temperature = Math.max(0.2, Math.min(4, options.temperature ?? 1.2));
  const constraints = options.constraints ?? {};
  const rng = options.seed !== undefined ? createRng(options.seed) : Math.random;

  const excludedSet = new Set(constraints.excludedNumbers ?? []);
  const fixedSet = new Set(
    (constraints.fixedNumbers ?? []).filter(
      (n) => n >= cfg.minNumber && n <= cfg.maxNumber && !excludedSet.has(n),
    ),
  );
  const fixedList = Array.from(fixedSet).slice(0, betSize);

  const scoreMap = new Map<number, number>();
  for (const p of prediction.numbers) scoreMap.set(p.number, p.score);

  const pool = prediction.numbers
    .filter((p) => !excludedSet.has(p.number) && !fixedSet.has(p.number))
    .map((p) => ({
      number: p.number,
      weight: Math.pow(0.15 + p.score / 100, temperature),
    }));

  const remainingToPick = betSize - fixedList.length;
  if (remainingToPick < 0 || pool.length < remainingToPick) {
    return [];
  }

  const frameSet = getFrameSet(game);
  const prevSet = new Set(latestDraw?.numbers ?? []);
  const seenKeys = new Set<string>();
  const results: GeneratedBet[] = [];
  const maxAttempts = count * 400;

  for (let attempt = 0; attempt < maxAttempts && results.length < count; attempt++) {
    const sampled = weightedSampleWithoutReplacement(pool, remainingToPick, rng);
    const numbers = [...fixedList, ...sampled].sort((a, b) => a - b);
    const key = numbers.join(',');
    if (seenKeys.has(key)) continue;

    let oddCount = 0;
    let sum = 0;
    let frameCount = 0;
    let repeatCount = 0;
    let totalScore = 0;
    for (const n of numbers) {
      if (n % 2 !== 0) oddCount++;
      sum += n;
      if (frameSet.has(n)) frameCount++;
      if (prevSet.has(n)) repeatCount++;
      totalScore += scoreMap.get(n) ?? 50;
    }

    if (constraints.oddMin !== undefined && oddCount < constraints.oddMin) continue;
    if (constraints.oddMax !== undefined && oddCount > constraints.oddMax) continue;
    if (constraints.sumMin !== undefined && sum < constraints.sumMin) continue;
    if (constraints.sumMax !== undefined && sum > constraints.sumMax) continue;
    if (constraints.frameMin !== undefined && frameCount < constraints.frameMin) continue;
    if (constraints.frameMax !== undefined && frameCount > constraints.frameMax) continue;
    if (latestDraw) {
      if (constraints.repeatMin !== undefined && repeatCount < constraints.repeatMin) continue;
      if (constraints.repeatMax !== undefined && repeatCount > constraints.repeatMax) continue;
    }

    seenKeys.add(key);
    results.push({
      numbers,
      avgScore: Math.round((totalScore / numbers.length) * 10) / 10,
      oddCount,
      sum,
      frameCount,
      repeatCount,
    });
  }

  return results;
}

export interface BacktestOptions {
  model: PredictionModelId;
  weights?: EnsembleWeights;
  testDraws?: number;
  betSize?: number;
  decay?: number;
  seed?: number;
}

/**
 * Strict walk-forward backtester (zero look-ahead leakage).
 * Incrementally maintains historical counts, gap averages, and Markov transitions across [0..t-1]
 * to rank numbers for draw t and compares against a seeded uniform random pick.
 */
export function runWalkForwardBacktest(
  game: GameId,
  allDraws: Draw[],
  options: BacktestOptions,
): BacktestResult {
  const cfg = getGameConfig(game);
  const draws = sortAndDeduplicateDraws(allDraws);
  const N = cfg.numberCount;
  const total = draws.length;
  const betSize = Math.max(
    cfg.minBetSize,
    Math.min(cfg.maxBetSize, Math.trunc(options.betSize ?? cfg.defaultBetSize)),
  );
  const weights = normalizeWeights(options.model, options.weights);
  const decay = options.decay ?? 0.015;
  const decayFactor = Math.exp(-decay);
  const expectedFreq = cfg.drawSize / N;
  const defaultMeanGap = (1 - expectedFreq) / expectedFreq;
  const prizeSet = new Set(cfg.prizeHits);

  const modelTierCounts: Record<number, number> = {};
  const randomTierCounts: Record<number, number> = {};
  for (const h of cfg.prizeHits) {
    modelTierCounts[h] = 0;
    randomTierCounts[h] = 0;
  }

  if (total < 15) {
    return {
      game,
      model: options.model,
      evaluatedDraws: 0,
      betSize,
      modelTierCounts,
      randomTierCounts,
      modelTotalPrizeHits: 0,
      randomTotalPrizeHits: 0,
      modelAvgHits: 0,
      randomAvgHits: 0,
      series: [],
    };
  }

  const desiredTest = Math.max(1, Math.min(500, Math.trunc(options.testDraws ?? 100)));
  const minWarmup = Math.min(30, Math.floor(total / 2));
  const startIdx = Math.max(minWarmup, total - desiredTest);
  const rng = createRng(options.seed ?? 20261222);

  const ewma = new Float64Array(N);
  const lastSeenConcurso = new Int32Array(N).fill(-1);
  const gapSums = new Float64Array(N);
  const gapCounts = new Float64Array(N);
  const transitionCounts = new Float64Array(N * N);
  const transitionTotals = new Float64Array(N);
  const prevPresence = new Uint8Array(N);
  const actualMask = new Uint8Array(N);
  const allIndices = Array.from({ length: N }, (_, i) => i);

  const freqRaw = new Float64Array(N);
  const overdueRaw = new Float64Array(N);
  const markovRaw = new Float64Array(N);
  const series: BacktestSeriesPoint[] = [];

  let prevConcurso = -1;
  let lastContiguousStartConcurso = -1;
  let ewmaTotal = 0;
  let modelTotalHits = 0;
  let randomTotalHits = 0;
  let modelTotalPrizeHits = 0;
  let randomTotalPrizeHits = 0;

  for (let dIdx = 0; dIdx < total; dIdx++) {
    const draw = draws[dIdx]!;
    const nums = draw.numbers;
    const isConsecutive = prevConcurso !== -1 && draw.concurso === prevConcurso + 1;

    // 1. Evaluate prediction strictly using state accumulated from [0 .. dIdx - 1]
    if (dIdx >= startIdx && prevConcurso !== -1) {
      const prevNums = draws[dIdx - 1]!.numbers;
      for (let i = 0; i < N; i++) {
        freqRaw[i] = ewmaTotal > 0 ? (ewma[i] ?? 0) / ewmaTotal : expectedFreq;

        const lastConcurso = lastSeenConcurso[i] ?? -1;
        const delay =
          lastConcurso >= lastContiguousStartConcurso
            ? prevConcurso - lastConcurso
            : prevConcurso - lastContiguousStartConcurso + 1;
        const gCount = gapCounts[i] ?? 0;
        const smoothedMeanGap = ((gapSums[i] ?? 0) + defaultMeanGap) / (gCount + 1);
        overdueRaw[i] = smoothedMeanGap > 0 ? 1 - Math.exp(-delay / smoothedMeanGap) : 0;

        if (isConsecutive) {
          let sumP = 0;
          for (let k = 0; k < prevNums.length; k++) {
            const srcIdx = numberToIndex(game, prevNums[k]!);
            const tot = transitionTotals[srcIdx] ?? 0;
            const hits = transitionCounts[srcIdx * N + i] ?? 0;
            sumP += (hits + expectedFreq) / (tot + 1);
          }
          markovRaw[i] = sumP / prevNums.length;
        } else {
          markovRaw[i] = expectedFreq;
        }
      }

      const fNorm = minMaxNormalize(freqRaw);
      const oNorm = minMaxNormalize(overdueRaw);
      const mNorm = minMaxNormalize(markovRaw);

      const scored = allIndices.map((idx) => ({
        idx,
        score:
          weights.frequency * (fNorm[idx] ?? 50) +
          weights.overdue * (oNorm[idx] ?? 50) +
          weights.markov * (mNorm[idx] ?? 50),
      }));
      scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

      actualMask.fill(0);
      for (let i = 0; i < nums.length; i++) {
        actualMask[numberToIndex(game, nums[i]!)] = 1;
      }

      let modelHits = 0;
      for (let i = 0; i < betSize; i++) {
        const pick = scored[i]!.idx;
        if (actualMask[pick] === 1) modelHits++;
      }

      // Uniform random pick using partial Fisher-Yates shuffle
      const pool = allIndices.slice();
      let randomHits = 0;
      for (let i = 0; i < betSize; i++) {
        const j = i + Math.floor(rng() * (N - i));
        const chosen = pool[j]!;
        pool[j] = pool[i]!;
        if (actualMask[chosen] === 1) randomHits++;
      }

      modelTotalHits += modelHits;
      randomTotalHits += randomHits;

      if (prizeSet.has(modelHits)) {
        modelTierCounts[modelHits] = (modelTierCounts[modelHits] ?? 0) + 1;
        modelTotalPrizeHits++;
      }
      if (prizeSet.has(randomHits)) {
        randomTierCounts[randomHits] = (randomTierCounts[randomHits] ?? 0) + 1;
        randomTotalPrizeHits++;
      }

      series.push({
        concurso: draw.concurso,
        modelHits,
        randomHits,
      });
    }

    // 2. Update state with draw dIdx
    ewmaTotal = ewmaTotal * decayFactor + 1;
    for (let i = 0; i < N; i++) {
      ewma[i] = (ewma[i] ?? 0) * decayFactor;
    }

    if (!isConsecutive) {
      lastContiguousStartConcurso = draw.concurso;
      prevPresence.fill(0);
    }

    if (isConsecutive) {
      for (let p = 0; p < N; p++) {
        if (prevPresence[p] !== 1) continue;
        transitionTotals[p] = (transitionTotals[p] ?? 0) + 1;
        const offset = p * N;
        for (let i = 0; i < nums.length; i++) {
          const cIdx = numberToIndex(game, nums[i]!);
          transitionCounts[offset + cIdx] = (transitionCounts[offset + cIdx] ?? 0) + 1;
        }
      }
    }

    prevPresence.fill(0);
    for (let i = 0; i < nums.length; i++) {
      const idx = numberToIndex(game, nums[i]!);
      prevPresence[idx] = 1;
      ewma[idx] = (ewma[idx] ?? 0) + 1;
      const prevSeenConcurso = lastSeenConcurso[idx] ?? -1;
      if (prevSeenConcurso >= lastContiguousStartConcurso) {
        gapSums[idx] = (gapSums[idx] ?? 0) + (draw.concurso - prevSeenConcurso - 1);
        gapCounts[idx] = (gapCounts[idx] ?? 0) + 1;
      }
      lastSeenConcurso[idx] = draw.concurso;
    }
    prevConcurso = draw.concurso;
  }

  const evaluatedDraws = series.length;
  return {
    game,
    model: options.model,
    evaluatedDraws,
    betSize,
    modelTierCounts,
    randomTierCounts,
    modelTotalPrizeHits,
    randomTotalPrizeHits,
    modelAvgHits: evaluatedDraws > 0 ? modelTotalHits / evaluatedDraws : 0,
    randomAvgHits: evaluatedDraws > 0 ? randomTotalHits / evaluatedDraws : 0,
    series,
  };
}

export interface BetsBacktestOptions {
  model?: PredictionModelId;
  testDraws?: number;
  seed?: number;
}

/**
 * Evaluates an explicit set of candidate bets (e.g. generated smart bets) against
 * the most recent historical draws, compared against the same number of uniform
 * random tickets of the same size.
 */
export function runBetsBacktest(
  game: GameId,
  bets: number[][],
  allDraws: Draw[],
  options: BetsBacktestOptions = {},
): BacktestResult {
  const cfg = getGameConfig(game);
  const draws = sortAndDeduplicateDraws(allDraws);
  const N = cfg.numberCount;
  const prizeSet = new Set(cfg.prizeHits);

  const modelTierCounts: Record<number, number> = {};
  const randomTierCounts: Record<number, number> = {};
  for (const h of cfg.prizeHits) {
    modelTierCounts[h] = 0;
    randomTierCounts[h] = 0;
  }

  const sanitizedBets = bets
    .map((bet) =>
      Array.from(
        new Set(
          bet.filter(
            (n) => Number.isInteger(n) && n >= cfg.minNumber && n <= cfg.maxNumber,
          ),
        ),
      ),
    )
    .filter((b) => b.length > 0);

  const betSize = sanitizedBets[0]?.length ?? cfg.defaultBetSize;
  const model = options.model ?? 'ensemble';

  if (draws.length === 0 || sanitizedBets.length === 0) {
    return {
      game,
      model,
      evaluatedDraws: 0,
      betSize,
      modelTierCounts,
      randomTierCounts,
      modelTotalPrizeHits: 0,
      randomTotalPrizeHits: 0,
      modelAvgHits: 0,
      randomAvgHits: 0,
      series: [],
    };
  }

  const desiredTest = Math.max(1, Math.min(500, Math.trunc(options.testDraws ?? 100)));
  const startIdx = Math.max(0, draws.length - desiredTest);
  const rng = createRng(options.seed ?? 20261222);
  const allIndices = Array.from({ length: N }, (_, i) => i);
  const actualMask = new Uint8Array(N);
  const betMasks = sanitizedBets.map((bet) => {
    const mask = new Uint8Array(N);
    for (const n of bet) {
      mask[numberToIndex(game, n)] = 1;
    }
    return {
      mask,
      isComplete: bet.length >= cfg.minBetSize && bet.length <= cfg.maxBetSize,
    };
  });
  const isRandomComplete = betSize >= cfg.minBetSize && betSize <= cfg.maxBetSize;
  const betCount = sanitizedBets.length;

  let modelTotalHits = 0;
  let randomTotalHits = 0;
  let modelTotalPrizeHits = 0;
  let randomTotalPrizeHits = 0;
  const series: BacktestSeriesPoint[] = [];

  for (let dIdx = startIdx; dIdx < draws.length; dIdx++) {
    const draw = draws[dIdx]!;
    actualMask.fill(0);
    for (let i = 0; i < draw.numbers.length; i++) {
      actualMask[numberToIndex(game, draw.numbers[i]!)] = 1;
    }

    let bestModelHits = 0;
    for (let b = 0; b < betCount; b++) {
      const entry = betMasks[b]!;
      let hits = 0;
      for (let i = 0; i < draw.numbers.length; i++) {
        if (entry.mask[numberToIndex(game, draw.numbers[i]!)] === 1) hits++;
      }
      modelTotalHits += hits;
      if (hits > bestModelHits) bestModelHits = hits;
      if (prizeSet.has(hits) && (hits !== 0 || entry.isComplete)) {
        modelTierCounts[hits] = (modelTierCounts[hits] ?? 0) + 1;
        modelTotalPrizeHits++;
      }
    }

    let bestRandomHits = 0;
    for (let b = 0; b < betCount; b++) {
      const pool = allIndices.slice();
      let hits = 0;
      const pickCount = Math.min(betSize, N);
      for (let i = 0; i < pickCount; i++) {
        const j = i + Math.floor(rng() * (N - i));
        const chosen = pool[j]!;
        pool[j] = pool[i]!;
        if (actualMask[chosen] === 1) hits++;
      }
      randomTotalHits += hits;
      if (hits > bestRandomHits) bestRandomHits = hits;
      if (prizeSet.has(hits) && (hits !== 0 || isRandomComplete)) {
        randomTierCounts[hits] = (randomTierCounts[hits] ?? 0) + 1;
        randomTotalPrizeHits++;
      }
    }

    series.push({
      concurso: draw.concurso,
      modelHits: bestModelHits,
      randomHits: bestRandomHits,
    });
  }

  const totalTickets = series.length * betCount;
  return {
    game,
    model,
    evaluatedDraws: series.length,
    betSize,
    modelTierCounts,
    randomTierCounts,
    modelTotalPrizeHits,
    randomTotalPrizeHits,
    modelAvgHits: totalTickets > 0 ? modelTotalHits / totalTickets : 0,
    randomAvgHits: totalTickets > 0 ? randomTotalHits / totalTickets : 0,
    series,
  };
}
