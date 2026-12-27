import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { auth, ensureUserProfile, googleProvider, mapAuthError } from '../lib/firebase';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  onContinueAsGuest: () => void;
  onAuthComplete: (message: string) => void;
  onToggleTheme: () => void;
  theme: 'dark' | 'light';
}

type AuthTab = 'login' | 'register' | 'reset';

export function LoginScreen({
  onContinueAsGuest,
  onAuthComplete,
  onToggleTheme,
  theme,
}: LoginScreenProps) {
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const switchTab = (next: AuthTab) => {
    setAuthTab(next);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    if (authTab === 'reset') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setNotice(
          'Password reset link sent. Check your inbox (and spam folder) for instructions.',
        );
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError('Enter your password.');
      return;
    }

    if (authTab === 'register') {
      if (name.trim().length < 2) {
        setError('Enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!consent) {
        setError('Please accept the data consent notice to create your account.');
        return;
      }
    }

    setBusy(true);
    try {
      if (authTab === 'login') {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await ensureUserProfile(cred.user);
        onAuthComplete('Signed in to GetSetMobiles');
      } else {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = name.trim().slice(0, 100);
        await updateProfile(cred.user, { displayName: cleanName });
        await ensureUserProfile(cred.user, cleanName);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Account creation still succeeded; user can resend verification later
        }
        onAuthComplete('Account created! Please verify your email from your inbox.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user);
      onAuthComplete('Signed in with Google');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="gsm-chrome-solid flex h-16 items-center justify-between border-b px-4 text-white sm:px-6">
        <BrandLogo surface="dark" size="md" />
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-[#eba278]/60 bg-[#9c4221] px-4 text-sm font-semibold text-white transition-transform duration-150 hover:bg-[#7c3318] active:scale-95"
        >
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-3 py-8 sm:px-5 sm:py-12">
        <div className="gsm-card gsm-page-enter w-full max-w-lg p-6 shadow-2xl sm:p-8">
          <div className="text-center">
            <div className="inline-flex rounded-2xl bg-[#211712] px-4 py-2">
              <BrandLogo surface="dark" size="md" />
            </div>
            <h1 className="mt-5 text-2xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-3xl">
              {authTab === 'login'
                ? 'Welcome back'
                : authTab === 'register'
                  ? 'Create account'
                  : 'Reset password'}
            </h1>
            <p className="mt-1.5 text-sm italic text-[var(--gsm-accent-text)]">
              Every great upgrade starts with a trusted handoff.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Account actions"
            className="mt-6 grid grid-cols-3 gap-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-1"
          >
            {([
              { id: 'login', label: 'Log in' },
              { id: 'register', label: 'Register' },
              { id: 'reset', label: 'Reset' },
            ] as const).map((tab) => {
              const active = authTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchTab(tab.id)}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                      : 'text-[var(--gsm-ink)] hover:bg-[var(--gsm-accent-soft)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {authTab === 'register' && (
              <div>
                <label
                  htmlFor="login-name"
                  className="block text-sm font-medium text-[var(--gsm-ink)]"
                >
                  Full name
                </label>
                <input
                  id="login-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  autoComplete="name"
                  maxLength={100}
                  required
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-[var(--gsm-ink)]"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                maxLength={254}
                required
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
              />
            </div>

            {authTab !== 'reset' && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-pass"
                    className="block text-sm font-medium text-[var(--gsm-ink)]"
                  >
                    Password
                  </label>
                  {authTab === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchTab('reset')}
                      className="text-xs font-semibold text-[var(--gsm-accent-text)] underline underline-offset-4"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="login-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                  required
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                />
              </div>
            )}

            {authTab === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="login-confirm-pass"
                    className="block text-sm font-medium text-[var(--gsm-ink)]"
                  >
                    Confirm password
                  </label>
                  <input
                    id="login-confirm-pass"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                  />
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--gsm-accent)]"
                  />
                  <span>
                    I consent to GetSetMobiles storing my account profile securely in Firebase.
                    New accounts always start as regular users. Final DPDP privacy policy text is
                    TBD before launch.
                  </span>
                </label>
              </>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-medium text-[#b91c1c] dark:text-[#fca5a5]"
              >
                {error}
              </p>
            )}

            {notice && (
              <p
                role="status"
                aria-live="polite"
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-medium text-emerald-900 dark:text-emerald-200"
              >
                {notice}
              </p>
            )}

            <button type="submit" disabled={busy} className="gsm-btn gsm-btn-primary w-full">
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Please wait...</span>
                </>
              ) : authTab === 'login' ? (
                'Log in'
              ) : authTab === 'register' ? (
                'Create user account'
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Send reset link</span>
                </>
              )}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-[var(--gsm-ink-muted)]">
            <span className="h-px flex-1 bg-[var(--gsm-border)]" />
            <span>or</span>
            <span className="h-px flex-1 bg-[var(--gsm-border)]" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="gsm-btn gsm-btn-secondary w-full"
          >
            Continue with Google
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onContinueAsGuest}
            className="gsm-btn gsm-btn-outline mt-3 w-full"
          >
            Browse catalog as guest
          </button>

          <p className="gsm-info-box mt-5 flex items-start justify-center gap-1.5 p-3 text-center text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
            <span>
              Secured by Firebase Authentication. New registrations always receive the user role;
              admin and developer roles are assigned only from the server.
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
