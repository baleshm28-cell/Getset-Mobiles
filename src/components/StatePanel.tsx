import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Loading screen...' }: LoadingStateProps) {
  return (
    <div role="status" aria-label={label} className="gsm-card p-6 sm:p-8">
      <div className="space-y-4 animate-pulse">
        <div className="h-6 w-48 rounded-lg bg-slate-400/25" />
        <div className="h-4 w-full max-w-lg rounded-lg bg-slate-400/20" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="h-28 rounded-xl bg-slate-400/15" />
          <div className="h-28 rounded-xl bg-slate-400/15" />
          <div className="hidden h-28 rounded-xl bg-slate-400/15 lg:block" />
        </div>
      </div>
      <p className="mt-5 text-sm text-[var(--gsm-ink-muted)]">{label}</p>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="gsm-card flex flex-col items-start p-6 sm:items-center sm:p-10 sm:text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent)]">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-xl font-bold text-[var(--gsm-ink)]">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
        {description}
      </p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="gsm-btn gsm-btn-primary mt-6">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = 'Could not load this view',
  description,
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="gsm-card flex flex-col items-start p-6 sm:items-center sm:p-10 sm:text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-800 dark:text-amber-300">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-xl font-bold text-[var(--gsm-ink)]">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
        {description}
      </p>
      <button type="button" onClick={onRetry} className="gsm-btn gsm-btn-secondary mt-6">
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        {retryLabel}
      </button>
    </div>
  );
}
