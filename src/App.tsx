import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CreditCard,
  Home,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  ReceiptText,
  ScanBarcode,
  Settings,
  ShieldCheck,
  ShieldEllipsis,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useBusinessData } from './hooks/useBusinessData';
import type { SaleInput } from './hooks/useBusinessData';
import type {
  BillingMethod,
  BusinessCategory,
  CurrencyCode,
  Customer,
  NavSection,
  PlatformUserAccount,
  Product,
  Sale,
  SaleLineItem,
  SecretCredential,
  StaffMember,
  ToastMessage,
} from './types';
import { verifySaltedHash } from './utils/crypto';
import { CURRENCY_OPTIONS, generateId } from './utils/format';
import { AuthGate } from './components/AuthGate';
import { StaffJoinGate } from './components/StaffJoinGate';
import type { StaffInviteContext } from './components/StaffJoinGate';
import { SecretInput } from './components/SecretInput';
import { OverviewView } from './components/OverviewView';
import { SalesView } from './components/SalesView';
import { BatchScannerView } from './components/BatchScannerView';
import { CustomersView } from './components/CustomersView';
import { ProductsView } from './components/ProductsView';
import { ExpensesView } from './components/ExpensesView';
import { AppointmentsView } from './components/AppointmentsView';
import { ReportsView } from './components/ReportsView';
import { NotificationsView } from './components/NotificationsView';
import { BillingView } from './components/BillingView';
import { OwnerAdminView } from './components/OwnerAdminView';
import { PlatformAdminView } from './components/PlatformAdminView';
import { SettingsView } from './components/SettingsView';
import { SaleModal } from './components/SaleModal';
import { MultiStockRecordModal } from './components/MultiStockRecordModal';
import { ReceiptModal } from './components/ReceiptModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ToastStack } from './components/ToastStack';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GlobalProductSearch } from './components/GlobalProductSearch';

import { isSupabaseConfigured, supabase } from './lib/supabase';

const URL_TOKEN_PATTERN = /^[a-zA-Z0-9_-]+$/;
const SESSION_STORAGE_KEY = 'businesspilot_active_session_v1';

type SavedSession =
  | { mode: 'owner'; userId: string }
  | { mode: 'staff'; businessId: string; staffId: string; sessionVersion: number };

