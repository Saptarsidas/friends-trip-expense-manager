import type { PaymentMethod, PaymentStatus } from '../types';
import { isOnlineMethod } from '../lib/calculations';

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const cls =
    status === 'Paid'
      ? 'badge badge-paid'
      : status === 'Partially Paid'
        ? 'badge badge-partial'
        : 'badge badge-pending';
  return <span className={cls}>{status}</span>;
}

export function MethodBadge({
  method,
}: {
  method: PaymentMethod | 'Mixed' | null;
}) {
  if (!method) {
    return <span className="badge badge-neutral">—</span>;
  }
  if (method === 'Cash') {
    return <span className="badge badge-cash">Cash</span>;
  }
  if (method === 'Mixed') {
    return <span className="badge badge-neutral">Mixed</span>;
  }
  return (
    <span className="badge badge-online">
      {isOnlineMethod(method) ? `Online (${method})` : method}
    </span>
  );
}
