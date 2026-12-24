import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Pencil,
  Printer,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ALL_PERMISSIONS,
  MAX_STAFF_PER_BUSINESS,
  ROLE_DEFAULT_PERMISSIONS,
} from '../data/seed';
import type {
  BusinessSettings,
  OwnerAuthConfig,
  PermissionKey,
  Sale,
  SecretCredential,
  StaffMember,
  StaffRole,
} from '../types';
import type { StaffInput } from '../hooks/useBusinessData';
import {
  createSaltedHash,
  generateNumericPasscode,
  generateRandomPassword,
  verifySaltedHash,
} from '../utils/crypto';
import { formatCurrency } from '../utils/format';
import { SecretInput } from './SecretInput';

interface OwnerAdminViewProps {
  ownerAuth: OwnerAuthConfig | null;
  unlocked: boolean;
  businessInviteCode: string;
  staff: StaffMember[];
  sales: Sale[];
  settings: BusinessSettings;
  onUnlock: () => void;
  onLock: () => void;
  onSetOwnerAuth: (config: OwnerAuthConfig) => void;
  onSaveStaff: (input: StaffInput) => {
    ok: boolean;
    error?: string;
    member?: StaffMember;
  };
  onRegenerateBusinessLink: () => void;
  onResetStaffInvite: (
    staffId: string,
    otpHash: SecretCredential,
    pinHash?: SecretCredential
  ) => { ok: boolean; inviteToken?: string };
  onToggleStaffActive: (staffId: string) => void;
  onRevokeStaffSessions: (staffId: string) => void;
  onRemoveStaff: (member: StaffMember) => void;
  onToggleStaffDeleteLock: (locked: boolean) => void;
  onToggleHideGain: (hidden: boolean) => void;
  onTogglePrinting: (enabled: boolean) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface ShareAccessPayload {
  staffName: string;
  role: StaffRole;
  inviteLink: string;
  oneTimePassword: string;
  loginPasscode?: string;
}

const ROLES: StaffRole[] = [
  'Owner',
  'Admin',
  'Manager',
  'Cashier',
  'Inventory Manager',
  'Accountant',
  'Sales Rep',
  'Custom',
];

function buildStaffLink(businessCode: string, staffToken?: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const base = `${origin}/?business=${encodeURIComponent(businessCode)}`;
  return staffToken ? `${base}&staff=${encodeURIComponent(staffToken)}` : base;
}

export function OwnerAdminView({
  ownerAuth,
  unlocked,
  businessInviteCode,
  staff,
  sales,
  settings,
  onUnlock,
  onLock,
  onSetOwnerAuth,
  onSaveStaff,
  onRegenerateBusinessLink,
  onResetStaffInvite,
  onToggleStaffActive,
  onRevokeStaffSessions,
  onRemoveStaff,
  onToggleStaffDeleteLock,
  onToggleHideGain,
  onTogglePrinting,
  onNotify,
}: OwnerAdminViewProps) {
  // First-time setup state
  const [setupOwnerName, setSetupOwnerName] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupError, setSetupError] = useState('');

  // Unlock state
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');

