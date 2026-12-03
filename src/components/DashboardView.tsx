import { useState } from 'react';
import {
  ArrowLeftRight,
  BedDouble,
  Car,
  CheckCircle2,
  Coins,
  Plus,
  Receipt,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { PaymentMethod, PersonalExpense, TripConfig } from '../types';
import type { TripSummary } from '../lib/calculations';
import { formatINR } from '../lib/calculations';
import { PaymentStatusBadge } from './StatusBadge';
import type { PersonalExpenseDraft } from './PersonalExpenseModal';
import { SaptarsiOnlySection } from './SaptarsiOnlySection';

interface DashboardViewProps {
  summary: TripSummary;
  config: TripConfig;
  personalExpenses: PersonalExpense[];
  canEdit: boolean;
  onInlinePoolEdit: (
    memberId: string,
    pool: 'Hotel' | 'Car',
    targetAmount: number,
    method: PaymentMethod,
  ) => void;
  onOpenAddTransfer: () => void;
  onOpenAddExpense: () => void;
  onAddPersonalExpense: (draft?: PersonalExpenseDraft) => void;
  onEditPersonalExpense: (exp: PersonalExpense) => void;
  onDeletePersonalExpense: (id: string) => void;
  onLoadDemo: () => void;
  onNavigate: (tab: 'collections' | 'transfers' | 'expenses' | 'settle') => void;
}

function InlineEditableMoney({
  value,
  ariaLabel,
  onCommit,
}: {
  value: number;
  ariaLabel: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      aria-label={ariaLabel}
      className="inline-money-input tabular"
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) {
          const trimmed = draft.trim();
          if (trimmed !== '') {
            const parsed = Number(trimmed);
            if (Number.isFinite(parsed) && parsed >= 0 && parsed !== value) {
              onCommit(parsed);
            }
          }
          setDraft(null);
        }
      }}
      onWheel={(e) => {
        (e.currentTarget as HTMLInputElement).blur();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(null);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function DashboardView({
  summary,
  config,
  personalExpenses,
  canEdit,
  onInlinePoolEdit,
  onOpenAddTransfer,
  onOpenAddExpense,
  onAddPersonalExpense,
  onEditPersonalExpense,
  onDeletePersonalExpense,
  onLoadDemo,
  onNavigate,
}: DashboardViewProps) {
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>('Cash');
  const isFreshEmpty =
    summary.totalAmountCollected === 0 && summary.totalActualExpenses === 0;

  return (
    <div className="stack">
      {/* Quick Actions & Demo Banner */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 className="card-title">Trip Financial Overview</h2>
            <p className="card-subtitle">
              7 Friends • {formatINR(summary.totalPerPerson)}/person ({formatINR(summary.hotelPerPerson)}{' '}
              Hotel {config.hotelDurationDays}D + {formatINR(summary.carPerPerson)} Car{' '}
              {config.carDurationDays}D)
            </p>
          </div>
          {canEdit && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-blue" onClick={onOpenAddTransfer}>
                <Plus size={16} aria-hidden="true" />
                Record Payment
              </button>
              <button type="button" className="btn-primary" onClick={onOpenAddExpense}>
                <Receipt size={16} aria-hidden="true" />
                Add Expense
              </button>
              {isFreshEmpty && (
                <button type="button" className="btn-secondary" onClick={onLoadDemo}>
                  <Sparkles size={16} aria-hidden="true" />
                  Load Demo Data
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 7 Required Dashboard Cards (Section 10) */}
      <section aria-label="Trip summary metrics" className="kpi-grid">
        <div className="kpi-card tone-slate">
          <div className="kpi-label">
            <span>1. Total Trip Budget</span>
            <Wallet size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{formatINR(summary.totalTripBudget)}</div>
          <div className="kpi-meta">
            {formatINR(summary.totalPerPerson)} × {summary.memberCount} members
          </div>
        </div>

        <div className="kpi-card tone-blue">
          <div className="kpi-label">
            <span>2. Total Hotel Collection</span>
            <BedDouble size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">
            {formatINR(summary.totalHotelCollected)}
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              {' '}
              / {formatINR(summary.totalHotelBudget)}
            </span>
          </div>
          <div className="kpi-meta">
            Manager: <strong>{summary.hotelManager.name}</strong> ({config.hotelDurationDays}{' '}
            Days)
          </div>
        </div>

        <div className="kpi-card tone-purple">
          <div className="kpi-label">
            <span>3. Total Car Collection</span>
            <Car size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">
            {formatINR(summary.totalCarCollected)}
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              {' '}
              / {formatINR(summary.totalCarBudget)}
            </span>
          </div>
          <div className="kpi-meta">
            Manager: <strong>{summary.carManager.name}</strong> ({config.carDurationDays} Days)
          </div>
        </div>

        <div className="kpi-card tone-green">
          <div className="kpi-label">
            <span>4. Total Amount Collected</span>
            <CheckCircle2 size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--green)' }}>
            {formatINR(summary.totalAmountCollected)}
          </div>
          <div className="kpi-meta">
            Cash: {formatINR(summary.totalCashCollected)} • Online:{' '}
            {formatINR(summary.totalOnlineCollected)}
          </div>
        </div>

        <div className="kpi-card tone-red">
          <div className="kpi-label">
            <span>5. Total Pending Amount</span>
            <Coins size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--red)' }}>
            {formatINR(summary.totalPendingAmount)}
          </div>
          <div className="kpi-meta">
            Hotel Due: {formatINR(summary.totalHotelPending)} • Car Due:{' '}
            {formatINR(summary.totalCarPending)}
          </div>
        </div>

        <div className="kpi-card tone-orange">
          <div className="kpi-label">
            <span>6. Total Actual Expenses</span>
            <Receipt size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{formatINR(summary.totalActualExpenses)}</div>
          <div className="kpi-meta">
            Hotel: {formatINR(summary.totalHotelExpenses)} • Car:{' '}
            {formatINR(summary.totalCarExpenses)}
          </div>
        </div>

        <div className="kpi-card tone-purple">
          <div className="kpi-label">
            <span>7. Remaining Cash Balance</span>
            <ArrowLeftRight size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--purple)' }}>
            {formatINR(summary.totalCashAvailable)}
          </div>
          <div className="kpi-meta">
            Net Pool (Cash + Online): {formatINR(summary.remainingPoolBalance)}
          </div>
        </div>
      </section>

      {/* Section 4: Individual Payment Tracking (Inline Editable) */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 id="individual-table-title" className="card-title">
              Individual Payment Tracking
            </h2>
            <p className="card-subtitle">
              {canEdit
                ? 'Edit Hotel Paid or Car Paid directly below — dues, totals, and manager balances recalculate automatically.'
                : 'Read-only view of each member’s Hotel, Car, and Total contributions.'}
            </p>
          </div>
          {canEdit && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label htmlFor="inline-method-select" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                Inline Edit Mode:
              </label>
              <select
                id="inline-method-select"
                value={quickMethod}
                onChange={(e) => setQuickMethod(e.target.value as PaymentMethod)}
                style={{ inlineSize: 'auto', minBlockSize: '36px', padding: '0.25rem 0.6rem' }}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI (Online)</option>
                <option value="Bank">Bank (Online)</option>
              </select>
            </div>
          )}
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="individual-table-title"
          className="table-wrapper"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col" className="num-col">
                  Hotel Paid
                </th>
                <th scope="col" className="num-col">
                  Hotel Due
                </th>
                <th scope="col" className="num-col">
                  Car Paid
                </th>
                <th scope="col" className="num-col">
                  Car Due
                </th>
                <th scope="col" className="num-col">
                  Total Paid
                </th>
                <th scope="col" className="num-col">
                  Total Due
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {summary.individualRows.map((row) => (
                <tr key={row.member.id}>
                  <th scope="row">
                    <div>{row.member.name}</div>
                    {row.member.id === summary.hotelManager.id && (
                      <span className="badge badge-online" style={{ marginTop: 2 }}>
                        Hotel Mgr
                      </span>
                    )}
                    {row.member.id === summary.carManager.id && (
                      <span className="badge badge-cash" style={{ marginTop: 2 }}>
                        Car Mgr
                      </span>
                    )}
                  </th>
                  <td className="num-col tabular" style={{ fontWeight: 700 }}>
                    {canEdit ? (
                      <InlineEditableMoney
                        value={row.hotelPaid}
                        ariaLabel={`${row.member.name} Hotel Paid`}
                        onCommit={(val) =>
                          onInlinePoolEdit(row.member.id, 'Hotel', val, quickMethod)
                        }
                      />
                    ) : (
                      formatINR(row.hotelPaid)
                    )}
                  </td>
                  <td
                    className="num-col tabular"
                    style={{
                      color: row.hotelDue > 0 ? 'var(--red)' : 'var(--green)',
                      fontWeight: 700,
                    }}
                  >
                    {formatINR(row.hotelDue)}
                  </td>
                  <td className="num-col tabular" style={{ fontWeight: 700 }}>
                    {canEdit ? (
                      <InlineEditableMoney
                        value={row.carPaid}
                        ariaLabel={`${row.member.name} Car Paid`}
                        onCommit={(val) =>
                          onInlinePoolEdit(row.member.id, 'Car', val, quickMethod)
                        }
                      />
                    ) : (
                      formatINR(row.carPaid)
                    )}
                  </td>
                  <td
                    className="num-col tabular"
                    style={{
                      color: row.carDue > 0 ? 'var(--red)' : 'var(--green)',
                      fontWeight: 700,
                    }}
                  >
                    {formatINR(row.carDue)}
                  </td>
                  <td className="num-col tabular" style={{ fontWeight: 700 }}>
                    {formatINR(row.totalPaid)}
                  </td>
                  <td
                    className="num-col tabular"
                    style={{
                      color: row.totalDue > 0 ? 'var(--red)' : 'var(--green)',
                      fontWeight: 700,
                    }}
                  >
                    {formatINR(row.totalDue)}
                  </td>
                  <td>
                    <PaymentStatusBadge status={row.overallStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Group Total (7)</th>
                <td className="num-col tabular">{formatINR(summary.totalHotelCollected)}</td>
                <td className="num-col tabular" style={{ color: 'var(--red)' }}>
                  {formatINR(summary.totalHotelPending)}
                </td>
                <td className="num-col tabular">{formatINR(summary.totalCarCollected)}</td>
                <td className="num-col tabular" style={{ color: 'var(--red)' }}>
                  {formatINR(summary.totalCarPending)}
                </td>
                <td className="num-col tabular" style={{ color: 'var(--green)' }}>
                  {formatINR(summary.totalAmountCollected)}
                </td>
                <td className="num-col tabular" style={{ color: 'var(--red)' }}>
                  {formatINR(summary.totalPendingAmount)}
                </td>
                <td>
                  <span className="tabular" style={{ fontSize: '0.82rem' }}>
                    Target {formatINR(summary.totalTripBudget)}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Section 8: Automatic Balance Calculator */}
      <section className="two-col-grid" aria-label="Manager pool balances">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Hotel Pool — {summary.hotelManager.name}
              </h2>
              <p className="card-subtitle">
                Separate Hotel Fund ({config.hotelDurationDays} Days •{' '}
                {formatINR(summary.hotelPerPerson)}/person)
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onNavigate('collections')}
            >
              Manage Collection
            </button>
          </div>
          <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.92rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Collected (Cash {formatINR(summary.cashReceivedByKrisanu)} + Online {formatINR(summary.onlineReceivedByKrisanu)})</span>
              <strong className="tabular">{formatINR(summary.totalHotelCollected)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Pending Hotel Collection</span>
              <strong className="tabular" style={{ color: 'var(--red)' }}>
                {formatINR(summary.totalHotelPending)}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Actual Hotel Expenses Paid by {summary.hotelManager.name}</span>
              <strong className="tabular">{formatINR(summary.krisanuPaidHotelExpenses)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '0.5rem',
                borderTop: '1px solid var(--border)',
              }}
            >
              <strong>Remaining Balance with {summary.hotelManager.name}</strong>
              <strong
                className="tabular"
                style={{
                  color:
                    summary.krisanuRemainingBalance >= 0 ? 'var(--green)' : 'var(--red)',
                }}
              >
                {formatINR(summary.krisanuRemainingBalance)}
              </strong>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Car Pool — {summary.carManager.name}</h2>
              <p className="card-subtitle">
                Separate Car Fund ({config.carDurationDays} Days •{' '}
                {formatINR(summary.carPerPerson)}/person)
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onNavigate('collections')}
            >
              Manage Collection
            </button>
          </div>
          <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.92rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Collected (Cash {formatINR(summary.cashReceivedBySaptarsi)} + Online {formatINR(summary.onlineReceivedBySaptarsi)})</span>
              <strong className="tabular">{formatINR(summary.totalCarCollected)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Pending Car Collection</span>
              <strong className="tabular" style={{ color: 'var(--red)' }}>
                {formatINR(summary.totalCarPending)}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Actual Car Expenses Paid by {summary.carManager.name}</span>
              <strong className="tabular">{formatINR(summary.saptarsiPaidCarExpenses)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '0.5rem',
                borderTop: '1px solid var(--border)',
              }}
            >
              <strong>Remaining Balance with {summary.carManager.name}</strong>
              <strong
                className="tabular"
                style={{
                  color:
                    summary.saptarsiRemainingBalance >= 0 ? 'var(--green)' : 'var(--red)',
                }}
              >
                {formatINR(summary.saptarsiRemainingBalance)}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* Only Saptarsi — Overall Trip Expenses */}
      <SaptarsiOnlySection
        summary={summary}
        personalExpenses={personalExpenses}
        canEdit={canEdit}
        onAddPersonal={onAddPersonalExpense}
        onEditPersonal={onEditPersonalExpense}
        onDeletePersonal={onDeletePersonalExpense}
      />
    </div>
  );
}
