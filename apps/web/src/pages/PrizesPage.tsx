import type { GameId, StatsReport } from '@loterias/core';
import { Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { ConceptLabel, InfoTip } from '../components/InfoTooltip';
import { useI18n } from '../i18n/I18nContext';

interface PrizesPageProps {
  game: GameId;
  stats: StatsReport | null;
  windowSize: number | 'all';
  onWindowChange: (win: number | 'all') => void;
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
}

const WINDOW_OPTIONS: Array<number | 'all'> = [10, 25, 50, 100, 500, 'all'];

export function PrizesPage({
  game,
  stats,
  windowSize,
  onWindowChange,
  syncing,
  onSyncRecent,
  onSyncFull,
  onOpenDocs,
}: PrizesPageProps) {
  const { t, locale, formatCurrency, formatDate, formatPercent } = useI18n();
  const [selectedHits, setSelectedHits] = useState<number | null>(null);
  const [scaleMode, setScaleMode] = useState<'linear' | 'log'>(
    game === 'megasena' || game === 'lotomania' ? 'log' : 'linear',
  );

  useEffect(() => {
    setSelectedHits(null);
    setScaleMode(game === 'megasena' || game === 'lotomania' ? 'log' : 'linear');
  }, [game]);

  const tiers = stats?.prizeTierStats ?? [];
  const activeTier = useMemo(() => {
    if (tiers.length === 0) return null;
    return tiers.find((tier) => tier.hits === selectedHits) ?? tiers[0]!;
  }, [tiers, selectedHits]);

  const formatCompactCurrency = (val: number): string => {
    if (val >= 1e9) return `R$ ${(val / 1e9).toFixed(1)}B`;
    if (val >= 1e6) return `R$ ${(val / 1e6).toFixed(1)}M`;
    if (val >= 1e3) return `R$ ${(val / 1e3).toFixed(0)}k`;
    return `R$ ${val.toFixed(0)}`;
  };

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

  const avgLabel = t('avgPrize');
  const medianLabel = t('medianPrize');
  const hasPositivePrizes = tiers.some(
    (tier) => tier.avgPrizeWhenWon > 0 || tier.medianPrizeWhenWon > 0,
  );
  const effectiveScale = scaleMode === 'log' && hasPositivePrizes ? 'log' : 'linear';

  const comparisonData = tiers.map((tier) => ({
    name: `${tier.hits} ${t('hits')}`,
    [avgLabel]:
      effectiveScale === 'log' ? Math.max(1, tier.avgPrizeWhenWon) : tier.avgPrizeWhenWon,
    [medianLabel]:
      effectiveScale === 'log' ? Math.max(1, tier.medianPrizeWhenWon) : tier.medianPrizeWhenWon,
    rawAvg: tier.avgPrizeWhenWon,
    rawMedian: tier.medianPrizeWhenWon,
  }));

  return (
    <>
      {/* Header & Window Controls */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={18} color="var(--accent)" />
            {t('prizesTitle')}
          </h2>
          <div className="card-subtitle">{t('prizesSubtitle')}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="card-subtitle">{t('windowLabel')}:</span>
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
        </div>
      </div>

      {/* Per-Tier Summary Cards */}
      <section className="grid-3">
        {tiers.map((tier) => {
          const isActive = activeTier?.hits === tier.hits;
          return (
            <button
              key={tier.hits}
              type="button"
              className="card"
              onClick={() => setSelectedHits(tier.hits)}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                borderColor: isActive ? 'var(--accent)' : 'var(--border)',
                boxShadow: isActive ? '0 0 0 2px var(--accent-soft)' : 'var(--shadow)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <span className="badge badge-accent tabular">
                  {tier.description || `${tier.hits} ${t('hits')}`}
                </span>
                <span className="badge tabular">
                  <ConceptLabel concept="winRate" label={`${t('winRate')}: ${formatPercent(tier.winDrawRate, 0)}`} />
                </span>
              </div>

              <div className="kpi-label">
                <ConceptLabel concept="medianPrize" label={t('avgPrize')} />
              </div>
              <div className="kpi-value tabular" style={{ fontSize: '1.3rem', color: 'var(--accent)' }}>
                {tier.drawsWithWinners > 0 ? formatCurrency(tier.avgPrizeWhenWon) : '—'}
              </div>

              <div className="kpi-sub tabular" style={{ marginTop: 8 }}>
                {t('medianPrize')}:{' '}
                <strong>{tier.drawsWithWinners > 0 ? formatCurrency(tier.medianPrizeWhenWon) : '—'}</strong>
              </div>
              <div className="kpi-sub tabular">
                {t('avgWinners')}: <strong>{tier.avgWinnersPerDraw.toFixed(1)}</strong> (
                {tier.drawsWithWinners}/{tier.drawsWithTier} {t('draws')})
              </div>
            </button>
          );
        })}
      </section>

      {/* Charts */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('prizeComparisonChart')}</h3>
            <div className="segmented">
              <button
                type="button"
                className={effectiveScale === 'linear' ? 'active' : ''}
                onClick={() => setScaleMode('linear')}
              >
                {t('scaleLinear')}
              </button>
              <InfoTip concept="logScale">
                <button
                  type="button"
                  className={effectiveScale === 'log' ? 'active' : ''}
                  disabled={!hasPositivePrizes}
                  onClick={() => setScaleMode('log')}
                >
                  {t('scaleLog')}
                </button>
              </InfoTip>
            </div>
          </div>
          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer>
              <BarChart data={comparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} />
                <YAxis
                  scale={effectiveScale}
                  domain={effectiveScale === 'log' ? [1, 'auto'] : [0, 'auto']}
                  allowDataOverflow={effectiveScale === 'log'}
                  stroke="var(--text-muted)"
                  fontSize={10}
                  width={72}
                  tickFormatter={(v) => formatCompactCurrency(Number(v))}
                />
                <Tooltip
                  formatter={(value: number, name: string, item: { payload?: { rawAvg?: number; rawMedian?: number } }) => {
                    if (name === avgLabel && item?.payload?.rawAvg !== undefined) {
                      return formatCurrency(item.payload.rawAvg);
                    }
                    if (name === medianLabel && item?.payload?.rawMedian !== undefined) {
                      return formatCurrency(item.payload.rawMedian);
                    }
                    return formatCurrency(value);
                  }}
                  contentStyle={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                  }}
                />
                <Legend />
                <Bar dataKey={avgLabel} fill="var(--accent)" radius={[4, 4, 0, 0]} />
                <Bar dataKey={medianLabel} fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                {t('prizeEvolutionChart')}{' '}
                {activeTier ? `— ${activeTier.description || `${activeTier.hits} ${t('hits')}`}` : ''}
              </h3>
              <div className="card-subtitle">{t('selectTierHint')}</div>
            </div>
          </div>
          {!activeTier || activeTier.series.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', padding: '60px 12px', textAlign: 'center' }}>
              {t('noPaidDraws')}
            </div>
          ) : (
            <div style={{ width: '100%', height: 270 }}>
              <ResponsiveContainer>
                <AreaChart data={activeTier.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="concurso" stroke="var(--text-muted)" fontSize={11} />
                  <YAxis
                    stroke="var(--text-muted)"
                    fontSize={10}
                    width={72}
                    tickFormatter={(v) => formatCompactCurrency(Number(v))}
                  />
                  <Tooltip
                    formatter={(v: number) => formatCurrency(v)}
                    labelFormatter={(label) => `${t('concurso')} #${label}`}
                    contentStyle={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="prize"
                    stroke="var(--accent)"
                    fill="var(--accent-soft)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Detailed Comparison Table */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">{t('prizeBreakdown')}</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('tier')}</th>
                <th>{t('avgPrize')}</th>
                <th>
                  <ConceptLabel concept="medianPrize" label={t('medianPrize')} />
                </th>
                <th>{t('minPrize')}</th>
                <th>{t('maxPrize')}</th>
                <th>
                  <ConceptLabel concept="avgWinners" label={t('avgWinners')} />
                </th>
                <th>
                  <ConceptLabel concept="winRate" label={t('winRate')} />
                </th>
                <th>
                  <ConceptLabel concept="totalPaid" label={t('totalPaid')} />
                </th>
              </tr>
            </thead>
            <tbody className="tabular">
              {tiers.map((tier) => (
                <tr
                  key={tier.hits}
                  onClick={() => setSelectedHits(tier.hits)}
                  style={{
                    cursor: 'pointer',
                    background: activeTier?.hits === tier.hits ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  <td style={{ fontWeight: 700 }}>
                    {tier.description || `${tier.hits} ${t('hits')}`}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    {tier.drawsWithWinners > 0 ? formatCurrency(tier.avgPrizeWhenWon) : '—'}
                  </td>
                  <td>
                    {tier.drawsWithWinners > 0 ? formatCurrency(tier.medianPrizeWhenWon) : '—'}
                  </td>
                  <td>
                    {tier.drawsWithWinners > 0 ? formatCurrency(tier.minPrizeWhenWon) : '—'}
                  </td>
                  <td>
                    {tier.drawsWithWinners > 0 ? (
                      <>
                        {formatCurrency(tier.maxPrizeWhenWon)}
                        {tier.maxPrizeConcurso !== null && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            #{tier.maxPrizeConcurso} ({formatDate(tier.maxPrizeDate)})
                          </div>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{tier.avgWinnersPerDraw.toFixed(1)}</td>
                  <td>
                    {formatPercent(tier.winDrawRate, 1)} ({tier.drawsWithWinners}/{tier.drawsWithTier})
                  </td>
                  <td>{tier.totalPaid > 0 ? formatCurrency(tier.totalPaid) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
