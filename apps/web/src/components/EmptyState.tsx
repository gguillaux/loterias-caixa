import { Database, Download, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface EmptyStateProps {
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
}

export function EmptyState({ syncing, onSyncRecent, onSyncFull }: EmptyStateProps) {
  const { t } = useI18n();
  return (
    <div className="card empty-state">
      <Database size={44} color="var(--accent)" />
      <h2 style={{ margin: 0 }}>{t('emptyTitle')}</h2>
      <p>{t('emptyDesc')}</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={syncing} onClick={onSyncRecent}>
          <RefreshCw size={16} />
          {t('syncRecent')}
        </button>
        <button type="button" className="btn" disabled={syncing} onClick={onSyncFull}>
          <Download size={16} />
          {t('syncFull')}
        </button>
      </div>
    </div>
  );
}
