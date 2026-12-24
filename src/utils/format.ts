import type {
  AppointmentStatus,
  CurrencyCode,
  Customer,
  Expense,
  Product,
  Sale,
  SaleLineItem,
  SaleStatus,
} from '../types';

export const CURRENCY_OPTIONS: {
  code: CurrencyCode;
  label: string;
  symbol: string;
  locale: string;
}[] = [
  { code: 'NGN', label: 'Nigerian Naira (₦)', symbol: '₦', locale: 'en-NG' },
  { code: 'USD', label: 'US Dollar ($)', symbol: '$', locale: 'en-US' },
  { code: 'GHS', label: 'Ghanaian Cedi (GH₵)', symbol: 'GH₵', locale: 'en-GH' },
  { code: 'GBP', label: 'British Pound (£)', symbol: '£', locale: 'en-GB' },
  { code: 'EUR', label: 'Euro (€)', symbol: '€', locale: 'en-IE' },
  { code: 'CAD', label: 'Canadian Dollar (CA$)', symbol: 'CA$', locale: 'en-CA' },
  { code: 'KES', label: 'Kenyan Shilling (KSh)', symbol: 'KSh', locale: 'en-KE' },
  { code: 'ZAR', label: 'South African Rand (R)', symbol: 'R', locale: 'en-ZA' },
];

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = 'USD',
  compact = false
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const option = CURRENCY_OPTIONS.find((c) => c.code === currency);
  const locale = option?.locale || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      notation: compact && Math.abs(safe) >= 10000 ? 'compact' : 'standard',
      maximumFractionDigits: compact && Math.abs(safe) >= 10000 ? 1 : 2,
      minimumFractionDigits:
        compact && Math.abs(safe) >= 10000 ? 0 : Math.abs(safe) % 1 === 0 ? 0 : 2,
    }).format(safe);
  } catch {
    return `${option?.symbol || currency} ${safe.toFixed(2)}`;
  }
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatAxisDate(isoDate: string): string {
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysAgoISO(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() - days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysFromNowISO(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() + days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateSaleTotals(
  items: SaleLineItem[],
  discount: number,
  taxRate: number
) {
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitPrice),
    0
  );
  const totalCost = items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitCost),
    0
  );
  const clampedDiscount = Math.min(Math.max(0, discount), subtotal);
  const taxable = Math.max(0, subtotal - clampedDiscount);
  const taxAmount = taxable * (Math.max(0, taxRate) / 100);
  const total = taxable + taxAmount;
  return {
    subtotal: round2(subtotal),
    discount: round2(clampedDiscount),
    taxAmount: round2(taxAmount),
    total: round2(total),
    totalCost: round2(totalCost),
  };
}

export function getSaleBalance(sale: Sale): number {
  if (sale.status === 'refunded') return 0;
  const paid = typeof sale.amountPaid === 'number'
    ? sale.amountPaid
    : sale.status === 'paid'
    ? sale.total
    : 0;
  return Math.max(0, round2(sale.total - paid));
}

export function getSalePaid(sale: Sale): number {
  if (typeof sale.amountPaid === 'number') return round2(Math.max(0, sale.amountPaid));
  return sale.status === 'paid' ? sale.total : 0;
}

export function generateNextInvoiceNumber(sales: Sale[], prefix: string): string {
  const cleanPrefix = (prefix || 'INV').trim().toUpperCase();
  const nums = sales
    .map((s) => {
      const match = s.invoiceNumber.match(/(\d+)$/);
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((n) => Number.isFinite(n));
  const next = (nums.length > 0 ? Math.max(...nums) : 1000) + 1;
  return `${cleanPrefix}-${next}`;
}

export function getStatusLabel(status: SaleStatus): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partial';
    case 'unpaid':
      return 'Unpaid';
    case 'credit':
      return 'Credit';
    case 'pending':
      return 'Pending';
    case 'overdue':
      return 'Overdue';
    case 'refunded':
      return 'Refunded';
  }
}

