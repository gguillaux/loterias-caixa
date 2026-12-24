import {
  checkBetAgainstHistory,
  exportBetsCsv,
  formatNumber,
  getGameConfig,
  parseBetsCsv,
  parseNumberInput,
  type Draw,
  type GameId,
  type SavedBet,
} from '@loterias/core';
import { BookmarkPlus, CheckCircle2, Download, Shuffle, Trash2, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConceptLabel } from '../components/InfoTooltip';
import { LotteryGrid, type GridCellState } from '../components/LotteryGrid';
import { useI18n } from '../i18n/I18nContext';
import { openTextFile, saveTextFile } from '../services/platform';

interface CheckerPageProps {
  game: GameId;
  draws: Draw[];
  savedBets: SavedBet[];
  selectedNumbers: number[];
  onChangeSelected: (nums: number[]) => void;
  onSaveBet: (name: string, numbers: number[]) => void;
  onImportBets: (bets: Array<{ name: string; numbers: number[] }>) => void;
  onDeleteBet: (id: string) => void;
  onNotify: (msg: string) => void;
}

function nCrBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  const r = Math.min(k, n - k);
  let res = 1n;
  for (let i = 1; i <= r; i++) {
    res = (res * BigInt(n - r + i)) / BigInt(i);
  }
  return res;
}

