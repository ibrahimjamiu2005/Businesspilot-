import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import type { BusinessSettings, Customer, Expense, Product, Sale, StaffMember } from '../types';
import {
  daysAgoISO,
  exportSalesToCsv,
  formatCurrency,
  getSaleBalance,
  todayISO,
} from '../utils/format';

interface ReportsViewProps {
  isOwner?: boolean;
  showGain?: boolean;
  sales: Sale[];
  expenses: Expense[];
  products: Product[];
  customers: Customer[];
  staff: StaffMember[];
  settings: BusinessSettings;
  onExportSuccess: () => void;
}

type PeriodKey = 'today' | '7d' | '30d' | 'month' | 'year' | 'all';

const PERIODS: { id: PeriodKey; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
];

export function ReportsView({
  isOwner = false,
  showGain,
  sales,
  expenses,
  products,
  customers,
  settings,
  onExportSuccess,
}: ReportsViewProps) {
  const canSeeGain = showGain ?? isOwner;
  const [period, setPeriod] = useState<PeriodKey>('all');

  const cutoff = useMemo(() => {
    const today = todayISO();
    switch (period) {
      case 'today':
        return today;
      case '7d':
        return daysAgoISO(6);
      case '30d':
        return daysAgoISO(29);
      case 'month':
        return `${today.slice(0, 7)}-01`;
      case 'year':
        return `${today.slice(0, 4)}-01-01`;
      case 'all':
        return '';
    }
  }, [period]);

  const filteredSales = useMemo(
    () => (cutoff ? sales.filter((s) => s.date >= cutoff) : sales),
    [sales, cutoff]
  );

  const filteredExpenses = useMemo(
    () => (cutoff ? expenses.filter((e) => e.date >= cutoff) : expenses),
    [expenses, cutoff]
  );

  const activeSales = useMemo(
    () => filteredSales.filter((s) => s.status !== 'refunded'),
    [filteredSales]
  );

  const totals = useMemo(() => {
    const grossRevenue = activeSales.reduce((sum, s) => sum + s.total, 0);
    const totalCost = activeSales.reduce((sum, s) => sum + s.totalCost, 0);
    const totalTax = activeSales.reduce((sum, s) => sum + s.taxAmount, 0);
    const totalDiscounts = activeSales.reduce((sum, s) => sum + s.discount, 0);
    const grossProfit = activeSales.reduce(
      (sum, s) => sum + (s.subtotal - s.discount - s.totalCost),
      0
    );
    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const outstandingBalance = activeSales.reduce((sum, s) => sum + getSaleBalance(s), 0);
    const refundedAmount = filteredSales
      .filter((s) => s.status === 'refunded')
      .reduce((sum, s) => sum + s.total, 0);
    const inventoryValue = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitCost : 0),
      0
    );
    const inventoryRetailValue = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitPrice : 0),
      0
    );
    const totalStockQty = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty : 0),
      0
    );
    const belowCostLoss = activeSales.reduce(
      (sum, s) => sum + Math.max(0, s.totalCost - (s.subtotal - s.discount)),
      0
    );
    const totalLoss = totalExpenses + refundedAmount + belowCostLoss;
    const marginPct =
      grossRevenue - totalTax > 0 ? (netProfit / (grossRevenue - totalTax)) * 100 : 0;

    return {
      grossRevenue,
      totalCost,
      totalTax,
      totalDiscounts,
      grossProfit,
      totalExpenses,
      netProfit,
      totalLoss,
      totalStockQty,
      outstandingBalance,
      refundedAmount,
      inventoryValue,
      inventoryRetailValue,
      marginPct,
    };
  }, [activeSales, filteredSales, filteredExpenses, products]);

  const monthlyData = useMemo(() => {
    const map = new Map<
      string,
      { revenue: number; cost: number; expenses: number; profit: number }
    >();
    for (const s of activeSales) {
      const key = s.date.slice(0, 7);
      const entry = map.get(key) ?? { revenue: 0, cost: 0, expenses: 0, profit: 0 };
      entry.revenue += s.total;
      entry.cost += s.totalCost;
      entry.profit += s.subtotal - s.discount - s.totalCost;
      map.set(key, entry);
    }
    for (const e of filteredExpenses) {
      const key = e.date.slice(0, 7);
      const entry = map.get(key) ?? { revenue: 0, cost: 0, expenses: 0, profit: 0 };
      entry.expenses += e.amount;
      entry.profit -= e.amount;
      map.set(key, entry);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => {
        const [y, m] = month.split('-').map(Number);
        const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });
        return {
          month: label,
          Revenue: Math.round(v.revenue * 100) / 100,
          Expenses: Math.round((canSeeGain ? v.cost + v.expenses : v.expenses) * 100) / 100,
          ...(canSeeGain ? { 'Total Gain': Math.round(v.profit * 100) / 100 } : {}),
        };
      });
  }, [activeSales, filteredExpenses, canSeeGain]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; units: number; revenue: number }>();
    for (const s of activeSales) {
      for (const item of s.items) {
        const key = item.name.toLowerCase();
        const curr = map.get(key) ?? { name: item.name, units: 0, revenue: 0 };
        curr.units += item.quantity;
        curr.revenue += item.quantity * item.unitPrice;
        map.set(key, curr);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [activeSales]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; revenue: number }>();
    for (const s of activeSales) {
      const key = s.customerId || s.customerName.toLowerCase();
      const curr = map.get(key) ?? { name: s.customerName, orders: 0, revenue: 0 };
      curr.orders += 1;
      curr.revenue += s.total;
      map.set(key, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [activeSales]);

  const staffPerformance = useMemo(() => {
    const map = new Map<string, { name: string; count: number; revenue: number }>();
    for (const s of activeSales) {
      const name = s.recordedByName || 'Owner';
      const curr = map.get(name) ?? { name, count: 0, revenue: 0 };
      curr.count += 1;
      curr.revenue += s.total;
      map.set(name, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [activeSales]);

  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const s of activeSales) {
      const curr = map.get(s.paymentMethod) ?? { amount: 0, count: 0 };
      curr.amount += s.total;
      curr.count += 1;
      map.set(s.paymentMethod, curr);
    }
    return Array.from(map.entries())
      .map(([method, stats]) => ({
        method,
        ...stats,
        share: totals.grossRevenue > 0 ? (stats.amount / totals.grossRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [activeSales, totals.grossRevenue]);

  const handleExport = () => {
    if (filteredSales.length === 0) return;
    exportSalesToCsv(filteredSales, settings.currency);
    onExportSuccess();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            {canSeeGain ? 'Reports & Profit & Loss' : 'Sales & Stock Reports'}
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            {activeSales.length} active sales · {filteredExpenses.length} expenses · {customers.length} customers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredSales.length === 0}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="flex flex-wrap items-center gap-1.5 no-print">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              period === p.id
                ? 'bg-[#1D3B6E] text-white'
                : 'border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Summary KPI Cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${canSeeGain ? 'xl:grid-cols-5' : 'xl:grid-cols-4'} gap-4`}>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Total Sales</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(totals.grossRevenue, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            Discounts: {formatCurrency(totals.totalDiscounts, settings.currency)} · Tax: {formatCurrency(totals.totalTax, settings.currency)}
          </p>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Remaining Stock Value
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
            {formatCurrency(totals.inventoryRetailValue, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {totals.totalStockQty.toLocaleString()} units
            {canSeeGain ? ` · Cost: ${formatCurrency(totals.inventoryValue, settings.currency)}` : ''}
          </p>
        </div>
        {canSeeGain && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-[#121F35] p-5">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Total Gain (Profit)
            </p>
            <p
              className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                totals.netProfit >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatCurrency(totals.netProfit, settings.currency)}
            </p>
            <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              {totals.marginPct.toFixed(1)}% net margin
            </p>
          </div>
        )}
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Total Loss</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {formatCurrency(totals.totalLoss, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            OpEx {formatCurrency(totals.totalExpenses, settings.currency)} · Refunds {formatCurrency(totals.refundedAmount, settings.currency)}
          </p>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Expected from Customers
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#8A6100] dark:text-[#F5D77A]">
            {formatCurrency(totals.outstandingBalance, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            Unpaid, half &amp; credit balances
          </p>
        </div>
      </div>

      {/* Chart */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
        <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
          {canSeeGain
            ? 'Monthly Revenue, Total Costs & Total Gain (Profit)'
            : 'Monthly Revenue & Expenses'}
        </h2>
        <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5 mb-5">
          Includes operating expenses recorded in Expenses module
        </p>

        {monthlyData.length === 0 ? (
          <p className="py-16 text-center text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            Record sales or expenses to generate monthly performance comparisons.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#33415533" />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    formatCurrency(v, settings.currency, true)
                  }
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Number(value) || 0, settings.currency),
                    String(name),
                  ]}
                  contentStyle={{
                    backgroundColor: '#14294D',
                    border: '1px solid #223E6F',
                    borderRadius: '6px',
                    color: '#FAF7EE',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar dataKey="Revenue" fill="#1D3B6E" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Expenses" fill="#9AAEC9" radius={[3, 3, 0, 0]} />
                {canSeeGain && <Bar dataKey="Total Gain" fill="#D9A726" radius={[3, 3, 0, 0]} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">Top Products</h2>
          {topProducts.length === 0 ? (
            <p className="mt-4 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">No product data yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
              {topProducts.map((item) => (
                <div key={item.name} className="py-2.5 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">{item.units} units</p>
                  </div>
                  <p className="text-sm font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] shrink-0">
                    {formatCurrency(item.revenue, settings.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">Top Customers</h2>
          {topCustomers.length === 0 ? (
            <p className="mt-4 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">No customer data yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
              {topCustomers.map((item) => (
                <div key={item.name} className="py-2.5 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {item.orders} {item.orders === 1 ? 'order' : 'orders'}
                    </p>
                  </div>
                  <p className="text-sm font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] shrink-0">
                    {formatCurrency(item.revenue, settings.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Staff Performance
          </h2>
          {staffPerformance.length === 0 ? (
            <p className="mt-4 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">No sales recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
              {staffPerformance.map((sp) => (
                <div key={sp.name} className="py-2.5 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] truncate">
                      {sp.name}
                    </p>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {sp.count} {sp.count === 1 ? 'sale' : 'sales'}
                    </p>
                  </div>
                  <p className="text-sm font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] shrink-0">
                    {formatCurrency(sp.revenue, settings.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Payment Methods
          </h2>
          {paymentBreakdown.length === 0 ? (
            <p className="mt-4 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">No payment data yet.</p>
          ) : (
            <div className="mt-4 space-y-3.5">
              {paymentBreakdown.map((item) => (
                <div key={item.method}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                      {item.method}
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {formatCurrency(item.amount, settings.currency)} · {item.share.toFixed(0)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#FAF7EE] dark:bg-[#0B1424] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D9A726]"
                      style={{ width: `${Math.max(2, item.share)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
