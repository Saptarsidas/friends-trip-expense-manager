import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Calculator,
  Check,
  LayoutDashboard,
  Lock,
  LogOut,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Share2,
  ShieldCheck,
  Undo2,
  Wallet,
  WifiOff,
} from 'lucide-react';
import type {
  Expense,
  Member,
  PaymentMethod,
  PersonalExpense,
  Transaction,
  TripConfig,
  TripState,
} from './types';
import { createDemoState, createInitialState, getTodayISO } from './lib/defaults';
import {
  applyPoolPaymentOverride,
  calculateTripSummary,
  formatINR,
} from './lib/calculations';
import {
  fetchAuthStatus,
  fetchDbHealth,
  hasUserData,
  loadInitialState,
  logoutManager,
  persistState,
  type AuthStatus,
  type DbHealthInfo,
} from './lib/storage';
import { buildShareUrl, readStateFromUrlHash } from './lib/shareLink';
import { DashboardView } from './components/DashboardView';
import { CollectionsView } from './components/CollectionsView';
import { TransfersView } from './components/TransfersView';
import { ExpensesView } from './components/ExpensesView';
import { SettleReportsView, type ThemePreference } from './components/SettleReportsView';
import { DiagnosticsView } from './components/DiagnosticsView';
import { TransactionModal, type TransactionDraft } from './components/TransactionModal';
import { ExpenseModal, type ExpenseDraft } from './components/ExpenseModal';
import {
  PersonalExpenseModal,
  type PersonalExpenseDraft,
} from './components/PersonalExpenseModal';
import { ManagerAuthModal } from './components/ManagerAuthModal';
import { ModalDialog } from './components/ModalDialog';

type NavTab = 'overview' | 'collections' | 'transfers' | 'expenses' | 'settle';

function readInitialThemePref(): ThemePreference {
  try {
    const val = localStorage.getItem('color-scheme');
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage block
  }
  return 'system';
}

function applyThemePref(pref: ThemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (pref === 'system') {
    meta?.setAttribute('content', 'light dark');
    document.documentElement.removeAttribute('data-theme');
    try {
      localStorage.removeItem('color-scheme');
    } catch {
      // Ignore
    }
  } else {
    meta?.setAttribute('content', pref);
    document.documentElement.setAttribute('data-theme', pref);
    try {
      localStorage.setItem('color-scheme', pref);
    } catch {
      // Ignore
    }
  }
}

function cloneTripState(s: TripState): TripState {
  if (typeof structuredClone === 'function') {
    return structuredClone(s);
  }
  return JSON.parse(JSON.stringify(s)) as TripState;
}

function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return 'Not synced yet';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recently';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
      ' (' +
      d.toLocaleDateString() +
      ')';
  } catch {
    return iso;
  }
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'collections', label: 'Collections & Cash', shortLabel: 'Collect', icon: PiggyBank },
  { id: 'transfers', label: 'Who Paid Whom', shortLabel: 'Transfers', icon: ArrowLeftRight },
  { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt },
  { id: 'settle', label: 'Settle & Reports', shortLabel: 'Settle', icon: Calculator },
];

