import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  KeyRound,
  Link2,
  Moon,
  Search,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import type {
  BusinessTenant,
  SecretCredential,
  StaffMember,
  ThemeMode,
} from '../types';
import { createSaltedHash, verifySaltedHash } from '../utils/crypto';
import { SecretInput } from './SecretInput';

export interface StaffInviteContext {
  businessCode: string;
  staffToken?: string;
}

interface StaffJoinGateProps {
  businesses: BusinessTenant[];
  inviteContext: StaffInviteContext | null;
  platformName: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUpdateInviteContext: (next: StaffInviteContext | null) => void;
  onSwitchToOwner: () => void;
  onCompleteStaffLogin: (
    businessId: string,
    staff: StaffMember,
    options: { usedOtp?: boolean; newPin?: SecretCredential }
  ) => void;
}

const TOKEN_PATTERN = /^[a-zA-Z0-9_-]+$/;

function parseInviteInput(raw: string): StaffInviteContext | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes('?') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('?') ? `https://example.com/${trimmed}` : `https://example.com/?${trimmed}`);
      const businessCode = url.searchParams.get('business')?.trim() || '';
      const staffToken = url.searchParams.get('staff')?.trim() || undefined;
      if (
        businessCode &&
        TOKEN_PATTERN.test(businessCode) &&
        (!staffToken || TOKEN_PATTERN.test(staffToken))
      ) {
        return { businessCode, staffToken };
      }
      return null;
    }
  } catch {
    return null;
  }

  if (TOKEN_PATTERN.test(trimmed)) {
    return { businessCode: trimmed };
  }
  return null;
}