export function getStatusTextClass(status: SaleStatus): string {
  switch (status) {
    case 'paid':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'partial':
      return 'text-sky-700 dark:text-sky-400';
    case 'unpaid':
    case 'pending':
      return 'text-amber-700 dark:text-amber-400';
    case 'credit':
      return 'text-indigo-700 dark:text-indigo-300';
    case 'overdue':
      return 'text-rose-700 dark:text-rose-400';
    case 'refunded':
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function getAppointmentStatusLabel(status: AppointmentStatus): string {
  switch (status) {
    case 'scheduled':
      return 'Scheduled';
    case 'confirmed':
      return 'Confirmed';
    case 'in_progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSalesToCsv(sales: Sale[], currency: CurrencyCode): void {
  downloadCsv(
    `businesspilot-sales-${todayISO()}.csv`,
    [
      'Invoice',
      'Date',
      'Customer',
      'Items',
      'Channel',
      'Payment Method',
      'Location',
      'Status',
      `Subtotal (${currency})`,
      'Discount',
      'Tax',
      `Total (${currency})`,
      'Amount Paid',
      'Balance',
      'Cost',
      'Profit',
      'Staff',
      'Notes',
    ],
    sales.map((s) => {
      const paid = getSalePaid(s);
      const balance = getSaleBalance(s);
      const profit = round2(s.subtotal - s.discount - s.totalCost);
      return [
        s.invoiceNumber,
        s.date,
        s.customerName,
        s.items.map((i) => `${i.name} (x${i.quantity})`).join('; '),
        s.channel,
        s.paymentMethod,
        s.location,
        getStatusLabel(s.status),
        s.subtotal.toFixed(2),
        s.discount.toFixed(2),
        s.taxAmount.toFixed(2),
        s.total.toFixed(2),
        paid.toFixed(2),
        balance.toFixed(2),
        s.totalCost.toFixed(2),
        profit.toFixed(2),
        s.recordedByName || '',
        s.notes,
      ];
    })
  );
}

export function exportExpensesToCsv(expenses: Expense[], currency: CurrencyCode): void {
  downloadCsv(
    `businesspilot-expenses-${todayISO()}.csv`,
    ['Date', 'Category', 'Description', `Amount (${currency})`, 'Payment Method', 'Location', 'Recurring', 'Notes'],
    expenses.map((e) => [
      e.date,
      e.category,
      e.description,
      e.amount.toFixed(2),
      e.paymentMethod,
      e.location,
      e.recurring ? e.recurringInterval || 'Yes' : 'No',
      e.notes,
    ])
  );
}

export function exportInventoryToCsv(products: Product[], currency: CurrencyCode): void {
  downloadCsv(
    `businesspilot-inventory-${todayISO()}.csv`,
    [
      'Name',
      'SKU',
      'Barcode',
      'Batch Code',
      'Category',
      'Subcategory',
      'Location',
      'Supplier',
      `Selling Price (${currency})`,
      `Cost (${currency})`,
      'Stock Qty',
      'Low Stock Alert',
      'Expiry Date',
      'Status',
    ],
    products.map((p) => [
      p.name,
      p.sku,
      p.barcode || '',
      p.batchCode,
      p.category,
      p.subcategory || '',
      p.location || '',
      p.supplierName || '',
      p.unitPrice.toFixed(2),
      p.unitCost.toFixed(2),
      p.stockQty ?? '',
      p.lowStockThreshold ?? '',
      p.expiryDate || '',
      p.active ? 'Active' : 'Inactive',
    ])
  );
}

export function exportCustomersToCsv(
  customers: Customer[],
  sales: Sale[],
  currency: CurrencyCode
): void {
  downloadCsv(
    `businesspilot-customers-${todayISO()}.csv`,
    ['Name', 'Phone', 'Email', 'Company', 'Address', 'City', 'Orders', `Total Spend (${currency})`, `Outstanding Balance (${currency})`],
    customers.map((c) => {
      const custSales = sales.filter((s) => s.customerId === c.id && s.status !== 'refunded');
      const spend = custSales.reduce((sum, s) => sum + s.total, 0);
      const balance = custSales.reduce((sum, s) => sum + getSaleBalance(s), 0);
      return [
        c.name,
        c.phone,
        c.email,
        c.company,
        c.address || '',
        c.city,
        custSales.length,
        spend.toFixed(2),
        balance.toFixed(2),
      ];
    })
  );
}

export function exportJsonBackup(data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `businesspilot-backup-${todayISO()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function summarizeItems(sale: Sale): string {
  if (!sale.items.length) return 'Custom item';
  if (sale.items.length === 1) {
    const item = sale.items[0];
    return item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name;
  }
  return `${sale.items[0].name} +${sale.items.length - 1} more`;
}
