import { useState } from 'react';
import { CheckCircle2, Lock, Unlock, Wrench } from 'lucide-react';

export function MaintenanceNoticeView() {
  return (
    <div className="gsm-page-enter mx-auto max-w-2xl py-8 sm:py-14">
      <section
        role="alert"
        className="gsm-card space-y-4 border-t-4 border-t-[var(--gsm-cta)] p-8 text-center sm:p-12"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-[var(--gsm-cta)] dark:text-amber-300">
          <Wrench className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-[var(--gsm-ink)] sm:text-3xl">
          We are under maintenance
        </h1>
        <p className="text-xl italic leading-relaxed text-[var(--gsm-ink)] sm:text-2xl">
          Good things take a{' '}
          <span className="font-semibold text-[var(--gsm-accent-text)]">little patience</span>. We are
          polishing things to serve you{' '}
          <span className="font-semibold text-[var(--gsm-accent-text)]">better</span>.
        </p>
        <p className="mx-auto max-w-md text-sm text-[var(--gsm-ink-muted)]">
          Please check back soon. Thank you for waiting. Note: policy for in-flight orders and
          payments during maintenance is TBD.
        </p>
      </section>
    </div>
  );
}

interface DeveloperPanelViewProps {
  maintenanceActive: boolean;
  isUnlocked: boolean;
  lastUpdateMessage: string;
  onUnlock: (enteredKey: string) => Promise<string | null>;
  onMarkUpdateComplete: (note: string) => Promise<string | null>;
}

export function DeveloperPanelView({
  maintenanceActive,
  isUnlocked,
  lastUpdateMessage,
  onUnlock,
  onMarkUpdateComplete,
}: DeveloperPanelViewProps) {
  const [enteredKey, setEnteredKey] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [error, setError] = useState('');
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = enteredKey.trim();
    if (!cleaned) {
      setError('Enter the access key provided by the admin.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const errMsg = await onUnlock(cleaned);
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setEnteredKey('');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteError('');
    setBusy(true);
    try {
      const errMsg = await onMarkUpdateComplete(
        updateNote.trim() || 'Update marked complete by developer.',
      );
      if (errMsg) {
        setNoteError(errMsg);
        return;
      }
      setUpdateNote('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gsm-page-enter mx-auto max-w-xl space-y-6 py-4">
      <div>
        <p className="text-sm font-semibold text-[var(--gsm-accent)]">
          Developer panel · Server-verified role
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--gsm-ink)]">
          Maintenance workspace
        </h1>
        <p className="mt-1 text-sm text-[var(--gsm-ink-muted)]">
          Access keys are verified strictly on the server and revoked immediately when maintenance
          is turned off. Automatic key expiry/TTL is TBD.
        </p>
      </div>

      {!maintenanceActive ? (
        <section className="gsm-card space-y-3 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink-muted)]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-bold text-[var(--gsm-ink)]">Locked</h2>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            Maintenance mode is OFF. Only the admin can turn it on and issue a temporary random
            access key.
          </p>
        </section>
      ) : !isUnlocked ? (
        <form onSubmit={(e) => void handleUnlock(e)} className="gsm-card space-y-4 p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-[var(--gsm-accent)]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Enter access key</h2>
          </div>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            Maintenance mode is active. Paste the current access key created by the admin. Wrong,
            old, or non-developer attempts are refused by the server.
          </p>
          <input
            type="password"
            value={enteredKey}
            onChange={(e) => setEnteredKey(e.target.value)}
            placeholder="GSM-XXXX-XXXX-XXXX"
            aria-label="Developer access key"
            autoComplete="off"
            className="font-mono min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm uppercase tracking-wider text-[var(--gsm-ink)]"
          />
          {error && (
            <p role="alert" className="text-sm font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="gsm-btn gsm-btn-primary w-full disabled:opacity-60"
          >
            <Unlock className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Verifying on server...' : 'Unlock developer panel'}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleComplete(e)} className="gsm-card space-y-4 p-6">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-lg font-bold">Access verified</h2>
          </div>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            Maintenance mode is currently active for users. Record an update note below when work
            is finished. Access stops working as soon as the admin turns maintenance off.
          </p>
          <label className="block text-sm">
            <span className="font-medium text-[var(--gsm-ink)]">Update note (optional)</span>
            <input
              type="text"
              maxLength={300}
              value={updateNote}
              onChange={(e) => setUpdateNote(e.target.value)}
              placeholder="e.g., Catalog filter update finished"
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
            />
          </label>
          {noteError && (
            <p role="alert" className="text-sm font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
              {noteError}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="gsm-btn gsm-btn-primary w-full disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Mark update complete'}
          </button>
          {lastUpdateMessage && (
            <p className="gsm-info-box p-3 text-sm text-[var(--gsm-ink)]">
              Last note: {lastUpdateMessage}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
