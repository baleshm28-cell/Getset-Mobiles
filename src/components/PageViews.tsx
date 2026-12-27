import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Package,
  RotateCcw,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { SAMPLE_ORDER_TRACKS, formatInr } from '../data/samplePhones';
import {
  formatCountdown,
  getEffectiveServerNow,
  RESERVATION_REMINDER_WINDOW_MS,
  RESERVATION_URGENT_WINDOW_MS,
} from '../lib/countdown';
import {
  ORDER_TRACKING_STEPS,
  type AppNotification,
  type OrderRecord,
  type PhoneItem,
  type PreviewRole,
  type ReservationStatus,
  type RouteId,
  type ScreenState,
  type ShopProfile,
} from '../types/navigation';
import { PhoneCard } from './PhoneCard';
import { PhoneDuo } from './PhoneVisual';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

interface PageViewsProps {
  route: RouteId;
  role: PreviewRole;
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onNavigate: (route: RouteId) => void;
  onChangeRole: (role: PreviewRole) => void;
  allPhones: PhoneItem[];
  wishlist: number[];
  cart: number[];
  orders: OrderRecord[];
  activeOrdersTab?: 'orders' | 'reservations';
  onChangeOrdersTab?: (tab: 'orders' | 'reservations') => void;
  notifications: AppNotification[];
  serverOffsetMs: number;
  shopProfile?: ShopProfile | null;
  onViewDetails: (phoneId: number) => void;
  onToggleWishlist: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
  onReserve: (phoneId: number) => void;
  onViewBill: (order: OrderRecord) => void;
  onPayBalance: (phoneId: number) => void;
  onCancelReservation: (reservationId: string) => Promise<string | null>;
  onCancelOrder?: (orderId: string, reason?: string) => Promise<string | null>;
  onReservationExpired: () => void;
  onRequestReturn: (orderId: string, reason: string) => Promise<string | null>;
  onResetDemoData: () => void;
}

const ROUTE_META: Partial<
  Record<
    RouteId,
    { title: string; quote: string; emptyTitle: string; emptyDescription: string }
  >
> = {
  sell: {
    title: 'Sell your phone',
    quote: 'Old to you, new to someone.',
    emptyTitle: 'Sell form unavailable',
    emptyDescription: 'Switch back to Ready view to submit your phone.',
  },
  about: {
    title: 'About GetSetMobiles',
    quote: 'Second-hand, first-class care.',
    emptyTitle: 'About details unavailable',
    emptyDescription: 'Switch back to Ready view to read the GetSetMobiles overview.',
  },
  cart: {
    title: 'My cart',
    quote: 'So close to your next favourite.',
    emptyTitle: 'Your cart is empty',
    emptyDescription: 'Tap the cart icon on any available phone to queue it here.',
  },
  wishlist: {
    title: 'Wishlist',
    quote: 'Keep the ones you love close.',
    emptyTitle: 'No saved phones yet',
    emptyDescription: 'Tap the heart icon on any phone card or details page to save it here.',
  },
  orders: {
    title: 'My orders & reservations',
    quote: 'Good things are on their way.',
    emptyTitle: 'No orders or reservations yet',
    emptyDescription:
      'Reserve a phone for ₹500 (with a live 24-hour timer) or place a test order to track delivery separately.',
  },
  support: {
    title: '24x7 support',
    quote: 'We listen, any hour.',
    emptyTitle: 'No support tickets yet',
    emptyDescription: 'Open a support ticket to get help from our team.',
  },
};

