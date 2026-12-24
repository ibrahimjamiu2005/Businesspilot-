import { useState } from 'react';
import { Bell, Check, CreditCard, Lock, X } from 'lucide-react';
import { getPlanFromList } from '../data/plans';
import type {
  BillingMethod,
  BusinessSettings,
  BusinessSubscription,
  PlanDefinition,
  PlatformSettings,
  ReminderSettings,
} from '../types';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        callback: (response: { reference: string }) => void;
        onClose: () => void;
      }) => { openIframe: () => void };
    };
  }
}

interface BillingViewProps {
  plans: PlanDefinition[];
  subscription: BusinessSubscription;
  settings: BusinessSettings;
  platformSettings?: PlatformSettings;
  ownerEmail?: string;
  salesCount: number;
  productsCount: number;
  onSelectPlan: (
    planId: string,
    billingMethod?: BillingMethod,
    meta?: { reference?: string; amount?: number; currency?: string }
  ) => void;
  onUpdateReminders: (reminders: ReminderSettings) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

const DAYS: ReminderSettings['dayOfWeek'][] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const PAYMENT_OPTIONS: BillingMethod[] = ['Card', 'Bank Transfer', 'Mobile Money'];

function loadPaystackScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.PaystackPop) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://js.paystack.co/v1/inline.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.PaystackPop)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.PaystackPop));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function BillingView({
  plans,
  subscription,
  settings,
  platformSettings,
  ownerEmail,
  salesCount,
  productsCount,
  onSelectPlan,
  onUpdateReminders,
  onNotify,
}: BillingViewProps) {
  const [checkoutPlan, setCheckoutPlan] = useState<PlanDefinition | null>(null);
  const [billingMethod, setBillingMethod] = useState<BillingMethod>('Card');
  const [paystackBusy, setPaystackBusy] = useState(false);

  const paystackReady = Boolean(
    platformSettings?.paystackEnabled &&
      platformSettings?.paystackPublicKey &&
      platformSettings.paystackPublicKey.trim().startsWith('pk_')
  );
  const checkoutCurrency = platformSettings?.paystackCurrency || 'NGN';
  const exchangeRate = Math.max(0.01, platformSettings?.paystackExchangeRate || 1);

  const activePlan = getPlanFromList(plans, subscription.planId);
  const firstPaidWithReminders =
    plans.find((p) => p.weeklyReminders && p.priceMonthly > 0) || plans[1] || activePlan;
  const totalUsage = salesCount + productsCount;
  const usagePct =
    activePlan.recordLimit === null
      ? 0
      : Math.min(100, (totalUsage / activePlan.recordLimit) * 100);

  const handleChoosePlan = (plan: PlanDefinition) => {
    if (plan.id === activePlan.id) return;
    if (plan.priceMonthly === 0) {
      onSelectPlan(plan.id);
      return;
    }
    setBillingMethod(subscription.billingMethod || 'Card');
    setCheckoutPlan(plan);
  };

  const handleConfirmCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    onSelectPlan(checkoutPlan.id, billingMethod);
    setCheckoutPlan(null);
  };

  const handlePaystackCheckout = async () => {
    if (!checkoutPlan || !platformSettings?.paystackPublicKey) return;
    setPaystackBusy(true);
    const loaded = await loadPaystackScript();
    if (!loaded || !window.PaystackPop) {
      setPaystackBusy(false);
      onNotify?.('error', 'Could not load Paystack checkout. Check your internet connection and public key.');
      return;
    }
    const convertedAmount =
      checkoutCurrency === 'USD'
        ? checkoutPlan.priceMonthly
        : Math.round(checkoutPlan.priceMonthly * exchangeRate);
    const ref = `BP-${checkoutPlan.id}-${Date.now()}`;
    const email = (ownerEmail || settings.email || 'billing@businesspilot.app').trim();
    const handler = window.PaystackPop.setup({
      key: platformSettings.paystackPublicKey.trim(),
      email,
      amount: Math.round(convertedAmount * 100),
      currency: checkoutCurrency,
      ref,
      callback: (response) => {
        setPaystackBusy(false);
        onSelectPlan(checkoutPlan.id, 'Card', {
          reference: response.reference || ref,
          amount: convertedAmount,
          currency: checkoutCurrency,
        });
        setCheckoutPlan(null);
      },
      onClose: () => {
        setPaystackBusy(false);
      },
    });
    handler.openIframe();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
          Plans &amp; Billing
        </h1>
        <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
          Plans and pricing are managed dynamically from the Platform Admin panel.
        </p>
      </div>

      {/* Current Plan & Usage Summary */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#8A6100] dark:text-[#F5D77A]">Current Plan</p>
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-xl font-bold text-[#14233C] dark:text-[#F2EFE6]">
              {activePlan.name}
            </h2>
            <span className="font-mono tabular-nums text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
              ${activePlan.priceMonthly} / month
            </span>
          </div>
          <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {activePlan.weeklyReminders
              ? 'Weekly sales reminders included.'
              : 'Weekly reminders are not included on this plan.'}
            {subscription.expiresAt ? ` · Renews ${subscription.expiresAt}` : ''}
          </p>
        </div>

        <div className="w-full lg:max-w-sm space-y-2">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
              Record Usage (Sales + Products)
            </span>
            <span className="font-mono tabular-nums text-[#4B5E7B] dark:text-[#9FB0CC]">
              {totalUsage} /{' '}
              {activePlan.recordLimit === null ? 'Unlimited' : activePlan.recordLimit}
            </span>
          </div>
          {activePlan.recordLimit !== null && (
            <div className="h-2 w-full rounded-full bg-[#FAF7EE] dark:bg-[#0B1424] border border-[#E6DFC8] dark:border-[#233554] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  usagePct >= 90 ? 'bg-rose-600' : 'bg-[#1D3B6E] dark:bg-[#F5D77A]'
                }`}
                style={{ width: `${Math.max(usagePct > 0 ? 3 : 0, usagePct)}%` }}
              />
            </div>
          )}
          <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {salesCount} sales · {productsCount} uploaded products
          </p>
        </div>
      </div>

      {/* Pricing Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {plans.map((plan) => {
          const isCurrent = plan.id === activePlan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-lg border p-5 flex flex-col justify-between transition-colors ${
                plan.recommended
                  ? 'border-[#1D3B6E] bg-[#14294D] text-[#FAF7EE]'
                  : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-base font-bold">{plan.name}</h3>
                  {plan.recommended && (
                    <span className="text-[11px] font-medium text-[#F5D77A]">Popular</span>
                  )}
                </div>
                <p
                  className={`text-xs mt-1 ${
                    plan.recommended ? 'text-[#C7D4EA]' : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
                  }`}
                >
                  {plan.audience}
                </p>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-bold font-mono tabular-nums">
                    ${plan.priceMonthly}
                  </span>
                  <span
                    className={`text-xs ${
                      plan.recommended ? 'text-[#C7D4EA]' : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
                    }`}
                  >
                    / mo
                  </span>
                </div>

                <ul
                  className={`mt-5 space-y-2 text-xs leading-relaxed border-t pt-4 ${
                    plan.recommended
                      ? 'border-[#27467B] text-[#E6ECF7]'
                      : 'border-[#F0EBD8] dark:border-[#1E2E4A] text-[#4B5E7B] dark:text-[#9FB0CC]'
                  }`}
                >
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          plan.recommended ? 'text-[#F5D77A]' : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                        }`}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => handleChoosePlan(plan)}
                className={`mt-6 w-full rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  isCurrent
                    ? plan.recommended
                      ? 'bg-[#27467B] text-[#F5D77A] cursor-default'
                      : 'bg-[#FAF7EE] dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#9FB0CC] border border-[#E6DFC8] dark:border-[#233554] cursor-default'
                    : plan.recommended
                    ? 'bg-[#F5D77A] text-[#14294D] hover:bg-[#F8E097]'
                    : 'bg-[#1D3B6E] text-white hover:bg-[#16305B]'
                }`}
              >
                {isCurrent
                  ? 'Current Plan'
                  : plan.priceMonthly === 0
                  ? `Switch to ${plan.name}`
                  : `Choose $${plan.priceMonthly}/mo`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Weekly Reminders Card */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-md shrink-0 ${
                activePlan.weeklyReminders
                  ? 'bg-[#FBF0C4] text-[#8A6100]'
                  : 'bg-[#FAF7EE] dark:bg-[#0B1424] text-[#7A8AA3]'
              }`}
            >
              {activePlan.weeklyReminders ? (
                <Bell className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Weekly Sales Reminders
              </h2>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
                {activePlan.weeklyReminders
                  ? 'Get a scheduled weekly summary prompt of sales totals, overdue invoices, and product batches.'
                  : `Upgrade to ${firstPaidWithReminders.name} ($${firstPaidWithReminders.priceMonthly}/mo) or higher to unlock weekly sales reminders.`}
              </p>
            </div>
          </div>

          {!activePlan.weeklyReminders ? (
            <button
              type="button"
              onClick={() => handleChoosePlan(firstPaidWithReminders)}
              className="rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-medium text-white hover:bg-[#16305B] whitespace-nowrap self-start sm:self-auto"
            >
              Unlock for ${firstPaidWithReminders.priceMonthly}/mo
            </button>
          ) : (
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] cursor-pointer self-start sm:self-auto">
              <input
                type="checkbox"
                checked={settings.reminders.enabled}
                onChange={(e) =>
                  onUpdateReminders({
                    ...settings.reminders,
                    enabled: e.target.checked,
                  })
                }
                className="rounded border-[#C9BE99] text-[#1D3B6E] focus:ring-[#1D3B6E]"
              />
              Enable weekly reminder
            </label>
          )}
        </div>

        {activePlan.weeklyReminders && settings.reminders.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#E6DFC8] dark:border-[#233554] pt-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Reminder Day</label>
              <select
                value={settings.reminders.dayOfWeek}
                onChange={(e) =>
                  onUpdateReminders({
                    ...settings.reminders,
                    dayOfWeek: e.target.value as ReminderSettings['dayOfWeek'],
                  })
                }
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              >
                {DAYS.map((day) => (
                  <option key={day} value={day}>
                    Every {day}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Preferred Time</label>
              <input
                type="time"
                value={settings.reminders.time}
                onChange={(e) =>
                  onUpdateReminders({ ...settings.reminders, time: e.target.value })
                }
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Reminder Email</label>
              <input
                type="email"
                value={settings.reminders.email || ''}
                onChange={(e) =>
                  onUpdateReminders({ ...settings.reminders, email: e.target.value })
                }
                placeholder="you@yourbusiness.com"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </div>

      {/* Checkout Preview Modal */}
      {checkoutPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-6 py-4">
              <div>
                <h2 className="text-base font-semibold">Select {checkoutPlan.name} Plan</h2>
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] font-mono">
                  ${checkoutPlan.priceMonthly} / month
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] hover:bg-[#FAF7EE] dark:hover:bg-[#1a2b49]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckout} className="p-6 space-y-5">
              <div>
                <p className="text-xs font-medium mb-2">Preferred Payment Method</p>
                <div className="space-y-2">
                  {PAYMENT_OPTIONS.map((method) => (
                    <label
                      key={method}
                      className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-sm cursor-pointer transition-colors ${
                        billingMethod === method
                          ? 'border-[#1D3B6E] bg-[#EBF1FA] dark:bg-[#1D3B6E]/40 font-medium'
                          : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#9FB0CC]'
                      }`}
                    >
                      <span>{method}</span>
                      <input
                        type="radio"
                        name="billingMethod"
                        checked={billingMethod === method}
                        onChange={() => setBillingMethod(method)}
                      />
                    </label>
                  ))}
                </div>
              </div>

              {paystackReady ? (
                <div className="space-y-3">
                  <div className="rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    Paystack automatic checkout is ready. Amount:{' '}
                    <strong className="font-mono">
                      {checkoutCurrency === 'USD'
                        ? `$${checkoutPlan.priceMonthly}`
                        : `${checkoutCurrency} ${Math.round(checkoutPlan.priceMonthly * exchangeRate).toLocaleString()}`}
                    </strong>
                    .
                  </div>
                  <button
                    type="button"
                    disabled={paystackBusy}
                    onClick={handlePaystackCheckout}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#0BA4DB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0990C2] disabled:opacity-60"
                  >
                    <CreditCard className="w-4 h-4" />
                    {paystackBusy ? 'Opening Paystack...' : 'Pay Automatically with Paystack'}
                  </button>
                </div>
              ) : (
                <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/50 dark:bg-[#1a2b49] px-3.5 py-2.5 text-xs text-[#5E4506] dark:text-[#F5D77A] leading-relaxed">
                  Paystack is not enabled yet by the Platform Admin. You can activate this plan locally below while Paystack is being configured.
                </div>
              )}

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-5 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {paystackReady ? 'Record Manual Payment' : `Activate ${checkoutPlan.name}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
