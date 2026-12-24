import type {
  BusinessPilotStore,
  BusinessSettings,
  BusinessTenant,
  PermissionKey,
  PlatformSettings,
  StaffRole,
} from '../types';
import { generateSecureToken } from '../utils/crypto';
import { INITIAL_DEFAULT_PLANS } from './plans';

export const MAX_STAFF_PER_BUSINESS = 200;

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, PermissionKey[]> = {
  Owner: [
    'pos',
    'products',
    'customers',
    'expenses',
    'appointments',
    'reports',
    'refunds',
    'viewCostProfit',
    'settings',
    'employees',
  ],
  Admin: [
    'pos',
    'products',
    'customers',
    'expenses',
    'appointments',
    'reports',
    'refunds',
    'viewCostProfit',
  ],
  Manager: [
    'pos',
    'products',
    'customers',
    'expenses',
    'appointments',
    'reports',
    'refunds',
    'viewCostProfit',
  ],
  Cashier: ['pos', 'customers', 'appointments'],
  'Inventory Manager': ['products', 'reports'],
  Accountant: ['expenses', 'reports', 'customers', 'viewCostProfit'],
  'Sales Rep': ['pos', 'customers', 'appointments'],
  Custom: ['pos'],
};

export const ALL_PERMISSIONS: { key: PermissionKey; label: string }[] = [
  { key: 'pos', label: 'POS & Sales' },
  { key: 'products', label: 'Inventory & Products' },
  { key: 'customers', label: 'Customers & Credit' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'appointments', label: 'Services & Bookings' },
  { key: 'reports', label: 'Reports & Exports' },
  { key: 'refunds', label: 'Refunds & Returns' },
  { key: 'viewCostProfit', label: 'View Cost & Profit' },
];

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'BusinessPilot',
  tagline: 'Run Your Business. Control Everything.',
  category: 'Retail Shop',
  email: '',
  phone: '',
  address: '',
  website: '',
  currency: 'USD',
  defaultTaxRate: 0,
  monthlyGoal: 0,
  invoicePrefix: 'BP',
  receiptFooter: 'Thank you for your business.',
  locations: ['Main Branch'],
  defaultLocation: 'Main Branch',
  reminders: {
    enabled: false,
    dayOfWeek: 'Monday',
    time: '09:00',
    email: '',
  },
  lockStaffDeleteGoods: true,
  hideGainRevenueForStaff: true,
  printingEnabled: true,
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'BusinessPilot',
  supportEmail: '',
  maintenanceMode: false,
  allowNewSignups: true,
  announcement: '',
  paystackEnabled: false,
  paystackPublicKey: '',
  paystackCurrency: 'NGN',
  paystackExchangeRate: 1600,
};

export function createEmptyBusiness(
  overrides: Partial<Pick<BusinessTenant, 'id' | 'ownerEmail'>> & {
    settings?: Partial<BusinessSettings>;
  } = {}
): BusinessTenant {
  const today = new Date().toISOString().slice(0, 10);
  const mergedSettings: BusinessSettings = {
    ...DEFAULT_SETTINGS,
    ...(overrides.settings || {}),
    locations:
      overrides.settings?.locations && overrides.settings.locations.length > 0
        ? overrides.settings.locations
        : [...DEFAULT_SETTINGS.locations],
    reminders: {
      ...DEFAULT_SETTINGS.reminders,
      ...(overrides.settings?.reminders || {}),
    },
  };
  return {
    id: overrides.id || `biz_${Date.now().toString(36)}_${generateSecureToken(4)}`,
    createdAt: today,
    suspended: false,
    ownerEmail: overrides.ownerEmail || '',
    staffInviteCode: generateSecureToken(8),
    sales: [],
    customers: [],
    products: [],
    suppliers: [],
    stockMovements: [],
    expenses: [],
    services: [],
    appointments: [],
    scanLogs: [],
    staff: [],
    heldOrders: [],
    activityLogs: [],
    readNotificationIds: [],
    ownerAuth: null,
    settings: mergedSettings,
    subscription: {
      planId: 'free',
      status: 'active',
      startedAt: today,
    },
  };
}

export function createEmptyStore(): BusinessPilotStore {
  const firstBusiness = createEmptyBusiness({ id: 'biz_primary' });
  return {
    version: 2,
    activeBusinessId: firstBusiness.id,
    theme: 'light',
    businesses: [firstBusiness],
    plans: INITIAL_DEFAULT_PLANS.map((p) => ({ ...p, features: [...p.features] })),
    platformPayments: [],
    supportRequests: [],
    platformSettings: { ...DEFAULT_PLATFORM_SETTINGS },
    platformAuth: null,
    users: [],
    currentUserId: null,
  };
}
