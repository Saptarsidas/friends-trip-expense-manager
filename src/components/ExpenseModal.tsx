import React, { useEffect, useState } from 'react';
import type {
  Expense,
  ExpenseCategory,
  ExpensePool,
  Member,
  PaymentMethod,
  TripConfig,
} from '../types';
import { CAR_CATEGORIES, getTodayISO, HOTEL_CATEGORIES } from '../lib/defaults';
import { ModalDialog } from './ModalDialog';

export interface ExpenseDraft {
  editingId?: string;
  name?: string;
  amount?: number;
  paidById?: string;
  pool?: ExpensePool;
  category?: ExpenseCategory;
  date?: string;
  method?: PaymentMethod;
  description?: string;
}

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  members: Member[];
  config: TripConfig;
  initialDraft?: ExpenseDraft | null;
  onSave: (exp: Omit<Expense, 'id' | 'createdAt'>, editingId?: string) => void;
}

export function ExpenseModal({
  open,
  onClose,
  members,
  config,
  initialDraft,
  onSave,
}: ExpenseModalProps) {
  const [pool, setPool] = useState<ExpensePool>('Hotel');
  const [category, setCategory] = useState<ExpenseCategory>('Hotel booking');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [paidById, setPaidById] = useState(config.hotelManagerId);
  const [date, setDate] = useState(getTodayISO());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    const p = initialDraft?.pool ?? 'Hotel';
    const cats = p === 'Hotel' ? HOTEL_CATEGORIES : CAR_CATEGORIES;
    setPool(p);
    setCategory(initialDraft?.category ?? cats[0]);
    setName(initialDraft?.name ?? '');
    setAmount(initialDraft?.amount ? String(initialDraft.amount) : '');
    setPaidById(
      initialDraft?.paidById ??
        (p === 'Hotel' ? config.hotelManagerId : config.carManagerId),
    );
    setDate(initialDraft?.date ?? getTodayISO());
    setMethod(initialDraft?.method ?? 'UPI');
    setDescription(initialDraft?.description ?? '');
    setErrorMsg('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDraft]);

  const handlePoolChange = (nextPool: ExpensePool) => {
    setPool(nextPool);
    const cats = nextPool === 'Hotel' ? HOTEL_CATEGORIES : CAR_CATEGORIES;
    setCategory(cats[0]);
    if (!initialDraft?.editingId) {
      setPaidById(
        nextPool === 'Hotel' ? config.hotelManagerId : config.carManagerId,
      );
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Please enter an expense name.');
      document.getElementById('exp-name')?.focus();
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Please enter a valid positive amount in ₹.');
      document.getElementById('exp-amount')?.focus();
      return;
    }

    onSave(
      {
        name: name.trim(),
        amount: Math.round(numAmount * 100) / 100,
        paidById,
        pool,
        category,
        date: date || getTodayISO(),
        method,
        description: description.trim(),
      },
      initialDraft?.editingId,
    );
    onClose();
  };

  const activeCategories = pool === 'Hotel' ? HOTEL_CATEGORIES : CAR_CATEGORIES;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialDraft?.editingId ? 'Edit Trip Expense' : 'Add Trip Expense'}
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label>Expense Group</label>
            <div className="radio-pills">
              <label className="radio-pill">
                <input
                  type="radio"
                  name="exp-pool"
                  value="Hotel"
                  checked={pool === 'Hotel'}
                  onChange={() => handlePoolChange('Hotel')}
                />
                <span>Hotel Expense</span>
              </label>
              <label className="radio-pill">
                <input
                  type="radio"
                  name="exp-pool"
                  value="Car"
                  checked={pool === 'Car'}
                  onChange={() => handlePoolChange('Car')}
                />
                <span>Car / Transport Expense</span>
              </label>
            </div>
          </div>

          <div className="field">
            <label htmlFor="exp-name">Expense Name *</label>
            <input
              id="exp-name"
              name="name"
              type="text"
              required
              autoFocus
              placeholder={
                pool === 'Hotel'
                  ? 'e.g. Resort Room Advance'
                  : 'e.g. Highway Diesel Refill'
              }
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
            />
          </div>

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="exp-category">Expense Category</label>
              <select
                id="exp-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              >
                {activeCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="exp-paidby">Paid By</label>
              <select
                id="exp-paidby"
                name="paidById"
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === config.hotelManagerId
                      ? ' (Hotel Mgr)'
                      : m.id === config.carManagerId
                        ? ' (Car Mgr)'
                        : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="exp-amount">Amount (₹) *</label>
              <input
                id="exp-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                required
                placeholder="e.g. 5000"
                value={amount}
                onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="exp-date">Date *</label>
              <input
                id="exp-date"
                name="date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Payment Method</label>
            <div className="radio-pills">
              {(['Cash', 'UPI', 'Bank'] as PaymentMethod[]).map((m) => (
                <label key={m} className="radio-pill">
                  <input
                    type="radio"
                    name="exp-method"
                    value={m}
                    checked={method === m}
                    onChange={() => setMethod(m)}
                  />
                  <span>{m === 'Cash' ? 'Cash' : m === 'UPI' ? 'UPI (Online)' : 'Bank (Online)'}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="exp-desc">Description</label>
            <textarea
              id="exp-desc"
              name="description"
              rows={2}
              placeholder="Optional receipt details or notes"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
            {initialDraft?.editingId ? 'Save Expense' : 'Add Expense'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
