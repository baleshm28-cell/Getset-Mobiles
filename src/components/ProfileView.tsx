import { useState } from 'react';
import { deleteUser, updateProfile, type User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Palette, RotateCcw, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import { db, mapAuthError } from '../lib/firebase';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';
import type { ScreenState, ThemeMode, VisualTheme } from '../types/navigation';

interface ProfileViewProps {
  user: User | null;
  verifiedRole: string;
  screenState: ScreenState;
  personalizationEnabled: boolean;
  consentGiven: boolean;
  theme: ThemeMode;
  visualTheme: VisualTheme;
  onToggleTheme: () => void;
  onChangeVisualTheme: (next: VisualTheme) => void;
  onTogglePersonalization: (enabled: boolean) => void;
  onChangeState: (state: ScreenState) => void;
  onProfileUpdated: (name: string) => void;
  onAccountDeleted: () => void;
  onBackHome: () => void;
}

export function ProfileView({
  user,
  verifiedRole,
  screenState,
  personalizationEnabled,
  consentGiven,
  theme,
  visualTheme,
  onToggleTheme,
  onChangeVisualTheme,
  onTogglePersonalization,
  onChangeState,
  onProfileUpdated,
  onAccountDeleted,
  onBackHome,
}: ProfileViewProps) {
  const [nameDraft, setNameDraft] = useState(user?.displayName || '');
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  if (screenState === 'loading') {
    return <LoadingState label="Loading account settings..." />;
  }

  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load account settings right now."
        onRetry={() => onChangeState('ready')}
      />
    );
  }

  if (!user || screenState === 'empty') {
    return (
      <EmptyState
        title="Sign in to manage your profile"
        description="Edit profile, privacy consent details, and account deletion require a signed-in account."
        actionLabel="Back to home"
        onAction={onBackHome}
      />
    );
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (clean.length < 2 || clean.length > 100) {
      setSaveError('Enter a name between 2 and 100 characters.');
      return;
    }
    setSaveError('');
    setSaveSuccess('');
    setSaveBusy(true);
    try {
      await updateProfile(user!, { displayName: clean });
      try {
        await updateDoc(doc(db, 'users', user!.uid), {
          name: clean,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Keep Auth displayName update even if profile doc write is blocked in preview
      }
      setSaveSuccess('Profile name updated.');
      onProfileUpdated(clean);
    } catch (err) {
      setSaveError(mapAuthError(err));
    } finally {
      setSaveBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm account deletion.');
      return;
    }
    setDeleteError('');
    setDeleteBusy(true);
    try {
      try {
        await deleteDoc(doc(db, 'users', user!.uid, 'private', 'info'));
        await deleteDoc(doc(db, 'users', user!.uid));
      } catch {
        // Continue to delete Auth account even if Firestore doc already absent
      }
      await deleteUser(user!);
      onAccountDeleted();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        setDeleteError(
          'For security, please log out and sign back in before deleting your account.',
        );
      } else {
        setDeleteError(mapAuthError(err));
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="gsm-page-enter space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--gsm-accent-text)]">Account &amp; DPDP controls</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
          Profile &amp; Privacy
        </h1>
        <p className="mt-1 text-base italic text-[var(--gsm-accent-text)]">
          Your data, clearly in your hands.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        {/* Edit Profile */}
        <div className="space-y-6">
        <form onSubmit={(e) => void handleSaveProfile(e)} className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Edit profile</h2>
          </div>

          <div>
            <label htmlFor="prof-name" className="block text-sm font-medium text-[var(--gsm-ink)]">
              Display name
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={100}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
            />
          </div>

          <dl className="divide-y divide-[var(--gsm-border)] text-sm">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[var(--gsm-ink-muted)]">Email</dt>
              <dd className="truncate font-semibold text-[var(--gsm-ink)]">{user.email || 'Not provided'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[var(--gsm-ink-muted)]">Email verified</dt>
              <dd className="font-semibold text-[var(--gsm-ink)]">{user.emailVerified ? 'Yes' : 'No'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-[var(--gsm-ink-muted)]">Account role</dt>
              <dd className="font-semibold capitalize text-[var(--gsm-accent-text)]">{verifiedRole} (server-verified)</dd>
            </div>
          </dl>

          {saveError && (
            <p role="alert" className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
              {saveError}
            </p>
          )}
          {saveSuccess && (
            <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {saveSuccess}
            </p>
          )}

          <button type="submit" disabled={saveBusy} className="gsm-btn gsm-btn-primary">
            {saveBusy ? 'Saving...' : 'Save profile'}
          </button>
        </form>

        {/* Appearance & Theme Undo */}
        <section className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Appearance &amp; theme undo</h2>
          </div>
          <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
            Switch colours, frosted glass surfaces, and fonts without affecting any features,
            sidebar navigation, universal Back button, or saved data.
          </p>
          <div className="gsm-info-box flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div>
              <p className="text-sm font-bold text-[var(--gsm-ink)]">Brightness mode</p>
              <p className="text-xs text-[var(--gsm-ink-muted)]">
                Currently using {theme === 'dark' ? 'Dark mode' : 'Light mode'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="gsm-btn gsm-btn-secondary min-h-[40px] px-4 text-xs"
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'}
            </button>
          </div>
          <div className="gsm-info-box flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div>
              <p className="text-sm font-bold text-[var(--gsm-ink)]">Visual theme preset</p>
              <p className="text-xs text-[var(--gsm-ink-muted)]">
                {visualTheme === 'glass'
                  ? 'Glass UI active (previous classic colours are saved safely).'
                  : 'Previous classic theme restored. Features & data remain intact.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeVisualTheme(visualTheme === 'glass' ? 'legacy' : 'glass')}
              className="gsm-btn gsm-btn-outline min-h-[40px] px-3.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {visualTheme === 'glass' ? 'Go back to previous theme' : 'Use Glass UI theme'}
            </button>
          </div>
        </section>
        </div>

        {/* Privacy Consent & Delete Account */}
        <div className="space-y-6">
          <section className="gsm-card space-y-3 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Privacy consent (DPDP Act 2023)</h2>
            </div>
            <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
              Consent timestamp is recorded on account creation (<code className="font-mono text-xs">consentAt</code>).
              We never store card numbers, CVV, OTPs, or full IMEI numbers in public views.
            </p>
            <div className="gsm-info-box space-y-2.5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[var(--gsm-ink)]">
                    Personalised phone recommendations
                  </p>
                  <p className="text-xs text-[var(--gsm-ink-muted)]">
                    {personalizationEnabled && consentGiven
                      ? 'Active — uses your budget, searches, views, wishlist & purchases.'
                      : 'Paused — you only see generic newest & popular phones.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePersonalization(!(personalizationEnabled && consentGiven))}
                  aria-pressed={personalizationEnabled && consentGiven}
                  className={`gsm-btn min-h-[38px] px-3.5 text-xs ${
                    personalizationEnabled && consentGiven ? 'gsm-btn-primary' : 'gsm-btn-outline'
                  }`}
                >
                  {personalizationEnabled && consentGiven ? 'On · Turn off' : 'Off · Turn on'}
                </button>
              </div>
            </div>
            <p className="gsm-info-box p-3 text-xs text-[var(--gsm-ink-muted)]">
              Final Privacy Policy text, Terms of Service, Grievance Officer contact, and formal
              data-deletion retention timeline are currently <strong>TBD (Open Question D09)</strong>.
            </p>
          </section>

          <section className="gsm-card space-y-3 border-rose-500/35 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[#b91c1c] dark:text-[#fca5a5]">
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-lg font-bold">Delete account</h2>
            </div>
            <p className="text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
              Permanently deletes your sign-in account and profile document. Active orders/records
              retention timelines are TBD under final legal policy.
            </p>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(true);
                  setDeleteError('');
                }}
                className="gsm-btn gsm-btn-outline border-rose-500/45 text-[#b91c1c] dark:text-[#fca5a5]"
              >
                Delete my account
              </button>
            ) : (
              <div className="space-y-3 rounded-xl border border-rose-500/45 bg-rose-500/10 p-4">
                <p className="flex items-center gap-2 text-xs font-bold text-[var(--gsm-ink)]">
                  <AlertTriangle className="h-4 w-4 text-[#b91c1c] dark:text-[#fca5a5]" aria-hidden="true" />
                  Type DELETE to confirm permanent deletion
                </p>
                <input
                  type="text"
                  value={deleteText}
                  onChange={(e) => setDeleteText(e.target.value)}
                  placeholder="Type DELETE"
                  aria-label="Type DELETE to confirm account deletion"
                  className="font-mono min-h-[42px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-sm text-[var(--gsm-ink)]"
                />
                {deleteError && (
                  <p role="alert" className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
                    {deleteError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => void handleDeleteAccount()}
                    className="gsm-btn min-h-[40px] border border-[#b91c1c] bg-[#b91c1c] px-4 text-xs text-white"
                  >
                    {deleteBusy ? 'Deleting...' : 'Confirm delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setDeleteText('');
                      setDeleteError('');
                    }}
                    className="gsm-btn gsm-btn-outline min-h-[40px] px-4 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
