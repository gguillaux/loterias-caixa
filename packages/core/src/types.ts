export type GameId = 'lotofacil' | 'lotomania' | 'megasena';

export interface GameConfig {
  id: GameId;
  name: string;
  minNumber: number;
  maxNumber: number;
  numberCount: number;
  drawSize: number;
  defaultBetSize: number;
  minBetSize: number;
  maxBetSize: number;
  gridRows: number;
  gridCols: number;
  prizeHits: number[];
  accentColor: string;
  sumBucketSize: number;
}

export interface PrizeTier {
  faixa: number;
  description: string;
  hits: number | null;
  winners: number;
  prize: number;
}

export interface Draw {
  game: GameId;
  concurso: number;
  date: string;
  nextDate: string | null;
  numbers: number[];
  drawOrder: number[];
  accumulated: boolean;
  totalCollected: number;
  estimatedNextPrize: number;
  accumulatedNextPrize: number;
  prizeTiers: PrizeTier[];
  location: string;
}

export type NumberStatus = 'hot' | 'cold' | 'neutral';

export interface NumberStat {
  number: number;
  label: string;
  count: number;
  frequency: number;
  expectedFrequency: number;
  deviation: number;
  zScore: number;
  currentDelay: number;
  meanGap: number;
  maxGap: number;
  overdueRatio: number;
  status: NumberStatus;
  recentAppearances: number[];
}

export interface PairStat {
  a: number;
  b: number;
  count: number;
  rate: number;
}

export interface DistributionItem {
  label: string;
  value: number;
  count: number;
  rate: number;
}

export interface PrizeHistoryPoint {
  concurso: number;
  date: string;
  topTierWinners: number;
  topTierPrize: number;
  totalCollected: number;
  estimatedNextPrize: number;
  accumulated: boolean;
}

export interface PrizeTierSeriesPoint {
  concurso: number;
  date: string;
  prize: number;
  winners: number;
}

export interface PrizeTierStat {
  hits: number;
  description: string;
  drawsWithTier: number;
  drawsWithWinners: number;
  winDrawRate: number;
  avgPrizeWhenWon: number;
  medianPrizeWhenWon: number;
  minPrizeWhenWon: number;
  maxPrizeWhenWon: number;
  maxPrizeConcurso: number | null;
  maxPrizeDate: string | null;
  avgWinnersPerDraw: number;
  totalWinners: number;
  totalPaid: number;
  series: PrizeTierSeriesPoint[];
}

export interface StatsReport {
  game: GameId;
  totalDraws: number;
  windowSize: number;
  latestConcurso: number | null;
  latestDate: string | null;
  numberStats: NumberStat[];
  chiSquare: {
    statistic: number;
    degreesOfFreedom: number;
    pValue: number;
    isUniform: boolean;
  };
  distributions: {
    oddCount: DistributionItem[];
    sumBuckets: DistributionItem[];
    frameCount: DistributionItem[];
    repeatCount: DistributionItem[];
    maxConsecutive: DistributionItem[];
    primeCount: DistributionItem[];
    fibonacciCount: DistributionItem[];
  };
  summaryMetrics: {
    avgSum: number;
    stdSum: number;
    avgOdd: number;
    avgFrame: number;
    avgRepeat: number;
    avgVariance: number;
  };
  topPairs: PairStat[];
  transitionTopNext: Record<number, number[]>;
  prizeHistory: PrizeHistoryPoint[];
  prizeTierStats: PrizeTierStat[];
}

export type PredictionModelId = 'frequency' | 'overdue' | 'markov' | 'ensemble';

export interface EnsembleWeights {
  frequency: number;
  overdue: number;
  markov: number;
}

export interface NumberPrediction {
  number: number;
  label: string;
  score: number;
  probability: number;
  rank: number;
  factors: {
    frequency: number;
    overdue: number;
    markov: number;
  };
  reasons: string[];
}

export interface PredictionReport {
  game: GameId;
  model: PredictionModelId;
  basedOnDraws: number;
  latestConcurso: number | null;
  weights: EnsembleWeights;
  numbers: NumberPrediction[];
}

export interface BetConstraints {
  oddMin?: number;
  oddMax?: number;
  sumMin?: number;
  sumMax?: number;
  frameMin?: number;
  frameMax?: number;
  repeatMin?: number;
  repeatMax?: number;
  fixedNumbers?: number[];
  excludedNumbers?: number[];
}

export interface GeneratedBet {
  numbers: number[];
  avgScore: number;
  oddCount: number;
  sum: number;
  frameCount: number;
  repeatCount: number;
}

export interface SavedBet {
  id: string;
  game: GameId;
  name: string;
  numbers: number[];
  createdAt: string;
}

export interface BetRecentHit {
  concurso: number;
  date: string;
  hits: number;
  matched: number[];
}

export interface BetCheckSummary {
  betNumbers: number[];
  isCompleteBet: boolean;
  totalDrawsChecked: number;
  latestHitCount: number | null;
  bestHitCount: number;
  tierCounts: Record<number, number>;
  recentHits: BetRecentHit[];
}

export interface BacktestSeriesPoint {
  concurso: number;
  modelHits: number;
  randomHits: number;
}

export interface BacktestResult {
  game: GameId;
  model: PredictionModelId;
  evaluatedDraws: number;
  betSize: number;
  modelTierCounts: Record<number, number>;
  randomTierCounts: Record<number, number>;
  modelTotalPrizeHits: number;
  randomTotalPrizeHits: number;
  modelAvgHits: number;
  randomAvgHits: number;
  series: BacktestSeriesPoint[];
}

export type FetchJsonFn = (url: string, signal?: AbortSignal) => Promise<unknown>;

export interface DatabaseSnapshot {
  version: 1;
  exportedAt: string;
  draws: Draw[];
  savedBets: SavedBet[];
}
