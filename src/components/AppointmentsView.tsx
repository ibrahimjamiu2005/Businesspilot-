import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Plus, Trash2, X, XCircle } from 'lucide-react';
import type {
  Appointment,
  AppointmentStatus,
  BusinessSettings,
  Customer,
  ServiceItem,
  StaffMember,
} from '../types';
import {
  formatCurrency,
  formatShortDate,
  getAppointmentStatusLabel,
  todayISO,
} from '../utils/format';

interface AppointmentsViewProps {
  services: ServiceItem[];
  appointments: Appointment[];
  customers: Customer[];
  staff: StaffMember[];
  settings: BusinessSettings;
  onSaveService: (input: Omit<ServiceItem, 'id' | 'createdAt'> & { id?: string }) => void;
  onDeleteService: (id: string) => void;
  onSaveAppointment: (
    input: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => void;
  onUpdateAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  onDeleteAppointment: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AppointmentsView({
  services,
  appointments,
  customers,
  staff,
  settings,
  onSaveService,
  onDeleteService,
  onSaveAppointment,
  onUpdateAppointmentStatus,
  onDeleteAppointment,
  onNotify,
}: AppointmentsViewProps) {
  const [tab, setTab] = useState<'bookings' | 'services'>('bookings');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');

  // Booking modal state
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [price, setPrice] = useState('0');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [staffId, setStaffId] = useState('');
  const [location, setLocation] = useState(settings.defaultLocation || 'Main Branch');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [notes, setNotes] = useState('');

  // Service modal state
  const [svcModalOpen, setSvcModalOpen] = useState(false);
  const [editingSvc, setEditingSvc] = useState<ServiceItem | null>(null);
  const [svcName, setSvcName] = useState('');
  const [svcCategory, setSvcCategory] = useState('General');
  const [svcDuration, setSvcDuration] = useState('60');
  const [svcPrice, setSvcPrice] = useState('0');
  const [svcCost, setSvcCost] = useState('0');
  const [svcDesc, setSvcDesc] = useState('');

  const openNewAppt = () => {
    setEditingAppt(null);
    const firstSvc = services.find((s) => s.active) || services[0];
    setServiceId(firstSvc?.id || '');
    setServiceName(firstSvc?.name || '');
    setPrice(String(firstSvc?.price ?? 0));
    setDurationMinutes(String(firstSvc?.durationMinutes ?? 60));
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setStaffId('');
    setLocation(settings.defaultLocation || 'Main Branch');
    setDate(todayISO());
    setTime('10:00');
    setStatus('scheduled');
    setNotes('');
    setApptModalOpen(true);
  };

  const openEditAppt = (a: Appointment) => {
    setEditingAppt(a);
    setServiceId(a.serviceId || '');
    setServiceName(a.serviceName);
    setPrice(String(a.price));
    setCustomerId(a.customerId || '');
    setCustomerName(a.customerName);
    setCustomerPhone(a.customerPhone || '');
    setStaffId(a.staffId || '');
    setLocation(a.location || settings.defaultLocation || 'Main Branch');
    setDate(a.date);
    setTime(a.time);
    setDurationMinutes(String(a.durationMinutes));
    setStatus(a.status);
    setNotes(a.notes || '');
    setApptModalOpen(true);
  };

  const handleSaveAppt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceName.trim() || !customerName.trim()) return;
    const assigned = staff.find((s) => s.id === staffId);
    onSaveAppointment({
      id: editingAppt?.id,
      serviceId: serviceId || undefined,
      serviceName: serviceName.trim(),
      price: Math.max(0, parseFloat(price) || 0),
      customerId: customerId || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      staffId: assigned?.id,
      staffName: assigned?.name,
      location,
      date,
      time,
      durationMinutes: Math.max(5, parseInt(durationMinutes, 10) || 60),
      status,
      notes: notes.trim(),
    });
    setApptModalOpen(false);
    onNotify('success', editingAppt ? 'Booking updated.' : 'Appointment scheduled.');
  };

  const openNewSvc = () => {
    setEditingSvc(null);
    setSvcName('');
    setSvcCategory('General');
    setSvcDuration('60');
    setSvcPrice('0');
    setSvcCost('0');
    setSvcDesc('');
    setSvcModalOpen(true);
  };

  const openEditSvc = (s: ServiceItem) => {
    setEditingSvc(s);
    setSvcName(s.name);
    setSvcCategory(s.category);
    setSvcDuration(String(s.durationMinutes));
    setSvcPrice(String(s.price));
    setSvcCost(String(s.cost));
    setSvcDesc(s.description || '');
    setSvcModalOpen(true);
  };

