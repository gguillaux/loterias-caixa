import {
  DEFAULT_ENSEMBLE_WEIGHTS,
  formatNumber,
  getGameConfig,
  type BacktestResult,
  type Draw,
  type EnsembleWeights,
  type GameId,
  type GeneratedBet,
  type PredictionModelId,
  type PredictionReport,
} from '@loterias/core';
import { AlertTriangle, BookmarkPlus, CheckCircle2, Play, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { ConceptLabel, InfoTip } from '../components/InfoTooltip';
import { LotteryGrid, type GridCellState } from '../components/LotteryGrid';
import type { ConceptId } from '../i18n/glossary';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { analyticsWorker } from '../services/workerClient';

interface PredictorPageProps {
  game: GameId;
  draws: Draw[];
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
  onSendToChecker: (numbers: number[]) => void;
  onSaveBet: (name: string, numbers: number[]) => void;
  onNotify: (msg: string) => void;
}

export function PredictorPage({
  game,
  draws,
  syncing,
  onSyncRecent,
  onSyncFull,
  onOpenDocs,
  onSendToChecker,
  onSaveBet,
  onNotify,
}: PredictorPageProps) {
  const { t } = useI18n();
  const cfg = getGameConfig(game);
  const gameRef = useRef<GameId>(game);
  gameRef.current = game;
  const backtestSeqRef = useRef(0);

  const [model, setModel] = useState<PredictionModelId>('ensemble');
  const [weights, setWeights] = useState<EnsembleWeights>({ ...DEFAULT_ENSEMBLE_WEIGHTS });
  const [prediction, setPrediction] = useState<PredictionReport | null>(null);
  const [locked, setLocked] = useState<number[]>([]);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [showAllRanked, setShowAllRanked] = useState(false);

  const [genCount, setGenCount] = useState<number>(5);
  const [betSize, setBetSize] = useState<number>(cfg.defaultBetSize);
  const [temperature, setTemperature] = useState<number>(1.3);
  const [oddMin, setOddMin] = useState<string>('');
  const [oddMax, setOddMax] = useState<string>('');
  const [sumMin, setSumMin] = useState<string>('');
  const [sumMax, setSumMax] = useState<string>('');
  const [frameMin, setFrameMin] = useState<string>('');
  const [frameMax, setFrameMax] = useState<string>('');
  const [repeatMin, setRepeatMin] = useState<string>('');
  const [repeatMax, setRepeatMax] = useState<string>('');
  const [generatedBets, setGeneratedBets] = useState<GeneratedBet[]>([]);
  const [genEmptyMsg, setGenEmptyMsg] = useState(false);

  const [testDraws, setTestDraws] = useState<number>(100);
  const [backtestMode, setBacktestMode] = useState<'model' | 'bets'>('model');
  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [backtestMeta, setBacktestMeta] = useState<{
    mode: 'model' | 'bets';
    runNumber: number;
    signature: string;
  } | null>(null);
  const [backtestRunCount, setBacktestRunCount] = useState<number>(0);
  const [backtesting, setBacktesting] = useState(false);

  const betsSignature = useMemo(
    () => generatedBets.map((b) => b.numbers.join(',')).join('|'),
    [generatedBets],
  );
  const currentSignature =
    backtestMode === 'bets'
      ? `bets:${testDraws}:${betsSignature}`
      : `model:${model}:${weights.frequency.toFixed(2)}:${weights.overdue.toFixed(2)}:${weights.markov.toFixed(2)}:${betSize}:${testDraws}`;
  const isBacktestStale =
    backtestMeta !== null &&
    (backtestMeta.mode !== backtestMode || backtestMeta.signature !== currentSignature);

  useEffect(() => {
    setBetSize(cfg.defaultBetSize);
    setLocked([]);
    setExcluded([]);
    setGeneratedBets([]);
    setBacktestMode('model');
    setBacktest(null);
    setBacktestMeta(null);
    setBacktestRunCount(0);
    setBacktesting(false);
    setShowAllRanked(false);
    backtestSeqRef.current++;
  }, [game, cfg.defaultBetSize]);

  useEffect(() => {
    if (draws.length === 0) {
      setPrediction(null);
      return;
    }
    let active = true;
    analyticsWorker
      .computePrediction(game, draws, { model, weights })
      .then((res) => {
        if (active) setPrediction(res);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [game, draws, model, weights]);

  const toggleGridNumber = (num: number) => {
    if (locked.includes(num)) {
      setLocked((prev) => prev.filter((n) => n !== num));
      setExcluded((prev) => [...prev, num]);
    } else if (excluded.includes(num)) {
      setExcluded((prev) => prev.filter((n) => n !== num));
    } else if (locked.length >= betSize) {
      onNotify(t('maxLockedNotice').replace('{max}', String(betSize)));
    } else {
      setLocked((prev) => [...prev, num]);
    }
  };

  const cellMap = useMemo(() => {
    const map = new Map<number, GridCellState>();
    if (!prediction) return map;
    for (const p of prediction.numbers) {
      map.set(p.number, {
        value: p.number,
        label: p.label,
        meta: `${p.score.toFixed(0)}`,
        heat: p.score / 100,
        heatColor: 'accent',
        locked: locked.includes(p.number),
        excluded: excluded.includes(p.number),
      });
    }
    return map;
  }, [prediction, locked, excluded]);

  if (draws.length === 0) {
    return (
      <EmptyState
        syncing={syncing}
        onSyncRecent={onSyncRecent}
        onSyncFull={onSyncFull}
        onOpenDocs={onOpenDocs}
      />
    );
  }

  const parseOptInt = (v: string): number | undefined => {
    const trimmed = v.trim();
    if (!trimmed) return undefined;
    const n = Number.parseInt(trimmed, 10);
    return Number.isFinite(n) ? n : undefined;
  };

  const handleRunBacktest = async (
    overrideMode?: 'model' | 'bets',
    overrideBets?: GeneratedBet[],
  ) => {
    const modeToRun = overrideMode ?? backtestMode;
    const betsToRun = overrideBets ?? generatedBets;
    if (modeToRun === 'bets' && betsToRun.length === 0) {
      onNotify(t('backtestNoBetsHint'));
      return;
    }

    const seq = ++backtestSeqRef.current;
    const targetGame = game;
    const seed = (Date.now() ^ Math.imul(seq, 2654435761)) >>> 0;
    const runSignature =
      modeToRun === 'bets'
        ? `bets:${testDraws}:${betsToRun.map((b) => b.numbers.join(',')).join('|')}`
        : `model:${model}:${weights.frequency.toFixed(2)}:${weights.overdue.toFixed(2)}:${weights.markov.toFixed(2)}:${betSize}:${testDraws}`;

    setBacktesting(true);
    try {
      const res =
        modeToRun === 'bets'
          ? await analyticsWorker.runBetsBacktest(
              targetGame,
              betsToRun.map((b) => b.numbers),
              draws,
              { model, testDraws, seed },
            )
          : await analyticsWorker.runBacktest(targetGame, draws, {
              model,
              weights,
              testDraws,
              betSize,
              seed,
            });
      if (gameRef.current === targetGame && backtestSeqRef.current === seq) {
        const nextRun = backtestRunCount + 1;
        setBacktest(res);
        setBacktestRunCount(nextRun);
        setBacktestMeta({ mode: modeToRun, runNumber: nextRun, signature: runSignature });
      }
    } finally {
      if (gameRef.current === targetGame && backtestSeqRef.current === seq) {
        setBacktesting(false);
      }
    }
  };

  const handleGenerate = async () => {
    if (!prediction) return;
    const latest = draws[draws.length - 1] ?? null;
    const bets = await analyticsWorker.generateSmartBets(game, prediction, latest, {
      count: genCount,
      betSize,
      temperature,
      constraints: {
        oddMin: parseOptInt(oddMin),
        oddMax: parseOptInt(oddMax),
        sumMin: parseOptInt(sumMin),
        sumMax: parseOptInt(sumMax),
        frameMin: parseOptInt(frameMin),
        frameMax: parseOptInt(frameMax),
        repeatMin: parseOptInt(repeatMin),
        repeatMax: parseOptInt(repeatMax),
        fixedNumbers: locked,
        excludedNumbers: excluded,
      },
    });
    setGeneratedBets(bets);
    setGenEmptyMsg(bets.length === 0);
    if (bets.length > 0) {
      setBacktestMode('bets');
      if (backtest !== null) {
        void handleRunBacktest('bets', bets);
      }
    }
  };

  const REASON_CONCEPTS: Record<string, ConceptId> = {
    hot_recent: 'reasonHot',
    cold_recent: 'reasonCold',
    overdue_above_avg: 'reasonOverdue',
    strong_markov_affinity: 'reasonMarkov',
    balanced_signal: 'reasonBalanced',
  };

  const activeBacktestMode = backtestMeta?.mode ?? backtestMode;
  const modelLabel = activeBacktestMode === 'bets' ? t('generatedBetsLabel') : t('chartModel');
  const randomLabel = t('chartRandom');
  const backtestTierData = backtest
    ? cfg.prizeHits.map((h) => ({
        tier: `${h}`,
        [modelLabel]: backtest.modelTierCounts[h] ?? 0,
        [randomLabel]: backtest.randomTierCounts[h] ?? 0,
      }))
    : [];
  const backtestSeriesData = backtest
    ? backtest.series.map((pt) => ({
        concurso: pt.concurso,
        [modelLabel]: pt.modelHits,
        [randomLabel]: pt.randomHits,
      }))
    : [];

  return (
    <>
      <div className="disclaimer">
        <AlertTriangle size={20} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <strong>{t('disclaimerTitle')}</strong>
          <span>{t('disclaimerBody')}</span>
          {onOpenDocs && (
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-sm" onClick={onOpenDocs}>
                📖 {t('readScienceGuide')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Model Selector & Weights */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">{t('modelLabel')}</h3>
            <div className="card-subtitle tabular">
              {prediction ? `${prediction.basedOnDraws} ${t('draws')} • #${prediction.latestConcurso}` : ''}
            </div>
          </div>
          <div className="segmented">
            <InfoTip concept="ensemble">
              <button type="button" className={model === 'ensemble' ? 'active' : ''} onClick={() => setModel('ensemble')}>
                {t('modelEnsemble')}
              </button>
            </InfoTip>
            <InfoTip concept="ewma">
              <button type="button" className={model === 'frequency' ? 'active' : ''} onClick={() => setModel('frequency')}>
                {t('modelFrequency')}
              </button>
            </InfoTip>
            <InfoTip concept="overdueModel">
              <button type="button" className={model === 'overdue' ? 'active' : ''} onClick={() => setModel('overdue')}>
                {t('modelOverdue')}
              </button>
            </InfoTip>
            <InfoTip concept="markov">
              <button type="button" className={model === 'markov' ? 'active' : ''} onClick={() => setModel('markov')}>
                {t('modelMarkov')}
              </button>
            </InfoTip>
          </div>
        </div>

        {model === 'ensemble' && (
          <div className="grid-3">
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <ConceptLabel concept="ewma" label={t('weightFreq')} />
                <span className="tabular">{Math.round((prediction?.weights.frequency ?? 0) * 100)}%</span>
              </div>
              <div className="slider-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(weights.frequency * 100)}
                  onChange={(e) => setWeights((w) => ({ ...w, frequency: Number(e.target.value) / 100 }))}
                />
              </div>
            </div>
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <ConceptLabel concept="overdueModel" label={t('weightOverdue')} />
                <span className="tabular">{Math.round((prediction?.weights.overdue ?? 0) * 100)}%</span>
              </div>
              <div className="slider-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(weights.overdue * 100)}
                  onChange={(e) => setWeights((w) => ({ ...w, overdue: Number(e.target.value) / 100 }))}
                />
              </div>
            </div>
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <ConceptLabel concept="markov" label={t('weightMarkov')} />
                <span className="tabular">{Math.round((prediction?.weights.markov ?? 0) * 100)}%</span>
              </div>
              <div className="slider-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(weights.markov * 100)}
                  onChange={(e) => setWeights((w) => ({ ...w, markov: Number(e.target.value) / 100 }))}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Score Heatmap + Ranked Table */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('likelihoodGrid')}</h3>
              <div className="card-subtitle">{t('lockHint')}</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {locked.length > 0 && (
                <span className="badge badge-success">
                  {t('fixed')}: {locked.length}
                </span>
              )}
              {excluded.length > 0 && (
                <span className="badge badge-danger">
                  {t('excluded')}: {excluded.length}
                </span>
              )}
            </div>
          </div>
          <LotteryGrid game={game} cells={cellMap} onSelect={toggleGridNumber} ariaLabel={t('likelihoodGrid')} />
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('topRanked')}</h3>
              <div
                style={{
                  fontSize: '0.73rem',
                  color: 'var(--text-muted)',
                  marginTop: 3,
                }}
              >
                🔴 {t('legendFreq')} • 🟠 {t('legendDelay')} • 🔵 {t('legendMarkov')}
              </div>
            </div>
            {(prediction?.numbers.length ?? 0) > 25 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowAllRanked((prev) => !prev)}
              >
                {showAllRanked
                  ? t('showTop25')
                  : t('showAllNumbers').replace('{count}', String(prediction?.numbers.length ?? 0))}
              </button>
            )}
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('numbers')}</th>
                  <th>
                    <ConceptLabel concept="score" label={t('score')} />
                  </th>
                  <th>
                    <ConceptLabel concept="factorBars" label={t('freqDelayMarkovHeader')} />
                  </th>
                  <th>Info</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {(showAllRanked ? (prediction?.numbers ?? []) : (prediction?.numbers ?? []).slice(0, 25)).map((p) => (
                  <tr key={p.number}>
                    <td>{p.rank}</td>
                    <td>
                      <span className="ball ball-sm">{p.label}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>{p.score.toFixed(1)}</td>
                    <td>
                      <InfoTip
                        title={`${t('numbers')} ${p.label} — ${t('score')} ${p.score.toFixed(1)}`}
                        body={`🔴 ${t('legendFreq')}: ${p.factors.frequency.toFixed(1)} • 🟠 ${t('legendDelay')}: ${p.factors.overdue.toFixed(1)} • 🔵 ${t('legendMarkov')}: ${p.factors.markov.toFixed(1)}`}
                        example={
                          model === 'ensemble'
                            ? `${t('weightsShort')}: ${Math.round((prediction?.weights.frequency ?? 0) * 100)}% / ${Math.round((prediction?.weights.overdue ?? 0) * 100)}% / ${Math.round((prediction?.weights.markov ?? 0) * 100)}%`
                            : undefined
                        }
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div className="factor-bar">
                            <span style={{ width: `${p.factors.frequency}%`, background: '#ef4444' }} />
                          </div>
                          <div className="factor-bar">
                            <span style={{ width: `${p.factors.overdue}%`, background: '#f59e0b' }} />
                          </div>
                          <div className="factor-bar">
                            <span style={{ width: `${p.factors.markov}%`, background: '#38bdf8' }} />
                          </div>
                        </div>
                      </InfoTip>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {p.reasons.map((r) => (
                          <InfoTip key={r} concept={REASON_CONCEPTS[r] ?? 'reasonBalanced'}>
                            <span className="badge" style={{ fontSize: '0.68rem' }}>
                              {t(`reason_${r}` as TranslationKey)}
                            </span>
                          </InfoTip>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Smart Bet Generator */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} color="var(--accent)" />
            {t('betGenerator')}
          </h3>
          <button type="button" className="btn btn-primary" onClick={handleGenerate}>
            <Sparkles size={15} />
            {t('generateBtn')}
          </button>
        </div>

        <div className="form-grid" style={{ marginBottom: 16 }}>
          <label className="field">
            {t('numGames')}
            <input className="input tabular" type="number" min={1} max={20} value={genCount} onChange={(e) => setGenCount(Number(e.target.value) || 1)} />
          </label>
          <label className="field">
            {t('betSize')}
            <input
              className="input tabular"
              type="number"
              min={cfg.minBetSize}
              max={cfg.maxBetSize}
              disabled={cfg.minBetSize === cfg.maxBetSize}
              value={betSize}
              onChange={(e) => setBetSize(Number(e.target.value) || cfg.defaultBetSize)}
            />
          </label>
          <label className="field">
            <ConceptLabel concept="temperature" label={`${t('temperature')} (${temperature.toFixed(1)})`} />
            <input
              type="range"
              min={0.4}
              max={3.0}
              step={0.1}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </label>
          <label className="field">
            <ConceptLabel concept="oddEven" label={t('oddRange')} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input tabular" style={{ width: '100%' }} placeholder="min" value={oddMin} onChange={(e) => setOddMin(e.target.value)} />
              <input className="input tabular" style={{ width: '100%' }} placeholder="max" value={oddMax} onChange={(e) => setOddMax(e.target.value)} />
            </div>
          </label>
          <label className="field">
            <ConceptLabel concept="sum" label={t('sumRange')} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input tabular" style={{ width: '100%' }} placeholder="min" value={sumMin} onChange={(e) => setSumMin(e.target.value)} />
              <input className="input tabular" style={{ width: '100%' }} placeholder="max" value={sumMax} onChange={(e) => setSumMax(e.target.value)} />
            </div>
          </label>
          <label className="field">
            <ConceptLabel concept="frame" label={t('frameRange')} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input tabular" style={{ width: '100%' }} placeholder="min" value={frameMin} onChange={(e) => setFrameMin(e.target.value)} />
              <input className="input tabular" style={{ width: '100%' }} placeholder="max" value={frameMax} onChange={(e) => setFrameMax(e.target.value)} />
            </div>
          </label>
          <label className="field">
            <ConceptLabel concept="repeats" label={t('repeatRange')} />
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input tabular" style={{ width: '100%' }} placeholder="min" value={repeatMin} onChange={(e) => setRepeatMin(e.target.value)} />
              <input className="input tabular" style={{ width: '100%' }} placeholder="max" value={repeatMax} onChange={(e) => setRepeatMax(e.target.value)} />
            </div>
          </label>
        </div>

        {genEmptyMsg && <div className="badge badge-warning">{t('noBetsGenerated')}</div>}

        {generatedBets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {generatedBets.map((bet, idx) => (
              <div
                key={idx}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <strong className="tabular">#{idx + 1}</strong>
                    <span className="badge badge-accent tabular">{t('score')} {bet.avgScore}</span>
                    <span className="badge tabular">{t('badgeOdd')} {bet.oddCount}</span>
                    <span className="badge tabular">{t('badgeSum')} {bet.sum}</span>
                    <span className="badge tabular">{t('badgeFrame')} {bet.frameCount}</span>
                    <span className="badge tabular">{t('badgeRepeat')} {bet.repeatCount}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onSaveBet(`${model.toUpperCase()} #${idx + 1}`, bet.numbers)}
                    >
                      <BookmarkPlus size={13} />
                      {t('saveBet')}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSendToChecker(bet.numbers)}>
                      <CheckCircle2 size={13} />
                      {t('sendToChecker')}
                    </button>
                  </div>
                </div>
                <div className="balls-row" style={{ gap: 5 }}>
                  {bet.numbers.map((n) => (
                    <span key={n} className="ball ball-sm">
                      {formatNumber(n)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Walk-Forward / Bets Backtest */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <ConceptLabel concept="backtest" label={t('backtestTitle')} />
            </h3>
            <div className="card-subtitle">
              {backtestMode === 'bets' ? t('backtestBetsDesc') : t('backtestDesc')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="segmented">
              <InfoTip concept="backtest">
                <button
                  type="button"
                  className={backtestMode === 'model' ? 'active' : ''}
                  onClick={() => setBacktestMode('model')}
                >
                  {t('backtestModeModel')}
                </button>
              </InfoTip>
              <InfoTip concept="betsBacktest">
                <button
                  type="button"
                  className={backtestMode === 'bets' ? 'active' : ''}
                  disabled={generatedBets.length === 0}
                  onClick={() => setBacktestMode('bets')}
                >
                  {t('backtestModeBets')} ({generatedBets.length})
                </button>
              </InfoTip>
            </div>
            <select className="select tabular" value={testDraws} onChange={(e) => setTestDraws(Number(e.target.value))}>
              <option value={50}>50 {t('draws')}</option>
              <option value={100}>100 {t('draws')}</option>
              <option value={200}>200 {t('draws')}</option>
            </select>
            <button
              type="button"
              className="btn btn-primary"
              disabled={backtesting || (backtestMode === 'bets' && generatedBets.length === 0)}
              onClick={() => void handleRunBacktest()}
            >
              <Play size={14} />
              {backtesting ? t('runningBacktest') : t('runBacktest')}
            </button>
          </div>
        </div>

        {backtest && backtestMeta && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            <span className="badge badge-accent tabular">
              {t('backtestRunMeta')
                .replace('{run}', String(backtestMeta.runNumber))
                .replace('{draws}', String(backtest.evaluatedDraws))
                .replace('{size}', String(backtest.betSize))}
            </span>
            {isBacktestStale && (
              <span className="badge badge-warning">{t('backtestStale')}</span>
            )}
          </div>
        )}

        {backtest && (
          <>
            <div className="grid-4" style={{ marginBottom: 16 }}>
              <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="kpi-label">{t('modelAvgHits')}</div>
                <div className="kpi-value tabular" style={{ color: 'var(--accent)' }}>
                  {backtest.modelAvgHits.toFixed(2)}
                </div>
              </div>
              <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="kpi-label">{t('randomAvgHits')}</div>
                <div className="kpi-value tabular">{backtest.randomAvgHits.toFixed(2)}</div>
              </div>
              <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="kpi-label">{t('modelPrizeHits')}</div>
                <div className="kpi-value tabular">{backtest.modelTotalPrizeHits}</div>
              </div>
              <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="kpi-label">{t('randomPrizeHits')}</div>
                <div className="kpi-value tabular">{backtest.randomTotalPrizeHits}</div>
              </div>
            </div>

            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <BarChart data={backtestTierData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="tier" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                  <Legend />
                  <Bar dataKey={modelLabel} fill="var(--accent)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey={randomLabel} fill="#64748b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {backtestSeriesData.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div className="kpi-label" style={{ marginBottom: 8 }}>{t('backtestSeriesTitle')}</div>
                <div style={{ width: '100%', height: 220 }}>
                  <ResponsiveContainer>
                    <LineChart data={backtestSeriesData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="concurso" stroke="var(--text-muted)" fontSize={11} />
                      <YAxis stroke="var(--text-muted)" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                      <Legend />
                      <Line type="monotone" dataKey={modelLabel} stroke="var(--accent)" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey={randomLabel} stroke="#64748b" dot={false} strokeWidth={1.5} strokeDasharray="4 4" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
