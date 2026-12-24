import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPlanFromList, INITIAL_DEFAULT_PLANS } from '../data/plans';
import {
  createEmptyBusiness,
  createEmptyStore,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SETTINGS,
  MAX_STAFF_PER_BUSINESS,
  ROLE_DEFAULT_PERMISSIONS,
} from '../data/seed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  checkIsPlatformAdmin,
  fetchBusinessesFromSupabase,
  fetchPublicPlatformConfig,
  subscribeToBusinessRealtime,
  syncBusinessToSupabase,
  syncPlatformAdminCatalog,
  syncPlatformPaymentsAndSupport,
  upsertOwnerAccountInSupabase,
} from '../lib/supabaseSync';
import { generateSecureToken } from '../utils/crypto';
import type {
  ActivityLogEntry,
  Appointment,
  AppointmentStatus,
  BillingMethod,
  BusinessPilotStore,
  BusinessSettings,
  BusinessTenant,
  Customer,
  Expense,
  HeldOrder,
  NotificationItem,
  OwnerAuthConfig,
  PaymentMethod,
  PaymentRecord,
  PermissionKey,
  PlanDefinition,
  PlatformSettings,
  PlatformUserAccount,
  Product,
  Sale,
  SaleLineItem,
  SaleStatus,
  ScanLogEntry,
  SecretCredential,
  ServiceItem,
  StaffMember,
  StaffRole,
  StockMovement,
  StockMovementType,
  Supplier,
  SupportRequest,
  ThemeMode,
} from '../types';
import {
  calculateSaleTotals,
  daysFromNowISO,
  generateId,
  generateNextInvoiceNumber,
  getSaleBalance,
  getSalePaid,
  round2,
  todayISO,
} from '../utils/format';
import type { ParsedProductRow } from '../utils/productCsv';

const STORE_KEY = 'businesspilot_saas_v3';
const LEGACY_V2_KEY = 'businesspilot_saas_v2';
const LEGACY_V1_KEY = 'businesspilot_clean_v1';
const LEGACY_V0_KEY = 'businesspilot_data_v1';

