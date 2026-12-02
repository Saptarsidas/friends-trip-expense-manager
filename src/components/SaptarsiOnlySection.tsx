import { Edit2, Plus, Trash2, UserCheck } from 'lucide-react';
import type { PersonalExpense } from '../types';
import { formatINR, type TripSummary } from '../lib/calculations';
import type { PersonalExpenseDraft } from './PersonalExpenseModal';
import { MethodBadge } from './StatusBadge';

interface SaptarsiOnlySectionProps {
  summary: TripSummary;
  personalExpenses: PersonalExpense[];
  canEdit: boolean;
  onAddPersonal: (draft?: PersonalExpenseDraft) => void;
  onEditPersonal: (exp: PersonalExpense) => void;
  onDeletePersonal: (id: string) => void;
}

export function SaptarsiOnlySection({
  summary,
  personalExpenses,
  canEdit,
  onAddPersonal,
  onEditPersonal,
  onDeletePersonal,
}: SaptarsiOnlySectionProps) {
  const s = summary.saptarsiOnly;
  const sorted = [...personalExpenses].sort((a, b) =>
    a.date !== b.date
      ? a.date > b.date
        ? -1
        : 1
      : a.createdAt > b.createdAt
        ? -1
        : 1,
  );

  return (
    <section
      className="card"
      style={{
        borderColor: 'var(--blue-border)',
        borderWidth: '2px',
        background: 'linear-gradient(180deg, #f8faff 0%, #ffffff 100%)',
      }}
      aria-labelledby="saptarsi-only-heading"
    >
      <div className="card-header">
        <div>
          <h2
            id="saptarsi-only-heading"
            className="card-title"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <UserCheck size={19} color="var(--blue)" aria-hidden="true" />
            Only {s.member.name} — Overall Trip Expenses
          </h2>
          <p className="card-subtitle">
            Personal trip cost tracker strictly for <strong>{s.member.name}</strong> (Hotel + Car
            + Personal-only spend). Does not affect the other 6 friends.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="btn-blue btn-sm"
            onClick={() => onAddPersonal()}
          >
            <Plus size={15} aria-hidden="true" />
            Add Personal Expense
          </button>
        )}
      </div>

      <div className="kpi-grid" style={{ marginBottom: '1.15rem' }}>
        <div className="kpi-card tone-blue">
          <div className="kpi-label">Hotel Paid ({summary.hotelManager.name})</div>
          <div className="kpi-value tabular">{formatINR(s.hotelPaid)}</div>
          <div className="kpi-meta">
            Required: {formatINR(summary.hotelPerPerson)} • Due:{' '}
            <strong style={{ color: s.hotelDue > 0 ? 'var(--red)' : 'var(--green)' }}>
              {formatINR(s.hotelDue)}
            </strong>
          </div>
        </div>

        <div className="kpi-card tone-purple">
          <div className="kpi-label">Car Paid ({summary.carManager.name})</div>
          <div className="kpi-value tabular">{formatINR(s.carPaid)}</div>
          <div className="kpi-meta">
            Required: {formatINR(summary.carPerPerson)} • Due:{' '}
            <strong style={{ color: s.carDue > 0 ? 'var(--red)' : 'var(--green)' }}>
              {formatINR(s.carDue)}
            </strong>
          </div>
        </div>

        <div className="kpi-card tone-orange">
          <div className="kpi-label">Personal-Only Expenses</div>
          <div className="kpi-value tabular">{formatINR(s.personalTotal)}</div>
          <div className="kpi-meta">
            Cash: {formatINR(s.personalCash)} • Online: {formatINR(s.personalOnline)}
          </div>
        </div>

        <div className="kpi-card tone-green">
          <div className="kpi-label">{s.member.name} Overall Trip Total</div>
          <div className="kpi-value tabular" style={{ color: 'var(--green)' }}>
            {formatINR(s.totalSaptarsiPaidSoFar)}
          </div>
          <div className="kpi-meta">
            Planned Total ({formatINR(summary.totalPerPerson)} + Personal):{' '}
            <strong>{formatINR(s.overallPlannedCost)}</strong>
            {summary.totalActualExpenses > 0 && (
              <>
                <br />
                Actual Split ({formatINR(s.groupEqualShare, true)} + Personal):{' '}
                <strong>{formatINR(s.overallActualCost, true)}</strong>
              </>
            )}
          </div>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div
          style={{
            padding: '1rem',
            borderRadius: 'var(--radius-sm)',
            border: '1px dashed var(--border-strong)',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.9rem',
          }}
        >
          No personal-only expenses recorded for {s.member.name} yet (food, shopping, tickets, etc.).
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="saptarsi-only-heading"
          className="table-wrapper stack-mobile"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Personal Expense</th>
                <th scope="col">Category</th>
                <th scope="col" className="num-col">Amount</th>
                <th scope="col">Method</th>
                <th scope="col">Date</th>
                <th scope="col">Notes</th>
                {canEdit && <th scope="col">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((exp) => (
                <tr key={exp.id}>
                  <th scope="row">{exp.name}</th>
                  <td data-label="Category">
                    <span className="badge badge-neutral">{exp.category}</span>
                  </td>
                  <td data-label="Amount" className="num-col tabular" style={{ fontWeight: 800 }}>
                    {formatINR(exp.amount)}
                  </td>
                  <td data-label="Method">
                    <MethodBadge method={exp.method} />
                  </td>
                  <td data-label="Date" className="tabular">
                    {exp.date}
                  </td>
                  <td data-label="Notes">{exp.notes || '—'}</td>
                  {canEdit && (
                    <td data-label="Actions">
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit personal expense ${exp.name}`}
                          onClick={() => onEditPersonal(exp)}
                        >
                          <Edit2 size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ color: 'var(--red)' }}
                          aria-label={`Delete personal expense ${exp.name}`}
                          onClick={() => onDeletePersonal(exp.id)}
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
  );
}