export function CheckerPage({
  game,
  draws,
  savedBets,
  selectedNumbers,
  onChangeSelected,
  onSaveBet,
  onImportBets,
  onDeleteBet,
  onNotify,
}: CheckerPageProps) {
  const { t, locale, formatDate } = useI18n();
  const cfg = getGameConfig(game);
  const [pasteText, setPasteText] = useState('');
  const [betName, setBetName] = useState('');

  const latestDraw = draws.length > 0 ? draws[draws.length - 1]! : null;
  const latestSet = useMemo(() => new Set(latestDraw?.numbers ?? []), [latestDraw]);
  const selectedSet = useMemo(() => new Set(selectedNumbers), [selectedNumbers]);

  const checkResult = useMemo(
    () => (selectedNumbers.length > 0 ? checkBetAgainstHistory(game, selectedNumbers, draws, 25) : null),
    [game, selectedNumbers, draws],
  );
  const isCompleteBet =
    selectedNumbers.length >= cfg.minBetSize && selectedNumbers.length <= cfg.maxBetSize;
  const multiBetStats = useMemo(() => {
    if (!isCompleteBet || cfg.maxBetSize <= cfg.minBetSize) return null;
    const combos = nCrBigInt(selectedNumbers.length, cfg.drawSize);
    const total = nCrBigInt(cfg.numberCount, cfg.drawSize);
    if (combos <= 0n || total <= 0n) return null;
    const odds = Math.max(1, Math.round(Number(total) / Number(combos)));
    return { combos: Number(combos), odds };
  }, [isCompleteBet, cfg.maxBetSize, cfg.minBetSize, cfg.drawSize, cfg.numberCount, selectedNumbers.length]);

  const cells = useMemo(() => {
    const map = new Map<number, GridCellState>();
    for (let n = cfg.minNumber; n <= cfg.maxNumber; n++) {
      const isSelected = selectedSet.has(n);
      const isLatest = latestSet.has(n);
      map.set(n, {
        value: n,
        label: formatNumber(n),
        selected: isSelected,
        heat: isSelected ? 0.85 : isLatest ? 0.28 : undefined,
        heatColor: isSelected && isLatest ? 'accent' : isSelected ? 'accent' : isLatest ? 'delay' : undefined,
      });
    }
    return map;
  }, [cfg.minNumber, cfg.maxNumber, selectedSet, latestSet]);

  const toggleNumber = (n: number) => {
    if (selectedSet.has(n)) {
      onChangeSelected(selectedNumbers.filter((x) => x !== n));
    } else if (selectedNumbers.length < cfg.maxBetSize) {
      onChangeSelected([...selectedNumbers, n].sort((a, b) => a - b));
    }
  };

  const handleRandomFill = () => {
    const pool: number[] = [];
    for (let n = cfg.minNumber; n <= cfg.maxNumber; n++) pool.push(n);
    const picked: number[] = [];
    for (let i = 0; i < cfg.defaultBetSize; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0]!);
    }
    onChangeSelected(picked.sort((a, b) => a - b));
  };

  const handleApplyPaste = () => {
    const nums = parseNumberInput(game, pasteText).slice(0, cfg.maxBetSize);
    if (nums.length > 0) {
      onChangeSelected(nums);
    }
  };

  const handleImportCsv = async () => {
    const file = await openTextFile('.csv,.txt', [{ name: 'CSV', extensions: ['csv', 'txt'] }]);
    if (!file) return;
    const parsed = parseBetsCsv(game, file.content, { strictBetSize: true });
    if (parsed.length > 0) {
      onImportBets(parsed);
    } else {
      onNotify(t('csvNoValidBets'));
    }
  };

  const handleExportCsv = async () => {
    if (savedBets.length === 0) return;
    await saveTextFile(`${game}_apostas.csv`, exportBetsCsv(savedBets), 'text/csv;charset=utf-8', [
      { name: 'CSV', extensions: ['csv'] },
    ]);
  };

  return (
    <>
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{t('checkerTitle')}</h3>
              <div className="card-subtitle tabular">
                {t('selectedCount')}: {selectedNumbers.length} / {cfg.defaultBetSize}
                {cfg.maxBetSize > cfg.defaultBetSize ? ` (max ${cfg.maxBetSize})` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={handleRandomFill}>
                <Shuffle size={13} />
                {t('randomFill')}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onChangeSelected([])}>
                {t('clear')}
              </button>
            </div>
          </div>

          <LotteryGrid game={game} cells={cells} onSelect={toggleNumber} ariaLabel={t('checkerTitle')} />

          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              placeholder={t('pasteNumbers')}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <button type="button" className="btn" onClick={handleApplyPaste}>
              {t('apply')}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              placeholder={t('betNamePlaceholder')}
              value={betName}
              onChange={(e) => setBetName(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!isCompleteBet}
              onClick={() => {
                onSaveBet(betName.trim() || `${cfg.name} (${selectedNumbers.length})`, selectedNumbers);
                setBetName('');
              }}
            >
              <BookmarkPlus size={14} />
              {t('saveBet')}
            </button>
          </div>
          {selectedNumbers.length > 0 && !isCompleteBet && (
            <div style={{ marginTop: 10 }}>
              <span className="badge badge-warning">
                {t('incompleteBetNotice').replace('{min}', String(cfg.minBetSize))}
              </span>
            </div>
          )}
          {multiBetStats && (
            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-accent tabular">
                <ConceptLabel
                  concept="multiBet"
                  label={t('combinationsCount').replace(
                    '{count}',
                    multiBetStats.combos.toLocaleString(locale),
                  )}
                />
              </span>
              <span className="badge tabular">
                {t('jackpotChance').replace('{odds}', multiBetStats.odds.toLocaleString(locale))}
              </span>
            </div>
          )}
        </div>

        {/* Check Results */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ConceptLabel concept="completeBet" label={t('prizeHistoryCounts')} />
            </h3>
            {latestDraw && (
              <span className="badge badge-accent tabular">
                #{latestDraw.concurso} ({formatDate(latestDraw.date)})
              </span>
            )}
          </div>

          {!checkResult || draws.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', padding: '24px 0' }}>{t('noData')}</div>
          ) : (
            <>
              <div className="grid-2" style={{ marginBottom: 16 }}>
                <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div className="kpi-label">{t('latestMatch')}</div>
                  <div className="kpi-value tabular" style={{ color: 'var(--accent)' }}>
                    {checkResult.latestHitCount ?? '—'} {t('hits')}
                  </div>
                </div>
                <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div className="kpi-label">{t('bestMatch')}</div>
                  <div className="kpi-value tabular">
                    {checkResult.bestHitCount} {t('hits')}
                  </div>
                </div>
              </div>

              {latestDraw && (
                <div style={{ marginBottom: 16 }}>
                  <div className="kpi-label">{t('latestDraw')}</div>
                  <div className="balls-row" style={{ gap: 6 }}>
                    {selectedNumbers.map((n) => (
                      <span
                        key={n}
                        className={`ball ball-sm ${latestSet.has(n) ? 'ball-match' : 'ball-miss'}`}
                      >
                        {formatNumber(n)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                {cfg.prizeHits.map((h) => {
                  const cnt = checkResult.tierCounts[h] ?? 0;
                  return (
                    <span key={h} className={`badge tabular ${cnt > 0 ? 'badge-success' : ''}`}>
                      {h} {t('hits')}: <strong>{cnt}</strong>
                    </span>
                  );
                })}
              </div>

              <div className="kpi-label">{t('recentMatches')}</div>
              <div className="table-wrap" style={{ maxHeight: 220, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>{t('concurso')}</th>
                      <th>{t('date')}</th>
                      <th>{t('hits')}</th>
                    </tr>
                  </thead>
                  <tbody className="tabular">
                    {checkResult.recentHits.map((row) => {
                      const isWinningRow =
                        cfg.prizeHits.includes(row.hits) && (row.hits !== 0 || isCompleteBet);
                      return (
                        <tr key={row.concurso}>
                          <td>#{row.concurso}</td>
                          <td>{formatDate(row.date)}</td>
                          <td>
                            <span className={`badge ${isWinningRow ? 'badge-success' : ''}`}>
                              {row.hits}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Saved Bets */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">{t('savedBets')}</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={handleImportCsv}>
              <Upload size={13} />
              {t('importCsv')}
            </button>
            <button type="button" className="btn btn-sm" disabled={savedBets.length === 0} onClick={handleExportCsv}>
              <Download size={13} />
              {t('exportCsv')}
            </button>
          </div>
        </div>

        {savedBets.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>{t('noSavedBets')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {savedBets.map((bet) => {
              const latestHits = latestDraw
                ? bet.numbers.filter((n) => latestSet.has(n)).length
                : null;
              const betComplete =
                bet.numbers.length >= cfg.minBetSize && bet.numbers.length <= cfg.maxBetSize;
              const isWinningLatest =
                latestHits !== null &&
                cfg.prizeHits.includes(latestHits) &&
                (latestHits !== 0 || betComplete);
              return (
                <div
                  key={bet.id}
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>{bet.name}</strong>
                      {!betComplete && (
                        <span className="badge badge-warning tabular">
                          {bet.numbers.length}/{cfg.minBetSize}
                        </span>
                      )}
                      {latestHits !== null && (
                        <span className={`badge tabular ${isWinningLatest ? 'badge-success' : ''}`}>
                          #{latestDraw?.concurso}: {latestHits} {t('hits')}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-sm" onClick={() => onChangeSelected(bet.numbers)}>
                        <CheckCircle2 size={13} />
                        {t('sendToChecker')}
                      </button>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => onDeleteBet(bet.id)}>
                        <Trash2 size={13} />
                        {t('delete')}
                      </button>
                    </div>
                  </div>
                  <div className="balls-row" style={{ gap: 5 }}>
                    {bet.numbers.map((n) => (
                      <span
                        key={n}
                        className={`ball ball-sm ${latestDraw ? (latestSet.has(n) ? 'ball-match' : 'ball-miss') : ''}`}
                      >
                        {formatNumber(n)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
