import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  MessageCircle,
  Moon,
  RefreshCw,
  RotateCcw,
  Share2,
  Smartphone,
  Sparkles,
  Sun,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import type { Member, PersonalExpense, TripConfig, TripState } from '../types';
import type { DbHealthInfo } from '../lib/storage';
import { formatINR, round2, type TripSummary } from '../lib/calculations';
import {
  buildReportData,
  type ReportKind,
} from '../lib/reportData';
import { ModalDialog } from './ModalDialog';
import type { PersonalExpenseDraft } from './PersonalExpenseModal';
import { SaptarsiOnlySection } from './SaptarsiOnlySection';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  summary: string;
  detailsJson?: string;
  createdAt: string;
}

interface SettleReportsViewProps {
  state: TripState;
  summary: TripSummary;
  storageBackend: 'sqlite' | 'indexeddb' | 'memory';
  dbInfo?: DbHealthInfo;
  canEdit: boolean;
  themePref: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  onUpdateMembers: (members: Member[]) => void;
  onUpdateConfig: (config: TripConfig) => void;
  onRecordSettlementTransfer: (fromId: string, toId: string, amount: number) => void;
  onCopyShareLink: () => void;
  onAddPersonalExpense: (draft?: PersonalExpenseDraft) => void;
  onEditPersonalExpense: (exp: PersonalExpense) => void;
  onDeletePersonalExpense: (id: string) => void;
  onRestoreState: (restored: TripState) => void;
  onLoadDemo: () => void;
  onResetClean: () => void;
  onNotify: (msg: string) => void;
}

const REPORT_OPTIONS: Array<{ id: Exclude<ReportKind, 'all'>; label: string }> = [
  { id: 'hotel-collection', label: 'Hotel Collection Report' },
  { id: 'car-collection', label: 'Car Collection Report' },
  { id: 'member-wise', label: 'Member-wise Payment Report' },
  { id: 'cash-online', label: 'Cash and Online Report' },
  { id: 'pending', label: 'Pending Payment Report' },
  { id: 'settlement', label: 'Final Trip Settlement Report' },
  { id: 'saptarsi-only', label: 'Only Saptarsi Overall Expenses Report' },
];

