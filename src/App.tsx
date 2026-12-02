import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  LayoutDashboard,
  Lock,
  LogOut,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  Wallet,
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
  loadInitialState,
  logoutManager,
  persistState,
  type AuthStatus,
  type DbHealthInfo,
} from './lib/storage';
import { DashboardView } from './components/DashboardView';
import { CollectionsView } from './components/CollectionsView';
import { TransfersView } from './components/TransfersView';
import { ExpensesView } from './components/ExpensesView';
import { SettleReportsView } from './components/SettleReportsView';
import { TransactionModal, type TransactionDraft } from './components/TransactionModal';
import { ExpenseModal, type ExpenseDraft } from './components/ExpenseModal';
import {
  PersonalExpenseModal,
  type PersonalExpenseDraft,
} from './components/PersonalExpenseModal';
import { ManagerAuthModal } from './components/ManagerAuthModal';
import { ModalDialog } from './components/ModalDialog';

type NavTab = 'overview' | 'collections' | 'transfers' | 'expenses' | 'settle';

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
  const [storageBackend, setStorageBackend] = useState<'sqlite' | 'indexeddb'>('indexeddb');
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
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [toast, setToast] = useState('');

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

  useEffect(() => {
    let active = true;
    fetchAuthStatus().then((authRes) => {
      if (!active) return;
      setAuth(authRes);
      loadInitialState(authRes.authenticated).then((res) => {
        if (!active) return;
        setState(res.state);
        setStorageBackend(res.backend);
        setDbInfo(res.dbInfo);
        setSaveLabel(res.backend === 'sqlite' ? 'Saved (SQLite3)' : 'Saved (Local DB)');
        setLoaded(true);
        if (res.recoveredFromLocal) {
          notify('Restored saved local trip data to SQLite3 after server restart');
        }
      });
    });
    return () => {
      active = false;
    };
  }, [notify]);

  const canEdit = auth.authenticated;

  const commitState = useCallback(
    (updater: (prev: TripState) => TripState) => {
      if (!auth.authenticated) {
        setAuthModalOpen(true);
        notify('Only Saptarsi or Krisanu can sign in to make changes');
        return;
      }
      setState((prev) => {
        const next = {
          ...updater(prev),
          lastEditedBy: auth.managerLabel ?? prev.lastEditedBy,
        };
        setSaveLabel('Saving…');
        persistState(next).then((res) => {
          if (res.backend === 'unauthorized') {
            setAuth((a) => ({ ...a, authenticated: false, manager: null, managerLabel: null }));
            setSaveLabel('Read-Only');
            setAuthModalOpen(true);
            notify(res.error || 'Session expired — please sign in again');
            // Reload authoritative server state
            loadInitialState(false).then((fresh) => setState(fresh.state));
            return;
          }
          setStorageBackend(res.backend);
          setSaveLabel(res.backend === 'sqlite' ? 'Saved (SQLite3)' : 'Saved (Local DB)');
          if (res.backend === 'sqlite') {
            fetchDbHealth().then((info) => {
              if (info) setDbInfo(info);
            });
          }
        });
        return next;
      });
    },
    [auth.authenticated, auth.managerLabel, notify],
  );

  const handleManagerAuthenticated = async (status: AuthStatus) => {
    setAuth(status);
    // Sync any pending local recovery or refresh from server
    const res = await loadInitialState(status.authenticated);
    setState(res.state);
    setStorageBackend(res.backend);
    setDbInfo(res.dbInfo);
    if (res.recoveredFromLocal) {
      notify(`Unlocked as ${status.managerLabel} & synced local data to SQLite3`);
    } else {
      notify(`Unlocked editing as ${status.managerLabel}`);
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
                {state.lastEditedBy && (
                  <span>• Updated by {state.lastEditedBy}</span>
                )}
              </div>
            </div>
          </div>

          <div className="header-actions">
            {canEdit ? (
              <>
                <span className="badge badge-paid" style={{ fontSize: '0.78rem' }}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  {auth.managerLabel}
                </span>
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
          <div className="card">
            <p style={{ margin: 0 }}>Loading trip database…</p>
          </div>
        ) : (
          <>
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
                onUpdateMembers={handleUpdateMembers}
                onUpdateConfig={handleUpdateConfig}
                onRecordSettlementTransfer={handleRecordSettlementTransfer}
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