  // Change owner passcode state
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPassConfirm, setNewPassConfirm] = useState('');
  const [passChangeError, setPassChangeError] = useState('');

  // Staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('Cashier');
  const [staffPermissions, setStaffPermissions] = useState<PermissionKey[]>(
    ROLE_DEFAULT_PERMISSIONS.Cashier
  );
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffBranch, setStaffBranch] = useState('');
  const [staffOtp, setStaffOtp] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [staffActive, setStaffActive] = useState(true);
  const [staffError, setStaffError] = useState('');

  // Share access modal after adding/resetting staff
  const [sharePayload, setSharePayload] = useState<ShareAccessPayload | null>(null);
  const [showShareOtp, setShowShareOtp] = useState(false);
  const [showSharePin, setShowSharePin] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Quick reset link & OTP modal
  const [resetMember, setResetMember] = useState<StaffMember | null>(null);
  const [resetOtp, setResetOtp] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [resetError, setResetError] = useState('');

  const businessShareLink = buildStaffLink(businessInviteCode);
  const atStaffLimit = staff.length >= MAX_STAFF_PER_BUSINESS;

  const staffStats = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const sale of sales) {
      if (sale.status === 'refunded' || !sale.recordedById) continue;
      const curr = map.get(sale.recordedById) ?? { count: 0, total: 0 };
      curr.count += 1;
      curr.total += sale.total;
      map.set(sale.recordedById, curr);
    }
    return map;
  }, [sales]);

  const activeCount = staff.filter((s) => s.active).length;
  const staffRecordedTotal = useMemo(
    () =>
      sales
        .filter((s) => s.status !== 'refunded' && Boolean(s.recordedById))
        .reduce((sum, s) => sum + s.total, 0),
    [sales]
  );

  const copyText = async (text: string, key: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify('success', message);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      onNotify('error', 'Could not copy automatically. Please select and copy manually.');
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    if (!setupOwnerName.trim()) {
      setSetupError('Enter the owner or manager name.');
      return;
    }
    if (setupPass.length < 4) {
      setSetupError('Passcode or password must be at least 4 characters.');
      return;
    }
    if (setupPass !== setupConfirm) {
      setSetupError('Passcodes do not match.');
      return;
    }
    const credential = await createSaltedHash(setupPass);
    onSetOwnerAuth({
      ownerName: setupOwnerName.trim(),
      credential,
      updatedAt: new Date().toISOString(),
    });
    setSetupPass('');
    setSetupConfirm('');
    onUnlock();
    onNotify('success', 'Owner passcode created and unlocked.');
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const ok = await verifySaltedHash(loginPass, ownerAuth?.credential);
    if (!ok) {
      setLoginError('Incorrect password or passcode. Please try again.');
      return;
    }
    setLoginPass('');
    onUnlock();
  };

  const handleChangeOwnerPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassChangeError('');
    if (!ownerAuth) return;
    const validCurrent = await verifySaltedHash(currentPass, ownerAuth.credential);
    if (!validCurrent) {
      setPassChangeError('Current passcode is incorrect.');
      return;
    }
    if (newPass.length < 4) {
      setPassChangeError('New passcode must be at least 4 characters.');
      return;
    }
    if (newPass !== newPassConfirm) {
      setPassChangeError('New passcodes do not match.');
      return;
    }
    const credential = await createSaltedHash(newPass);
    onSetOwnerAuth({
      ...ownerAuth,
      credential,
      updatedAt: new Date().toISOString(),
    });
    setCurrentPass('');
    setNewPass('');
    setNewPassConfirm('');
    onNotify('success', 'Owner passcode updated.');
  };

  const openAddStaff = () => {
    if (atStaffLimit) {
      onNotify(
        'error',
        `Maximum of ${MAX_STAFF_PER_BUSINESS} staff reached for this business.`
      );
      return;
    }
    setEditingMember(null);
    setStaffName('');
    setStaffRole('Cashier');
    setStaffPermissions([...ROLE_DEFAULT_PERMISSIONS.Cashier]);
    setStaffPhone('');
    setStaffEmail('');
    setStaffBranch(settings.defaultLocation || '');
    setStaffOtp(generateRandomPassword(10));
    setStaffPin('');
    setClearPin(false);
    setStaffActive(true);
    setStaffError('');
    setStaffModalOpen(true);
  };

  const openEditStaff = (member: StaffMember) => {
    setEditingMember(member);
    setStaffName(member.name);
    setStaffRole(member.role);
    setStaffPermissions(
      Array.isArray(member.permissions) && member.permissions.length > 0
        ? [...member.permissions]
        : [...(ROLE_DEFAULT_PERMISSIONS[member.role] || ['pos'])]
    );
    setStaffPhone(member.phone);
    setStaffEmail(member.email);
    setStaffBranch(member.branch);
    setStaffOtp('');
    setStaffPin('');
    setClearPin(false);
    setStaffActive(member.active);
    setStaffError('');
    setStaffModalOpen(true);
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    if (!staffName.trim()) {
      setStaffError('Staff full name is required.');
      return;
    }
    const trimmedOtp = staffOtp.trim();
    const trimmedPin = staffPin.trim();
    if (!editingMember && trimmedOtp.length < 4) {
      setStaffError('Set a one-time password of at least 4 characters for this staff member.');
      return;
    }
    if (editingMember && trimmedOtp && trimmedOtp.length < 4) {
      setStaffError('One-time password must be at least 4 characters.');
      return;
    }
    if (trimmedPin && trimmedPin.length < 4) {
      setStaffError('Staff login passcode must be at least 4 characters.');
      return;
    }

    const [otpCred, pinCred] = await Promise.all([
      trimmedOtp ? createSaltedHash(trimmedOtp) : Promise.resolve(undefined),
      trimmedPin ? createSaltedHash(trimmedPin) : Promise.resolve(undefined),
    ]);

    const result = onSaveStaff({
      id: editingMember?.id,
      name: staffName.trim(),
      role: staffRole,
      phone: staffPhone.trim(),
      email: staffEmail.trim(),
      branch: staffBranch.trim(),
      active: staffActive,
      permissions: staffPermissions,
      oneTimePassword: otpCred,
      pin: pinCred,
      clearPin,
      mustSetPasscode: !editingMember && !pinCred ? true : undefined,
    });

    if (!result.ok) {
      setStaffError(result.error || 'Could not save staff member.');
      return;
    }

    setStaffModalOpen(false);
    if (result.member && (!editingMember || trimmedOtp)) {
      const link = buildStaffLink(businessInviteCode, result.member.inviteToken);
      setSharePayload({
        staffName: result.member.name,
        role: result.member.role,
        inviteLink: link,
        oneTimePassword: trimmedOtp,
        loginPasscode: trimmedPin || undefined,
      });
      setShowShareOtp(false);
      setShowSharePin(false);
    }
    onNotify(
      'success',
      editingMember
        ? 'Staff member updated.'
        : 'Staff member added and unique invite link generated.'
    );
  };

  const openResetModal = (member: StaffMember) => {
    setResetMember(member);
    setResetOtp(generateRandomPassword(10));
    setResetPin('');
    setResetError('');
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetMember) return;
    setResetError('');
    const trimmedOtp = resetOtp.trim();
    const trimmedPin = resetPin.trim();
    if (trimmedOtp.length < 4) {
      setResetError('One-time password must be at least 4 characters.');
      return;
    }
    if (trimmedPin && trimmedPin.length < 4) {
      setResetError('Login passcode must be at least 4 characters.');
      return;
    }
    const [otpHash, pinHash] = await Promise.all([
      createSaltedHash(trimmedOtp),
      trimmedPin ? createSaltedHash(trimmedPin) : Promise.resolve(undefined),
    ]);
    const res = onResetStaffInvite(resetMember.id, otpHash, pinHash);
    if (res.ok && res.inviteToken) {
      setSharePayload({
        staffName: resetMember.name,
        role: resetMember.role,
        inviteLink: buildStaffLink(businessInviteCode, res.inviteToken),
        oneTimePassword: trimmedOtp,
        loginPasscode: trimmedPin || undefined,
      });
      setShowShareOtp(false);
      setShowSharePin(false);
      setResetMember(null);
      onNotify('success', `Generated a new invite link and password for ${resetMember.name}.`);
    }
  };

  // 1) First-Time Owner Passcode Setup
  if (!ownerAuth) {
    return (
      <div className="max-w-md mx-auto py-6 sm:py-12">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 rounded-md bg-[#14294D] text-[#F5D77A] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Set Up Owner Admin Access
            </h1>
            <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed">
              Create a private password or passcode so only the owner or manager can add, invite, or remove staff.
            </p>
          </div>

          <form onSubmit={handleSetupSubmit} className="space-y-4">
            {setupError && (
              <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {setupError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1.5">
                Owner / Manager Name
              </label>
              <input
                type="text"
                value={setupOwnerName}
                onChange={(e) => setSetupOwnerName(e.target.value)}
                placeholder="Enter your name"
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2.5 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1.5">
                Password or Passcode (4+ characters)
              </label>
              <SecretInput
                value={setupPass}
                onChange={setSetupPass}
                placeholder="Create a secure passcode"
                autoComplete="new-password"
                showLabel="Show passcode"
                hideLabel="Hide passcode"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1.5">
                Confirm Password or Passcode
              </label>
              <SecretInput
                value={setupConfirm}
                onChange={setSetupConfirm}
                placeholder="Re-enter passcode"
                autoComplete="new-password"
                showLabel="Show passcode"
                hideLabel="Hide passcode"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] transition-colors"
            >
              Create Owner Passcode
            </button>
          </form>

          <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed border-t border-[#F0EBD8] dark:border-[#233554] pt-4">
            Stored as a salted SHA-256 hash in this browser. Connect Supabase Auth later for server-enforced access across multiple phones.
          </p>
        </div>
      </div>
    );
  }

  // 2) Locked Owner Gate
  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto py-6 sm:py-12">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 rounded-md bg-[#FBF0C4] text-[#8A6100] flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Owner Admin Locked
            </h1>
            <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
              Restricted to {ownerAuth.ownerName} (Owner / Manager). Enter your password or passcode to continue.
            </p>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-4">
            {loginError && (
              <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {loginError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1.5">
                Owner Password or Passcode
              </label>
              <SecretInput
                value={loginPass}
                onChange={setLoginPass}
                placeholder="Enter passcode"
                autoComplete="current-password"
                showLabel="Show passcode"
                hideLabel="Hide passcode"
                required
                autoFocus
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] transition-colors"
            >
              Unlock Owner Admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 3) Unlocked Owner Admin Dashboard
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Owner Admin
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            Signed in as {ownerAuth.ownerName} · manage staff invite links (up to {MAX_STAFF_PER_BUSINESS} per business)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLock}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
          >
            <Lock className="w-4 h-4" />
            Lock Admin
          </button>
          <button
            type="button"
            onClick={openAddStaff}
            disabled={atStaffLimit}
            title={
              atStaffLimit
                ? `Maximum of ${MAX_STAFF_PER_BUSINESS} staff reached`
                : 'Add staff member and generate invite link'
            }
            className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            {atStaffLimit ? `Limit Reached (${MAX_STAFF_PER_BUSINESS})` : 'Add Staff'}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Active Staff</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {activeCount}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {staff.length - activeCount} suspended
          </p>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Staff Capacity</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {staff.length} / {MAX_STAFF_PER_BUSINESS}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
            {MAX_STAFF_PER_BUSINESS - staff.length} invite slots remaining
          </p>
        </div>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">Staff-Recorded Sales</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
            {formatCurrency(staffRecordedTotal, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">Excluding refunded sales</p>
        </div>
      </div>

      {/* Business Staff Invite Link Card */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#EBF1FA] dark:bg-[#1E3B6E] text-[#1D3B6E] dark:text-[#F5D77A] flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {settings.businessName} — Unique Staff Invite Link
              </h2>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Every business you create has its own separate staff link. Opening this link lets staff sign in with their passcode only.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onRegenerateBusinessLink();
              onNotify(
                'info',
                'Regenerated business staff link. Previous business-wide links will no longer work.'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] px-3 py-1.5 text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate Link
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={businessShareLink}
            aria-label="Business staff invite link"
            className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 py-2 text-xs font-mono text-[#14233C] dark:text-[#F2EFE6]"
          />
          <button
            type="button"
            onClick={() =>
              copyText(businessShareLink, 'biz-link', 'Business staff link copied.')
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
          >
            {copiedKey === 'biz-link' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Business Link
              </>
            )}
          </button>
        </div>
      </div>

      {/* Owner Controls: Staff Delete Lock, Gain Visibility & Receipt Printing */}
      <div className="space-y-3">
        {(() => {
          const staffDeleteLocked = settings.lockStaffDeleteGoods !== false;
          return (
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                    staffDeleteLocked
                      ? 'bg-[#1D3B6E] text-[#F5D77A]'
                      : 'bg-[#FAF7EE] dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#9FB0CC] border border-[#E6DFC8] dark:border-[#233554]'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                    Lock Staff from Deleting Goods &amp; Sales
                  </h2>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5 max-w-xl">
                    {staffDeleteLocked
                      ? 'Locked — staff can record, scan, and sell goods, but cannot delete any recorded goods or sales. Only you (the business owner) can delete or issue refunds.'
                      : 'Unlocked — staff are currently allowed to delete recorded goods and sales. Turn this lock back on anytime.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleStaffDeleteLock(!staffDeleteLocked)}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  staffDeleteLocked
                    ? 'bg-[#F5D77A] text-[#14294D] hover:bg-[#EACA66]'
                    : 'bg-[#1D3B6E] text-white hover:bg-[#16305B]'
                }`}
              >
                {staffDeleteLocked ? 'Locked · Click to Unlock' : 'Unlocked · Click to Lock'}
              </button>
            </div>
          );
        })()}

        {(() => {
          const gainHidden = settings.hideGainRevenueForStaff !== false;
          return (
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                    gainHidden
                      ? 'bg-[#1D3B6E] text-[#F5D77A]'
                      : 'bg-[#FAF7EE] dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#9FB0CC] border border-[#E6DFC8] dark:border-[#233554]'
                  }`}
                >
                  {gainHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                    Hide Gain / Profit Revenue from Staff
                  </h2>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5 max-w-xl">
                    {gainHidden
                      ? 'Hidden — staff can still see Total Sales, Total Stock Quantity, and Remaining Stock Value, but Profit/Gain, Cost totals, and Margins stay hidden.'
                      : 'Visible — staff can currently view Gain/Profit totals and profit margins.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleHideGain(!gainHidden)}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  gainHidden
                    ? 'bg-[#F5D77A] text-[#14294D] hover:bg-[#EACA66]'
                    : 'bg-[#1D3B6E] text-white hover:bg-[#16305B]'
                }`}
              >
                {gainHidden ? 'Hidden · Click to Show' : 'Visible · Click to Hide'}
              </button>
            </div>
          );
        })()}

        {(() => {
          const printingOn = settings.printingEnabled !== false;
          return (
            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                    printingOn
                      ? 'bg-[#1D3B6E] text-[#F5D77A]'
                      : 'bg-[#FAF7EE] dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#9FB0CC] border border-[#E6DFC8] dark:border-[#233554]'
                  }`}
                >
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                    Receipt Printing Option
                  </h2>
                  <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5 max-w-xl">
                    {printingOn
                      ? 'Enabled — the Print / PDF button shows on receipts for businesses with a receipt printer.'
                      : 'Disabled — only Save Image and Share buttons appear on receipts.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onTogglePrinting(!printingOn)}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  printingOn
                    ? 'bg-[#F5D77A] text-[#14294D] hover:bg-[#EACA66]'
                    : 'bg-[#1D3B6E] text-white hover:bg-[#16305B]'
                }`}
              >
                {printingOn ? 'Enabled · Click to Hide' : 'Disabled · Click to Enable'}
              </button>
            </div>
          );
        })()}
      </div>

      {/* Staff Directory */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Team &amp; Staff ({staff.length}/{MAX_STAFF_PER_BUSINESS})
          </h2>
          {!atStaffLimit && (
            <button
              type="button"
              onClick={openAddStaff}
              className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline whitespace-nowrap"
            >
              + Add staff &amp; generate link
            </button>
          )}
        </div>

        {staff.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              No staff added yet
            </h3>
            <p className="mt-1.5 text-sm text-[#4B5E7B] dark:text-[#9FB0CC] max-w-md mx-auto">
              Add up to {MAX_STAFF_PER_BUSINESS} staff members. Each time you add someone, an automatic unique invite link and one-time password are generated for them to sign in with their passcode.
            </p>
            <button
              type="button"
              onClick={openAddStaff}
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
            >
              <UserPlus className="w-4 h-4" />
              Add First Staff Member
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Role</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Branch / Contact</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Sales</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                {staff.map((member) => {
                  const stats = staffStats.get(member.id) ?? { count: 0, total: 0 };
                  const personalLink = buildStaffLink(businessInviteCode, member.inviteToken);
                  const accessSummary = member.pin
                    ? member.oneTimePassword && !member.otpUsed
                      ? 'Passcode & OTP ready'
                      : 'Passcode set'
                    : member.oneTimePassword && !member.otpUsed
                    ? 'One-time password ready'
                    : member.otpUsed
                    ? 'OTP used · Reset needed'
                    : 'No passcode set';
                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#192A46]"
                    >
                      <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                        <p
                          className={`font-medium ${
                            member.active
                              ? 'text-[#14233C] dark:text-[#F2EFE6]'
                              : 'text-[#7A8AA3]'
                          }`}
                        >
                          {member.name}
                        </p>
                        <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {accessSummary}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#1D3B6E] dark:text-[#F5D77A] font-medium whitespace-nowrap">
                        {member.role}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                        {[member.branch, member.phone || member.email]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleStaffActive(member.id)}
                          className={`text-xs font-medium hover:underline ${
                            member.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#8A6100] dark:text-[#F5D77A]'
                          }`}
                        >
                          {member.active ? 'Active' : 'Suspended'}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                        {stats.count} · {formatCurrency(stats.total, settings.currency)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                personalLink,
                                `link-${member.id}`,
                                `Copied personal invite link for ${member.name}.`
                              )
                            }
                            title="Copy personal invite link"
                            aria-label={`Copy invite link for ${member.name}`}
                            className="rounded p-1.5 text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                          >
                            {copiedKey === `link-${member.id}` ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Link2 className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetModal(member)}
                            title="Reset invite link & one-time password"
                            aria-label={`Reset link and password for ${member.name}`}
                            className="rounded p-1.5 text-[#1D3B6E] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRevokeStaffSessions(member.id);
                              onNotify('info', `Revoked active sessions for ${member.name}.`);
                            }}
                            title="Revoke active sessions"
                            aria-label={`Revoke sessions for ${member.name}`}
                            className="rounded p-1.5 text-[#8A6100] dark:text-[#F5D77A] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#2A2616]"
                          >
                            <ShieldOff className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStaff(member)}
                            aria-label={`Edit ${member.name}`}
                            className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E] hover:text-[#1D3B6E]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveStaff(member)}
                            title={`Remove ${member.name}`}
                            aria-label={`Remove ${member.name}`}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Multi-Customer & Change Owner Passcode Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-[#1D3B6E] dark:text-[#F5D77A]">
            <Smartphone className="w-5 h-5" />
            <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Multi-Customer &amp; Phone Use
            </h2>
          </div>
          <p className="text-sm text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed">
            On any phone or counter tablet, cashiers can tap <strong>Hold Order</strong> inside <strong>New Sale</strong> to pause one customer, serve the next customer immediately, and switch right back to finish checkout.
          </p>
          <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] leading-relaxed border-t border-[#F0EBD8] dark:border-[#233554] pt-3">
            Invite links and accounts currently work inside this browser. When you connect <strong>Supabase</strong> later, staff links will work across separate phones in real time.
          </p>
        </div>

        {/* Change Owner Passcode */}
        <form
          onSubmit={handleChangeOwnerPasscode}
          className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 text-[#8A6100] dark:text-[#F5D77A]">
            <KeyRound className="w-5 h-5" />
            <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Change Owner Passcode
            </h2>
          </div>

          {passChangeError && (
            <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {passChangeError}
            </div>
          )}

          <div className="space-y-2.5">
            <SecretInput
              value={currentPass}
              onChange={setCurrentPass}
              placeholder="Current passcode"
              autoComplete="current-password"
              showLabel="Show current passcode"
              hideLabel="Hide current passcode"
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <SecretInput
                value={newPass}
                onChange={setNewPass}
                placeholder="New passcode (4+ chars)"
                autoComplete="new-password"
                showLabel="Show new passcode"
                hideLabel="Hide new passcode"
                required
              />
              <SecretInput
                value={newPassConfirm}
                onChange={setNewPassConfirm}
                placeholder="Confirm new passcode"
                autoComplete="new-password"
                showLabel="Show confirm passcode"
                hideLabel="Hide confirm passcode"
                required
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
            >
              Update Passcode
            </button>
          </div>
        </form>
      </div>

      {/* Add / Edit Staff Modal */}
      {staffModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {editingMember ? 'Edit Staff Member' : 'Add Staff & Generate Link'}
              </h2>
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleStaffSubmit} className="p-5 space-y-4">
              {staffError && (
                <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {staffError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Enter staff name"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                    Role
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as StaffRole;
                      setStaffRole(nextRole);
                      if (nextRole !== 'Custom') {
                        setStaffPermissions([...(ROLE_DEFAULT_PERMISSIONS[nextRole] || ['pos'])]);
                      }
                    }}
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                    Branch / Phone Label
                  </label>
                  <input
                    type="text"
                    value={staffBranch}
                    onChange={(e) => setStaffBranch(e.target.value)}
                    placeholder="e.g. Front Desk"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/60 dark:bg-[#0B1424]/60 p-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                      {editingMember
                        ? 'New One-Time Password (optional)'
                        : 'One-Time Password *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setStaffOtp(generateRandomPassword(10))}
                      className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                    >
                      Generate
                    </button>
                  </div>
                  <SecretInput
                    value={staffOtp}
                    onChange={setStaffOtp}
                    placeholder={
                      editingMember
                        ? 'Leave blank to keep current password'
                        : 'Set one-time password for first login'
                    }
                    autoComplete="new-password"
                    showLabel="Show one-time password"
                    hideLabel="Hide one-time password"
                    required={!editingMember}
                  />
                  <p className="mt-1 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                    Share this with the staff member along with their auto-generated link.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                      Login Passcode (optional)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStaffPin(generateNumericPasscode(6));
                        setClearPin(false);
                      }}
                      className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                    >
                      Generate 6-digit
                    </button>
                  </div>
                  <SecretInput
                    value={staffPin}
                    onChange={(val) => {
                      setStaffPin(val);
                      if (val) setClearPin(false);
                    }}
                    placeholder={
                      editingMember?.pin
                        ? 'Leave blank to keep current passcode'
                        : 'Optional — or let staff create one'
                    }
                    autoComplete="new-password"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                  />
                  {editingMember?.pin && (
                    <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearPin}
                        onChange={(e) => setClearPin(e.target.checked)}
                        className="rounded border-[#C9BE99] text-[#1D3B6E]"
                      />
                      Remove existing passcode
                    </label>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E6DFC8] dark:border-[#233554] pt-3">
                <p className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                  Permissions
                </p>
                <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Staff accounts can sell, scan, and record daily operations, and never have access to Settings, Plans &amp; Billing, or Owner Admin.
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {ALL_PERMISSIONS.map((perm) => {
                    const checked = staffPermissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className="flex items-center gap-2 text-[#4B5E7B] dark:text-[#9FB0CC] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setStaffPermissions((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, perm.key]))
                                : prev.filter((k) => k !== perm.key)
                            );
                          }}
                          className="rounded border-[#C9BE99] text-[#1D3B6E]"
                        />
                        <span>{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-[#14233C] dark:text-[#F2EFE6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffActive}
                  onChange={(e) => setStaffActive(e.target.checked)}
                  className="rounded border-[#C9BE99] text-[#1D3B6E]"
                />
                Active staff member
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(false)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {editingMember ? 'Save Staff' : 'Add Staff & Create Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Link & One-Time Password Modal */}
      {resetMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Reset Access · {resetMember.name}
              </h2>
              <button
                type="button"
                onClick={() => setResetMember(null)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetSubmit} className="p-5 space-y-4">
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                This creates a brand-new unique invite link, invalidates the old link, and signs out any active sessions for {resetMember.name}.
              </p>

              {resetError && (
                <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {resetError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                    New One-Time Password *
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetOtp(generateRandomPassword(10))}
                    className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                  >
                    Generate
                  </button>
                </div>
                <SecretInput
                  value={resetOtp}
                  onChange={setResetOtp}
                  placeholder="Enter new one-time password"
                  autoComplete="new-password"
                  showLabel="Show one-time password"
                  hideLabel="Hide one-time password"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                    New Login Passcode (optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetPin(generateNumericPasscode(6))}
                    className="text-[11px] font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                  >
                    Generate 6-digit
                  </button>
                </div>
                <SecretInput
                  value={resetPin}
                  onChange={setResetPin}
                  placeholder="Leave blank to keep existing passcode"
                  autoComplete="new-password"
                  showLabel="Show passcode"
                  hideLabel="Hide passcode"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetMember(null)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  Generate New Link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Share Staff Access Modal (Shown once after creating or resetting) */}
      {sharePayload && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  Share Access with {sharePayload.staffName}
                </h2>
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                  {sharePayload.role} · {settings.businessName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSharePayload(null)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-md border border-[#F5D77A] bg-[#FBF0C4]/50 dark:bg-[#2A2616] px-3 py-2 text-xs text-[#704E00] dark:text-[#F5D77A]">
                Copy these details now. Once you close this window, the password is stored only as an encrypted hash and cannot be viewed again.
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Unique Staff Invite Link</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={sharePayload.inviteLink}
                    className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      copyText(sharePayload.inviteLink, 'share-link', 'Staff link copied.')
                    }
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-3 py-2 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                  >
                    {copiedKey === 'share-link' ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {sharePayload.oneTimePassword && (
                <div>
                  <label className="block text-xs font-medium mb-1">One-Time Password</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showShareOtp ? 'text' : 'password'}
                        readOnly
                        value={sharePayload.oneTimePassword}
                        className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] pl-3 pr-9 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowShareOtp((v) => !v)}
                        aria-label={showShareOtp ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#4B5E7B] dark:text-[#9FB0CC]"
                      >
                        {showShareOtp ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          sharePayload.oneTimePassword,
                          'share-otp',
                          'One-time password copied.'
                        )
                      }
                      className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-3 py-2 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                    >
                      {copiedKey === 'share-otp' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {sharePayload.loginPasscode && (
                <div>
                  <label className="block text-xs font-medium mb-1">Login Passcode</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showSharePin ? 'text' : 'password'}
                        readOnly
                        value={sharePayload.loginPasscode}
                        className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] pl-3 pr-9 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSharePin((v) => !v)}
                        aria-label={showSharePin ? 'Hide passcode' : 'Show passcode'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#4B5E7B] dark:text-[#9FB0CC]"
                      >
                        {showSharePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          sharePayload.loginPasscode || '',
                          'share-pin',
                          'Login passcode copied.'
                        )
                      }
                      className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-3 py-2 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                    >
                      {copiedKey === 'share-pin' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const lines = [
                      `${settings.businessName} — Staff Access`,
                      `Name: ${sharePayload.staffName} (${sharePayload.role})`,
                      `Link: ${sharePayload.inviteLink}`,
                    ];
                    if (sharePayload.oneTimePassword) {
                      lines.push(`One-Time Password: ${sharePayload.oneTimePassword}`);
                    }
                    if (sharePayload.loginPasscode) {
                      lines.push(`Login Passcode: ${sharePayload.loginPasscode}`);
                    }
                    lines.push('Open the link and enter your passcode to sign in.');
                    copyText(lines.join('\n'), 'share-all', 'All staff access details copied.');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {copiedKey === 'share-all' ? (
                    <>
                      <Check className="w-4 h-4" />
                      Copied All Details
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy All Details
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSharePayload(null)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2.5 text-sm font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