function downloadOrderInvoice(order: OrderRecord) {
  const lines = [
    'GetSetMobiles — Order Summary / Invoice (Test Mode — Not a Tax Invoice)',
    `Order ID: ${order.id}`,
    `Invoice No: ${order.invoiceNo || 'Pending / TBD'}`,
    `Payment ID: ${order.paymentId || 'Test mode'}`,
    `Date: ${order.dateLabel}`,
    `Phone: ${order.phoneName}`,
    `Amount Paid (${order.paymentMethod}, test): ${formatInr(order.amountPaidInr)}`,
    `Total Price: ${formatInr(order.totalPriceInr)}`,
    `Delivery Status: ${ORDER_TRACKING_STEPS[order.step] ?? 'Confirmed'}`,
    order.pinCode ? `Delivery PIN: ${order.pinCode}` : 'Pickup / delivery PIN: TBD',
    order.returnStatus && order.returnStatus !== 'none'
      ? `Return Status: ${order.returnStatus} (Refund rules: TBD)`
      : '',
  ].filter(Boolean);
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${order.invoiceNo || order.id}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function PageViews({
  route,
  role,
  screenState,
  onChangeState,
  onNavigate,
  onChangeRole,
  allPhones,
  wishlist,
  cart,
  orders,
  activeOrdersTab,
  onChangeOrdersTab,
  notifications,
  serverOffsetMs,
  shopProfile,
  onViewDetails,
  onToggleWishlist,
  onToggleCart,
  onBuyNow,
  onReserve,
  onViewBill,
  onPayBalance,
  onCancelReservation,
  onCancelOrder,
  onReservationExpired,
  onRequestReturn,
  onResetDemoData,
}: PageViewsProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [internalOrdersTab, setInternalOrdersTab] = useState<'orders' | 'reservations'>('orders');
  const ordersTab = activeOrdersTab ?? internalOrdersTab;
  const setOrdersTab = (next: 'orders' | 'reservations') => {
    setInternalOrdersTab(next);
    onChangeOrdersTab?.(next);
  };
  const [returnOpenId, setReturnOpenId] = useState<string | null>(null);
  const [returnReasonDraft, setReturnReasonDraft] = useState('');
  const [returnError, setReturnError] = useState('');
  const [returnBusyId, setReturnBusyId] = useState<string | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState('');
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelOrderReason, setCancelOrderReason] = useState('');
  const [cancelOrderBusy, setCancelOrderBusy] = useState(false);
  const [cancelOrderError, setCancelOrderError] = useState('');
  const [tickNow, setTickNow] = useState(() => getEffectiveServerNow(serverOffsetMs));
  const expiredNotifiedRef = useRef<Set<string>>(new Set());

  const fullOrders = orders.filter((o) => o.kind === 'Order');
  const reservations = orders.filter((o) => o.kind === 'Reservation');

  useEffect(() => {
    const hasActiveRes = reservations.some(
      (r) => (r.reservationStatus ?? 'Reserved') === 'Reserved' && Boolean(r.expiresAt),
    );
    if (!hasActiveRes) return;
    const timer = window.setInterval(() => {
      const now = getEffectiveServerNow(serverOffsetMs);
      setTickNow(now);
      for (const r of reservations) {
        if (
          (r.reservationStatus ?? 'Reserved') === 'Reserved' &&
          r.expiresAt &&
          now >= r.expiresAt &&
          !expiredNotifiedRef.current.has(r.id)
        ) {
          expiredNotifiedRef.current.add(r.id);
          onReservationExpired();
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [onReservationExpired, reservations, serverOffsetMs]);

  const meta = ROUTE_META[route] ?? {
    title: 'GetSetMobiles',
    quote: 'Buy. Sell. Trust.',
    emptyTitle: 'Nothing here yet',
    emptyDescription: 'Return to Home to continue browsing.',
  };

  const wishlistPhones = allPhones.filter((p) => wishlist.includes(p.id));
  const cartPhones = allPhones.filter((p) => cart.includes(p.id) && p.status === 'Available');
  const cartTotal = cartPhones.reduce((sum, p) => sum + p.priceInr, 0);

  return (
    <div key={`${role}-${route}`} className="gsm-page-enter space-y-6">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--gsm-accent-text)]">
          {role === 'admin' ? 'Admin' : 'GetSetMobiles'}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
          {meta.title}
        </h1>
        <p className="mt-1.5 text-base italic text-[var(--gsm-accent-text)]">{meta.quote}</p>
      </div>

      {screenState === 'loading' && (
        <LoadingState label={`Loading ${meta.title.toLowerCase()}...`} />
      )}
      {screenState === 'empty' && (
        <EmptyState
          title={meta.emptyTitle}
          description={meta.emptyDescription}
          actionLabel={role === 'admin' ? 'Back to dashboard' : 'Browse phones'}
          onAction={() => onNavigate(role === 'admin' ? 'admin-dashboard' : 'home')}
        />
      )}
      {screenState === 'error' && (
        <ErrorState
          description={`We could not load ${meta.title.toLowerCase()} right now. Use Try again to return to the screen.`}
          onRetry={() => onChangeState('ready')}
        />
      )}

      {/* Wishlist */}
      {screenState === 'ready' && route === 'wishlist' && (
        wishlistPhones.length === 0 ? (
          <EmptyState
            title={meta.emptyTitle}
            description={meta.emptyDescription}
            actionLabel="Browse phones"
            onAction={() => onNavigate('home')}
          />
        ) : (
          <div className="space-y-4">
            <p className="text-sm tabular-nums text-[var(--gsm-ink-muted)]">
              {wishlistPhones.length} saved {wishlistPhones.length === 1 ? 'phone' : 'phones'}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {wishlistPhones.map((phone) => (
                <PhoneCard
                  key={phone.id}
                  phone={phone}
                  isWishlisted={wishlist.includes(phone.id)}
                  isInCart={cart.includes(phone.id)}
                  onViewDetails={onViewDetails}
                  onToggleWishlist={onToggleWishlist}
                  onToggleCart={onToggleCart}
                  onBuyNow={onBuyNow}
                />
              ))}
            </div>
          </div>
        )
      )}

      {/* Cart */}
      {screenState === 'ready' && route === 'cart' && (
        cartPhones.length === 0 ? (
          <EmptyState
            title={meta.emptyTitle}
            description={meta.emptyDescription}
            actionLabel="Browse phones"
            onAction={() => onNavigate('home')}
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cartPhones.map((phone) => (
                <article key={phone.id} className="gsm-card flex flex-col p-4">
                  <button
                    type="button"
                    onClick={() => onViewDetails(phone.id)}
                    aria-label={`View ${phone.name}`}
                    className="flex justify-center rounded-xl bg-[var(--gsm-surface-photo)] p-3"
                  >
                    <PhoneDuo phone={phone} size="sm" />
                  </button>
                  <h2 className="mt-3 text-base font-bold text-[var(--gsm-ink)]">{phone.name}</h2>
                  <p className="text-xs text-[var(--gsm-ink-muted)]">
                    {phone.ramGb !== undefined ? `${phone.ramGb} GB RAM` : 'RAM: Not provided'} ·{' '}
                    {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Storage: Not provided'} ·{' '}
                    {phone.condition}
                  </p>
                  <p className="font-mono mt-1.5 text-xl font-bold tabular-nums text-[var(--gsm-ink)]">
                    {formatInr(phone.priceInr)}
                  </p>
                  <div className="mt-auto grid grid-cols-1 gap-2 pt-4">
                    <button
                      type="button"
                      onClick={() => onBuyNow(phone.id)}
                      className="gsm-btn gsm-btn-cta w-full text-sm"
                    >
                      Buy now (UPI / Card)
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onReserve(phone.id)}
                        className="gsm-btn gsm-btn-secondary w-full px-2 text-xs sm:text-sm"
                      >
                        Reserve ₹500
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleCart(phone.id)}
                        className="gsm-btn gsm-btn-outline w-full px-2 text-xs sm:text-sm"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <div className="gsm-card flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-[var(--gsm-ink-muted)]">
                  Cart total ({cartPhones.length} {cartPhones.length === 1 ? 'phone' : 'phones'})
                </p>
                <p className="font-mono text-2xl font-bold tabular-nums text-[var(--gsm-ink)]">
                  {formatInr(cartTotal)}
                </p>
              </div>
              <p className="text-sm text-[var(--gsm-ink-muted)]">
                Each phone is paid for separately. Taxes &amp; delivery fees: TBD.
              </p>
            </div>
          </div>
        )
      )}

      {/* My Orders & My Reservations (STRICTLY SEPARATED) */}
      {screenState === 'ready' && route === 'orders' && (
        <div className="space-y-6">
          {/* Live Notifications (including 2-hour expiry reminder) */}
          {notifications.length > 0 && (
            <section className="gsm-card space-y-2 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-[var(--gsm-ink)]">
                <Bell className="h-4 w-4 text-[var(--gsm-accent)]" aria-hidden="true" />
                Notifications ({notifications.length})
              </p>
              <div className="space-y-2">
                {notifications.slice(0, 4).map((n) => (
                  <div
                    key={n.id}
                    className={`gsm-info-box rounded-xl border p-3 text-xs ${
                      n.kind === 'warning'
                        ? 'border-amber-500/45 bg-amber-500/15 text-amber-950 dark:text-amber-100'
                        : n.kind === 'success'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                          : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)]'
                    }`}
                  >
                    <p className="font-bold">{n.title}</p>
                    <p className="mt-0.5 opacity-90">{n.message}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tab switcher: Orders (with delivery tracking) vs Reservations (24h timer, NO tracking) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Orders and reservations"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={ordersTab === 'orders'}
                onClick={() => setOrdersTab('orders')}
                className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors ${
                  ordersTab === 'orders'
                    ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                    : 'text-[var(--gsm-ink)] hover:bg-[var(--gsm-accent-soft)]'
                }`}
              >
                My orders ({fullOrders.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ordersTab === 'reservations'}
                onClick={() => setOrdersTab('reservations')}
                className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors ${
                  ordersTab === 'reservations'
                    ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                    : 'text-[var(--gsm-ink)] hover:bg-[var(--gsm-accent-soft)]'
                }`}
              >
                My reservations ({reservations.length})
              </button>
            </div>

            {orders.length > 0 && (
              confirmReset ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[var(--gsm-ink-muted)]">
                    Reset all test orders &amp; reservations?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemoData();
                      setConfirmReset(false);
                    }}
                    className="gsm-btn gsm-btn-cta min-h-[38px] px-3 py-1 text-xs"
                  >
                    Yes, reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="gsm-btn gsm-btn-outline min-h-[38px] px-3 py-1 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="gsm-btn gsm-btn-outline min-h-[40px] px-3 py-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset test data
                </button>
              )
            )}
          </div>

          {/* MY ORDERS (4-step delivery tracking) */}
          {ordersTab === 'orders' && (
            fullOrders.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2">
                {fullOrders.map((order) => (
                  <article key={order.id} className="gsm-card flex flex-col space-y-3 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--gsm-accent-text)]">
                          Full order · {order.paymentMethod} (test)
                        </p>
                        <h2 className="mt-0.5 text-lg font-bold text-[var(--gsm-ink)]">
                          {order.phoneName}
                        </h2>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-mono shrink-0 text-xs text-[var(--gsm-ink-muted)]">
                          {order.id}
                        </span>
                        {order.orderCancelled && (
                          <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-200">
                            Cancelled
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="font-mono text-base font-bold tabular-nums text-[var(--gsm-ink)]">
                      Paid: {formatInr(order.amountPaidInr)}
                      {order.invoiceNo && (
                        <span className="ml-2 text-xs font-medium text-[var(--gsm-ink-muted)]">
                          · {order.invoiceNo}
                        </span>
                      )}
                    </p>

                    {/* 4-step delivery tracking strictly for non-cancelled full orders */}
                    {!order.orderCancelled && (
                      <div className="grid grid-cols-4 gap-1.5 pt-1 text-[11px] font-medium">
                        {ORDER_TRACKING_STEPS.map((label, idx) => {
                          const done = idx <= order.step;
                          return (
                            <div key={label} className="space-y-1">
                              <div
                                className={`h-2 rounded-full ${
                                  done
                                    ? 'bg-emerald-600 dark:bg-emerald-400'
                                    : 'bg-slate-400/35'
                                }`}
                              />
                              <span
                                className={`block leading-tight ${
                                  done ? 'text-[var(--gsm-ink)]' : 'text-[var(--gsm-ink-muted)]'
                                }`}
                              >
                                {label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <p className="text-xs text-[var(--gsm-ink-muted)]">
                      {order.dateLabel} · {order.note}
                    </p>

                    {order.orderCancelled && (
                      <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-[var(--gsm-ink)]">
                        <p className="font-semibold">
                          Order cancelled before shipping · Cancellation charges &amp; refund timeline are TBD.
                        </p>
                      </div>
                    )}

                    {cancelOrderId === order.id && !order.orderCancelled && order.step === 0 && onCancelOrder && (
                      <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                        <label
                          htmlFor={`cancel-ord-reason-${order.id}`}
                          className="block font-bold text-[var(--gsm-ink)]"
                        >
                          Cancel order before shipping? (Cancellation charges TBD)
                        </label>
                        <input
                          id={`cancel-ord-reason-${order.id}`}
                          type="text"
                          value={cancelOrderReason}
                          onChange={(e) => setCancelOrderReason(e.target.value)}
                          placeholder="Optional cancellation reason"
                          className="gsm-input min-h-[38px] w-full px-3 text-xs"
                        />
                        {cancelOrderError && (
                          <p role="alert" className="font-semibold text-[var(--gsm-danger-ink)]">
                            {cancelOrderError}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={cancelOrderBusy}
                            onClick={() => {
                              setCancelOrderError('');
                              setCancelOrderBusy(true);
                              void onCancelOrder(order.id, cancelOrderReason.trim() || undefined)
                                .then((err) => {
                                  if (err) setCancelOrderError(err);
                                  else {
                                    setCancelOrderId(null);
                                    setCancelOrderReason('');
                                  }
                                })
                                .finally(() => setCancelOrderBusy(false));
                            }}
                            className="gsm-btn gsm-btn-danger min-h-[36px] px-3 text-xs"
                          >
                            {cancelOrderBusy ? 'Cancelling...' : 'Confirm cancel order'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCancelOrderId(null);
                              setCancelOrderReason('');
                              setCancelOrderError('');
                            }}
                            className="gsm-btn gsm-btn-outline min-h-[36px] px-3 text-xs"
                          >
                            Keep order
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-auto flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => downloadOrderInvoice(order)}
                        className="gsm-btn gsm-btn-outline text-xs sm:text-sm"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        Download invoice
                      </button>
                      {order.bill && (
                        <button
                          type="button"
                          onClick={() => onViewBill(order)}
                          className="gsm-btn gsm-btn-outline text-xs sm:text-sm"
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          View buyer bill
                        </button>
                      )}

                      {!order.orderCancelled && order.step === 0 && onCancelOrder && cancelOrderId !== order.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelOrderId(order.id);
                            setCancelOrderReason('');
                            setCancelOrderError('');
                          }}
                          className="gsm-btn gsm-btn-outline text-xs text-[var(--gsm-danger-ink)] sm:text-sm"
                        >
                          Cancel order
                        </button>
                      )}

                      {order.orderCancelled ? null : order.returnStatus === 'accepted' ? (
                        <div className="w-full space-y-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-950 dark:text-emerald-200">
                          <p className="font-semibold">
                            Return accepted · Refund method: {order.returnRefundMethod || 'Pending'} ({order.refundStatus || 'processing'})
                          </p>
                          {order.returnAdminNote && <p>{order.returnAdminNote}</p>}
                        </div>
                      ) : order.returnStatus === 'rejected' ? (
                        <div className="w-full space-y-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-950 dark:text-rose-200">
                          <p className="font-semibold">Return rejected</p>
                          {order.returnAdminNote && <p>{order.returnAdminNote}</p>}
                          <button
                            type="button"
                            onClick={() => onNavigate('support')}
                            className="gsm-btn gsm-btn-outline mt-1 min-h-[36px] px-3 py-1 text-xs"
                          >
                            Contact 24x7 support
                          </button>
                        </div>
                      ) : order.returnRequested || order.returnStatus === 'requested' ? (
                        <div className="gsm-info-box w-full space-y-1 rounded-xl border border-[var(--gsm-accent)]/35 bg-[var(--gsm-accent-soft)] p-3 text-xs text-[var(--gsm-ink)]">
                          <p className="font-semibold text-[var(--gsm-accent-text)]">
                            Return requested{order.returnId ? ` (${order.returnId})` : ''} · Refund rules: TBD
                          </p>
                          {order.returnReason && (
                            <p className="text-[var(--gsm-ink-muted)]">Reason: {order.returnReason}</p>
                          )}
                        </div>
                      ) : returnOpenId === order.id ? (
                        <div className="w-full space-y-2 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3">
                          <label
                            htmlFor={`ret-reason-${order.id}`}
                            className="block text-xs font-semibold text-[var(--gsm-ink)]"
                          >
                            Reason for 24-hour return request (refund rules TBD)
                          </label>
                          <textarea
                            id={`ret-reason-${order.id}`}
                            rows={2}
                            maxLength={500}
                            value={returnReasonDraft}
                            onChange={(e) => setReturnReasonDraft(e.target.value)}
                            placeholder="Describe the issue (5 to 500 characters)"
                            className="w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 py-2 text-sm text-[var(--gsm-ink)]"
                          />
                          {returnError && (
                            <p role="alert" className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
                              {returnError}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={returnBusyId === order.id}
                              onClick={() => {
                                const clean = returnReasonDraft.trim();
                                if (clean.length < 5) {
                                  setReturnError('Enter at least 5 characters describing the issue.');
                                  return;
                                }
                                setReturnError('');
                                setReturnBusyId(order.id);
                                void onRequestReturn(order.id, clean)
                                  .then((errMsg) => {
                                    if (errMsg) setReturnError(errMsg);
                                    else {
                                      setReturnOpenId(null);
                                      setReturnReasonDraft('');
                                    }
                                  })
                                  .finally(() => setReturnBusyId(null));
                              }}
                              className="gsm-btn gsm-btn-primary min-h-[40px] px-3 text-xs"
                            >
                              {returnBusyId === order.id ? 'Submitting...' : 'Submit return request'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnOpenId(null);
                                setReturnReasonDraft('');
                                setReturnError('');
                              }}
                              className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnOpenId(order.id);
                            setReturnReasonDraft('');
                            setReturnError('');
                          }}
                          className="gsm-btn gsm-btn-outline text-xs sm:text-sm"
                        >
                          Request return (24h)
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <EmptyState
                  title="No full orders yet"
                  description="Buy a phone in full or pay the balance on an active reservation to start 4-step delivery tracking."
                  actionLabel="Browse phones"
                  onAction={() => onNavigate('home')}
                />
                <div className="gsm-card space-y-3 p-5">
                  <div className="flex items-center gap-2">
                    <Package className="h-5 w-5 text-[var(--gsm-accent)]" aria-hidden="true" />
                    <h2 className="text-base font-bold text-[var(--gsm-ink)]">
                      Sample delivery tracking preview
                    </h2>
                  </div>
                  {SAMPLE_ORDER_TRACKS.map((order) => (
                    <div key={order.id} className="space-y-2 border-t border-[var(--gsm-border)] pt-3">
                      <p className="text-sm font-semibold text-[var(--gsm-ink)]">
                        {order.phoneName} ·{' '}
                        <span className="font-mono text-xs text-[var(--gsm-ink-muted)]">
                          {order.id}
                        </span>
                      </p>
                      <div className="grid grid-cols-4 gap-2 text-xs font-medium">
                        {ORDER_TRACKING_STEPS.map((label, idx) => {
                          const done = idx <= order.step;
                          return (
                            <div key={label} className="space-y-1">
                              <div
                                className={`h-2 rounded-full ${
                                  done ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-slate-400/35'
                                }`}
                              />
                              <span
                                className={
                                  done ? 'text-[var(--gsm-ink)]' : 'text-[var(--gsm-ink-muted)]'
                                }
                              >
                                {label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-[var(--gsm-ink-muted)]">{order.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}

          {/* MY RESERVATIONS (NO delivery tracking, live 24h countdown, status badges & cancel) */}
          {ordersTab === 'reservations' && (
            reservations.length === 0 ? (
              <EmptyState
                title="No reservations yet"
                description="Reserve an available phone for ₹500 to hold it for 24 hours with a live server-synced countdown."
                actionLabel="Browse phones to reserve"
                onAction={() => onNavigate('home')}
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {reservations.map((res) => {
                  const status: ReservationStatus = res.balancePaid
                    ? 'Completed'
                    : res.reservationStatus ?? 'Reserved';
                  const remainingMs =
                    status === 'Reserved' && res.expiresAt
                      ? Math.max(0, res.expiresAt - tickNow)
                      : null;
                  const isUrgent =
                    remainingMs !== null &&
                    remainingMs > 0 &&
                    remainingMs < RESERVATION_URGENT_WINDOW_MS;
                  const isReminder =
                    remainingMs !== null &&
                    remainingMs > 0 &&
                    remainingMs <= RESERVATION_REMINDER_WINDOW_MS;
                  const remainingBalance = Math.max(0, res.totalPriceInr - res.amountPaidInr);

                  return (
                    <article key={res.id} className="gsm-card flex flex-col space-y-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[var(--gsm-accent-text)]">
                            Reservation · No delivery tracking
                          </p>
                          <h2 className="mt-0.5 text-lg font-bold text-[var(--gsm-ink)]">
                            {res.phoneName}
                          </h2>
                        </div>
                        <span
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${
                            status === 'Reserved'
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                              : status === 'Completed'
                                ? 'bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]'
                                : 'bg-rose-500/15 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {status}
                        </span>
                      </div>

                      <p className="font-mono text-xs text-[var(--gsm-ink-muted)]">
                        Bill {res.id} · Token paid: {formatInr(res.amountPaidInr)}
                        {status === 'Reserved' && ` · Balance: ${formatInr(remainingBalance)}`}
                      </p>

                      {status === 'Reserved' && remainingMs !== null && (
                        <div
                          className={`rounded-xl border p-3 ${
                            isUrgent
                              ? 'border-rose-500 bg-rose-500/15 text-rose-950 dark:text-rose-100'
                              : isReminder
                                ? 'border-amber-500 bg-amber-500/15 text-amber-950 dark:text-amber-100'
                                : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)]'
                          }`}
                        >
                          <p className="flex items-center gap-1.5 text-xs font-semibold">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {isUrgent
                              ? 'Less than 1 hour left!'
                              : isReminder
                                ? 'Reminder: under 2 hours remaining'
                                : 'Time remaining (server clock)'}
                          </p>
                          <p className="font-mono mt-0.5 text-xl font-extrabold tabular-nums">
                            {formatCountdown(remainingMs)}
                          </p>
                        </div>
                      )}

                      {res.arrivedAtShop && status === 'Reserved' && (
                        <p className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                          Arrived at shop confirmed by owner
                        </p>
                      )}

                      {status === 'Cancelled' && (
                        <div className="space-y-1 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-[var(--gsm-ink)]">
                          <p className="font-semibold">
                            {res.removedByAdmin ? 'Removed by admin' : 'Cancelled'} · Fee deducted:{' '}
                            {formatInr(res.cancellationFeeInr ?? 150)}
                            {res.feeWaived ? ' (Waived)' : res.removedByAdmin ? ' (No deduction)' : ' (30%)'} · Refund:{' '}
                            {formatInr(res.refundAmountInr ?? 350)} ({res.refundStatus ?? 'processing'}
                            {res.refundMethod ? ` via ${res.refundMethod}` : ''})
                          </p>
                          {res.feeWaiverReason && (
                            <p className="text-[var(--gsm-ink-muted)]">Waiver reason: {res.feeWaiverReason}</p>
                          )}
                          {res.adminRemovalReason && (
                            <p className="text-[var(--gsm-ink-muted)]">Admin reason: {res.adminRemovalReason}</p>
                          )}
                          {res.refundRefId && (
                            <p className="font-mono mt-0.5 text-[var(--gsm-ink-muted)]">
                              Refund ref: {res.refundRefId}
                            </p>
                          )}
                        </div>
                      )}

                      {status === 'Expired' && (
                        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-[var(--gsm-ink)]">
                          Expired automatically. Phone unlocked and balance payment stopped. Handling
                          of ₹500 on expiry is <strong>TBD (Open Question)</strong>.
                        </div>
                      )}

                      {status === 'Completed' && (
                        <div className="rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3 text-xs text-[var(--gsm-ink)]">
                          {res.collectedByAdmin
                            ? 'Marked collected by admin at the shop. Timer stopped.'
                            : 'Balance paid and converted to a full order. Tracking is in My orders.'}
                        </div>
                      )}

                      {cancelError && cancelConfirmId === res.id && (
                        <p role="alert" className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
                          {cancelError}
                        </p>
                      )}

                      {cancelConfirmId === res.id && status === 'Reserved' && (
                        <div className="space-y-2 rounded-xl border border-rose-500/45 bg-rose-500/10 p-3 text-xs">
                          <p className="font-bold text-[var(--gsm-ink)]">
                            Confirm cancellation?
                          </p>
                          <p className="text-[var(--gsm-ink)]">
                            30% (<strong>₹150</strong>) will be deducted and <strong>₹350</strong>{' '}
                            refunded (test mode). Phone unlocks immediately.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={cancelBusyId === res.id}
                              onClick={() => {
                                setCancelError('');
                                setCancelBusyId(res.id);
                                void onCancelReservation(res.id)
                                  .then((err) => {
                                    if (err) setCancelError(err);
                                    else setCancelConfirmId(null);
                                  })
                                  .finally(() => setCancelBusyId(null));
                              }}
                              className="gsm-btn min-h-[38px] border border-[#b91c1c] bg-[#b91c1c] px-3 text-xs text-white"
                            >
                              {cancelBusyId === res.id ? 'Cancelling...' : 'Yes, cancel & refund ₹350'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelConfirmId(null);
                                setCancelError('');
                              }}
                              className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                            >
                              Keep
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="mt-auto flex flex-wrap gap-2 pt-2">
                        {res.bill && (
                          <button
                            type="button"
                            onClick={() => onViewBill(res)}
                            className="gsm-btn gsm-btn-outline text-xs sm:text-sm"
                          >
                            <FileText className="h-4 w-4" aria-hidden="true" />
                            View bill
                          </button>
                        )}
                        {status === 'Reserved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onPayBalance(res.phoneId)}
                              className="gsm-btn gsm-btn-cta text-xs sm:text-sm"
                            >
                              Pay balance ({formatInr(remainingBalance)})
                            </button>
                            {cancelConfirmId !== res.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelError('');
                                  setCancelConfirmId(res.id);
                                }}
                                className="gsm-btn gsm-btn-outline text-xs text-[#b91c1c] dark:text-[#fca5a5]"
                              >
                                Cancel
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          )}
        </div>
      )}

      {/* About */}
      {screenState === 'ready' && route === 'about' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="gsm-card gsm-info-box p-6 sm:col-span-2 lg:col-span-3">
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">Who we are</h2>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-[var(--gsm-ink-muted)]">
              GetSetMobiles helps people buy and sell second-hand phones across India with clear
              6-angle photos (unit photos first), honest specs without guessing, ₹500 24-hour
              reservations, and a 24-hour return request window.
            </p>
          </div>
          <div className="gsm-card gsm-info-box p-6">
            <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Buying &amp; Reserving</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
              Reserve for ₹500 to lock a phone for 24 hours (server clock). Cancel within 24 hours
              for a 30% (₹150) fee and ₹350 refund. What happens on expiry is TBD. Delivery takes 2
              to 3 days in applicable areas (PIN list TBD).
            </p>
          </div>
          <div className="gsm-card gsm-info-box p-6">
            <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Selling</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
              Old to you, new to someone. Submit your phone details, photos, video, and expected
              price. IMEI ownership verification rules, payout method, and resale formula are TBD.
            </p>
          </div>
          <div className="gsm-card gsm-info-box flex flex-col justify-between p-6">
            <div>
              <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Shop &amp; support</h3>
              {shopProfile ? (
                <div className="mt-2 space-y-1 text-sm text-[var(--gsm-ink-muted)]">
                  <p className="font-semibold text-[var(--gsm-ink)]">{shopProfile.shopName}</p>
                  <p>{shopProfile.fullAddress}</p>
                  <p>Hours: {shopProfile.hours} · {shopProfile.phone}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
                  Return requests open within 24 hours. Exact refund rules, shop address, and fees are
                  TBD.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('support')}
              className="gsm-btn gsm-btn-primary mt-5 w-full sm:w-fit"
            >
              Open support
            </button>
          </div>
        </div>
      )}

      {/* Admin shortcut fallback */}
      {screenState === 'ready' && route === 'admin-dashboard' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { id: 'admin-phones' as const, label: 'Phones', desc: 'Listings & media', icon: Smartphone },
            { id: 'admin-requests' as const, label: 'Requests', desc: 'Sells, returns, help', icon: ClipboardList },
            { id: 'admin-reports' as const, label: 'Reports', desc: 'Weekly & monthly', icon: BarChart3 },
            { id: 'admin-maintenance' as const, label: 'Maintenance', desc: 'Developer access', icon: Wrench },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeRole('admin');
                  onNavigate(item.id);
                }}
                className="gsm-card flex flex-col items-start p-5 text-left hover:border-[var(--gsm-accent)]"
              >
                <Icon className="h-5 w-5 text-[var(--gsm-accent)]" aria-hidden="true" />
                <h3 className="mt-3 text-base font-bold text-[var(--gsm-ink)]">{item.label}</h3>
                <p className="mt-1 text-sm text-[var(--gsm-ink-muted)]">{item.desc}</p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
