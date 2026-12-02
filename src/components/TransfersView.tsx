import { useMemo, useState } from 'react';
import { ArrowRight, Edit2, Plus, Trash2 } from 'lucide-react';
import type { Member, Transaction, TripConfig } from '../types';
import { formatINR, isOnlineMethod, type TripSummary } from '../lib/calculations';
import type { TransactionDraft } from './TransactionModal';
import { MethodBadge, PaymentStatusBadge } from './StatusBadge';

interface TransfersViewProps {
  members: Member[];
  config: TripConfig;
  transactions: Transaction[];
  summary: TripSummary;
  canEdit: boolean;
  onAddTransfer: (draft?: TransactionDraft) => void;
  onEditTransfer: (tx: Transaction) => void;
  onDeleteTransfer: (id: string) => void;
}

export function TransfersView({
  members,
  config,
  transactions,
  summary,
  canEdit,
  onAddTransfer,
  onEditTransfer,
  onDeleteTransfer,
}: TransfersViewProps) {
  const [filterMember, setFilterMember] = useState('all');
  const [filterManager, setFilterManager] = useState('all');
  const [filterPurpose, setFilterPurpose] = useState('all');
  const [filterMode, setFilterMode] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const memberStatusMap = useMemo(() => {
    const map = new Map<string, { hotel: string; car: string; overall: string }>();
    for (const r of summary.individualRows) {
      map.set(r.member.id, {
        hotel: r.hotelStatus,
        car: r.carStatus,
        overall: r.overallStatus,
      });
    }
    return map;
  }, [summary]);

  const filteredTxs = useMemo(() => {
    return [...transactions]
      .filter((tx) => {
        if (
          filterMember !== 'all' &&
          tx.senderId !== filterMember &&
          tx.receiverId !== filterMember
        ) {
          return false;
        }
        if (filterManager === 'hotel' && tx.receiverId !== config.hotelManagerId) {
          return false;
        }
        if (filterManager === 'car' && tx.receiverId !== config.carManagerId) {
          return false;
        }
        if (filterPurpose !== 'all' && tx.purpose !== filterPurpose) {
          return false;
        }
        if (filterMode === 'Cash' && tx.method !== 'Cash') return false;
        if (filterMode === 'Online' && !isOnlineMethod(tx.method)) return false;
        if (filterMode === 'UPI' && tx.method !== 'UPI') return false;
        if (filterMode === 'Bank' && tx.method !== 'Bank') return false;
        if (filterDate && tx.date !== filterDate) return false;
        if (filterStatus !== 'all') {
          const st = memberStatusMap.get(tx.senderId);
          const relevantStatus =
            tx.purpose === 'Hotel'
              ? st?.hotel
              : tx.purpose === 'Car'
                ? st?.car
                : st?.overall;
          if (relevantStatus !== filterStatus) return false;
        }
        return true;
      })
      .sort((a, b) =>
        a.date !== b.date
          ? a.date > b.date
            ? -1
            : 1
          : a.createdAt > b.createdAt
            ? -1
            : 1,
      );
  }, [
    transactions,
    filterMember,
    filterManager,
    filterPurpose,
    filterMode,
    filterDate,
    filterStatus,
    config,
    memberStatusMap,
  ]);

  const pendingMembers = useMemo(() => {
    if (filterStatus !== 'Pending' && filterStatus !== 'Partially Paid') return [];
    return summary.individualRows.filter((r) => {
      if (filterMember !== 'all' && r.member.id !== filterMember) return false;
      if (filterStatus === 'Pending') {
        return r.hotelDue === summary.hotelPerPerson || r.carDue === summary.carPerPerson;
      }
      return r.overallStatus === 'Partially Paid';
    });
  }, [summary, filterStatus, filterMember]);

  const filteredTotal = filteredTxs.reduce((s, t) => s + t.amount, 0);

  return (
    <div className="stack">
      {/* Section 5: Who Paid Whom? */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Who Paid Whom? — Friend Transfers</h2>
            <p className="card-subtitle">
              Record every payment or transfer between friends. Transfers never count as new trip expenses.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn-blue"
              onClick={() => onAddTransfer()}
            >
              <Plus size={16} aria-hidden="true" />
              Record Transfer
            </button>
          )}
        </div>

        <div className="alert-banner alert-info">
          <span>
            <strong>Important Rule:</strong> Money transferred between friends (e.g. Ankan →{' '}
            {summary.hotelManager.name}, Aman → {summary.carManager.name}) updates collection
            balances and settlement only — it is <strong>not</strong> added to Actual Trip Expenses.
          </span>
        </div>
      </section>

      {/* Section 11: Payment History & Filters */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 id="history-table-caption" className="card-title">
              Payment History ({filteredTxs.length})
            </h2>
            <p className="card-subtitle">
              Filtered total: <strong className="tabular">{formatINR(filteredTotal)}</strong>
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => {
              setFilterMember('all');
              setFilterManager('all');
              setFilterPurpose('all');
              setFilterMode('all');
              setFilterDate('');
              setFilterStatus('all');
            }}
          >
            Clear Filters
          </button>
        </div>

        <search aria-label="Payment history filters" style={{ marginBottom: '1rem' }}>
          <div className="filter-grid">
            <div className="field">
              <label htmlFor="f-member">Member</label>
              <select
                id="f-member"
                value={filterMember}
                onChange={(e) => setFilterMember(e.target.value)}
              >
                <option value="all">All 7 Members</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="f-manager">Payment Manager</label>
              <select
                id="f-manager"
                value={filterManager}
                onChange={(e) => setFilterManager(e.target.value)}
              >
                <option value="all">All Receivers</option>
                <option value="hotel">{summary.hotelManager.name} (Hotel)</option>
                <option value="car">{summary.carManager.name} (Car)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="f-purpose">Hotel / Car / Other</label>
              <select
                id="f-purpose"
                value={filterPurpose}
                onChange={(e) => setFilterPurpose(e.target.value)}
              >
                <option value="all">All Purposes</option>
                <option value="Hotel">Hotel</option>
                <option value="Car">Car</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="f-mode">Cash / Online</label>
              <select
                id="f-mode"
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value)}
              >
                <option value="all">All Methods</option>
                <option value="Cash">Cash</option>
                <option value="Online">All Online (UPI + Bank)</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="f-date">Date</label>
              <input
                id="f-date"
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="f-status">Paid / Pending Status</label>
              <select
                id="f-status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>
        </search>

        {pendingMembers.length > 0 && (
          <div className="alert-banner alert-warn" style={{ marginBottom: '1rem' }}>
            <div>
              <strong>Pending / Partial Dues matching filter:</strong>
              <ul style={{ margin: '0.35rem 0 0 1.2rem', padding: 0 }}>
                {pendingMembers.map((r) => (
                  <li key={r.member.id}>
                    {r.member.name}: Hotel Due {formatINR(r.hotelDue)}, Car Due{' '}
                    {formatINR(r.carDue)} (Total Due {formatINR(r.totalDue)})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {filteredTxs.length === 0 ? (
          <div className="empty-state">
            <p>No transfers match the selected filters yet.</p>
            {canEdit && (
              <button
                type="button"
                className="btn-blue btn-sm"
                onClick={() => onAddTransfer()}
              >
                <Plus size={14} aria-hidden="true" />
                Add First Transfer
              </button>
            )}
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="history-table-caption"
            className="table-wrapper stack-mobile"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Transfer (Sender → Receiver)</th>
                  <th scope="col" className="num-col">Amount</th>
                  <th scope="col">Purpose</th>
                  <th scope="col">Method</th>
                  <th scope="col">Date</th>
                  <th scope="col">Sender Pool Status</th>
                  <th scope="col">Notes / Ref</th>
                  {canEdit && <th scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredTxs.map((tx) => {
                  const senderName = memberMap.get(tx.senderId) ?? 'Unknown';
                  const receiverName = memberMap.get(tx.receiverId) ?? 'Unknown';
                  const st = memberStatusMap.get(tx.senderId);
                  const statusVal =
                    tx.purpose === 'Hotel'
                      ? (st?.hotel as 'Paid' | 'Partially Paid' | 'Pending')
                      : tx.purpose === 'Car'
                        ? (st?.car as 'Paid' | 'Partially Paid' | 'Pending')
                        : (st?.overall as 'Paid' | 'Partially Paid' | 'Pending');

                  return (
                    <tr key={tx.id}>
                      <th scope="row">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span>{senderName}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                          <span>
                            {tx.senderId === tx.receiverId
                              ? `${receiverName} (Self Pool)`
                              : receiverName}
                          </span>
                        </span>
                      </th>
                      <td data-label="Amount" className="num-col tabular" style={{ fontWeight: 800 }}>
                        {formatINR(tx.amount)}
                      </td>
                      <td data-label="Purpose">
                        <span className="badge badge-neutral">{tx.purpose}</span>
                      </td>
                      <td data-label="Method">
                        <MethodBadge method={tx.method} />
                      </td>
                      <td data-label="Date" className="tabular">
                        {tx.date}
                      </td>
                      <td data-label="Sender Pool Status">
                        {statusVal ? <PaymentStatusBadge status={statusVal} /> : '—'}
                      </td>
                      <td data-label="Notes / Ref">
                        <div style={{ fontSize: '0.84rem' }}>
                          {tx.notes || '—'}
                          {tx.transactionId && (
                            <div style={{ color: 'var(--text-light)', fontSize: '0.76rem' }}>
                              Ref: {tx.transactionId}
                            </div>
                          )}
                        </div>
                      </td>
                      {canEdit && (
                        <td data-label="Actions">
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Edit transfer ${senderName} to ${receiverName}`}
                              onClick={() => onEditTransfer(tx)}
                            >
                              <Edit2 size={15} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ color: 'var(--red)' }}
                              aria-label={`Delete transfer ${senderName} to ${receiverName}`}
                              onClick={() => onDeleteTransfer(tx.id)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
