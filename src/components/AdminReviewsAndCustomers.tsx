import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import { formatCountdown, getEffectiveServerNow } from '../lib/countdown';
import { fetchSmartEstimate } from '../lib/estimatorApi';
import {
  fetchAdminCustomers,
  fetchAdminReviews,
  moderateAdminReview,
  type ServerReturnPayload,
} from '../lib/operationsApi';
import {
  adminCancelServerOrder,
  arriveAdminReservation,
  collectAdminReservation,
  refundAdminReservation,
  removeAdminReservation,
  updateAdminOrderTracking,
  waiveAdminReservationFee,
  type ServerOrderPayload,
} from '../lib/paymentsApi';
import {
  ORDER_TRACKING_STEPS,
  type AccessoryType,
  type AdminCustomerSummary,
  type OrderTrackingStep,
  type PhoneCondition,
  type PhoneReview,
  type RefundMethod,
  type RepairType,
  type SmartEstimateResult,
} from '../types/navigation';

interface AdminOrdersSectionProps {
  orders: ServerOrderPayload[];
  onRefresh: () => Promise<void> | void;
  onOrderUpdated: (updated: ServerOrderPayload) => void;
}

export function AdminOrdersSection({
  orders,
  onRefresh,
  onOrderUpdated,
}: AdminOrdersSectionProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelReasonDrafts, setCancelReasonDrafts] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((ord) => {
      if (filter === 'cancelled' && !ord.orderCancelled) return false;
      if (filter === 'delivered' && (ord.orderCancelled || (ord.trackingStep ?? 0) !== 3)) return false;
      if (filter === 'active' && (ord.orderCancelled || (ord.trackingStep ?? 0) >= 3)) return false;
      if (!q) return true;
      return (
        ord.phoneName.toLowerCase().includes(q) ||
        ord.internalOrderId.toLowerCase().includes(q) ||
        (ord.userEmail ?? '').toLowerCase().includes(q) ||
        (ord.bill?.customerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [filter, orders, search]);

  return (
    <section className="gsm-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
            Orders ({filtered.length} of {orders.length})
          </h2>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            View details, update 4-step delivery tracking, or cancel orders before shipping.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, model, buyer name, email..."
            className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter orders"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="gsm-input min-h-[44px] px-3 text-sm"
        >
          <option value="all">All orders</option>
          <option value="active">Active (In progress)</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-success-ink)]">
          {statusMsg}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">No matching orders found.</p>
      ) : (
        <div className="divide-y divide-[var(--gsm-border)]">
          {filtered.map((ord) => {
            const canCancel = !ord.orderCancelled && (ord.trackingStep ?? 0) === 0;
            const expanded = expandedId === ord.internalOrderId;
            return (
              <div key={ord.internalOrderId} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--gsm-ink)]">{ord.phoneName}</h3>
                      {ord.orderCancelled ? (
                        <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-danger-ink)]">
                          Cancelled
                        </span>
                      ) : (
                        <span className="rounded-md bg-[var(--gsm-accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--gsm-accent-text)]">
                          {ORDER_TRACKING_STEPS[ord.trackingStep ?? 0]}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-[var(--gsm-ink-muted)]">
                      {ord.internalOrderId} · {formatInr(ord.amountInr)} · {ord.paymentMethod}
                      {ord.userEmail ? ` · ${ord.userEmail}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(expanded ? null : ord.internalOrderId)
                      }
                      className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
                    >
                      {expanded ? 'Hide details' : 'View details'}
                    </button>

                    {!ord.orderCancelled && (
                      <select
                        aria-label={`Tracking step for ${ord.internalOrderId}`}
                        value={ord.trackingStep ?? 0}
                        disabled={busyId === ord.internalOrderId}
                        onChange={(e) => {
                          const nextStep = Number(e.target.value) as OrderTrackingStep;
                          setErrorMsg('');
                          setStatusMsg('');
                          setBusyId(ord.internalOrderId);
                          void updateAdminOrderTracking(ord.internalOrderId, nextStep)
                            .then((res) => {
                              onOrderUpdated(res.order);
                              setStatusMsg(
                                `${ord.internalOrderId} updated to ${ORDER_TRACKING_STEPS[nextStep]}.`,
                              );
                            })
                            .catch((err) => {
                              setErrorMsg(err instanceof Error ? err.message : 'Tracking update failed.');
                            })
                            .finally(() => setBusyId(null));
                        }}
                        className="gsm-input min-h-[40px] px-3 text-xs font-semibold"
                      >
                        {ORDER_TRACKING_STEPS.map((label, idx) => (
                          <option key={label} value={idx}>
                            {idx + 1}. {label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="gsm-card-muted grid grid-cols-1 gap-2 p-3.5 text-xs sm:grid-cols-3">
                    <p>
                      <strong>Invoice:</strong> {ord.invoiceNo || ord.bill?.billNo || 'N/A'}
                    </p>
                    <p>
                      <strong>Buyer:</strong> {ord.bill?.customerName || ord.userEmail || ord.userId || 'Verified buyer'}
                    </p>
                    <p>
                      <strong>PIN / Address:</strong> {ord.pinCode || ord.bill?.address || 'N/A'}
                    </p>
                    {ord.note && <p className="sm:col-span-3 text-[var(--gsm-ink-muted)]">{ord.note}</p>}
                  </div>
                )}

                {canCancel && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={cancelReasonDrafts[ord.internalOrderId] ?? ''}
                      onChange={(e) =>
                        setCancelReasonDrafts((prev) => ({
                          ...prev,
                          [ord.internalOrderId]: e.target.value,
                        }))
                      }
                      placeholder="Cancellation reason (allowed before shipping)"
                      className="gsm-input min-h-[40px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === ord.internalOrderId}
                      onClick={() => {
                        setErrorMsg('');
                        setStatusMsg('');
                        setBusyId(ord.internalOrderId);
                        const reason =
                          cancelReasonDrafts[ord.internalOrderId]?.trim() ||
                          'Cancelled by admin before dispatch';
                        void adminCancelServerOrder(ord.internalOrderId, reason)
                          .then((res) => {
                            onOrderUpdated(res.order);
                            setStatusMsg(`Order ${ord.internalOrderId} cancelled and phone unlocked.`);
                          })
                          .catch((err) => {
                            setErrorMsg(err instanceof Error ? err.message : 'Cancel failed.');
                          })
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-danger min-h-[40px] px-3 text-xs"
                    >
                      Cancel order
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface AdminReservationsSectionProps {
  reservations: ServerOrderPayload[];
  serverOffsetMs: number;
  onRefresh: () => Promise<void> | void;
  onReservationUpdated: (updated: ServerOrderPayload) => void;
  onNotifyUser?: (title: string, message: string) => void;
}

export function AdminReservationsSection({
  reservations,
  serverOffsetMs,
  onRefresh,
  onReservationUpdated,
  onNotifyUser,
}: AdminReservationsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'Reserved' | 'Arrived' | 'Cancelled' | 'Completed' | 'Expired'
  >('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [waiveReasons, setWaiveReasons] = useState<Record<string, string>>({});
  const [removeReasons, setRemoveReasons] = useState<Record<string, string>>({});
  const [refundMethods, setRefundMethods] = useState<Record<string, RefundMethod>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => getEffectiveServerNow(serverOffsetMs));

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(getEffectiveServerNow(serverOffsetMs));
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations.filter((r) => {
      const st = r.reservationStatus ?? 'Reserved';
      if (statusFilter === 'Arrived' && !r.arrivedAtShop) return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'Arrived' &&
        st !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.phoneName.toLowerCase().includes(q) ||
        r.internalOrderId.toLowerCase().includes(q) ||
        (r.bill?.customerName ?? '').toLowerCase().includes(q) ||
        (r.bill?.mobile ?? '').toLowerCase().includes(q) ||
        (r.userEmail ?? '').toLowerCase().includes(q)
      );
    });
  }, [reservations, search, statusFilter]);

  return (
    <section className="gsm-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
            Reservations ({filtered.length} of {reservations.length})
          </h2>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            Customer details, live 24h countdown, shop arrival, deduction waiver, refund method &amp; safe removal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, reservation ID..."
            className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter reservations"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="gsm-input min-h-[44px] px-3 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="Reserved">Active (Reserved)</option>
          <option value="Arrived">Arrived at shop</option>
          <option value="Completed">Completed / Collected</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Expired">Expired</option>
        </select>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-success-ink)]">
          {statusMsg}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">No matching reservations.</p>
      ) : (
        <div className="divide-y divide-[var(--gsm-border)]">
          {filtered.map((res) => {
            const st = res.reservationStatus ?? 'Reserved';
            const isActive = st === 'Reserved';
            const remainingMs = res.expiresAt ? Math.max(0, res.expiresAt - nowMs) : 0;
            const alreadyRefunded = res.refundStatus === 'refunded';
            const chosenMethod = refundMethods[res.internalOrderId] ?? res.refundMethod ?? 'Online (test mode)';
            const eligibleForRefund =
              (st === 'Cancelled' || Boolean(res.feeWaived)) && (res.refundAmountInr ?? 0) > 0;

            return (
              <div key={res.internalOrderId} className="space-y-3 py-5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--gsm-ink)]">{res.phoneName}</h3>
                      <span className="rounded-md bg-[var(--gsm-accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--gsm-accent-text)]">
                        {st}
                      </span>
                      {res.arrivedAtShop && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-success-ink)]">
                          Arrived at shop
                        </span>
                      )}
                      {res.feeWaived && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-success-ink)]">
                          ₹150 fee waived
                        </span>
                      )}
                      {alreadyRefunded && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-success-ink)]">
                          Refunded ({res.refundMethod || 'Recorded'})
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-[var(--gsm-ink)]">
                      Customer: <strong>{res.bill?.customerName || 'Guest'}</strong> ·{' '}
                      <span className="font-mono">{res.bill?.mobile || 'No mobile'}</span>
                      {res.userEmail ? ` · ${res.userEmail}` : ''}
                    </p>
                    {res.bill?.address && (
                      <p className="text-xs text-[var(--gsm-ink-muted)]">Address: {res.bill.address}</p>
                    )}
                    <p className="font-mono text-xs text-[var(--gsm-ink-muted)]">
                      {res.internalOrderId} · Token: ₹500 · Balance: {formatInr(Math.max(0, res.serverPriceInr - 500))}
                      {typeof res.cancellationFeeInr === 'number'
                        ? ` · Fee: ₹${res.cancellationFeeInr} · Refund: ₹${res.refundAmountInr ?? 0}`
                        : ''}
                    </p>
                  </div>

                  {isActive && res.expiresAt && (
                    <div className="gsm-card-muted flex items-center gap-2 px-3.5 py-2 text-xs font-bold">
                      <Clock className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        {remainingMs > 0 ? `${formatCountdown(remainingMs)} left` : '24h window elapsed'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Primary admin reservation controls */}
                {isActive && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!res.arrivedAtShop && (
                      <button
                        type="button"
                        disabled={busyId === res.internalOrderId}
                        onClick={() => {
                          setErrorMsg('');
                          setStatusMsg('');
                          setBusyId(res.internalOrderId);
                          void arriveAdminReservation(res.internalOrderId)
                            .then((out) => {
                              onReservationUpdated(out.reservation);
                              setStatusMsg(`Marked arrived: ${res.internalOrderId}`);
                            })
                            .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed'))
                            .finally(() => setBusyId(null));
                        }}
                        className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
                      >
                        <UserCheck className="h-4 w-4" aria-hidden="true" />
                        Mark arrived
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === res.internalOrderId}
                      onClick={() => {
                        setErrorMsg('');
                        setStatusMsg('');
                        setBusyId(res.internalOrderId);
                        void collectAdminReservation(res.internalOrderId)
                          .then((out) => {
                            onReservationUpdated(out.reservation);
                            setStatusMsg(`Completed & collected: ${res.internalOrderId}`);
                          })
                          .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed'))
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-primary min-h-[40px] px-3 text-xs"
                    >
                      Complete / Mark collected
                    </button>
                  </div>
                )}

                {/* Owner manual waiver of ₹150 deduction once customer has arrived */}
                {res.arrivedAtShop && !res.feeWaived && !alreadyRefunded && st !== 'Completed' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={waiveReasons[res.internalOrderId] ?? ''}
                      onChange={(e) =>
                        setWaiveReasons((prev) => ({
                          ...prev,
                          [res.internalOrderId]: e.target.value,
                        }))
                      }
                      placeholder="Reason to remove ₹150 deduction (e.g. customer visited shop)"
                      className="gsm-input min-h-[40px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === res.internalOrderId}
                      onClick={() => {
                        const reason = (waiveReasons[res.internalOrderId] ?? '').trim();
                        if (reason.length < 3) {
                          setErrorMsg('Enter a clear reason (at least 3 characters) to waive deduction.');
                          return;
                        }
                        setErrorMsg('');
                        setStatusMsg('');
                        setBusyId(res.internalOrderId);
                        void waiveAdminReservationFee(res.internalOrderId, reason)
                          .then((out) => {
                            onReservationUpdated(out.reservation);
                            setStatusMsg(`Deduction removed — full ₹500 refund prepared for ${res.internalOrderId}.`);
                          })
                          .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Waiver failed'))
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-secondary min-h-[40px] px-3 text-xs"
                    >
                      Remove ₹150 deduction (Full ₹500)
                    </button>
                  </div>
                )}

                {/* Record refund (Online test mode or Cash) — strictly blocked from refunding twice */}
                {(eligibleForRefund || alreadyRefunded) && (
                  <div className="gsm-card-muted flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="text-xs">
                      <strong className="text-[var(--gsm-ink)]">
                        Refund due: ₹{res.refundAmountInr ?? 350}
                      </strong>{' '}
                      <span className="text-[var(--gsm-ink-muted)]">
                        · Status: {res.refundStatus ?? 'processing'}
                        {res.refundRefId ? ` · Ref: ${res.refundRefId}` : ''}
                      </span>
                    </div>
                    {!alreadyRefunded ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Refund method for ${res.internalOrderId}`}
                          value={chosenMethod}
                          onChange={(e) =>
                            setRefundMethods((prev) => ({
                              ...prev,
                              [res.internalOrderId]: e.target.value as RefundMethod,
                            }))
                          }
                          className="gsm-input min-h-[38px] px-2.5 text-xs"
                        >
                          <option value="Online (test mode)">Online (test mode)</option>
                          <option value="Cash">Cash</option>
                        </select>
                        <button
                          type="button"
                          disabled={busyId === res.internalOrderId}
                          onClick={() => {
                            setErrorMsg('');
                            setStatusMsg('');
                            setBusyId(res.internalOrderId);
                            void refundAdminReservation(res.internalOrderId, chosenMethod)
                              .then((out) => {
                                onReservationUpdated(out.reservation);
                                setStatusMsg(
                                  `Recorded ${chosenMethod} refund of ₹${out.reservation.refundAmountInr ?? 350} for ${res.internalOrderId}.`,
                                );
                              })
                              .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Refund failed'))
                              .finally(() => setBusyId(null));
                          }}
                          className="gsm-btn gsm-btn-primary min-h-[38px] px-3 text-xs"
                        >
                          Record refund
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--gsm-success-ink)]">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Refund recorded ({res.refundMethod})
                      </span>
                    )}
                  </div>
                )}

                {/* Admin Remove Reservation (unlocks phone, no deduction, notifies user) */}
                {isActive && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={removeReasons[res.internalOrderId] ?? ''}
                      onChange={(e) =>
                        setRemoveReasons((prev) => ({
                          ...prev,
                          [res.internalOrderId]: e.target.value,
                        }))
                      }
                      placeholder="Reason to remove reservation (₹0 deduction, unlocks phone & notifies user)"
                      className="gsm-input min-h-[40px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === res.internalOrderId}
                      onClick={() => {
                        const reason = (removeReasons[res.internalOrderId] ?? '').trim();
                        if (reason.length < 3) {
                          setErrorMsg('Please enter a removal reason (at least 3 characters).');
                          return;
                        }
                        setErrorMsg('');
                        setStatusMsg('');
                        setBusyId(res.internalOrderId);
                        void removeAdminReservation(res.internalOrderId, reason)
                          .then((out) => {
                            onReservationUpdated(out.reservation);
                            onNotifyUser?.(
                              out.userNotification.title,
                              out.userNotification.message,
                            );
                            setStatusMsg(
                              `Reservation ${res.internalOrderId} removed with ₹0 deduction. Phone unlocked.`,
                            );
                          })
                          .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Removal failed'))
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-danger min-h-[40px] px-3 text-xs"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Remove reservation
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface AdminReturnsSectionProps {
  returns: ServerReturnPayload[];
  onReviewReturn: (
    returnId: string,
    status: 'accepted' | 'rejected',
    adminNote: string,
    refundMethod?: RefundMethod,
    refundStatus?: 'pending' | 'processing' | 'refunded',
  ) => Promise<string | null>;
}

export function AdminReturnsSection({ returns, onReviewReturn }: AdminReturnsSectionProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'requested' | 'accepted' | 'rejected'>('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<Record<string, RefundMethod>>({});
  const [statuses, setStatuses] = useState<Record<string, 'pending' | 'processing' | 'refunded'>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return returns.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.phoneName.toLowerCase().includes(q) ||
        r.orderId.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q)
      );
    });
  }, [filter, returns, search]);

  return (
    <section className="gsm-card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
          Returns &amp; Refunds ({filtered.length} of {returns.length})
        </h2>
        <p className="text-sm text-[var(--gsm-ink-muted)]">
          Review 24h return requests, choose Online (test mode) or Cash refund, and record status.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search model, order ID, buyer email..."
            className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter returns"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="gsm-input min-h-[44px] px-3 text-sm"
        >
          <option value="all">All requests</option>
          <option value="requested">Requested</option>
          <option value="accepted">Accepted</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">No matching return requests.</p>
      ) : (
        <div className="divide-y divide-[var(--gsm-border)]">
          {filtered.map((ret) => {
            const lockedRefund = ret.refundStatus === 'refunded';
            const selectedMethod = methods[ret.id] ?? ret.refundMethod ?? 'Online (test mode)';
            const selectedStatus = statuses[ret.id] ?? ret.refundStatus ?? 'processing';
            return (
              <div key={ret.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[var(--gsm-ink)]">{ret.phoneName}</h3>
                    <p className="font-mono text-xs text-[var(--gsm-ink-muted)]">
                      {ret.id} · Order {ret.orderId} · {formatInr(ret.amountPaidInr)} · Buyer:{' '}
                      {ret.userEmail || ret.userId}
                    </p>
                    <p className="mt-1 text-sm text-[var(--gsm-ink)]">Reason: {ret.reason}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-lg bg-[var(--gsm-accent-soft)] px-2.5 py-1 text-xs font-bold capitalize text-[var(--gsm-accent-text)]">
                      {ret.status}
                    </span>
                    {ret.refundStatus && (
                      <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold capitalize text-[var(--gsm-success-ink)]">
                        Refund: {ret.refundStatus}
                        {ret.refundMethod ? ` (${ret.refundMethod})` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {!lockedRefund && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={notes[ret.id] ?? ret.adminNote ?? ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [ret.id]: e.target.value }))}
                      placeholder="Decision note (optional)"
                      className="gsm-input min-h-[40px] flex-1 px-3 text-xs"
                    />
                    <select
                      aria-label={`Refund method for ${ret.id}`}
                      value={selectedMethod}
                      onChange={(e) =>
                        setMethods((p) => ({ ...p, [ret.id]: e.target.value as RefundMethod }))
                      }
                      className="gsm-input min-h-[40px] px-2.5 text-xs"
                    >
                      <option value="Online (test mode)">Online (test mode)</option>
                      <option value="Cash">Cash</option>
                    </select>
                    <select
                      aria-label={`Refund status for ${ret.id}`}
                      value={selectedStatus}
                      onChange={(e) =>
                        setStatuses((p) => ({
                          ...p,
                          [ret.id]: e.target.value as 'pending' | 'processing' | 'refunded',
                        }))
                      }
                      className="gsm-input min-h-[40px] px-2.5 text-xs"
                    >
                      <option value="processing">Processing</option>
                      <option value="refunded">Refunded</option>
                      <option value="pending">Pending</option>
                    </select>

                    <button
                      type="button"
                      disabled={busyId === ret.id}
                      onClick={() => {
                        setErrorMsg('');
                        setBusyId(ret.id);
                        void onReviewReturn(
                          ret.id,
                          'accepted',
                          (notes[ret.id] ?? ret.adminNote ?? '').trim(),
                          selectedMethod,
                          selectedStatus,
                        )
                          .then((err) => {
                            if (err) setErrorMsg(err);
                          })
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-primary min-h-[40px] px-3 text-xs"
                    >
                      Accept / Update refund
                    </button>

                    {ret.status === 'requested' && (
                      <button
                        type="button"
                        disabled={busyId === ret.id}
                        onClick={() => {
                          setErrorMsg('');
                          setBusyId(ret.id);
                          void onReviewReturn(
                            ret.id,
                            'rejected',
                            (notes[ret.id] ?? '').trim(),
                          )
                            .then((err) => {
                              if (err) setErrorMsg(err);
                            })
                            .finally(() => setBusyId(null));
                        }}
                        className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function AdminCustomersSection() {
  const [customers, setCustomers] = useState<AdminCustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchAdminCustomers();
      setCustomers(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.customerName.toLowerCase().includes(q) ||
        c.userId.toLowerCase().includes(q) ||
        (c.mobileMasked ?? '').toLowerCase().includes(q),
    );
  }, [customers, search]);

  return (
    <section className="gsm-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
              Customers ({filtered.length})
            </h2>
            <p className="text-sm text-[var(--gsm-ink-muted)]">
              Minimal privacy-scoped summary of buyers &amp; active reservations.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer name or ID..."
          className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
        />
      </div>

      {errorMsg && (
        <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">Loading customer summaries...</p>
      ) : filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">
          No customer orders or reservations recorded yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--gsm-border)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--gsm-surface-muted)] text-xs uppercase text-[var(--gsm-ink-muted)]">
              <tr>
                <th className="px-4 py-3 font-bold">Customer</th>
                <th className="px-4 py-3 font-bold">Contact</th>
                <th className="px-4 py-3 text-right font-bold">Orders</th>
                <th className="px-4 py-3 text-right font-bold">Reservations</th>
                <th className="px-4 py-3 text-right font-bold">Completed spend</th>
                <th className="px-4 py-3 text-right font-bold">Last activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gsm-border)]">
              {filtered.map((c) => (
                <tr key={c.userId} className="transition-colors hover:bg-[var(--gsm-accent-soft)]/50">
                  <td className="px-4 py-3 font-semibold text-[var(--gsm-ink)]">
                    {c.customerName}
                    <span className="block font-mono text-xs text-[var(--gsm-ink-muted)]">
                      {c.userId.slice(0, 12)}
                    </span>
                  </td>
                  <td className="font-mono px-4 py-3 text-xs text-[var(--gsm-ink-muted)]">
                    {c.mobileMasked || 'Masked'}
                  </td>
                  <td className="font-mono px-4 py-3 text-right font-semibold tabular-nums">
                    {c.ordersCount}
                  </td>
                  <td className="font-mono px-4 py-3 text-right font-semibold tabular-nums">
                    {c.reservationsCount}
                  </td>
                  <td className="font-mono px-4 py-3 text-right font-bold tabular-nums text-[var(--gsm-accent-text)]">
                    {formatInr(c.completedSpendInr)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-[var(--gsm-ink-muted)]">
                    {new Date(c.lastActivityAt).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminReviewsSection() {
  const [reviews, setReviews] = useState<PhoneReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'visible' | 'hidden'>('all');
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchAdminReviews();
      setReviews(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return reviews.filter((r) => {
      if (filter === 'visible' && r.hidden) return false;
      if (filter === 'hidden' && !r.hidden) return false;
      return true;
    });
  }, [filter, reviews]);

  return (
    <section className="gsm-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
            Buyer Reviews ({filtered.length})
          </h2>
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            Verified buyer ratings &amp; reviews. Hide abusive reviews with a recorded reason.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter reviews"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="gsm-input min-h-[40px] px-3 text-xs"
          >
            <option value="all">All reviews</option>
            <option value="visible">Visible</option>
            <option value="hidden">Hidden</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            className="gsm-btn gsm-btn-outline min-h-[40px] px-3 text-xs"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">Loading buyer reviews...</p>
      ) : filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">
          No buyer reviews submitted yet. Only verified buyers of a phone can review it.
        </p>
      ) : (
        <div className="divide-y divide-[var(--gsm-border)]">
          {filtered.map((rev) => (
            <div key={rev.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--gsm-ink)]">{rev.phoneName}</h3>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-warning-ink)]">
                      <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      {rev.rating}/5
                    </span>
                    {rev.hidden && (
                      <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-danger-ink)]">
                        Hidden: {rev.hideReason || 'Moderated'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--gsm-ink-muted)]">
                    By {rev.userName} · Verified Order {rev.orderId} ·{' '}
                    {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                  </p>
                  <p className="mt-1.5 text-sm text-[var(--gsm-ink)]">{rev.comment}</p>
                </div>

                {rev.hidden ? (
                  <button
                    type="button"
                    disabled={busyId === rev.id}
                    onClick={() => {
                      setErrorMsg('');
                      setBusyId(rev.id);
                      void moderateAdminReview({ reviewId: rev.id, hidden: false })
                        .then((updated) =>
                          setReviews((prev) => prev.map((x) => (x.id === updated.id ? updated : x))),
                        )
                        .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed'))
                        .finally(() => setBusyId(null));
                    }}
                    className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    Restore review
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={reasonDrafts[rev.id] ?? ''}
                      onChange={(e) =>
                        setReasonDrafts((p) => ({ ...p, [rev.id]: e.target.value }))
                      }
                      placeholder="Reason for hiding (required)"
                      className="gsm-input min-h-[38px] px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => {
                        const reason = (reasonDrafts[rev.id] ?? '').trim();
                        if (reason.length < 3) {
                          setErrorMsg('Enter a clear reason (at least 3 characters) to hide a review.');
                          return;
                        }
                        setErrorMsg('');
                        setBusyId(rev.id);
                        void moderateAdminReview({
                          reviewId: rev.id,
                          hidden: true,
                          hideReason: reason,
                        })
                          .then((updated) =>
                            setReviews((prev) => prev.map((x) => (x.id === updated.id ? updated : x))),
                          )
                          .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed'))
                          .finally(() => setBusyId(null));
                      }}
                      className="gsm-btn gsm-btn-danger min-h-[38px] px-3 text-xs"
                    >
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                      Hide review
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const ADVISOR_REPAIRS: { id: RepairType; label: string }[] = [
  { id: 'none', label: 'No repairs' },
  { id: 'screen_authorized', label: 'Authorized screen' },
  { id: 'screen_third_party', label: '3rd-party screen' },
  { id: 'battery_replaced', label: 'Battery replaced' },
  { id: 'camera_repaired', label: 'Camera repaired' },
  { id: 'motherboard_repaired', label: 'Motherboard' },
];

const ADVISOR_ACCESSORIES: { id: AccessoryType; label: string }[] = [
  { id: 'box', label: 'Original box' },
  { id: 'bill', label: 'Purchase bill' },
  { id: 'charger', label: 'Original charger' },
  { id: 'cable', label: 'Cable' },
];

export function AdminPriceAdvisorSection() {
  const [brand, setBrand] = useState('Apple');
  const [modelName, setModelName] = useState('iPhone 13');
  const [ramGb, setRamGb] = useState('4');
  const [storageGb, setStorageGb] = useState('128');
  const [boughtPriceInr, setBoughtPriceInr] = useState('69900');
  const [ageMonths, setAgeMonths] = useState('18');
  const [condition, setCondition] = useState<PhoneCondition>('Very good');
  const [repairs, setRepairs] = useState<RepairType[]>(['none']);
  const [accessories, setAccessories] = useState<AccessoryType[]>(['box', 'bill']);
  const [notes, setNotes] = useState('');
  const [ownerFinalPrice, setOwnerFinalPrice] = useState('');
  const [result, setResult] = useState<SmartEstimateResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleCompare = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const est = await fetchSmartEstimate({
        brand: brand.trim(),
        model: modelName.trim(),
        ramGb: Number(ramGb) || 4,
        storageGb: Number(storageGb) || 128,
        originalPriceInr: Number(boughtPriceInr) || 30000,
        ageMonths: Number(ageMonths) || 12,
        condition,
        repairs,
        accessories,
        notes: notes.trim(),
      });
      setResult(est);
      setOwnerFinalPrice(String(est.recommendedInr));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Price advisor failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="gsm-card space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
              AI Price Advisor (Gemini + Google Search Grounding)
            </h2>
            <p className="text-sm text-[var(--gsm-ink-muted)]">
              Compares public market prices (no IMEI or PII sent) with seller condition, age, repairs &amp; accessories. Owner decides final price.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">Brand</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="font-semibold text-[var(--gsm-ink)]">Model</span>
          <input value={modelName} onChange={(e) => setModelName(e.target.value)} className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">RAM (GB)</span>
          <input type="number" value={ramGb} onChange={(e) => setRamGb(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">Storage (GB)</span>
          <input type="number" value={storageGb} onChange={(e) => setStorageGb(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">Age (mo)</span>
          <input type="number" value={ageMonths} onChange={(e) => setAgeMonths(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">Original Price (₹)</span>
          <input type="number" value={boughtPriceInr} onChange={(e) => setBoughtPriceInr(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="font-semibold text-[var(--gsm-ink)]">Condition</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value as PhoneCondition)} className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm">
            {(['Excellent', 'Very good', 'Good', 'Fair'] as const).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm sm:col-span-2 lg:col-span-4">
          <span className="font-semibold text-[var(--gsm-ink)]">Usage &amp; inspection notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g., 89% battery health, tiny corner scuff" className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm" />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="gsm-card-muted space-y-2 p-3.5 text-sm">
          <p className="font-bold text-[var(--gsm-ink)]">Repairs</p>
          <div className="flex flex-wrap gap-2">
            {ADVISOR_REPAIRS.map((r) => {
              const checked = repairs.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    const selectedId = r.id;
                    if (selectedId === 'none') {
                      setRepairs(['none']);
                    } else {
                      setRepairs((prev) => {
                        const base = prev.filter((x): x is RepairType => x !== 'none');
                        const next = base.includes(selectedId)
                          ? base.filter((x) => x !== selectedId)
                          : [...base, selectedId];
                        return next.length > 0 ? next : ['none'];
                      });
                    }
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    checked
                      ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-white'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink)]'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="gsm-card-muted space-y-2 p-3.5 text-sm">
          <p className="font-bold text-[var(--gsm-ink)]">Accessories</p>
          <div className="flex flex-wrap gap-2">
            {ADVISOR_ACCESSORIES.map((a) => {
              const checked = accessories.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() =>
                    setAccessories((prev) =>
                      prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id],
                    )
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    checked
                      ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-white'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink)]'
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleCompare()}
          className="gsm-btn gsm-btn-primary"
        >
          <Globe className="h-4 w-4" aria-hidden="true" />
          {loading ? 'Checking market prices...' : 'Run Search-grounded Price Advisor'}
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-sm font-semibold text-[var(--gsm-danger-ink)]">
          {errorMsg}
        </p>
      )}

      {result && (
        <div className="gsm-card-muted space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-[var(--gsm-accent-text)]">
                  Estimated Range: {formatInr(result.estimateMinInr)} – {formatInr(result.estimateMaxInr)}
                </p>
                {result.isRoughEstimate && (
                  <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-[var(--gsm-warning-ink)]">
                    Rough estimate
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono text-base font-bold text-[var(--gsm-ink)]">
                Recommended offer: {formatInr(result.recommendedInr)}
              </p>
            </div>
            <div className="text-right text-xs text-[var(--gsm-ink-muted)]">
              <p>Checked: {new Date(result.groundingDate ?? result.createdAt).toLocaleString('en-IN')}</p>
              <p>Basis: {result.basis}</p>
            </div>
          </div>

          {(result.groundingNotice || result.statusMessage) && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-[var(--gsm-warning-ink)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{result.groundingNotice || result.statusMessage}</span>
            </p>
          )}

          {result.groundingSummary && (
            <p className="text-sm text-[var(--gsm-ink)]">
              <strong>Public Search summary:</strong> {result.groundingSummary}
            </p>
          )}

          {result.reasons.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--gsm-ink-muted)]">
              {result.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}

          {result.groundingSources && result.groundingSources.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {result.groundingSources.map((src, i) => (
                <a
                  key={i}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--gsm-accent-text)] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {src.title || `Source ${i + 1}`}
                </a>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--gsm-border)] pt-3">
            <label className="text-sm font-bold text-[var(--gsm-ink)]">
              Owner final price (₹):
            </label>
            <input
              type="number"
              value={ownerFinalPrice}
              onChange={(e) => setOwnerFinalPrice(e.target.value)}
              className="gsm-input font-mono min-h-[40px] w-36 px-3 text-sm"
            />
            <span className="text-xs text-[var(--gsm-ink-muted)]">
              Use this inspected offer when approving matching Sell Requests.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
