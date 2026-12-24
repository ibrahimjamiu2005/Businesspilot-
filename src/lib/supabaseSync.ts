import { supabase } from './supabase';
import { DEFAULT_PLATFORM_SETTINGS, DEFAULT_SETTINGS } from '../data/seed';
import type {
  ActivityLogEntry,
  Appointment,
  BusinessPilotStore,
  BusinessSettings,
  BusinessSubscription,
  BusinessTenant,
  Customer,
  Expense,
  HeldOrder,
  NotificationItem,
  OwnerAuthConfig,
  PaystackCurrency,
  PlanDefinition,
  PlatformPaymentRecord,
  PlatformSettings,
  Product,
  Sale,
  ScanLogEntry,
  SecretCredential,
  ServiceItem,
  StaffMember,
  StockMovement,
  Supplier,
  SupportRequest,
} from '../types';

const CHUNK_SIZE = 500;

type Row = Record<string, unknown>;

function toDateOnly(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);
  return null;
}

function toTimestamp(value?: string | null): string {
  if (!value) return new Date().toISOString();
  const trimmed = value.trim();
  if (!trimmed) return new Date().toISOString();
  return trimmed;
}

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toOptNum(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

async function upsertInChunks(table: string, rows: Row[]): Promise<void> {
  if (!supabase || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: 'id' });
    if (error) {
      throw new Error(`${table}: ${error.message}`);
    }
  }
}