export function StaffJoinGate({
  businesses,
  inviteContext,
  platformName,
  theme,
  onToggleTheme,
  onUpdateInviteContext,
  onSwitchToOwner,
  onCompleteStaffLogin,
}: StaffJoinGateProps) {
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  // Optional / first-time personal passcode setup after using one-time password
  const [pendingSetup, setPendingSetup] = useState<{
    businessId: string;
    member: StaffMember;
    usedOtp: boolean;
  } | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [setupError, setSetupError] = useState('');

  const matchedBusiness = useMemo(() => {
    if (!inviteContext?.businessCode) return null;
    return businesses.find((b) => b.staffInviteCode === inviteContext.businessCode) ?? null;
  }, [businesses, inviteContext]);

  const directStaffMember = useMemo(() => {
    if (!matchedBusiness || !inviteContext?.staffToken) return null;
    return (
      matchedBusiness.staff.find((s) => s.inviteToken === inviteContext.staffToken) ?? null
    );
  }, [matchedBusiness, inviteContext]);

  const activeStaffList = useMemo(() => {
    if (!matchedBusiness) return [];
    const active = matchedBusiness.staff.filter((s) => s.active);
    const q = staffSearch.trim().toLowerCase();
    if (!q) return active;
    return active.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
  }, [matchedBusiness, staffSearch]);

  const chosenMember = useMemo(() => {
    if (directStaffMember) return directStaffMember;
    if (!matchedBusiness || !selectedStaffId) return null;
    return matchedBusiness.staff.find((s) => s.id === selectedStaffId && s.active) ?? null;
  }, [directStaffMember, matchedBusiness, selectedStaffId]);

  const handleResolveLink = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError('');
    const parsed = parseInviteInput(linkInput);
    if (!parsed) {
      setLinkError('Enter a valid staff invite link or business invite code.');
      return;
    }
    const exists = businesses.some((b) => b.staffInviteCode === parsed.businessCode);
    if (!exists) {
      setLinkError('No active business found for that link or invite code.');
      return;
    }
    setAuthError('');
    setPasscode('');
    setSelectedStaffId('');
    onUpdateInviteContext(parsed);
  };

  const handleVerifyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!matchedBusiness || matchedBusiness.suspended) {
      setAuthError('This business workspace is currently unavailable.');
      return;
    }
    if (!chosenMember) {
      setAuthError('Select your name to continue.');
      return;
    }
    if (!chosenMember.active) {
      setAuthError('Your staff access has been suspended. Contact the business owner.');
      return;
    }
    if (!passcode.trim()) {
      setAuthError('Enter your passcode or one-time password.');
      return;
    }

    setBusy(true);
    try {
      const secret = passcode.trim();
      const pinMatched = chosenMember.pin
        ? await verifySaltedHash(secret, chosenMember.pin)
        : false;
      const otpAvailable = Boolean(chosenMember.oneTimePassword && !chosenMember.otpUsed);
      const otpMatched =
        !pinMatched && otpAvailable
          ? await verifySaltedHash(secret, chosenMember.oneTimePassword)
          : false;

      if (!pinMatched && !otpMatched) {
        if (chosenMember.otpUsed && !chosenMember.pin) {
          setAuthError(
            'Your one-time password has already been used. Ask the owner to reset your link and password.'
          );
        } else {
          setAuthError('Incorrect passcode or one-time password. Please try again.');
        }
        return;
      }

      setPasscode('');
      if (otpMatched && (!chosenMember.pin || chosenMember.mustSetPasscode)) {
        setPendingSetup({
          businessId: matchedBusiness.id,
          member: chosenMember,
          usedOtp: true,
        });
        setNewPin('');
        setConfirmNewPin('');
        setSetupError('');
        return;
      }

      onCompleteStaffLogin(matchedBusiness.id, chosenMember, { usedOtp: otpMatched });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePersonalPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSetup) return;
    setSetupError('');
    if (newPin.trim().length < 4) {
      setSetupError('Passcode must be at least 4 characters.');
      return;
    }
    if (newPin !== confirmNewPin) {
      setSetupError('Passcodes do not match.');
      return;
    }
    const hashedPin = await createSaltedHash(newPin.trim());
    onCompleteStaffLogin(pendingSetup.businessId, pendingSetup.member, {
      usedOtp: pendingSetup.usedOtp,
      newPin: hashedPin,
    });
    setPendingSetup(null);
  };

  const invalidLinkReason = useMemo(() => {
    if (!inviteContext) return null;
    if (!matchedBusiness) {
      return 'This staff invite link is invalid or has been replaced by the business owner.';
    }
    if (matchedBusiness.suspended) {
      return 'This business workspace is currently suspended. Please contact the owner.';
    }
    if (inviteContext.staffToken && !directStaffMember) {
      return 'This personal staff link is invalid or has been revoked. Ask the owner for a fresh link.';
    }
    if (directStaffMember && !directStaffMember.active) {
      return 'This staff account has been suspended. Please contact the business owner.';
    }
    return null;
  }, [inviteContext, matchedBusiness, directStaffMember]);

  return (
    <div className="min-h-screen bg-[#FAF7EE] dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] flex flex-col transition-colors">
      <header className="w-full px-4 sm:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <svg width="28" height="28" viewBox="0 0 26 26" fill="none" aria-hidden="true">
            <rect width="26" height="26" rx="6" fill="#14294D" />
            <path
              d="M7 17.5L11.5 12.5L14.5 14.5L19 8.5"
              stroke="#F5D77A"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M16 8.5H19V11.5"
              stroke="#F5D77A"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div>
            <span className="block font-display text-sm font-bold tracking-tight">
              {platformName || 'BusinessPilot'}
            </span>
            <span className="block text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
              Staff Workspace Access
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-2 text-[#14233C] dark:text-[#F5D77A] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-sm overflow-hidden">
            {pendingSetup ? (
              <form onSubmit={handleSavePersonalPin} className="p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-[#14294D] text-[#F5D77A] flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-lg font-bold">Set Your Personal Passcode</h1>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Your one-time password worked. Create your own passcode for future logins.
                    </p>
                  </div>
                </div>

                {setupError && (
                  <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {setupError}
                  </div>
                )}

                <div>
                  <label htmlFor="staff-new-pin" className="block text-xs font-medium mb-1">
                    New Personal Passcode (4+ chars)
                  </label>
                  <SecretInput
                    id="staff-new-pin"
                    value={newPin}
                    onChange={setNewPin}
                    placeholder="Create your passcode"
                    autoComplete="new-password"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label htmlFor="staff-confirm-pin" className="block text-xs font-medium mb-1">
                    Confirm Passcode
                  </label>
                  <SecretInput
                    id="staff-confirm-pin"
                    value={confirmNewPin}
                    onChange={setConfirmNewPin}
                    placeholder="Re-enter your passcode"
                    autoComplete="new-password"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  Save Passcode &amp; Enter Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : !inviteContext ? (
              <form onSubmit={handleResolveLink} className="p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-[#FBF0C4] text-[#8A6100] flex items-center justify-center shrink-0">
                    <Link2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-lg font-bold">Staff Sign In</h1>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Paste the invite link or business code shared by your owner.
                    </p>
                  </div>
                </div>

                {linkError && (
                  <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {linkError}
                  </div>
                )}

                <div>
                  <label htmlFor="staff-link-input" className="block text-xs font-medium mb-1">
                    Invite Link or Business Code
                  </label>
                  <input
                    id="staff-link-input"
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Paste your invite link here"
                    autoFocus
                    required
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2.5 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : invalidLinkReason ? (
              <div className="p-6 sm:p-7 space-y-4 text-center">
                <div className="mx-auto w-11 h-11 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h1 className="font-display text-lg font-bold">Invite Link Unavailable</h1>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed">
                    {invalidLinkReason}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateInviteContext(null);
                      setLinkInput('');
                      setLinkError('');
                    }}
                    className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#192A46]"
                  >
                    Try Another Link
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToOwner}
                    className="flex-1 rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-medium text-white hover:bg-[#16305B]"
                  >
                    Owner Sign In
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleVerifyPasscode} className="p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#E6DFC8] dark:border-[#233554]">
                  {matchedBusiness?.settings.logoDataUrl ? (
                    <img
                      src={matchedBusiness.settings.logoDataUrl}
                      alt={matchedBusiness.settings.businessName}
                      className="w-10 h-10 rounded-md object-contain bg-white border border-[#E6DFC8] p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-md bg-[#14294D] text-[#F5D77A] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Staff Access
                    </p>
                    <h1 className="font-display text-lg font-bold truncate">
                      {matchedBusiness?.settings.businessName}
                    </h1>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {authError}
                  </div>
                )}

                {directStaffMember ? (
                  <div className="rounded-md bg-[#FAF7EE] dark:bg-[#0B1424] border border-[#E6DFC8] dark:border-[#233554] px-3.5 py-2.5">
                    <p className="text-sm font-semibold">{directStaffMember.name}</p>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      {directStaffMember.role}
                      {directStaffMember.branch ? ` · ${directStaffMember.branch}` : ''}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label htmlFor="staff-select" className="block text-xs font-medium">
                      Select Your Name
                    </label>
                    {matchedBusiness && matchedBusiness.staff.filter((s) => s.active).length > 6 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#7A8AA3]" />
                        <input
                          type="text"
                          value={staffSearch}
                          onChange={(e) => setStaffSearch(e.target.value)}
                          placeholder="Search name, role, or email"
                          className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] pl-8 pr-3 py-2 text-xs focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                        />
                      </div>
                    )}
                    <select
                      id="staff-select"
                      value={selectedStaffId}
                      onChange={(e) => {
                        setSelectedStaffId(e.target.value);
                        setAuthError('');
                      }}
                      required
                      className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2.5 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                    >
                      <option value="">Choose your profile...</option>
                      {activeStaffList.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name} ({member.role})
                        </option>
                      ))}
                    </select>
                    {activeStaffList.length === 0 && (
                      <p className="text-xs text-[#8A6100] dark:text-[#F5D77A]">
                        No active staff profiles found for this business.
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="staff-passcode" className="block text-xs font-medium mb-1">
                    Enter Passcode
                  </label>
                  <SecretInput
                    id="staff-passcode"
                    value={passcode}
                    onChange={setPasscode}
                    placeholder="Passcode or one-time password"
                    autoComplete="off"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                    required
                    autoFocus={Boolean(directStaffMember)}
                  />
                  <p className="mt-1.5 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                    First time here? Enter the one-time password your owner gave you.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy || !chosenMember}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-60 transition-colors"
                >
                  <span>{busy ? 'Checking...' : 'Enter Workspace'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            <div className="border-t border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/70 dark:bg-[#0F1B2E]/60 px-6 py-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onSwitchToOwner}
                className="text-xs font-semibold text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
              >
                Sign in as Business Owner
              </button>
              {inviteContext && !invalidLinkReason && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateInviteContext(null);
                    setLinkInput('');
                    setPasscode('');
                    setAuthError('');
                  }}
                  className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] hover:underline"
                >
                  Change link
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