function loadInitialStore(): BusinessPilotStore {
  try {
    // Clear all legacy/old browser history keys so the app starts cleanly with Supabase
    window.localStorage.removeItem(LEGACY_V0_KEY);
    window.localStorage.removeItem(LEGACY_V1_KEY);
    window.localStorage.removeItem(LEGACY_V2_KEY);
    const rawV3 = window.localStorage.getItem(STORE_KEY);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<BusinessPilotStore>;
      if (parsed && Array.isArray(parsed.businesses) && parsed.businesses.length > 0) {
        return {
          version: 3,
          activeBusinessId:
            parsed.businesses.some((b) => b.id === parsed.activeBusinessId)
              ? (parsed.activeBusinessId as string)
              : parsed.businesses[0].id,
          theme: parsed.theme === 'dark' ? 'dark' : 'light',
          businesses: parsed.businesses.map((b) => ({
            ...createEmptyBusiness({ id: b.id }),
            ...b,
            staffInviteCode:
              typeof b.staffInviteCode === 'string' && b.staffInviteCode.trim().length > 0
                ? b.staffInviteCode
                : generateSecureToken(8),
            staff: Array.isArray(b.staff)
              ? b.staff.map((m) => ({
                  ...m,
                  inviteToken:
                    typeof m.inviteToken === 'string' && m.inviteToken.trim().length > 0
                      ? m.inviteToken
                      : generateSecureToken(10),
                  permissions: Array.isArray(m.permissions)
                    ? m.permissions
                    : ROLE_DEFAULT_PERMISSIONS[m.role] || ['pos'],
                  sessionVersion:
                    typeof m.sessionVersion === 'number' ? m.sessionVersion : 1,
                }))
              : [],
            settings: {
              ...DEFAULT_SETTINGS,
              ...(b.settings || {}),
              locations:
                Array.isArray(b.settings?.locations) && b.settings.locations.length > 0
                  ? b.settings.locations
                  : [...DEFAULT_SETTINGS.locations],
              reminders: {
                ...DEFAULT_SETTINGS.reminders,
                ...(b.settings?.reminders || {}),
              },
            },
          })),
          plans:
            Array.isArray(parsed.plans) && parsed.plans.length > 0
              ? parsed.plans
              : INITIAL_DEFAULT_PLANS,
          platformPayments: Array.isArray(parsed.platformPayments) ? parsed.platformPayments : [],
          supportRequests: Array.isArray(parsed.supportRequests) ? parsed.supportRequests : [],
          platformSettings: {
            ...DEFAULT_PLATFORM_SETTINGS,
            ...(parsed.platformSettings || {}),
          },
          platformAuth: parsed.platformAuth || null,
          users: Array.isArray(parsed.users) ? parsed.users : [],
          currentUserId: parsed.currentUserId || null,
        };
      }
    }

    return createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

export interface SaleInput {
  id?: string;
  invoiceNumber?: string;
  date: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  items: Sale['items'];
  discount: number;
  taxRate: number;
  amountPaid?: number;
  status: SaleStatus;
  paymentMethod: PaymentMethod;
  channel: Sale['channel'];
  location: string;
  notes: string;
  recordedById?: string;
  recordedByName?: string;
}

export interface StaffInput {
  id?: string;
  name: string;
  role: StaffRole;
  phone: string;
  email: string;
  branch: string;
  active: boolean;
  permissions: PermissionKey[];
  oneTimePassword?: SecretCredential;
  pin?: SecretCredential;
  clearPin?: boolean;
  mustSetPasscode?: boolean;
}

export interface StockAdjustInput {
  productId: string;
  type: StockMovementType;
  quantityChange: number;
  fromLocation?: string;
  toLocation?: string;
  note?: string;
  actorName: string;
  newUnitPrice?: number;
  newUnitCost?: number;
}

function appendActivity(
  biz: BusinessTenant,
  type: ActivityLogEntry['type'],
  message: string,
  actorName = 'Owner'
): ActivityLogEntry[] {
  const entry: ActivityLogEntry = {
    id: generateId('act'),
    type,
    message,
    actorName,
    createdAt: new Date().toISOString(),
  };
  return [entry, ...(biz.activityLogs || [])].slice(0, 150);
}

export function useBusinessData() {
  const [store, setStore] = useState<BusinessPilotStore>(loadInitialStore);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);
  const [supabaseUserEmail, setSupabaseUserEmail] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  const hydratedRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const ignoreRealtimeUntilRef = useRef(0);
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [store]);

  useEffect(() => {
    const root = document.documentElement;
    if (store.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [store.theme]);

  // Hydrate public plans and platform settings (Paystack public key, branding) from Supabase
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const cfg = await fetchPublicPlatformConfig();
        if (cancelled) return;
        setStore((prev) => ({
          ...prev,
          plans: cfg.plans && cfg.plans.length > 0 ? cfg.plans : prev.plans,
          platformSettings: cfg.platformSettings
            ? { ...prev.platformSettings, ...cfg.platformSettings }
            : prev.platformSettings,
        }));
      } catch {
        // Keep local cache silently if Supabase tables are still being configured
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const hydrateFromSupabase = useCallback(
    async (authUserId: string, ownerEmail?: string) => {
      if (!isSupabaseConfigured || !supabase) return;
      try {
        const admin = await checkIsPlatformAdmin(authUserId);
        setIsPlatformAdmin(admin);
        const remote = await fetchBusinessesFromSupabase(admin ? undefined : authUserId);
        const normalizedEmail = (ownerEmail || '').trim().toLowerCase();

        setStore((prev) => {
          const belongsToOwner = (b: BusinessTenant) =>
            admin ||
            (Boolean(normalizedEmail) &&
              (b.ownerEmail || '').trim().toLowerCase() === normalizedEmail);

          if (remote.businesses.length === 0) {
            // Strict isolation: only keep local businesses belonging to THIS owner
            const ownedLocal = prev.businesses.filter(belongsToOwner);
            if (ownedLocal.length > 0) {
              const nextActiveId = ownedLocal.some((b) => b.id === prev.activeBusinessId)
                ? prev.activeBusinessId
                : ownedLocal[0].id;
              return {
                ...prev,
                activeBusinessId: nextActiveId,
                businesses: admin ? prev.businesses : ownedLocal,
              };
            }
            // No business exists anywhere for this owner yet — give them a clean empty workspace
            const emptyBiz = createEmptyBusiness({
              ownerEmail: normalizedEmail,
              settings: {
                ...DEFAULT_SETTINGS,
                email: normalizedEmail,
              },
            });
            return {
              ...prev,
              activeBusinessId: emptyBiz.id,
              businesses: [emptyBiz],
              platformPayments: [],
              supportRequests: [],
            };
          }

          // Strict isolation: NEVER merge another owner's cached localUnsynced businesses
          const remoteIds = new Set(remote.businesses.map((b) => b.id));
          const localUnsynced = prev.businesses.filter(
            (b) =>
              !remoteIds.has(b.id) &&
              belongsToOwner(b) &&
              (b.ownerEmail || '').trim().toLowerCase() !== ''
          );
          const mergedBusinesses = [...remote.businesses, ...localUnsynced];
          const nextActiveId = mergedBusinesses.some((b) => b.id === prev.activeBusinessId)
            ? prev.activeBusinessId
            : mergedBusinesses[0].id;
          return {
            ...prev,
            activeBusinessId: nextActiveId,
            businesses: mergedBusinesses,
            platformPayments: remote.platformPayments,
            supportRequests: remote.supportRequests,
          };
        });
        hydratedRef.current = true;
      } catch (err) {
        console.error('[BusinessPilot Supabase Hydrate]', err);
        hydratedRef.current = false;
      }
    },
    []
  );

  // Track Supabase Auth session automatically
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const client = supabase;
    let active = true;

    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      const uid = data.session?.user?.id || null;
      const uemail = data.session?.user?.email?.toLowerCase() || null;
      setSupabaseUserId(uid);
      setSupabaseUserEmail(uemail);
      if (uid) {
        void hydrateFromSupabase(uid, uemail || undefined);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id || null;
      const uemail = session?.user?.email?.toLowerCase() || null;
      setSupabaseUserId(uid);
      setSupabaseUserEmail(uemail);
      if (!uid) {
        hydratedRef.current = false;
        setIsPlatformAdmin(false);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateFromSupabase]);

  const connectSupabaseOwner = useCallback(
    async (params: {
      authUserId: string;
      name: string;
      email: string;
      passcode?: SecretCredential;
      isNewSignup?: boolean;
      newBusiness?: BusinessTenant;
    }) => {
      if (!isSupabaseConfigured || !supabase) return;
      const normalizedEmail = params.email.trim().toLowerCase();
      setSupabaseUserId(params.authUserId);
      setSupabaseUserEmail(normalizedEmail);
      try {
        await upsertOwnerAccountInSupabase({
          authUserId: params.authUserId,
          name: params.name,
          email: normalizedEmail,
          passcode: params.passcode,
        });
      } catch (err) {
        console.error('[BusinessPilot Owner Upsert]', err);
      }

      if (params.isNewSignup) {
        // Use the EXACT newly created empty business — never a stale previous account's business!
        const targetBiz =
          params.newBusiness ||
          createEmptyBusiness({
            ownerEmail: normalizedEmail,
            settings: {
              ...DEFAULT_SETTINGS,
              businessName: `${params.name.trim() || 'My'}'s Business`,
              email: normalizedEmail,
            },
          });
        hydratedRef.current = true;
        try {
          ignoreRealtimeUntilRef.current = Date.now() + 2500;
          await syncBusinessToSupabase(targetBiz, params.authUserId);
        } catch (err) {
          console.error('[BusinessPilot Initial Business Sync]', err);
        }
      } else {
        await hydrateFromSupabase(params.authUserId, normalizedEmail);
      }
    },
    [hydrateFromSupabase]
  );

  const disconnectSupabaseSession = useCallback(async () => {
    hydratedRef.current = false;
    setSupabaseUserId(null);
    setSupabaseUserEmail(null);
    setIsPlatformAdmin(false);
    // Clear cached tenant data from memory when signing out of Supabase so the next user NEVER sees it
    if (isSupabaseConfigured && supabase) {
      setStore((prev) => ({
        ...prev,
        activeBusinessId: '',
        businesses: [],
        platformPayments: [],
        supportRequests: [],
        currentUserId: null,
      }));
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    } else {
      setStore((prev) => ({
        ...prev,
        currentUserId: null,
      }));
    }
  }, []);

  const activeBusiness = useMemo(
    () =>
      store.businesses.find((b) => b.id === store.activeBusinessId) ??
      store.businesses[0] ??
      createEmptyBusiness({ ownerEmail: supabaseUserEmail || '' }),
    [store.businesses, store.activeBusinessId, supabaseUserEmail]
  );

  // Debounced background sync to Supabase for active business + platform payments/support
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !supabaseUserId || !hydratedRef.current) return;
    const timer = window.setTimeout(async () => {
      if (syncInFlightRef.current) return;
      const latest = storeRef.current;
      const biz =
        latest.businesses.find((b) => b.id === latest.activeBusinessId) ??
        latest.businesses[0];
      if (!biz) return;

      // Hard multi-tenant safety guard: NEVER push a business belonging to a different owner email
      const bizEmail = (biz.ownerEmail || '').trim().toLowerCase();
      const authEmail = (supabaseUserEmail || '').trim().toLowerCase();
      if (!isPlatformAdmin && authEmail && bizEmail && bizEmail !== authEmail) {
        console.warn('[BusinessPilot Sync Guard] Skipped syncing mismatched business owner.');
        return;
      }
      if (!isPlatformAdmin && !bizEmail) {
        return;
      }

      syncInFlightRef.current = true;
      ignoreRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await syncBusinessToSupabase(biz, supabaseUserId);
        const allowedBiz = isPlatformAdmin
          ? undefined
          : new Set(
              latest.businesses
                .filter((b) => !authEmail || (b.ownerEmail || '').toLowerCase() === authEmail)
                .map((b) => b.id)
            );
        await syncPlatformPaymentsAndSupport(latest, allowedBiz);
        if (isPlatformAdmin) {
          await syncPlatformAdminCatalog(latest);
        }
      } catch (err) {
        console.error('[BusinessPilot Supabase Sync]', err);
        // Keep localStorage copy safe and retry on next mutation
      } finally {
        syncInFlightRef.current = false;
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    supabaseUserId,
    supabaseUserEmail,
    isPlatformAdmin,
    activeBusiness,
    store.platformPayments,
    store.supportRequests,
    store.plans,
    store.platformSettings,
  ]);

  // Live Realtime updates across devices for products, sales, and notifications
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !supabaseUserId || !activeBusiness?.id) return;
    let reloadTimer: number | null = null;
    const unsubscribe = subscribeToBusinessRealtime(activeBusiness.id, () => {
      if (Date.now() < ignoreRealtimeUntilRef.current || syncInFlightRef.current) return;
      if (reloadTimer) window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => {
        void hydrateFromSupabase(supabaseUserId, supabaseUserEmail || undefined);
      }, 600);
    });
    return () => {
      if (reloadTimer) window.clearTimeout(reloadTimer);
      unsubscribe();
    };
  }, [supabaseUserId, supabaseUserEmail, activeBusiness?.id, hydrateFromSupabase]);

  const currentPlan = useMemo(
    () => getPlanFromList(store.plans, activeBusiness.subscription.planId),
    [store.plans, activeBusiness.subscription.planId]
  );

  const usageCount = activeBusiness.sales.length + activeBusiness.products.length;
  const remainingQuota =
    currentPlan.recordLimit === null
      ? null
      : Math.max(0, currentPlan.recordLimit - usageCount);
  const isAtLimit =
    currentPlan.recordLimit !== null && usageCount >= currentPlan.recordLimit;

  const updateActiveBusiness = useCallback(
    (updater: (biz: BusinessTenant) => BusinessTenant) => {
      setStore((prev) => ({
        ...prev,
        businesses: prev.businesses.map((b) =>
          b.id === prev.activeBusinessId ? updater(b) : b
        ),
      }));
    },
    []
  );

  // Theme
  const setTheme = useCallback((theme: ThemeMode) => {
    setStore((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setStore((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  }, []);

  // Multi-business & accounts
  const switchBusiness = useCallback((businessId: string) => {
    setStore((prev) =>
      prev.businesses.some((b) => b.id === businessId)
        ? { ...prev, activeBusinessId: businessId }
        : prev
    );
  }, []);

  const createBusiness = useCallback(
    (settingsPatch: Partial<BusinessSettings>, ownerEmail?: string) => {
      const next = createEmptyBusiness({
        ownerEmail: ownerEmail || '',
        settings: settingsPatch,
      });
      next.activityLogs = appendActivity(
        next,
        'business',
        `Created business "${next.settings.businessName}"`,
        'Owner'
      );
      setStore((prev) => ({
        ...prev,
        businesses: [...prev.businesses, next],
        activeBusinessId: next.id,
      }));
      return next;
    },
    []
  );

  const registerUser = useCallback(
    (
      account: Omit<PlatformUserAccount, 'id' | 'createdAt'> & {
        businessName?: string;
        isolateToNewOwner?: boolean;
      }
    ): {
      ok: boolean;
      error?: string;
      user?: PlatformUserAccount;
      businessId?: string;
      business?: BusinessTenant;
    } => {
      const normalizedEmail = account.email.trim().toLowerCase();
      if (!normalizedEmail) {
        return { ok: false, error: 'Email address is required.' };
      }
      if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return { ok: false, error: 'An account with this email already exists. Please sign in.' };
      }

      const newUser: PlatformUserAccount = {
        id: generateId('usr'),
        name: account.name.trim(),
        email: normalizedEmail,
        password: account.password,
        passcode: account.passcode,
        createdAt: todayISO(),
      };

      // ALWAYS create a brand-new, completely empty business for every new account
      const freshBiz = createEmptyBusiness({
        ownerEmail: normalizedEmail,
        settings: {
          ...DEFAULT_SETTINGS,
          businessName: account.businessName?.trim() || `${newUser.name}'s Business`,
          email: normalizedEmail,
        },
      });
      freshBiz.activityLogs = appendActivity(
        freshBiz,
        'security',
        `Account created by ${newUser.name}`,
        newUser.name
      );

      setStore((prev) => ({
        ...prev,
        users: [newUser, ...prev.users.filter((u) => u.email.toLowerCase() !== normalizedEmail)],
        currentUserId: newUser.id,
        activeBusinessId: freshBiz.id,
        // For cloud-backed signups, start strictly with ONLY the new owner's empty business
        businesses: account.isolateToNewOwner ? [freshBiz] : [...prev.businesses, freshBiz],
        platformPayments: account.isolateToNewOwner ? [] : prev.platformPayments,
        supportRequests: account.isolateToNewOwner ? [] : prev.supportRequests,
      }));

      return { ok: true, user: newUser, businessId: freshBiz.id, business: freshBiz };
    },
    [store.users]
  );

  const ensureUserRecord = useCallback((user: PlatformUserAccount) => {
    const normalizedEmail = user.email.trim().toLowerCase();
    setStore((prev) => {
      const exists = prev.users.some(
        (u) => u.id === user.id || u.email.toLowerCase() === normalizedEmail
      );
      const nextUsers = exists
        ? prev.users.map((u) =>
            u.id === user.id || u.email.toLowerCase() === normalizedEmail
              ? { ...u, ...user, email: normalizedEmail }
              : u
          )
        : [{ ...user, email: normalizedEmail }, ...prev.users];
      return {
        ...prev,
        users: nextUsers,
        currentUserId: user.id,
      };
    });
  }, []);

  const setUserPasscode = useCallback((userId: string, passcode: SecretCredential) => {
    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, passcode } : u)),
    }));
  }, []);

  const setCurrentUser = useCallback((userId: string | null) => {
    setStore((prev) => ({ ...prev, currentUserId: userId }));
  }, []);

  // Sales & POS
  const saveSale = useCallback(
    (input: SaleInput): { ok: boolean; error?: string; sale?: Sale } => {
      if (
        !input.id &&
        currentPlan.recordLimit !== null &&
        usageCount >= currentPlan.recordLimit
      ) {
        return {
          ok: false,
          error: `You have reached your ${currentPlan.name} plan limit of ${currentPlan.recordLimit} records. Upgrade to continue recording sales.`,
        };
      }

      const now = new Date().toISOString();
      const totals = calculateSaleTotals(input.items, input.discount, input.taxRate);
      const trimmedName = input.customerName.trim();
      const trimmedPhone = (input.customerPhone || '').trim();
      const trimmedEmail = (input.customerEmail || '').trim();

      const existingSale = input.id
        ? activeBusiness.sales.find((s) => s.id === input.id)
        : undefined;

      // Authoritative stock check: refuse to record sales for out-of-stock or unstocked items
      if (input.status !== 'refunded') {
        const requestedByProduct = new Map<string, { prod: Product; qty: number }>();
        const findMatchingProduct = (item: SaleLineItem): Product | undefined => {
          if (item.productId) {
            const byId = activeBusiness.products.find((p) => p.id === item.productId);
            if (byId) return byId;
          }
          const lower = item.name.trim().toLowerCase();
          const codeLower = (item.batchCode || '').trim().toLowerCase();
          return activeBusiness.products.find(
            (p) =>
              p.name.trim().toLowerCase() === lower ||
              (codeLower &&
                ((p.batchCode || '').trim().toLowerCase() === codeLower ||
                  (p.barcode || '').trim().toLowerCase() === codeLower ||
                  p.sku.trim().toLowerCase() === codeLower))
          );
        };

        for (const item of input.items) {
          const itemName = item.name.trim();
          if (!itemName) continue;
          const matchedProd = findMatchingProduct(item);
          if (!matchedProd) {
            const matchedService = activeBusiness.services.find(
              (s) => s.active && s.name.trim().toLowerCase() === itemName.toLowerCase()
            );
            if (!matchedService) {
              return {
                ok: false,
                error: `"${itemName}" is not in stock. Add it to Inventory with stock quantity before selling.`,
              };
            }
            continue;
          }
          if (typeof matchedProd.stockQty === 'number') {
            const curr = requestedByProduct.get(matchedProd.id) ?? { prod: matchedProd, qty: 0 };
            curr.qty += Math.max(0, Number(item.quantity) || 0);
            requestedByProduct.set(matchedProd.id, curr);
          }
        }

        for (const { prod, qty } of requestedByProduct.values()) {
          const previouslySold = existingSale
            ? existingSale.items
                .filter((i) => i.productId === prod.id)
                .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)
            : 0;
          const availableQty = (prod.stockQty ?? 0) + previouslySold;
          if (availableQty <= 0) {
            return {
              ok: false,
              error: `"${prod.name}" is not in stock (0 available). Cannot record sale until restocked.`,
            };
          }
          if (qty > availableQty) {
            return {
              ok: false,
              error: `"${prod.name}" has only ${availableQty} in stock (requested ${qty}). Reduce quantity or restock first.`,
            };
          }
        }
      }

      let customerId = input.customerId?.trim() || '';
      const existingByName = !customerId
        ? activeBusiness.customers.find(
            (c) => c.name.toLowerCase() === trimmedName.toLowerCase()
          )
        : undefined;
      if (existingByName) customerId = existingByName.id;

      const resolvedPaid =
        typeof input.amountPaid === 'number'
          ? round2(Math.min(totals.total, Math.max(0, input.amountPaid)))
          : input.status === 'paid'
          ? totals.total
          : 0;

      let resolvedStatus = input.status;
      if (input.status !== 'refunded') {
        if (resolvedPaid >= totals.total && totals.total > 0) {
          resolvedStatus = 'paid';
        } else if (resolvedPaid > 0 && resolvedPaid < totals.total) {
          resolvedStatus = 'partial';
        } else if (input.status === 'credit' || input.paymentMethod === 'Credit') {
          resolvedStatus = 'credit';
        } else if (input.status === 'overdue') {
          resolvedStatus = 'overdue';
        } else if (input.status === 'pending') {
          resolvedStatus = 'pending';
        } else {
          resolvedStatus = 'unpaid';
        }
      }

      let resolvedCustomerId = customerId;
      let newCustomerRecord: Customer | null = null;
      if (!resolvedCustomerId) {
        newCustomerRecord = {
          id: generateId('cust'),
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          company: '',
          address: '',
          city: input.location.trim(),
          notes: '',
          createdAt: now.slice(0, 10),
        };
        resolvedCustomerId = newCustomerRecord.id;
      }

      const invoiceNumber =
        input.invoiceNumber?.trim() ||
        existingSale?.invoiceNumber ||
        generateNextInvoiceNumber(activeBusiness.sales, activeBusiness.settings.invoicePrefix);

      const initialPayments: PaymentRecord[] =
        !input.id && resolvedPaid > 0
          ? [
              {
                id: generateId('pay'),
                date: input.date,
                amount: resolvedPaid,
                method: input.paymentMethod,
                note: resolvedPaid < totals.total ? 'Partial payment' : 'Full payment',
                recordedByName: input.recordedByName || 'Owner',
                createdAt: now,
              },
            ]
          : [];

      const savedSale: Sale = input.id
        ? {
            id: input.id,
            invoiceNumber,
            date: input.date,
            customerId: resolvedCustomerId,
            customerName: trimmedName,
            items: input.items,
            discount: totals.discount,
            taxRate: input.taxRate,
            subtotal: totals.subtotal,
            taxAmount: totals.taxAmount,
            total: totals.total,
            totalCost: totals.totalCost,
            amountPaid: resolvedPaid,
            payments: existingSale?.payments || [],
            status: resolvedStatus,
            paymentMethod: input.paymentMethod,
            channel: input.channel,
            location: input.location.trim(),
            notes: input.notes.trim(),
            refundedAt: existingSale?.refundedAt,
            refundReason: existingSale?.refundReason,
            recordedById: input.recordedById ?? existingSale?.recordedById,
            recordedByName: input.recordedByName ?? existingSale?.recordedByName,
            createdAt: existingSale?.createdAt || now,
            updatedAt: now,
          }
        : {
            id: generateId('sale'),
            invoiceNumber,
            date: input.date,
            customerId: resolvedCustomerId,
            customerName: trimmedName,
            items: input.items,
            discount: totals.discount,
            taxRate: input.taxRate,
            subtotal: totals.subtotal,
            taxAmount: totals.taxAmount,
            total: totals.total,
            totalCost: totals.totalCost,
            amountPaid: resolvedPaid,
            payments: initialPayments,
            status: resolvedStatus,
            paymentMethod: input.paymentMethod,
            channel: input.channel,
            location: input.location.trim(),
            notes: input.notes.trim(),
            recordedById: input.recordedById,
            recordedByName: input.recordedByName,
            createdAt: now,
            updatedAt: now,
          };

      updateActiveBusiness((prev) => {
        const nextCustomers = newCustomerRecord
          ? [newCustomerRecord, ...prev.customers]
          : prev.customers.map((c) =>
              c.id === resolvedCustomerId
                ? {
                    ...c,
                    phone: trimmedPhone || c.phone,
                    email: trimmedEmail || c.email,
                  }
                : c
            );

        if (input.id) {
          return {
            ...prev,
            customers: nextCustomers,
            sales: prev.sales.map((s) => (s.id === input.id ? savedSale : s)),
            activityLogs: appendActivity(
              prev,
              'sale',
              `Updated sale ${savedSale.invoiceNumber} (${savedSale.customerName})`,
              input.recordedByName || 'Owner'
            ),
          };
        }

        // Deduct sold quantities from inventory automatically
        const nextMovements: StockMovement[] = [];
        const nextProducts = prev.products.map((prod) => {
          const soldQty = input.items
            .filter((i) => i.productId === prod.id)
            .reduce((sum, i) => sum + i.quantity, 0);
          if (soldQty > 0 && typeof prod.stockQty === 'number') {
            const prevQty = prod.stockQty;
            const newQty = Math.max(0, prevQty - soldQty);
            nextMovements.push({
              id: generateId('mv'),
              productId: prod.id,
              productName: prod.name,
              type: 'sale',
              quantityChange: -soldQty,
              previousQty: prevQty,
              newQty,
              reference: savedSale.invoiceNumber,
              note: `Sold to ${trimmedName}`,
              recordedByName: input.recordedByName || 'Owner',
              createdAt: now,
            });
            return { ...prod, stockQty: newQty };
          }
          return prod;
        });

        return {
          ...prev,
          customers: nextCustomers,
          products: nextProducts,
          stockMovements: [...nextMovements, ...prev.stockMovements].slice(0, 300),
          sales: [savedSale, ...prev.sales],
          activityLogs: appendActivity(
            prev,
            'sale',
            `Recorded sale ${savedSale.invoiceNumber} — ${trimmedName}`,
            input.recordedByName || 'Owner'
          ),
        };
      });

      return { ok: true, sale: savedSale };
    },
    [
      activeBusiness.customers,
      activeBusiness.products,
      activeBusiness.services,
      activeBusiness.sales,
      activeBusiness.settings.invoicePrefix,
      currentPlan,
      usageCount,
      updateActiveBusiness,
    ]
  );

  const recordSalePayment = useCallback(
    (
      saleId: string,
      amount: number,
      method: PaymentMethod,
      note = '',
      actorName = 'Owner'
    ) => {
      if (amount <= 0) return;
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => {
        const target = prev.sales.find((s) => s.id === saleId);
        if (!target) return prev;
        const payment: PaymentRecord = {
          id: generateId('pay'),
          date: todayISO(),
          amount: round2(amount),
          method,
          note: note.trim() || undefined,
          recordedByName: actorName,
          createdAt: now,
        };
        const newPaid = round2(Math.min(target.total, getSalePaid(target) + amount));
        const nextStatus: SaleStatus =
          newPaid >= target.total ? 'paid' : 'partial';
        return {
          ...prev,
          sales: prev.sales.map((s) =>
            s.id === saleId
              ? {
                  ...s,
                  amountPaid: newPaid,
                  status: nextStatus,
                  payments: [payment, ...(s.payments || [])],
                  updatedAt: now,
                }
              : s
          ),
          activityLogs: appendActivity(
            prev,
            'payment',
            `Payment recorded on ${target.invoiceNumber} (${method})`,
            actorName
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const refundSale = useCallback(
    (saleId: string, reason = '', actorName = 'Owner') => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => {
        const target = prev.sales.find((s) => s.id === saleId);
        if (!target || target.status === 'refunded') return prev;
        // Restore sold quantities
        const restockMoves: StockMovement[] = [];
        const nextProducts = prev.products.map((prod) => {
          const soldQty = target.items
            .filter((i) => i.productId === prod.id)
            .reduce((sum, i) => sum + i.quantity, 0);
          if (soldQty > 0 && typeof prod.stockQty === 'number') {
            const prevQty = prod.stockQty;
            const newQty = prevQty + soldQty;
            restockMoves.push({
              id: generateId('mv'),
              productId: prod.id,
              productName: prod.name,
              type: 'refund',
              quantityChange: soldQty,
              previousQty: prevQty,
              newQty,
              reference: target.invoiceNumber,
              note: reason || 'Refund return',
              recordedByName: actorName,
              createdAt: now,
            });
            return { ...prod, stockQty: newQty };
          }
          return prod;
        });

        return {
          ...prev,
          products: nextProducts,
          stockMovements: [...restockMoves, ...prev.stockMovements].slice(0, 300),
          sales: prev.sales.map((s) =>
            s.id === saleId
              ? {
                  ...s,
                  status: 'refunded',
                  refundedAt: now,
                  refundReason: reason.trim() || 'Customer refund',
                  updatedAt: now,
                }
              : s
          ),
          activityLogs: appendActivity(
            prev,
            'refund',
            `Refunded ${target.invoiceNumber}${reason ? ` — ${reason}` : ''}`,
            actorName
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const updateSaleStatus = useCallback(
    (saleId: string, status: SaleStatus, actorName = 'Owner') => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => ({
        ...prev,
        sales: prev.sales.map((s) => {
          if (s.id !== saleId) return s;
          const nextPaid = status === 'paid' ? s.total : getSalePaid(s);
          const payments =
            status === 'paid' && getSaleBalance(s) > 0
              ? [
                  {
                    id: generateId('pay'),
                    date: todayISO(),
                    amount: getSaleBalance(s),
                    method: s.paymentMethod,
                    note: 'Marked paid',
                    recordedByName: actorName,
                    createdAt: now,
                  },
                  ...(s.payments || []),
                ]
              : s.payments || [];
          return { ...s, status, amountPaid: nextPaid, payments, updatedAt: now };
        }),
        activityLogs: appendActivity(prev, 'sale', `Updated sale status to ${status}`, actorName),
      }));
    },
    [updateActiveBusiness]
  );

  const updateSaleSeller = useCallback(
    (saleId: string, sellerName: string) => {
      const cleaned = sellerName.trim();
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => ({
        ...prev,
        sales: prev.sales.map((s) =>
          s.id === saleId
            ? { ...s, recordedByName: cleaned || undefined, updatedAt: now }
            : s
        ),
      }));
    },
    [updateActiveBusiness]
  );

  const deleteSale = useCallback(
    (saleId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        sales: prev.sales.filter((s) => s.id !== saleId),
      }));
    },
    [updateActiveBusiness]
  );

  // Customers
  const saveCustomer = useCallback(
    (input: Omit<Customer, 'id' | 'createdAt'> & { id?: string }) => {
      const now = todayISO();
      updateActiveBusiness((prev) => {
        if (input.id) {
          const updatedName = input.name.trim();
          return {
            ...prev,
            customers: prev.customers.map((c) =>
              c.id === input.id
                ? {
                    ...c,
                    name: updatedName,
                    email: input.email.trim(),
                    phone: input.phone.trim(),
                    company: input.company.trim(),
                    address: (input.address || '').trim(),
                    city: input.city.trim(),
                    creditLimit: input.creditLimit,
                    notes: input.notes.trim(),
                  }
                : c
            ),
            sales: prev.sales.map((s) =>
              s.customerId === input.id ? { ...s, customerName: updatedName } : s
            ),
          };
        }
        const newCustomer: Customer = {
          id: generateId('cust'),
          name: input.name.trim(),
          email: input.email.trim(),
          phone: input.phone.trim(),
          company: input.company.trim(),
          address: (input.address || '').trim(),
          city: input.city.trim(),
          creditLimit: input.creditLimit,
          notes: input.notes.trim(),
          createdAt: now,
        };
        return {
          ...prev,
          customers: [newCustomer, ...prev.customers],
          activityLogs: appendActivity(prev, 'customer', `Added customer ${newCustomer.name}`),
        };
      });
    },
    [updateActiveBusiness]
  );

  const deleteCustomer = useCallback(
    (customerId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== customerId),
      }));
    },
    [updateActiveBusiness]
  );

  // Suppliers
  const saveSupplier = useCallback(
    (input: Omit<Supplier, 'id' | 'createdAt'> & { id?: string }) => {
      const now = todayISO();
      updateActiveBusiness((prev) => {
        if (input.id) {
          return {
            ...prev,
            suppliers: prev.suppliers.map((s) =>
              s.id === input.id ? { ...s, ...input, name: input.name.trim() } : s
            ),
          };
        }
        const created: Supplier = {
          ...input,
          id: generateId('sup'),
          name: input.name.trim(),
          createdAt: now,
        };
        return {
          ...prev,
          suppliers: [created, ...prev.suppliers],
          activityLogs: appendActivity(prev, 'product', `Added supplier ${created.name}`),
        };
      });
    },
    [updateActiveBusiness]
  );

  const deleteSupplier = useCallback(
    (supplierId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        suppliers: prev.suppliers.filter((s) => s.id !== supplierId),
      }));
    },
    [updateActiveBusiness]
  );

  // Products & Stock Movements
  const saveProduct = useCallback(
    (
      input: Omit<Product, 'id' | 'createdAt'> & { id?: string }
    ): { ok: boolean; error?: string } => {
      if (
        !input.id &&
        currentPlan.recordLimit !== null &&
        usageCount >= currentPlan.recordLimit
      ) {
        return {
          ok: false,
          error: `You have reached your ${currentPlan.name} plan limit of ${currentPlan.recordLimit} records. Upgrade to upload more products.`,
        };
      }

      const today = todayISO();
      const nowIso = new Date().toISOString();
      updateActiveBusiness((prev) => {
        if (input.id) {
          return {
            ...prev,
            products: prev.products.map((p) =>
              p.id === input.id
                ? {
                    ...p,
                    ...input,
                    name: input.name.trim(),
                    sku: input.sku.trim().toUpperCase(),
                    barcode: (input.barcode || input.batchCode || input.sku).trim().toUpperCase(),
                    batchCode: input.batchCode.trim().toUpperCase(),
                    expiryDate: input.expiryDate?.trim() || undefined,
                    category: input.category.trim() || 'General',
                    subcategory: input.subcategory?.trim() || undefined,
                    unitPrice: Math.max(0, input.unitPrice),
                    unitCost: Math.max(0, input.unitCost),
                    description: input.description.trim(),
                  }
                : p
            ),
            activityLogs: appendActivity(prev, 'product', `Updated product ${input.name}`),
          };
        }
        const generatedSku =
          input.sku.trim().toUpperCase() || `ITEM-${prev.products.length + 101}`;
        const newProduct: Product = {
          ...input,
          id: generateId('prod'),
          name: input.name.trim(),
          sku: generatedSku,
          barcode: (input.barcode || input.batchCode || generatedSku).trim().toUpperCase(),
          batchCode: input.batchCode.trim().toUpperCase(),
          expiryDate: input.expiryDate?.trim() || undefined,
          lowStockThreshold: input.lowStockThreshold ?? 5,
          category: input.category.trim() || 'General',
          subcategory: input.subcategory?.trim() || undefined,
          unitPrice: Math.max(0, input.unitPrice),
          unitCost: Math.max(0, input.unitCost),
          description: input.description.trim(),
          createdAt: today,
        };
        const initialMove: StockMovement[] =
          typeof newProduct.stockQty === 'number' && newProduct.stockQty > 0
            ? [
                {
                  id: generateId('mv'),
                  productId: newProduct.id,
                  productName: newProduct.name,
                  type: 'initial',
                  quantityChange: newProduct.stockQty,
                  previousQty: 0,
                  newQty: newProduct.stockQty,
                  toLocation: newProduct.location || prev.settings.defaultLocation,
                  note: 'Initial stock',
                  recordedByName: 'Owner',
                  createdAt: nowIso,
                },
              ]
            : [];
        return {
          ...prev,
          products: [newProduct, ...prev.products],
          stockMovements: [...initialMove, ...prev.stockMovements].slice(0, 300),
          activityLogs: appendActivity(prev, 'product', `Added product ${newProduct.name}`),
        };
      });
      return { ok: true };
    },
    [currentPlan, usageCount, updateActiveBusiness]
  );

  const adjustProductStock = useCallback(
    (input: StockAdjustInput) => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => {
        const prod = prev.products.find((p) => p.id === input.productId);
        if (!prod) return prev;
        const prevQty = typeof prod.stockQty === 'number' ? prod.stockQty : 0;
        const newQty =
          input.type === 'transfer'
            ? prevQty
            : Math.max(0, prevQty + input.quantityChange);
        const mv: StockMovement = {
          id: generateId('mv'),
          productId: prod.id,
          productName: prod.name,
          type: input.type,
          quantityChange: input.quantityChange,
          previousQty: prevQty,
          newQty,
          fromLocation: input.fromLocation,
          toLocation: input.toLocation,
          note: input.note,
          recordedByName: input.actorName,
          createdAt: now,
        };
        return {
          ...prev,
          products: prev.products.map((p) =>
            p.id === input.productId
              ? {
                  ...p,
                  stockQty: newQty,
                  unitPrice:
                    typeof input.newUnitPrice === 'number' &&
                    Number.isFinite(input.newUnitPrice) &&
                    input.newUnitPrice >= 0
                      ? input.newUnitPrice
                      : p.unitPrice,
                  unitCost:
                    typeof input.newUnitCost === 'number' &&
                    Number.isFinite(input.newUnitCost) &&
                    input.newUnitCost >= 0
                      ? input.newUnitCost
                      : p.unitCost,
                  location:
                    input.type === 'transfer' && input.toLocation
                      ? input.toLocation
                      : p.location,
                }
              : p
          ),
          stockMovements: [mv, ...prev.stockMovements].slice(0, 300),
          activityLogs: appendActivity(
            prev,
            'stock',
            `${input.type === 'transfer' ? 'Transferred' : 'Adjusted'} ${prod.name} (${input.quantityChange > 0 ? '+' : ''}${input.quantityChange})`,
            input.actorName
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const addProductsBulk = useCallback(
    (rows: ParsedProductRow[]): { ok: boolean; added: number; error?: string } => {
      if (rows.length === 0) {
        return { ok: false, added: 0, error: 'No valid products found to upload.' };
      }

      if (
        currentPlan.recordLimit !== null &&
        usageCount + rows.length > currentPlan.recordLimit
      ) {
        const left = Math.max(0, currentPlan.recordLimit - usageCount);
        return {
          ok: false,
          added: 0,
          error: `Only ${left} record slots remain on the ${currentPlan.name} plan (${currentPlan.recordLimit} max). Upgrade to upload all ${rows.length} products.`,
        };
      }

      const now = new Date().toISOString();
      const stamp = Date.now().toString(36);
      updateActiveBusiness((prev) => {
        const startIdx = prev.products.length + 101;
        const created: Product[] = rows.map((row, idx) => {
          const sku = row.sku.trim().toUpperCase() || `ITEM-${startIdx + idx}`;
          const batch = row.batchCode.trim().toUpperCase();
          return {
            id: `prod_${stamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            name: row.name.trim(),
            sku,
            barcode: batch || sku,
            batchCode: batch,
            expiryDate: row.expiryDate?.trim() || undefined,
            stockQty: typeof row.stockQty === 'number' && Number.isFinite(row.stockQty) ? Math.max(0, Math.round(row.stockQty)) : 0,
            lowStockThreshold: 5,
            location: prev.settings.defaultLocation,
            category: row.category.trim() || 'General',
            unitPrice: Math.max(0, Number.isFinite(row.unitPrice) ? row.unitPrice : 0),
            unitCost: Math.max(0, Number.isFinite(row.unitCost) ? row.unitCost : 0),
            active: true,
            description: row.description.trim(),
            createdAt: now,
          };
        });
        return {
          ...prev,
          products: [...created, ...prev.products],
          activityLogs: appendActivity(
            prev,
            'product',
            `Bulk recorded ${created.length.toLocaleString()} product${created.length === 1 ? '' : 's'}`
          ),
        };
      });
      return { ok: true, added: rows.length };
    },
    [currentPlan, usageCount, updateActiveBusiness]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
      }));
    },
    [updateActiveBusiness]
  );

  const toggleProductActive = useCallback(
    (productId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? { ...p, active: !p.active } : p
        ),
      }));
    },
    [updateActiveBusiness]
  );

  // Expenses
  const saveExpense = useCallback(
    (input: Omit<Expense, 'id' | 'createdAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => {
        if (input.id) {
          return {
            ...prev,
            expenses: prev.expenses.map((e) =>
              e.id === input.id ? { ...e, ...input, amount: Math.max(0, round2(input.amount)) } : e
            ),
            activityLogs: appendActivity(
              prev,
              'expense',
              `Updated expense: ${input.description}`,
              input.recordedByName || 'Owner'
            ),
          };
        }
        const created: Expense = {
          ...input,
          id: generateId('exp'),
          amount: Math.max(0, round2(input.amount)),
          createdAt: now,
        };
        return {
          ...prev,
          expenses: [created, ...prev.expenses],
          activityLogs: appendActivity(
            prev,
            'expense',
            `Recorded expense: ${created.description}`,
            input.recordedByName || 'Owner'
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const deleteExpense = useCallback(
    (expenseId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== expenseId),
      }));
    },
    [updateActiveBusiness]
  );

  // Services & Appointments
  const saveService = useCallback(
    (input: Omit<ServiceItem, 'id' | 'createdAt'> & { id?: string }) => {
      const now = todayISO();
      updateActiveBusiness((prev) => {
        if (input.id) {
          return {
            ...prev,
            services: prev.services.map((s) =>
              s.id === input.id ? { ...s, ...input } : s
            ),
          };
        }
        const created: ServiceItem = {
          ...input,
          id: generateId('svc'),
          createdAt: now,
        };
        return {
          ...prev,
          services: [created, ...prev.services],
          activityLogs: appendActivity(prev, 'appointment', `Added service ${created.name}`),
        };
      });
    },
    [updateActiveBusiness]
  );

  const deleteService = useCallback(
    (serviceId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        services: prev.services.filter((s) => s.id !== serviceId),
      }));
    },
    [updateActiveBusiness]
  );

  const saveAppointment = useCallback(
    (
      input: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ) => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => {
        if (input.id) {
          return {
            ...prev,
            appointments: prev.appointments.map((a) =>
              a.id === input.id ? { ...a, ...input, updatedAt: now } : a
            ),
            activityLogs: appendActivity(
              prev,
              'appointment',
              `Updated booking for ${input.customerName} (${input.status})`
            ),
          };
        }
        const created: Appointment = {
          ...input,
          id: generateId('appt'),
          createdAt: now,
          updatedAt: now,
        };
        return {
          ...prev,
          appointments: [created, ...prev.appointments],
          activityLogs: appendActivity(
            prev,
            'appointment',
            `Booked ${created.serviceName} for ${created.customerName}`
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const updateAppointmentStatus = useCallback(
    (id: string, status: AppointmentStatus) => {
      const now = new Date().toISOString();
      updateActiveBusiness((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id ? { ...a, status, updatedAt: now } : a
        ),
        activityLogs: appendActivity(prev, 'appointment', `Appointment marked ${status}`),
      }));
    },
    [updateActiveBusiness]
  );

  const deleteAppointment = useCallback(
    (id: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        appointments: prev.appointments.filter((a) => a.id !== id),
      }));
    },
    [updateActiveBusiness]
  );

  // Scan logs
  const addScanLog = useCallback(
    (entry: Omit<ScanLogEntry, 'id' | 'scannedAt'>) => {
      const log: ScanLogEntry = {
        ...entry,
        id: generateId('scan'),
        scannedAt: new Date().toISOString(),
      };
      updateActiveBusiness((prev) => ({
        ...prev,
        scanLogs: [log, ...prev.scanLogs].slice(0, 100),
      }));
    },
    [updateActiveBusiness]
  );

  const clearScanLogs = useCallback(() => {
    updateActiveBusiness((prev) => ({ ...prev, scanLogs: [] }));
  }, [updateActiveBusiness]);

  // Settings & Billing
  const updateSettings = useCallback(
    (patch: Partial<BusinessSettings>) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
          reminders: patch.reminders
            ? { ...prev.settings.reminders, ...patch.reminders }
            : prev.settings.reminders,
        },
        activityLogs: appendActivity(prev, 'business', 'Updated business profile & settings'),
      }));
    },
    [updateActiveBusiness]
  );

  const selectPlan = useCallback(
    (
      planId: string,
      billingMethod?: BillingMethod,
      meta?: { reference?: string; amount?: number; currency?: string }
    ) => {
      const plan = getPlanFromList(store.plans, planId);
      const now = new Date().toISOString();
      const today = todayISO();
      const expiresAt = plan.priceMonthly > 0 ? daysFromNowISO(30) : undefined;
      setStore((prev) => {
        const biz = prev.businesses.find((b) => b.id === prev.activeBusinessId);
        if (!biz) return prev;
        const paymentEntry =
          plan.priceMonthly > 0 && billingMethod
            ? {
                id: generateId('ppay'),
                businessId: biz.id,
                businessName: biz.settings.businessName,
                planId: plan.id,
                planName: plan.name,
                amount:
                  typeof meta?.amount === 'number' && Number.isFinite(meta.amount)
                    ? meta.amount
                    : plan.priceMonthly,
                currency: meta?.currency || 'USD',
                reference: meta?.reference,
                method: billingMethod,
                status: 'paid' as const,
                createdAt: now,
              }
            : null;
        return {
          ...prev,
          platformPayments: paymentEntry
            ? [paymentEntry, ...prev.platformPayments]
            : prev.platformPayments,
          businesses: prev.businesses.map((b) =>
            b.id === prev.activeBusinessId
              ? {
                  ...b,
                  subscription: {
                    planId: plan.id,
                    billingMethod,
                    status: 'active',
                    startedAt: today,
                    expiresAt,
                  },
                  settings: {
                    ...b.settings,
                    reminders: plan.weeklyReminders
                      ? b.settings.reminders
                      : { ...b.settings.reminders, enabled: false },
                  },
                  activityLogs: appendActivity(
                    b,
                    'subscription',
                    `Switched plan to ${plan.name}`
                  ),
                }
              : b
          ),
        };
      });
    },
    [store.plans]
  );

  // Owner & Staff
  const setOwnerAuth = useCallback(
    (config: OwnerAuthConfig) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        ownerAuth: config,
        activityLogs: appendActivity(prev, 'security', 'Updated owner admin passcode'),
      }));
    },
    [updateActiveBusiness]
  );

  const saveStaff = useCallback(
    (input: StaffInput): { ok: boolean; error?: string; member?: StaffMember } => {
      if (!input.id && activeBusiness.staff.length >= MAX_STAFF_PER_BUSINESS) {
        return {
          ok: false,
          error: `Maximum of ${MAX_STAFF_PER_BUSINESS} staff reached for this business. Remove an inactive account to add another.`,
        };
      }
      const today = todayISO();
      if (input.id) {
        const existing = activeBusiness.staff.find((m) => m.id === input.id);
        if (!existing) {
          return { ok: false, error: 'Staff member not found.' };
        }
        const updatedMember: StaffMember = {
          ...existing,
          name: input.name.trim(),
          role: input.role,
          phone: input.phone.trim(),
          email: input.email.trim(),
          branch: input.branch.trim(),
          active: input.active,
          permissions: input.permissions,
          inviteToken: existing.inviteToken || generateSecureToken(10),
          oneTimePassword: input.oneTimePassword ?? existing.oneTimePassword,
          otpUsed: input.oneTimePassword ? false : existing.otpUsed,
          mustSetPasscode:
            typeof input.mustSetPasscode === 'boolean'
              ? input.mustSetPasscode
              : existing.mustSetPasscode,
          pin: input.clearPin ? undefined : input.pin ?? existing.pin,
        };
        updateActiveBusiness((prev) => ({
          ...prev,
          staff: prev.staff.map((m) => (m.id === input.id ? updatedMember : m)),
          activityLogs: appendActivity(prev, 'staff', `Updated staff member ${updatedMember.name}`),
        }));
        return { ok: true, member: updatedMember };
      }

      const member: StaffMember = {
        id: generateId('staff'),
        name: input.name.trim(),
        role: input.role,
        phone: input.phone.trim(),
        email: input.email.trim(),
        branch: input.branch.trim(),
        active: input.active,
        permissions: input.permissions,
        sessionVersion: 1,
        inviteToken: generateSecureToken(10),
        oneTimePassword: input.oneTimePassword,
        otpUsed: false,
        mustSetPasscode: input.mustSetPasscode ?? false,
        pin: input.pin,
        createdAt: today,
      };
      updateActiveBusiness((prev) => ({
        ...prev,
        staff: [member, ...prev.staff],
        activityLogs: appendActivity(
          prev,
          'staff',
          `Added staff member ${member.name} (${member.role})`
        ),
      }));
      return { ok: true, member };
    },
    [activeBusiness.staff, updateActiveBusiness]
  );

  const regenerateBusinessInviteCode = useCallback(
    (businessId?: string) => {
      const nextCode = generateSecureToken(8);
      setStore((prev) => ({
        ...prev,
        businesses: prev.businesses.map((b) =>
          b.id === (businessId || prev.activeBusinessId)
            ? {
                ...b,
                staffInviteCode: nextCode,
                activityLogs: appendActivity(
                  b,
                  'security',
                  'Regenerated business staff invite link'
                ),
              }
            : b
        ),
      }));
      return nextCode;
    },
    []
  );

  const resetStaffInvite = useCallback(
    (
      staffId: string,
      otpHash: SecretCredential,
      pinHash?: SecretCredential
    ): { ok: boolean; inviteToken?: string } => {
      const newToken = generateSecureToken(10);
      updateActiveBusiness((prev) => ({
        ...prev,
        staff: prev.staff.map((m) =>
          m.id === staffId
            ? {
                ...m,
                inviteToken: newToken,
                oneTimePassword: otpHash,
                otpUsed: false,
                pin: pinHash ?? m.pin,
                sessionVersion: (m.sessionVersion || 1) + 1,
              }
            : m
        ),
        activityLogs: appendActivity(
          prev,
          'security',
          'Regenerated staff invite link and one-time password'
        ),
      }));
      return { ok: true, inviteToken: newToken };
    },
    [updateActiveBusiness]
  );

  const completeStaffInviteLogin = useCallback(
    (
      businessId: string,
      staffId: string,
      options: { usedOtp?: boolean; newPin?: SecretCredential } = {}
    ) => {
      const now = new Date().toISOString();
      setStore((prev) => ({
        ...prev,
        activeBusinessId: businessId,
        businesses: prev.businesses.map((b) =>
          b.id === businessId
            ? {
                ...b,
                staff: b.staff.map((m) =>
                  m.id === staffId
                    ? {
                        ...m,
                        lastActiveAt: now,
                        otpUsed: options.usedOtp ? true : m.otpUsed,
                        pin: options.newPin ?? m.pin,
                        mustSetPasscode: options.newPin ? false : m.mustSetPasscode,
                      }
                    : m
                ),
              }
            : b
        ),
      }));
    },
    []
  );

  const toggleStaffActive = useCallback(
    (staffId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        staff: prev.staff.map((m) =>
          m.id === staffId ? { ...m, active: !m.active } : m
        ),
        activityLogs: appendActivity(prev, 'staff', 'Toggled staff access status'),
      }));
    },
    [updateActiveBusiness]
  );

  const revokeStaffSessions = useCallback(
    (staffId: string) => {
      updateActiveBusiness((prev) => {
        const target = prev.staff.find((m) => m.id === staffId);
        return {
          ...prev,
          staff: prev.staff.map((m) =>
            m.id === staffId
              ? { ...m, sessionVersion: (m.sessionVersion || 1) + 1 }
              : m
          ),
          activityLogs: appendActivity(
            prev,
            'security',
            `Revoked active sessions for ${target?.name || 'staff'}`
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  const removeStaff = useCallback(
    (staffId: string) => {
      updateActiveBusiness((prev) => {
        const target = prev.staff.find((m) => m.id === staffId);
        return {
          ...prev,
          staff: prev.staff.filter((m) => m.id !== staffId),
          activityLogs: appendActivity(
            prev,
            'staff',
            `Removed staff member ${target?.name || ''}`
          ),
        };
      });
    },
    [updateActiveBusiness]
  );

  // Held Orders
  const saveHeldOrder = useCallback(
    (input: Omit<HeldOrder, 'id' | 'updatedAt'> & { id?: string }): HeldOrder => {
      const now = new Date().toISOString();
      const order: HeldOrder = {
        ...input,
        id: input.id || generateId('hold'),
        updatedAt: now,
      };
      updateActiveBusiness((prev) => {
        const exists = prev.heldOrders.some((h) => h.id === order.id);
        return {
          ...prev,
          heldOrders: exists
            ? prev.heldOrders.map((h) => (h.id === order.id ? order : h))
            : [order, ...prev.heldOrders],
        };
      });
      return order;
    },
    [updateActiveBusiness]
  );

  const deleteHeldOrder = useCallback(
    (orderId: string) => {
      updateActiveBusiness((prev) => ({
        ...prev,
        heldOrders: prev.heldOrders.filter((h) => h.id !== orderId),
      }));
    },
    [updateActiveBusiness]
  );

  // Notifications (computed dynamically from live data + read IDs)
  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];
    const readSet = new Set(activeBusiness.readNotificationIds || []);
    const today = todayISO();
    const soon = daysFromNowISO(30);

    for (const prod of activeBusiness.products) {
      const threshold = prod.lowStockThreshold ?? 5;
      if (typeof prod.stockQty === 'number' && prod.stockQty <= threshold) {
        const id = `low_${prod.id}_${prod.stockQty}`;
        items.push({
          id,
          category: 'low_stock',
          title: prod.stockQty === 0 ? 'Out of stock' : 'Low stock alert',
          message: `${prod.name} has ${prod.stockQty} left in stock.`,
          severity: prod.stockQty === 0 ? 'danger' : 'warning',
          read: readSet.has(id),
          createdAt: prod.createdAt,
          targetSection: 'products',
        });
      }
      if (prod.expiryDate && prod.expiryDate <= soon) {
        const expired = prod.expiryDate < today;
        const id = `exp_${prod.id}_${prod.expiryDate}`;
        items.push({
          id,
          category: 'expiring',
          title: expired ? 'Product expired' : 'Expiring soon',
          message: `${prod.name} (${prod.batchCode || prod.sku}) expires ${prod.expiryDate}.`,
          severity: expired ? 'danger' : 'warning',
          read: readSet.has(id),
          createdAt: prod.expiryDate,
          targetSection: 'products',
        });
      }
    }

    for (const sale of activeBusiness.sales) {
      const bal = getSaleBalance(sale);
      if (bal > 0 && sale.status !== 'refunded') {
        const id = `bal_${sale.id}_${bal}`;
        items.push({
          id,
          category: 'payment',
          title:
            sale.status === 'overdue'
              ? 'Overdue balance'
              : sale.status === 'credit'
              ? 'Credit sale balance'
              : 'Outstanding payment',
          message: `${sale.invoiceNumber} · ${sale.customerName} owes ${bal.toFixed(2)}.`,
          severity: sale.status === 'overdue' ? 'danger' : 'warning',
          read: readSet.has(id),
          createdAt: sale.updatedAt,
          targetSection: 'sales',
        });
      }
    }

    for (const appt of activeBusiness.appointments) {
      if (
        (appt.status === 'scheduled' || appt.status === 'confirmed') &&
        appt.date === today
      ) {
        const id = `appt_${appt.id}`;
        items.push({
          id,
          category: 'appointment',
          title: 'Appointment today',
          message: `${appt.serviceName} for ${appt.customerName} at ${appt.time}.`,
          severity: 'info',
          read: readSet.has(id),
          createdAt: appt.updatedAt,
          targetSection: 'appointments',
        });
      }
    }

    if (activeBusiness.subscription.expiresAt && activeBusiness.subscription.expiresAt <= soon) {
      const id = `sub_${activeBusiness.subscription.expiresAt}`;
      items.push({
        id,
        category: 'subscription',
        title: 'Subscription renewal soon',
        message: `${currentPlan.name} plan renews on ${activeBusiness.subscription.expiresAt}.`,
        severity: 'info',
        read: readSet.has(id),
        createdAt: today,
        targetSection: 'billing',
      });
    }

    for (const act of (activeBusiness.activityLogs || []).slice(0, 10)) {
      const id = `act_${act.id}`;
      items.push({
        id,
        category: act.type === 'staff' ? 'employee' : act.type === 'sale' ? 'transaction' : 'system',
        title: act.actorName,
        message: act.message,
        severity: 'info',
        read: readSet.has(id),
        createdAt: act.createdAt,
      });
    }

    // Merge live alerts with permanently saved notifications so marking read NEVER deletes history
    const saved = activeBusiness.savedNotifications || [];
    const mergedMap = new Map<string, NotificationItem>();
    for (const oldItem of saved) {
      mergedMap.set(oldItem.id, {
        ...oldItem,
        read: readSet.has(oldItem.id) || oldItem.read,
      });
    }
    for (const liveItem of items) {
      mergedMap.set(liveItem.id, {
        ...liveItem,
        read: readSet.has(liveItem.id),
      });
    }

    return Array.from(mergedMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [activeBusiness, currentPlan.name]);

  const markNotificationRead = useCallback(
    (id: string) => {
      const target = notifications.find((n) => n.id === id);
      updateActiveBusiness((prev) => {
        const existingSaved = prev.savedNotifications || [];
        const hasSaved = existingSaved.some((n) => n.id === id);
        const nextSaved = target
          ? hasSaved
            ? existingSaved.map((n) => (n.id === id ? { ...n, read: true } : n))
            : [{ ...target, read: true }, ...existingSaved]
          : existingSaved.map((n) => (n.id === id ? { ...n, read: true } : n));
        return {
          ...prev,
          readNotificationIds: Array.from(
            new Set([...(prev.readNotificationIds || []), id])
          ).slice(-500),
          savedNotifications: nextSaved.slice(0, 500),
        };
      });
    },
    [notifications, updateActiveBusiness]
  );

  const markAllNotificationsRead = useCallback(() => {
    const ids = notifications.map((n) => n.id);
    updateActiveBusiness((prev) => {
      const merged = new Map<string, NotificationItem>();
      for (const n of prev.savedNotifications || []) {
        merged.set(n.id, { ...n, read: true });
      }
      for (const n of notifications) {
        merged.set(n.id, { ...n, read: true });
      }
      return {
        ...prev,
        readNotificationIds: Array.from(
          new Set([...(prev.readNotificationIds || []), ...ids])
        ).slice(-500),
        savedNotifications: Array.from(merged.values())
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 500),
      };
    });
  }, [notifications, updateActiveBusiness]);

  // Platform Admin Controls
  const setPlatformAuth = useCallback((config: OwnerAuthConfig) => {
    setStore((prev) => ({ ...prev, platformAuth: config }));
  }, []);

  const savePlan = useCallback((plan: PlanDefinition) => {
    setStore((prev) => {
      const exists = prev.plans.some((p) => p.id === plan.id);
      return {
        ...prev,
        plans: exists
          ? prev.plans.map((p) => (p.id === plan.id ? plan : p))
          : [...prev.plans, plan],
      };
    });
  }, []);

  const deletePlan = useCallback((planId: string) => {
    setStore((prev) => {
      if (prev.plans.length <= 1) return prev;
      return {
        ...prev,
        plans: prev.plans.filter((p) => p.id !== planId),
      };
    });
  }, []);

  const toggleBusinessSuspended = useCallback((businessId: string) => {
    setStore((prev) => ({
      ...prev,
      businesses: prev.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              suspended: !b.suspended,
              subscription: {
                ...b.subscription,
                status: !b.suspended ? 'suspended' : 'active',
              },
            }
          : b
      ),
    }));
  }, []);

  const updateBusinessSubscriptionAdmin = useCallback(
    (businessId: string, planId: string, status: BusinessTenant['subscription']['status']) => {
      setStore((prev) => ({
        ...prev,
        businesses: prev.businesses.map((b) =>
          b.id === businessId
            ? {
                ...b,
                suspended: status === 'suspended',
                subscription: { ...b.subscription, planId, status },
              }
            : b
        ),
      }));
    },
    []
  );

  const updatePlatformSettings = useCallback((patch: Partial<PlatformSettings>) => {
    setStore((prev) => ({
      ...prev,
      platformSettings: { ...prev.platformSettings, ...patch },
    }));
  }, []);

  const submitSupportRequest = useCallback((subject: string, message: string) => {
    const req: SupportRequest = {
      id: generateId('supreq'),
      businessId: activeBusiness.id,
      businessName: activeBusiness.settings.businessName,
      subject: subject.trim(),
      message: message.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    setStore((prev) => ({
      ...prev,
      supportRequests: [req, ...prev.supportRequests],
    }));
  }, [activeBusiness.id, activeBusiness.settings.businessName]);

  const updateSupportRequestStatus = useCallback(
    (id: string, status: SupportRequest['status']) => {
      setStore((prev) => ({
        ...prev,
        supportRequests: prev.supportRequests.map((r) =>
          r.id === id ? { ...r, status } : r
        ),
      }));
    },
    []
  );

  const clearAllData = useCallback(() => {
    updateActiveBusiness((prev) => ({
      ...createEmptyBusiness({ id: prev.id, ownerEmail: prev.ownerEmail }),
      staffInviteCode: prev.staffInviteCode,
      ownerAuth: prev.ownerAuth,
      staff: prev.staff,
      settings: prev.settings,
      subscription: prev.subscription,
    }));
  }, [updateActiveBusiness]);

  const importBackup = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw) as Partial<BusinessTenant>;
        if (!parsed || !Array.isArray(parsed.sales) || !Array.isArray(parsed.customers)) {
          return {
            ok: false,
            error: 'Invalid backup file. Expected sales and customers arrays.',
          };
        }
        updateActiveBusiness((prev) => ({
          ...prev,
          sales: parsed.sales || [],
          customers: parsed.customers || [],
          products: Array.isArray(parsed.products) ? parsed.products : [],
          suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
          stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          services: Array.isArray(parsed.services) ? parsed.services : [],
          appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
          scanLogs: Array.isArray(parsed.scanLogs) ? parsed.scanLogs : [],
          settings: parsed.settings
            ? {
                ...DEFAULT_SETTINGS,
                ...parsed.settings,
                reminders: {
                  ...DEFAULT_SETTINGS.reminders,
                  ...(parsed.settings.reminders || {}),
                },
              }
            : prev.settings,
        }));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not read JSON file. Please check formatting.' };
      }
    },
    [updateActiveBusiness]
  );

  return {
    store,
    data: activeBusiness,
    plans: store.plans,
    currentPlan,
    usageCount,
    remainingQuota,
    isAtLimit,
    notifications,
    unreadNotificationCount: notifications.filter((n) => !n.read).length,
    setTheme,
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
    supabaseConnected: Boolean(isSupabaseConfigured && supabase),
    supabaseUserId,
    supabaseUserEmail,
  };
}
