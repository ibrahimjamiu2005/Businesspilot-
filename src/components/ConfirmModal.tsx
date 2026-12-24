import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="confirm-modal-title"
              className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]"
            >
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4B5E7B] dark:text-[#9FB0CC]">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-md p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-md px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap ${
              destructive
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#1D3B6E] hover:bg-[#16305B]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
