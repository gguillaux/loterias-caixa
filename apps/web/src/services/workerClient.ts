import type {
  BacktestOptions,
  BacktestResult,
  BetsBacktestOptions,
  ComputePredictionOptions,
  Draw,
  GameId,
  GenerateBetsOptions,
  GeneratedBet,
  PredictionReport,
  StatsReport,
} from '@loterias/core';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

class AnalyticsWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/analytics.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
        const { id, ok, result, error } = event.data;
        const call = this.pending.get(id);
        if (!call) return;
        this.pending.delete(id);
        if (ok) {
          call.resolve(result);
        } else {
          call.reject(new Error(error ?? 'Worker error'));
        }
      };
      this.worker.onerror = (err) => {
        this.worker?.terminate();
        this.worker = null;
        for (const call of this.pending.values()) {
          call.reject(err);
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private call<T>(payload: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.ensureWorker().postMessage({ ...payload, id });
    });
  }

  computeStats(game: GameId, draws: Draw[], windowSize: number | 'all'): Promise<StatsReport> {
    return this.call<StatsReport>({ type: 'stats', game, draws, windowSize });
  }

  computePrediction(
    game: GameId,
    draws: Draw[],
    options: ComputePredictionOptions,
  ): Promise<PredictionReport> {
    return this.call<PredictionReport>({ type: 'prediction', game, draws, options });
  }

  generateSmartBets(
    game: GameId,
    prediction: PredictionReport,
    latestDraw: Draw | null,
    options: GenerateBetsOptions,
  ): Promise<GeneratedBet[]> {
    return this.call<GeneratedBet[]>({ type: 'generate', game, prediction, latestDraw, options });
  }

  runBacktest(game: GameId, draws: Draw[], options: BacktestOptions): Promise<BacktestResult> {
    return this.call<BacktestResult>({ type: 'backtest', game, draws, options });
  }

  runBetsBacktest(
    game: GameId,
    bets: number[][],
    draws: Draw[],
    options: BetsBacktestOptions,
  ): Promise<BacktestResult> {
    return this.call<BacktestResult>({ type: 'backtestBets', game, bets, draws, options });
  }
}

export const analyticsWorker = new AnalyticsWorkerClient();
