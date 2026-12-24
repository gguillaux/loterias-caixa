import { formatNumber, type Draw, type GameId, type StatsReport } from '@loterias/core';
import { Download, Flame, Hourglass, RefreshCw, Trash2, Upload } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ConceptLabel, InfoTip } from '../components/InfoTooltip';
import { useI18n } from '../i18n/I18nContext';

interface DashboardPageProps {
  game: GameId;
  draws: Draw[];
  stats: StatsReport | null;
  latestApiConcurso: number | null;
  lastSyncIso: string | null;
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onClearCache: () => void;
}

export function DashboardPage({
  draws,
  stats,
  latestApiConcurso,
  lastSyncIso,
  syncing,
  onSyncRecent,
  onSyncFull,
  onOpenDocs,
  onExportJson,
  onImportJson,
  onClearCache,
}: DashboardPageProps) {
  const { t, locale, formatCurrency, formatDate, formatPercent } = useI18n();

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

  const latest = draws[draws.length - 1]!;
  const totalKnown = Math.max(latestApiConcurso ?? 0, latest.concurso);
  const coverage = totalKnown > 0 ? Math.min(1, draws.length / totalKnown) : 1;

  const topHot = stats
    ? [...stats.numberStats].sort((a, b) => b.zScore - a.zScore || b.count - a.count).slice(0, 5)
    : [];
  const topOverdue = stats
    ? [...stats.numberStats]
        .sort((a, b) => b.currentDelay - a.currentDelay || b.overdueRatio - a.overdueRatio)
        .slice(0, 5)
    : [];

  return (
    <>
      {/* Latest Draw Hero */}
      <section className="card">
        <div className="card-header">
          <div>
            <div className="card-subtitle">
              {t('latestDraw')} • {t('drawDate')}: {formatDate(latest.date)}
              {latest.location ? ` • ${latest.location}` : ''}
            </div>
            <h2 className="card-title" style={{ fontSize: '1.35rem', marginTop: 2 }}>
              {t('concurso')} #{latest.concurso}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {latest.accumulated ? (
              <InfoTip concept="accumulated">
                <span className="badge badge-warning">{t('accumulated')}</span>
              </InfoTip>
            ) : (
              <span className="badge badge-success">{t('paidOut')}</span>
            )}
            {latest.nextDate && (
              <span className="badge badge-accent">
                {t('nextDraw')}: {formatDate(latest.nextDate)}
              </span>
            )}
          </div>
        </div>

        <div className="balls-row" style={{ marginBottom: 18 }}>
          {latest.numbers.map((n) => (
            <span key={n} className="ball">
              {formatNumber(n)}
            </span>
          ))}
        </div>

        <div className="grid-3">
          <div>
            <div className="kpi-label">{t('estimatedPrize')}</div>
            <div className="kpi-value tabular" style={{ fontSize: '1.25rem', color: 'var(--accent)' }}>
              {formatCurrency(latest.estimatedNextPrize)}
            </div>
          </div>
          <div>
            <div className="kpi-label">{t('totalCollected')}</div>
            <div className="kpi-value tabular" style={{ fontSize: '1.25rem' }}>
              {formatCurrency(latest.totalCollected)}
            </div>
          </div>
          <div>
            <div className="kpi-label">{t('lastSyncLabel')}</div>
            <div className="kpi-value tabular" style={{ fontSize: '1.05rem', marginTop: 4 }}>
              {lastSyncIso ? new Date(lastSyncIso).toLocaleString(locale) : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* KPI Row */}
      <section className="grid-4">
        <div className="card">
          <div className="kpi-label">{t('drawsSynced')}</div>
          <div className="kpi-value tabular">{draws.length.toLocaleString(locale)}</div>
          <div className="kpi-sub">
            {totalKnown > 0 ? `/ ${totalKnown.toLocaleString(locale)}` : ''}
          </div>
        </div>

        <div className="card">
          <div className="kpi-label">
            <ConceptLabel concept="coverage" label={t('coverage')} />
          </div>
          <div className="kpi-value tabular">{formatPercent(coverage, 1)}</div>
          <div className="kpi-sub">
            #{draws[0]?.concurso} → #{latest.concurso}
          </div>
        </div>

        <div className="card">
          <div className="kpi-label">
            <ConceptLabel concept="chiSquare" label={t('chiSquareVerdict')} />
          </div>
          <div className="kpi-value" style={{ fontSize: '1.2rem' }}>
            {stats ? (
              <span
                className={`badge ${stats.chiSquare.isUniform ? 'badge-success' : 'badge-warning'}`}
                style={{ fontSize: '0.88rem' }}
              >
                {stats.chiSquare.isUniform ? t('uniform') : t('nonUniform')}
              </span>
            ) : (
              '—'
            )}
          </div>
          <div className="kpi-sub tabular">
            {stats
              ? `χ² = ${stats.chiSquare.statistic.toFixed(1)} | p = ${stats.chiSquare.pValue.toFixed(3)}`
              : ''}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="kpi-label" style={{ marginBottom: 0 }}>
            {t('backupSyncTitle')}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={onSyncRecent} disabled={syncing}>
              <RefreshCw size={13} className={syncing ? 'spin' : undefined} />
              {t('syncRecent')}
            </button>
            <button type="button" className="btn btn-sm" onClick={onSyncFull} disabled={syncing}>
              <Download size={13} />
              {t('syncFull')}
            </button>
            <button type="button" className="btn btn-sm" onClick={onExportJson}>
              <Download size={13} />
              {t('exportSnapshot')}
            </button>
            <button type="button" className="btn btn-sm" onClick={onImportJson}>
              <Upload size={13} />
              {t('importSnapshot')}
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={onClearCache} disabled={syncing}>
              <Trash2 size={13} />
              {t('clearCache')}
            </button>
          </div>
        </div>
      </section>

      {/* Hot & Overdue Highlights + Prize Breakdown */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t('prizeBreakdown')}</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('tier')}</th>
                  <th>{t('winners')}</th>
                  <th>{t('prizeValue')}</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {latest.prizeTiers.map((tier) => (
                  <tr key={tier.faixa}>
                    <td>{tier.description || t('tierFallback').replace('{faixa}', String(tier.faixa))}</td>
                    <td>{tier.winners.toLocaleString(locale)}</td>
                    <td>{tier.prize > 0 ? formatCurrency(tier.prize) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Flame size={17} color="#ef4444" />
                <ConceptLabel concept="zScore" label={t('topHot')} />
              </h3>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {topHot.map((item) => (
                <div
                  key={item.number}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 10,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <span className="ball ball-sm">{item.label}</span>
                  <div className="tabular" style={{ fontSize: '0.78rem' }}>
                    <div style={{ fontWeight: 700 }}>{formatPercent(item.frequency, 1)}</div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      <InfoTip concept="zScore">
                        <span>Z {item.zScore >= 0 ? '+' : ''}{item.zScore.toFixed(2)}</span>
                      </InfoTip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Hourglass size={17} color="#f59e0b" />
                <ConceptLabel concept="currentDelay" label={t('topOverdue')} />
              </h3>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {topOverdue.map((item) => (
                <div
                  key={item.number}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 10,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <span className="ball ball-sm ball-miss">{item.label}</span>
                  <div className="tabular" style={{ fontSize: '0.78rem' }}>
                    <div style={{ fontWeight: 700 }}>
                      {item.currentDelay} {t('draws')}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      <InfoTip concept="meanGap">
                        <span>
                          {t('avgShort')} {item.meanGap.toFixed(1)}
                        </span>
                      </InfoTip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
