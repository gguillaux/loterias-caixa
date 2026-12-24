import {
  computePrediction,
  computeStats,
  generateSmartBets,
  runBetsBacktest,
  runWalkForwardBacktest,
  type BacktestOptions,
  type BetsBacktestOptions,
  type ComputePredictionOptions,
  type Draw,
  type GameId,
  type GenerateBetsOptions,
  type PredictionReport,
} from '@loterias/core';

export type WorkerRequest =
  | { id: number; type: 'stats'; game: GameId; draws: Draw[]; windowSize: number | 'all' }
  | { id: number; type: 'prediction'; game: GameId; draws: Draw[]; options: ComputePredictionOptions }
  | {
      id: number;
      type: 'generate';
      game: GameId;
      prediction: PredictionReport;
      latestDraw: Draw | null;
      options: GenerateBetsOptions;
    }
  | { id: number; type: 'backtest'; game: GameId; draws: Draw[]; options: BacktestOptions }
  | {
      id: number;
      type: 'backtestBets';
      game: GameId;
      bets: number[][];
      draws: Draw[];
      options: BetsBacktestOptions;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    let result: unknown;
    switch (req.type) {
      case 'stats':
        result = computeStats(req.game, req.draws, req.windowSize);
        break;
      case 'prediction':
        result = computePrediction(req.game, req.draws, req.options);
        break;
      case 'generate':
        result = generateSmartBets(req.game, req.prediction, req.latestDraw, req.options);
        break;
      case 'backtest':
        result = runWalkForwardBacktest(req.game, req.draws, req.options);
        break;
      case 'backtestBets':
        result = runBetsBacktest(req.game, req.bets, req.draws, req.options);
        break;
    }
    self.postMessage({ id: req.id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
