import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FileText,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { BusinessSettings, Sale, SaleStatus } from '../types';
import {
  exportSalesToCsv,
  formatCurrency,
  formatShortDate,
  getSaleBalance,
  summarizeItems,
} from '../utils/format';
import { StatusIndicator } from './StatusIndicator';

interface SalesViewProps {
  canDelete?: boolean;
  sales: Sale[];
  settings: BusinessSettings;
  onNewSale: () => void;
  onEditSale: (sale: Sale) => void;
  onOpenReceipt: (sale: Sale) => void;
  onMarkPaid: (sale: Sale) => void;
  onDeleteSale: (sale: Sale) => void;
  onExportSuccess: () => void;
}

type SortField = 'date' | 'total' | 'customerName' | 'invoiceNumber';
type StatusFilter = 'all' | SaleStatus;

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'partial', label: 'Partial' },
  { key: 'credit', label: 'Credit' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'refunded', label: 'Refunded' },
];

export function SalesView({
  canDelete = true,
  sales,
  settings,
  onNewSale,
  onEditSale,
  onOpenReceipt,
  onMarkPaid,
  onDeleteSale,
  onExportSuccess,
}: SalesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const channels = useMemo(() => {
    const unique = new Set(sales.map((s) => s.channel));
    return Array.from(unique).sort();
  }, [sales]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sales
      .filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (channelFilter !== 'all' && s.channel !== channelFilter) return false;
        if (!q) return true;
        const itemText = s.items
          .map((i) => `${i.name} ${i.batchCode || ''}`)
          .join(' ')
          .toLowerCase();
        return (
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          itemText.includes(q) ||
          s.location.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'date') {
          cmp = a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
        } else if (sortField === 'total') {
          cmp = a.total - b.total;
        } else if (sortField === 'customerName') {
          cmp = a.customerName.localeCompare(b.customerName);
        } else {
          cmp = a.invoiceNumber.localeCompare(b.invoiceNumber);
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [sales, searchQuery, statusFilter, channelFilter, sortField, sortDir]);

  const summary = useMemo(() => {
    const active = filtered.filter((s) => s.status !== 'refunded');
    const totalAmount = active.reduce((sum, s) => sum + s.total, 0);
    const balanceDue = active.reduce((sum, s) => sum + getSaleBalance(s), 0);
    return { count: filtered.length, totalAmount, balanceDue };
  }, [filtered]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'customerName' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Sales &amp; Invoices
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#4B5E7B] dark:text-[#9FB0CC] font-mono tabular-nums">
            {summary.count} records · {formatCurrency(summary.totalAmount, settings.currency)} total ·{' '}
            {formatCurrency(summary.balanceDue, settings.currency)} expected balance
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) return;
              exportSalesToCsv(filtered, settings.currency);
              onExportSuccess();
            }}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1a2b49] disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onNewSale}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Sell
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-1 overflow-x-auto max-w-full">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.key
                  ? 'bg-[#1D3B6E] text-white'
                  : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {channels.length > 0 && (
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-sm"
            >
              <option value="all">All channels</option>
              {channels.map((ch) => (
                <option key={ch} value={ch}>{ch}</option>
              ))}
            </select>
          )}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#7A8AA3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search invoice, customer, batch..."
              className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <h2 className="text-base font-semibold">
              {sales.length === 0 ? 'No sales recorded yet' : 'No matching sales'}
            </h2>
            <p className="mt-1.5 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
              {sales.length === 0
                ? 'Log your first transaction to generate invoices, receipts, and reports.'
                : 'Try adjusting your search or filter selections.'}
            </p>
            {sales.length === 0 && (
              <button
                type="button"
                onClick={onNewSale}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Plus className="w-4 h-4" />
                Record First Sale
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('invoiceNumber')}>
                      Invoice{renderSortIcon('invoiceNumber')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('date')}>
                      Date{renderSortIcon('date')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('customerName')}>
                      Customer{renderSortIcon('customerName')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Items</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('total')}>
                      Total{renderSortIcon('total')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Balance</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A] text-sm">
                {filtered.map((sale) => {
                  const balance = getSaleBalance(sale);
                  return (
                    <tr
                      key={sale.id}
                      className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#1a2b49]/40 transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-xs text-[#1D3B6E] dark:text-[#F5D77A] whitespace-nowrap">
                        {sale.invoiceNumber}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                        {formatShortDate(sale.date)}
                      </td>
                      <td className="py-3 px-3 font-medium whitespace-nowrap">
                        {sale.customerName}
                      </td>
                      <td className="py-3 px-3 text-[#4B5E7B] dark:text-[#9FB0CC] max-w-[180px] truncate">
                        {summarizeItems(sale)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusIndicator status={sale.status} />
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                        {formatCurrency(sale.total, settings.currency)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {balance > 0 ? (
                          <span className="text-rose-700 dark:text-rose-400 font-medium">
                            {formatCurrency(balance, settings.currency)}
                          </span>
                        ) : (
                          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">—</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(sale)}
                            title="Invoice & Receipt"
                            className="rounded p-1.5 text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#EBF1FA] dark:hover:bg-[#1a2b49]"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          {balance > 0 && sale.status !== 'refunded' && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(sale)}
                              title="Mark as paid"
                              className="rounded p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditSale(sale)}
                            title="Edit sale"
                            className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1a2b49]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => onDeleteSale(sale)}
                              title="Delete sale"
                              className="rounded p-1.5 text-[#7A8AA3] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span
                              title="Deleting sales is locked by the business owner"
                              className="rounded p-1.5 text-[#9FB0CC] inline-flex"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
