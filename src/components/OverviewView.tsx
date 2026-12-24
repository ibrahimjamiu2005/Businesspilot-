import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ClipboardList,
  Package,
  Printer,
  ReceiptText,
  ScanBarcode,
  ShoppingCart,
} from 'lucide-react';
import type {
  ActivityLogEntry,
  BusinessSettings,
  Customer,
  Expense,
  Product,
  Sale,
  StockMovement,
} from '../types';
import {
  daysAgoISO,
  daysFromNowISO,
  formatAxisDate,
  formatCurrency,
  formatShortDate,
  getSaleBalance,
  summarizeItems,
  todayISO,
} from '../utils/format';
import { StatusIndicator } from './StatusIndicator';

interface OverviewViewProps {
  isOwner?: boolean;
  showGain?: boolean;
  sales: Sale[];
  customers: Customer[];
  products: Product[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  activityLogs: ActivityLogEntry[];
  settings: BusinessSettings;
  onNewSale: () => void;
  onEditSale: (sale: Sale) => void;
  onOpenReceipt: (sale: Sale) => void;
  onPrintLatestReceipt: () => void;
  onViewAllSales: () => void;
  onOpenRecordScanner: () => void;
  onOpenSellScanner: () => void;
  onOpenProducts: () => void;
  onOpenExpenses: () => void;
}

type RangeKey = '7d' | '30d' | '90d' | 'all';

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: 'all', label: 'All' },
];

