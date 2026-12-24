export type SaleStatus = 'paid' | 'partial' | 'unpaid' | 'credit' | 'pending' | 'overdue' | 'refunded';

export type PaymentMethod =
  | 'Card'
  | 'Bank Transfer'
  | 'Cash'
  | 'POS'
  | 'Mobile Money'
  | 'Invoice'
  | 'Credit';

export type SalesChannel =
  | 'Direct'
  | 'Online Store'
  | 'WhatsApp / Social'
  | 'Referral'
  | 'Walk-in';

export type CurrencyCode = 'USD' | 'NGN' | 'EUR' | 'GBP' | 'CAD' | 'GHS' | 'KES' | 'ZAR';

export type BusinessCategory =
  | 'Retail Shop'
  | 'Supermarket'
  | 'Restaurant'
  | 'Salon & Barbershop'
  | 'Fashion'
  | 'Electronics'
  | 'Pharmacy'
  | 'Repair Business'
  | 'Freelancer'
  | 'Service Provider'
  | 'Agency'
  | 'Other';

export type BillingMethod = 'Card' | 'Bank Transfer' | 'Mobile Money';

export type ThemeMode = 'light' | 'dark';

export type NavSection =
  | 'overview'
  | 'sales'
  | 'scanner'
  | 'products'
  | 'customers'
  | 'expenses'
  | 'appointments'
  | 'reports'
  | 'notifications'
  | 'billing'
  | 'admin'
  | 'platform'
  | 'settings';

export type StaffRole =
  | 'Owner'
  | 'Admin'
  | 'Manager'
  | 'Cashier'
  | 'Inventory Manager'
  | 'Accountant'
  | 'Sales Rep'
  | 'Custom';

export type PermissionKey =
  | 'pos'
  | 'products'
  | 'customers'
  | 'expenses'
  | 'appointments'
  | 'reports'
  | 'refunds'
  | 'viewCostProfit'
  | 'settings'
  | 'employees';

export interface SecretCredential {
  salt: string;
  hash: string;
}

