import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowLeft, Copy, RefreshCw } from 'lucide-react';
import {
  fetchAuthStatus,
  fetchDbHealth,
  getLastSyncedAt,
  probeStorageSupport,
  type AuthStatus,
  type DbHealthInfo,
  type StorageDiagnostics,
} from '../lib/storage';
import { formatINR, type TripSummary } from '../lib/calculations';

interface DiagnosticsViewProps {
  summary: TripSummary;
  storageBackend: 'sqlite' | 'indexeddb' | 'memory';
  lastSyncedAt: string | null;
  onBackHome: () => void;
  onNotify: (msg: string) => void;
}

export function DiagnosticsView({
  summary,
  storageBackend,
  lastSyncedAt,
  onBackHome,
  onNotify,
}: DiagnosticsViewProps) {
  const [storageDiag, setStorageDiag] = useState<StorageDiagnostics | null>(null);
  const [health, setHealth] = useState<DbHealthInfo | undefined>(undefined);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [apiLatencyMs, setApiLatencyMs] = useState<number | null>(null);
  const [swState, setSwState] = useState<string>('Checking…');
  const [checking, setChecking] = useState(false);

  const runChecks = useCallback(async () => {
    setChecking(true);
    const t0 = performance.now();
    const [sDiag, h, a] = await Promise.all([
      probeStorageSupport(),
      fetchDbHealth(),
      fetchAuthStatus(),
    ]);
    setApiLatencyMs(Math.round(performance.now() - t0));
    setStorageDiag(sDiag);
    setHealth(h);
    setAuth(a);

    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        setSwState(
          reg
            ? `Active (${reg.active ? 'controlling' : 'installing'})`
            : 'Not registered',
        );
      } catch {
        setSwState('Error reading registration');
      }
    } else {
      setSwState('Not supported');
    }
    setChecking(false);
  }, []);

  useEffect(() => {
    runChecks();
  }, [runChecks]);

  const features = {
    intlNumberFormat: typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function',
    compressionStream: typeof CompressionStream !== 'undefined',
    decompressionStream: typeof DecompressionStream !== 'undefined',
    abortController: typeof AbortController !== 'undefined',
    dialogShowModal:
      typeof HTMLDialogElement !== 'undefined' &&
      typeof HTMLDialogElement.prototype.showModal === 'function',
    serviceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  };

  const copyReport = async () => {
    const report = {
      capturedAt: new Date().toISOString(),
      url: window.location.href,
      userAgent: navigator.userAgent,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      online: navigator.onLine,
      activeStorageBackend: storageBackend,
      lastSyncedAt: lastSyncedAt ?? getLastSyncedAt(),
      apiLatencyMs,
      health,
      auth,
      storageDiag,
      features,
      swState,
      loadedTotals: {
        budget: summary.totalTripBudget,
        collected: summary.totalAmountCollected,
        pending: summary.totalPendingAmount,
        expenses: summary.totalActualExpenses,
      },
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      onNotify('Diagnostics copied to clipboard');
    } catch {
      onNotify('Clipboard blocked — screenshot this page');
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Activity size={18} color="var(--blue)" aria-hidden="true" />
              System Diagnostics
            </h2>
            <p className="card-subtitle">
              Screenshot or copy this page if numbers do not load properly on a phone.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-secondary btn-sm" onClick={onBackHome}>
              <ArrowLeft size={14} aria-hidden="true" />
              Back to App
            </button>
            <button
              type="button"
              className="btn-blue btn-sm"
              disabled={checking}
              onClick={runChecks}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {checking ? 'Testing…' : 'Re-run Checks'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={copyReport}>
              <Copy size={14} aria-hidden="true" />
              Copy Report
            </button>
          </div>
        </div>

        <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
          <div className="kpi-card tone-blue">
            <div className="kpi-label">API Status</div>
            <div className="kpi-value" style={{ fontSize: '1.15rem' }}>
              {health?.ok ? `OK (${apiLatencyMs ?? '—'} ms)` : 'Unreachable'}
            </div>
            <div className="kpi-meta">
              SQLite: {health?.sqliteVersion ?? '—'} • Tx: {health?.tables.transactions ?? '—'} •
              Exp: {health?.tables.expenses ?? '—'}
            </div>
          </div>

          <div className="kpi-card tone-green">
            <div className="kpi-label">Active Storage &amp; Sync</div>
            <div className="kpi-value" style={{ fontSize: '1.15rem' }}>
              {storageBackend.toUpperCase()}
            </div>
            <div className="kpi-meta">
              Last Sync:{' '}
              {lastSyncedAt || getLastSyncedAt()
                ? new Date(lastSyncedAt || getLastSyncedAt()!).toLocaleString()
                : 'Never'}
            </div>
          </div>

          <div className="kpi-card tone-purple">
            <div className="kpi-label">Loaded Totals</div>
            <div className="kpi-value tabular" style={{ fontSize: '1.15rem' }}>
              {formatINR(summary.totalAmountCollected)} / {formatINR(summary.totalTripBudget)}
            </div>
            <div className="kpi-meta">
              Pending: {formatINR(summary.totalPendingAmount)} • Expenses:{' '}
              {formatINR(summary.totalActualExpenses)}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.88rem' }}>
          <div>
            <strong>Browser User-Agent:</strong>{' '}
            <code style={{ wordBreak: 'break-all' }}>{navigator.userAgent}</code>
          </div>
          <div>
            <strong>Viewport / Network:</strong> {window.innerWidth}×{window.innerHeight}px •{' '}
            {navigator.onLine ? 'Online' : 'Offline'} • Service Worker: {swState}
          </div>
          <div>
            <strong>Storage Support:</strong> IndexedDB Supported:{' '}
            {String(storageDiag?.indexedDbSupported ?? '—')} • IndexedDB Writable:{' '}
            {String(storageDiag?.indexedDbWritable ?? '—')} • localStorage Writable:{' '}
            {String(storageDiag?.localStorageWritable ?? '—')} • Memory-Only Fallback:{' '}
            {String(storageDiag?.memoryFallbackOnly ?? '—')}
          </div>
          <div>
            <strong>Platform Capabilities:</strong> DecompressionStream:{' '}
            {String(features.decompressionStream)} • AbortController:{' '}
            {String(features.abortController)} • Dialog.showModal:{' '}
            {String(features.dialogShowModal)} • Intl: {String(features.intlNumberFormat)}
          </div>
          <div>
            <strong>Auth Status:</strong> Authenticated: {String(auth?.authenticated ?? false)} (
            {auth?.managerLabel ?? 'Viewer'})
          </div>
        </div>
      </section>
    </div>
  );
}
