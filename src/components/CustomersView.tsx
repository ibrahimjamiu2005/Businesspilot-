import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, ReceiptText, Search, Trash2, X } from 'lucide-react';
import type { BusinessSettings, Customer, Sale } from '../types';
import {
  exportCustomersToCsv,
  formatCurrency,
  formatShortDate,
  getSaleBalance,
  summarizeItems,
} from '../utils/format';
import { StatusIndicator } from './StatusIndicator';

interface CustomersViewProps {
  customers: Customer[];
  sales: Sale[];
  settings: BusinessSettings;
  onSaveCustomer: (input: Omit<Customer, 'id' | 'createdAt'> & { id?: string }) => void;
  onDeleteCustomer: (customer: Customer) => void;
  onNewSaleForCustomer: (customer: Customer) => void;
  onEditSale: (sale: Sale) => void;
  onOpenReceipt: (sale: Sale) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function CustomersView({
  customers,
  sales,
  settings,
  onSaveCustomer,
  onDeleteCustomer,
  onNewSaleForCustomer,
  onEditSale,
  onOpenReceipt,
  onNotify,
}: CustomersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const customerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers
      .map((c) => {
        const custSales = sales.filter((s) => s.customerId === c.id);
        const validSales = custSales.filter((s) => s.status !== 'refunded');
        const totalSpent = validSales.reduce((sum, s) => sum + s.total, 0);
        const outstanding = validSales.reduce((sum, s) => sum + getSaleBalance(s), 0);
        const paymentHistory = custSales
          .flatMap((s) =>
            (s.payments || []).map((p) => ({
              ...p,
              invoiceNumber: s.invoiceNumber,
            }))
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const lastSaleDate =
          custSales.length > 0
            ? custSales.map((s) => s.date).sort().reverse()[0]
            : '';
        return {
          customer: c,
          orderCount: custSales.length,
          totalSpent,
          outstanding,
          paymentHistory,
          lastSaleDate,
          sales: custSales.sort((a, b) => b.date.localeCompare(a.date)),
        };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.customer.name.toLowerCase().includes(q) ||
          row.customer.company.toLowerCase().includes(q) ||
          row.customer.email.toLowerCase().includes(q) ||
          row.customer.phone.toLowerCase().includes(q) ||
          row.customer.city.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [customers, sales, searchQuery]);

  const selectedRow = useMemo(
    () => customerRows.find((r) => r.customer.id === selectedCustomerId) ?? null,
    [customerRows, selectedCustomerId]
  );

  const openAddForm = () => {
    setEditingCustomer(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setAddress('');
    setCity('');
    setCreditLimit('');
    setNotes('');
    setError('');
    setFormOpen(true);
  };

  const openEditForm = (customer: Customer) => {
    setEditingCustomer(customer);
    setName(customer.name);
    setCompany(customer.company);
    setEmail(customer.email);
    setPhone(customer.phone);
    setAddress(customer.address || '');
    setCity(customer.city);
    setCreditLimit(
      typeof customer.creditLimit === 'number' ? String(customer.creditLimit) : ''
    );
    setNotes(customer.notes);
    setError('');
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    const parsedLimit =
      creditLimit.trim() !== '' ? Math.max(0, parseFloat(creditLimit) || 0) : undefined;
    onSaveCustomer({
      id: editingCustomer?.id,
      name: name.trim(),
      company: company.trim(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      city: city.trim(),
      creditLimit: parsedLimit,
      notes: notes.trim(),
    });
    setFormOpen(false);
  };

  const inputClass =
    'w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none';
  const labelClass = 'block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Customers
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            {customers.length} {customers.length === 1 ? 'account' : 'accounts'} · balances, credit limits, and payment history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {customers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                exportCustomersToCsv(customers, sales, settings.currency);
                onNotify('success', 'Customers exported to CSV.');
              }}
              className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#7A8AA3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search name, phone, email, city..."
          className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] pl-9 pr-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
        />
      </div>

      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
        {customerRows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              {customers.length === 0 ? 'No customers yet' : 'No matching customers'}
            </h2>
            <p className="mt-1.5 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
              {customers.length === 0
                ? 'Customers are added automatically when you record a sale, or you can add one now.'
                : 'Try a different search term.'}
            </p>
            {customers.length === 0 && (
              <button
                type="button"
                onClick={openAddForm}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Plus className="w-4 h-4" />
                Add First Customer
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Customer</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Contact</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Orders</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Lifetime Spend</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Balance Due</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Last Sale</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                {customerRows.map(({ customer, orderCount, totalSpent, outstanding, lastSaleDate }) => (
                  <tr
                    key={customer.id}
                    onClick={() => setSelectedCustomerId(customer.id)}
                    className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#192A46] cursor-pointer transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <p className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                        {customer.name}
                      </p>
                      {(customer.company || customer.city) && (
                        <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {[customer.company, customer.city].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                      {customer.phone || customer.email || '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                      {orderCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                      {formatCurrency(totalSpent, settings.currency)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        outstanding > 0
                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                          : 'text-[#7A8AA3]'
                      }`}
                    >
                      {outstanding > 0 ? formatCurrency(outstanding, settings.currency) : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                      {lastSaleDate ? formatShortDate(lastSaleDate) : '—'}
                    </td>
                    <td
                      className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(customer)}
                          aria-label={`Edit ${customer.name}`}
                          className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomer(customer)}
                          aria-label={`Delete ${customer.name}`}
                          className="rounded p-1.5 text-[#7A8AA3] hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Detail Drawer */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#14294D]/45"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex h-full w-full max-w-lg flex-col bg-white dark:bg-[#121F35] shadow-xl border-l border-[#E6DFC8] dark:border-[#233554]">
            <div className="flex items-start justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-6 py-4 bg-[#FAF7EE]/60 dark:bg-[#0B1424]/80">
              <div>
                <h2 className="text-lg font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  {selectedRow.customer.name}
                </h2>
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
                  {[selectedRow.customer.company, selectedRow.customer.city]
                    .filter(Boolean)
                    .join(' · ') || 'Customer account'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                aria-label="Close drawer"
                className="rounded-md p-2 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="grid grid-cols-3 gap-4 border-b border-[#E6DFC8] dark:border-[#233554] pb-5">
                <div>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Lifetime Spend</p>
                  <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                    {formatCurrency(selectedRow.totalSpent, settings.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Orders</p>
                  <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                    {selectedRow.orderCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Balance Due</p>
                  <p
                    className={`mt-1 font-mono tabular-nums text-base font-semibold ${
                      selectedRow.outstanding > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-[#14233C] dark:text-[#F2EFE6]'
                    }`}
                  >
                    {formatCurrency(selectedRow.outstanding, settings.currency)}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 text-sm">
                <h3 className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Contact &amp; Credit
                </h3>
                <p className="text-[#14233C] dark:text-[#F2EFE6]">
                  {selectedRow.customer.email || 'No email on file'}
                </p>
                <p className="text-[#4B5E7B] dark:text-[#9FB0CC]">
                  {selectedRow.customer.phone || 'No phone number on file'}
                </p>
                {selectedRow.customer.address && (
                  <p className="text-[#4B5E7B] dark:text-[#9FB0CC]">
                    {selectedRow.customer.address}
                  </p>
                )}
                {typeof selectedRow.customer.creditLimit === 'number' && (
                  <p className="text-xs font-mono text-[#1D3B6E] dark:text-[#F5D77A] pt-1">
                    Credit limit: {formatCurrency(selectedRow.customer.creditLimit, settings.currency)}
                  </p>
                )}
                {selectedRow.customer.notes && (
                  <p className="pt-2 text-xs leading-relaxed text-[#4B5E7B] dark:text-[#9FB0CC] border-t border-[#F0EBD8] dark:border-[#233554]">
                    {selectedRow.customer.notes}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                    Purchase History
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const c = selectedRow.customer;
                      setSelectedCustomerId(null);
                      onNewSaleForCustomer(c);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Record sale
                  </button>
                </div>

                {selectedRow.sales.length === 0 ? (
                  <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] py-4 border-t border-[#F0EBD8] dark:border-[#233554]">
                    No sales recorded for this customer yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] border-t border-b border-[#E6DFC8] dark:border-[#233554]">
                    {selectedRow.sales.map((sale) => (
                      <div
                        key={sale.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomerId(null);
                            onEditSale(sale);
                          }}
                          className="min-w-0 flex-1 text-left hover:opacity-80"
                        >
                          <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] truncate">
                            {summarizeItems(sale)}
                          </p>
                          <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] font-mono mt-0.5">
                            {sale.invoiceNumber} · {formatShortDate(sale.date)}
                          </p>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <p className="font-mono tabular-nums text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
                              {formatCurrency(sale.total, settings.currency)}
                            </p>
                            <div className="mt-0.5 flex justify-end">
                              <StatusIndicator status={sale.status} />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(sale)}
                            title="Open receipt"
                            aria-label={`Receipt for ${sale.invoiceNumber}`}
                            className="rounded p-1.5 text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                          >
                            <ReceiptText className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {selectedRow.paymentHistory.length > 0 && (
                <div>
                  <h3 className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC] mb-2">
                    Payment History
                  </h3>
                  <div className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] border-t border-b border-[#E6DFC8] dark:border-[#233554]">
                    {selectedRow.paymentHistory.slice(0, 12).map((pay) => (
                      <div key={pay.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                            {pay.invoiceNumber} · {pay.method}
                          </p>
                          <p className="text-[#4B5E7B] dark:text-[#9FB0CC]">{formatShortDate(pay.date)}</p>
                        </div>
                        <p className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(pay.amount, settings.currency)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#E6DFC8] dark:border-[#233554] px-6 py-4 flex justify-between items-center bg-[#FAF7EE]/40 dark:bg-[#0B1424]/60">
              <button
                type="button"
                onClick={() => openEditForm(selectedRow.customer)}
                className="text-sm font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
              >
                Edit profile
              </button>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {editingCustomer ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              {error && (
                <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <div>
                <label className={labelClass}>Full Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter customer name"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Company</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className={inputClass}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label className={labelClass}>City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass}
                    placeholder="Optional"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                    placeholder="name@example.com"
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                    placeholder="Optional"
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputClass}
                  placeholder="Street address"
                />
              </div>
              <div>
                <label className={labelClass}>Credit Limit ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className={labelClass}>Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={`${inputClass} resize-none`}
                  placeholder="Billing preferences or account context..."
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {editingCustomer ? 'Save Changes' : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
