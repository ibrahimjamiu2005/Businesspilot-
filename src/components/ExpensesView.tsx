import { useMemo, useRef, useState } from 'react';
import {
  Download,
  Paperclip,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BusinessSettings, Expense, PaymentMethod } from '../types';
import {
  exportExpensesToCsv,
  formatCurrency,
  formatShortDate,
  todayISO,
} from '../utils/format';
import { compressImageToDataUrl } from '../utils/productCsv';

interface ExpensesViewProps {
  expenses: Expense[];
  settings: BusinessSettings;
  onSaveExpense: (input: Omit<Expense, 'id' | 'createdAt'> & { id?: string }) => void;
  onDeleteExpense: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const EXPENSE_CATEGORIES = [
  'Rent & Utilities',
  'Inventory & Stock',
  'Staff & Payroll',
  'Marketing',
  'Transport & Delivery',
  'Equipment & Maintenance',
  'Software & Subscriptions',
  'Taxes & Fees',
  'Office Supplies',
  'Other',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Card',
  'Cash',
  'Bank Transfer',
  'POS',
  'Mobile Money',
];

export function ExpensesView({
  expenses,
  settings,
  onSaveExpense,
  onDeleteExpense,
  onNotify,
}: ExpensesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Form state
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');
  const [location, setLocation] = useState(settings.defaultLocation || 'Main Branch');
  const [recurring, setRecurring] = useState(false);
  const [recurringInterval, setRecurringInterval] = useState<Expense['recurringInterval']>('monthly');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const openAdd = () => {
    setEditing(null);
    setDate(todayISO());
    setCategory(EXPENSE_CATEGORIES[0]);
    setDescription('');
    setAmount('');
    setPaymentMethod('Card');
    setLocation(settings.defaultLocation || 'Main Branch');
    setRecurring(false);
    setRecurringInterval('monthly');
    setReceiptDataUrl(undefined);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setDate(exp.date);
    setCategory(exp.category);
    setDescription(exp.description);
    setAmount(String(exp.amount));
    setPaymentMethod(exp.paymentMethod);
    setLocation(exp.location || settings.defaultLocation || 'Main Branch');
    setRecurring(exp.recurring);
    setRecurringInterval(exp.recurringInterval || 'monthly');
    setReceiptDataUrl(exp.receiptDataUrl);
    setNotes(exp.notes || '');
    setModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 480);
      setReceiptDataUrl(dataUrl);
    } catch {
      onNotify('error', 'Could not attach receipt image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!description.trim() || !Number.isFinite(num) || num <= 0) return;
    onSaveExpense({
      id: editing?.id,
      date: date || todayISO(),
      category,
      description: description.trim(),
      amount: num,
      paymentMethod,
      location: location.trim(),
      recurring,
      recurringInterval: recurring ? recurringInterval : undefined,
      receiptDataUrl,
      notes: notes.trim(),
    });
    setModalOpen(false);
    onNotify('success', editing ? 'Expense updated.' : 'Expense recorded.');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (q && !`${e.description} ${e.category} ${e.notes} ${e.location}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [expenses, search, categoryFilter]);

  const summary = useMemo(() => {
    const monthPrefix = todayISO().slice(0, 7);
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    const thisMonth = expenses
      .filter((e) => e.date.startsWith(monthPrefix))
      .reduce((s, e) => s + e.amount, 0);
    const recurringTotal = expenses
      .filter((e) => e.recurring)
      .reduce((s, e) => s + e.amount, 0);

    const byMonthMap = new Map<string, number>();
    for (const e of expenses) {
      const m = e.date.slice(0, 7);
      byMonthMap.set(m, (byMonthMap.get(m) || 0) + e.amount);
    }
    const monthlyChart = Array.from(byMonthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, amt]) => ({ month, amount: Math.round(amt * 100) / 100 }));

    return { total, thisMonth, recurringTotal, monthlyChart };
  }, [expenses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Expenses
          </h1>
          <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
            Track operating costs, recurring bills, and receipt attachments for net profit reporting.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {expenses.length > 0 && (
            <button
              type="button"
              onClick={() => {
                exportExpensesToCsv(filtered, settings.currency);
                onNotify('success', 'Expenses exported to CSV.');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1a2b49]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Record Expense
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <div className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Total Expenses</div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(summary.total, settings.currency)}
          </div>
          <div className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {expenses.length} recorded {expenses.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <div className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">This Month</div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(summary.thisMonth, settings.currency)}
          </div>
          <div className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Current calendar month</div>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <div className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Recurring Costs</div>
          <div className="mt-2 font-display text-2xl font-bold tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(summary.recurringTotal, settings.currency)}
          </div>
          <div className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Scheduled recurring entries</div>
        </div>
      </div>

      {/* Monthly Chart */}
      {summary.monthlyChart.length > 0 && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6] mb-4">
            Monthly Expense Summary
          </h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DFC8" opacity={0.4} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(val) => [formatCurrency(Number(val), settings.currency), 'Expenses']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #E6DFC8', fontSize: 12 }}
                />
                <Bar dataKey="amount" fill="#1D3B6E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filters & Table */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35]">
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-[#E6DFC8] dark:border-[#233554]">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, category, or notes..."
            className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
          >
            <option value="all">All categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
              No expenses recorded yet
            </p>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
              Log business costs to calculate accurate net profit across reports.
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-medium text-white hover:bg-[#16305B]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Expense
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] text-left text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
                {filtered.map((exp) => (
                  <tr
                    key={exp.id}
                    className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#1a2b49]/40 transition-colors"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {formatShortDate(exp.date)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#14233C] dark:text-[#F2EFE6] flex items-center gap-1.5">
                        <span>{exp.description}</span>
                        {exp.recurring && (
                          <Repeat className="w-3.5 h-3.5 text-[#8A6100] dark:text-[#F5D77A]" aria-label="Recurring expense" />
                        )}
                      </div>
                      {exp.location && (
                        <div className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {exp.location}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                      {exp.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                      {formatCurrency(exp.amount, settings.currency)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {exp.receiptDataUrl && (
                        <button
                          type="button"
                          onClick={() => setReceiptPreview(exp.receiptDataUrl || null)}
                          className="inline-flex items-center text-xs text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                          aria-label="View receipt"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(exp)}
                        className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteExpense(exp.id);
                          onNotify('info', 'Expense deleted.');
                        }}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center"
                        aria-label="Delete expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/55 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] pb-3">
              <h2 className="text-base font-semibold">
                {editing ? 'Edit Expense' : 'Record Expense'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[#4B5E7B] dark:text-[#9FB0CC]" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Amount ({settings.currency})</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  placeholder="0.00"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                placeholder="e.g. Monthly electricity bill"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{pm}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Location</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              >
                {settings.locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={recurring}
                  onChange={(e) => setRecurring(e.target.checked)}
                  className="rounded border-[#E6DFC8]"
                />
                Recurring expense
              </label>
              {recurring && (
                <select
                  value={recurringInterval}
                  onChange={(e) =>
                    setRecurringInterval(e.target.value as Expense['recurringInterval'])
                  }
                  className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2 py-1 text-xs"
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="yearly">Yearly</option>
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Receipt Attachment (optional)</label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] px-3 py-1.5 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1a2b49]"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {receiptDataUrl ? 'Replace receipt' : 'Attach image'}
                </button>
                {receiptDataUrl && (
                  <button
                    type="button"
                    onClick={() => setReceiptDataUrl(undefined)}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Vendor info or payment notes..."
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                {editing ? 'Save Changes' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/70 p-4"
          onClick={() => setReceiptPreview(null)}
        >
          <div className="relative max-w-md w-full bg-white dark:bg-[#121F35] rounded-lg p-3 shadow-2xl">
            <img src={receiptPreview} alt="Expense receipt" className="w-full rounded" />
            <button
              type="button"
              onClick={() => setReceiptPreview(null)}
              className="mt-3 w-full rounded-md bg-[#1D3B6E] py-2 text-xs font-medium text-white"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
