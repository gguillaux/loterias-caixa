import { BookOpen, Database, Download, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface EmptyStateProps {
  syncing: boolean;
  onSyncRecent: () => void;
  onSyncFull: () => void;
  onOpenDocs?: () => void;
}

export function EmptyState({ syncing, onSyncRecent, onSyncFull, onOpenDocs }: EmptyStateProps) {
  const { t } = useI18n();
  return (
    <div className="card empty-state">
      <Database size={44} color="var(--accent)" />
      <h2 style={{ margin: 0 }}>{t('emptyTitle')}</h2>
      <p>{t('emptyDesc')}</p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 10,
          width: '100%',
          maxWidth: 680,
          textAlign: 'left',
          margin: '4px 0 6px',
        }}
      >
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            fontSize: '0.82rem',
            lineHeight: 1.4,
          }}
        >
          1️⃣ {t('onboardStep1')}
        </div>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            fontSize: '0.82rem',
            lineHeight: 1.4,
          }}
        >
          2️⃣ {t('onboardStep2')}
        </div>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            fontSize: '0.82rem',
            lineHeight: 1.4,
          }}
        >
          3️⃣ {t('onboardStep3')}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={syncing} onClick={onSyncRecent}>
          <RefreshCw size={16} />
          {t('syncRecent')}
        </button>
        <button type="button" className="btn" disabled={syncing} onClick={onSyncFull}>
          <Download size={16} />
          {t('syncFull')}
        </button>
        {onOpenDocs && (
          <button type="button" className="btn" onClick={onOpenDocs}>
            <BookOpen size={16} />
            {t('openGuideBtn')}
          </button>
        )}
      </div>
    </div>
  );
}
