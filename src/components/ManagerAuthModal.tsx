import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { loginManager, type AuthStatus } from '../lib/storage';
import { ModalDialog } from './ModalDialog';

interface ManagerAuthModalProps {
  open: boolean;
  onClose: () => void;
  auth: AuthStatus;
  saptarsiName: string;
  krisanuName: string;
  onAuthenticated: (status: AuthStatus) => void;
}

export function ManagerAuthModal({
  open,
  onClose,
  auth,
  saptarsiName,
  krisanuName,
  onAuthenticated,
}: ManagerAuthModalProps) {
  const [manager, setManager] = useState<'saptarsi' | 'krisanu'>('saptarsi');
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPin('');
    setErrorMsg('');
    setSubmitting(false);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pin.trim()) {
      setErrorMsg('Please enter your Manager PIN.');
      document.getElementById('mgr-pin-input')?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const result = await loginManager(manager, pin);
    setSubmitting(false);

    if (!result.ok || !result.status) {
      setErrorMsg(result.error || 'Incorrect PIN.');
      document.getElementById('mgr-pin-input')?.focus();
      return;
    }

    onAuthenticated(result.status);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Manager Sign In (Saptarsi / Krisanu)"
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="alert-banner alert-info">
            <Lock size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Only <strong>{saptarsiName}</strong> and <strong>{krisanuName}</strong> can sign in
              to add, edit, or delete trip payments and expenses. Everyone else has view-only
              access.
            </span>
          </div>

          {!auth.pinsConfigured && (
            <div className="alert-banner alert-warn">
              <span>
                Server PINs are not set yet. In Render Dashboard →{' '}
                <strong>Environment</strong>, add <code>SAPTARSI_PIN</code> and{' '}
                <code>KRISANU_PIN</code> to enable sign-in.
              </span>
            </div>
          )}

          <div className="field">
            <label>Select Manager</label>
            <div className="radio-pills">
              <label className="radio-pill">
                <input
                  type="radio"
                  name="mgr-role"
                  value="saptarsi"
                  checked={manager === 'saptarsi'}
                  onChange={() => {
                    setManager('saptarsi');
                    setErrorMsg('');
                  }}
                />
                <span>{saptarsiName}</span>
              </label>
              <label className="radio-pill">
                <input
                  type="radio"
                  name="mgr-role"
                  value="krisanu"
                  checked={manager === 'krisanu'}
                  onChange={() => {
                    setManager('krisanu');
                    setErrorMsg('');
                  }}
                />
                <span>{krisanuName}</span>
              </label>
            </div>
          </div>

          <div className="field">
            <label htmlFor="mgr-pin-input">Secret Manager PIN *</label>
            <input
              id="mgr-pin-input"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              required
              autoFocus
              placeholder="Enter secret PIN"
              value={pin}
              aria-invalid={errorMsg ? 'true' : undefined}
              onChange={(e) => {
                setPin(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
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
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Verifying…' : 'Unlock Editing'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
