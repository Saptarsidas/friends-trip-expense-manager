import React, { useEffect, useState } from 'react';
import type {
  PaymentMethod,
  PersonalExpense,
  PersonalExpenseCategory,
} from '../types';
import { getTodayISO, PERSONAL_CATEGORIES } from '../lib/defaults';
import { ModalDialog } from './ModalDialog';

export interface PersonalExpenseDraft {
  editingId?: string;
  name?: string;
  amount?: number;
  category?: PersonalExpenseCategory;
  date?: string;
  method?: PaymentMethod;
  notes?: string;
}

interface PersonalExpenseModalProps {
  open: boolean;
  onClose: () => void;
  ownerName: string;
  initialDraft?: PersonalExpenseDraft | null;
  onSave: (exp: Omit<PersonalExpense, 'id' | 'createdAt'>, editingId?: string) => void;
}

export function PersonalExpenseModal({
  open,
  onClose,
  ownerName,
  initialDraft,
  onSave,
}: PersonalExpenseModalProps) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<PersonalExpenseCategory>('Food & Drinks');
  const [date, setDate] = useState(getTodayISO());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialDraft?.name ?? '');
    setAmount(initialDraft?.amount ? String(initialDraft.amount) : '');
    setCategory(initialDraft?.category ?? 'Food & Drinks');
    setDate(initialDraft?.date ?? getTodayISO());
    setMethod(initialDraft?.method ?? 'UPI');
    setNotes(initialDraft?.notes ?? '');
    setErrorMsg('');
  }, [open, initialDraft]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Please enter an expense name.');
      document.getElementById('pexp-name')?.focus();
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Please enter a valid positive amount in ₹.');
      document.getElementById('pexp-amount')?.focus();
      return;
    }

    onSave(
      {
        name: name.trim(),
        amount: Math.round(numAmount * 100) / 100,
        category,
        date: date || getTodayISO(),
        method,
        notes: notes.trim(),
      },
      initialDraft?.editingId,
    );
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={
        initialDraft?.editingId
          ? `Edit ${ownerName} Personal Expense`
          : `Add Personal Expense (Only ${ownerName})`
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="alert-banner alert-info">
            <span>
              Tracked strictly for <strong>{ownerName}</strong> only — never split with the
              other 6 friends.
            </span>
          </div>

          <div className="field">
            <label htmlFor="pexp-name">Expense Name *</label>
            <input
              id="pexp-name"
              name="name"
              type="text"
              required
              autoFocus
              placeholder="e.g. Snacks, Souvenirs, Entry Ticket"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
            />
          </div>

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="pexp-category">Category</label>
              <select
                id="pexp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as PersonalExpenseCategory)}
              >
                {PERSONAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pexp-amount">Amount (₹) *</label>
              <input
                id="pexp-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                required
                placeholder="e.g. 500"
                value={amount}
                onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
              />
            </div>
          </div>

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="pexp-date">Date *</label>
              <input
                id="pexp-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Payment Method</label>
              <div className="radio-pills">
                {(['Cash', 'UPI', 'Bank'] as PaymentMethod[]).map((m) => (
                  <label key={m} className="radio-pill">
                    <input
                      type="radio"
                      name="pexp-method"
                      value={m}
                      checked={method === m}
                      onChange={() => setMethod(m)}
                    />
                    <span>{m}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="pexp-notes">Notes</label>
            <textarea
              id="pexp-notes"
              rows={2}
              placeholder="Optional personal note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div role="alert" className="alert-banner alert-danger">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary">
            {initialDraft?.editingId ? 'Save Changes' : 'Add Personal Expense'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