  const handleSaveSvc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    onSaveService({
      id: editingSvc?.id,
      name: svcName.trim(),
      category: svcCategory.trim() || 'General',
      durationMinutes: Math.max(5, parseInt(svcDuration, 10) || 60),
      price: Math.max(0, parseFloat(svcPrice) || 0),
      cost: Math.max(0, parseFloat(svcCost) || 0),
      active: editingSvc?.active ?? true,
      description: svcDesc.trim(),
    });
    setSvcModalOpen(false);
    onNotify('success', editingSvc ? 'Service updated.' : 'Service added.');
  };

  const metrics = useMemo(() => {
    const completed = appointments.filter((a) => a.status === 'completed');
    const cancelled = appointments.filter((a) => a.status === 'cancelled');
    const upcoming = appointments.filter(
      (a) => a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'in_progress'
    );
    const revenue = completed.reduce((s, a) => s + a.price, 0);
    return { completed: completed.length, cancelled: cancelled.length, upcoming: upcoming.length, revenue };
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    return appointments
      .filter((a) => statusFilter === 'all' || a.status === statusFilter)
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [appointments, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Services &amp; Appointments
          </h1>
          <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
            Manage service offerings, schedules, staff assignments, and booking revenue.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewSvc}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1a2b49]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Service
          </button>
          <button
            type="button"
            onClick={openNewAppt}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
          >
            <CalendarDays className="w-4 h-4" />
            New Booking
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Upcoming</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {metrics.upcoming}
          </div>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Completed</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {metrics.completed}
          </div>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Cancelled</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {metrics.cancelled}
          </div>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Service Revenue</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {formatCurrency(metrics.revenue, settings.currency)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E6DFC8] dark:border-[#233554]">
        <div className="flex gap-1">
          {(['bookings', 'services'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                tab === t
                  ? 'border-[#1D3B6E] dark:border-[#F5D77A] text-[#14233C] dark:text-[#F5D77A]'
                  : 'border-transparent text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
              }`}
            >
              {t === 'bookings' ? `Bookings (${appointments.length})` : `Services (${services.length})`}
            </button>
          ))}
        </div>

        {tab === 'bookings' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AppointmentStatus)}
            className="mb-1.5 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="confirmed">Confirmed</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        )}
      </div>

      {tab === 'bookings' ? (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35]">
          {filteredAppointments.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
                No appointments scheduled
              </p>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                Book client appointments, assign staff, and track completed service revenue.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] text-left text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
                  {filteredAppointments.map((a) => (
                    <tr key={a.id} className="hover:bg-[#FAF7EE]/60 dark:hover:bg-[#1a2b49]/40">
                      <td className="px-4 py-3 whitespace-nowrap text-xs">
                        <div className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                          {formatShortDate(a.date)}
                        </div>
                        <div className="font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {a.time} · {a.durationMinutes}m
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#14233C] dark:text-[#F2EFE6]">{a.customerName}</div>
                        {a.customerPhone && (
                          <div className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">{a.customerPhone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">{a.serviceName}</td>
                      <td className="px-4 py-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                        {a.staffName || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">
                        <span
                          className={
                            a.status === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : a.status === 'cancelled'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                          }
                        >
                          {getAppointmentStatusLabel(a.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(a.price, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {a.status !== 'completed' && a.status !== 'cancelled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateAppointmentStatus(a.id, 'completed')}
                              title="Mark Completed"
                              className="text-emerald-700 dark:text-emerald-400 hover:opacity-80 inline-flex"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateAppointmentStatus(a.id, 'cancelled')}
                              title="Cancel Booking"
                              className="text-rose-600 dark:text-rose-400 hover:opacity-80 inline-flex"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditAppt(a)}
                          className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteAppointment(a.id);
                            onNotify('info', 'Booking deleted.');
                          }}
                          className="text-rose-600 dark:text-rose-400 inline-flex"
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
      ) : (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35]">
          {services.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
                No services configured yet
              </p>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                Create your service catalog with pricing and durations for faster booking.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
              {services.map((s) => (
                <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-sm text-[#14233C] dark:text-[#F2EFE6]">{s.name}</div>
                    <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {s.category} · {s.durationMinutes} min
                      {s.description ? ` · ${s.description}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span className="font-mono tabular-nums font-semibold text-sm">
                      {formatCurrency(s.price, settings.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditSvc(s)}
                      className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteService(s.id);
                        onNotify('info', 'Service removed.');
                      }}
                      className="text-rose-600 dark:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Booking Modal */}
      {apptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/55 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveAppt}
            className="w-full max-w-lg rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] pb-3">
              <h2 className="text-base font-semibold">
                {editingAppt ? 'Edit Booking' : 'New Appointment'}
              </h2>
              <button type="button" onClick={() => setApptModalOpen(false)}>
                <X className="w-4 h-4 text-[#4B5E7B]" />
              </button>
            </div>

            {services.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1">Select Service</label>
                <select
                  value={serviceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setServiceId(id);
                    const found = services.find((s) => s.id === id);
                    if (found) {
                      setServiceName(found.name);
                      setPrice(String(found.price));
                      setDurationMinutes(String(found.durationMinutes));
                    }
                  }}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  <option value="">Custom service...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatCurrency(s.price, settings.currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Service Name</label>
                <input
                  type="text"
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Price ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    const matched = customers.find(
                      (c) => c.name.toLowerCase() === e.target.value.toLowerCase()
                    );
                    if (matched) {
                      setCustomerId(matched.id);
                      if (!customerPhone) setCustomerPhone(matched.phone);
                    }
                  }}
                  required
                  placeholder="Client name"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Time</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Minutes</label>
                <input
                  type="number"
                  min="5"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Assigned Employee</label>
                <select
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  <option value="">Unassigned</option>
                  {staff.filter((s) => s.active).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  <option value="scheduled">Scheduled</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApptModalOpen(false)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                {editingAppt ? 'Save Changes' : 'Create Booking'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Service Modal */}
      {svcModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/55 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveSvc}
            className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] pb-3">
              <h2 className="text-base font-semibold">
                {editingSvc ? 'Edit Service' : 'Add Service'}
              </h2>
              <button type="button" onClick={() => setSvcModalOpen(false)}>
                <X className="w-4 h-4 text-[#4B5E7B]" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Service Name</label>
              <input
                type="text"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                required
                placeholder="e.g. Haircut & Styling, Screen Repair"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <input
                  type="text"
                  value={svcCategory}
                  onChange={(e) => setSvcCategory(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Duration (min)</label>
                <input
                  type="number"
                  min="5"
                  value={svcDuration}
                  onChange={(e) => setSvcDuration(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Price ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={svcPrice}
                  onChange={(e) => setSvcPrice(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cost ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={svcCost}
                  onChange={(e) => setSvcCost(e.target.value)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={2}
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSvcModalOpen(false)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                Save Service
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