export function App() {
  const [state, setState] = useState<TripState>(createInitialState);
  const [loaded, setLoaded] = useState(false);
  const [storageBackend, setStorageBackend] = useState<'sqlite' | 'indexeddb' | 'memory'>('indexeddb');
  const [dbInfo, setDbInfo] = useState<DbHealthInfo | undefined>(undefined);
  const [saveLabel, setSaveLabel] = useState('Loading…');
  const [auth, setAuth] = useState<AuthStatus>({
    authenticated: false,
    manager: null,
    managerLabel: null,
    saptarsiConfigured: false,
    krisanuConfigured: false,
    pinsConfigured: false,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingSyncWarning, setPendingSyncWarning] = useState(false);
  const [wakingInfo, setWakingInfo] = useState<{ attempt: number; maxAttempts: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offlineCached, setOfflineCached] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [shareWarning, setShareWarning] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(
    () =>
      window.location.pathname === '/diagnostics' ||
      window.location.search.includes('diagnostics=1'),
  );
  const [themePref, setThemePref] = useState<ThemePreference>(readInitialThemePref);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [toast, setToast] = useState('');

  const stateRef = useRef<TripState>(state);
  stateRef.current = state;
  const undoStackRef = useRef<TripState[]>([]);
  const pendingLocalSyncRef = useRef(false);
  const inFlightSavesRef = useRef(0);
  const saveEpochRef = useRef(0);
  const lastSavedAtRef = useRef(0);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDraft, setTxDraft] = useState<TransactionDraft | null>(null);
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expDraft, setExpDraft] = useState<ExpenseDraft | null>(null);
  const [pexpModalOpen, setPexpModalOpen] = useState(false);
  const [pexpDraft, setPexpDraft] = useState<PersonalExpenseDraft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'tx' | 'exp' | 'pexp';
    id: string;
    label: string;
  } | null>(null);

  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);

  const isActivelyEditing = useCallback(() => {
    if (txModalOpen || expModalOpen || pexpModalOpen || authModalOpen) return true;
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }, [txModalOpen, expModalOpen, pexpModalOpen, authModalOpen]);

  const handleChangeTheme = useCallback((next: ThemePreference) => {
    setThemePref(next);
    applyThemePref(next);
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const next = readInitialThemePref();
        setThemePref(next);
        applyThemePref(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const refreshFromServer = useCallback(
    async (quiet = false) => {
      if (
        pendingLocalSyncRef.current ||
        inFlightSavesRef.current > 0 ||
        (quiet && (isActivelyEditing() || Date.now() - lastSavedAtRef.current < 4000))
      ) {
        return;
      }
      const startEpoch = saveEpochRef.current;
      if (!quiet) setRefreshing(true);
      try {
        const authRes = await fetchAuthStatus();
        setAuth(authRes);
        const shared = await readStateFromUrlHash();
        if (shared.error) setShareWarning(shared.error);
        const res = await loadInitialState(
          authRes.authenticated,
          shared.state,
          quiet ? undefined : (info) => setWakingInfo({ attempt: info.attempt, maxAttempts: info.maxAttempts }),
          quiet ? 1 : 4,
        );
        setWakingInfo(null);
        // Never overwrite newer local or in-flight edits that happened while fetching
        if (
          pendingLocalSyncRef.current ||
          inFlightSavesRef.current > 0 ||
          saveEpochRef.current !== startEpoch ||
          (quiet && isActivelyEditing())
        ) {
          return;
        }
        stateRef.current = res.state;
        setState(res.state);
        setStorageBackend(res.backend);
        setDbInfo(res.dbInfo);
        setLastSyncedAt(res.lastSyncedAt);
        setOfflineCached(Boolean(res.offlineCached));
        setLoadError(res.loadError ?? null);
        setPendingSyncWarning(Boolean(res.pendingLocalRecovery));
        setSaveLabel(
          res.pendingLocalRecovery
            ? 'Local Only (Sign In to Sync)'
            : res.offlineCached
              ? 'Offline Cached View'
              : res.backend === 'sqlite'
                ? 'Synced (SQLite3)'
                : res.backend === 'memory'
                  ? 'Memory Fallback'
                  : 'Local DB Only',
        );
        if (!quiet && !res.loadError) notify('Synced latest trip data from server');
      } finally {
        if (!quiet) setRefreshing(false);
      }
    },
    [isActivelyEditing, notify],
  );

  const runInitialBoot = useCallback(async () => {
    setLoaded(false);
    setLoadError(null);
    setWakingInfo(null);
    const [authRes, shared] = await Promise.all([
      fetchAuthStatus(),
      readStateFromUrlHash(),
    ]);
    if (shared.error) setShareWarning(shared.error);
    setAuth(authRes);

    const res = await loadInitialState(
      authRes.authenticated,
      shared.state,
      (info) => setWakingInfo({ attempt: info.attempt, maxAttempts: info.maxAttempts }),
      4,
    );
    setWakingInfo(null);
    stateRef.current = res.state;
    setState(res.state);
    setStorageBackend(res.backend);
    setDbInfo(res.dbInfo);
    setLastSyncedAt(res.lastSyncedAt);
    setOfflineCached(Boolean(res.offlineCached));
    setLoadError(res.loadError ?? null);
    setPendingSyncWarning(Boolean(res.pendingLocalRecovery));
    setSaveLabel(
      res.pendingLocalRecovery
        ? 'Local Only (Sign In to Sync)'
        : res.offlineCached
          ? 'Offline Cached View'
          : res.backend === 'sqlite'
            ? 'Synced (SQLite3)'
            : res.backend === 'memory'
              ? 'Memory Fallback'
              : 'Local DB Only',
    );
    setLoaded(true);
    if (res.recoveredFromLocal) {
      notify('Restored saved local trip data to SQLite3');
    } else if (res.recoveredFromShareLink) {
      notify('Loaded trip data from shared link');
    }
  }, [notify]);

  useEffect(() => {
    runInitialBoot();
  }, [runInitialBoot]);

  const canEdit = auth.authenticated;

  // Retry pushing unsynced local manager edits if server was sleeping/restarting
  const flushPendingSync = useCallback(async () => {
    if (!pendingLocalSyncRef.current || !auth.authenticated) return;
    const res = await persistState(stateRef.current);
    if (res.backend === 'sqlite') {
      pendingLocalSyncRef.current = false;
      setPendingSyncWarning(false);
      setStorageBackend('sqlite');
      setSaveLabel('Synced (SQLite3)');
      fetchDbHealth().then((info) => {
        if (info) setDbInfo(info);
      });
      notify('Synced pending changes to server for all friends');
    }
  }, [auth.authenticated, notify]);

  // Live refresh for all 7 friends on tab focus or every 20s
  useEffect(() => {
    if (!loaded) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (pendingLocalSyncRef.current && auth.authenticated) {
          flushPendingSync();
        } else if (!txModalOpen && !expModalOpen && !pexpModalOpen) {
          refreshFromServer(true);
        }
      }
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (pendingLocalSyncRef.current && auth.authenticated) {
        flushPendingSync();
      } else if (!txModalOpen && !expModalOpen && !pexpModalOpen) {
        refreshFromServer(true);
      }
    }, 20000);

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [
    loaded,
    auth.authenticated,
    txModalOpen,
    expModalOpen,
    pexpModalOpen,
    flushPendingSync,
    refreshFromServer,
  ]);

  const commitState = useCallback(
    (updater: (prev: TripState) => TripState, recordUndo = true) => {
      if (!auth.authenticated) {
        setAuthModalOpen(true);
        notify('Only Saptarsi or Krisanu can sign in to make changes');
        return;
      }

      if (recordUndo) {
        undoStackRef.current = [...undoStackRef.current.slice(-9), cloneTripState(stateRef.current)];
        setCanUndo(true);
      }

      const next: TripState = {
        ...updater(stateRef.current),
        lastEditedBy: auth.managerLabel ?? stateRef.current.lastEditedBy,
      };
      saveEpochRef.current += 1;
      inFlightSavesRef.current += 1;
      stateRef.current = next;
      setState(next);
      setSaveLabel('Syncing…');

      saveChainRef.current = saveChainRef.current.then(async () => {
        try {
          const res = await persistState(next);
          if (res.backend === 'unauthorized') {
            pendingLocalSyncRef.current = false;
            setAuth((a) => ({ ...a, authenticated: false, manager: null, managerLabel: null }));
            setSaveLabel('Read-Only');
            setAuthModalOpen(true);
            notify(res.error || 'Session expired — please sign in again');
            const fresh = await loadInitialState(false);
            stateRef.current = fresh.state;
            setState(fresh.state);
            return;
          }
          if (res.backend === 'indexeddb') {
            pendingLocalSyncRef.current = true;
            setPendingSyncWarning(true);
            setStorageBackend('indexeddb');
            setSaveLabel('Local Only (Retrying…)');
            notify('Server unreachable — saved locally & will retry sync');
            return;
          }
          pendingLocalSyncRef.current = false;
          lastSavedAtRef.current = Date.now();
          setLastSyncedAt(new Date().toISOString());
          setOfflineCached(false);
          setLoadError(null);
          setPendingSyncWarning(false);
          setStorageBackend('sqlite');
          setSaveLabel('Synced (SQLite3)');
          fetchDbHealth().then((info) => {
            if (info) setDbInfo(info);
          });
        } finally {
          inFlightSavesRef.current = Math.max(0, inFlightSavesRef.current - 1);
        }
      });
    },
    [auth.authenticated, auth.managerLabel, notify],
  );

  const handleUndoLastEdit = useCallback(() => {
    const prevSnapshot = undoStackRef.current.pop();
    setCanUndo(undoStackRef.current.length > 0);
    if (!prevSnapshot) return;
    commitState(() => prevSnapshot, false);
    notify('Reverted last change');
  }, [commitState, notify]);

  const handleManagerAuthenticated = async (status: AuthStatus) => {
    setAuth(status);
    // If current device already holds user data that the server lost on restart, push it to SQLite3 immediately
    const shared = await readStateFromUrlHash();
    const currentLocal = stateRef.current;
    const res = await loadInitialState(status.authenticated, shared.state);

    if (hasUserData(currentLocal) && !hasUserData(res.state)) {
      const synced = await persistState({
        ...currentLocal,
        lastEditedBy: status.managerLabel ?? currentLocal.lastEditedBy,
      });
      if (synced.backend === 'sqlite') {
        pendingLocalSyncRef.current = false;
        setPendingSyncWarning(false);
        setSaveLabel('Synced (SQLite3)');
        fetchDbHealth().then((info) => {
          if (info) setDbInfo(info);
        });
        notify(`Unlocked as ${status.managerLabel} & published data to all friends`);
        return;
      }
    }

    stateRef.current = res.state;
    setState(res.state);
    setStorageBackend(res.backend);
    setDbInfo(res.dbInfo);
    setPendingSyncWarning(Boolean(res.pendingLocalRecovery));
    setSaveLabel(res.backend === 'sqlite' ? 'Synced (SQLite3)' : 'Local DB Only');
    if (res.recoveredFromLocal) {
      notify(`Unlocked as ${status.managerLabel} & synced local data to SQLite3`);
    } else {
      notify(`Unlocked editing as ${status.managerLabel}`);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      const shareUrl = await buildShareUrl(stateRef.current);
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'FRIENDS TRIP EXPENSE MANAGER',
            text: 'Latest trip expenses & balances',
            url: shareUrl,
          });
          return;
        } catch {
          // Fall back to clipboard
        }
      }
      await navigator.clipboard.writeText(shareUrl);
      notify('Live Share Link copied! Send it on WhatsApp so everyone sees the exact balances.');
    } catch {
      notify('Could not copy share link');
    }
  };

  const handleLogout = async () => {
    const nextAuth = await logoutManager();
    setAuth(nextAuth);
    notify('Locked back to Read-Only Mode');
  };

  const summary = useMemo(() => calculateTripSummary(state), [state]);

  // Handlers
  const handleSaveTransaction = (
    data: Omit<Transaction, 'id' | 'createdAt'>,
    editingId?: string,
  ) => {
    commitState((prev) => {
      if (editingId) {
        return {
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === editingId ? { ...t, ...data } : t,
          ),
        };
      }
      const created: Transaction = {
        ...data,
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        transactions: [...prev.transactions, created],
      };
    });
    notify(editingId ? 'Payment updated' : 'Payment recorded');
  };

  const handleSaveExpense = (
    data: Omit<Expense, 'id' | 'createdAt'>,
    editingId?: string,
  ) => {
    commitState((prev) => {
      if (editingId) {
        return {
          ...prev,
          expenses: prev.expenses.map((e) =>
            e.id === editingId ? { ...e, ...data } : e,
          ),
        };
      }
      const created: Expense = {
        ...data,
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        expenses: [...prev.expenses, created],
      };
    });
    notify(editingId ? 'Expense updated' : 'Expense added');
  };

  const handleInlinePoolEdit = (
    memberId: string,
    pool: 'Hotel' | 'Car',
    targetAmount: number,
    method: PaymentMethod,
  ) => {
    commitState((prev) => {
      const managerId =
        pool === 'Hotel' ? prev.config.hotelManagerId : prev.config.carManagerId;
      const nextTxs = applyPoolPaymentOverride(
        prev.transactions,
        memberId,
        managerId,
        pool,
        targetAmount,
        getTodayISO(),
        method,
      );
      return { ...prev, transactions: nextTxs };
    });
    notify(`${pool} payment updated to ${formatINR(targetAmount)}`);
  };

  const handleSavePersonalExpense = (
    data: Omit<PersonalExpense, 'id' | 'createdAt'>,
    editingId?: string,
  ) => {
    commitState((prev) => {
      const list = prev.personalExpenses ?? [];
      if (editingId) {
        return {
          ...prev,
          personalExpenses: list.map((e) =>
            e.id === editingId ? { ...e, ...data } : e,
          ),
        };
      }
      const created: PersonalExpense = {
        ...data,
        id: `pexp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        personalExpenses: [...list, created],
      };
    });
    notify(editingId ? 'Personal expense updated' : 'Personal expense added');
  };

  const handleMarkAllPoolPaid = (pool: 'Hotel' | 'Car', method: PaymentMethod) => {
    commitState((prev) => {
      const managerId =
        pool === 'Hotel' ? prev.config.hotelManagerId : prev.config.carManagerId;
      const target =
        pool === 'Hotel' ? prev.config.hotelPerPerson : prev.config.carPerPerson;
      let nextTxs = prev.transactions;
      for (const m of prev.members) {
        const currentPaid = nextTxs
          .filter(
            (t) => t.purpose === pool && t.senderId === m.id && t.receiverId === managerId,
          )
          .reduce((s, t) => s + t.amount, 0);
        if (currentPaid < target) {
          nextTxs = applyPoolPaymentOverride(
            nextTxs,
            m.id,
            managerId,
            pool,
            target,
            getTodayISO(),
            method,
          );
        }
      }
      return { ...prev, transactions: nextTxs };
    });
    notify(`All members marked Paid for ${pool} (${method})`);
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'tx') {
      commitState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== pendingDelete.id),
      }));
      notify('Transfer deleted');
    } else if (pendingDelete.kind === 'exp') {
      commitState((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== pendingDelete.id),
      }));
      notify('Expense deleted');
    } else {
      commitState((prev) => ({
        ...prev,
        personalExpenses: (prev.personalExpenses ?? []).filter(
          (e) => e.id !== pendingDelete.id,
        ),
      }));
      notify('Personal expense deleted');
    }
    setPendingDelete(null);
  };

  const handleRecordSettlementTransfer = (
    fromId: string,
    toId: string,
    amount: number,
  ) => {
    setTxDraft({
      senderId: fromId,
      receiverId: toId,
      amount,
      purpose: 'Other',
      method: 'UPI',
      notes: 'Final trip settlement payment',
    });
    setTxModalOpen(true);
  };

  const handleUpdateMembers = (members: Member[]) => {
    commitState((prev) => ({ ...prev, members }));
  };

  const handleUpdateConfig = (config: TripConfig) => {
    commitState((prev) => ({ ...prev, config }));
  };

  const handleLoadDemo = () => {
    commitState(() => createDemoState());
    notify('Sample trip data loaded');
  };

  const handleResetClean = () => {
    commitState(() => createInitialState());
    notify('Trip data reset to clean defaults');
  };

  const handleRestoreState = (restored: TripState) => {
    commitState(() => restored);
    notify('Backup restored successfully');
  };

  const openNewTxModal = (draft?: TransactionDraft) => {
    setTxDraft(draft ?? null);
    setTxModalOpen(true);
  };

  const openNewExpModal = (draft?: ExpenseDraft) => {
    setExpDraft(draft ?? null);
    setExpModalOpen(true);
  };

  const openNewPersonalModal = (draft?: PersonalExpenseDraft) => {
    setPexpDraft(draft ?? null);
    setPexpModalOpen(true);
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-block">
            <div className="brand-icon" aria-hidden="true">
              <Wallet size={20} />
            </div>
            <div>
              <h1 className="brand-title">FRIENDS TRIP EXPENSE MANAGER</h1>
              <div className="brand-subtitle">
                <span>
                  {summary.memberCount} Friends • {formatINR(summary.totalTripBudget)} Budget
                </span>
                <span className="save-pill">
                  <Check size={12} aria-hidden="true" />
                  {saveLabel}
                </span>
                <span>• Last updated at {formatSyncTime(lastSyncedAt || state.updatedAt)}</span>
                {state.lastEditedBy && (
                  <span>by {state.lastEditedBy}</span>
                )}
              </div>
            </div>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              title="Refresh latest data from server"
              disabled={refreshing}
              onClick={() => refreshFromServer(false)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {refreshing ? 'Syncing…' : 'Sync'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              title="Copy shareable link with current balances"
              onClick={handleCopyShareLink}
            >
              <Share2 size={14} aria-hidden="true" />
              Share
            </button>
            {canEdit ? (
              <>
                <span className="badge badge-paid" style={{ fontSize: '0.78rem' }}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  {auth.managerLabel}
                </span>
                {canUndo && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={handleUndoLastEdit}
                  >
                    <Undo2 size={14} aria-hidden="true" />
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  className="btn-blue btn-sm"
                  onClick={() => openNewTxModal()}
                >
                  <Plus size={15} aria-hidden="true" />
                  Payment
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => openNewExpModal()}
                >
                  <Plus size={15} aria-hidden="true" />
                  Expense
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={handleLogout}
                >
                  <LogOut size={14} aria-hidden="true" />
                  Lock
                </button>
              </>
            ) : (
              <>
                <span className="badge badge-neutral" style={{ fontSize: '0.78rem' }}>
                  Read-Only
                </span>
                <button
                  type="button"
                  className="btn-blue btn-sm"
                  onClick={() => setAuthModalOpen(true)}
                >
                  <Lock size={14} aria-hidden="true" />
                  Manager Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <nav className="desktop-nav" aria-label="Primary navigation">
        <div className="desktop-nav-inner">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="nav-btn"
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={16} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      <main className="main-content">
        {!loaded ? (
          <div className="stack" aria-busy="true" aria-label="Loading trip data">
            {wakingInfo && (
              <div className="alert-banner alert-info">
                <RefreshCw size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Server waking up, retrying ({wakingInfo.attempt}/{wakingInfo.maxAttempts})…</strong>{' '}
                  Free hosting takes 20–40 seconds to wake from sleep.
                </span>
              </div>
            )}
            <div className="kpi-grid">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="kpi-card">
                  <div className="skeleton" style={{ height: 14, width: '55%' }} />
                  <div className="skeleton" style={{ height: 28, width: '75%', marginTop: 8 }} />
                  <div className="skeleton" style={{ height: 12, width: '65%', marginTop: 6 }} />
                </div>
              ))}
            </div>
            <div className="card">
              <div className="skeleton" style={{ height: 20, width: '40%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 160, width: '100%' }} />
            </div>
          </div>
        ) : loadError ? (
          <div className="card" style={{ textAlign: 'center', padding: '2rem 1.25rem' }}>
            <WifiOff size={36} color="var(--red)" aria-hidden="true" style={{ marginBottom: '0.75rem' }} />
            <h2 className="card-title">Could Not Load Trip Data</h2>
            <p className="card-subtitle" style={{ maxWidth: 480, margin: '0.5rem auto 1.25rem' }}>
              {loadError}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-blue" onClick={runInitialBoot}>
                <RefreshCw size={16} aria-hidden="true" />
                Retry Connection
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowDiagnostics(true)}
              >
                <Activity size={16} aria-hidden="true" />
                Open Diagnostics
              </button>
            </div>
          </div>
        ) : showDiagnostics ? (
          <DiagnosticsView
            summary={summary}
            storageBackend={storageBackend}
            lastSyncedAt={lastSyncedAt}
            onBackHome={() => {
              setShowDiagnostics(false);
              if (window.location.pathname === '/diagnostics') {
                window.history.replaceState(null, '', '/');
              }
            }}
            onNotify={notify}
          />
        ) : (
          <>
            {/* Sticky Mobile Summary Card */}
            <div className="mobile-sticky-summary" aria-label="Quick trip totals">
              <div className="sticky-stat">
                <span className="sticky-stat-label">Total</span>
                <span className="sticky-stat-val tabular">{formatINR(summary.totalTripBudget)}</span>
              </div>
              <div className="sticky-stat">
                <span className="sticky-stat-label">Paid</span>
                <span className="sticky-stat-val tabular" style={{ color: 'var(--green)' }}>
                  {formatINR(summary.totalAmountCollected)}
                </span>
              </div>
              <div className="sticky-stat">
                <span className="sticky-stat-label">Due</span>
                <span
                  className="sticky-stat-val tabular"
                  style={{ color: summary.totalPendingAmount > 0 ? 'var(--red)' : 'var(--green)' }}
                >
                  {formatINR(summary.totalPendingAmount)}
                </span>
              </div>
            </div>

            {shareWarning && (
              <div className="alert-banner alert-warn" style={{ marginBottom: '1rem' }}>
                <span>
                  <strong>Share Link Warning:</strong> {shareWarning} Showing server data instead.
                </span>
              </div>
            )}
            {offlineCached && (
              <div className="alert-banner alert-info" style={{ marginBottom: '1rem' }}>
                <WifiOff size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Offline Read-Only View:</strong> Showing last synced data from{' '}
                  {formatSyncTime(lastSyncedAt)}.
                </span>
              </div>
            )}
            {pendingSyncWarning && (
              <div className="alert-banner alert-warn" style={{ marginBottom: '1rem' }}>
                <span>
                  <strong>Unsynced Local Data:</strong> Your device has saved entries that are not
                  on the shared server yet (after a server restart or offline edit).{' '}
                  {!canEdit
                    ? 'Click Manager Sign In (Saptarsi or Krisanu) to publish them to all 7 friends.'
                    : 'Retrying sync automatically…'}
                </span>
              </div>
            )}
            {!canEdit && (
              <div className="alert-banner alert-info" style={{ marginBottom: '1rem' }}>
                <Lock size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Read-Only View:</strong> Anyone can view balances and download reports.
                  Only <strong>{summary.carManager.name}</strong> and{' '}
                  <strong>{summary.hotelManager.name}</strong> can sign in to add or edit amounts.
                </span>
              </div>
            )}
            {activeTab === 'overview' && (
              <DashboardView
                summary={summary}
                config={state.config}
                personalExpenses={state.personalExpenses ?? []}
                canEdit={canEdit}
                onInlinePoolEdit={handleInlinePoolEdit}
                onOpenAddTransfer={() => openNewTxModal()}
                onOpenAddExpense={() => openNewExpModal()}
                onAddPersonalExpense={(draft) => openNewPersonalModal(draft)}
                onEditPersonalExpense={(exp) =>
                  openNewPersonalModal({
                    editingId: exp.id,
                    name: exp.name,
                    amount: exp.amount,
                    category: exp.category,
                    date: exp.date,
                    method: exp.method,
                    notes: exp.notes,
                  })
                }
                onDeletePersonalExpense={(id) => {
                  const found = (state.personalExpenses ?? []).find((e) => e.id === id);
                  setPendingDelete({
                    kind: 'pexp',
                    id,
                    label: found ? `personal expense "${found.name}"` : 'this personal expense',
                  });
                }}
                onLoadDemo={handleLoadDemo}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'collections' && (
              <CollectionsView
                summary={summary}
                config={state.config}
                canEdit={canEdit}
                onQuickPay={(draft) => openNewTxModal(draft)}
                onMarkAllPoolPaid={handleMarkAllPoolPaid}
              />
            )}

            {activeTab === 'transfers' && (
              <TransfersView
                members={state.members}
                config={state.config}
                transactions={state.transactions}
                summary={summary}
                canEdit={canEdit}
                onAddTransfer={(draft) => openNewTxModal(draft)}
                onEditTransfer={(tx) =>
                  openNewTxModal({
                    editingId: tx.id,
                    senderId: tx.senderId,
                    receiverId: tx.receiverId,
                    amount: tx.amount,
                    method: tx.method,
                    date: tx.date,
                    purpose: tx.purpose,
                    transactionId: tx.transactionId,
                    notes: tx.notes,
                  })
                }
                onDeleteTransfer={(id) =>
                  setPendingDelete({
                    kind: 'tx',
                    id,
                    label: 'this payment / transfer record',
                  })
                }
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                members={state.members}
                expenses={state.expenses}
                summary={summary}
                canEdit={canEdit}
                onAddExpense={(draft) => openNewExpModal(draft)}
                onEditExpense={(exp) =>
                  openNewExpModal({
                    editingId: exp.id,
                    name: exp.name,
                    amount: exp.amount,
                    paidById: exp.paidById,
                    pool: exp.pool,
                    category: exp.category,
                    date: exp.date,
                    method: exp.method,
                    description: exp.description,
                  })
                }
                onDeleteExpense={(id) => {
                  const found = state.expenses.find((e) => e.id === id);
                  setPendingDelete({
                    kind: 'exp',
                    id,
                    label: found ? `expense "${found.name}"` : 'this expense',
                  });
                }}
              />
            )}

            {activeTab === 'settle' && (
              <SettleReportsView
                state={state}
                summary={summary}
                storageBackend={storageBackend}
                dbInfo={dbInfo}
                canEdit={canEdit}
                themePref={themePref}
                onChangeTheme={handleChangeTheme}
                onUpdateMembers={handleUpdateMembers}
                onUpdateConfig={handleUpdateConfig}
                onRecordSettlementTransfer={handleRecordSettlementTransfer}
                onCopyShareLink={handleCopyShareLink}
                onAddPersonalExpense={(draft) => openNewPersonalModal(draft)}
                onEditPersonalExpense={(exp) =>
                  openNewPersonalModal({
                    editingId: exp.id,
                    name: exp.name,
                    amount: exp.amount,
                    category: exp.category,
                    date: exp.date,
                    method: exp.method,
                    notes: exp.notes,
                  })
                }
                onDeletePersonalExpense={(id) => {
                  const found = (state.personalExpenses ?? []).find((e) => e.id === id);
                  setPendingDelete({
                    kind: 'pexp',
                    id,
                    label: found ? `personal expense "${found.name}"` : 'this personal expense',
                  });
                }}
                onRestoreState={handleRestoreState}
                onLoadDemo={handleLoadDemo}
                onResetClean={handleResetClean}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <span>
          FRIENDS TRIP EXPENSE MANAGER • Last updated at {formatSyncTime(lastSyncedAt || state.updatedAt)}
        </span>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => {
            setShowDiagnostics((v) => !v);
          }}
        >
          <Activity size={13} aria-hidden="true" />
          {showDiagnostics ? 'Hide Diagnostics' : 'Diagnostics'}
        </button>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="bottom-nav-btn"
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        members={state.members}
        config={state.config}
        existingTransactions={state.transactions}
        initialDraft={txDraft}
        onSave={handleSaveTransaction}
      />

      <ExpenseModal
        open={expModalOpen}
        onClose={() => setExpModalOpen(false)}
        members={state.members}
        config={state.config}
        initialDraft={expDraft}
        onSave={handleSaveExpense}
      />

      <PersonalExpenseModal
        open={pexpModalOpen}
        onClose={() => setPexpModalOpen(false)}
        ownerName={summary.carManager.name}
        initialDraft={pexpDraft}
        onSave={handleSavePersonalExpense}
      />

      <ManagerAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        auth={auth}
        saptarsiName={summary.carManager.name}
        krisanuName={summary.hotelManager.name}
        onAuthenticated={handleManagerAuthenticated}
      />

      <ModalDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Confirm Deletion"
      >
        <p style={{ marginTop: 0 }}>
          Are you sure you want to delete {pendingDelete?.label}? All totals and settlements will
          recalculate automatically.
        </p>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn-secondary"
            autoFocus
            onClick={() => setPendingDelete(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger-outline"
            onClick={handleConfirmDelete}
          >
            Delete
          </button>
        </div>
      </ModalDialog>

      <div role="status" aria-live="polite" className={toast ? 'toast-status' : 'visually-hidden'}>
        {toast}
      </div>
    </div>
  );
}

export default App;
