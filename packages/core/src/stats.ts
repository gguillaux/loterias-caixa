import { FIBONACCI, PRIMES, formatNumber, getFrameSet, getGameConfig, indexToNumber, numberToIndex } from './games.js';
import type {
  DistributionItem,
  Draw,
  GameId,
  NumberStat,
  PairStat,
  PrizeHistoryPoint,
  PrizeTierSeriesPoint,
  PrizeTierStat,
  StatsReport,
} from './types.js';

/**
 * Deduplicates draws strictly by concurso number (fixing Caixa's multi-winner-city bug)
 * and returns them sorted ascending by concurso.
 */
export function sortAndDeduplicateDraws(draws: Draw[]): Draw[] {
  const byConcurso = new Map<number, Draw>();
  for (const d of draws) {
    byConcurso.set(d.concurso, d);
  }
  return Array.from(byConcurso.values()).sort((a, b) => a.concurso - b.concurso);
}

function logGamma(z: number): number {
  const coeffs = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  let x = 0.99999999999980993;
  const zm = z - 1;
  for (let i = 0; i < coeffs.length; i++) {
    x += (coeffs[i] ?? 0) / (zm + i + 1);
  }
  const t = zm + coeffs.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Regularized upper incomplete gamma function Q(s, x) = 1 - P(s, x).
 * Used to compute exact Pearson chi-square p-value without external dependencies.
 */
export function upperIncompleteGammaQ(s: number, x: number): number {
  if (x <= 0) return 1;
  if (s <= 0) return 0;

  if (x < s + 1) {
    // Series representation for P(s, x)
    let ap = s;
    let sum = 1 / s;
    let del = sum;
    for (let n = 1; n <= 300; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    const p = sum * Math.exp(-x + s * Math.log(x) - logGamma(s));
    return Math.max(0, Math.min(1, 1 - p));
  }

  // Lentz continued fraction for Q(s, x)
  const fpmin = 1e-300;
  let b = x + 1 - s;
  let c = 1 / fpmin;
  let d = 1 / (Math.abs(b) < fpmin ? fpmin : b);
  let h = d;
  for (let i = 1; i <= 300; i++) {
    const an = -i * (i - s);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = b + an / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  const q = Math.exp(-x + s * Math.log(x) - logGamma(s)) * h;
  return Math.max(0, Math.min(1, q));
}

export function chiSquarePValue(statistic: number, degreesOfFreedom: number): number {
  if (degreesOfFreedom <= 0) return 1;
  return upperIncompleteGammaQ(degreesOfFreedom / 2, statistic / 2);
}

function buildCountDistribution(counts: Map<number, number>, total: number): DistributionItem[] {
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([value, count]) => ({
      label: String(value),
      value,
      count,
      rate: total > 0 ? count / total : 0,
    }));
}

function buildSumBuckets(sums: number[], game: GameId): DistributionItem[] {
  if (sums.length === 0) return [];
  const bucketSize = getGameConfig(game).sumBucketSize;
  const buckets = new Map<number, number>();
  for (const s of sums) {
    const start = Math.floor(s / bucketSize) * bucketSize;
    buckets.set(start, (buckets.get(start) ?? 0) + 1);
  }
  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([start, count]) => ({
      label: `${start}–${start + bucketSize - 1}`,
      value: start,
      count,
      rate: count / sums.length,
    }));
}

function maxConsecutiveRun(sortedNumbers: number[]): number {
  if (sortedNumbers.length === 0) return 0;
  let best = 1;
  let current = 1;
  for (let i = 1; i < sortedNumbers.length; i++) {
    const prev = sortedNumbers[i - 1];
    const curr = sortedNumbers[i];
    if (prev !== undefined && curr !== undefined && curr === prev + 1) {
      current++;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

function sampleVariance(nums: number[]): number {
  const n = nums.length;
  if (n < 2) return 0;
  let sum = 0;
  for (const x of nums) sum += x;
  const mean = sum / n;
  let sq = 0;
  for (const x of nums) {
    const diff = x - mean;
    sq += diff * diff;
  }
  return sq / (n - 1);
}

export function computeStats(
  game: GameId,
  allDraws: Draw[],
  windowSize: number | 'all' = 'all',
): StatsReport {
  const cfg = getGameConfig(game);
  const sorted = sortAndDeduplicateDraws(allDraws);
  const draws =
    windowSize === 'all' || windowSize >= sorted.length
      ? sorted
      : sorted.slice(sorted.length - Math.max(1, Math.trunc(windowSize)));

  const totalDraws = draws.length;
  const N = cfg.numberCount;
  const expectedFreq = cfg.drawSize / N;
  const expectedCount = totalDraws * expectedFreq;
  const frameSet = getFrameSet(game);

  const counts = new Uint32Array(N);
  const lastSeenConcurso = new Int32Array(N).fill(-1);
  const gapSums = new Uint32Array(N);
  const gapCounts = new Uint32Array(N);
  const maxGaps = new Uint32Array(N);
  const pairCounts = new Uint32Array(N * N);
  const transitionCounts = new Uint32Array(N * N);
  const transitionTotals = new Uint32Array(N);

  const oddCounts = new Map<number, number>();
  const frameCounts = new Map<number, number>();
  const repeatCounts = new Map<number, number>();
  const consecCounts = new Map<number, number>();
  const primeCounts = new Map<number, number>();
  const fibCounts = new Map<number, number>();
  const sums: number[] = [];

  let sumOdd = 0;
  let sumFrame = 0;
  let sumRepeat = 0;
  let repeatSamples = 0;
  let sumVariance = 0;

  const prevPresence = new Uint8Array(N);
  let prevConcurso = -1;
  let lastContiguousStartConcurso = -1;
  const recentWindow = Math.min(20, totalDraws);
  const recentStart = totalDraws - recentWindow;
  const recentMatrix: Uint8Array[] = Array.from({ length: N }, () => new Uint8Array(recentWindow));

  const prizeHistory: PrizeHistoryPoint[] = [];

  for (let dIdx = 0; dIdx < totalDraws; dIdx++) {
    const draw = draws[dIdx]!;
    const nums = draw.numbers;
    const isConsecutive = prevConcurso !== -1 && draw.concurso === prevConcurso + 1;
    if (!isConsecutive) {
      lastContiguousStartConcurso = draw.concurso;
      prevPresence.fill(0);
    }

    let drawSum = 0;
    let drawOdd = 0;
    let drawFrame = 0;
    let drawRepeat = 0;
    let drawPrime = 0;
    let drawFib = 0;

    for (let i = 0; i < nums.length; i++) {
      const num = nums[i]!;
      const idx = numberToIndex(game, num);

      counts[idx] = (counts[idx] ?? 0) + 1;

      const prevSeenConcurso = lastSeenConcurso[idx] ?? -1;
      if (prevSeenConcurso >= lastContiguousStartConcurso) {
        const gap = draw.concurso - prevSeenConcurso - 1;
        gapSums[idx] = (gapSums[idx] ?? 0) + gap;
        gapCounts[idx] = (gapCounts[idx] ?? 0) + 1;
        if (gap > (maxGaps[idx] ?? 0)) {
          maxGaps[idx] = gap;
        }
      } else {
        const leadGap = draw.concurso - lastContiguousStartConcurso;
        if (leadGap > (maxGaps[idx] ?? 0)) {
          maxGaps[idx] = leadGap;
        }
      }
      lastSeenConcurso[idx] = draw.concurso;

      if (dIdx >= recentStart) {
        const row = recentMatrix[idx];
        if (row) row[dIdx - recentStart] = 1;
      }

      drawSum += num;
      if (num % 2 !== 0) drawOdd++;
      if (frameSet.has(num)) drawFrame++;
      if (PRIMES.has(num)) drawPrime++;
      if (FIBONACCI.has(num)) drawFib++;
      if (isConsecutive && prevPresence[idx] === 1) drawRepeat++;

      // Pairs within the same draw (upper triangle)
      for (let j = i + 1; j < nums.length; j++) {
        const numB = nums[j]!;
        const idxB = numberToIndex(game, numB);
        const lo = idx < idxB ? idx : idxB;
        const hi = idx < idxB ? idxB : idx;
        const pos = lo * N + hi;
        pairCounts[pos] = (pairCounts[pos] ?? 0) + 1;
      }
    }

    // Markov transitions: only between strictly consecutive concursos
    if (isConsecutive) {
      for (let p = 0; p < N; p++) {
        if (prevPresence[p] !== 1) continue;
        transitionTotals[p] = (transitionTotals[p] ?? 0) + 1;
        const rowOffset = p * N;
        for (let i = 0; i < nums.length; i++) {
          const cIdx = numberToIndex(game, nums[i]!);
          transitionCounts[rowOffset + cIdx] = (transitionCounts[rowOffset + cIdx] ?? 0) + 1;
        }
      }
    }

    prevPresence.fill(0);
    for (let i = 0; i < nums.length; i++) {
      prevPresence[numberToIndex(game, nums[i]!)] = 1;
    }

    sums.push(drawSum);
    sumOdd += drawOdd;
    sumFrame += drawFrame;
    sumVariance += sampleVariance(nums);
    oddCounts.set(drawOdd, (oddCounts.get(drawOdd) ?? 0) + 1);
    frameCounts.set(drawFrame, (frameCounts.get(drawFrame) ?? 0) + 1);
    primeCounts.set(drawPrime, (primeCounts.get(drawPrime) ?? 0) + 1);
    fibCounts.set(drawFib, (fibCounts.get(drawFib) ?? 0) + 1);

    const consec = maxConsecutiveRun(nums);
    consecCounts.set(consec, (consecCounts.get(consec) ?? 0) + 1);

    if (isConsecutive) {
      repeatCounts.set(drawRepeat, (repeatCounts.get(drawRepeat) ?? 0) + 1);
      sumRepeat += drawRepeat;
      repeatSamples++;
    }
    prevConcurso = draw.concurso;

    const topTier =
      draw.prizeTiers.find((t) => t.hits === cfg.drawSize) ?? draw.prizeTiers[0] ?? null;
    prizeHistory.push({
      concurso: draw.concurso,
      date: draw.date,
      topTierWinners: topTier?.winners ?? 0,
      topTierPrize: topTier?.prize ?? 0,
      totalCollected: draw.totalCollected,
      estimatedNextPrize: draw.estimatedNextPrize,
      accumulated: draw.accumulated,
    });
  }

  // Build per-number stats + finite-population-corrected Pearson chi-square
  const stdExpected =
    totalDraws > 0 ? Math.sqrt(totalDraws * expectedFreq * (1 - expectedFreq)) : 0;
  const latestConcurso = totalDraws > 0 ? draws[totalDraws - 1]!.concurso : -1;
  let chiSquareStat = 0;

  const numberStats: NumberStat[] = [];
  for (let idx = 0; idx < N; idx++) {
    const num = indexToNumber(game, idx);
    const count = counts[idx] ?? 0;
    const frequency = totalDraws > 0 ? count / totalDraws : 0;
    const deviation = frequency - expectedFreq;
    const zScore = stdExpected > 0 ? (count - expectedCount) / stdExpected : 0;

    if (expectedCount > 0) {
      const diff = count - expectedCount;
      chiSquareStat += (diff * diff) / expectedCount;
    }

    const lastConcurso = lastSeenConcurso[idx] ?? -1;
    const currentDelay =
      totalDraws === 0
        ? 0
        : lastConcurso >= lastContiguousStartConcurso
          ? latestConcurso - lastConcurso
          : latestConcurso - lastContiguousStartConcurso + 1;
    const defaultMeanGap = (1 - expectedFreq) / expectedFreq;
    const gCount = gapCounts[idx] ?? 0;
    const meanGap = gCount > 0 ? (gapSums[idx] ?? 0) / gCount : defaultMeanGap;
    const maxGap = Math.max(maxGaps[idx] ?? 0, currentDelay);
    const ratioBase = meanGap > 0 ? meanGap : defaultMeanGap;
    const overdueRatio = ratioBase > 0 ? currentDelay / ratioBase : 0;

    const status = zScore >= 1.0 ? 'hot' : zScore <= -1.0 ? 'cold' : 'neutral';
    const recentRow = recentMatrix[idx];

    numberStats.push({
      number: num,
      label: formatNumber(num),
      count,
      frequency,
      expectedFrequency: expectedFreq,
      deviation,
      zScore,
      currentDelay,
      meanGap,
      maxGap,
      overdueRatio,
      status,
      recentAppearances: recentRow ? Array.from(recentRow) : [],
    });
  }

  // Sampling without replacement reduces per-number variance by (N - k) / (N - 1),
  // so scale the Pearson statistic by (N - 1) / (N - k) to follow chi-square(N - 1).
  if (N > cfg.drawSize) {
    chiSquareStat *= (N - 1) / (N - cfg.drawSize);
  }
  const df = N - 1;
  const pValue = totalDraws > 0 ? chiSquarePValue(chiSquareStat, df) : 1;

  // Top 20 co-occurring pairs
  const allPairs: PairStat[] = [];
  if (totalDraws > 0) {
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const c = pairCounts[i * N + j] ?? 0;
        if (c > 0) {
          allPairs.push({
            a: indexToNumber(game, i),
            b: indexToNumber(game, j),
            count: c,
            rate: c / totalDraws,
          });
        }
      }
    }
    allPairs.sort((p1, p2) => p2.count - p1.count || p1.a - p2.a || p1.b - p2.b);
  }
  const topPairs = allPairs.slice(0, 20);

  // Top 5 Markov follow-up numbers for each number
  const transitionTopNext: Record<number, number[]> = {};
  for (let i = 0; i < N; i++) {
    const num = indexToNumber(game, i);
    const totalFrom = transitionTotals[i] ?? 0;
    if (totalFrom === 0) {
      transitionTopNext[num] = [];
      continue;
    }
    const rowOffset = i * N;
    const candidates: Array<{ num: number; count: number }> = [];
    for (let j = 0; j < N; j++) {
      candidates.push({ num: indexToNumber(game, j), count: transitionCounts[rowOffset + j] ?? 0 });
    }
    candidates.sort((a, b) => b.count - a.count || a.num - b.num);
    transitionTopNext[num] = candidates.slice(0, 5).map((c) => c.num);
  }

  const avgSum = totalDraws > 0 ? sums.reduce((acc, s) => acc + s, 0) / totalDraws : 0;
  const stdSum =
    totalDraws > 1
      ? Math.sqrt(
          sums.reduce((acc, s) => {
            const diff = s - avgSum;
            return acc + diff * diff;
          }, 0) /
            (totalDraws - 1),
        )
      : 0;

  const lastDraw = draws[totalDraws - 1] ?? null;

function computeMedian(sortedValues: number[]): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) {
    return sortedValues[mid] ?? 0;
  }
  return ((sortedValues[mid - 1] ?? 0) + (sortedValues[mid] ?? 0)) / 2;
}

function downsampleSeries<T>(points: T[], maxPoints = 200): T[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const out: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = i === maxPoints - 1 ? points.length - 1 : Math.round(i * step);
    const pt = points[idx];
    if (pt !== undefined) out.push(pt);
  }
  return out;
}

