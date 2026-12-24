import { formatNumber, getGameConfig, type GameId, type StatsReport } from '@loterias/core';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { ConceptLabel, InfoTip } from '../components/InfoTooltip';
import { LotteryGrid, type GridCellState } from '../components/LotteryGrid';
import { useI18n } from '../i18n/I18nContext';

interface StatisticsPageProps {
  game: GameId;
  stats: StatsReport | null;
  windowSize: number | 'all';
  onWindowChange: (win: number | 'all') => void;
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
}

type HeatmapMode = 'frequency' | 'delay' | 'zscore';

const WINDOW_OPTIONS: Array<number | 'all'> = [10, 25, 50, 100, 500, 'all'];

export function StatisticsPage({
  game,
  stats,
  windowSize,
  onWindowChange,
  syncing,
  onSyncRecent,
  onSyncFull,
  onOpenDocs,
}: StatisticsPageProps) {
  const { t, locale, formatPercent } = useI18n();
  const cfg = getGameConfig(game);
  const [mode, setMode] = useState<HeatmapMode>('frequency');
  const [selectedNum, setSelectedNum] = useState<number>(cfg.minNumber);

  useEffect(() => {
    setSelectedNum(cfg.minNumber);
  }, [game, cfg.minNumber]);

  const cellMap = useMemo(() => {
    const map = new Map<number, GridCellState>();
    if (!stats) return map;

    const list = stats.numberStats;
    const minFreq = Math.min(...list.map((s) => s.frequency));
    const maxFreq = Math.max(...list.map((s) => s.frequency));
    const maxDelay = Math.max(1, ...list.map((s) => s.currentDelay));
    const maxAbsZ = Math.max(0.5, ...list.map((s) => Math.abs(s.zScore)));

    for (const s of list) {
      let heat = 0.5;
      let heatColor: GridCellState['heatColor'] = 'accent';
      let meta = '';
      if (mode === 'frequency') {
        heat = maxFreq > minFreq ? (s.frequency - minFreq) / (maxFreq - minFreq) : 0.5;
        heatColor = 'accent';
        meta = `${(s.frequency * 100).toFixed(0)}%`;
      } else if (mode === 'delay') {
        heat = s.currentDelay / maxDelay;
        heatColor = 'delay';
        meta = `${s.currentDelay}`;
      } else {
        heat = Math.abs(s.zScore) / maxAbsZ;
        heatColor = s.zScore >= 0 ? 'hot' : 'cold';
        meta = `${s.zScore >= 0 ? '+' : ''}${s.zScore.toFixed(1)}`;
      }
      map.set(s.number, {
        value: s.number,
        label: s.label,
        meta,
        heat,
        heatColor,
        selected: s.number === selectedNum,
      });
    }
    return map;
  }, [stats, mode, selectedNum]);

  if (!stats || stats.totalDraws === 0) {
    return (
      <EmptyState
        syncing={syncing}
        onSyncRecent={onSyncRecent}
        onSyncFull={onSyncFull}
        onOpenDocs={onOpenDocs}
      />
    );
  }

  const selectedStat =
    stats.numberStats.find((s) => s.number === selectedNum) ?? stats.numberStats[0]!;
  const followers = stats.transitionTopNext[selectedStat.number] ?? [];

  const freqChartData = stats.numberStats.map((s) => ({
    name: s.label,
    pct: Number((s.frequency * 100).toFixed(2)),
    delay: s.currentDelay,
    count: s.count,
  }));
  const expectedPct = Number(((stats.numberStats[0]?.expectedFrequency ?? 0) * 100).toFixed(2));

  return (
    <>
      {/* Controls bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="card-subtitle">
            <ConceptLabel concept="analysisWindow" label={`${t('windowLabel')}:`} />
          </span>
          <div className="segmented">
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={String(opt)}
                type="button"
                className={windowSize === opt ? 'active' : ''}
                onClick={() => onWindowChange(opt)}
              >
                {opt === 'all' ? t('allDraws') : `${opt}`}
              </button>
            ))}
          </div>
          <span className="badge tabular">
            {stats.totalDraws.toLocaleString(locale)} {t('draws')}
          </span>
          <span className="badge tabular">
            <ConceptLabel
              concept="variance"
              label={`${t('varianceLabel')}: ${stats.summaryMetrics.avgVariance.toFixed(1)}`}
            />
          </span>
        </div>

        <div className="segmented">
          <InfoTip concept="expectedFreq">
            <button type="button" className={mode === 'frequency' ? 'active' : ''} onClick={() => setMode('frequency')}>
              {t('viewFrequency')}
            </button>
          </InfoTip>
          <InfoTip concept="currentDelay">
            <button type="button" className={mode === 'delay' ? 'active' : ''} onClick={() => setMode('delay')}>
              {t('viewDelay')}
            </button>
          </InfoTip>
          <InfoTip concept="zScore">
            <button type="button" className={mode === 'zscore' ? 'active' : ''} onClick={() => setMode('zscore')}>
              {t('viewZScore')}
            </button>
          </InfoTip>
        </div>
      </div>

      {/* Heatmap + Selected Number Inspector */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              {mode === 'frequency'
                ? t('viewFrequency')
                : mode === 'delay'
                  ? t('viewDelay')
                  : t('viewZScore')}
            </h3>
            <span className="card-subtitle">
              {stats.latestConcurso ? `#${stats.latestConcurso}` : ''}
            </span>
          </div>
          <LotteryGrid
            game={game}
            cells={cellMap}
            onSelect={setSelectedNum}
            ariaLabel={t('viewFrequency')}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="ball">{selectedStat.label}</span>
              <div>
                <h3 className="card-title">{t('numberDetails')}</h3>
                <div className="card-subtitle tabular">
                  Z-Score: {selectedStat.zScore >= 0 ? '+' : ''}
                  {selectedStat.zScore.toFixed(2)}
                </div>
              </div>
            </div>
            <span
              className={`badge ${
                selectedStat.status === 'hot'
                  ? 'badge-danger'
                  : selectedStat.status === 'cold'
                    ? 'badge-accent'
                    : ''
              }`}
            >
              {selectedStat.status === 'hot'
                ? t('statusHot')
                : selectedStat.status === 'cold'
                  ? t('statusCold')
                  : t('statusNeutral')}
            </span>
          </div>

          <div className="grid-3" style={{ marginBottom: 16 }}>
            <div>
              <div className="kpi-label">{t('appearances')}</div>
              <div className="kpi-value tabular" style={{ fontSize: '1.2rem' }}>
                {selectedStat.count} ({formatPercent(selectedStat.frequency, 1)})
              </div>
              <div className="kpi-sub tabular">
                <ConceptLabel concept="expectedFreq" label={`${t('expected')}: ${formatPercent(selectedStat.expectedFrequency, 1)}`} />
              </div>
            </div>
            <div>
              <div className="kpi-label">
                <ConceptLabel concept="currentDelay" label={t('currentDelay')} />
              </div>
              <div className="kpi-value tabular" style={{ fontSize: '1.2rem' }}>
                {selectedStat.currentDelay}
              </div>
              <div className="kpi-sub tabular">
                <ConceptLabel concept="meanGap" label={`${t('meanGap')}: ${selectedStat.meanGap.toFixed(2)}`} />
              </div>
            </div>
            <div>
              <div className="kpi-label">
                <ConceptLabel concept="maxGap" label={t('maxGap')} />
              </div>
              <div className="kpi-value tabular" style={{ fontSize: '1.2rem' }}>
                {selectedStat.maxGap}
              </div>
              <div className="kpi-sub tabular">
                {t('ratioLabel')} {selectedStat.overdueRatio.toFixed(2)}x
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div className="kpi-label">
              <ConceptLabel concept="recent20" label={t('recent20')} />
            </div>
            <div className="sparkline">
              {selectedStat.recentAppearances.map((hit, i) => (
                <span key={i} className={`spark-dot ${hit ? 'hit' : ''}`} />
              ))}
            </div>
          </div>

          <div>
            <div className="kpi-label">
              <ConceptLabel concept="markov" label={t('topFollowers')} />
            </div>
            <div className="balls-row">
              {followers.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="ball ball-sm"
                  style={{ border: 0, cursor: 'pointer' }}
                  onClick={() => setSelectedNum(n)}
                >
                  {formatNumber(n)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Frequency Chart */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">{t('frequencyChart')}</h3>
          <span className="badge badge-accent tabular">
            {t('expected')}: {expectedPct}%
          </span>
        </div>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <BarChart data={freqChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="name"
                stroke="var(--text-muted)"
                fontSize={11}
                interval={cfg.numberCount > 60 ? 4 : cfg.numberCount > 30 ? 2 : 0}
              />
              <YAxis stroke="var(--text-muted)" fontSize={11} unit="%" />
              <Tooltip
                contentStyle={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                }}
              />
              <ReferenceLine y={expectedPct} stroke="#f59e0b" strokeDasharray="5 5" />
              <Bar dataKey="pct" fill="var(--accent)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Structural Distributions */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="oddEven" label={t('oddEvenDist')} />
            </h3>
            <span className="card-subtitle tabular">{t('avgShort')} {stats.summaryMetrics.avgOdd.toFixed(2)}</span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.oddCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="var(--accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="sum" label={t('sumDist')} />
            </h3>
            <span className="card-subtitle tabular">
              {t('avgShort')} {stats.summaryMetrics.avgSum.toFixed(1)} ± {stats.summaryMetrics.stdSum.toFixed(1)}
            </span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.sumBuckets}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={10} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="frame" label={t('frameDist')} />
            </h3>
            <span className="card-subtitle tabular">{t('avgShort')} {stats.summaryMetrics.avgFrame.toFixed(2)}</span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.frameCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="repeats" label={t('repeatDist')} />
            </h3>
            <span className="card-subtitle tabular">{t('avgShort')} {stats.summaryMetrics.avgRepeat.toFixed(2)}</span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.repeatCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="primes" label={t('primeDist')} />
            </h3>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.primeCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#a855f7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="fibonacci" label={t('fibonacciDist')} />
            </h3>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.fibonacciCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#14b8a6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="consecutive" label={t('consecDist')} />
            </h3>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={stats.distributions.maxConsecutive}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Bar dataKey="count" fill="#ec4899" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Top Co-Occurring Pairs */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            <ConceptLabel concept="pairs" label={t('topPairs')} />
          </h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t('pair')}</th>
                <th>{t('appearances')}</th>
                <th>%</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {stats.topPairs.slice(0, 15).map((p, idx) => (
                <tr key={`${p.a}-${p.b}`}>
                  <td>{idx + 1}</td>
                  <td>
                    <span style={{ display: 'inline-flex', gap: 5 }}>
                      <span className="ball ball-sm">{formatNumber(p.a)}</span>
                      <span className="ball ball-sm">{formatNumber(p.b)}</span>
                    </span>
                  </td>
                  <td>{p.count}</td>
                  <td>{formatPercent(p.rate, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