export interface OwnerAuthConfig {
  ownerName: string;
  email?: string;
  credential: SecretCredential;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  phone: string;
  email: string;
  branch: string;
  active: boolean;
  permissions: PermissionKey[];
  sessionVersion: number;
  lastActiveAt?: string;
  inviteToken?: string;
  oneTimePassword?: SecretCredential;
  otpUsed?: boolean;
  mustSetPasscode?: boolean;
  pin?: SecretCredential;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface SaleLineItem {
  id: string;
  productId?: string;
  batchCode?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  date: string; // YYYY-MM-DD
  customerId: string;
  customerName: string;
  items: SaleLineItem[];
  discount: number; // absolute currency value
  taxRate: number; // percentage e.g. 7.5
  subtotal: number;
  taxAmount: number;
  total: number;
  totalCost: number;
  amountPaid: number;
  payments: PaymentRecord[];
  status: SaleStatus;
  paymentMethod: PaymentMethod;
  channel: SalesChannel;
  location: string;
  notes: string;
  refundedAt?: string;
  refundReason?: string;
  recordedById?: string;
  recordedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface HeldOrder {
  id: string;
  label: string;
  customerName: string;
  customerId?: string;
  items: SaleLineItem[];
  discount: number;
  taxRate: number;
  paymentMethod: PaymentMethod;
  channel: SalesChannel;
  location: string;
  notes: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  address: string;
  city: string;
  creditLimit?: number;
  notes: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  batchCode: string;
  expiryDate?: string;
  stockQty?: number;
  lowStockThreshold?: number;
  location?: string;
  supplierId?: string;
  supplierName?: string;
  imageDataUrl?: string;
  category: string;
  subcategory?: string;
  unitPrice: number;
  unitCost: number;
  active: boolean;
  description: string;
  createdAt: string;
}

export type StockMovementType =
  | 'sale'
  | 'refund'
  | 'adjustment'
  | 'restock'
  | 'transfer'
  | 'initial';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  quantityChange: number; // positive or negative
  previousQty: number;
  newQty: number;
  fromLocation?: string;
  toLocation?: string;
  reference?: string;
  note?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  category: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  location: string;
  recurring: boolean;
  recurringInterval?: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  receiptDataUrl?: string;
  notes: string;
  recordedByName?: string;
  createdAt: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  durationMinutes: number;
  price: number;
  cost: number;
  active: boolean;
  description: string;
  createdAt: string;
}

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface Appointment {
  id: string;
  serviceId?: string;
  serviceName: string;
  price: number;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  staffId?: string;
  staffName?: string;
  location: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  status: AppointmentStatus;
  notes: string;
  saleId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScanLogEntry {
  id: string;
  code: string;
  scannedAt: string; // ISO
  source: 'camera' | 'manual';
  matchedProductId?: string;
  matchedProductName?: string;
}

export interface ActivityLogEntry {
  id: string;
  type:
    | 'sale'
    | 'refund'
    | 'payment'
    | 'product'
    | 'stock'
    | 'customer'
    | 'expense'
    | 'appointment'
    | 'staff'
    | 'subscription'
    | 'business'
    | 'security';
  message: string;
  actorName: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  category:
    | 'low_stock'
    | 'expiring'
    | 'payment'
    | 'transaction'
    | 'appointment'
    | 'employee'
    | 'subscription'
    | 'system';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'danger';
  read: boolean;
  createdAt: string;
  targetSection?: NavSection;
}

export interface ReminderSettings {
  enabled: boolean;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  time: string; // HH:mm
  email?: string;
}

export interface BusinessSubscription {
  planId: string;
  billingMethod?: BillingMethod;
  status: 'active' | 'expiring' | 'expired' | 'suspended';
  startedAt: string;
  expiresAt?: string;
}

export interface BusinessSettings {
  businessName: string;
  tagline?: string;
  category: BusinessCategory;
  logoDataUrl?: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  currency: CurrencyCode;
  defaultTaxRate: number;
  monthlyGoal: number;
  invoicePrefix: string;
  receiptFooter: string;
  locations: string[];
  defaultLocation: string;
  reminders: ReminderSettings;
  lockStaffDeleteGoods?: boolean;
  hideGainRevenueForStaff?: boolean;
  printingEnabled?: boolean;
}

export interface BusinessTenant {
  id: string;
  createdAt: string;
  suspended: boolean;
  ownerEmail: string;
  staffInviteCode: string;
  sales: Sale[];
  customers: Customer[];
  products: Product[];
  suppliers: Supplier[];
  stockMovements: StockMovement[];
  expenses: Expense[];
  services: ServiceItem[];
  appointments: Appointment[];
  scanLogs: ScanLogEntry[];
  staff: StaffMember[];
  heldOrders: HeldOrder[];
  activityLogs: ActivityLogEntry[];
  readNotificationIds: string[];
  savedNotifications?: NotificationItem[];
  ownerAuth: OwnerAuthConfig | null;
  settings: BusinessSettings;
  subscription: BusinessSubscription;
}

export interface PlanDefinition {
  id: string;
  name: string;
  priceMonthly: number;
  audience: string;
  recordLimit: number | null; // null = unlimited
  maxLocations: number | null;
  maxStaff: number | null;
  weeklyReminders: boolean;
  bulkUpload: boolean;
  dailyDigest: boolean;
  appointmentsEnabled: boolean;
  features: string[];
  recommended?: boolean;
  active: boolean;
}

export interface PlatformPaymentRecord {
  id: string;
  businessId: string;
  businessName: string;
  planId: string;
  planName: string;
  amount: number;
  currency?: string;
  reference?: string;
  method: BillingMethod;
  status: 'paid' | 'pending' | 'failed';
  createdAt: string;
}

export interface SupportRequest {
  id: string;
  businessId: string;
  businessName: string;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export type PaystackCurrency = 'NGN' | 'USD' | 'GHS' | 'ZAR' | 'KES';

export interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  announcement: string;
  paystackEnabled?: boolean;
  paystackPublicKey?: string;
  paystackCurrency?: PaystackCurrency;
  paystackExchangeRate?: number;
}

export interface PlatformUserAccount {
  id: string;
  name: string;
  email: string;
  password: SecretCredential;
  passcode?: SecretCredential;
  createdAt: string;
  suspended?: boolean;
}

export interface BusinessPilotStore {
  version: number;
  activeBusinessId: string;
  theme: ThemeMode;
  businesses: BusinessTenant[];
  plans: PlanDefinition[];
  platformPayments: PlatformPaymentRecord[];
  supportRequests: SupportRequest[];
  platformSettings: PlatformSettings;
  platformAuth: OwnerAuthConfig | null;
  users: PlatformUserAccount[];
  currentUserId: string | null;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
