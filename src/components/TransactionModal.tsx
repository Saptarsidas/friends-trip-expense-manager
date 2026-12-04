import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  Member,
  PaymentMethod,
  Transaction,
  TransferPurpose,
  TripConfig,
} from '../types';
import { getTodayISO } from '../lib/defaults';
import { formatINR } from '../lib/calculations';
import { ModalDialog } from './ModalDialog';

export interface TransactionDraft {
  editingId?: string;
  senderId?: string;
  receiverId?: string;
  amount?: number;
  method?: PaymentMethod;
  date?: string;
  purpose?: TransferPurpose;
  transactionId?: string;
  notes?: string;
}

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  members: Member[];
  config: TripConfig;
  existingTransactions: Transaction[];
  initialDraft?: TransactionDraft | null;
  onSave: (tx: Omit<Transaction, 'id' | 'createdAt'>, editingId?: string) => void;
}

export function TransactionModal({
  open,
  onClose,
  members,
  config,
  existingTransactions,
  initialDraft,
  onSave,
}: TransactionModalProps) {
  const [senderId, setSenderId] = useState(members[1]?.id ?? 'm2');
  const [receiverId, setReceiverId] = useState(config.hotelManagerId);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [date, setDate] = useState(getTodayISO());
  const [purpose, setPurpose] = useState<TransferPurpose>('Hotel');
  const [transactionId, setTransactionId] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    const p = initialDraft?.purpose ?? 'Hotel';
    const defaultReceiver =
      p === 'Hotel'
        ? config.hotelManagerId
        : p === 'Car'
          ? config.carManagerId
          : members[0]?.id ?? 'm1';

    setSenderId(initialDraft?.senderId ?? members[1]?.id ?? 'm2');
    setReceiverId(initialDraft?.receiverId ?? defaultReceiver);
    setAmount(initialDraft?.amount ? String(initialDraft.amount) : '');
    setMethod(initialDraft?.method ?? 'Cash');
    setDate(initialDraft?.date ?? getTodayISO());
    setPurpose(p);
    setTransactionId(initialDraft?.transactionId ?? '');
    setNotes(initialDraft?.notes ?? '');
    setErrorMsg('');
    setWarnings([]);
    // Only reset form fields when opening or switching draft; never mid-typing on background refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDraft]);

  const handlePurposeChange = (nextPurpose: TransferPurpose) => {
    setPurpose(nextPurpose);
    setWarnings([]);
    if (!initialDraft?.editingId) {
      if (nextPurpose === 'Hotel') {
        setReceiverId(config.hotelManagerId);
      } else if (nextPurpose === 'Car') {
        setReceiverId(config.carManagerId);
      }
    }
  };

  const detectWarnings = (numAmount: number): string[] => {
    const found: string[] = [];
    const targetDate = date || getTodayISO();

    const duplicate = existingTransactions.find(
      (t) =>
        t.id !== initialDraft?.editingId &&
        t.senderId === senderId &&
        t.receiverId === receiverId &&
        t.purpose === purpose &&
        Math.abs(t.amount - numAmount) < 0.01 &&
        t.date === targetDate,
    );
    if (duplicate) {
      found.push(
        `Possible duplicate: a ${purpose} payment of ${formatINR(numAmount)} on ${targetDate} between these friends is already recorded.`,
      );
    }

    if (purpose === 'Hotel' && receiverId === config.hotelManagerId) {
      const priorPaid = existingTransactions
        .filter(
          (t) =>
            t.id !== initialDraft?.editingId &&
            t.purpose === 'Hotel' &&
            t.senderId === senderId &&
            t.receiverId === config.hotelManagerId,
        )
        .reduce((s, t) => s + t.amount, 0);
      const due = Math.max(0, config.hotelPerPerson - priorPaid);
      if (numAmount > due) {
        found.push(
          `Exceeds Hotel due: remaining Hotel due for this friend is ${formatINR(due)} (entering ${formatINR(numAmount)} makes total Hotel paid ${formatINR(priorPaid + numAmount)}).`,
        );
      }
    }

    if (purpose === 'Car' && receiverId === config.carManagerId) {
      const priorPaid = existingTransactions
        .filter(
          (t) =>
            t.id !== initialDraft?.editingId &&
            t.purpose === 'Car' &&
            t.senderId === senderId &&
            t.receiverId === config.carManagerId,
        )
        .reduce((s, t) => s + t.amount, 0);
      const due = Math.max(0, config.carPerPerson - priorPaid);
      if (numAmount > due) {
        found.push(
          `Exceeds Car due: remaining Car due for this friend is ${formatINR(due)} (entering ${formatINR(numAmount)} makes total Car paid ${formatINR(priorPaid + numAmount)}).`,
        );
      }
    }

    return found;
  };

  const commitSave = (numAmount: number) => {
    onSave(
      {
        senderId,
        receiverId,
        amount: Math.round(numAmount * 100) / 100,
        method,
        date: date || getTodayISO(),
        purpose,
        transactionId: transactionId.trim(),
        notes: notes.trim(),
      },
      initialDraft?.editingId,
    );
    onClose();
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Please enter a valid positive amount in ₹.');
      document.getElementById('tx-amount')?.focus();
      return;
    }
    if (purpose === 'Other' && senderId === receiverId) {
      setErrorMsg('For peer transfers ("Other"), Sender and Receiver must be different friends.');
      document.getElementById('tx-receiver')?.focus();
      return;
    }

    if (warnings.length === 0) {
      const found = detectWarnings(numAmount);
      if (found.length > 0) {
        setWarnings(found);
        return;
      }
    }

    commitSave(numAmount);
  };

  const hotelManagerName =
    members.find((m) => m.id === config.hotelManagerId)?.name ?? 'Krisanu';
  const carManagerName =
    members.find((m) => m.id === config.carManagerId)?.name ?? 'Saptarsi';

  const isMisroutedWarning =
    (purpose === 'Hotel' && receiverId !== config.hotelManagerId) ||
    (purpose === 'Car' && receiverId !== config.carManagerId);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialDraft?.editingId ? 'Edit Payment / Transfer' : 'Record Payment / Transfer'}
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label>Purpose (Collection Pool / Transfer)</label>
            <div className="radio-pills">
              {(['Hotel', 'Car', 'Other'] as TransferPurpose[]).map((p) => (
                <label key={p} className="radio-pill">
                  <input
                    type="radio"
                    name="tx-purpose"
                    value={p}
                    checked={purpose === p}
                    onChange={() => handlePurposeChange(p)}
                  />
                  <span>
                    {p === 'Hotel'
                      ? `Hotel (${hotelManagerName})`
                      : p === 'Car'
                        ? `Car (${carManagerName})`
                        : 'Other Peer Transfer'}
                  </span>
                </label>
              ))}
            </div>
            <span className="hint">
              Friend-to-friend transfers are never counted as new trip expenses.
            </span>
          </div>

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="tx-sender">Sender (Who Paid)</label>
              <select
                id="tx-sender"
                name="senderId"
                value={senderId}
                onChange={(e) => {
                  setSenderId(e.target.value);
                  setWarnings([]);
                }}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="tx-receiver">Receiver (Who Received)</label>
              <select
                id="tx-receiver"
                name="receiverId"
                value={receiverId}
                onChange={(e) => {
                  setReceiverId(e.target.value);
                  setErrorMsg('');
                  setWarnings([]);
                }}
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

          {senderId === receiverId && (purpose === 'Hotel' || purpose === 'Car') && (
            <div className="alert-banner alert-info">
              <span>
                Recording manager&apos;s own self-contribution directly into the{' '}
                <strong>{purpose}</strong> pool.
              </span>
            </div>
          )}

          {isMisroutedWarning && (
            <div className="alert-banner alert-warn">
              <span>
                Note: {purpose === 'Hotel' ? hotelManagerName : carManagerName} manages{' '}
                {purpose} money. Sending to someone else counts in settlement, not in{' '}
                {purpose === 'Hotel' ? hotelManagerName : carManagerName}&apos;s{' '}
                {purpose} Collection pool.
              </span>
            </div>
          )}

          <div className="form-grid two-col">
            <div className="field">
              <label htmlFor="tx-amount">Amount (₹) *</label>
              <input
                id="tx-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                required
                autoFocus
                placeholder="e.g. 3000"
                value={amount}
                aria-invalid={errorMsg ? 'true' : undefined}
                aria-describedby={errorMsg ? 'tx-form-error' : undefined}
                onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (errorMsg) setErrorMsg('');
                  if (warnings.length > 0) setWarnings([]);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="tx-date">Payment Date *</label>
              <input
                id="tx-date"
                name="date"
                type="date"
                required
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  if (warnings.length > 0) setWarnings([]);
                }}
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
                    name="tx-method"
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
            <label htmlFor="tx-ref">Transaction ID (Optional)</label>
            <input
              id="tx-ref"
              name="transactionId"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="UPI Ref / UTR / Receipt no."
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="tx-notes">Notes</label>
            <textarea
              id="tx-notes"
              name="notes"
              rows={2}
              placeholder="e.g. Advance paid for hotel booking"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {warnings.length > 0 && (
            <div role="alert" className="alert-banner alert-warn">
              <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Please confirm before saving:</strong>
                <ul style={{ margin: '0.35rem 0 0 1.1rem', padding: 0 }}>
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {errorMsg && (
            <div id="tx-form-error" role="alert" className="alert-banner alert-danger">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          {warnings.length > 0 ? (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setWarnings([])}
              >
                Edit Entry
              </button>
              <button type="submit" className="btn-primary">
                Save Anyway
              </button>
            </>
          ) : (
            <button type="submit" className="btn-primary">
              {initialDraft?.editingId ? 'Save Changes' : 'Save Payment'}
            </button>
          )}
        </div>
      </form>
    </ModalDialog>
  );
}