async function deleteRemovedRows(
  table: string,
  businessId: string,
  keepIds: Set<string>,
  options?: { allowDeleteAll?: boolean }
): Promise<void> {
  if (!supabase) return;
  if (keepIds.size === 0 && !options?.allowDeleteAll) return;

  const { data, error } = await supabase
    .from(table)
    .select('id')
    .eq('business_id', businessId);
  if (error || !data) return;

  const toDelete = data
    .map((r) => String((r as Row).id))
    .filter((id) => !keepIds.has(id));

  for (let i = 0; i < toDelete.length; i += CHUNK_SIZE) {
    const chunk = toDelete.slice(i, i + CHUNK_SIZE);
    const { error: delError } = await supabase
      .from(table)
      .delete()
      .eq('business_id', businessId)
      .in('id', chunk);
    if (delError) {
      throw new Error(`${table} delete: ${delError.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Public Platform Plans & Settings
// ---------------------------------------------------------------------------
function mapPlanFromRow(r: Row): PlanDefinition {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    priceMonthly: toNum(r.price_monthly, 0),
    audience: String(r.audience || ''),
    recordLimit: r.record_limit === null || r.record_limit === undefined ? null : toNum(r.record_limit, 0),
    maxLocations: r.max_locations === null || r.max_locations === undefined ? null : toNum(r.max_locations, 0),
    maxStaff: r.max_staff === null || r.max_staff === undefined ? null : toNum(r.max_staff, 0),
    weeklyReminders: Boolean(r.weekly_reminders),
    bulkUpload: r.bulk_upload !== false,
    dailyDigest: Boolean(r.daily_digest),
    appointmentsEnabled: r.appointments_enabled !== false,
    features: Array.isArray(r.features) ? (r.features as string[]) : [],
    recommended: Boolean(r.recommended),
    active: r.active !== false,
  };
}

function mapPlanToRow(p: PlanDefinition): Row {
  return {
    id: p.id,
    name: p.name,
    price_monthly: p.priceMonthly,
    audience: p.audience,
    record_limit: p.recordLimit,
    max_locations: p.maxLocations,
    max_staff: p.maxStaff,
    weekly_reminders: p.weeklyReminders,
    bulk_upload: p.bulkUpload,
    daily_digest: p.dailyDigest,
    appointments_enabled: p.appointmentsEnabled,
    features: p.features,
    recommended: Boolean(p.recommended),
    active: p.active,
  };
}

function mapPlatformSettingsFromRow(r: Row): PlatformSettings {
  return {
    platformName: String(r.platform_name || DEFAULT_PLATFORM_SETTINGS.platformName),
    supportEmail: String(r.support_email || ''),
    maintenanceMode: Boolean(r.maintenance_mode),
    allowNewSignups: r.allow_new_signups !== false,
    announcement: String(r.announcement || ''),
    paystackEnabled: Boolean(r.paystack_enabled),
    paystackPublicKey: String(r.paystack_public_key || ''),
    paystackCurrency: (r.paystack_currency as PaystackCurrency) || 'NGN',
    paystackExchangeRate: toNum(r.paystack_exchange_rate, 1600),
  };
}

function mapPlatformSettingsToRow(s: PlatformSettings): Row {
  return {
    id: 'default',
    platform_name: s.platformName,
    support_email: s.supportEmail,
    maintenance_mode: s.maintenanceMode,
    allow_new_signups: s.allowNewSignups,
    announcement: s.announcement,
    paystack_enabled: Boolean(s.paystackEnabled),
    paystack_public_key: s.paystackPublicKey || '',
    paystack_currency: s.paystackCurrency || 'NGN',
    paystack_exchange_rate: toNum(s.paystackExchangeRate, 1600),
  };
}

export async function fetchPublicPlatformConfig(): Promise<{
  plans: PlanDefinition[] | null;
  platformSettings: PlatformSettings | null;
}> {
  if (!supabase) return { plans: null, platformSettings: null };

  const [plansRes, settingsRes] = await Promise.all([
    supabase.from('platform_plans').select('*').order('price_monthly', { ascending: true }),
    supabase.from('platform_settings').select('*').eq('id', 'default').maybeSingle(),
  ]);

  return {
    plans:
      !plansRes.error && Array.isArray(plansRes.data) && plansRes.data.length > 0
        ? plansRes.data.map((r) => mapPlanFromRow(r as Row))
        : null,
    platformSettings:
      !settingsRes.error && settingsRes.data
        ? mapPlatformSettingsFromRow(settingsRes.data as Row)
        : null,
  };
}

export async function upsertOwnerAccountInSupabase(params: {
  authUserId: string;
  name: string;
  email: string;
  passcode?: SecretCredential;
}): Promise<void> {
  if (!supabase) return;
  const payload: Row = {
    auth_user_id: params.authUserId,
    name: params.name.trim(),
    email: params.email.trim().toLowerCase(),
  };
  if (params.passcode) {
    payload.passcode = params.passcode;
  }
  const { error } = await supabase
    .from('owner_accounts')
    .upsert(payload, { onConflict: 'auth_user_id' });
  if (error) {
    throw new Error(`owner_accounts: ${error.message}`);
  }
}

export async function fetchOwnerAccountFromSupabase(authUserId: string): Promise<{
  id: string;
  name: string;
  email: string;
  passcode?: SecretCredential;
} | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('owner_accounts')
    .select('*')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Row;
  return {
    id: String(r.id),
    name: String(r.name || ''),
    email: String(r.email || ''),
    passcode: (r.passcode as SecretCredential | null) || undefined,
  };
}

export async function checkIsPlatformAdmin(authUserId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase
    .from('platform_admin_accounts')
    .select('id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  return !error && Boolean(data);
}

// ---------------------------------------------------------------------------
// Load Business Tenant + All Child Tables
// ---------------------------------------------------------------------------
async function hydrateBusiness(bizRow: Row): Promise<BusinessTenant> {
  const businessId = String(bizRow.id);
  const client = supabase!;

  const [
    staffRes,
    customersRes,
    suppliersRes,
    productsRes,
    movementsRes,
    salesRes,
    heldRes,
    expensesRes,
    servicesRes,
    appointmentsRes,
    scansRes,
    activityRes,
    notifRes,
  ] = await Promise.all([
    client.from('staff_members').select('*').eq('business_id', businessId),
    client.from('customers').select('*').eq('business_id', businessId),
    client.from('suppliers').select('*').eq('business_id', businessId),
    client.from('products').select('*').eq('business_id', businessId),
    client.from('stock_movements').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(500),
    client.from('sales').select('*').eq('business_id', businessId).order('date', { ascending: false }),
    client.from('held_orders').select('*').eq('business_id', businessId),
    client.from('expenses').select('*').eq('business_id', businessId).order('date', { ascending: false }),
    client.from('services').select('*').eq('business_id', businessId),
    client.from('appointments').select('*').eq('business_id', businessId).order('date', { ascending: false }),
    client.from('scan_logs').select('*').eq('business_id', businessId).order('scanned_at', { ascending: false }).limit(200),
    client.from('activity_logs').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(150),
    client.from('notifications').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(500),
  ]);

  const rawSettings = (bizRow.settings as Partial<BusinessSettings>) || {};
  const settings: BusinessSettings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    locations:
      Array.isArray(rawSettings.locations) && rawSettings.locations.length > 0
        ? rawSettings.locations
        : [...DEFAULT_SETTINGS.locations],
    reminders: {
      ...DEFAULT_SETTINGS.reminders,
      ...(rawSettings.reminders || {}),
    },
  };

  const rawSub = (bizRow.subscription as Partial<BusinessSubscription>) || {};
  const subscription: BusinessSubscription = {
    planId: rawSub.planId || 'free',
    billingMethod: rawSub.billingMethod,
    status: rawSub.status || 'active',
    startedAt: rawSub.startedAt || new Date().toISOString().slice(0, 10),
    expiresAt: rawSub.expiresAt,
  };

  const staff: StaffMember[] = (staffRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      name: String(r.name || ''),
      role: (r.role as StaffMember['role']) || 'Sales Rep',
      phone: String(r.phone || ''),
      email: String(r.email || ''),
      branch: String(r.branch || 'Main Branch'),
      active: r.active !== false,
      permissions: Array.isArray(r.permissions) ? (r.permissions as StaffMember['permissions']) : [],
      sessionVersion: toNum(r.session_version, 1),
      lastActiveAt: r.last_active_at ? String(r.last_active_at) : undefined,
      inviteToken: r.invite_token ? String(r.invite_token) : undefined,
      oneTimePassword: (r.one_time_password as SecretCredential | null) || undefined,
      otpUsed: Boolean(r.otp_used),
      mustSetPasscode: r.must_set_passcode !== false,
      pin: (r.pin as SecretCredential | null) || undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const customers: Customer[] = (customersRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      name: String(r.name || ''),
      email: String(r.email || ''),
      phone: String(r.phone || ''),
      company: String(r.company || ''),
      address: String(r.address || ''),
      city: String(r.city || ''),
      creditLimit: toOptNum(r.credit_limit),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const suppliers: Supplier[] = (suppliersRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      name: String(r.name || ''),
      contactName: String(r.contact_name || ''),
      phone: String(r.phone || ''),
      email: String(r.email || ''),
      address: String(r.address || ''),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const products: Product[] = (productsRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      name: String(r.name || ''),
      sku: String(r.sku || ''),
      barcode: r.barcode ? String(r.barcode) : undefined,
      batchCode: String(r.batch_code || ''),
      expiryDate: r.expiry_date ? String(r.expiry_date) : undefined,
      stockQty: toNum(r.stock_qty, 0),
      lowStockThreshold: toNum(r.low_stock_threshold, 5),
      location: String(r.location || 'Main Branch'),
      supplierId: r.supplier_id ? String(r.supplier_id) : undefined,
      supplierName: r.supplier_name ? String(r.supplier_name) : undefined,
      imageDataUrl: r.image_data_url ? String(r.image_data_url) : undefined,
      category: String(r.category || 'General'),
      subcategory: r.subcategory ? String(r.subcategory) : undefined,
      unitPrice: toNum(r.unit_price, 0),
      unitCost: toNum(r.unit_cost, 0),
      active: r.active !== false,
      description: String(r.description || ''),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const stockMovements: StockMovement[] = (movementsRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      productId: String(r.product_id),
      productName: String(r.product_name || ''),
      type: (r.type as StockMovement['type']) || 'adjustment',
      quantityChange: toNum(r.quantity_change, 0),
      previousQty: toNum(r.previous_qty, 0),
      newQty: toNum(r.new_qty, 0),
      fromLocation: r.from_location ? String(r.from_location) : undefined,
      toLocation: r.to_location ? String(r.to_location) : undefined,
      reference: r.reference ? String(r.reference) : undefined,
      note: r.note ? String(r.note) : undefined,
      recordedByName: r.recorded_by_name ? String(r.recorded_by_name) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const sales: Sale[] = (salesRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      invoiceNumber: String(r.invoice_number || ''),
      date: String(r.date || new Date().toISOString().slice(0, 10)),
      customerId: String(r.customer_id || ''),
      customerName: String(r.customer_name || 'Walk-in Customer'),
      items: Array.isArray(r.items) ? (r.items as Sale['items']) : [],
      discount: toNum(r.discount, 0),
      taxRate: toNum(r.tax_rate, 0),
      subtotal: toNum(r.subtotal, 0),
      taxAmount: toNum(r.tax_amount, 0),
      total: toNum(r.total, 0),
      totalCost: toNum(r.total_cost, 0),
      amountPaid: toNum(r.amount_paid, 0),
      payments: Array.isArray(r.payments) ? (r.payments as Sale['payments']) : [],
      status: (r.status as Sale['status']) || 'paid',
      paymentMethod: (r.payment_method as Sale['paymentMethod']) || 'Cash',
      channel: (r.channel as Sale['channel']) || 'Direct',
      location: String(r.location || 'Main Branch'),
      notes: String(r.notes || ''),
      refundedAt: r.refunded_at ? String(r.refunded_at) : undefined,
      refundReason: r.refund_reason ? String(r.refund_reason) : undefined,
      recordedById: r.recorded_by_id ? String(r.recorded_by_id) : undefined,
      recordedByName: r.recorded_by_name ? String(r.recorded_by_name) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
      updatedAt: String(r.updated_at || new Date().toISOString()),
    };
  });

  const heldOrders: HeldOrder[] = (heldRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      label: String(r.label || ''),
      customerId: r.customer_id ? String(r.customer_id) : undefined,
      customerName: String(r.customer_name || 'Walk-in Customer'),
      items: Array.isArray(r.items) ? (r.items as HeldOrder['items']) : [],
      discount: toNum(r.discount, 0),
      taxRate: toNum(r.tax_rate, 0),
      paymentMethod: (r.payment_method as HeldOrder['paymentMethod']) || 'Cash',
      channel: (r.channel as HeldOrder['channel']) || 'Direct',
      location: String(r.location || 'Main Branch'),
      notes: String(r.notes || ''),
      updatedAt: String(r.updated_at || new Date().toISOString()),
    };
  });

  const expenses: Expense[] = (expensesRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      date: String(r.date || new Date().toISOString().slice(0, 10)),
      category: String(r.category || 'General'),
      description: String(r.description || ''),
      amount: toNum(r.amount, 0),
      paymentMethod: (r.payment_method as Expense['paymentMethod']) || 'Cash',
      location: String(r.location || 'Main Branch'),
      recurring: Boolean(r.recurring),
      recurringInterval: (r.recurring_interval as Expense['recurringInterval']) || undefined,
      receiptDataUrl: r.receipt_data_url ? String(r.receipt_data_url) : undefined,
      notes: String(r.notes || ''),
      recordedByName: r.recorded_by_name ? String(r.recorded_by_name) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const services: ServiceItem[] = (servicesRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      name: String(r.name || ''),
      category: String(r.category || 'General'),
      durationMinutes: toNum(r.duration_minutes, 30),
      price: toNum(r.price, 0),
      cost: toNum(r.cost, 0),
      active: r.active !== false,
      description: String(r.description || ''),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const appointments: Appointment[] = (appointmentsRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      serviceId: r.service_id ? String(r.service_id) : undefined,
      serviceName: String(r.service_name || ''),
      price: toNum(r.price, 0),
      customerId: r.customer_id ? String(r.customer_id) : undefined,
      customerName: String(r.customer_name || ''),
      customerPhone: r.customer_phone ? String(r.customer_phone) : undefined,
      staffId: r.staff_id ? String(r.staff_id) : undefined,
      staffName: r.staff_name ? String(r.staff_name) : undefined,
      location: String(r.location || 'Main Branch'),
      date: String(r.date || new Date().toISOString().slice(0, 10)),
      time: String(r.time || '09:00'),
      durationMinutes: toNum(r.duration_minutes, 30),
      status: (r.status as Appointment['status']) || 'scheduled',
      notes: String(r.notes || ''),
      saleId: r.sale_id ? String(r.sale_id) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
      updatedAt: String(r.updated_at || new Date().toISOString()),
    };
  });

  const scanLogs: ScanLogEntry[] = (scansRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      code: String(r.code || ''),
      scannedAt: String(r.scanned_at || new Date().toISOString()),
      source: (r.source as ScanLogEntry['source']) || 'manual',
      matchedProductId: r.matched_product_id ? String(r.matched_product_id) : undefined,
      matchedProductName: r.matched_product_name ? String(r.matched_product_name) : undefined,
    };
  });

  const activityLogs: ActivityLogEntry[] = (activityRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      type: (r.type as ActivityLogEntry['type']) || 'security',
      message: String(r.message || ''),
      actorName: String(r.actor_name || 'System'),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const savedNotifications: NotificationItem[] = (notifRes.data || []).map((item) => {
    const r = item as Row;
    return {
      id: String(r.id),
      category: (r.category as NotificationItem['category']) || 'system',
      title: String(r.title || ''),
      message: String(r.message || ''),
      severity: (r.severity as NotificationItem['severity']) || 'info',
      read: Boolean(r.read),
      targetSection: r.target_section ? (r.target_section as NotificationItem['targetSection']) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  return {
    id: businessId,
    createdAt: String(bizRow.created_at || new Date().toISOString()),
    suspended: Boolean(bizRow.suspended),
    ownerEmail: String(bizRow.owner_email || ''),
    staffInviteCode: String(bizRow.staff_invite_code || ''),
    ownerAuth: (bizRow.owner_auth as OwnerAuthConfig | null) || null,
    settings,
    subscription,
    staff,
    customers,
    suppliers,
    products,
    stockMovements,
    sales,
    heldOrders,
    expenses,
    services,
    appointments,
    scanLogs,
    activityLogs,
    readNotificationIds: savedNotifications.filter((n) => n.read).map((n) => n.id),
    savedNotifications,
  };
}

export async function fetchBusinessesFromSupabase(ownerUserId?: string): Promise<{
  businesses: BusinessTenant[];
  platformPayments: PlatformPaymentRecord[];
  supportRequests: SupportRequest[];
}> {
  if (!supabase) return { businesses: [], platformPayments: [], supportRequests: [] };

  let query = supabase.from('businesses').select('*').order('created_at', { ascending: true });
  if (ownerUserId) {
    query = query.eq('owner_user_id', ownerUserId);
  }
  const { data: bizRows, error } = await query;
  if (error || !bizRows) {
    throw new Error(error?.message || 'Failed to load businesses.');
  }

  const businesses = await Promise.all(bizRows.map((r) => hydrateBusiness(r as Row)));
  const bizIds = businesses.map((b) => b.id);

  let platformPayments: PlatformPaymentRecord[] = [];
  let supportRequests: SupportRequest[] = [];

  if (!ownerUserId || bizIds.length > 0) {
    const payQuery = supabase
      .from('platform_payments')
      .select('*')
      .order('created_at', { ascending: false });
    const supQuery = supabase
      .from('support_requests')
      .select('*')
      .order('created_at', { ascending: false });

    const [payRes, supRes] = await Promise.all([
      ownerUserId ? payQuery.in('business_id', bizIds) : payQuery,
      ownerUserId ? supQuery.in('business_id', bizIds) : supQuery,
    ]);

    if (!payRes.error && Array.isArray(payRes.data)) {
      platformPayments = payRes.data.map((item) => {
        const r = item as Row;
        return {
          id: String(r.id),
          businessId: String(r.business_id),
          businessName: String(r.business_name || ''),
          planId: String(r.plan_id || ''),
          planName: String(r.plan_name || ''),
          amount: toNum(r.amount, 0),
          currency: r.currency ? String(r.currency) : undefined,
          reference: r.reference ? String(r.reference) : undefined,
          method: (r.method as PlatformPaymentRecord['method']) || 'Card',
          status: (r.status as PlatformPaymentRecord['status']) || 'paid',
          createdAt: String(r.created_at || new Date().toISOString()),
        };
      });
    }

    if (!supRes.error && Array.isArray(supRes.data)) {
      supportRequests = supRes.data.map((item) => {
        const r = item as Row;
        return {
          id: String(r.id),
          businessId: String(r.business_id),
          businessName: String(r.business_name || ''),
          subject: String(r.subject || ''),
          message: String(r.message || ''),
          status: (r.status as SupportRequest['status']) || 'open',
          createdAt: String(r.created_at || new Date().toISOString()),
        };
      });
    }
  }

  return { businesses, platformPayments, supportRequests };
}

// ---------------------------------------------------------------------------
// Push Business Tenant & Child Tables to Supabase (FK-safe + chunked)
// ---------------------------------------------------------------------------
export async function syncBusinessToSupabase(
  biz: BusinessTenant,
  ownerUserId: string
): Promise<void> {
  if (!supabase || !ownerUserId) return;

  const businessRow: Row = {
    id: biz.id,
    owner_user_id: ownerUserId,
    owner_email: biz.ownerEmail,
    staff_invite_code: biz.staffInviteCode,
    suspended: Boolean(biz.suspended),
    owner_auth: biz.ownerAuth || null,
    settings: biz.settings,
    subscription: biz.subscription,
    created_at: toTimestamp(biz.createdAt),
  };

  const { error: bizErr } = await supabase
    .from('businesses')
    .upsert(businessRow, { onConflict: 'id' });
  if (bizErr) {
    throw new Error(`businesses: ${bizErr.message}`);
  }

  const supplierIds = new Set(biz.suppliers.map((s) => s.id));
  const productIds = new Set(biz.products.map((p) => p.id));
  const customerIds = new Set(biz.customers.map((c) => c.id));
  const serviceIds = new Set(biz.services.map((s) => s.id));
  const staffIds = new Set(biz.staff.map((s) => s.id));
  const saleIds = new Set(biz.sales.map((s) => s.id));

  // Level 1: Independent tables
  await Promise.all([
    upsertInChunks(
      'suppliers',
      biz.suppliers.map((s) => ({
        id: s.id,
        business_id: biz.id,
        name: s.name,
        contact_name: s.contactName,
        phone: s.phone,
        email: s.email,
        address: s.address,
        notes: s.notes,
        created_at: toTimestamp(s.createdAt),
      }))
    ),
    upsertInChunks(
      'customers',
      biz.customers.map((c) => ({
        id: c.id,
        business_id: biz.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        company: c.company,
        address: c.address,
        city: c.city,
        credit_limit: c.creditLimit ?? null,
        notes: c.notes,
        created_at: toTimestamp(c.createdAt),
      }))
    ),
    upsertInChunks(
      'staff_members',
      biz.staff.slice(0, 200).map((m) => ({
        id: m.id,
        business_id: biz.id,
        name: m.name,
        role: m.role,
        phone: m.phone,
        email: m.email,
        branch: m.branch,
        active: m.active,
        permissions: m.permissions,
        session_version: m.sessionVersion || 1,
        last_active_at: m.lastActiveAt ? toTimestamp(m.lastActiveAt) : null,
        invite_token: m.inviteToken || null,
        one_time_password: m.oneTimePassword || null,
        otp_used: Boolean(m.otpUsed),
        must_set_passcode: Boolean(m.mustSetPasscode),
        pin: m.pin || null,
        created_at: toTimestamp(m.createdAt),
      }))
    ),
    upsertInChunks(
      'services',
      biz.services.map((s) => ({
        id: s.id,
        business_id: biz.id,
        name: s.name,
        category: s.category,
        duration_minutes: s.durationMinutes,
        price: s.price,
        cost: s.cost,
        active: s.active,
        description: s.description,
        created_at: toTimestamp(s.createdAt),
      }))
    ),
    upsertInChunks(
      'expenses',
      biz.expenses.map((e) => ({
        id: e.id,
        business_id: biz.id,
        date: toDateOnly(e.date) || new Date().toISOString().slice(0, 10),
        category: e.category,
        description: e.description,
        amount: e.amount,
        payment_method: e.paymentMethod,
        location: e.location,
        recurring: Boolean(e.recurring),
        recurring_interval: e.recurringInterval || null,
        receipt_data_url: e.receiptDataUrl || null,
        notes: e.notes,
        recorded_by_name: e.recordedByName || null,
        created_at: toTimestamp(e.createdAt),
      }))
    ),
    upsertInChunks(
      'held_orders',
      biz.heldOrders.map((h) => ({
        id: h.id,
        business_id: biz.id,
        label: h.label,
        customer_id: h.customerId || null,
        customer_name: h.customerName,
        items: h.items,
        discount: h.discount,
        tax_rate: h.taxRate,
        payment_method: h.paymentMethod,
        channel: h.channel,
        location: h.location,
        notes: h.notes,
        updated_at: toTimestamp(h.updatedAt),
      }))
    ),
    upsertInChunks(
      'activity_logs',
      (biz.activityLogs || []).slice(0, 150).map((a) => ({
        id: a.id,
        business_id: biz.id,
        type: a.type,
        message: a.message,
        actor_name: a.actorName,
        created_at: toTimestamp(a.createdAt),
      }))
    ),
    upsertInChunks(
      'notifications',
      (biz.savedNotifications || []).slice(0, 500).map((n) => ({
        id: n.id,
        business_id: biz.id,
        category: n.category,
        title: n.title,
        message: n.message,
        severity: n.severity,
        read: Boolean(n.read),
        target_section: n.targetSection || null,
        created_at: toTimestamp(n.createdAt),
      }))
    ),
  ]);

  // Level 2: Products & Sales
  await Promise.all([
    upsertInChunks(
      'products',
      biz.products.map((p) => ({
        id: p.id,
        business_id: biz.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode || '',
        batch_code: p.batchCode,
        expiry_date: toDateOnly(p.expiryDate),
        stock_qty: Math.max(0, Math.round(p.stockQty ?? 0)),
        low_stock_threshold: Math.max(0, Math.round(p.lowStockThreshold ?? 5)),
        location: p.location || 'Main Branch',
        supplier_id: p.supplierId && supplierIds.has(p.supplierId) ? p.supplierId : null,
        supplier_name: p.supplierName || '',
        image_data_url: p.imageDataUrl || null,
        category: p.category || 'General',
        subcategory: p.subcategory || '',
        unit_price: Math.max(0, p.unitPrice),
        unit_cost: Math.max(0, p.unitCost),
        active: p.active !== false,
        description: p.description || '',
        created_at: toTimestamp(p.createdAt),
      }))
    ),
    upsertInChunks(
      'sales',
      biz.sales.map((s) => ({
        id: s.id,
        business_id: biz.id,
        invoice_number: s.invoiceNumber,
        date: toDateOnly(s.date) || new Date().toISOString().slice(0, 10),
        customer_id: s.customerId || null,
        customer_name: s.customerName || 'Walk-in Customer',
        items: s.items,
        discount: s.discount,
        tax_rate: s.taxRate,
        subtotal: s.subtotal,
        tax_amount: s.taxAmount,
        total: s.total,
        total_cost: s.totalCost,
        amount_paid: s.amountPaid,
        payments: s.payments,
        status: s.status,
        payment_method: s.paymentMethod,
        channel: s.channel,
        location: s.location,
        notes: s.notes,
        refunded_at: s.refundedAt ? toTimestamp(s.refundedAt) : null,
        refund_reason: s.refundReason || null,
        recorded_by_id: s.recordedById || null,
        recorded_by_name: s.recordedByName || null,
        created_at: toTimestamp(s.createdAt),
        updated_at: toTimestamp(s.updatedAt),
      }))
    ),
  ]);

  // Level 3: Dependent audit/booking tables
  await Promise.all([
    upsertInChunks(
      'stock_movements',
      (biz.stockMovements || [])
        .filter((m) => productIds.has(m.productId))
        .slice(0, 500)
        .map((m) => ({
          id: m.id,
          business_id: biz.id,
          product_id: m.productId,
          product_name: m.productName,
          type: m.type,
          quantity_change: m.quantityChange,
          previous_qty: m.previousQty,
          new_qty: m.newQty,
          from_location: m.fromLocation || null,
          to_location: m.toLocation || null,
          reference: m.reference || null,
          note: m.note || null,
          recorded_by_name: m.recordedByName || null,
          created_at: toTimestamp(m.createdAt),
        }))
    ),
    upsertInChunks(
      'scan_logs',
      (biz.scanLogs || []).slice(0, 200).map((s) => ({
        id: s.id,
        business_id: biz.id,
        code: s.code,
        scanned_at: toTimestamp(s.scannedAt),
        source: s.source,
        matched_product_id:
          s.matchedProductId && productIds.has(s.matchedProductId) ? s.matchedProductId : null,
        matched_product_name: s.matchedProductName || null,
      }))
    ),
    upsertInChunks(
      'appointments',
      (biz.appointments || []).map((a) => ({
        id: a.id,
        business_id: biz.id,
        service_id: a.serviceId && serviceIds.has(a.serviceId) ? a.serviceId : null,
        service_name: a.serviceName,
        price: a.price,
        customer_id: a.customerId && customerIds.has(a.customerId) ? a.customerId : null,
        customer_name: a.customerName,
        customer_phone: a.customerPhone || null,
        staff_id: a.staffId && staffIds.has(a.staffId) ? a.staffId : null,
        staff_name: a.staffName || null,
        location: a.location,
        date: toDateOnly(a.date) || new Date().toISOString().slice(0, 10),
        time: a.time,
        duration_minutes: a.durationMinutes,
        status: a.status,
        notes: a.notes,
        sale_id: a.saleId && saleIds.has(a.saleId) ? a.saleId : null,
        created_at: toTimestamp(a.createdAt),
        updated_at: toTimestamp(a.updatedAt),
      }))
    ),
  ]);

  // Reconcile deletions safely (notifications are intentionally NEVER deleted)
  await Promise.all([
    deleteRemovedRows('held_orders', biz.id, new Set(biz.heldOrders.map((h) => h.id)), {
      allowDeleteAll: true,
    }),
    deleteRemovedRows('staff_members', biz.id, staffIds, { allowDeleteAll: true }),
    deleteRemovedRows('customers', biz.id, customerIds),
    deleteRemovedRows('suppliers', biz.id, supplierIds),
    deleteRemovedRows('products', biz.id, productIds),
    deleteRemovedRows('sales', biz.id, saleIds),
    deleteRemovedRows('expenses', biz.id, new Set(biz.expenses.map((e) => e.id))),
    deleteRemovedRows('services', biz.id, serviceIds),
    deleteRemovedRows('appointments', biz.id, new Set(biz.appointments.map((a) => a.id))),
  ]);
}

export async function syncPlatformPaymentsAndSupport(
  store: BusinessPilotStore,
  allowedBusinessIds?: Set<string>
): Promise<void> {
  if (!supabase) return;
  const payments = allowedBusinessIds
    ? store.platformPayments.filter((p) => allowedBusinessIds.has(p.businessId))
    : store.platformPayments;
  const supports = allowedBusinessIds
    ? store.supportRequests.filter((s) => allowedBusinessIds.has(s.businessId))
    : store.supportRequests;

  await Promise.all([
    upsertInChunks(
      'platform_payments',
      payments.map((p) => ({
        id: p.id,
        business_id: p.businessId,
        business_name: p.businessName,
        plan_id: p.planId,
        plan_name: p.planName,
        amount: p.amount,
        currency: p.currency || 'USD',
        reference: p.reference || null,
        method: p.method,
        status: p.status,
        created_at: toTimestamp(p.createdAt),
      }))
    ),
    upsertInChunks(
      'support_requests',
      supports.map((s) => ({
        id: s.id,
        business_id: s.businessId,
        business_name: s.businessName,
        subject: s.subject,
        message: s.message,
        status: s.status,
        created_at: toTimestamp(s.createdAt),
      }))
    ),
  ]);
}

export async function syncPlatformAdminCatalog(store: BusinessPilotStore): Promise<void> {
  if (!supabase) return;
  await Promise.all([
    upsertInChunks('platform_plans', store.plans.map(mapPlanToRow)),
    supabase
      .from('platform_settings')
      .upsert(mapPlatformSettingsToRow(store.platformSettings), { onConflict: 'id' }),
  ]);
}

export function subscribeToBusinessRealtime(
  businessId: string,
  onChange: () => void
): () => void {
  if (!supabase || !businessId) return () => {};
  const channel = supabase
    .channel(`bp-biz-${businessId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'products',
        filter: `business_id=eq.${businessId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'sales',
        filter: `business_id=eq.${businessId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `business_id=eq.${businessId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
