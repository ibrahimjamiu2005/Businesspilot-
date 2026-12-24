import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  CreditCard,
  Edit3,
  LifeBuoy,
  Link2,
  Lock,
  LogOut,
  Plus,
  Settings2,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  BusinessPilotStore,
  BusinessTenant,
  OwnerAuthConfig,
  PaystackCurrency,
  PlanDefinition,
  PlatformSettings,
  SupportRequest,
} from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { checkIsPlatformAdmin } from '../lib/supabaseSync';
import { createSaltedHash, verifySaltedHash } from '../utils/crypto';
import { formatCurrency, formatShortDate, generateId } from '../utils/format';
import { SecretInput } from './SecretInput';

interface PlatformAdminViewProps {
  store: BusinessPilotStore;
  unlocked: boolean;
  standalone?: boolean;
  onExitStandalone?: () => void;
  onUnlock: () => void;
  onLock: () => void;
  onSupabaseAdminLogin?: (authUserId: string) => Promise<void> | void;
  onSetPlatformAuth: (config: OwnerAuthConfig) => void;
  onSavePlan: (plan: PlanDefinition) => void;
  onDeletePlan: (planId: string) => void;
  onToggleBusinessSuspended: (businessId: string) => void;
  onUpdateBusinessSub: (
    businessId: string,
    planId: string,
    status: BusinessTenant['subscription']['status']
  ) => void;
  onUpdatePlatformSettings: (patch: Partial<PlatformSettings>) => void;
  onUpdateSupportStatus: (id: string, status: SupportRequest['status']) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function PlatformAdminView({
  store,
  unlocked,
  standalone = false,
  onExitStandalone,
  onUnlock,
  onLock,
  onSupabaseAdminLogin,
  onSetPlatformAuth,
  onSavePlan,
  onDeletePlan,
  onToggleBusinessSuspended,
  onUpdateBusinessSub,
  onUpdatePlatformSettings,
  onUpdateSupportStatus,
  onNotify,
}: PlatformAdminViewProps) {
  const [tab, setTab] = useState<
    'overview' | 'businesses' | 'plans' | 'payments' | 'support' | 'settings'
  >('overview');

  // Lock screen state
  const [authModeTab, setAuthModeTab] = useState<'supabase' | 'bootstrap' | 'passcode'>(
    isSupabaseConfigured ? 'supabase' : 'passcode'
  );
  const [bootstrapStatus, setBootstrapStatus] = useState<{
    supabaseAdminReady: boolean;
    bootstrapConfigured: boolean;
    claimed: boolean;
  } | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (unlocked || !isSupabaseConfigured) return;
    let cancelled = false;
    fetch('/api/admin/bootstrap-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        setBootstrapStatus({
          supabaseAdminReady: Boolean(json.supabaseAdminReady),
          bootstrapConfigured: Boolean(json.bootstrapConfigured),
          claimed: Boolean(json.claimed),
        });
      })
      .catch(() => {
        // Ignore when running purely static without backend server
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked]);

  // Plan editor state
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<PlanDefinition | null>(null);
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('0');
  const [planAudience, setPlanAudience] = useState('');
  const [planLimit, setPlanLimit] = useState('');
  const [planMaxLoc, setPlanMaxLoc] = useState('');
  const [planMaxStaff, setPlanMaxStaff] = useState('');
  const [planReminders, setPlanReminders] = useState(true);
  const [planRecommended, setPlanRecommended] = useState(false);
  const [planFeaturesText, setPlanFeaturesText] = useState('');

  const [copiedLink, setCopiedLink] = useState(false);

  const platformAdminUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/platform/admin` : '/platform/admin';

  const metrics = useMemo(() => {
    const totalBiz = store.businesses.length;
    const activeBiz = store.businesses.filter((b) => !b.suspended).length;
    const totalSalesCount = store.businesses.reduce((s, b) => s + b.sales.length, 0);
    const totalPayments = store.platformPayments.reduce((s, p) => {
      if (p.currency && p.currency !== 'USD' && store.platformSettings.paystackExchangeRate) {
        return s + p.amount / store.platformSettings.paystackExchangeRate;
      }
      return s + p.amount;
    }, 0);
    const activeMrr = store.businesses
      .filter((b) => !b.suspended && b.subscription.status === 'active')
      .reduce((sum, b) => {
        const plan = store.plans.find((p) => p.id === b.subscription.planId);
        return sum + (plan?.priceMonthly || 0);
      }, 0);
    const openSupport = store.supportRequests.filter((r) => r.status !== 'resolved').length;
    return { totalBiz, activeBiz, totalSalesCount, totalPayments, activeMrr, openSupport };
  }, [store]);

  const handleCopyPlatformLink = async () => {
    try {
      await navigator.clipboard.writeText(platformAdminUrl);
      setCopiedLink(true);
      onNotify('success', 'Copied Platform Admin login link.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify('info', 'Copy not supported in this browser.');
    }
  };

  const handleSetupPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.trim().length < 4) {
      setAuthError('Use at least 4 characters for the Platform Admin passcode.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    const credential = await createSaltedHash(passcode);
    onSetPlatformAuth({
      ownerName: ownerName.trim() || 'Platform Owner',
      credential,
      updatedAt: new Date().toISOString(),
    });
    setPasscode('');
    setConfirmPasscode('');
    onUnlock();
    onNotify('success', 'Platform Admin passcode created.');
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const ok = await verifySaltedHash(passcode, store.platformAuth?.credential);
    if (!ok) {
      setAuthError('Incorrect passcode.');
      return;
    }
    setPasscode('');
    onUnlock();
  };

  const handleSupabaseAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthError('');
    const email = adminEmail.trim().toLowerCase();
    if (!email || !adminPassword) {
      setAuthError('Enter your Supabase admin email and password.');
      return;
    }
    setAdminBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: adminPassword,
      });
      if (error || !data.user) {
        setAuthError(error?.message || 'Incorrect admin email or password.');
        return;
      }
      const allowed = await checkIsPlatformAdmin(data.user.id);
      if (!allowed) {
        await supabase.auth.signOut().catch(() => {});
        setAuthError(
          'This email is signed in, but is not yet listed in public.platform_admin_accounts in Supabase.'
        );
        return;
      }
      setAdminPassword('');
      if (onSupabaseAdminLogin) {
        await onSupabaseAdminLogin(data.user.id);
      }
      onUnlock();
      onNotify('success', 'Signed in as Platform Admin.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleBootstrapClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthError('');
    const email = adminEmail.trim().toLowerCase();
    if (!email || !adminPassword || !bootstrapSecret.trim()) {
      setAuthError('Enter your admin email, password, and one-time bootstrap secret.');
      return;
    }
    setAdminBusy(true);
    try {
      // Sign in first; if the account does not exist yet in Supabase Auth, offer signup
      let sessionToken = '';
      let userId = '';

      const signInRes = await supabase.auth.signInWithPassword({
        email,
        password: adminPassword,
      });

      if (!signInRes.error && signInRes.data.session && signInRes.data.user) {
        sessionToken = signInRes.data.session.access_token;
        userId = signInRes.data.user.id;
      } else {
        const signUpRes = await supabase.auth.signUp({
          email,
          password: adminPassword,
          options: { data: { full_name: ownerName.trim() || 'Platform Owner' } },
        });
        if (signUpRes.error) {
          setAuthError(signInRes.error?.message || signUpRes.error.message || 'Could not sign in.');
          return;
        }
        if (!signUpRes.data.session || !signUpRes.data.user) {
          setAuthError(
            'Account created! Confirm your email link from Supabase first, then return here and redeem the one-time bootstrap secret.'
          );
          return;
        }
        sessionToken = signUpRes.data.session.access_token;
        userId = signUpRes.data.user.id;
      }

      const apiRes = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          secret: bootstrapSecret.trim(),
          ownerName: ownerName.trim() || 'Platform Owner',
        }),
      });

      const payload = (await apiRes.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!apiRes.ok || !payload.ok) {
        await supabase.auth.signOut().catch(() => {});
        setAuthError(payload.error || 'Could not claim Platform Admin access.');
        return;
      }

      setAdminPassword('');
      setBootstrapSecret('');
      setBootstrapStatus((prev) =>
        prev ? { ...prev, claimed: true } : { supabaseAdminReady: true, bootstrapConfigured: true, claimed: true }
      );
      if (onSupabaseAdminLogin) {
        await onSupabaseAdminLogin(userId);
      }
      onUnlock();
      onNotify('success', 'Platform Admin access claimed. One-time bootstrap secret is now locked.');
    } finally {
      setAdminBusy(false);
    }
  };

  const openPlanEditor = (plan: PlanDefinition | null) => {
    setEditPlan(plan);
    setPlanName(plan?.name || '');
    setPlanPrice(String(plan?.priceMonthly ?? 0));
    setPlanAudience(plan?.audience || '');
    setPlanLimit(plan?.recordLimit === null || plan?.recordLimit === undefined ? '' : String(plan.recordLimit));
    setPlanMaxLoc(plan?.maxLocations === null || plan?.maxLocations === undefined ? '' : String(plan.maxLocations));
    setPlanMaxStaff(plan?.maxStaff === null || plan?.maxStaff === undefined ? '' : String(plan.maxStaff));
    setPlanReminders(plan?.weeklyReminders ?? true);
    setPlanRecommended(plan?.recommended ?? false);
    setPlanFeaturesText((plan?.features || []).join('\n'));
    setPlanModalOpen(true);
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    const saved: PlanDefinition = {
      id: editPlan?.id || generateId('plan'),
      name: planName.trim(),
      priceMonthly: Math.max(0, parseFloat(planPrice) || 0),
      audience: planAudience.trim() || 'Custom plan',
      recordLimit: planLimit.trim() === '' ? null : Math.max(1, parseInt(planLimit, 10) || 100),
      maxLocations: planMaxLoc.trim() === '' ? null : Math.max(1, parseInt(planMaxLoc, 10) || 1),
      maxStaff: planMaxStaff.trim() === '' ? null : Math.max(1, parseInt(planMaxStaff, 10) || 1),
      weeklyReminders: planReminders,
      bulkUpload: true,
      dailyDigest: editPlan?.dailyDigest ?? false,
      appointmentsEnabled: true,
      recommended: planRecommended,
      active: true,
      features: planFeaturesText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    };
    onSavePlan(saved);
    setPlanModalOpen(false);
    onNotify('success', `Saved plan "${saved.name}". Billing page updated dynamically.`);
  };

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto py-10">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-[#14294D] p-2.5 text-[#F5D77A]">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#14233C] dark:text-[#F2EFE6]">
                Platform Administration
              </h1>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                {store.platformAuth
                  ? 'Enter your platform owner passcode to continue.'
                  : 'Create a dedicated passcode for SaaS platform controls.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}

          {isSupabaseConfigured && (
            <div className="grid grid-cols-3 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E] p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setAuthModeTab('supabase');
                  setAuthError('');
                }}
                className={`rounded py-1.5 text-[11px] font-semibold transition-colors ${
                  authModeTab === 'supabase'
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
                }`}
              >
                Admin Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthModeTab('bootstrap');
                  setAuthError('');
                }}
                className={`rounded py-1.5 text-[11px] font-semibold transition-colors ${
                  authModeTab === 'bootstrap'
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
                }`}
              >
                One-Time Claim
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthModeTab('passcode');
                  setAuthError('');
                }}
                className={`rounded py-1.5 text-[11px] font-semibold transition-colors ${
                  authModeTab === 'passcode'
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
                }`}
              >
                Local Passcode
              </button>
            </div>
          )}

          {isSupabaseConfigured && authModeTab === 'bootstrap' ? (
            bootstrapStatus?.claimed ? (
              <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E] p-4 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] space-y-2">
                <p className="font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  One-time owner bootstrap already claimed
                </p>
                <p>
                  Platform Admin access has already been granted and the one-time bootstrap secret is permanently locked. Use the <strong>Admin Email</strong> tab to sign in.
                </p>
              </div>
            ) : (
              <form onSubmit={handleBootstrapClaim} className="space-y-3">
                {bootstrapStatus && (!bootstrapStatus.supabaseAdminReady || !bootstrapStatus.bootstrapConfigured) && (
                  <div className="rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                    Add <strong>SUPABASE_SERVICE_ROLE_KEY</strong> and <strong>OWNER_BOOTSTRAP_SECRET</strong> in server Secrets, then restart the app to enable one-time claiming.
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium mb-1">Owner Name</label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Platform Owner"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Admin Email</label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    autoComplete="email"
                    required
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Password</label>
                  <SecretInput
                    value={adminPassword}
                    onChange={setAdminPassword}
                    placeholder="Enter or create password"
                    autoComplete="current-password"
                    showLabel="Show password"
                    hideLabel="Hide password"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">One-Time Owner Bootstrap Secret</label>
                  <SecretInput
                    value={bootstrapSecret}
                    onChange={setBootstrapSecret}
                    placeholder="Enter server bootstrap secret"
                    autoComplete="off"
                    showLabel="Show secret"
                    hideLabel="Hide secret"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={adminBusy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  {adminBusy ? 'Claiming admin access...' : 'Claim Platform Admin Access'}
                </button>
                <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Verified strictly on the backend server. Works once and permanently locks after claiming.
                </p>
              </form>
            )
          ) : isSupabaseConfigured && authModeTab === 'supabase' ? (
            <form onSubmit={handleSupabaseAdminSignIn} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Admin Email</label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@yourdomain.com"
                  autoComplete="email"
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Password</label>
                <SecretInput
                  value={adminPassword}
                  onChange={setAdminPassword}
                  placeholder="Enter your Supabase password"
                  autoComplete="current-password"
                  showLabel="Show password"
                  hideLabel="Hide password"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={adminBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-60"
              >
                <Unlock className="w-4 h-4" />
                {adminBusy ? 'Checking admin access...' : 'Sign In as Platform Admin'}
              </button>
              <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                Uses your authorized email in <span className="font-mono">platform_admin_accounts</span> — never enter a Supabase secret key here.
              </p>
            </form>
          ) : !store.platformAuth ? (
            <form onSubmit={handleSetupPasscode} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Platform Owner Name</label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Create Passcode</label>
                <SecretInput
                  value={passcode}
                  onChange={setPasscode}
                  placeholder="Create passcode"
                  autoComplete="new-password"
                  showLabel="Show passcode"
                  hideLabel="Hide passcode"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Confirm Passcode</label>
                <SecretInput
                  value={confirmPasscode}
                  onChange={setConfirmPasscode}
                  placeholder="Confirm passcode"
                  autoComplete="new-password"
                  showLabel="Show passcode"
                  hideLabel="Hide passcode"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Lock className="w-4 h-4" />
                Set Passcode &amp; Open Panel
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlock} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Platform Passcode</label>
                <SecretInput
                  value={passcode}
                  onChange={setPasscode}
                  placeholder="Enter platform passcode"
                  autoComplete="current-password"
                  showLabel="Show passcode"
                  hideLabel="Hide passcode"
                  autoFocus
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Unlock className="w-4 h-4" />
                Unlock Platform Admin
              </button>
            </form>
          )}

          {standalone && onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] py-2 text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Business Sign In
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Platform Admin Panel
          </h1>
          <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
            Control tenant businesses, editable subscription plans, payments, support, and global settings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLock}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-xs font-medium hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1a2b49]"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Panel
          </button>
          {standalone && onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16305B]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-[#E6DFC8] dark:border-[#233554]">
        {[
          { id: 'overview', label: 'Analytics', icon: Building2 },
          { id: 'businesses', label: `Businesses (${store.businesses.length})`, icon: Building2 },
          { id: 'plans', label: `Editable Plans (${store.plans.length})`, icon: CreditCard },
          { id: 'payments', label: `Payments (${store.platformPayments.length})`, icon: CreditCard },
          { id: 'support', label: `Support (${metrics.openSupport})`, icon: LifeBuoy },
          { id: 'settings', label: 'Platform Settings', icon: Settings2 },
        ].map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as typeof tab)}
            className={`px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === id
                ? 'border-[#1D3B6E] dark:border-[#F5D77A] text-[#14233C] dark:text-[#F5D77A]'
                : 'border-transparent text-[#4B5E7B] dark:text-[#9FB0CC]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Businesses</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">{metrics.totalBiz}</div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">{metrics.activeBiz} active</div>
            </div>
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Registered Users</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">{store.users.length}</div>
            </div>
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">App Total Revenue</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatCurrency(metrics.totalPayments, 'USD')}
              </div>
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                MRR: {formatCurrency(metrics.activeMrr, 'USD')}/mo
              </div>
            </div>
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Total Transactions</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">{metrics.totalSalesCount}</div>
              <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                {store.platformSettings.paystackEnabled ? 'Paystack Live/Test Ready' : 'Paystack Not Enabled'}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
            <h2 className="text-sm font-semibold mb-3">Recent System Activity Across Businesses</h2>
            <div className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
              {store.businesses
                .flatMap((b) =>
                  (b.activityLogs || []).slice(0, 6).map((a) => ({
                    ...a,
                    bizName: b.settings.businessName,
                  }))
                )
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .slice(0, 12)
                .map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span>
                      <strong className="text-[#14233C] dark:text-[#F2EFE6]">{log.bizName}</strong> · {log.message}
                    </span>
                    <span className="text-[#4B5E7B] dark:text-[#9FB0CC] shrink-0">
                      {log.actorName} · {log.createdAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              {store.businesses.every((b) => (b.activityLogs || []).length === 0) && (
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] py-4">
                  No activity recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'businesses' && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E6DFC8] dark:border-[#233554] text-left text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Records</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
              {store.businesses.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{b.settings.businessName}</div>
                    <div className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Created {formatShortDate(b.createdAt)} · {b.settings.locations.length} location(s)
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">{b.settings.category}</td>
                  <td className="px-4 py-3 text-xs font-mono tabular-nums">
                    {b.sales.length} sales · {b.products.length} products
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={b.subscription.planId}
                      onChange={(e) =>
                        onUpdateBusinessSub(b.id, e.target.value, b.subscription.status)
                      }
                      className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2 py-1 text-xs"
                    >
                      {store.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (${p.priceMonthly}/mo)
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">
                    <span className={b.suspended ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}>
                      {b.suspended ? 'Suspended' : 'Active'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleBusinessSuspended(b.id);
                        onNotify('info', b.suspended ? 'Business restored.' : 'Business suspended.');
                      }}
                      className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                    >
                      {b.suspended ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              Changes here update the Plans &amp; Billing page and record quotas immediately across all tenants.
            </p>
            <button
              type="button"
              onClick={() => openPlanEditor(null)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Plan
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {store.plans.map((plan) => (
              <div
                key={plan.id}
                className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-bold text-base">{plan.name}</h3>
                    {plan.recommended && (
                      <span className="text-[11px] font-semibold text-[#8A6100] dark:text-[#F5D77A]">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                    ${plan.priceMonthly}
                    <span className="text-xs font-normal text-[#4B5E7B] dark:text-[#9FB0CC]">/mo</span>
                  </div>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">{plan.audience}</p>
                  <div className="mt-3 text-xs space-y-1 text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <div>Records: {plan.recordLimit ?? 'Unlimited'}</div>
                    <div>Locations: {plan.maxLocations ?? 'Unlimited'}</div>
                    <div>Staff: {plan.maxStaff ?? 'Unlimited'}</div>
                    <div>Weekly reminders: {plan.weeklyReminders ? 'Enabled' : 'Off'}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[#E6DFC8] dark:border-[#233554]">
                  <button
                    type="button"
                    onClick={() => openPlanEditor(plan)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {store.plans.length > 1 && plan.id !== 'free' && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeletePlan(plan.id);
                        onNotify('info', `Removed plan ${plan.name}.`);
                      }}
                      className="text-rose-600 dark:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-x-auto">
          {store.platformPayments.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              No subscription payments logged yet.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] text-left text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Business</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Method / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
                {store.platformPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs">{formatShortDate(p.createdAt)}</td>
                    <td className="px-4 py-3 font-medium">{p.businessName}</td>
                    <td className="px-4 py-3 text-xs">{p.planName}</td>
                    <td className="px-4 py-3 text-xs">
                      <span>{p.method}</span>
                      {p.reference && (
                        <span className="block font-mono text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {p.reference}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                      {p.currency && p.currency !== 'USD'
                        ? `${p.currency} ${p.amount.toLocaleString()}`
                        : formatCurrency(p.amount, 'USD')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'support' && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] divide-y divide-[#F0EBD8] dark:divide-[#1E2E4A]">
          {store.supportRequests.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              No support requests submitted.
            </div>
          ) : (
            store.supportRequests.map((req) => (
              <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">{req.subject}</div>
                  <div className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                    {req.businessName} · {formatShortDate(req.createdAt)}
                  </div>
                  <p className="text-xs mt-1">{req.message}</p>
                </div>
                <select
                  value={req.status}
                  onChange={(e) =>
                    onUpdateSupportStatus(req.id, e.target.value as SupportRequest['status'])
                  }
                  className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-1.5 text-xs shrink-0"
                >
                  <option value="open">Open</option>
                  <option value="in_review">In Review</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4">
            <h2 className="text-sm font-semibold">General Platform Settings</h2>
            <div>
              <label className="block text-xs font-medium mb-1">Platform Name</label>
              <input
                type="text"
                value={store.platformSettings.platformName}
                onChange={(e) => onUpdatePlatformSettings({ platformName: e.target.value })}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Support Email</label>
              <input
                type="email"
                value={store.platformSettings.supportEmail}
                onChange={(e) => onUpdatePlatformSettings({ supportEmail: e.target.value })}
                placeholder="support@yourdomain.com"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Global Announcement Banner</label>
              <input
                type="text"
                value={store.platformSettings.announcement}
                onChange={(e) => onUpdatePlatformSettings({ announcement: e.target.value })}
                placeholder="Optional message shown to all businesses"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={store.platformSettings.allowNewSignups}
                onChange={(e) => onUpdatePlatformSettings({ allowNewSignups: e.target.checked })}
              />
              Allow new business signups
            </label>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={store.platformSettings.maintenanceMode}
                onChange={(e) => onUpdatePlatformSettings({ maintenanceMode: e.target.checked })}
              />
              Maintenance mode banner
            </label>

            <div className="pt-3 border-t border-[#E6DFC8] dark:border-[#233554] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Link2 className="w-3.5 h-3.5 text-[#1D3B6E] dark:text-[#F5D77A]" />
                Separate Platform Admin Login Link
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={platformAdminUrl}
                  className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 py-1.5 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleCopyPlatformLink}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1D3B6E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>

          {/* Automatic Paystack Configuration */}
          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Automatic Paystack Billing</h2>
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
                  Connect your Paystack Public Key so businesses can pay subscriptions automatically.
                </p>
              </div>
              <CreditCard className="w-5 h-5 text-[#1D3B6E] dark:text-[#F5D77A] shrink-0" />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(store.platformSettings.paystackEnabled)}
                onChange={(e) => onUpdatePlatformSettings({ paystackEnabled: e.target.checked })}
              />
              Enable Automatic Paystack Checkout on Billing Page
            </label>

            <div>
              <label className="block text-xs font-medium mb-1">
                Paystack Public Key (pk_test_... or pk_live_...)
              </label>
              <input
                type="text"
                value={store.platformSettings.paystackPublicKey || ''}
                onChange={(e) => onUpdatePlatformSettings({ paystackPublicKey: e.target.value.trim() })}
                placeholder="pk_test_xxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-xs font-mono"
              />
              <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                Public key only — never enter your Paystack secret key (sk_...) in the browser.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Checkout Currency</label>
                <select
                  value={store.platformSettings.paystackCurrency || 'NGN'}
                  onChange={(e) =>
                    onUpdatePlatformSettings({
                      paystackCurrency: e.target.value as PaystackCurrency,
                    })
                  }
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  <option value="NGN">NGN (₦ Naira)</option>
                  <option value="USD">USD ($ Dollar)</option>
                  <option value="GHS">GHS (₵ Cedi)</option>
                  <option value="ZAR">ZAR (R Rand)</option>
                  <option value="KES">KES (KSh Shilling)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Rate per $1 USD</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={store.platformSettings.paystackExchangeRate ?? 1600}
                  onChange={(e) =>
                    onUpdatePlatformSettings({
                      paystackExchangeRate: Math.max(0.01, parseFloat(e.target.value) || 1),
                    })
                  }
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/50 dark:bg-[#1a2b49] px-3.5 py-2.5 text-[11px] text-[#5E4506] dark:text-[#F5D77A] leading-relaxed">
              When enabled, businesses paying a subscription launch Paystack Inline Checkout directly and successful payments log automatically into App Revenue with their Paystack reference.
            </div>
          </div>
        </div>
      )}

      {/* Plan Editor Modal */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl p-6 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] pb-3">
              <h2 className="text-base font-semibold">
                {editPlan ? `Edit Plan: ${editPlan.name}` : 'Create Subscription Plan'}
              </h2>
              <button type="button" onClick={() => setPlanModalOpen(false)}>
                <X className="w-4 h-4 text-[#4B5E7B]" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Plan Name</label>
                <input
                  type="text"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Price (USD / mo)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Audience Subtitle</label>
              <input
                type="text"
                value={planAudience}
                onChange={(e) => setPlanAudience(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Record Limit</label>
                <input
                  type="number"
                  min="1"
                  value={planLimit}
                  onChange={(e) => setPlanLimit(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Max Locations</label>
                <input
                  type="number"
                  min="1"
                  value={planMaxLoc}
                  onChange={(e) => setPlanMaxLoc(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Max Staff</label>
                <input
                  type="number"
                  min="1"
                  value={planMaxStaff}
                  onChange={(e) => setPlanMaxStaff(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={planReminders}
                  onChange={(e) => setPlanReminders(e.target.checked)}
                />
                Weekly reminders
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={planRecommended}
                  onChange={(e) => setPlanRecommended(e.target.checked)}
                />
                Highlight as Popular
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Features (one per line)</label>
              <textarea
                rows={4}
                value={planFeaturesText}
                onChange={(e) => setPlanFeaturesText(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                Save Plan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
