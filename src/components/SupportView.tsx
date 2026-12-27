import { useState } from 'react';
import { Headphones, Send } from 'lucide-react';
import type { ScreenState, ShopProfile, SupportTicket } from '../types/navigation';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

interface SupportViewProps {
  tickets: SupportTicket[];
  shopProfile?: ShopProfile | null;
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onSubmitTicket: (message: string) => Promise<string | null>;
}

const FAQS = [
  {
    q: 'How do I reserve a phone?',
    a: 'Open any available phone, tap Reserve for ₹500, enter your name, 10-digit mobile number, and address, then download your reservation bill. Refund and hold duration rules are TBD.',
  },
  {
    q: 'How long does delivery take?',
    a: '2 to 3 days in applicable areas. The final serviceable PIN code list and courier details are TBD.',
  },
  {
    q: 'Can I return a phone?',
    a: 'Return requests can be made within 24 hours. Exact eligibility conditions, refund method, and timeline are TBD.',
  },
  {
    q: 'How is 24x7 support handled?',
    a: 'Support tickets are recorded here in the app. Official phone/email channels and night staffing details are TBD.',
  },
];

export function SupportView({
  tickets,
  shopProfile,
  screenState,
  onChangeState,
  onSubmitTicket,
}: SupportViewProps) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (screenState === 'loading') {
    return <LoadingState label="Loading support..." />;
  }
  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load support right now. Try again to continue."
        onRetry={() => onChangeState('ready')}
      />
    );
  }
  if (screenState === 'empty') {
    return (
      <EmptyState
        title="No support tickets yet"
        description="Switch back to Ready view to send a query or check quick answers."
        actionLabel="Return to ready view"
        onAction={() => onChangeState('ready')}
      />
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = message.trim();
    if (clean.length < 3) {
      setError('Type at least 3 characters describing your question.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const errMsg = await onSubmitTicket(clean);
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setMessage('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gsm-page-enter space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--gsm-accent-text)]">GetSetMobiles · Help</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
          24x7 support
        </h1>
        <p className="mt-1 text-base italic text-[var(--gsm-accent-text)]">We listen, any hour.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        <form onSubmit={handleSubmit} className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Headphones className="h-5 w-5 text-[var(--gsm-accent)]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Send a message</h2>
          </div>
          <label className="block text-sm">
            <span className="sr-only">Your support message</span>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ask about buying, selling, delivery, reservation, or returns"
              className="w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--gsm-ink)]"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="gsm-btn gsm-btn-primary disabled:opacity-60">
            <Send className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Sending...' : 'Send message'}
          </button>
          <p className="gsm-info-box p-3 text-xs text-[var(--gsm-ink-muted)]">
            Tickets are saved on the server and visible only to you and verified admins.
            {shopProfile
              ? ` Shop contact: ${shopProfile.shopName}, ${shopProfile.fullAddress} · ${shopProfile.phone} (${shopProfile.hours}).`
              : ' Official support email, phone, and SLA are TBD.'}
          </p>
        </form>

        <section className="space-y-3">
          <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Quick answers</h2>
          {FAQS.map((item) => (
            <details key={item.q} className="gsm-info-box p-4">
              <summary className="cursor-pointer list-item font-semibold text-[var(--gsm-ink)]">
                {item.q}
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-[var(--gsm-ink-muted)]">{item.a}</p>
            </details>
          ))}
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-[var(--gsm-ink)]">Your queries</h2>
        {tickets.length === 0 ? (
          <EmptyState
            title="No messages sent yet"
            description="Write a question above and admin replies will show right here."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {tickets.map((t) => (
              <article key={t.id} className="gsm-card space-y-2 p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--gsm-ink-muted)]">
                  <span className="font-mono">{t.id}</span>
                  <span>
                    {t.status} · {t.createdAt}
                  </span>
                </div>
                <p className="text-sm font-medium text-[var(--gsm-ink)]">{t.message}</p>
                <div className="border-t border-[var(--gsm-border)] pt-2 text-sm">
                  {t.reply ? (
                    <p className="text-[var(--gsm-ink)]">
                      <span className="font-semibold text-[var(--gsm-accent)]">Reply: </span>
                      {t.reply}
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--gsm-ink-muted)]">Waiting for admin reply</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
