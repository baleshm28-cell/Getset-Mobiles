import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import type { OrderRecord } from '../types/navigation';
import { CheckoutProgressBar } from './CheckoutView';

export type PaymentResultState = 'paid' | 'failed' | 'pending';

interface PaymentSuccessViewProps {
  order: OrderRecord | undefined;
  resultStatus?: PaymentResultState;
  resultMessage?: string;
  onOpenOrders: () => void;
  onViewBill: (order: OrderRecord) => void;
  onRetryCheckout: () => void;
  onBackHome: () => void;
}

export function PaymentSuccessView({
  order,
  resultStatus = 'paid',
  resultMessage,
  onOpenOrders,
  onViewBill,
  onRetryCheckout,
  onBackHome,
}: PaymentSuccessViewProps) {
  const isPaid = resultStatus === 'paid';
  const isPending = resultStatus === 'pending';

  return (
    <div className="gsm-page-enter mx-auto max-w-2xl space-y-6 py-4">
      <CheckoutProgressBar currentStep={isPaid ? 4 : 3} />

      <section className="gsm-card space-y-4 p-6 text-center sm:p-8">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
            isPaid
              ? 'bg-emerald-600/20 text-emerald-700 dark:text-emerald-300'
              : isPending
                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
          }`}
        >
          {isPaid ? (
            <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
          ) : isPending ? (
            <Clock className="h-9 w-9" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-9 w-9" aria-hidden="true" />
          )}
        </div>

        <h1 className="text-2xl font-bold text-[var(--gsm-ink)] sm:text-3xl">
          {isPaid
            ? 'Payment verified (test mode)'
            : isPending
              ? 'Payment pending — order not confirmed'
              : 'Payment failed — order not confirmed'}
        </h1>

        {order && isPaid ? (
          <>
            <p className="text-base font-semibold text-[var(--gsm-ink)]">{order.phoneName}</p>
            <p className="font-mono text-xl font-bold tabular-nums text-[var(--gsm-accent)]">
              {formatInr(order.amountPaidInr)} ({order.paymentMethod})
            </p>
            <p className="font-mono text-xs text-[var(--gsm-ink-muted)]">Order ID: {order.id}</p>
            <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">{order.note}</p>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
            {resultMessage ||
              (isPending
                ? 'Your payment is still awaiting confirmation from the server. No order has been confirmed yet.'
                : 'Your payment did not complete and no order was confirmed. The phone lock has been released.')}
          </p>
        )}

        <p className="text-xs text-[var(--gsm-ink-muted)]">
          Test mode only — no real money was charged. All prices and signatures are verified on the
          server.
        </p>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {isPaid ? (
            <>
              <button type="button" onClick={onOpenOrders} className="gsm-btn gsm-btn-primary">
                See my orders
              </button>
              {order?.bill && (
                <button
                  type="button"
                  onClick={() => onViewBill(order)}
                  className="gsm-btn gsm-btn-outline"
                >
                  {order.kind === 'Order' ? 'View buyer bill' : 'View bill'}
                </button>
              )}
            </>
          ) : (
            <button type="button" onClick={onRetryCheckout} className="gsm-btn gsm-btn-primary">
              Back to checkout
            </button>
          )}
          <button type="button" onClick={onBackHome} className="gsm-btn gsm-btn-secondary">
            Continue browsing
          </button>
        </div>
      </section>
    </div>
  );
}
