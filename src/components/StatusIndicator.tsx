import type { SaleStatus } from '../types';
import { getStatusLabel } from '../utils/format';

interface StatusIndicatorProps {
  status: SaleStatus;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  const dotColor =
    status === 'paid'
      ? 'bg-emerald-600'
      : status === 'partial'
      ? 'bg-sky-600'
      : status === 'credit'
      ? 'bg-indigo-600'
      : status === 'unpaid' || status === 'pending'
      ? 'bg-amber-500'
      : status === 'overdue'
      ? 'bg-rose-600'
      : 'bg-slate-400';

  const textColor =
    status === 'paid'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'partial'
      ? 'text-sky-700 dark:text-sky-400'
      : status === 'credit'
      ? 'text-indigo-700 dark:text-indigo-300'
      : status === 'unpaid' || status === 'pending'
      ? 'text-amber-700 dark:text-amber-400'
      : status === 'overdue'
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-500 dark:text-slate-400';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${textColor}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
      <span>{getStatusLabel(status)}</span>
    </span>
  );
}
