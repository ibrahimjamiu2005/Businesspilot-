import { useEffect, useState } from 'react';
import {
  Clock,
  Download,
  ImageDown,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Customer,
  PaymentMethod,
  Sale,
} from '../types';
import {
  formatCurrency,
  getSaleBalance,
  getSalePaid,
  getStatusLabel,
  getStatusTextClass,
  formatShortDate,
} from '../utils/format';
import {
  buildReceiptShareText,
  downloadReceiptPng,
  formatReceiptDateTime,
} from '../utils/receipt';
import { LogoStudioModal } from './LogoStudioModal';

interface ReceiptModalProps {
  isOwner?: boolean;
  sale: Sale | null;
  customer?: Customer | null;
  settings: BusinessSettings;
  onClose: () => void;
  onRecordPayment: (
    saleId: string,
    amount: number,
    method: PaymentMethod,
    note: string
  ) => void;
  onRefund: (saleId: string, reason: string) => void;
  onUpdateLogo?: (logoDataUrl: string) => void;
  onUpdateSellerName?: (saleId: string, sellerName: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const METHODS: PaymentMethod[] = [
  'Card',
  'Cash',
  'Bank Transfer',
  'POS',
  'Mobile Money',
];

export function ReceiptModal({
  isOwner = false,
  sale,
  customer,
  settings,
  onClose,
  onRecordPayment,
  onRefund,
  onUpdateLogo,
  onUpdateSellerName,
  onNotify,
}: ReceiptModalProps) {
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Card');
  const [payNote, setPayNote] = useState('');
  const [showPayForm, setShowPayForm] = useState(false);
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [logoStudioOpen, setLogoStudioOpen] = useState(false);
  const [printedNow, setPrintedNow] = useState<Date>(() => new Date());
  const [sellerDraft, setSellerDraft] = useState('');

  // Live device clock updates every second so printed receipts always show real-time date & time
  useEffect(() => {
    if (!sale) return;
    setPrintedNow(new Date());
    const id = window.setInterval(() => setPrintedNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [sale]);

  // Keep seller / staff name input synced with the opened sale
  useEffect(() => {
    setSellerDraft(sale?.recordedByName || '');
  }, [sale?.id, sale?.recordedByName]);

  if (!sale) return null;

  const trimmedSeller = sellerDraft.trim();
  const effectiveSale: Sale = {
    ...sale,
    recordedByName: trimmedSeller || undefined,
  };
  const displayBusinessName =
    settings.businessName && settings.businessName.trim().toLowerCase() !== 'businesspilot'
      ? settings.businessName.trim()
      : 'Sales Receipt';
  const displayTagline =
    settings.tagline &&
    settings.tagline.trim() !== 'Run Your Business. Control Everything.'
      ? settings.tagline.trim()
      : '';
  const hasSellerChanged = trimmedSeller !== (sale.recordedByName || '').trim();

  const saveSellerName = () => {
    if (!onUpdateSellerName || !hasSellerChanged) return;
    onUpdateSellerName(sale.id, trimmedSeller);
    onNotify('success', trimmedSeller ? `Saved seller name: ${trimmedSeller}` : 'Seller name cleared.');
  };

  const paid = getSalePaid(sale);
  const balance = getSaleBalance(sale);

  const handlePrint = () => {
    window.print();
  };

  const handleSaveImage = async () => {
    try {
      await downloadReceiptPng(effectiveSale, settings, customer);
      onNotify('success', 'Receipt image saved.');
    } catch {
      onNotify('error', 'Could not generate receipt image.');
    }
  };

  const handleShare = async () => {
    const text = buildReceiptShareText(effectiveSale, settings);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Receipt ${sale.invoiceNumber}`,
          text,
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', 'Receipt summary copied to clipboard.');
    } catch {
      onNotify('info', 'Copy not supported in this browser.');
    }
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    onRecordPayment(sale.id, Math.min(amt, balance), payMethod, payNote);
    setPayAmount('');
    setPayNote('');
    setShowPayForm(false);
    onNotify('success', 'Payment recorded.');
  };

  const handleSubmitRefund = (e: React.FormEvent) => {
    e.preventDefault();
    onRefund(sale.id, refundReason);
    setRefundReason('');
    setShowRefundForm(false);
    onNotify('info', `${sale.invoiceNumber} refunded and stock restored.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/60 p-3 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-2xl overflow-hidden my-auto print:max-w-full print:border-0 print:shadow-none print:rounded-none print:my-0">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3">
          <span className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Invoice &amp; Receipt
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {isOwner && onUpdateLogo && (
              <button
                type="button"
                onClick={() => setLogoStudioOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-[#1D3B6E]/40 dark:border-[#F5D77A]/50 bg-[#EBF1FA] dark:bg-[#1E3B6E] px-2.5 py-1.5 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:opacity-90"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {settings.logoDataUrl ? 'Change Logo' : 'Add Logo'}
              </button>
            )}
            {settings.printingEnabled !== false && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1D3B6E]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveImage}
              className="inline-flex items-center gap-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1D3B6E]"
            >
              <ImageDown className="w-3.5 h-3.5" />
              Save Image
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1D3B6E]"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#E6DFC8]/40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-6 space-y-5 text-[#14233C] dark:text-[#F2EFE6] bg-white dark:bg-[#121F35] print:text-black print:bg-white">
          <div className="flex items-start justify-between gap-4 border-b-2 border-[#F5D77A] pb-4">
            <div className="flex items-start gap-3">
              {settings.logoDataUrl && (
                <img
                  src={settings.logoDataUrl}
                  alt={displayBusinessName}
                  className="w-14 h-14 rounded-md object-contain bg-white border border-[#E6DFC8] print:border-slate-300 p-0.5 shrink-0"
                />
              )}
              <div>
                <h2 className="font-display text-lg font-bold">
                  {displayBusinessName}
                </h2>
                {displayTagline && (
                  <p className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A] print:text-slate-700">
                    {displayTagline}
                  </p>
                )}
                {settings.phone?.trim() && (
                  <p className="text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6] print:text-black mt-0.5">
                    Tel: {settings.phone.trim()}
                  </p>
                )}
                {(settings.address || settings.email) && (
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] print:text-slate-600">
                    {[settings.address, settings.email].filter(Boolean).join(' · ')}
                  </p>
                )}
                {settings.website && (
                  <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] print:text-slate-500">
                    {settings.website}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-sm font-semibold">
                {sale.invoiceNumber}
              </div>
              <div className={`text-xs font-semibold uppercase tracking-wide mt-0.5 ${getStatusTextClass(sale.status)}`}>
                {getStatusLabel(sale.status)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">Billed To</div>
              <div className="font-semibold text-sm">{sale.customerName}</div>
              {customer?.phone && (
                <div className="text-[#4B5E7B] dark:text-[#9FB0CC]">{customer.phone}</div>
              )}
              {customer?.email && (
                <div className="text-[#4B5E7B] dark:text-[#9FB0CC]">{customer.email}</div>
              )}
              {customer?.address && (
                <div className="text-[#4B5E7B] dark:text-[#9FB0CC]">{customer.address}</div>
              )}
            </div>
            <div className="text-right">
              <div className="text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">Sale Date &amp; Time</div>
              <div className="font-mono font-medium">
                {formatReceiptDateTime(sale.createdAt, sale.date)}
              </div>
              <div className="text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                {sale.paymentMethod}
                {sale.location ? ` · ${sale.location}` : ''}
              </div>
              {trimmedSeller && (
                <div className="text-[#14233C] dark:text-[#F2EFE6] print:text-black font-medium mt-0.5">
                  Served by: {trimmedSeller}
                </div>
              )}
            </div>
          </div>

          {/* Editable Staff / Seller Name field (hidden when printing; displays above on printed copy) */}
          <div className="no-print flex flex-wrap items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/70 dark:bg-[#0B1424]/70 px-3 py-2">
            <label
              htmlFor="receipt-seller-name"
              className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap"
            >
              Sold / Served by (Staff Name):
            </label>
            <input
              id="receipt-seller-name"
              type="text"
              value={sellerDraft}
              onChange={(e) => setSellerDraft(e.target.value)}
              onBlur={saveSellerName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  saveSellerName();
                }
              }}
              placeholder="Enter staff name..."
              className="flex-1 min-w-[140px] rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1 text-xs text-[#14233C] dark:text-[#F2EFE6]"
            />
            {onUpdateSellerName && hasSellerChanged && (
              <button
                type="button"
                onClick={saveSellerName}
                className="rounded bg-[#1D3B6E] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#16305B]"
              >
                Save Name
              </button>
            )}
          </div>

          {/* Line Items */}
          <div className="border-t border-b border-[#E6DFC8] dark:border-[#233554] py-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-[#4B5E7B] dark:text-[#9FB0CC] border-b border-[#F0EBD8] dark:border-[#1E2E4A]">
                  <th className="text-left pb-2 font-medium">Item</th>
                  <th className="text-right pb-2 font-medium">Qty</th>
                  <th className="text-right pb-2 font-medium">Unit</th>
                  <th className="text-right pb-2 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 pr-2">
                      <div className="font-medium">{item.name}</div>
                      {item.batchCode && (
                        <div className="text-[11px] font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                          Batch: {item.batchCode}
                        </div>
                      )}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {formatCurrency(item.unitPrice, settings.currency)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(item.quantity * item.unitPrice, settings.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-[#4B5E7B] dark:text-[#9FB0CC]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(sale.subtotal, settings.currency)}
              </span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Discount</span>
                <span className="font-mono tabular-nums">
                  -{formatCurrency(sale.discount, settings.currency)}
                </span>
              </div>
            )}
            {sale.taxAmount > 0 && (
              <div className="flex justify-between text-[#4B5E7B] dark:text-[#9FB0CC]">
                <span>Tax ({sale.taxRate}%)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(sale.taxAmount, settings.currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#E6DFC8] dark:border-[#233554] pt-2 text-base font-bold">
              <span>Total</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(sale.total, settings.currency)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
              <span>Amount Paid</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(paid, settings.currency)}
              </span>
            </div>
            {balance > 0 && (
              <div className="flex justify-between text-rose-700 dark:text-rose-400 font-semibold">
                <span>Outstanding Balance</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(balance, settings.currency)}
                </span>
              </div>
            )}
          </div>

          {/* Payment History */}
          {sale.payments && sale.payments.length > 0 && (
            <div className="rounded-md bg-[#FAF7EE] dark:bg-[#0B1424] border border-[#E6DFC8] dark:border-[#233554] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5E7B] dark:text-[#9FB0CC] mb-2">
                Payment History
              </div>
              <div className="space-y-1.5 text-xs">
                {sale.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {formatShortDate(p.date)} · {p.method}
                      {p.note ? ` (${p.note})` : ''}
                    </span>
                    <span className="font-mono tabular-nums font-medium">
                      {formatCurrency(p.amount, settings.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sale.refundedAt && (
            <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              Refunded · {sale.refundReason || 'Customer return'}
            </div>
          )}

          <div className="text-center space-y-1 pt-2 border-t border-dashed border-[#E6DFC8] dark:border-[#233554] print:border-slate-300">
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] print:text-slate-700">
              {settings.receiptFooter || 'Thank you for your business.'}
            </p>
            <p className="inline-flex items-center justify-center gap-1 text-[10px] font-mono tabular-nums text-[#7A8AA3] print:text-slate-500">
              <Clock className="w-3 h-3" />
              Printed: {formatReceiptDateTime(printedNow.toISOString())}
            </p>
          </div>

          {/* Actions for partial payment & refund */}
          {sale.status !== 'refunded' && (
            <div className="no-print border-t border-[#E6DFC8] dark:border-[#233554] pt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                {balance > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPayForm((v) => !v);
                      setPayAmount(String(balance));
                      setShowRefundForm(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305B]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Record Payment
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRefundForm((v) => !v);
                      setShowPayForm(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Refund / Return
                  </button>
                )}
              </div>

              {showPayForm && balance > 0 && (
                <form
                  onSubmit={handleSubmitPayment}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  <input
                    type="number"
                    min="0.01"
                    max={balance}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount"
                    required
                    className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs font-mono"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs"
                  >
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="rounded bg-[#1D3B6E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305B]"
                  >
                    Save Payment
                  </button>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Note or reference (optional)"
                    className="sm:col-span-3 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs"
                  />
                </form>
              )}

              {isOwner && showRefundForm && (
                <form
                  onSubmit={handleSubmitRefund}
                  className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 p-3 flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Reason for refund / return..."
                    className="flex-1 rounded border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#121F35] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 whitespace-nowrap"
                  >
                    Confirm Refund
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {onUpdateLogo && (
        <LogoStudioModal
          open={logoStudioOpen}
          businessName={settings.businessName}
          currentLogoDataUrl={settings.logoDataUrl}
          onClose={() => setLogoStudioOpen(false)}
          onApplyLogo={(dataUrl) => onUpdateLogo(dataUrl)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