function computePrizeTierStats(game: GameId, draws: Draw[]): PrizeTierStat[] {
  const cfg = getGameConfig(game);
  return cfg.prizeHits.map((hits) => {
    let description = `${hits} acertos`;
    let drawsWithTier = 0;
    let drawsWithWinners = 0;
    let totalWinners = 0;
    let totalPaid = 0;
    let minPrizeWhenWon = Infinity;
    let maxPrizeWhenWon = 0;
    let maxPrizeConcurso: number | null = null;
    let maxPrizeDate: string | null = null;
    const paidPrizes: number[] = [];
    const series: PrizeTierSeriesPoint[] = [];

    for (const draw of draws) {
      const tier = draw.prizeTiers.find((t) => t.hits === hits);
      if (!tier) continue;
      drawsWithTier++;
      if (tier.description) {
        description = tier.description;
      }
      totalWinners += tier.winners;
      if (tier.winners > 0 && tier.prize > 0) {
        drawsWithWinners++;
        paidPrizes.push(tier.prize);
        totalPaid += tier.winners * tier.prize;
        if (tier.prize < minPrizeWhenWon) minPrizeWhenWon = tier.prize;
        if (tier.prize > maxPrizeWhenWon) {
          maxPrizeWhenWon = tier.prize;
          maxPrizeConcurso = draw.concurso;
          maxPrizeDate = draw.date;
        }
        series.push({
          concurso: draw.concurso,
          date: draw.date,
          prize: tier.prize,
          winners: tier.winners,
        });
      }
    }

    const sortedPrizes = paidPrizes.slice().sort((a, b) => a - b);
    const sumPaidPrizes = paidPrizes.reduce((acc, p) => acc + p, 0);

    return {
      hits,
      description,
      drawsWithTier,
      drawsWithWinners,
      winDrawRate: drawsWithTier > 0 ? drawsWithWinners / drawsWithTier : 0,
      avgPrizeWhenWon: paidPrizes.length > 0 ? sumPaidPrizes / paidPrizes.length : 0,
      medianPrizeWhenWon: computeMedian(sortedPrizes),
      minPrizeWhenWon: paidPrizes.length > 0 ? minPrizeWhenWon : 0,
      maxPrizeWhenWon,
      maxPrizeConcurso,
      maxPrizeDate,
      avgWinnersPerDraw: drawsWithTier > 0 ? totalWinners / drawsWithTier : 0,
      totalWinners,
      totalPaid,
      series: downsampleSeries(series, 200),
    };
  });
}

  const prizeTierStats = computePrizeTierStats(game, draws);

  return {
    game,
    totalDraws,
    windowSize: totalDraws,
    latestConcurso: lastDraw?.concurso ?? null,
    latestDate: lastDraw?.date ?? null,
    numberStats,
    chiSquare: {
      statistic: chiSquareStat,
      degreesOfFreedom: df,
      pValue,
      isUniform: pValue >= 0.05,
    },
    distributions: {
      oddCount: buildCountDistribution(oddCounts, totalDraws),
      sumBuckets: buildSumBuckets(sums, game),
      frameCount: buildCountDistribution(frameCounts, totalDraws),
      repeatCount: buildCountDistribution(repeatCounts, repeatSamples),
      maxConsecutive: buildCountDistribution(consecCounts, totalDraws),
      primeCount: buildCountDistribution(primeCounts, totalDraws),
      fibonacciCount: buildCountDistribution(fibCounts, totalDraws),
    },
    summaryMetrics: {
      avgSum,
      stdSum,
      avgOdd: totalDraws > 0 ? sumOdd / totalDraws : 0,
      avgFrame: totalDraws > 0 ? sumFrame / totalDraws : 0,
      avgRepeat: repeatSamples > 0 ? sumRepeat / repeatSamples : 0,
      avgVariance: totalDraws > 0 ? sumVariance / totalDraws : 0,
    },
    topPairs,
    transitionTopNext,
    prizeHistory,
    prizeTierStats,
  };
}