export function OverviewView({
  isOwner = false,
  showGain,
  sales,
  customers,
  products,
  expenses,
  stockMovements,
  activityLogs,
  settings,
  onNewSale,
  onEditSale,
  onOpenReceipt,
  onPrintLatestReceipt,
  onViewAllSales,
  onOpenRecordScanner,
  onOpenSellScanner,
  onOpenProducts,
  onOpenExpenses,
}: OverviewViewProps) {
  const canSeeGain = showGain ?? isOwner;
  const [range, setRange] = useState<RangeKey>('30d');
  const [locationFilter, setLocationFilter] = useState('all');

  const cutoffDate = useMemo(() => {
    if (range === '7d') return daysAgoISO(6);
    if (range === '30d') return daysAgoISO(29);
    if (range === '90d') return daysAgoISO(89);
    return '0000-01-01';
  }, [range]);

  const locationSales = useMemo(
    () =>
      locationFilter === 'all'
        ? sales
        : sales.filter((s) => (s.location || settings.defaultLocation) === locationFilter),
    [sales, locationFilter, settings.defaultLocation]
  );

  const locationExpenses = useMemo(
    () =>
      locationFilter === 'all'
        ? expenses
        : expenses.filter((e) => (e.location || settings.defaultLocation) === locationFilter),
    [expenses, locationFilter, settings.defaultLocation]
  );

  const filteredSales = useMemo(
    () => locationSales.filter((s) => s.date >= cutoffDate),
    [locationSales, cutoffDate]
  );

  const filteredExpenses = useMemo(
    () => locationExpenses.filter((e) => e.date >= cutoffDate),
    [locationExpenses, cutoffDate]
  );

  const metrics = useMemo(() => {
    const today = todayISO();
    const weekStart = daysAgoISO(6);
    const monthPrefix = today.slice(0, 7);
    const soon = daysFromNowISO(30);

    const activeAll = locationSales.filter((s) => s.status !== 'refunded');
    const totalSales = activeAll.reduce((sum, s) => sum + s.total, 0);
    const todaySales = activeAll
      .filter((s) => s.date === today)
      .reduce((sum, s) => sum + s.total, 0);
    const weeklySales = activeAll
      .filter((s) => s.date >= weekStart)
      .reduce((sum, s) => sum + s.total, 0);
    const monthlySales = activeAll
      .filter((s) => s.date.startsWith(monthPrefix))
      .reduce((sum, s) => sum + s.total, 0);

    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    const allExpenses = locationExpenses.reduce((sum, e) => sum + e.amount, 0);
    const grossProfit = filteredSales
      .filter((s) => s.status !== 'refunded')
      .reduce((sum, s) => sum + (s.subtotal - s.discount - s.totalCost), 0);
    const netProfit = grossProfit - totalExpenses;
    const outstandingBalance = activeAll.reduce((sum, s) => sum + getSaleBalance(s), 0);

    const totalUnitsInStock = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty : 0),
      0
    );
    const totalStockCost = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitCost : 0),
      0
    );
    const totalStockRetailValue = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitPrice : 0),
      0
    );
    const totalCogsAll = activeAll.reduce((sum, s) => sum + s.totalCost, 0);
    const belowCostLoss = activeAll.reduce(
      (sum, s) => sum + Math.max(0, s.totalCost - (s.subtotal - s.discount)),
      0
    );
    const refundedLoss = locationSales
      .filter((s) => s.status === 'refunded')
      .reduce((sum, s) => sum + s.total, 0);
    const stockWriteOffLoss = stockMovements
      .filter((m) => m.type === 'adjustment' && m.quantityChange < 0)
      .reduce((sum, m) => {
        const prod = products.find((p) => p.id === m.productId);
        return sum + Math.abs(m.quantityChange) * (prod?.unitCost ?? 0);
      }, 0);
    const totalLoss = allExpenses + refundedLoss + stockWriteOffLoss + belowCostLoss;
    const totalGainAll =
      activeAll.reduce((sum, s) => sum + (s.subtotal - s.discount - s.totalCost), 0) -
      allExpenses -
      stockWriteOffLoss;

    const lowStockCount = products.filter(
      (p) =>
        typeof p.stockQty === 'number' &&
        p.stockQty <= (p.lowStockThreshold ?? 5)
    ).length;
    const expiringCount = products.filter(
      (p) => p.expiryDate && p.expiryDate <= soon
    ).length;

    return {
      totalSales,
      todaySales,
      weeklySales,
      monthlySales,
      totalExpenses,
      allExpenses,
      netProfit,
      totalGainAll,
      totalLoss,
      totalCogsAll,
      totalStockCost,
      totalStockRetailValue,
      refundedLoss,
      stockWriteOffLoss,
      outstandingBalance,
      totalUnitsInStock,
      lowStockCount,
      expiringCount,
    };
  }, [locationSales, filteredSales, filteredExpenses, locationExpenses, products, stockMovements]);

  const chartData = useMemo(() => {
    const byDate = new Map<string, number>();
    if (range !== 'all') {
      const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
      for (let i = days - 1; i >= 0; i--) {
        byDate.set(daysAgoISO(i), 0);
      }
    }
    for (const sale of filteredSales) {
      if (sale.status === 'refunded') continue;
      byDate.set(sale.date, (byDate.get(sale.date) ?? 0) + sale.total);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, revenue]) => ({
        date,
        label: formatAxisDate(date),
        revenue: Math.round(revenue * 100) / 100,
      }));
  }, [filteredSales, range]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number }>();
    for (const s of filteredSales) {
      if (s.status === 'refunded') continue;
      for (const item of s.items) {
        const curr = map.get(item.name) ?? { qty: 0, revenue: 0 };
        curr.qty += item.quantity;
        curr.revenue += item.quantity * item.unitPrice;
        map.set(item.name, curr);
      }
    }
    return Array.from(map.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [filteredSales]);

  const goalPct =
    settings.monthlyGoal > 0
      ? Math.min(100, (metrics.monthlySales / settings.monthlyGoal) * 100)
      : 0;

  const recentSales = useMemo(
    () =>
      [...locationSales]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
    [locationSales]
  );

  const quickActions = [
    {
      id: 'sell',
      label: 'Sell',
      subtitle: 'POS & calculate all',
      icon: ShoppingCart,
      primary: true,
      onClick: onNewSale,
    },
    {
      id: 'scan',
      label: 'Scan',
      subtitle: 'Scan items to sell',
      icon: ScanBarcode,
      primary: false,
      onClick: onOpenSellScanner,
    },
    {
      id: 'record',
      label: 'Record',
      subtitle: 'Manual or barcode (1–100k)',
      icon: ClipboardList,
      primary: false,
      onClick: onOpenRecordScanner,
    },
    {
      id: 'stock',
      label: 'Stock',
      subtitle: `${products.length} items · ${metrics.totalUnitsInStock} units`,
      icon: Package,
      primary: false,
      onClick: onOpenProducts,
    },
    {
      id: 'sales',
      label: 'Sales',
      subtitle: `${sales.length} recorded`,
      icon: ReceiptText,
      primary: false,
      onClick: onViewAllSales,
    },
    {
      id: 'receipt',
      label: 'Print Receipt',
      subtitle: sales.length > 0 ? `Latest: ${sales[0].invoiceNumber}` : 'No sales yet',
      icon: Printer,
      primary: false,
      onClick: onPrintLatestReceipt,
    },
  ];

  const renderQuickActions = () => (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {quickActions.map(({ id, label, subtitle, icon: Icon, primary, onClick }) => (
        <button
          key={id}
          type="button"
          onClick={onClick}
          className={`flex flex-col items-start gap-2 rounded-lg border p-3.5 text-left transition-colors ${
            primary
              ? 'border-[#1D3B6E] bg-[#1D3B6E] text-white hover:bg-[#16305B]'
              : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] hover:border-[#1D3B6E] dark:hover:border-[#F5D77A] hover:bg-[#FAF7EE] dark:hover:bg-[#192A46]'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              primary
                ? 'bg-[#F5D77A] text-[#14294D]'
                : 'bg-[#EBF1FA] dark:bg-[#1E3B6E] text-[#1D3B6E] dark:text-[#F5D77A]'
            }`}
          >
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0 w-full">
            <span className="block text-sm font-semibold truncate">{label}</span>
            <span
              className={`block text-[11px] truncate mt-0.5 ${
                primary ? 'text-[#D6E0F0]' : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
              }`}
            >
              {subtitle}
            </span>
          </div>
        </button>
      ))}
    </div>
  );

  if (sales.length === 0 && products.length === 0 && expenses.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Home
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            Quick access to sell goods, scan products, record stock, view sales, and print receipts.
          </p>
        </div>

        {renderQuickActions()}

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-6 py-12 text-center">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Your BusinessPilot workspace is ready
          </h2>
          <p className="mt-2 max-w-lg mx-auto text-sm text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed">
            Tap <strong>Sell</strong> to record your first sale, <strong>Stock</strong> to add products with barcodes, or <strong>Scan</strong> to start scanning right away. Totals, stock counts, and receipts update automatically.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Home
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            {settings.category} · {filteredSales.length} transactions in range
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.locations.length > 1 && (
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
            >
              <option value="all">All locations</option>
              {settings.locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          )}
          <div
            className="inline-flex items-center gap-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-1"
            role="group"
            aria-label="Date range"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  range === opt.key
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Home Quick Actions */}
      {renderQuickActions()}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Total Sales</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(metrics.totalSales, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            Today: {formatCurrency(metrics.todaySales, settings.currency)}
          </p>
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Weekly / Monthly</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(metrics.monthlySales, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            7D: {formatCurrency(metrics.weeklySales, settings.currency)}
          </p>
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Remaining Stock Value
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
            {formatCurrency(metrics.totalStockRetailValue, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {metrics.totalUnitsInStock.toLocaleString()} unit{metrics.totalUnitsInStock === 1 ? '' : 's'} across {products.length} item{products.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Expected from Customers
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#8A6100] dark:text-[#F5D77A]">
            {formatCurrency(metrics.outstandingBalance, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            Unpaid, half &amp; credit sales
          </p>
        </div>
      </div>

      {/* Stock, Cost, Gain (Owner Only), Loss & Expected Money Summary */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Stock &amp; Money Summary
            </h2>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              {canSeeGain
                ? 'Live stock quantity, remaining stock value, total cost, gain (profit), loss, and expected customer payments.'
                : 'Live stock quantity, remaining stock value, expenses/losses, and expected customer payments.'}
            </p>
          </div>
          {canSeeGain && (
            <span className="rounded bg-[#FBF0C4] dark:bg-[#2A2616] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8A6100] dark:text-[#F5D77A]">
              Gain Visible
            </span>
          )}
        </div>

        <div
          className={`grid grid-cols-2 ${
            canSeeGain ? 'lg:grid-cols-6' : 'lg:grid-cols-4'
          } gap-3`}
        >
          <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-3.5">
            <p className="text-[11px] font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
              Total Stock Qty
            </p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
              {metrics.totalUnitsInStock.toLocaleString()}
            </p>
          </div>

          <div className="rounded-md border border-[#1D3B6E]/25 dark:border-[#F5D77A]/30 bg-[#EBF1FA]/70 dark:bg-[#1A2D4F] p-3.5">
            <p className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A]">
              Remaining Stock Price
            </p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
              {formatCurrency(metrics.totalStockRetailValue, settings.currency)}
            </p>
          </div>

          {canSeeGain && (
            <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-3.5">
              <p className="text-[11px] font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                Total Cost (Stock)
              </p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
                {formatCurrency(metrics.totalStockCost, settings.currency)}
              </p>
              <p className="mt-0.5 text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                Sold cost: {formatCurrency(metrics.totalCogsAll, settings.currency)}
              </p>
            </div>
          )}

          {canSeeGain && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
              <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Total Gain (Profit)
              </p>
              <p
                className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                  metrics.totalGainAll >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatCurrency(metrics.totalGainAll, settings.currency)}
              </p>
              <p className="mt-0.5 text-[10px] text-emerald-800/80 dark:text-emerald-300/80">
                Real-time net gain
              </p>
            </div>
          )}

          <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/25 p-3.5">
            <p className="text-[11px] font-medium text-rose-800 dark:text-rose-300">
              Total Loss
            </p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
              {formatCurrency(metrics.totalLoss, settings.currency)}
            </p>
            <button
              type="button"
              onClick={onOpenExpenses}
              className="mt-0.5 text-[10px] text-rose-800/80 dark:text-rose-300/80 hover:underline text-left"
            >
              Expenses, refunds &amp; write-offs
            </button>
          </div>

          <div className="rounded-md border border-[#F5D77A] bg-[#FBF0C4]/50 dark:bg-[#2A2616] p-3.5">
            <p className="text-[11px] font-medium text-[#704E00] dark:text-[#F5D77A]">
              Expected from Customers
            </p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#8A6100] dark:text-[#F5D77A]">
              {formatCurrency(metrics.outstandingBalance, settings.currency)}
            </p>
            <p className="mt-0.5 text-[10px] text-[#704E00]/80 dark:text-[#F5D77A]/80">
              Pending credit &amp; half payments
            </p>
          </div>
        </div>
      </div>

      {/* Compact Operations Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3 flex items-center justify-between">
          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">Customers</span>
          <span className="font-mono font-semibold text-sm">{customers.length}</span>
        </div>
        <button
          type="button"
          onClick={onOpenProducts}
          className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3 flex items-center justify-between hover:border-[#1D3B6E]"
        >
          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">Stock Units</span>
          <span className="font-mono font-semibold text-sm">{metrics.totalUnitsInStock}</span>
        </button>
        <button
          type="button"
          onClick={onOpenProducts}
          className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3 flex items-center justify-between hover:border-[#1D3B6E]"
        >
          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">Low Stock</span>
          <span
            className={`font-mono font-semibold text-sm ${
              metrics.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : ''
            }`}
          >
            {metrics.lowStockCount}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenProducts}
          className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3 flex items-center justify-between hover:border-[#1D3B6E]"
        >
          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">Expiring (30d)</span>
          <span
            className={`font-mono font-semibold text-sm ${
              metrics.expiringCount > 0 ? 'text-rose-700 dark:text-rose-400' : ''
            }`}
          >
            {metrics.expiringCount}
          </span>
        </button>
      </div>

      {/* Chart + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Sales Performance
              </h2>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Booked revenue excluding refunded orders
              </p>
            </div>
            {settings.monthlyGoal > 0 && (
              <span className="text-xs font-mono text-[#8A6100] dark:text-[#F5D77A]">
                Monthly goal: {goalPct.toFixed(0)}%
              </span>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="bpRevenueBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D3B6E" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#1D3B6E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E6DFC8" opacity={0.35} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  minTickGap={24}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={58}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  tickFormatter={(v: number) => formatCurrency(v, settings.currency, true)}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    formatCurrency(Number(value) || 0, settings.currency),
                    'Revenue',
                  ]}
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #E6DFC8',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#1D3B6E"
                  strokeWidth={2}
                  fill="url(#bpRevenueBlue)"
                  activeDot={{ r: 4, fill: '#F5D77A', stroke: '#1D3B6E', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Top-Selling Products
            </h2>
            {topProducts.length === 0 ? (
              <p className="mt-4 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Record sales to see top performers.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {topProducts.map((p) => (
                  <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="text-[#4B5E7B] dark:text-[#9FB0CC]">{p.qty} sold</div>
                    </div>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {formatCurrency(p.revenue, settings.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-[#E6DFC8] dark:border-[#233554] pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#4B5E7B] dark:text-[#9FB0CC] mb-2">
              Recent Activity
            </h3>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">No recent activity.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {activityLogs.slice(0, 4).map((a) => (
                  <div key={a.id} className="truncate text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <span className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                      {a.actorName}:
                    </span>{' '}
                    {a.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Sales */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Recent Transactions
          </h2>
          <button
            type="button"
            onClick={onViewAllSales}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline whitespace-nowrap"
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Invoice</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Customer</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Items</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Amount</th>
                <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A] text-sm">
              {recentSales.map((sale) => (
                <tr
                  key={sale.id}
                  onClick={() => onEditSale(sale)}
                  className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#1a2b49]/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 pl-5 pr-3 font-mono text-xs text-[#1D3B6E] dark:text-[#F5D77A] whitespace-nowrap">
                    {sale.invoiceNumber}
                  </td>
                  <td className="py-3 px-3 font-medium whitespace-nowrap">{sale.customerName}</td>
                  <td className="py-3 px-3 text-[#4B5E7B] dark:text-[#9FB0CC] max-w-[220px] truncate">
                    {summarizeItems(sale)}
                  </td>
                  <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] font-mono whitespace-nowrap">
                    {formatShortDate(sale.date)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusIndicator status={sale.status} />
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                    {formatCurrency(sale.total, settings.currency)}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenReceipt(sale);
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
