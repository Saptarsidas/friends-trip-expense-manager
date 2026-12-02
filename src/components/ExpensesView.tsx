import { useMemo, useState } from 'react';
import { BedDouble, Car, Edit2, Plus, Trash2 } from 'lucide-react';
import type { Expense, Member } from '../types';
import { formatINR, type TripSummary } from '../lib/calculations';
import type { ExpenseDraft } from './ExpenseModal';
import { MethodBadge } from './StatusBadge';

interface ExpensesViewProps {
  members: Member[];
  expenses: Expense[];
  summary: TripSummary;
  canEdit: boolean;
  onAddExpense: (draft?: ExpenseDraft) => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
}

export function ExpensesView({
  members,
  expenses,
  summary,
  canEdit,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: ExpensesViewProps) {
  const [poolFilter, setPoolFilter] = useState<'all' | 'Hotel' | 'Car'>('all');
  const [paidByFilter, setPaidByFilter] = useState('all');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const filtered = useMemo(() => {
    return [...expenses]
      .filter((e) => {
        if (poolFilter !== 'all' && e.pool !== poolFilter) return false;
        if (paidByFilter !== 'all' && e.paidById !== paidByFilter) return false;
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
  }, [expenses, poolFilter, paidByFilter]);

  return (
    <div className="stack">
      <div className="kpi-grid">
        <div className="kpi-card tone-blue">
          <div className="kpi-label">
            <span>Actual Hotel Expenses</span>
            <BedDouble size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{formatINR(summary.totalHotelExpenses)}</div>
          <div className="kpi-meta">
            Budget: {formatINR(summary.totalHotelBudget)} • Collected:{' '}
            {formatINR(summary.totalHotelCollected)}
          </div>
        </div>

        <div className="kpi-card tone-purple">
          <div className="kpi-label">
            <span>Actual Car Expenses</span>
            <Car size={16} aria-hidden="true" />
          </div>
          <div className="kpi-value tabular">{formatINR(summary.totalCarExpenses)}</div>
          <div className="kpi-meta">
            Budget: {formatINR(summary.totalCarBudget)} • Collected:{' '}
            {formatINR(summary.totalCarCollected)}
          </div>
        </div>

        <div className="kpi-card tone-orange">
          <div className="kpi-label">Total Actual Trip Expenses</div>
          <div className="kpi-value tabular">{formatINR(summary.totalActualExpenses)}</div>
          <div className="kpi-meta">
            Equal share per person (÷ 7):{' '}
            <strong>{formatINR(summary.equalSharePerPerson, true)}</strong>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 id="expenses-table-caption" className="card-title">
              Expense Ledger ({filtered.length})
            </h2>
            <p className="card-subtitle">
              Track real trip costs (Hotel booking, Room charges, Vehicle booking, Fuel, Driver, Tolls, etc.).
            </p>
          </div>
          {canEdit && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-blue btn-sm"
                onClick={() => onAddExpense({ pool: 'Hotel' })}
              >
                <Plus size={15} aria-hidden="true" />
                Hotel Expense
              </button>
              <button
                type="button"
                className="btn-purple btn-sm"
                onClick={() => onAddExpense({ pool: 'Car' })}
              >
                <Plus size={15} aria-hidden="true" />
                Car Expense
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '1rem',
          }}
        >
          <div className="sub-pill-group" role="group" aria-label="Filter by expense group">
            {(['all', 'Hotel', 'Car'] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`sub-pill-btn ${poolFilter === p ? 'active' : ''}`}
                onClick={() => setPoolFilter(p)}
              >
                {p === 'all' ? 'All Expenses' : `${p} Expenses`}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <label htmlFor="exp-filter-paidby" style={{ fontSize: '0.84rem', fontWeight: 700 }}>
              Paid By:
            </label>
            <select
              id="exp-filter-paidby"
              value={paidByFilter}
              onChange={(e) => setPaidByFilter(e.target.value)}
              style={{ inlineSize: 'auto', minBlockSize: '36px' }}
            >
              <option value="all">Anyone</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>No actual expenses recorded yet.</p>
            {canEdit && (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => onAddExpense()}
              >
                <Plus size={14} aria-hidden="true" />
                Add First Expense
              </button>
            )}
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="expenses-table-caption"
            className="table-wrapper stack-mobile"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Expense Name</th>
                  <th scope="col">Group / Category</th>
                  <th scope="col" className="num-col">Amount</th>
                  <th scope="col">Paid By</th>
                  <th scope="col">Method</th>
                  <th scope="col">Date</th>
                  <th scope="col">Description</th>
                  {canEdit && <th scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => (
                  <tr key={exp.id}>
                    <th scope="row">{exp.name}</th>
                    <td data-label="Category">
                      <span
                        className={`badge ${exp.pool === 'Hotel' ? 'badge-online' : 'badge-cash'}`}
                        style={{ marginInlineEnd: '0.35rem' }}
                      >
                        {exp.pool}
                      </span>
                      <span>{exp.category}</span>
                    </td>
                    <td data-label="Amount" className="num-col tabular" style={{ fontWeight: 800 }}>
                      {formatINR(exp.amount)}
                    </td>
                    <td data-label="Paid By">{memberMap.get(exp.paidById) ?? 'Unknown'}</td>
                    <td data-label="Method">
                      <MethodBadge method={exp.method} />
                    </td>
                    <td data-label="Date" className="tabular">
                      {exp.date}
                    </td>
                    <td data-label="Description">{exp.description || '—'}</td>
                    {canEdit && (
                      <td data-label="Actions">
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Edit expense ${exp.name}`}
                            onClick={() => onEditExpense(exp)}
                          >
                            <Edit2 size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: 'var(--red)' }}
                            aria-label={`Delete expense ${exp.name}`}
                            onClick={() => onDeleteExpense(exp.id)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
