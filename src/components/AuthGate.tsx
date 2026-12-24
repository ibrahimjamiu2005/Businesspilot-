import { useState } from 'react';
import { ArrowRight, KeyRound, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import type { BusinessTenant, PlatformUserAccount, SecretCredential, ThemeMode } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchOwnerAccountFromSupabase } from '../lib/supabaseSync';
import { createSaltedHash, verifySaltedHash } from '../utils/crypto';
import { SecretInput } from './SecretInput';

interface AuthGateProps {
  users: PlatformUserAccount[];
  platformName: string;
  allowNewSignups: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRegister: (input: {
    name: string;
    businessName: string;
    email: string;
    password: SecretCredential;
    passcode: SecretCredential;
    supabaseAuthUserId?: string;
  }) => {
    ok: boolean;
    error?: string;
    user?: PlatformUserAccount;
    businessId?: string;
    business?: BusinessTenant;
  };
  onLoginSuccess: (
    user: PlatformUserAccount,
    supabaseMeta?: { authUserId: string; passcode?: SecretCredential }
  ) => void;
  onSetLegacyPasscode: (userId: string, passcode: SecretCredential) => void;
  onOpenStaffGate: () => void;
}

export function AuthGate({
  users,
  platformName,
  allowNewSignups,
  theme,
  onToggleTheme,
  onRegister,
  onLoginSuccess,
  onSetLegacyPasscode,
  onOpenStaffGate,
}: AuthGateProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(
    users.length === 0 && allowNewSignups ? 'signup' : 'signin'
  );

  // Sign In state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginPasscode, setLoginPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Legacy passcode setup (if an older account has no passcode yet)
  const [legacyUser, setLegacyUser] = useState<PlatformUserAccount | null>(null);
  const [legacyPasscode, setLegacyPasscode] = useState('');
  const [legacyConfirm, setLegacyConfirm] = useState('');
  const [legacyError, setLegacyError] = useState('');

  // Sign Up state
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [signupError, setSignupError] = useState('');
  const [signupBusy, setSignupBusy] = useState(false);

  const [legacySupabaseUid, setLegacySupabaseUid] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const normalizedEmail = loginEmail.trim().toLowerCase();
    if (!normalizedEmail || !loginPassword) {
      setLoginError('Enter your email and password.');
      return;
    }

    setLoginBusy(true);
    try {
      const localAccount = users.find((u) => u.email.toLowerCase() === normalizedEmail) || null;

      // 1) Authenticate via Supabase Auth when configured
      if (isSupabaseConfigured && supabase) {
        const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password: loginPassword,
        });

        if (!authErr && authData.user) {
          const remoteOwner = await fetchOwnerAccountFromSupabase(authData.user.id);
          const passcodeHash = remoteOwner?.passcode || localAccount?.passcode;
          const resolvedPassword = localAccount?.password || (await createSaltedHash(loginPassword));
          const resolvedUser: PlatformUserAccount = localAccount || {
            id: remoteOwner?.id || authData.user.id,
            name:
              remoteOwner?.name ||
              (authData.user.user_metadata?.full_name as string) ||
              normalizedEmail.split('@')[0],
            email: normalizedEmail,
            password: resolvedPassword,
            passcode: passcodeHash,
            createdAt: new Date().toISOString().slice(0, 10),
          };

          if (!passcodeHash) {
            setLegacySupabaseUid(authData.user.id);
            setLegacyUser(resolvedUser);
            setLegacyPasscode('');
            setLegacyConfirm('');
            setLegacyError('');
            return;
          }

          if (!loginPasscode.trim()) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            setLoginError('Enter your passcode to sign in.');
            return;
          }

          const passcodeOk = await verifySaltedHash(loginPasscode, passcodeHash);
          if (!passcodeOk) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            setLoginError('Incorrect email, password, or passcode.');
            return;
          }

          setLoginPassword('');
          setLoginPasscode('');
          onLoginSuccess(
            { ...resolvedUser, passcode: passcodeHash },
            { authUserId: authData.user.id, passcode: passcodeHash }
          );
          return;
        }

        // If user exists only locally (created before connecting Supabase), fall through below;
        // otherwise return Supabase's friendly auth message.
        if (!localAccount) {
          const msg = authErr?.message || 'Incorrect email, password, or passcode.';
          setLoginError(
            /email not confirmed/i.test(msg)
              ? 'Please confirm your email address using the link sent by Supabase before signing in.'
              : 'Incorrect email, password, or passcode.'
          );
          return;
        }
      }

      // 2) Local salted-hash fallback (offline or pre-Supabase local account)
      if (!localAccount) {
        setLoginError('No account found with that email address.');
        return;
      }

      const passwordOk = await verifySaltedHash(loginPassword, localAccount.password);
      if (!passwordOk) {
        setLoginError('Incorrect email, password, or passcode.');
        return;
      }

      if (!localAccount.passcode) {
        setLegacySupabaseUid(null);
        setLegacyUser(localAccount);
        setLegacyPasscode('');
        setLegacyConfirm('');
        setLegacyError('');
        return;
      }

      if (!loginPasscode.trim()) {
        setLoginError('Enter your passcode to sign in.');
        return;
      }

      const passcodeOk = await verifySaltedHash(loginPasscode, localAccount.passcode);
      if (!passcodeOk) {
        setLoginError('Incorrect email, password, or passcode.');
        return;
      }

      // Upgrade existing local owner smoothly into Supabase Auth if connected
      let upgradedAuthUid: string | undefined;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: upData } = await supabase.auth.signUp({
            email: normalizedEmail,
            password: loginPassword,
            options: { data: { full_name: localAccount.name } },
          });
          if (upData.session?.user?.id) {
            upgradedAuthUid = upData.session.user.id;
          }
        } catch {
          // Continue locally without blocking sign-in
        }
      }

      setLoginPassword('');
      setLoginPasscode('');
      onLoginSuccess(
        localAccount,
        upgradedAuthUid ? { authUserId: upgradedAuthUid, passcode: localAccount.passcode } : undefined
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLegacyPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legacyUser) return;
    setLegacyError('');
    if (legacyPasscode.length < 4) {
      setLegacyError('Passcode must be at least 4 characters.');
      return;
    }
    if (legacyPasscode !== legacyConfirm) {
      setLegacyError('Passcodes do not match.');
      return;
    }
    const hashed = await createSaltedHash(legacyPasscode);
    onSetLegacyPasscode(legacyUser.id, hashed);
    const updatedUser: PlatformUserAccount = { ...legacyUser, passcode: hashed };
    const authUid = legacySupabaseUid;
    setLegacyUser(null);
    setLegacySupabaseUid(null);
    setLegacyPasscode('');
    setLegacyConfirm('');
    onLoginSuccess(
      updatedUser,
      authUid ? { authUserId: authUid, passcode: hashed } : undefined
    );
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError('');
    const normalizedEmail = email.trim().toLowerCase();
    if (!name.trim()) {
      setSignupError('Enter your full name.');
      return;
    }
    if (!businessName.trim()) {
      setSignupError('Enter your business name.');
      return;
    }
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setSignupError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setSignupError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setSignupError('Passwords do not match.');
      return;
    }
    if (passcode.length < 4) {
      setSignupError('Passcode must be at least 4 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setSignupError('Passcodes do not match.');
      return;
    }

    setSignupBusy(true);
    try {
      const [passwordHash, passcodeHash] = await Promise.all([
        createSaltedHash(password),
        createSaltedHash(passcode),
      ]);

      let supabaseAuthUserId: string | undefined;
      if (isSupabaseConfigured && supabase) {
        const { data: supaData, error: supaErr } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              full_name: name.trim(),
              business_name: businessName.trim(),
            },
          },
        });

        if (supaErr) {
          setSignupError(supaErr.message || 'Could not create your cloud account.');
          return;
        }

        if (!supaData.session && supaData.user) {
          // Email confirmation is turned on in Supabase Auth
          setSignupError(
            'Account created! Please check your email and click the confirmation link, then sign in with your email, password, and passcode.'
          );
          return;
        }

        supabaseAuthUserId = supaData.user?.id;
      }

      const res = onRegister({
        name: name.trim(),
        businessName: businessName.trim(),
        email: normalizedEmail,
        password: passwordHash,
        passcode: passcodeHash,
        supabaseAuthUserId,
      });
      if (!res.ok) {
        setSignupError(res.error || 'Could not create account.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setPasscode('');
      setConfirmPasscode('');
    } finally {
      setSignupBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7EE] dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] flex flex-col transition-colors">
      <header className="w-full px-4 sm:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/businesspilot-logo.png"
            alt={platformName || 'BusinessPilot'}
            className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-sm"
          />
          <div>
            <span className="block font-display text-sm font-bold tracking-tight">
              {platformName || 'BusinessPilot'}
            </span>
            <span className="block text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
              Run Your Business. Control Everything.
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
        <div className="w-full max-w-md space-y-5">
          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-sm overflow-hidden">
            {legacyUser ? (
              <form onSubmit={handleLegacyPasscodeSubmit} className="p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-[#14294D] text-[#F5D77A] flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-lg font-bold">Create Your Passcode</h1>
                    <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Welcome back, {legacyUser.name}. Add a passcode for future sign-ins.
                    </p>
                  </div>
                </div>

                {legacyError && (
                  <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {legacyError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium mb-1">New Passcode (4+ chars)</label>
                  <SecretInput
                    value={legacyPasscode}
                    onChange={setLegacyPasscode}
                    placeholder="Enter passcode"
                    autoComplete="new-password"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Confirm Passcode</label>
                  <SecretInput
                    value={legacyConfirm}
                    onChange={setLegacyConfirm}
                    placeholder="Re-enter passcode"
                    autoComplete="new-password"
                    showLabel="Show passcode"
                    hideLabel="Hide passcode"
                    required
                  />
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setLegacyUser(null)}
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2.5 text-sm font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#192A46]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B]"
                  >
                    Save Passcode &amp; Continue
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="grid grid-cols-2 border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setSignupError('');
                    }}
                    className={`py-3.5 text-sm font-semibold border-b-2 transition-colors ${
                      mode === 'signin'
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-white dark:bg-[#121F35] text-[#14294D] dark:text-[#F5D77A]'
                        : 'border-transparent text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
                    }`}
                  >
                    Owner Sign In
                  </button>
                  <button
                    type="button"
                    disabled={!allowNewSignups}
                    onClick={() => {
                      setMode('signup');
                      setLoginError('');
                    }}
                    className={`py-3.5 text-sm font-semibold border-b-2 transition-colors disabled:opacity-50 ${
                      mode === 'signup'
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-white dark:bg-[#121F35] text-[#14294D] dark:text-[#F5D77A]'
                        : 'border-transparent text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {mode === 'signin' ? (
                  <form onSubmit={handleSignIn} className="p-6 sm:p-7 space-y-4">
                    <div className="space-y-1">
                      <h1 className="font-display text-xl font-bold tracking-tight">
                        Welcome back
                      </h1>
                      <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                        Sign in with your email, password, and passcode.
                      </p>
                    </div>

                    {loginError && (
                      <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {loginError}
                      </div>
                    )}

                    <div>
                      <label htmlFor="signin-email" className="block text-xs font-medium mb-1">
                        Email Address
                      </label>
                      <input
                        id="signin-email"
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="you@yourbusiness.com"
                        autoComplete="email"
                        required
                        className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2.5 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="signin-password" className="block text-xs font-medium mb-1">
                        Password
                      </label>
                      <SecretInput
                        id="signin-password"
                        value={loginPassword}
                        onChange={setLoginPassword}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        showLabel="Show password"
                        hideLabel="Hide password"
                        required
                      />
                    </div>

                    <div>
                      <label htmlFor="signin-passcode" className="block text-xs font-medium mb-1">
                        Passcode
                      </label>
                      <SecretInput
                        id="signin-passcode"
                        value={loginPasscode}
                        onChange={setLoginPasscode}
                        placeholder="Enter your passcode"
                        autoComplete="off"
                        showLabel="Show passcode"
                        hideLabel="Hide passcode"
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loginBusy}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-60 transition-colors"
                    >
                      <span>{loginBusy ? 'Signing in...' : 'Sign In'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSignUp} className="p-6 sm:p-7 space-y-3.5">
                    <div className="space-y-1">
                      <h1 className="font-display text-xl font-bold tracking-tight">
                        Create your owner account
                      </h1>
                      <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                        Manage multiple businesses, each with its own staff invite link (up to 200 staff per business).
                      </p>
                    </div>

                    {signupError && (
                      <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                        {signupError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="signup-name" className="block text-xs font-medium mb-1">
                          Full Name
                        </label>
                        <input
                          id="signup-name"
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your name"
                          autoComplete="name"
                          required
                          className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="signup-biz" className="block text-xs font-medium mb-1">
                          Business Name
                        </label>
                        <input
                          id="signup-biz"
                          type="text"
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="Your shop or brand"
                          required
                          className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="signup-email" className="block text-xs font-medium mb-1">
                        Email Address
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@yourbusiness.com"
                        autoComplete="email"
                        required
                        className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-base sm:text-sm focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="signup-password" className="block text-xs font-medium mb-1">
                          Password (6+ chars)
                        </label>
                        <SecretInput
                          id="signup-password"
                          value={password}
                          onChange={setPassword}
                          placeholder="Create password"
                          autoComplete="new-password"
                          showLabel="Show password"
                          hideLabel="Hide password"
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="signup-password-confirm" className="block text-xs font-medium mb-1">
                          Confirm Password
                        </label>
                        <SecretInput
                          id="signup-password-confirm"
                          value={confirmPassword}
                          onChange={setConfirmPassword}
                          placeholder="Repeat password"
                          autoComplete="new-password"
                          showLabel="Show password"
                          hideLabel="Hide password"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="signup-passcode" className="block text-xs font-medium mb-1">
                          Passcode (4+ chars)
                        </label>
                        <SecretInput
                          id="signup-passcode"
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
                        <label htmlFor="signup-passcode-confirm" className="block text-xs font-medium mb-1">
                          Confirm Passcode
                        </label>
                        <SecretInput
                          id="signup-passcode-confirm"
                          value={confirmPasscode}
                          onChange={setConfirmPasscode}
                          placeholder="Repeat passcode"
                          autoComplete="new-password"
                          showLabel="Show passcode"
                          hideLabel="Hide passcode"
                          required
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={signupBusy}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-60 transition-colors"
                    >
                      <span>{signupBusy ? 'Creating account...' : 'Create Account'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}

                <div className="border-t border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/70 dark:bg-[#0F1B2E]/60 px-6 py-4 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={onOpenStaffGate}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Staff Invite / Passcode
                  </button>
                </div>
              </>
            )}
          </div>

          <p className="flex items-start gap-2 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] px-1">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1D3B6E] dark:text-[#F5D77A]" />
            <span>
              {isSupabaseConfigured
                ? 'Cloud sync is connected with Row Level Security. Passcodes are stored only as salted SHA-256 hashes — plain text secrets are never saved.'
                : 'Your password and passcode are saved in this browser as salted SHA-256 hashes — plain text secrets are never stored.'}
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
