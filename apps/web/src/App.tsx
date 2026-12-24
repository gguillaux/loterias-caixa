import { type Draw, type GameId, type SavedBet, type StatsReport } from '@loterias/core';
import {
  BarChart3,
  CheckSquare,
  Download,
  Globe,
  History,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n/I18nContext';
import { CheckerPage } from './pages/CheckerPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { PredictorPage } from './pages/PredictorPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { isElectronApp, openTextFile, saveTextFile } from './services/platform';
import { syncGameDraws, type SyncMode, type SyncProgress } from './services/sync';
import { analyticsWorker } from './services/workerClient';
import {
  deleteSavedBet,
  exportDatabaseSnapshot,
  getAllDraws,
  getMeta,
  getSavedBets,
  importDatabaseSnapshot,
  putSavedBet,
} from './storage/db';

type TabId = 'dashboard' | 'stats' | 'predictor' | 'checker' | 'history';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const { t, locale, setLocale } = useI18n();
  const [game, setGame] = useState<GameId>('lotofacil');
  const [tab, setTab] = useState<TabId>('dashboard');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('loterias_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });

  const [draws, setDraws] = useState<Draw[]>([]);
  const [savedBets, setSavedBets] = useState<SavedBet[]>([]);
  const [windowSize, setWindowSize] = useState<number | 'all'>('all');
  const [stats, setStats] = useState<StatsReport | null>(null);
  const [latestApiConcurso, setLatestApiConcurso] = useState<number | null>(null);
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);

  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);
  const activeGameRef = useRef<GameId>(game);
  activeGameRef.current = game;
  const reloadSeqRef = useRef(0);
  const [checkerNumbers, setCheckerNumbers] = useState<number[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('loterias_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.game = game;
  }, [game]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const reloadLocalData = useCallback(async (targetGame: GameId) => {
    const seq = ++reloadSeqRef.current;
    const [allDraws, bets, apiLatest, lastSync] = await Promise.all([
      getAllDraws(targetGame),
      getSavedBets(targetGame),
      getMeta<number>(`latest_api_${targetGame}`),
      getMeta<string>(`last_sync_${targetGame}`),
    ]);
    if (activeGameRef.current !== targetGame || reloadSeqRef.current !== seq) {
      return;
    }
    setDraws(allDraws);
    setSavedBets(bets);
    setLatestApiConcurso(apiLatest ?? null);
    setLastSyncIso(lastSync ?? null);
  }, []);

  useEffect(() => {
    setCheckerNumbers([]);
    reloadLocalData(game).catch(console.error);
  }, [game, reloadLocalData]);

  useEffect(() => {
    if (draws.length === 0) {
      setStats(null);
      return;
    }
    let active = true;
    analyticsWorker
      .computeStats(game, draws, windowSize)
      .then((report) => {
        if (active) setStats(report);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [game, draws, windowSize]);

  const isSyncing =
    syncProgress !== null &&
    (syncProgress.status === 'fetching_latest' || syncProgress.status === 'syncing');

  const handleSync = async (mode: SyncMode) => {
    if (isSyncing) return;
    const ac = new AbortController();
    syncAbortRef.current = ac;
    const targetGame = game;

    try {
      const result = await syncGameDraws(
        targetGame,
        mode,
        (prog) => {
          setSyncProgress(prog);
          if (
            prog.status === 'syncing' &&
            prog.fetched > 0 &&
            prog.fetched % 40 === 0 &&
            activeGameRef.current === targetGame
          ) {
            reloadLocalData(targetGame).catch(console.error);
          }
        },
        ac.signal,
      );
      if (activeGameRef.current === targetGame) {
        await reloadLocalData(targetGame);
      }
      if (result.cancelled) {
        showToast(t('syncCancelled'));
      } else {
        showToast(t('syncDone'));
      }
      setTimeout(() => setSyncProgress(null), 2000);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setSyncProgress({
        game: targetGame,
        mode,
        fetched: 0,
        total: 0,
        latestConcurso: 0,
        status: 'error',
        message,
      });
      showToast(`${t('syncError')}: ${message}`);
    } finally {
      syncAbortRef.current = null;
    }
  };

  const handleCancelSync = () => {
    syncAbortRef.current?.abort();
  };

  const handleExportJson = async () => {
    const snap = await exportDatabaseSnapshot();
    const ok = await saveTextFile(
      `loterias_backup_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(snap),
      'application/json',
      [{ name: 'JSON', extensions: ['json'] }],
    );
    if (ok) showToast('Backup JSON exportado!');
  };

  const handleImportJson = async () => {
    const file = await openTextFile('.json', [{ name: 'JSON', extensions: ['json'] }]);
    if (!file) return;
    try {
      const parsed = JSON.parse(file.content);
      const res = await importDatabaseSnapshot(parsed);
      await reloadLocalData(game);
      showToast(`Importado: ${res.drawsImported} sorteios, ${res.betsImported} apostas.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  const handleSaveBet = async (name: string, numbers: number[]) => {
    const bet: SavedBet = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      game,
      name,
      numbers: [...numbers].sort((a, b) => a - b),
      createdAt: new Date().toISOString(),
    };
    await putSavedBet(bet);
    await reloadLocalData(game);
    showToast(t('savedSuccess'));
  };

  const handleImportBets = async (bets: Array<{ name: string; numbers: number[] }>) => {
    for (const b of bets) {
      await putSavedBet({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        game,
        name: b.name,
        numbers: b.numbers,
        createdAt: new Date().toISOString(),
      });
    }
    await reloadLocalData(game);
    showToast(`${bets.length} apostas importadas!`);
  };

  const handleDeleteBet = async (id: string) => {
    await deleteSavedBet(id);
    await reloadLocalData(game);
  };

  const handleSendToChecker = (numbers: number[]) => {
    setCheckerNumbers(numbers);
    setTab('checker');
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t('navDashboard'), icon: LayoutDashboard },
    { id: 'stats', label: t('navStats'), icon: BarChart3 },
    { id: 'predictor', label: t('navPredictor'), icon: Sparkles },
    { id: 'checker', label: t('navChecker'), icon: CheckSquare },
    { id: 'history', label: t('navHistory'), icon: History },
  ];

  const activeTitle = navItems.find((n) => n.id === tab)?.label ?? t('appTitle');
  const progressPct =
    syncProgress && syncProgress.total > 0
      ? Math.round((syncProgress.fetched / syncProgress.total) * 100)
      : 0;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="" className="brand-icon" />
          <div>
            <div className="brand-title">{t('appTitle')}</div>
            <div className="brand-subtitle">{t('appSubtitle')}</div>
          </div>
        </div>

        <div className="game-switcher" role="tablist" aria-label="Loteria">
          <button
            type="button"
            role="tab"
            aria-selected={game === 'lotofacil'}
            className={`game-btn ${game === 'lotofacil' ? 'active' : ''}`}
            onClick={() => setGame('lotofacil')}
          >
            Lotofácil
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={game === 'lotomania'}
            className={`game-btn ${game === 'lotomania' ? 'active' : ''}`}
            onClick={() => setGame('lotomania')}
          >
            Lotomania
          </button>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {installPrompt && !isElectronApp() && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ justifyContent: 'center' }}
              onClick={async () => {
                await installPrompt.prompt();
                setInstallPrompt(null);
              }}
            >
              <Download size={14} />
              {t('installApp')}
            </button>
          )}
          <span className="env-badge">{isElectronApp() ? t('desktopBadge') : t('pwaBadge')}</span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="topbar-title">{activeTitle}</h1>
            <span className="badge badge-accent">
              {game === 'lotofacil' ? 'Lotofácil' : 'Lotomania'}
            </span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isSyncing}
              onClick={() => handleSync('recent')}
            >
              <RefreshCw size={14} />
              {t('syncRecent')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setLocale(locale === 'pt-BR' ? 'en' : 'pt-BR')}
              title="Language"
            >
              <Globe size={14} />
              {locale === 'pt-BR' ? 'PT-BR' : 'EN'}
            </button>
            <button
              type="button"
              className="btn icon-btn"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        {syncProgress && (
          <div className="sync-banner" role="status">
            <span className="tabular" style={{ fontWeight: 600 }}>
              [{syncProgress.game === 'lotofacil' ? 'Lotofácil' : 'Lotomania'}]{' '}
              {syncProgress.status === 'fetching_latest'
                ? t('fetchingLatest')
                : syncProgress.status === 'syncing'
                  ? `${t('syncing')} ${syncProgress.fetched}/${syncProgress.total} (${progressPct}%)`
                  : syncProgress.status === 'done'
                    ? t('syncDone')
                    : syncProgress.status === 'cancelled'
                      ? t('syncCancelled')
                      : `${t('syncError')}: ${syncProgress.message ?? ''}`}
            </span>
            {syncProgress.status === 'syncing' && (
              <>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <button type="button" className="btn btn-sm" onClick={handleCancelSync}>
                  <X size={13} />
                  {t('cancel')}
                </button>
              </>
            )}
          </div>
        )}

        <main className="content">
          {tab === 'dashboard' && (
            <DashboardPage
              game={game}
              draws={draws}
              stats={stats}
              latestApiConcurso={latestApiConcurso}
              lastSyncIso={lastSyncIso}
              syncing={isSyncing}
              onSyncRecent={() => handleSync('recent')}
              onSyncFull={() => handleSync('full')}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
            />
          )}
          {tab === 'stats' && (
            <StatisticsPage
              game={game}
              stats={stats}
              windowSize={windowSize}
              onWindowChange={setWindowSize}
              syncing={isSyncing}
              onSyncRecent={() => handleSync('recent')}
              onSyncFull={() => handleSync('full')}
            />
          )}
          {tab === 'predictor' && (
            <PredictorPage
              game={game}
              draws={draws}
              syncing={isSyncing}
              onSyncRecent={() => handleSync('recent')}
              onSyncFull={() => handleSync('full')}
              onSendToChecker={handleSendToChecker}
              onSaveBet={handleSaveBet}
            />
          )}
          {tab === 'checker' && (
            <CheckerPage
              game={game}
              draws={draws}
              savedBets={savedBets}
              selectedNumbers={checkerNumbers}
              onChangeSelected={setCheckerNumbers}
              onSaveBet={handleSaveBet}
              onImportBets={handleImportBets}
              onDeleteBet={handleDeleteBet}
            />
          )}
          {tab === 'history' && (
            <HistoryPage
              game={game}
              draws={draws}
              stats={stats}
              syncing={isSyncing}
              onSyncRecent={() => handleSync('recent')}
              onSyncFull={() => handleSync('full')}
            />
          )}
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
