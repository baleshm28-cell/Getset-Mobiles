import { useEffect, useRef, useState } from 'react';
import {
  Headphones,
  MessageCircleQuestion,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  sendMobiiMessage,
  type MobiiFaqItem,
  type MobiiHistoryTurn,
  type MobiiSuggestedAction,
} from '../lib/mobiiApi';

interface ChatMessage {
  id: string;
  role: 'user' | 'model' | 'error';
  text: string;
  suggestSupport?: boolean;
  unknown?: boolean;
  requiresConfirmation?: boolean;
  suggestedAction?: MobiiSuggestedAction;
  geminiUnavailable?: boolean;
  fallbackFaqs?: MobiiFaqItem[];
  retryPayload?: {
    message: string;
    history: MobiiHistoryTurn[];
  };
}

interface MobiiAssistantProps {
  onOpenSupport: () => void;
  onOpenOrders?: () => void;
  onOpenReservations?: () => void;
  onOpenSell?: () => void;
  onOpenHome?: () => void;
  onOpenLogin?: () => void;
}

const ACTION_LABELS: Record<Exclude<MobiiSuggestedAction, null>, string> = {
  support: '24x7 support',
  orders: 'My orders',
  reservations: 'My reservations',
  sell: 'Sell phone',
  home: 'Home catalog',
  login: 'Sign in',
};

const INITIAL_MESSAGE: ChatMessage = {
  id: 'mobii-welcome',
  role: 'model',
  text: "Hi! I'm Mobii, an AI assistant for GetSetMobiles. I search our approved help FAQs in Pinecone for help questions and check live prices, stock, and (when signed in) your orders and reservations from our main database. I'll ask for your confirmation before any action.",
};

const QUICK_PROMPTS = [
  'Phones under ₹20,000',
  'How does ₹500 reservation work?',
  'Check my orders',
  'Delivery time',
  'Can I cancel my reservation?',
  'What is the shop address?',
];

/** Animated phone-shaped robot mascot with wave arm, blinking eyes, glowing antenna, and gentle float */
function MobiiPhoneRobotIcon({
  size = 'md',
  thinking = false,
}: {
  size?: 'sm' | 'md';
  thinking?: boolean;
}) {
  const dim = size === 'sm' ? 'h-6 w-6' : 'h-7 w-7';
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`${dim} shrink-0 gsm-mobii-float`}
    >
      {/* Antenna */}
      <path d="M18 3v3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle
        cx="18"
        cy="2.5"
        r="1.9"
        fill="#ffc857"
        className="gsm-mobii-antenna"
      />
      {/* Phone robot body */}
      <rect
        x="8"
        y="6"
        width="17"
        height="25"
        rx="4"
        fill="#160711"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      {/* Friendly digital screen face */}
      <rect x="10.5" y="10" width="12" height="12" rx="2" fill="#2c0b18" />
      <g className="gsm-mobii-eyes">
        <circle cx="14" cy="15" r="1.4" fill="#ffc857" />
        <circle cx="19" cy="15" r="1.4" fill="#ffc857" />
      </g>
      {thinking ? (
        <path
          d="M13.5 18.7h6"
          stroke="#ff8a1f"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M14 18.5c1.3 1.2 3.7 1.2 5 0"
          stroke="#ff8a1f"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {/* Home indicator bar */}
      <path d="M14.5 27h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* Gentle waving robot arm */}
      <g className="gsm-mobii-arm">
        <path
          d="M25 22l4.5-4.5"
          stroke="#ffc857"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="30" cy="17" r="1.8" fill="#ffc857" />
      </g>
    </svg>
  );
}