export function SettleReportsView({
  state,
  summary,
  storageBackend,
  dbInfo,
  canEdit,
  themePref,
  onChangeTheme,
  onUpdateMembers,
  onUpdateConfig,
  onRecordSettlementTransfer,
  onCopyShareLink,
  onAddPersonalExpense,
  onEditPersonalExpense,
  onDeletePersonalExpense,
  onRestoreState,
  onLoadDemo,
  onResetClean,
  onNotify,
}: SettleReportsViewProps) {
  const [settleMode, setSettleMode] = useState<'budget' | 'actual'>(
    summary.totalActualExpenses > 0 ? 'actual' : 'budget',
  );
  const [selectedReport, setSelectedReport] =
    useState<Exclude<ReportKind, 'all'>>('settlement');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [memberDrafts, setMemberDrafts] = useState<Record<string, string>>({});
  const [hotelCostDraft, setHotelCostDraft] = useState<string | null>(null);
  const [carCostDraft, setCarCostDraft] = useState<string | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const res = await fetch(`/api/audit?_t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { entries: AuditEntry[] };
        setAuditEntries(data.entries ?? []);
      }
    } catch {
      // Ignore offline
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    setMemberDrafts({});
    setHotelCostDraft(null);
    setCarCostDraft(null);
    loadAudit();
  }, [state.updatedAt]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const memberMap = new Map(state.members.map((m) => [m.id, m.name]));

  const reportPreview = buildReportData(selectedReport, state, summary);

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `friends-trip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('JSON backup downloaded');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as TripState;
      if (
        !parsed ||
        !parsed.config ||
        !Array.isArray(parsed.members) ||
        parsed.members.length !== 7 ||
        !Array.isArray(parsed.transactions) ||
        !Array.isArray(parsed.expenses)
      ) {
        onNotify('Invalid backup file structure');
        return;
      }
      onRestoreState(parsed);
    } catch {
      onNotify('Could not read backup JSON file');
    }
  };

  const handleExportPDF = async (kind: ReportKind) => {
    setExportingPdf(true);
    try {
      const { exportReportToPDF } = await import('../lib/exports');
      await exportReportToPDF(kind, state, summary);
      onNotify('PDF report exported');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async (kind: ReportKind) => {
    const { exportReportToExcel } = await import('../lib/exports');
    exportReportToExcel(kind, state, summary);
    onNotify('Excel report exported');
  };

  const handleMemberNameChange = (id: string, nextName: string) => {
    onUpdateMembers(
      state.members.map((m) => (m.id === id ? { ...m, name: nextName } : m)),
    );
  };

  const activeTransfers =
    settleMode === 'actual'
      ? summary.minimizedActualTransfers
      : summary.minimizedBudgetTransfers;

  return (
    <div className="stack">
      {/* Section 9: Settlement System */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Settlement Dashboard</h2>
            <p className="card-subtitle">
              Automatic dues, refunds for extra payments, and minimum-transaction final settlement.
            </p>
          </div>
          <div className="sub-pill-group" role="group" aria-label="Settlement calculation mode">
            <button
              type="button"
              className={`sub-pill-btn ${settleMode === 'budget' ? 'active' : ''}`}
              onClick={() => setSettleMode('budget')}
            >
              Budget Mode ({formatINR(summary.totalTripBudget)})
            </button>
            <button
              type="button"
              className={`sub-pill-btn ${settleMode === 'actual' ? 'active' : ''}`}
              onClick={() => setSettleMode('actual')}
            >
              Actual Split Mode ({formatINR(summary.totalActualExpenses)})
            </button>
          </div>
        </div>

        {/* Pool & Expense Status Checklist */}
        <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
          <div
            className={`alert-banner ${summary.isHotelCollectionComplete ? 'alert-success' : 'alert-warn'}`}
          >
            {summary.isHotelCollectionComplete ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : (
              <XCircle size={18} aria-hidden="true" />
            )}
            <div>
              <strong>
                {summary.hotelManager.name} Hotel Collection:{' '}
                {summary.isHotelCollectionComplete ? 'Full Received' : 'Pending'}
              </strong>
              <div>
                {formatINR(summary.totalHotelCollected)} /{' '}
                {formatINR(summary.totalHotelBudget)}
                {summary.totalHotelPending > 0 &&
                  ` (${formatINR(summary.totalHotelPending)} pending)`}
              </div>
            </div>
          </div>

          <div
            className={`alert-banner ${summary.isCarCollectionComplete ? 'alert-success' : 'alert-warn'}`}
          >
            {summary.isCarCollectionComplete ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : (
              <XCircle size={18} aria-hidden="true" />
            )}
            <div>
              <strong>
                {summary.carManager.name} Car Collection:{' '}
                {summary.isCarCollectionComplete ? 'Full Received' : 'Pending'}
              </strong>
              <div>
                {formatINR(summary.totalCarCollected)} /{' '}
                {formatINR(summary.totalCarBudget)}
                {summary.totalCarPending > 0 &&
                  ` (${formatINR(summary.totalCarPending)} pending)`}
              </div>
            </div>
          </div>

          <div
            className={`alert-banner ${summary.allExpensesSettled ? 'alert-success' : 'alert-info'}`}
          >
            {summary.allExpensesSettled ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : (
              <AlertTriangle size={18} aria-hidden="true" />
            )}
            <div>
              <strong>
                All Expenses Settled:{' '}
                {summary.totalActualExpenses === 0
                  ? 'No Expenses Yet'
                  : summary.allExpensesSettled
                    ? 'Yes (Balanced)'
                    : `${summary.minimizedActualTransfers.length} transfer(s) needed`}
              </strong>
              <div>
                Actual Expenses: {formatINR(summary.totalActualExpenses)} (
                {formatINR(summary.equalSharePerPerson, true)}/person)
              </div>
            </div>
          </div>
        </div>

        {/* Member-by-member settlement table */}
        <h3 style={{ fontSize: '0.96rem', marginBottom: '0.6rem' }} id="settle-member-caption">
          Member Balances ({settleMode === 'budget' ? `Against ${formatINR(summary.totalPerPerson)} Planned Budget` : 'Against Actual Expenses ÷ 7'})
        </h3>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="settle-member-caption"
          className="table-wrapper stack-mobile"
          style={{ marginBottom: '1.25rem' }}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col" className="num-col">Pool Paid</th>
                <th scope="col" className="num-col">Out-of-Pocket Exp</th>
                <th scope="col" className="num-col">
                  {settleMode === 'budget' ? 'Target Share' : 'Equal Share (÷7)'}
                </th>
                <th scope="col" className="num-col">Net Contributed</th>
                <th scope="col">Owes / Refund</th>
              </tr>
            </thead>
            <tbody>
              {summary.memberSettlements.map((row) => {
                const netPos =
                  settleMode === 'actual'
                    ? row.actualBalance
                    : round2(row.budgetOverpaid - row.budgetRemaining);
                return (
                  <tr key={row.member.id}>
                    <th scope="row">{row.member.name}</th>
                    <td data-label="Pool Paid" className="num-col tabular">
                      {formatINR(row.budgetPaid)}
                    </td>
                    <td data-label="Out-of-Pocket Exp" className="num-col tabular">
                      {formatINR(row.outOfPocketExpenses)}
                    </td>
                    <td data-label="Share" className="num-col tabular">
                      {settleMode === 'budget'
                        ? formatINR(row.budgetExpected)
                        : formatINR(row.equalShare, true)}
                    </td>
                    <td data-label="Net Contributed" className="num-col tabular" style={{ fontWeight: 700 }}>
                      {formatINR(row.netContributed, settleMode === 'actual')}
                    </td>
                    <td data-label="Status">
                      {netPos > 0.5 ? (
                        <span className="badge badge-paid tabular">
                          Receive Refund {formatINR(netPos, settleMode === 'actual')}
                        </span>
                      ) : netPos < -0.5 ? (
                        <span className="badge badge-pending tabular">
                          Needs to Pay {formatINR(-netPos, settleMode === 'actual')}
                        </span>
                      ) : (
                        <span className="badge badge-neutral">Settled</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Minimum Transactions Settlement Plan */}
        <h3 style={{ fontSize: '0.96rem', marginBottom: '0.6rem' }}>
          Minimized Settlement Transactions ({activeTransfers.length})
        </h3>
        {activeTransfers.length === 0 ? (
          <div className="alert-banner alert-success">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>No settlement transfers required in this mode — everything is balanced!</span>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '0.65rem' }}>
            {activeTransfers.map((tr, idx) => {
              const fromName = memberMap.get(tr.fromId) ?? tr.fromId;
              const toName = memberMap.get(tr.toId) ?? tr.toId;
              const upiUrl = `upi://pay?pn=${encodeURIComponent(toName)}&am=${round2(tr.amount)}&cu=INR&tn=${encodeURIComponent(`Trip settlement from ${fromName}`)}`;
              const payText = `${fromName} needs to pay ${toName} ${formatINR(tr.amount, settleMode === 'actual')} for Friends Trip.`;
              return (
                <div key={`${tr.fromId}-${tr.toId}-${idx}`} className="settlement-flow-card">
                  <div>
                    <strong>{fromName}</strong> pays <strong>{toName}</strong>{' '}
                    <span
                      className="tabular"
                      style={{ fontWeight: 800, color: 'var(--blue)', fontSize: '1.05rem' }}
                    >
                      {formatINR(tr.amount, settleMode === 'actual')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <a
                      href={upiUrl}
                      className="btn-secondary btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      <Smartphone size={14} aria-hidden="true" />
                      UPI Pay
                    </a>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(payText);
                          onNotify('Payment summary copied');
                        } catch {
                          onNotify('Could not copy');
                        }
                      }}
                    >
                      <Copy size={14} aria-hidden="true" />
                      Copy
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn-green btn-sm"
                        onClick={() =>
                          onRecordSettlementTransfer(tr.fromId, tr.toId, round2(tr.amount))
                        }
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Mark Settled
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Per-Friend Simple Balance & WhatsApp Share */}
        <h3 style={{ fontSize: '0.96rem', margin: '1.25rem 0 0.6rem' }}>
          Friend-Wise Quick Summary &amp; WhatsApp Share
        </h3>
        <div className="kpi-grid">
          {summary.individualRows.map((ind) => {
            const hotelLine =
              ind.hotelDue > 0
                ? `Hotel Due (${summary.hotelManager.name}): ${formatINR(ind.hotelDue)}`
                : `Hotel: Paid (${formatINR(ind.hotelPaid)})`;
            const carLine =
              ind.carDue > 0
                ? `Car Due (${summary.carManager.name}): ${formatINR(ind.carDue)}`
                : `Car: Paid (${formatINR(ind.carPaid)})`;
            const waMsg = [
              `*FRIENDS TRIP EXPENSE SUMMARY — ${ind.member.name}*`,
              `Total Paid: ${formatINR(ind.totalPaid)} / ${formatINR(ind.totalRequired)}`,
              hotelLine,
              carLine,
              `Total Pending Due: ${formatINR(ind.totalDue)}`,
            ].join('\n');
            const waUrl = `https://wa.me/?text=${encodeURIComponent(waMsg)}`;
            return (
              <div
                key={ind.member.id}
                className={`kpi-card ${ind.totalDue === 0 ? 'tone-green' : ind.totalPaid > 0 ? 'tone-orange' : 'tone-red'}`}
              >
                <div className="kpi-label">
                  <span>{ind.member.name}</span>
                  <span className="tabular">
                    {ind.totalDue > 0 ? `Due ${formatINR(ind.totalDue)}` : 'Settled'}
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Paid {formatINR(ind.totalPaid)} of {formatINR(ind.totalRequired)}
                  <br />
                  {hotelLine} • {carLine}
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-green btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <MessageCircle size={14} aria-hidden="true" />
                    WhatsApp
                  </a>
                  {ind.hotelDue > 0 && (
                    <a
                      href={`upi://pay?pn=${encodeURIComponent(summary.hotelManager.name)}&am=${ind.hotelDue}&cu=INR&tn=${encodeURIComponent(`${ind.member.name} Hotel share`)}`}
                      className="btn-secondary btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      UPI Hotel
                    </a>
                  )}
                  {ind.carDue > 0 && (
                    <a
                      href={`upi://pay?pn=${encodeURIComponent(summary.carManager.name)}&am=${ind.carDue}&cu=INR&tn=${encodeURIComponent(`${ind.member.name} Car share`)}`}
                      className="btn-secondary btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      UPI Car
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 12: Reports and Export */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Reports &amp; Export (PDF / Excel)</h2>
            <p className="card-subtitle">
              Preview any of the 6 trip reports or export individually / all-in-one.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={exportingPdf}
              onClick={() => handleExportPDF('all')}
            >
              <FileText size={15} aria-hidden="true" />
              {exportingPdf ? 'Generating PDF…' : 'Export All (PDF)'}
            </button>
            <button
              type="button"
              className="btn-green btn-sm"
              onClick={() => handleExportExcel('all')}
            >
              <FileSpreadsheet size={15} aria-hidden="true" />
              Export All (Excel)
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '1rem',
          }}
        >
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label htmlFor="report-picker">Select Report to Preview &amp; Export</label>
            <select
              id="report-picker"
              value={selectedReport}
              onChange={(e) =>
                setSelectedReport(e.target.value as Exclude<ReportKind, 'all'>)
              }
            >
              {REPORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={exportingPdf}
              onClick={() => handleExportPDF(selectedReport)}
            >
              <FileText size={15} aria-hidden="true" />
              Download PDF
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => handleExportExcel(selectedReport)}
            >
              <FileSpreadsheet size={15} aria-hidden="true" />
              Download Excel
            </button>
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
            background: 'var(--surface-subtle)',
          }}
        >
          <h3 id="report-preview-caption" style={{ fontSize: '0.96rem' }}>
            {reportPreview.title}
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.2rem 0 0.75rem' }}>
            {reportPreview.subtitle}
          </p>

          {reportPreview.rows.length === 0 ? (
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--green)' }}>
              {reportPreview.summaryLines?.[0] ?? 'No pending items.'}
            </p>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="report-preview-caption"
              className="table-wrapper"
            >
              <table>
                <thead>
                  <tr>
                    {reportPreview.headers.map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportPreview.rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((cell, ci) =>
                        ci === 0 ? (
                          <th key={ci} scope="row">
                            {cell}
                          </th>
                        ) : (
                          <td key={ci} className="tabular">
                            {cell}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Section 1 & 2: Editable Group Members & Trip Budget Settings */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Users size={18} aria-hidden="true" />
              Group Members &amp; Trip Budget Settings
            </h2>
            <p className="card-subtitle">
              All 7 member names are editable and update every ledger, table, and report automatically.
            </p>
          </div>
        </div>

        <div className="form-grid two-col" style={{ marginBottom: '1rem' }}>
          {state.members.map((m, idx) => (
            <div key={m.id} className="field">
              <label htmlFor={`member-name-${m.id}`}>
                Member {idx + 1}{' '}
                {m.id === state.config.hotelManagerId
                  ? '(Hotel Manager)'
                  : m.id === state.config.carManagerId
                    ? '(Car Manager)'
                    : ''}
              </label>
              <input
                id={`member-name-${m.id}`}
                type="text"
                readOnly={!canEdit}
                value={memberDrafts[m.id] ?? m.name}
                onChange={(e) =>
                  setMemberDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                }
                onBlur={() => {
                  if (!canEdit) return;
                  const draftVal = memberDrafts[m.id];
                  if (draftVal === undefined) return;
                  const finalName = draftVal.trim() || `Member ${idx + 1}`;
                  setMemberDrafts((prev) => {
                    const copy = { ...prev };
                    delete copy[m.id];
                    return copy;
                  });
                  if (finalName !== m.name) {
                    handleMemberNameChange(m.id, finalName);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                }}
              />
            </div>
          ))}
        </div>

        <div className="form-grid two-col">
          <div className="field">
            <label htmlFor="cfg-hotel-pp">Hotel Cost Per Person (₹)</label>
            <input
              id="cfg-hotel-pp"
              type="number"
              min="0"
              readOnly={!canEdit}
              value={hotelCostDraft ?? String(state.config.hotelPerPerson)}
              onFocus={(e) => {
                if (canEdit) setHotelCostDraft(String(state.config.hotelPerPerson));
                e.target.select();
              }}
              onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
              onChange={(e) => setHotelCostDraft(e.target.value)}
              onBlur={() => {
                if (!canEdit || hotelCostDraft === null) return;
                const trimmed = hotelCostDraft.trim();
                const parsed = Number(trimmed);
                setHotelCostDraft(null);
                if (trimmed !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed !== state.config.hotelPerPerson) {
                  onUpdateConfig({ ...state.config, hotelPerPerson: parsed });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="cfg-car-pp">Car Cost Per Person (₹)</label>
            <input
              id="cfg-car-pp"
              type="number"
              min="0"
              readOnly={!canEdit}
              value={carCostDraft ?? String(state.config.carPerPerson)}
              onFocus={(e) => {
                if (canEdit) setCarCostDraft(String(state.config.carPerPerson));
                e.target.select();
              }}
              onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
              onChange={(e) => setCarCostDraft(e.target.value)}
              onBlur={() => {
                if (!canEdit || carCostDraft === null) return;
                const trimmed = carCostDraft.trim();
                const parsed = Number(trimmed);
                setCarCostDraft(null);
                if (trimmed !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed !== state.config.carPerPerson) {
                  onUpdateConfig({ ...state.config, carPerPerson: parsed });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
              }}
            />
          </div>
        </div>
      </section>

      {/* Appearance & Theme Settings */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Appearance &amp; Theme</h2>
            <p className="card-subtitle">
              Follows your phone&apos;s System theme by default, or pin Light / Dark mode.
            </p>
          </div>
          <div className="sub-pill-group" role="group" aria-label="Color theme preference">
            {(
              [
                { id: 'system', label: 'System', icon: RefreshCw },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'dark', label: 'Dark', icon: Moon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`sub-pill-btn ${themePref === opt.id ? 'active' : ''}`}
                  aria-pressed={themePref === opt.id}
                  onClick={() => onChangeTheme(opt.id)}
                >
                  <Icon size={14} aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 13: Persistent Data Storage, Backup & Restore */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">SQLite3 Database, Backup &amp; Restore</h2>
            <p className="card-subtitle">
              Auto-saving active via{' '}
              <strong>
                {storageBackend === 'sqlite'
                  ? `SQLite ${dbInfo?.sqliteVersion ?? '3'} Database + Browser IndexedDB`
                  : storageBackend === 'indexeddb'
                    ? 'Browser IndexedDB (Local Persistent Storage)'
                    : 'In-Memory Fallback (Browser Storage Restricted)'}
              </strong>
              .
            </p>
          </div>
        </div>

        {storageBackend === 'sqlite' && dbInfo && (
          <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}>
            <div>
              <strong>Connected to SQLite3 ({dbInfo.sqliteVersion})</strong>
              <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                File: <code>{dbInfo.dbPath}</code> • Tables: members ({dbInfo.tables.members}),
                transactions ({dbInfo.tables.transactions}), expenses ({dbInfo.tables.expenses}),
                personal_expenses ({dbInfo.tables.personal_expenses})
                {typeof dbInfo.tables.audit_log === 'number'
                  ? `, audit_log (${dbInfo.tables.audit_log})`
                  : ''}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-blue" onClick={onCopyShareLink}>
            <Share2 size={16} aria-hidden="true" />
            Copy Live Share Link
          </button>

          <button type="button" className="btn-secondary" onClick={handleDownloadBackup}>
            <Download size={16} aria-hidden="true" />
            Download Full Backup (.json)
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} aria-hidden="true" />
                Restore Backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="visually-hidden"
                onChange={handleRestoreFile}
              />

              <button type="button" className="btn-secondary" onClick={onLoadDemo}>
                <Sparkles size={16} aria-hidden="true" />
                Load Demo Data
              </button>

              <button
                type="button"
                className="btn-danger-outline"
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reset All Data
              </button>
            </>
          )}
        </div>
      </section>

      <ModalDialog
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Reset All Trip Data?"
      >
        <p style={{ marginTop: 0 }}>
          This will clear all recorded payments, friend transfers, and expenses, and reset the
          7 members and budgets back to defaults. Consider downloading a Manual Backup first.
        </p>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn-secondary"
            autoFocus
            onClick={() => setConfirmResetOpen(false)}
          >
            Keep Current Data
          </button>
          <button
            type="button"
            className="btn-danger-outline"
            onClick={() => {
              onResetClean();
              setConfirmResetOpen(false);
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Yes, Reset Everything
          </button>
        </div>
      </ModalDialog>

      {/* Change Audit Log */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 id="audit-log-caption" className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <History size={18} aria-hidden="true" />
              Change Audit Log ({auditEntries.length})
            </h2>
            <p className="card-subtitle">
              Records who changed what and when across SQLite3 saves.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={auditLoading}
            onClick={loadAudit}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {auditLoading ? 'Refreshing…' : 'Refresh Log'}
          </button>
        </div>

        {auditEntries.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            No edits recorded in the audit log yet.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="audit-log-caption"
            className="table-wrapper stack-mobile"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Manager</th>
                  <th scope="col">Action</th>
                  <th scope="col">Summary</th>
                  <th scope="col">Time</th>
                </tr>
              </thead>
              <tbody>
                {auditEntries.map((entry) => (
                  <tr key={entry.id}>
                    <th scope="row">{entry.actor}</th>
                    <td data-label="Action">
                      <span className="badge badge-neutral">{entry.action}</span>
                    </td>
                    <td data-label="Summary">{entry.summary}</td>
                    <td data-label="Time" className="tabular">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Only Saptarsi — Overall Trip Expenses at the end */}
      <SaptarsiOnlySection
        summary={summary}
        personalExpenses={state.personalExpenses ?? []}
        canEdit={canEdit}
        onAddPersonal={onAddPersonalExpense}
        onEditPersonal={onEditPersonalExpense}
        onDeletePersonal={onDeletePersonalExpense}
      />
    </div>
  );
}
