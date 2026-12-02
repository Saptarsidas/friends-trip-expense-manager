import { Banknote, BedDouble, Car, CheckCheck, Globe, Plus } from 'lucide-react';
import type { PaymentMethod, TripConfig } from '../types';
import type { PoolMemberSummary, TripSummary } from '../lib/calculations';
import { formatINR } from '../lib/calculations';
import type { TransactionDraft } from './TransactionModal';
import { MethodBadge, PaymentStatusBadge } from './StatusBadge';

interface CollectionsViewProps {
  summary: TripSummary;
  config: TripConfig;
  canEdit: boolean;
  onQuickPay: (draft: TransactionDraft) => void;
  onMarkAllPoolPaid: (pool: 'Hotel' | 'Car', method: PaymentMethod) => void;
}

function PoolCollectionSection({
  title,
  subtitle,
  managerName,
  pool,
  rows,
  totalBudget,
  totalCollected,
  totalPending,
  captionId,
  accentClass,
  canEdit,
  onPayClick,
  onMarkAllPaid,
}: {
  title: string;
  subtitle: string;
  managerName: string;
  pool: 'Hotel' | 'Car';
  rows: PoolMemberSummary[];
  totalBudget: number;
  totalCollected: number;
  totalPending: number;
  captionId: string;
  accentClass: 'hotel' | 'car';
  canEdit: boolean;
  onPayClick: (row: PoolMemberSummary) => void;
  onMarkAllPaid: (method: PaymentMethod) => void;
}) {
  const pct = Math.min(100, Math.round((totalCollected / (totalBudget || 1)) * 100));

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 id={captionId} className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            {pool === 'Hotel' ? (
              <BedDouble size={18} color="var(--blue)" aria-hidden="true" />
            ) : (
              <Car size={18} color="var(--purple)" aria-hidden="true" />
            )}
            {title}
          </h2>
          <p className="card-subtitle">
            {subtitle} • Manager: <strong>{managerName}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge badge-paid tabular">Collected: {formatINR(totalCollected)}</span>
          <span className="badge badge-pending tabular">Pending: {formatINR(totalPending)}</span>
          {canEdit && totalPending > 0 && (
            <button
              type="button"
              className="btn-green btn-sm"
              onClick={() => onMarkAllPaid(pool === 'Hotel' ? 'UPI' : 'Cash')}
            >
              <CheckCheck size={14} aria-hidden="true" />
              Mark All Paid
            </button>
          )}
        </div>
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.82rem',
            marginBottom: '0.35rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Collection Progress ({pct}%)</span>
          <span className="tabular">
            {formatINR(totalCollected)} / {formatINR(totalBudget)}
          </span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className={`progress-fill ${pct >= 100 ? 'complete' : accentClass}`}
            style={{ inlineSize: `${pct}%` }}
          />
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="table-wrapper stack-mobile"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col" className="num-col">Required</th>
              <th scope="col" className="num-col">Amount Paid</th>
              <th scope="col" className="num-col">Remaining</th>
              <th scope="col">Method</th>
              <th scope="col">Payment Date</th>
              <th scope="col">Status</th>
              {canEdit && <th scope="col">Action</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.member.id}>
                <th scope="row">{row.member.name}</th>
                <td data-label="Required Amount" className="num-col tabular">
                  {formatINR(row.required)}
                </td>
                <td data-label="Amount Paid" className="num-col tabular" style={{ fontWeight: 700 }}>
                  {formatINR(row.paid)}
                  {row.overpaid > 0 && (
                    <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--blue)' }}>
                      +{formatINR(row.overpaid)} extra
                    </span>
                  )}
                </td>
                <td
                  data-label="Remaining Amount"
                  className="num-col tabular"
                  style={{
                    color: row.remaining > 0 ? 'var(--red)' : 'var(--green)',
                    fontWeight: 700,
                  }}
                >
                  {formatINR(row.remaining)}
                </td>
                <td data-label="Payment Method">
                  <MethodBadge method={row.method} />
                </td>
                <td data-label="Payment Date" className="tabular">
                  {row.lastDate ?? '—'}
                </td>
                <td data-label="Payment Status">
                  <PaymentStatusBadge status={row.status} />
                </td>
                {canEdit && (
                  <td data-label="Action">
                    <button
                      type="button"
                      className={
                        row.remaining > 0 ? 'btn-blue btn-sm' : 'btn-secondary btn-sm'
                      }
                      onClick={() => onPayClick(row)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      {row.remaining > 0 ? 'Pay' : 'Add'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function CollectionsView({
  summary,
  config,
  canEdit,
  onQuickPay,
  onMarkAllPoolPaid,
}: CollectionsViewProps) {
  return (
    <div className="stack">
      <div className="alert-banner alert-info">
        <span>
          <strong>Strict Separation Rule:</strong> Hotel collection ({summary.hotelManager.name})
          and Car collection ({summary.carManager.name}) are tracked independently and never mixed.
        </span>
      </div>

      {/* Section 3A: HOTEL COLLECTION – KRISANU */}
      <PoolCollectionSection
        title={`HOTEL COLLECTION – ${summary.hotelManager.name.toUpperCase()}`}
        subtitle={`Duration: ${config.hotelDurationDays} Days • ${formatINR(summary.hotelPerPerson)} per person`}
        managerName={summary.hotelManager.name}
        pool="Hotel"
        rows={summary.hotelCollectionRows}
        totalBudget={summary.totalHotelBudget}
        totalCollected={summary.totalHotelCollected}
        totalPending={summary.totalHotelPending}
        captionId="hotel-collection-caption"
        accentClass="hotel"
        canEdit={canEdit}
        onPayClick={(row) =>
          onQuickPay({
            senderId: row.member.id,
            receiverId: config.hotelManagerId,
            purpose: 'Hotel',
            amount: row.remaining > 0 ? row.remaining : summary.hotelPerPerson,
            method: 'UPI',
          })
        }
        onMarkAllPaid={(method) => onMarkAllPoolPaid('Hotel', method)}
      />

      {/* Section 3B: CAR COLLECTION – SAPTARSI */}
      <PoolCollectionSection
        title={`CAR COLLECTION – ${summary.carManager.name.toUpperCase()}`}
        subtitle={`Duration: ${config.carDurationDays} Days • ${formatINR(summary.carPerPerson)} per person`}
        managerName={summary.carManager.name}
        pool="Car"
        rows={summary.carCollectionRows}
        totalBudget={summary.totalCarBudget}
        totalCollected={summary.totalCarCollected}
        totalPending={summary.totalCarPending}
        captionId="car-collection-caption"
        accentClass="car"
        canEdit={canEdit}
        onPayClick={(row) =>
          onQuickPay({
            senderId: row.member.id,
            receiverId: config.carManagerId,
            purpose: 'Car',
            amount: row.remaining > 0 ? row.remaining : summary.carPerPerson,
            method: 'Cash',
          })
        }
        onMarkAllPaid={(method) => onMarkAllPoolPaid('Car', method)}
      />

      {/* Section 6: CASH AND ONLINE PAYMENT TRACKER */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Cash &amp; Online Payment Tracker</h2>
            <p className="card-subtitle">
              Real-time split between <strong style={{ color: 'var(--purple)' }}>Cash</strong> and{' '}
              <strong style={{ color: 'var(--blue)' }}>Online (UPI / Bank)</strong> across both managers.
            </p>
          </div>
          {canEdit && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-purple btn-sm"
                onClick={() => onQuickPay({ method: 'Cash', purpose: 'Hotel' })}
              >
                <Banknote size={15} aria-hidden="true" />
                + Cash Entry
              </button>
              <button
                type="button"
                className="btn-blue btn-sm"
                onClick={() => onQuickPay({ method: 'UPI', purpose: 'Car' })}
              >
                <Globe size={15} aria-hidden="true" />
                + Online Entry
              </button>
            </div>
          )}
        </div>

        <div className="kpi-grid">
          <div className="kpi-card tone-purple">
            <div className="kpi-label">Cash Received by {summary.hotelManager.name}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--purple)' }}>
              {formatINR(summary.cashReceivedByKrisanu)}
            </div>
            <div className="kpi-meta">
              Cash in hand after hotel cash spend:{' '}
              <strong>{formatINR(summary.krisanuCashBalance)}</strong>
            </div>
          </div>

          <div className="kpi-card tone-blue">
            <div className="kpi-label">Online Received by {summary.hotelManager.name}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--blue)' }}>
              {formatINR(summary.onlineReceivedByKrisanu)}
            </div>
            <div className="kpi-meta">
              UPI + Bank • Remaining online:{' '}
              <strong>{formatINR(summary.krisanuOnlineBalance)}</strong>
            </div>
          </div>

          <div className="kpi-card tone-purple">
            <div className="kpi-label">Cash Received by {summary.carManager.name}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--purple)' }}>
              {formatINR(summary.cashReceivedBySaptarsi)}
            </div>
            <div className="kpi-meta">
              Cash in hand after car cash spend:{' '}
              <strong>{formatINR(summary.saptarsiCashBalance)}</strong>
            </div>
          </div>

          <div className="kpi-card tone-blue">
            <div className="kpi-label">Online Received by {summary.carManager.name}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--blue)' }}>
              {formatINR(summary.onlineReceivedBySaptarsi)}
            </div>
            <div className="kpi-meta">
              UPI + Bank • Remaining online:{' '}
              <strong>{formatINR(summary.saptarsiOnlineBalance)}</strong>
            </div>
          </div>

          <div className="kpi-card tone-purple">
            <div className="kpi-label">Total Cash Available</div>
            <div className="kpi-value tabular" style={{ color: 'var(--purple)' }}>
              {formatINR(summary.totalCashAvailable)}
            </div>
            <div className="kpi-meta">
              Collected {formatINR(summary.totalCashCollected)} − Cash spent{' '}
              {formatINR(summary.cashExpensesByKrisanu + summary.cashExpensesBySaptarsi)}
            </div>
          </div>

          <div className="kpi-card tone-blue">
            <div className="kpi-label">Total Online Payments</div>
            <div className="kpi-value tabular" style={{ color: 'var(--blue)' }}>
              {formatINR(summary.totalOnlineCollected)}
            </div>
            <div className="kpi-meta">
              Remaining online balance: <strong>{formatINR(summary.totalOnlineAvailable)}</strong>
            </div>
          </div>

          <div className="kpi-card tone-red">
            <div className="kpi-label">Total Pending Collections</div>
            <div className="kpi-value tabular" style={{ color: 'var(--red)' }}>
              {formatINR(summary.totalPendingAmount)}
            </div>
            <div className="kpi-meta">
              Hotel {formatINR(summary.totalHotelPending)} + Car{' '}
              {formatINR(summary.totalCarPending)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