export function MobiiAssistant({
  onOpenSupport,
  onOpenOrders,
  onOpenReservations,
  onOpenSell,
  onOpenHome,
  onOpenLogin,
}: MobiiAssistantProps) {
  const [open, setOpen] = useState(false);
  const [showNeedHelp, setShowNeedHelp] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    messageId: string;
    action: Exclude<MobiiSuggestedAction, null>;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const inFlightRef = useRef(false);

  const hasConversation = messages.some((m) => m.id !== INITIAL_MESSAGE.id);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      setShowNeedHelp(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (confirmClear) {
            setConfirmClear(false);
          } else if (pendingConfirm) {
            setPendingConfirm(null);
          } else {
            setOpen(false);
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
    if (wasOpenRef.current) {
      triggerRef.current?.focus();
    }
  }, [open, confirmClear, pendingConfirm]);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages, busy, open]);

  async function requestReply(
    clean: string,
    history: MobiiHistoryTurn[],
    replaceErrorId?: string,
  ) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setConfirmClear(false);
    try {
      const response = await sendMobiiMessage({ message: clean, history });
      const nextMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: response.reply,
        unknown: response.unknown,
        suggestSupport: response.suggestSupport,
        requiresConfirmation: response.requiresConfirmation,
        suggestedAction: response.suggestedAction ?? null,
        geminiUnavailable: response.geminiUnavailable,
        fallbackFaqs: response.fallbackFaqs,
      };
      setMessages((prev) =>
        replaceErrorId
          ? prev.filter((m) => m.id !== replaceErrorId).concat(nextMsg)
          : prev.concat(nextMsg),
      );
    } catch (err) {
      const errText =
        err instanceof Error
          ? err.message
          : 'Mobii could not reply right now. Please try again or contact 24x7 support.';
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'error',
        text: errText,
        suggestSupport: true,
        retryPayload: { message: clean, history },
      };
      setMessages((prev) =>
        replaceErrorId
          ? prev.filter((m) => m.id !== replaceErrorId).concat(errMsg)
          : prev.concat(errMsg),
      );
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function submitText(rawText: string) {
    const clean = rawText.trim().slice(0, 500);
    if (!clean || busy || inFlightRef.current) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };

    const history: MobiiHistoryTurn[] = messages
      .filter(
        (m): m is ChatMessage & { role: 'user' | 'model' } =>
          (m.role === 'user' || m.role === 'model') && m.id !== INITIAL_MESSAGE.id,
      )
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setPendingConfirm(null);
    await requestReply(clean, history);
  }

  const handleRetry = (errMsg: ChatMessage) => {
    if (busy || inFlightRef.current || !errMsg.retryPayload) return;
    setPendingConfirm(null);
    void requestReply(
      errMsg.retryPayload.message,
      errMsg.retryPayload.history,
      errMsg.id,
    );
  };

  const handleClearChat = () => {
    setMessages([INITIAL_MESSAGE]);
    setDraft('');
    setPendingConfirm(null);
    setConfirmClear(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitText(draft);
  };

  const getActionHandler = (action: Exclude<MobiiSuggestedAction, null>) => {
    switch (action) {
      case 'support':
        return onOpenSupport;
      case 'orders':
        return onOpenOrders;
      case 'reservations':
        return onOpenReservations;
      case 'sell':
        return onOpenSell;
      case 'home':
        return onOpenHome;
      case 'login':
        return onOpenLogin;
    }
  };

  const handleRequestAction = (
    messageId: string,
    action: Exclude<MobiiSuggestedAction, null>,
  ) => {
    if (!getActionHandler(action)) return;
    setPendingConfirm({ messageId, action });
  };

  const handleConfirmAction = () => {
    if (!pendingConfirm) return;
    const handler = getActionHandler(pendingConfirm.action);
    setPendingConfirm(null);
    setOpen(false);
    handler?.();
  };

  return (
    <div className="gsm-no-print pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2.5 sm:left-auto sm:right-4 md:bottom-6 md:right-6">
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Mobii AI assistant"
          className="gsm-solid-panel gsm-mobii-panel pointer-events-auto flex h-[min(calc(100dvh-10.75rem-env(safe-area-inset-bottom)),580px)] w-full max-w-[410px] flex-col overflow-hidden rounded-2xl border md:h-[min(74vh,580px)] md:w-[400px]"
        >
          {/* Solid Header */}
          <header className="relative flex items-center justify-between gap-2 border-b border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gsm-cta)] text-white shadow-md">
                <MobiiPhoneRobotIcon size="md" thinking={busy} />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-[var(--gsm-ink)]">
                  Mobii{' '}
                  <span className="font-semibold text-[var(--gsm-accent-text)]">
                    · AI assistant
                  </span>
                </h2>
                <p className="truncate text-[11px] font-medium text-[var(--gsm-ink-muted)]">
                  Pinecone FAQs &amp; live database
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  handleRequestAction('header-support', 'support');
                }}
                aria-label="Open 24x7 support"
                title="24x7 support"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:text-[var(--gsm-accent-text)]"
              >
                <Headphones className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConfirm(null);
                  setConfirmClear((prev) => !prev);
                }}
                disabled={!hasConversation || busy}
                aria-label="Clear chat"
                title="Clear chat"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:text-[var(--gsm-accent-text)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Mobii chat"
                title="Close"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:text-[var(--gsm-accent-text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Inline clear confirmation bar */}
          {confirmClear && (
            <div
              role="region"
              aria-label="Confirm clear chat"
              className="flex items-center justify-between gap-2 border-b border-[var(--gsm-border)] bg-[var(--gsm-accent-soft)] px-3.5 py-2 text-xs text-[var(--gsm-ink)]"
            >
              <span className="font-semibold">Clear this conversation?</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="gsm-btn gsm-btn-primary min-h-[30px] rounded-lg px-2.5 py-1 text-xs"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="gsm-btn gsm-btn-outline min-h-[30px] rounded-lg px-2.5 py-1 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Header support confirmation bar */}
          {pendingConfirm?.messageId === 'header-support' && (
            <div
              role="region"
              aria-label="Confirm open support"
              className="flex items-center justify-between gap-2 border-b border-[var(--gsm-border)] bg-[var(--gsm-accent-soft)] px-3.5 py-2 text-xs text-[var(--gsm-ink)]"
            >
              <span className="font-semibold">Open 24x7 support?</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmAction}
                  className="gsm-btn gsm-btn-primary min-h-[30px] rounded-lg px-2.5 py-1 text-xs"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="gsm-btn gsm-btn-outline min-h-[30px] rounded-lg px-2.5 py-1 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Safety reminder */}
          <div className="gsm-info-box mx-2.5 mt-2 flex items-center gap-2 border-[var(--gsm-border)] bg-[var(--gsm-accent-soft)] px-3 py-1.5 text-[11px] font-medium text-[var(--gsm-ink)]">
            <ShieldCheck
              className="h-3.5 w-3.5 shrink-0 text-[var(--gsm-accent-text)]"
              aria-hidden="true"
            />
            <span>Never share OTP, password, banking PIN, or card details.</span>
          </div>

          {/* Messages */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Mobii conversation"
            className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isError = msg.role === 'error';
              const action: Exclude<MobiiSuggestedAction, null> | null =
                msg.suggestedAction && getActionHandler(msg.suggestedAction)
                  ? msg.suggestedAction
                  : msg.suggestSupport
                    ? 'support'
                    : null;
              const actionLabel = action ? ACTION_LABELS[action] : null;
              const isConfirming =
                action !== null &&
                pendingConfirm?.messageId === msg.id &&
                pendingConfirm?.action === action;

              return (
                <div
                  key={msg.id}
                  className={`gsm-mobii-msg flex items-end gap-2 ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isUser && (
                    <div
                      aria-hidden="true"
                      className={`mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white ${
                        isError
                          ? 'bg-rose-600'
                          : 'bg-[var(--gsm-cta)]'
                      }`}
                    >
                      <MobiiPhoneRobotIcon size="sm" />
                    </div>
                  )}

                  <div
                    className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                      isUser
                        ? 'rounded-br-md bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                        : isError
                          ? 'rounded-bl-md border border-rose-500/40 bg-rose-500/10 text-[#991b1b] dark:text-[#fecaca]'
                          : 'rounded-bl-md border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                    {/* Matching approved FAQs shown when Gemini is unavailable */}
                    {msg.fallbackFaqs && msg.fallbackFaqs.length > 0 && (
                      <div
                        aria-label="Matching approved FAQs"
                        className="mt-2.5 space-y-1.5"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--gsm-ink-muted)]">
                          Matching approved FAQs
                        </p>
                        {msg.fallbackFaqs.map((faq) => (
                          <div
                            key={faq.id}
                            className="rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-2.5 text-xs"
                          >
                            <p className="font-semibold text-[var(--gsm-ink)]">
                              {faq.question}
                            </p>
                            <p className="mt-0.5 text-[var(--gsm-ink-muted)]">
                              {faq.answer}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Retry failed request button */}
                    {isError && msg.retryPayload && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRetry(msg)}
                        className="gsm-btn gsm-btn-outline mt-2.5 min-h-[38px] w-full rounded-xl px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Retry message
                      </button>
                    )}

                    {/* Action / Support shortcut with explicit confirmation step */}
                    {action && actionLabel && (
                      isConfirming ? (
                        <div className="mt-2 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-2.5 text-xs text-[var(--gsm-ink)]">
                          <p className="font-semibold">
                            Confirm: open {actionLabel}?
                          </p>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmAction}
                              className="gsm-btn gsm-btn-primary min-h-[34px] flex-1 rounded-lg px-2.5 py-1 text-xs"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingConfirm(null)}
                              className="gsm-btn gsm-btn-outline min-h-[34px] flex-1 rounded-lg px-2.5 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRequestAction(msg.id, action)}
                          className="gsm-btn gsm-btn-outline mt-2 min-h-[38px] w-full rounded-xl px-3 py-1.5 text-xs"
                        >
                          {action === 'support' && (
                            <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {msg.requiresConfirmation
                            ? `Continue to ${actionLabel}`
                            : `Open ${actionLabel}`}
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}

            {/* Starter quick question grid before the user sends anything */}
            {!hasConversation && !busy && (
              <div className="gsm-mobii-msg rounded-2xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--gsm-ink-muted)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                  Quick questions
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={busy}
                      onClick={() => void submitText(prompt)}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)] disabled:opacity-50"
                    >
                      <MessageCircleQuestion
                        className="h-3.5 w-3.5 shrink-0 text-[var(--gsm-accent-text)]"
                        aria-hidden="true"
                      />
                      <span className="leading-snug">{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Animated typing indicator */}
            {busy && (
              <div
                className="gsm-mobii-msg flex items-end gap-2"
                aria-live="polite"
                aria-label="Mobii is thinking"
              >
                <div
                  aria-hidden="true"
                  className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--gsm-cta)] text-white"
                >
                  <MobiiPhoneRobotIcon size="sm" thinking />
                </div>
                <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 py-2.5 text-xs font-medium text-[var(--gsm-ink-muted)]">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="gsm-typing-dot h-2 w-2 rounded-full bg-[var(--gsm-accent)]" />
                    <span
                      className="gsm-typing-dot h-2 w-2 rounded-full bg-[var(--gsm-accent)]"
                      style={{ animationDelay: '160ms' }}
                    />
                    <span
                      className="gsm-typing-dot h-2 w-2 rounded-full bg-[var(--gsm-accent)]"
                      style={{ animationDelay: '320ms' }}
                    />
                  </span>
                  <span>Mobii is thinking…</span>
                </div>
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* Compact scrollable quick questions once conversation starts */}
          {hasConversation && (
            <div
              aria-label="Quick questions"
              className="gsm-no-scrollbar flex gap-1.5 overflow-x-auto border-t border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] px-3 py-2"
            >
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => void submitText(prompt)}
                  className="min-h-[34px] shrink-0 whitespace-nowrap rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 text-xs font-medium text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)] disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] p-2.5"
          >
            <label htmlFor="mobii-input" className="sr-only">
              Ask Mobii AI assistant
            </label>
            <input
              ref={inputRef}
              id="mobii-input"
              type="text"
              maxLength={500}
              disabled={busy}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about phones or policies..."
              className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 text-sm text-[var(--gsm-ink)] placeholder:text-[var(--gsm-ink-muted)] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Send message to Mobii"
              className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)] transition-colors hover:bg-[var(--gsm-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      {/* Closable "Need help?" prompt + Animated Phone Robot Launcher */}
      <div className="pointer-events-auto flex items-center gap-2">
        {!open && showNeedHelp && (
          <div className="gsm-solid-panel flex items-center gap-1 rounded-full border py-1.5 pl-3.5 pr-1.5">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="whitespace-nowrap text-xs font-semibold text-[var(--gsm-ink)] transition-colors hover:text-[var(--gsm-accent-text)]"
            >
              Need help?
            </button>
            <button
              type="button"
              onClick={() => setShowNeedHelp(false)}
              aria-label="Dismiss Need help message"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--gsm-ink-muted)] transition-colors hover:bg-black/5 hover:text-[var(--gsm-ink)] dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="relative">
          {!open && (
            <span
              aria-hidden="true"
              className="gsm-mobii-pulse-ring pointer-events-none absolute inset-0 rounded-2xl border-2 border-[var(--gsm-cta)]"
            />
          )}
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-label={open ? 'Close Mobii AI assistant' : 'Open Mobii AI assistant'}
            className="gsm-btn gsm-btn-cta relative min-h-[48px] rounded-2xl px-3 py-2 text-sm font-bold shadow-lg hover:shadow-[0_0_20px_rgba(184,60,8,0.42)] md:min-h-[52px] md:px-3.5"
          >
            {open ? (
              <>
                <X className="h-5 w-5" aria-hidden="true" />
                <span>Close</span>
              </>
            ) : (
              <>
                <MobiiPhoneRobotIcon size="md" />
                <span>Mobii</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