function readSavedSession(): SavedSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (
      parsed.mode === 'owner' &&
      typeof parsed.userId === 'string' &&
      parsed.userId.trim().length > 0
    ) {
      return { mode: 'owner', userId: parsed.userId };
    }
    if (
      parsed.mode === 'staff' &&
      typeof parsed.businessId === 'string' &&
      parsed.businessId.trim().length > 0 &&
      typeof parsed.staffId === 'string' &&
      parsed.staffId.trim().length > 0 &&
      typeof parsed.sessionVersion === 'number'
    ) {
      return {
        mode: 'staff',
        businessId: parsed.businessId,
        staffId: parsed.staffId,
        sessionVersion: parsed.sessionVersion,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedSession(session: SavedSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function clearSavedSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}

function readInviteFromUrl(): StaffInviteContext | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const businessCode = params.get('business')?.trim() || '';
  const staffToken = params.get('staff')?.trim() || undefined;
  if (!businessCode || !URL_TOKEN_PATTERN.test(businessCode)) return null;
  if (staffToken && !URL_TOKEN_PATTERN.test(staffToken)) return null;
  return { businessCode, staffToken };
}

function readPlatformModeFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const normalizedPath = window.location.pathname.replace(/\/+$/, '');
  return normalizedPath === '/platform/admin';
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'overview', label: 'Home', icon: Home },
  { id: 'sales', label: 'Sales & POS', icon: ReceiptText },
  { id: 'scanner', label: 'Batch Scanner', icon: ScanBarcode },
  { id: 'products', label: 'Inventory', icon: Package },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'appointments', label: 'Services & Bookings', icon: CalendarDays },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'billing', label: 'Plans & Billing', icon: CreditCard },
  { id: 'admin', label: 'Owner & Staff', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const BUSINESS_CATEGORIES: BusinessCategory[] = [
  'Retail Shop',
  'Supermarket',
  'Restaurant',
  'Salon & Barbershop',
  'Fashion',
  'Electronics',
  'Pharmacy',
  'Repair Business',
  'Freelancer',
  'Service Provider',
  'Agency',
  'Other',
];

type PendingConfirm =
  | { kind: 'deleteSale'; sale: Sale }
  | { kind: 'deleteCustomer'; customer: Customer }
  | { kind: 'deleteProduct'; product: Product }
  | { kind: 'removeStaff'; member: StaffMember }
  | { kind: 'clearAll' }
  | null;

export default function App() {
  const {
    store,
    data,
    plans,
    currentPlan,
    usageCount,
    remainingQuota,
    notifications,
    toggleTheme,
    switchBusiness,
    createBusiness,
    registerUser,
    ensureUserRecord,
    setUserPasscode,
    setCurrentUser,
    saveSale,
    recordSalePayment,
    refundSale,
    updateSaleStatus,
    updateSaleSeller,
    deleteSale,
    saveCustomer,
    deleteCustomer,
    saveSupplier,
    deleteSupplier,
    saveProduct,
    adjustProductStock,
    addProductsBulk,
    deleteProduct,
    toggleProductActive,
    saveExpense,
    deleteExpense,
    saveService,
    deleteService,
    saveAppointment,
    updateAppointmentStatus,
    deleteAppointment,
    addScanLog,
    clearScanLogs,
    updateSettings,
    selectPlan,
    setOwnerAuth,
    saveStaff,
    regenerateBusinessInviteCode,
    resetStaffInvite,
    completeStaffInviteLogin,
    toggleStaffActive,
    revokeStaffSessions,
    removeStaff,
    saveHeldOrder,
    deleteHeldOrder,
    markNotificationRead,
    markAllNotificationsRead,
    setPlatformAuth,
    savePlan,
    deletePlan,
    toggleBusinessSuspended,
    updateBusinessSubscriptionAdmin,
    updatePlatformSettings,
    submitSupportRequest,
    updateSupportRequestStatus,
    clearAllData,
    importBackup,
    connectSupabaseOwner,
    disconnectSupabaseSession,
    hydrateFromSupabase,
    supabaseUserEmail,
  } = useBusinessData();

  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Persistent non-secret auth session state (never stores plaintext passwords, passcodes, or tokens)
  const [inviteContext, setInviteContext] = useState<StaffInviteContext | null>(() =>
    readInviteFromUrl()
  );
  const [showStaffGate, setShowStaffGate] = useState<boolean>(() =>
    Boolean(readInviteFromUrl())
  );
  const [restoredSession] = useState<SavedSession | null>(() => {
    if (readPlatformModeFromUrl() || readInviteFromUrl()) return null;
    return readSavedSession();
  });
  const [authMode, setAuthMode] = useState<'none' | 'owner' | 'staff' | 'platform'>(() => {
    if (readPlatformModeFromUrl()) return 'platform';
    if (readInviteFromUrl()) return 'none';
    return restoredSession ? restoredSession.mode : 'none';
  });
  const [sessionUserId, setSessionUserId] = useState<string | null>(() =>
    restoredSession?.mode === 'owner' ? restoredSession.userId : null
  );
  const [staffSession, setStaffSession] = useState<{
    businessId: string;
    staffId: string;
    sessionVersion: number;
  } | null>(() =>
    restoredSession?.mode === 'staff'
      ? {
          businessId: restoredSession.businessId,
          staffId: restoredSession.staffId,
          sessionVersion: restoredSession.sessionVersion,
        }
      : null
  );

  // Separate session-only locks for Owner Admin and Platform Admin
  const [ownerUnlocked, setOwnerUnlocked] = useState(false);
  const [platformUnlocked, setPlatformUnlocked] = useState(false);

  // Create business modal
  const [createBizOpen, setCreateBizOpen] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newBizCategory, setNewBizCategory] = useState<BusinessCategory>('Retail Shop');
  const [newBizCurrency, setNewBizCurrency] = useState<CurrencyCode>('USD');

  // Active staff member ringing up sales on this device
  const [activeStaffId, setActiveStaffId] = useState<string | null>(() =>
    restoredSession?.mode === 'staff' ? restoredSession.staffId : null
  );
  const [staffSwitchOpen, setStaffSwitchOpen] = useState(false);
  const [pinPromptMember, setPinPromptMember] = useState<StaffMember | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // POS, Record Goods & Receipt modals
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [saleDefaultCustomer, setSaleDefaultCustomer] = useState<Customer | null>(null);
  const [saleDefaultProduct, setSaleDefaultProduct] = useState<Product | null>(null);
  const [saleDefaultItems, setSaleDefaultItems] = useState<SaleLineItem[] | null>(null);
  const [receiptSaleId, setReceiptSaleId] = useState<string | null>(null);
  const [initialBatchCode, setInitialBatchCode] = useState<string | null>(null);
  const [scannerInitialMode, setScannerInitialMode] = useState<'record' | 'sell'>('sell');

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const currentUser = useMemo(
    () =>
      authMode === 'owner' && sessionUserId
        ? store.users.find((u) => u.id === sessionUserId) ?? null
        : null,
    [authMode, sessionUserId, store.users]
  );

  const ownerBusinesses = useMemo(() => {
    if (authMode === 'staff' && staffSession) {
      return store.businesses.filter((b) => b.id === staffSession.businessId);
    }
    const ownerEmail = (currentUser?.email || supabaseUserEmail || '').trim().toLowerCase();
    if (!ownerEmail) return [];
    return store.businesses.filter(
      (b) => (b.ownerEmail || '').trim().toLowerCase() === ownerEmail
    );
  }, [authMode, staffSession, currentUser, supabaseUserEmail, store.businesses]);

  const activeStaff =
    authMode === 'staff' && staffSession
      ? data.staff.find((s) => s.id === staffSession.staffId && s.active) ?? null
      : data.staff.find((s) => s.id === activeStaffId && s.active) ?? null;
  const activeActorName =
    activeStaff?.name || currentUser?.name || data.ownerAuth?.ownerName || 'Owner';

  const staffDeleteLocked = data.settings.lockStaffDeleteGoods !== false;
  const canStaffDelete = authMode === 'owner' || !staffDeleteLocked;
  const canSeeGain = authMode === 'owner' || data.settings.hideGainRevenueForStaff === false;

  const STAFF_BLOCKED_SECTIONS: NavSection[] = useMemo(
    () => ['settings', 'billing', 'admin', 'platform'],
    []
  );

  const visibleNavItems = useMemo(
    () =>
      authMode === 'staff'
        ? NAV_ITEMS.filter((i) => !STAFF_BLOCKED_SECTIONS.includes(i.id))
        : NAV_ITEMS,
    [authMode, STAFF_BLOCKED_SECTIONS]
  );

  const visibleNotifications = useMemo(
    () =>
      authMode === 'staff'
        ? notifications.filter(
            (n) =>
              n.category !== 'subscription' &&
              (!n.targetSection || !STAFF_BLOCKED_SECTIONS.includes(n.targetSection))
          )
        : notifications,
    [authMode, notifications, STAFF_BLOCKED_SECTIONS]
  );

  const visibleUnreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const receiptSale = receiptSaleId
    ? data.sales.find((s) => s.id === receiptSaleId) ?? null
    : null;
  const receiptCustomer = receiptSale
    ? data.customers.find((c) => c.id === receiptSale.customerId) ?? null
    : null;

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearUrlInviteParams = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const normalizedPath = url.pathname.replace(/\/+$/, '');
    let changed = false;
    if (normalizedPath === '/platform/admin') {
      url.pathname = '/';
      changed = true;
    }
    if (
      url.searchParams.has('business') ||
      url.searchParams.has('staff') ||
      url.searchParams.has('platform')
    ) {
      url.searchParams.delete('business');
      url.searchParams.delete('staff');
      url.searchParams.delete('platform');
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  // Keep /platform/admin route in sync with browser navigation
  useEffect(() => {
    const onPopState = () => {
      if (readPlatformModeFromUrl()) {
        setAuthMode('platform');
      } else if (authMode === 'platform') {
        setPlatformUnlocked(false);
        setAuthMode('none');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [authMode]);

  const handleSignOut = useCallback(
    (reason?: string) => {
      clearSavedSession();
      if (authMode !== 'staff') {
        void disconnectSupabaseSession();
      }
      setAuthMode('none');
      setSessionUserId(null);
      setStaffSession(null);
      setCurrentUser(null);
      setOwnerUnlocked(false);
      setPlatformUnlocked(false);
      setActiveStaffId(null);
      setReceiptSaleId(null);
      setSection('overview');
      setShowStaffGate(false);
      setInviteContext(null);
      clearUrlInviteParams();
      if (reason) pushToast('info', reason);
    },
    [authMode, disconnectSupabaseSession, setCurrentUser, clearUrlInviteParams, pushToast]
  );

  // Keep restored owner session valid (wait for Supabase session check if local user list was cleared)
  useEffect(() => {
    if (authMode !== 'owner' || !sessionUserId) return;
    if (store.users.some((u) => u.id === sessionUserId)) return;
    if (!isSupabaseConfigured || !supabase) {
      handleSignOut();
      return;
    }
    let cancelled = false;
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      if (cancelled) return;
      if (!sessionData.session?.user?.id) {
        handleSignOut();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authMode, sessionUserId, store.users, handleSignOut]);

  // Enforce live staff session validity (revoke, suspend, or remove logs staff out immediately)
  useEffect(() => {
    if (authMode !== 'staff' || !staffSession) return;
    const biz = store.businesses.find((b) => b.id === staffSession.businessId);
    const member = biz?.staff.find((s) => s.id === staffSession.staffId);
    if (
      !biz ||
      biz.suspended ||
      !member ||
      !member.active ||
      (member.sessionVersion || 1) !== staffSession.sessionVersion
    ) {
      handleSignOut('Your staff session has ended. Contact the business owner if needed.');
      return;
    }
    if (store.activeBusinessId !== staffSession.businessId) {
      switchBusiness(staffSession.businessId);
    }
  }, [authMode, staffSession, store.businesses, store.activeBusinessId, switchBusiness, handleSignOut]);

  const handleOwnerLoginSuccess = (
    user: PlatformUserAccount,
    supabaseMeta?: { authUserId: string; passcode?: SecretCredential }
  ) => {
    ensureUserRecord(user);
    writeSavedSession({ mode: 'owner', userId: user.id });
    setSessionUserId(user.id);
    setCurrentUser(user.id);
    setAuthMode('owner');
    setStaffSession(null);
    setActiveStaffId(null);
    setOwnerUnlocked(false);
    setShowStaffGate(false);
    setInviteContext(null);
    clearUrlInviteParams();
    const userBiz = store.businesses.find(
      (b) => (b.ownerEmail || '').trim().toLowerCase() === user.email.trim().toLowerCase()
    );
    if (userBiz) switchBusiness(userBiz.id);
    if (supabaseMeta?.authUserId) {
      void connectSupabaseOwner({
        authUserId: supabaseMeta.authUserId,
        name: user.name,
        email: user.email,
        passcode: supabaseMeta.passcode || user.passcode,
      });
    }
    setSection('overview');
    pushToast('success', `Signed in as ${user.name}.`);
  };

  const handleOwnerRegister = (input: {
    name: string;
    businessName: string;
    email: string;
    password: SecretCredential;
    passcode: SecretCredential;
    supabaseAuthUserId?: string;
  }) => {
    const res = registerUser({
      ...input,
      isolateToNewOwner: Boolean(input.supabaseAuthUserId),
    });
    if (res.ok && res.user) {
      writeSavedSession({ mode: 'owner', userId: res.user.id });
      setSessionUserId(res.user.id);
      setAuthMode('owner');
      setStaffSession(null);
      setActiveStaffId(null);
      setOwnerUnlocked(false);
      setShowStaffGate(false);
      setInviteContext(null);
      clearUrlInviteParams();
      if (input.supabaseAuthUserId) {
        void connectSupabaseOwner({
          authUserId: input.supabaseAuthUserId,
          name: res.user.name,
          email: res.user.email,
          passcode: input.passcode,
          isNewSignup: true,
          newBusiness: res.business,
        });
      }
      setSection('overview');
      pushToast('success', `Welcome, ${res.user.name}! Your business is ready.`);
    }
    return res;
  };

  const handleStaffLoginComplete = (
    businessId: string,
    member: StaffMember,
    options: { usedOtp?: boolean; newPin?: SecretCredential }
  ) => {
    const sessionVersion = member.sessionVersion || 1;
    completeStaffInviteLogin(businessId, member.id, options);
    writeSavedSession({
      mode: 'staff',
      businessId,
      staffId: member.id,
      sessionVersion,
    });
    setStaffSession({
      businessId,
      staffId: member.id,
      sessionVersion,
    });
    setSessionUserId(null);
    setActiveStaffId(member.id);
    setOwnerUnlocked(false);
    setPlatformUnlocked(false);
    setAuthMode('staff');
    setSection('overview');
    pushToast('success', `Signed in as ${member.name} (${member.role}).`);
  };

  const handleNavigate = (next: NavSection) => {
    if (authMode === 'staff' && STAFF_BLOCKED_SECTIONS.includes(next)) {
      pushToast('info', 'Only the business owner can access that section.');
      return;
    }
    setSection(next);
    setMobileMenuOpen(false);
  };

  const openNewSale = (opts?: {
    customer?: Customer | null;
    product?: Product | null;
    items?: SaleLineItem[] | null;
  }) => {
    if (data.suspended) {
      pushToast('error', 'This business account is currently suspended.');
      return;
    }
    setEditingSale(null);
    setSaleDefaultCustomer(opts?.customer ?? null);
    setSaleDefaultProduct(opts?.product ?? null);
    setSaleDefaultItems(opts?.items ?? null);
    setSaleModalOpen(true);
  };

  const openEditSale = (sale: Sale) => {
    setEditingSale(sale);
    setSaleDefaultCustomer(null);
    setSaleDefaultProduct(null);
    setSaleDefaultItems(null);
    setSaleModalOpen(true);
  };

  const handleSaveSale = (input: SaleInput) => {
    const result = saveSale(input);
    if (result.ok) {
      pushToast(
        'success',
        input.id ? `Updated ${input.invoiceNumber || 'sale'}.` : 'Sale recorded.'
      );
      if (!input.id && result.sale) {
        setReceiptSaleId(result.sale.id);
      }
    } else if (result.error) {
      pushToast('error', result.error);
    }
    return result;
  };

  const handleMarkPaid = (sale: Sale) => {
    updateSaleStatus(sale.id, 'paid', activeActorName);
    pushToast('success', `${sale.invoiceNumber} marked as paid.`);
  };

  const handleSelectPlan = (
    planId: string,
    billingMethod?: BillingMethod,
    meta?: { reference?: string; amount?: number; currency?: string }
  ) => {
    const chosen = plans.find((p) => p.id === planId);
    selectPlan(planId, billingMethod, meta);
    pushToast(
      'success',
      chosen && chosen.priceMonthly === 0
        ? `Switched to ${chosen.name} plan.`
        : meta?.reference
        ? `Payment verified (${meta.reference}) — upgraded to ${chosen?.name || planId}.`
        : `Plan updated to ${chosen?.name || planId}${billingMethod ? ` (${billingMethod})` : ''}.`
    );
  };

  const handleCreateProductFromScan = (code: string) => {
    setInitialBatchCode(code);
    handleNavigate('products');
  };

  const handlePrintLatestReceipt = () => {
    const sorted = [...data.sales].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    if (sorted.length === 0) {
      pushToast('info', 'No sales recorded yet. Record a sale first to print a receipt.');
      return;
    }
    setReceiptSaleId(sorted[0].id);
  };

  const handleRecordScannedToStock = (
    entries: { productId: string; quantity: number; unitPrice: number }[]
  ) => {
    let totalUnits = 0;
    for (const entry of entries) {
      if (entry.quantity <= 0) continue;
      adjustProductStock({
        productId: entry.productId,
        type: 'restock',
        quantityChange: entry.quantity,
        newUnitPrice: entry.unitPrice,
        note: 'Recorded via scanner',
        actorName: activeActorName,
      });
      totalUnits += entry.quantity;
    }
    pushToast(
      'success',
      `Updated stock (+${totalUnits} unit${totalUnits === 1 ? '' : 's'}) and prices immediately.`
    );
  };

  const handleCreateBusinessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizName.trim()) return;
    const created = createBusiness(
      {
        businessName: newBizName.trim(),
        category: newBizCategory,
        currency: newBizCurrency,
      },
      currentUser?.email || supabaseUserEmail || undefined
    );
    setOwnerUnlocked(false);
    setActiveStaffId(null);
    setReceiptSaleId(null);
    setNewBizName('');
    setCreateBizOpen(false);
    handleNavigate('overview');
    pushToast('success', `Created ${created.settings.businessName} with its own staff invite link.`);
  };

  const handleSwitchBusiness = (businessId: string) => {
    if (businessId === store.activeBusinessId) return;
    switchBusiness(businessId);
    setOwnerUnlocked(false);
    setActiveStaffId(null);
    setReceiptSaleId(null);
    const next = store.businesses.find((b) => b.id === businessId);
    if (next) pushToast('info', `Switched to ${next.settings.businessName}.`);
  };

  const handleConfirmAction = () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.kind === 'deleteSale') {
      deleteSale(pendingConfirm.sale.id);
      setSaleModalOpen(false);
      if (receiptSaleId === pendingConfirm.sale.id) setReceiptSaleId(null);
      pushToast('info', `Deleted ${pendingConfirm.sale.invoiceNumber}.`);
    } else if (pendingConfirm.kind === 'deleteCustomer') {
      deleteCustomer(pendingConfirm.customer.id);
      pushToast('info', `Removed ${pendingConfirm.customer.name}.`);
    } else if (pendingConfirm.kind === 'deleteProduct') {
      deleteProduct(pendingConfirm.product.id);
      pushToast('info', `Removed ${pendingConfirm.product.name}.`);
    } else if (pendingConfirm.kind === 'removeStaff') {
      removeStaff(pendingConfirm.member.id);
      if (activeStaffId === pendingConfirm.member.id) {
        setActiveStaffId(null);
      }
      pushToast('info', `Removed ${pendingConfirm.member.name} from staff.`);
    } else if (pendingConfirm.kind === 'clearAll') {
      clearAllData();
      pushToast('info', 'All business records cleared.');
    }
    setPendingConfirm(null);
  };

  const handleChooseStaffMember = (member: StaffMember | null) => {
    if (!member) {
      setActiveStaffId(null);
      setStaffSwitchOpen(false);
      pushToast('info', 'Switched to Owner / Default view.');
      return;
    }
    if (member.pin) {
      setPinPromptMember(member);
      setPinInput('');
      setPinError('');
      return;
    }
    setActiveStaffId(member.id);
    setStaffSwitchOpen(false);
    pushToast('success', `Active staff: ${member.name}`);
  };

  const handleVerifyStaffPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptMember?.pin) return;
    const ok = await verifySaltedHash(pinInput, pinPromptMember.pin);
    if (!ok) {
      setPinError('Incorrect PIN.');
      return;
    }
    setActiveStaffId(pinPromptMember.id);
    setPinPromptMember(null);
    setStaffSwitchOpen(false);
    pushToast('success', `Active staff: ${pinPromptMember.name}`);
  };

  const currentNavLabel = NAV_ITEMS.find((i) => i.id === section)?.label ?? 'Home';

  const confirmCopy = (() => {
    if (!pendingConfirm) return null;
    switch (pendingConfirm.kind) {
      case 'deleteSale':
        return {
          title: `Delete ${pendingConfirm.sale.invoiceNumber}?`,
          description:
            'This will permanently remove this sale from your ledger, reports, and customer lifetime totals.',
          confirmLabel: 'Delete Sale',
          destructive: true,
        };
      case 'deleteCustomer':
        return {
          title: `Remove ${pendingConfirm.customer.name}?`,
          description:
            'The customer profile will be removed from the directory. Existing sales history stays in your ledger.',
          confirmLabel: 'Remove Customer',
          destructive: true,
        };
      case 'deleteProduct':
        return {
          title: `Delete ${pendingConfirm.product.name}?`,
          description:
            'This item will be removed from your catalog. Past sales that include it will remain unchanged.',
          confirmLabel: 'Delete Product',
          destructive: true,
        };
      case 'removeStaff':
        return {
          title: `Remove ${pendingConfirm.member.name}?`,
          description:
            'This staff member will be removed from your team list. Sales they previously recorded remain in your ledger.',
          confirmLabel: 'Remove Staff',
          destructive: true,
        };
      case 'clearAll':
        return {
          title: 'Clear all business records?',
          description:
            'All sales, customers, inventory, expenses, and bookings for this business will be deleted. Download a JSON backup first if you want a copy.',
          confirmLabel: 'Clear Everything',
          destructive: true,
        };
    }
  })();

  const usagePercent =
    currentPlan.recordLimit === null
      ? 0
      : Math.min(100, (usageCount / Math.max(1, currentPlan.recordLimit)) * 100);

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#14294D] text-[#FAF7EE]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#223E6F] shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('overview')}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          {data.settings.logoDataUrl ? (
            <img
              src={data.settings.logoDataUrl}
              alt={data.settings.businessName}
              className="w-8 h-8 rounded-md object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <img
              src="/businesspilot-logo.png"
              alt="BusinessPilot"
              className="w-8 h-8 rounded-md object-cover shrink-0 border border-[#F5D77A]/30"
            />
          )}
          <div className="min-w-0">
            <span className="block font-display text-sm font-bold tracking-tight text-[#FAF7EE] truncate">
              {store.platformSettings.platformName || 'BusinessPilot'}
            </span>
            <span className="block text-[10px] text-[#9DB2D4] truncate">
              Run Your Business.
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden rounded-md p-1.5 text-[#C7D4EA] hover:bg-[#223E6F]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Multi-tenant Business Switcher (Owners only; staff locked to assigned business) */}
      <div className="px-3 pt-3 pb-2 border-b border-[#223E6F]/70 shrink-0">
        {authMode === 'staff' ? (
          <div className="px-1 py-0.5">
            <span className="block text-[10px] font-medium uppercase tracking-wider text-[#9DB2D4]">
              Assigned Business
            </span>
            <span className="block text-xs font-semibold text-[#FAF7EE] truncate mt-0.5">
              {data.settings.businessName}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-1 px-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#9DB2D4]">
                Business Workspace
              </span>
              <button
                type="button"
                onClick={() => setCreateBizOpen(true)}
                className="text-[10px] font-medium text-[#F5D77A] hover:underline whitespace-nowrap"
              >
                + New
              </button>
            </div>
            <select
              value={store.activeBusinessId}
              onChange={(e) => handleSwitchBusiness(e.target.value)}
              aria-label="Switch business workspace"
              className="w-full rounded-md border border-[#2A497D] bg-[#0F203D] px-2.5 py-1.5 text-xs font-medium text-[#FAF7EE] focus:border-[#F5D77A] focus:outline-none"
            >
              {ownerBusinesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.settings.businessName} ({b.settings.currency})
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Primary navigation">
        {visibleNavItems.map(({ id, label, icon: Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavigate(id)}
              className={`w-full flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#F5D77A] text-[#14294D]'
                  : 'text-[#D6E0F0] hover:bg-[#1E3B6E] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#14294D]' : 'text-[#9DB2D4]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </span>
              {id === 'notifications' && visibleUnreadCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    active ? 'bg-[#14294D] text-[#F5D77A]' : 'bg-[#F5D77A] text-[#14294D]'
                  }`}
                >
                  {visibleUnreadCount > 99 ? '99+' : visibleUnreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer: Plan usage & PWA Install */}
      <div className="border-t border-[#223E6F] px-4 py-3.5 space-y-3 shrink-0">
        {authMode === 'owner' && (
          <button
            type="button"
            onClick={() => handleNavigate('billing')}
            className="w-full text-left group"
          >
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-[#F5D77A] group-hover:underline">
                {currentPlan.name} Plan
              </span>
              <span className="font-mono tabular-nums text-[#C7D4EA]">
                {usageCount} / {currentPlan.recordLimit ?? '∞'}
              </span>
            </div>
            {currentPlan.recordLimit !== null && (
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#223E6F] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usagePercent >= 90 ? 'bg-rose-400' : 'bg-[#F5D77A]'
                  }`}
                  style={{ width: `${Math.max(usagePercent > 0 ? 4 : 0, usagePercent)}%` }}
                />
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-[#9DB2D4]">
              {currentPlan.weeklyReminders ? 'Weekly reminders on' : 'No weekly reminders · Upgrade'}
            </p>
          </button>
        )}

        {authMode === 'staff' && (
          <div className="px-0.5 text-[11px] text-[#9DB2D4]">
            Signed in as <span className="font-semibold text-[#FAF7EE]">{activeStaff?.name || 'Staff'}</span>
            {activeStaff?.role ? ` · ${activeStaff.role}` : ''}
          </div>
        )}

        <PWAInstallButton />

        <button
          type="button"
          onClick={() => handleSignOut('Signed out.')}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-[#2A497D] bg-[#0F203D] px-3 py-2 text-xs font-medium text-[#D6E0F0] hover:bg-[#1E3B6E] hover:text-white transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  // Separate Platform Admin portal (different login & page from tenant businesses)
  if (authMode === 'platform') {
    return (
      <div className="min-h-screen bg-[#FAF7EE] dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] transition-colors">
        <header className="sticky top-0 z-30 h-16 border-b border-[#E6DFC8] dark:border-[#233554] bg-white/95 dark:bg-[#0F1B2E]/95 backdrop-blur px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#14294D] text-[#F5D77A] flex items-center justify-center">
              <ShieldEllipsis className="w-4 h-4" />
            </div>
            <div>
              <div className="font-display text-sm font-bold leading-tight">
                {store.platformSettings.platformName || 'BusinessPilot'} Platform
              </div>
              <div className="text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                Plans, Revenue &amp; Paystack Administration
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] p-2 text-[#14233C] dark:text-[#F5D77A]"
            >
              {store.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>
        <main className="max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          <PlatformAdminView
            store={store}
            unlocked={platformUnlocked}
            standalone
            onExitStandalone={() => {
              void disconnectSupabaseSession();
              setPlatformUnlocked(false);
              setAuthMode('none');
              clearUrlInviteParams();
            }}
            onUnlock={() => setPlatformUnlocked(true)}
            onLock={() => {
              void disconnectSupabaseSession();
              setPlatformUnlocked(false);
              pushToast('info', 'Platform Admin locked.');
            }}
            onSupabaseAdminLogin={async (authUserId) => {
              await hydrateFromSupabase(authUserId);
            }}
            onSetPlatformAuth={setPlatformAuth}
            onSavePlan={savePlan}
            onDeletePlan={deletePlan}
            onToggleBusinessSuspended={toggleBusinessSuspended}
            onUpdateBusinessSub={updateBusinessSubscriptionAdmin}
            onUpdatePlatformSettings={updatePlatformSettings}
            onUpdateSupportStatus={updateSupportRequestStatus}
            onNotify={pushToast}
          />
        </main>
        <OfflineIndicator />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Unauthenticated gate: render Staff Invite/Passcode Gate OR Owner Email+Password+Passcode Gate
  if (authMode === 'none') {
    return (
      <>
        {showStaffGate ? (
          <StaffJoinGate
            businesses={store.businesses}
            inviteContext={inviteContext}
            platformName={store.platformSettings.platformName || 'BusinessPilot'}
            theme={store.theme}
            onToggleTheme={toggleTheme}
            onUpdateInviteContext={setInviteContext}
            onSwitchToOwner={() => {
              setShowStaffGate(false);
              setInviteContext(null);
              clearUrlInviteParams();
            }}
            onCompleteStaffLogin={handleStaffLoginComplete}
          />
        ) : (
          <AuthGate
            users={store.users}
            platformName={store.platformSettings.platformName || 'BusinessPilot'}
            allowNewSignups={store.platformSettings.allowNewSignups}
            theme={store.theme}
            onToggleTheme={toggleTheme}
            onRegister={handleOwnerRegister}
            onLoginSuccess={handleOwnerLoginSuccess}
            onSetLegacyPasscode={setUserPasscode}
            onOpenStaffGate={() => setShowStaffGate(true)}
          />
        )}
        <OfflineIndicator />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7EE] dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] flex transition-colors">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#14294D]/55"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Global Platform Banners */}
        {store.platformSettings.announcement && (
          <div className="bg-[#1D3B6E] text-[#F5D77A] text-xs px-4 py-1.5 text-center font-medium">
            {store.platformSettings.announcement}
          </div>
        )}
        {store.platformSettings.maintenanceMode && section !== 'platform' && (
          <div className="bg-amber-100 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs px-4 py-2 text-center">
            Maintenance mode is currently enabled by the Platform Admin.
          </div>
        )}
        {data.suspended && (
          <div className="bg-rose-100 dark:bg-rose-950/60 border-b border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs px-4 py-2 text-center font-medium">
            This business workspace is suspended. Contact platform support or restore it from Platform Admin.
          </div>
        )}

        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 border-b border-[#E6DFC8] dark:border-[#233554] bg-white/95 dark:bg-[#0F1B2E]/95 backdrop-blur px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden rounded-md p-2 -ml-2 text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="hidden sm:inline text-[#4B5E7B] dark:text-[#9FB0CC] truncate max-w-[170px]">
                {data.settings.businessName || 'BusinessPilot'}
              </span>
              <span className="hidden sm:inline text-[#C9BE99] dark:text-[#334A70]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#14233C] dark:text-[#F2EFE6] truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="hidden md:block flex-1 max-w-md mx-2">
            <GlobalProductSearch
              products={data.products}
              sales={data.sales}
              settings={data.settings}
              onSellProduct={(product) => openNewSale({ product })}
              onViewStock={() => handleNavigate('products')}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {section !== 'overview' && (
              <button
                type="button"
                onClick={() => handleNavigate('overview')}
                aria-label="Go to Home"
                title="Home"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] px-2.5 py-2 text-xs font-medium text-[#14233C] dark:text-[#F5D77A] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
              >
                <Home className="w-4 h-4" />
                <span className="hidden sm:inline">Home</span>
              </button>
            )}

            {authMode === 'owner' && (
              <select
                value={data.settings.currency}
                onChange={(e) => {
                  const next = e.target.value as CurrencyCode;
                  updateSettings({ currency: next });
                  const label = CURRENCY_OPTIONS.find((c) => c.code === next)?.label || next;
                  pushToast('success', `Currency changed to ${label}.`);
                }}
                aria-label="Choose business currency"
                title="Currency"
                className="hidden sm:block rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] px-2 py-2 text-xs font-semibold text-[#14233C] dark:text-[#F5D77A] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] focus:border-[#1D3B6E] focus:outline-none"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            )}

            <div className="hidden lg:inline-flex">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={store.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={store.theme === 'dark' ? 'Light theme' : 'Dark theme'}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] p-2 text-[#14233C] dark:text-[#F5D77A] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] transition-colors"
            >
              {store.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('notifications')}
              aria-label="Notifications"
              className="relative rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] p-2 text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] transition-colors"
            >
              <Bell className="w-4 h-4" />
              {visibleUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center leading-none">
                  {visibleUnreadCount > 9 ? '9+' : visibleUnreadCount}
                </span>
              )}
            </button>

            {authMode === 'owner' && data.staff.some((s) => s.active) && (
              <button
                type="button"
                onClick={() => {
                  setPinPromptMember(null);
                  setStaffSwitchOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#1D3B6E] dark:text-[#F5D77A]" />
                <span className="hidden sm:inline max-w-[120px] truncate">
                  {activeStaff ? activeStaff.name : 'Owner'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSignOut('Signed out.')}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] p-2 text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/70 dark:hover:bg-[#1E3B6E] transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openNewSale()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3 sm:px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>
                Sell
                {data.heldOrders.length > 0 ? ` (${data.heldOrders.length})` : ''}
              </span>
            </button>
          </div>
        </header>

        {/* Mobile Global Product Search Bar */}
        <div className="md:hidden border-b border-[#E6DFC8] dark:border-[#233554] bg-white/95 dark:bg-[#0F1B2E]/95 px-4 py-2">
          <GlobalProductSearch
            products={data.products}
            sales={data.sales}
            settings={data.settings}
            onSellProduct={(product) => openNewSale({ product })}
            onViewStock={() => handleNavigate('products')}
            placeholder="Search product (sold & remaining stock)..."
          />
        </div>

        {/* Active View */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {section === 'overview' && (
            <OverviewView
              isOwner={authMode === 'owner'}
              showGain={canSeeGain}
              sales={data.sales}
              customers={data.customers}
              products={data.products}
              expenses={data.expenses}
              stockMovements={data.stockMovements}
              activityLogs={data.activityLogs}
              settings={data.settings}
              onNewSale={() => openNewSale()}
              onEditSale={openEditSale}
              onOpenReceipt={(sale) => setReceiptSaleId(sale.id)}
              onPrintLatestReceipt={handlePrintLatestReceipt}
              onViewAllSales={() => handleNavigate('sales')}
              onOpenRecordScanner={() => {
                if (data.suspended) {
                  pushToast('error', 'This business account is currently suspended.');
                  return;
                }
                setRecordModalOpen(true);
              }}
              onOpenSellScanner={() => {
                setScannerInitialMode('sell');
                handleNavigate('scanner');
              }}
              onOpenProducts={() => handleNavigate('products')}
              onOpenExpenses={() => handleNavigate('expenses')}
            />
          )}

          {section === 'sales' && (
            <SalesView
              canDelete={canStaffDelete}
              sales={data.sales}
              settings={data.settings}
              onNewSale={() => openNewSale()}
              onEditSale={openEditSale}
              onOpenReceipt={(sale) => setReceiptSaleId(sale.id)}
              onMarkPaid={handleMarkPaid}
              onDeleteSale={(sale) => {
                if (!canStaffDelete) {
                  pushToast('info', 'Deleting sales is locked by the business owner.');
                  return;
                }
                setPendingConfirm({ kind: 'deleteSale', sale });
              }}
              onExportSuccess={() => pushToast('success', 'Sales exported to CSV.')}
            />
          )}

          {section === 'scanner' && (
            <BatchScannerView
              initialMode={scannerInitialMode}
              products={data.products}
              scanLogs={data.scanLogs}
              settings={data.settings}
              onScanLogged={addScanLog}
              onClearLogs={() => {
                clearScanLogs();
                pushToast('info', 'Scan log cleared.');
              }}
              onCreateProductWithCode={handleCreateProductFromScan}
              onSellProduct={(product) => openNewSale({ product })}
              onSellCart={(items) => openNewSale({ items })}
              onRecordScannedToStock={handleRecordScannedToStock}
              onOpenManualRecord={() => setRecordModalOpen(true)}
            />
          )}

          {section === 'products' && (
            <ProductsView
              isOwner={authMode === 'owner'}
              showGain={canSeeGain}
              canDelete={canStaffDelete}
              products={data.products}
              suppliers={data.suppliers}
              stockMovements={data.stockMovements}
              sales={data.sales}
              settings={data.settings}
              activeActorName={activeActorName}
              remainingQuota={remainingQuota}
              planName={currentPlan.name}
              initialBatchCode={initialBatchCode}
              onClearInitialBatchCode={() => setInitialBatchCode(null)}
              onSaveProduct={(input) => {
                const res = saveProduct(input);
                if (res.ok) {
                  pushToast('success', input.id ? 'Product updated.' : 'Product added.');
                }
                return res;
              }}
              onAdjustStock={adjustProductStock}
              onBulkUpload={(rows) => {
                const res = addProductsBulk(rows);
                if (res.ok) {
                  pushToast('success', `Uploaded ${res.added} products.`);
                }
                return res;
              }}
              onDeleteProduct={(product) => {
                if (!canStaffDelete) {
                  pushToast('info', 'Deleting goods is locked by the business owner.');
                  return;
                }
                setPendingConfirm({ kind: 'deleteProduct', product });
              }}
              onToggleActive={toggleProductActive}
              onSaveSupplier={saveSupplier}
              onDeleteSupplier={deleteSupplier}
              onGoToBilling={() => {
                if (authMode === 'staff') {
                  pushToast('info', 'Record limit reached. Ask the business owner to upgrade.');
                  return;
                }
                handleNavigate('billing');
              }}
              onNotify={pushToast}
            />
          )}

          {section === 'customers' && (
            <CustomersView
              customers={data.customers}
              sales={data.sales}
              settings={data.settings}
              onSaveCustomer={(input) => {
                saveCustomer(input);
                pushToast('success', input.id ? 'Customer updated.' : 'Customer added.');
              }}
              onDeleteCustomer={(customer) =>
                setPendingConfirm({ kind: 'deleteCustomer', customer })
              }
              onNewSaleForCustomer={(customer) => openNewSale({ customer })}
              onEditSale={openEditSale}
              onOpenReceipt={(sale) => setReceiptSaleId(sale.id)}
              onNotify={pushToast}
            />
          )}

          {section === 'expenses' && (
            <ExpensesView
              expenses={data.expenses}
              settings={data.settings}
              onSaveExpense={saveExpense}
              onDeleteExpense={(id) => {
                deleteExpense(id);
                pushToast('info', 'Expense removed.');
              }}
              onNotify={pushToast}
            />
          )}

          {section === 'appointments' && (
            <AppointmentsView
              services={data.services}
              appointments={data.appointments}
              customers={data.customers}
              staff={data.staff}
              settings={data.settings}
              onSaveService={saveService}
              onDeleteService={(id) => {
                deleteService(id);
                pushToast('info', 'Service removed.');
              }}
              onSaveAppointment={saveAppointment}
              onUpdateAppointmentStatus={updateAppointmentStatus}
              onDeleteAppointment={(id) => {
                deleteAppointment(id);
                pushToast('info', 'Appointment deleted.');
              }}
              onNotify={pushToast}
            />
          )}

          {section === 'reports' && (
            <ReportsView
              isOwner={authMode === 'owner'}
              showGain={canSeeGain}
              sales={data.sales}
              expenses={data.expenses}
              products={data.products}
              customers={data.customers}
              staff={data.staff}
              settings={data.settings}
              onExportSuccess={() => pushToast('success', 'Report exported to CSV.')}
            />
          )}

          {section === 'notifications' && (
            <NotificationsView
              notifications={visibleNotifications}
              onMarkRead={markNotificationRead}
              onMarkAllRead={() => {
                markAllNotificationsRead();
                pushToast('info', 'All notifications marked read.');
              }}
              onNavigate={handleNavigate}
            />
          )}

          {section === 'billing' && authMode === 'owner' && (
            <BillingView
              plans={plans}
              subscription={data.subscription}
              settings={data.settings}
              platformSettings={store.platformSettings}
              ownerEmail={currentUser?.email || data.ownerEmail}
              salesCount={data.sales.length}
              productsCount={data.products.length}
              onSelectPlan={handleSelectPlan}
              onUpdateReminders={(reminders) => {
                updateSettings({ reminders });
                pushToast('success', 'Reminder preference saved.');
              }}
              onNotify={pushToast}
            />
          )}

          {section === 'admin' && authMode === 'owner' && (
            <OwnerAdminView
              ownerAuth={data.ownerAuth}
              unlocked={ownerUnlocked}
              businessInviteCode={data.staffInviteCode}
              staff={data.staff}
              sales={data.sales}
              settings={data.settings}
              onUnlock={() => setOwnerUnlocked(true)}
              onLock={() => {
                setOwnerUnlocked(false);
                pushToast('info', 'Owner Admin locked.');
              }}
              onSetOwnerAuth={setOwnerAuth}
              onSaveStaff={saveStaff}
              onRegenerateBusinessLink={() => regenerateBusinessInviteCode(data.id)}
              onResetStaffInvite={resetStaffInvite}
              onToggleStaffActive={toggleStaffActive}
              onRevokeStaffSessions={revokeStaffSessions}
              onRemoveStaff={(member) =>
                setPendingConfirm({ kind: 'removeStaff', member })
              }
              onToggleStaffDeleteLock={(locked) => {
                updateSettings({ lockStaffDeleteGoods: locked });
                pushToast(
                  'success',
                  locked
                    ? 'Staff locked from deleting recorded goods and sales.'
                    : 'Staff delete lock turned off.'
                );
              }}
              onToggleHideGain={(hidden) => {
                updateSettings({ hideGainRevenueForStaff: hidden });
                pushToast(
                  'success',
                  hidden
                    ? 'Gain and profit figures are now hidden from staff.'
                    : 'Gain and profit figures are now visible to staff.'
                );
              }}
              onTogglePrinting={(enabled) => {
                updateSettings({ printingEnabled: enabled });
                pushToast(
                  'success',
                  enabled
                    ? 'Receipt printing option enabled.'
                    : 'Receipt printing option hidden.'
                );
              }}
              onNotify={pushToast}
            />
          )}

          {section === 'settings' && authMode === 'owner' && (
            <SettingsView
              key={`${data.id}-${data.settings.businessName}-${data.settings.currency}-${data.settings.monthlyGoal}-${data.settings.defaultTaxRate}-${data.settings.invoicePrefix}`}
              data={data}
              theme={store.theme}
              onToggleTheme={toggleTheme}
              onUpdateSettings={updateSettings}
              onSubmitSupportRequest={submitSupportRequest}
              onClearAllData={() => setPendingConfirm({ kind: 'clearAll' })}
              onImportBackup={importBackup}
              onNotify={pushToast}
            />
          )}
        </main>
      </div>

      {/* Record Goods Modal (Manual 1-100,000 items OR Barcode) */}
      <MultiStockRecordModal
        open={recordModalOpen}
        showGain={canSeeGain}
        settings={data.settings}
        products={data.products}
        remainingQuota={remainingQuota}
        planName={currentPlan.name}
        onClose={() => setRecordModalOpen(false)}
        onSaveAll={(rows) => {
          const res = addProductsBulk(rows);
          if (res.ok) {
            pushToast('success', `Recorded ${res.added.toLocaleString()} item${res.added === 1 ? '' : 's'} into stock.`);
          }
          return res;
        }}
        onRestockExisting={(entries) => {
          let totalUnits = 0;
          for (const entry of entries) {
            adjustProductStock({
              productId: entry.productId,
              type: 'restock',
              quantityChange: entry.quantity,
              note: 'Restocked via Record Goods',
              actorName: activeActorName,
              newUnitPrice: entry.unitPrice,
              newUnitCost: entry.unitCost,
            });
            totalUnits += entry.quantity;
          }
          pushToast('success', `Restocked ${totalUnits.toLocaleString()} unit${totalUnits === 1 ? '' : 's'}.`);
        }}
        onChangeCurrency={(currency) => {
          if (authMode !== 'owner') {
            pushToast('info', 'Only the business owner can change the business currency.');
            return;
          }
          updateSettings({ currency });
          const label = CURRENCY_OPTIONS.find((c) => c.code === currency)?.label || currency;
          pushToast('success', `Currency switched to ${label}.`);
        }}
        onScanLogged={addScanLog}
        onGoToBilling={() => {
          if (authMode === 'staff') {
            pushToast('info', 'Record limit reached. Ask the business owner to upgrade.');
            return;
          }
          handleNavigate('billing');
        }}
      />

      {/* POS Sale Modal */}
      <SaleModal
        open={saleModalOpen}
        isOwner={authMode === 'owner'}
        canDelete={canStaffDelete}
        editingSale={editingSale}
        defaultCustomer={saleDefaultCustomer}
        defaultProduct={saleDefaultProduct}
        defaultItems={saleDefaultItems}
        activeStaff={activeStaff}
        heldOrders={data.heldOrders}
        customers={data.customers}
        products={data.products}
        sales={data.sales}
        settings={data.settings}
        onClose={() => setSaleModalOpen(false)}
        onSave={handleSaveSale}
        onSaveHeldOrder={(order) => {
          const saved = saveHeldOrder(order);
          pushToast('info', `Held order "${saved.label}".`);
          return saved;
        }}
        onDeleteHeldOrder={deleteHeldOrder}
        onDelete={(saleId) => {
          if (!canStaffDelete) {
            pushToast('info', 'Deleting sales is locked by the business owner.');
            return;
          }
          const found = data.sales.find((s) => s.id === saleId);
          if (found) setPendingConfirm({ kind: 'deleteSale', sale: found });
        }}
        onGoToBilling={() => {
          if (authMode === 'staff') {
            pushToast('info', 'Record limit reached. Ask the business owner to upgrade.');
            return;
          }
          handleNavigate('billing');
        }}
      />

      {/* Invoice & Receipt Modal (live-synced via receiptSaleId) */}
      <ReceiptModal
        isOwner={authMode === 'owner'}
        sale={receiptSale}
        customer={receiptCustomer}
        settings={data.settings}
        onClose={() => setReceiptSaleId(null)}
        onRecordPayment={(saleId, amount, method, note) =>
          recordSalePayment(saleId, amount, method, note, activeActorName)
        }
        onRefund={(saleId, reason) => {
          if (authMode !== 'owner') {
            pushToast('info', 'Only the business owner can issue refunds.');
            return;
          }
          refundSale(saleId, reason, activeActorName);
        }}
        onUpdateLogo={(logoDataUrl) => updateSettings({ logoDataUrl })}
        onUpdateSellerName={(saleId, sellerName) => updateSaleSeller(saleId, sellerName)}
        onNotify={pushToast}
      />

      {/* Create Business Modal */}
      {createBizOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <div className="flex items-center gap-2 text-[#1D3B6E] dark:text-[#F5D77A]">
                <Building2 className="w-5 h-5" />
                <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  Create Business Workspace
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateBizOpen(false)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBusinessSubmit} className="p-5 space-y-4">
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Each business gets completely separate sales, inventory, customers, staff, and reports.
              </p>
              <div>
                <label className="block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder="Enter business name"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  required
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1">
                    Category
                  </label>
                  <select
                    value={newBizCategory}
                    onChange={(e) => setNewBizCategory(e.target.value as BusinessCategory)}
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                  >
                    {BUSINESS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1">
                    Currency
                  </label>
                  <select
                    value={newBizCurrency}
                    onChange={(e) => setNewBizCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateBizOpen(false)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  Create Workspace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Switcher Modal */}
      {staffSwitchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {pinPromptMember ? `Enter PIN · ${pinPromptMember.name}` : 'Switch Active Staff'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setStaffSwitchOpen(false);
                  setPinPromptMember(null);
                }}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pinPromptMember ? (
              <form onSubmit={handleVerifyStaffPin} className="p-5 space-y-4">
                {pinError && (
                  <p className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {pinError}
                  </p>
                )}
                <SecretInput
                  value={pinInput}
                  onChange={setPinInput}
                  placeholder="Enter staff passcode"
                  autoComplete="off"
                  showLabel="Show passcode"
                  hideLabel="Hide passcode"
                  autoFocus
                  required
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPinPromptMember(null)}
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white"
                  >
                    Confirm
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-4 space-y-2">
                <button
                  type="button"
                  onClick={() => handleChooseStaffMember(null)}
                  className={`w-full text-left rounded-md border px-3.5 py-2.5 text-sm transition-colors ${
                    activeStaffId === null
                      ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] font-medium text-[#14233C] dark:text-[#F5D77A]'
                      : 'border-[#E6DFC8] dark:border-[#233554] hover:bg-[#FAF7EE] dark:hover:bg-[#192A46] text-[#14233C] dark:text-[#F2EFE6]'
                  }`}
                >
                  {data.ownerAuth?.ownerName || 'Owner'} (Default)
                </button>
                {data.staff
                  .filter((s) => s.active)
                  .map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => handleChooseStaffMember(member)}
                      className={`w-full text-left rounded-md border px-3.5 py-2.5 text-sm flex items-center justify-between transition-colors ${
                        activeStaffId === member.id
                          ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] font-medium text-[#14233C] dark:text-[#F5D77A]'
                          : 'border-[#E6DFC8] dark:border-[#233554] hover:bg-[#FAF7EE] dark:hover:bg-[#192A46] text-[#14233C] dark:text-[#F2EFE6]'
                      }`}
                    >
                      <span>
                        {member.name}{' '}
                        <span className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                          · {member.role}
                        </span>
                      </span>
                      {member.pin && (
                        <span className="text-[11px] text-[#8A6100] dark:text-[#F5D77A]">PIN</span>
                      )}
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {confirmCopy && (
        <ConfirmModal
          open={Boolean(pendingConfirm)}
          title={confirmCopy.title}
          description={confirmCopy.description}
          confirmLabel={confirmCopy.confirmLabel}
          destructive={confirmCopy.destructive}
          onConfirm={handleConfirmAction}
          onCancel={() => setPendingConfirm(null)}
        />
      )}

      <OfflineIndicator />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
