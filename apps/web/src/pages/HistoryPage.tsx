import { formatNumber, getGameConfig, type Draw, type GameId } from '@loterias/core';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { ConceptLabel } from '../components/InfoTooltip';
import { useI18n } from '../i18n/I18nContext';

interface HistoryPageProps {
  game: GameId;
  draws: Draw[];
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
}

const PAGE_SIZE = 25;

type SearchMode = 'all' | 'concurso' | 'numbers';

export function HistoryPage({
  game,
  draws,
  syncing,
  onSyncRecent,
  onSyncFull,
  onOpenDocs,
}: HistoryPageProps) {
  const { t, locale, formatCurrency, formatDate } = useI18n();
  const cfg = getGameConfig(game);
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setQuery('');
    setPage(1);
  }, [game]);

  const reversed = useMemo(() => [...draws].reverse(), [draws]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return reversed;

    const matchByDateOrDraw = (d: Draw) =>
      String(d.concurso).includes(q) || formatDate(d.date).includes(q) || d.date.includes(q);

    const parseTokens = (text: string) =>
      text
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((tok) => (/^\d+$/.test(tok) ? Number.parseInt(tok, 10) : NaN));

    if (searchMode === 'concurso') {
      const cleanQ = q.startsWith('#') ? q.slice(1).trim() : q;
      if (!cleanQ) return reversed;
      return reversed.filter(
        (d) =>
          String(d.concurso).includes(cleanQ) ||
          formatDate(d.date).includes(cleanQ) ||
          d.date.includes(cleanQ),
      );
    }

    if (searchMode === 'numbers') {
      const parsed = parseTokens(q);
      if (parsed.length === 0 || parsed.some((n) => Number.isNaN(n))) return [];
      return reversed.filter((d) => parsed.every((n) => d.numbers.includes(n)));
    }

    // Auto mode: avoid accidental substring hits (e.g. "12" matching every December date)
    if (q.startsWith('#')) {
      const drawTarget = q.slice(1).trim();
      if (!drawTarget) return reversed;
      const numTarget = /^\d+$/.test(drawTarget) ? Number.parseInt(drawTarget, 10) : NaN;
      return reversed.filter((d) =>
        !Number.isNaN(numTarget) ? d.concurso === numTarget : String(d.concurso) === drawTarget,
      );
    }
    if (q.includes('/') || q.includes('-')) {
      return reversed.filter((d) => formatDate(d.date).includes(q) || d.date.includes(q));
    }
    const tokens = parseTokens(q);
    if (tokens.length > 1 && tokens.every((n) => !Number.isNaN(n))) {
      return reversed.filter((d) => tokens.every((n) => d.numbers.includes(n)));
    }
    if (tokens.length === 1 && !Number.isNaN(tokens[0]!)) {
      const val = tokens[0]!;
      if (val > cfg.maxNumber) {
        return reversed.filter((d) => String(d.concurso).includes(String(val)));
      }
      return reversed.filter((d) => d.concurso === val || d.numbers.includes(val));
    }
    return reversed.filter(matchByDateOrDraw);
  }, [reversed, query, searchMode, formatDate, cfg.maxNumber]);

  const fullPrizeHistory = useMemo(
    () =>
      draws.map((draw) => {
        const topTier =
          draw.prizeTiers.find((tier) => tier.hits === cfg.drawSize) ?? draw.prizeTiers[0] ?? null;
        return {
          concurso: draw.concurso,
          date: draw.date,
          topTierWinners: topTier?.winners ?? 0,
          totalCollected: draw.totalCollected,
          estimatedNextPrize: draw.estimatedNextPrize,
        };
      }),
    [draws, cfg.drawSize],
  );

  const chartData = useMemo(() => {
    if (fullPrizeHistory.length <= 240) return fullPrizeHistory;
    const step = Math.ceil(fullPrizeHistory.length / 240);
    return fullPrizeHistory.filter((_, i) => i % step === 0 || i === fullPrizeHistory.length - 1);
  }, [fullPrizeHistory]);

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

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <>
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="historyWinners" label={t('winnersChart')} />
            </h3>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="concurso" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }} />
                <Line type="monotone" dataKey="topTierWinners" stroke="var(--accent)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="historyPrizes" label={t('prizeChart')} />
            </h3>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="concurso" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} tickFormatter={(v) => `${(Number(v) / 1e6).toFixed(0)}M`} />
                <Tooltip
                  formatter={(v: number) => formatCurrency(v)}
                  contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10 }}
                />
                <Area type="monotone" dataKey="totalCollected" stroke="#38bdf8" fill="rgba(56,189,248,0.18)" />
                <Area type="monotone" dataKey="estimatedNextPrize" stroke="#f59e0b" fill="rgba(245,158,11,0.16)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Search size={17} color="var(--text-muted)" />
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder={t('searchHistory')}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', paddingLeft: 27 }}>
              💡 {t('historySearchHint')}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented">
              <button
                type="button"
                className={searchMode === 'all' ? 'active' : ''}
                onClick={() => {
                  setSearchMode('all');
                  setPage(1);
                }}
              >
                {t('searchModeAll')}
              </button>
              <button
                type="button"
                className={searchMode === 'concurso' ? 'active' : ''}
                onClick={() => {
                  setSearchMode('concurso');
                  setPage(1);
                }}
              >
                {t('searchModeDraw')}
              </button>
              <button
                type="button"
                className={searchMode === 'numbers' ? 'active' : ''}
                onClick={() => {
                  setSearchMode('numbers');
                  setPage(1);
                }}
              >
                {t('searchModeNumbers')}
              </button>
            </div>
            <span className="badge tabular">
              {filtered.length.toLocaleString(locale)} {t('draws')}
            </span>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('concurso')}</th>
                <th>{t('date')}</th>
                <th>{t('numbers')}</th>
                <th>{t('status')}</th>
                <th>{t('estimatedPrize')}</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {pageRows.map((d) => (
                <tr key={d.concurso}>
                  <td style={{ fontWeight: 700 }}>#{d.concurso}</td>
                  <td>{formatDate(d.date)}</td>
                  <td style={{ whiteSpace: 'normal', minWidth: 280 }}>
                    <div className="balls-row" style={{ gap: 4 }}>
                      {d.numbers.map((n) => (
                        <span key={n} className="ball ball-sm">
                          {formatNumber(n)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${d.accumulated ? 'badge-warning' : 'badge-success'}`}>
                      {d.accumulated ? t('accumulated') : t('paidOut')}
                    </span>
                  </td>
                  <td>{d.estimatedNextPrize > 0 ? formatCurrency(d.estimatedNextPrize) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {t('previous')}
          </button>
          <span className="card-subtitle tabular">
            {t('pageOf')} {safePage} / {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            {t('next')}
          </button>
        </div>
      </section>
    </>
  );
}
