import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, Copy, Download, Printer } from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import {
  formatCountdown,
  getEffectiveServerNow,
  RESERVATION_REMINDER_WINDOW_MS,
  RESERVATION_URGENT_WINDOW_MS,
} from '../lib/countdown';
import type {
  OrderRecord,
  ReservationBill,
  ReservationStatus,
  ScreenState,
  ShopProfile,
} from '../types/navigation';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

interface ReservationBillViewProps {
  bill: ReservationBill | undefined;
  orderRecord?: OrderRecord;
  shopProfile?: ShopProfile | null;
  isBalancePaid: boolean;
  reservationStatus?: ReservationStatus;
  serverOffsetMs: number;
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onCopyBillNo: (billNo: string) => void;
  onPayBalance: (phoneId: number) => void;
  onCancelReservation: (reservationId: string) => Promise<string | null>;
  onReservationExpired: () => void;
  onOpenOrders: () => void;
  onBackHome: () => void;
}

const SHOP_STEPS = [
  {
    label: 'Reserved',
    detail: 'Your ₹500 test reservation is recorded and this phone is locked for 24 hours from the server timestamp.',
  },
  {
    label: 'Visit shop',
    detail: 'Carry this bill to our shop within 24 hours. Real shop address and opening hours are TBD.',
  },
  {
    label: 'Pay balance',
    detail: 'Pay the remaining balance before the timer ends. Cancel within 24h deducts 30% (₹150) and refunds ₹350.',
  },
  {
    label: 'Collect',
    detail: 'Take your phone home once final payment is confirmed or admin marks it collected.',
  },
] as const;

export const SHOP_ADDRESS_TEXT =
  'TBD (real shop address and opening hours will be added before launch)';

export function ReservationBillView({
  bill,
  orderRecord,
  shopProfile,
  isBalancePaid,
  reservationStatus,
  serverOffsetMs,
  screenState,
  onChangeState,
  onCopyBillNo,
  onPayBalance,
  onCancelReservation,
  onReservationExpired,
  onOpenOrders,
  onBackHome,
}: ReservationBillViewProps) {
  const [activeStep, setActiveStep] = useState(isBalancePaid ? 3 : 0);
  const [tickNow, setTickNow] = useState(() => getEffectiveServerNow(serverOffsetMs));
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const expiryTriggeredRef = useRef(false);

  const effectiveStatus: ReservationStatus = isBalancePaid
    ? 'Completed'
    : reservationStatus ?? bill?.status ?? 'Reserved';

  useEffect(() => {
    expiryTriggeredRef.current = false;
    setConfirmCancel(false);
    setCancelError('');
  }, [bill?.billNo]);

  useEffect(() => {
    if (effectiveStatus !== 'Reserved' || !bill?.expiresAt) return;
    const timer = window.setInterval(() => {
      const now = getEffectiveServerNow(serverOffsetMs);
      setTickNow(now);
      if (bill.expiresAt && now >= bill.expiresAt && !expiryTriggeredRef.current) {
        expiryTriggeredRef.current = true;
        onReservationExpired();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [bill?.expiresAt, effectiveStatus, onReservationExpired, serverOffsetMs]);

  if (screenState === 'loading') {
    return <LoadingState label="Loading reservation bill..." />;
  }

  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load this reservation bill right now. Try again to reload."
        onRetry={() => onChangeState('ready')}
      />
    );
  }

  if (!bill || screenState === 'empty') {
    return (
      <EmptyState
        title="No reservation bill yet"
        description="Reserve an available phone for ₹500 to generate a reservation bill with a live 24-hour timer."
        actionLabel="Browse phones"
        onAction={onBackHome}
      />
    );
  }

  const isSaleBill = bill.billKind === 'sale';

  const remainingMs =
    !isSaleBill && effectiveStatus === 'Reserved' && bill.expiresAt
      ? Math.max(0, bill.expiresAt - tickNow)
      : null;
  const isUrgent =
    remainingMs !== null && remainingMs > 0 && remainingMs < RESERVATION_URGENT_WINDOW_MS;
  const isReminder =
    remainingMs !== null && remainingMs > 0 && remainingMs <= RESERVATION_REMINDER_WINDOW_MS;

  const stampText = isSaleBill
    ? 'PAID IN FULL'
    : effectiveStatus === 'Completed'
      ? 'COMPLETED'
      : effectiveStatus === 'Cancelled'
        ? 'CANCELLED'
        : effectiveStatus === 'Expired'
          ? 'EXPIRED'
          : '₹500 PAID';

  const stampColor =
    isSaleBill || effectiveStatus === 'Completed' || effectiveStatus === 'Reserved'
      ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300'
      : 'border-rose-600 text-rose-700 dark:border-rose-400 dark:text-rose-300';

  const displayShopName = bill.shopName || shopProfile?.shopName || 'GetSetMobiles';
  const displayShopAddress = bill.shopAddress || shopProfile?.fullAddress || SHOP_ADDRESS_TEXT;
  const displayShopPhone = bill.shopPhone || shopProfile?.phone;
  const displayShopHours = bill.shopHours || shopProfile?.hours;
  const effectiveFee = orderRecord?.cancellationFeeInr ?? bill.cancellationFeeInr ?? 150;
  const effectiveRefund = orderRecord?.refundAmountInr ?? bill.refundAmountInr ?? 350;
  const effectiveRefundStatus = orderRecord?.refundStatus ?? bill.refundStatus ?? 'processing';
  const effectiveRefundMethod = orderRecord?.refundMethod ?? bill.refundMethod;

  const handleDownload = () => {
    const lines = isSaleBill
      ? [
          `${displayShopName} — Buyer Sale Bill (Test Mode / Not a GST Tax Invoice)`,
          `Invoice / Bill Number: ${bill.invoiceNo || bill.billNo}`,
          bill.paymentId ? `Payment Reference: ${bill.paymentId}` : '',
          `Date: ${bill.dateLabel}`,
          `Buyer Name: ${bill.customerName}`,
          `Mobile: ${bill.mobile}`,
          `Delivery / Pickup Address: ${bill.address}`,
          `Phone Purchased: ${bill.phoneName}`,
          `Device Verification: ${bill.ceirSummary || bill.ownershipStatus || 'Verified (CEIR, bill & inspection passed)'}`,
          `Phone Price: ${formatInr(bill.phonePriceInr)}`,
          `Amount Paid (${bill.paymentMethod}, test): ${formatInr(bill.paidAmountInr)}`,
          'Balance Remaining: ₹0 (Paid in Full)',
          'Return Policy: 24-hour return request window applies (refund timeline: TBD).',
          `Shop Address: ${displayShopAddress}${displayShopPhone ? ` · ${displayShopPhone}` : ''}${displayShopHours ? ` · ${displayShopHours}` : ''}`,
        ].filter(Boolean)
      : [
          `${displayShopName} — Reservation Bill (Test Mode / Not a Tax Invoice)`,
          `Bill Number: ${bill.billNo}`,
          `Status: ${effectiveStatus}`,
          `Date: ${bill.dateLabel}`,
          `Customer Name: ${bill.customerName}`,
          `Mobile: ${bill.mobile}`,
          `Address: ${bill.address}`,
          `Phone Reserved: ${bill.phoneName}`,
          `Device Verification: ${bill.ceirSummary || bill.ownershipStatus || 'Verified on inspection'}`,
          `Phone Price: ${formatInr(bill.phonePriceInr)}`,
          `Amount Paid (${bill.paymentMethod}, test): ${formatInr(bill.paidAmountInr)}`,
          `Balance To Pay: ${effectiveStatus === 'Completed' ? '₹0 (Completed)' : effectiveStatus === 'Reserved' ? formatInr(bill.balanceInr) : 'Stopped (reservation closed)'}`,
          bill.expiresAt ? `Expires At (server): ${new Date(bill.expiresAt).toLocaleString('en-IN')}` : '',
          effectiveStatus === 'Cancelled'
            ? `Cancellation Fee: ₹${effectiveFee} · Refund: ₹${effectiveRefund} (${effectiveRefundStatus}${effectiveRefundMethod ? ` via ${effectiveRefundMethod}` : ''})`
            : '',
          orderRecord?.feeWaived && orderRecord.feeWaiverReason
            ? `Deduction Removed (Arrived at Shop): ${orderRecord.feeWaiverReason}`
            : '',
          orderRecord?.removedByAdmin && orderRecord.adminRemovalReason
            ? `Removed by Admin (₹0 deduction): ${orderRecord.adminRemovalReason}`
            : '',
          effectiveStatus === 'Expired'
            ? 'Expiry Note: Phone unlocked and balance payment stopped. Handling of ₹500 on expiry is TBD.'
            : '',
          `Shop Address: ${displayShopAddress}${displayShopPhone ? ` · ${displayShopPhone}` : ''}${displayShopHours ? ` · ${displayShopHours}` : ''}`,
        ].filter(Boolean);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isSaleBill ? `${bill.invoiceNo || bill.billNo}-sale-bill.txt` : `${bill.billNo}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const rows: [string, string][] = isSaleBill
    ? [
        ['Invoice / bill number', bill.invoiceNo || bill.billNo],
        ...(bill.paymentId ? ([['Payment reference', bill.paymentId]] as [string, string][]) : []),
        ['Order status', orderRecord?.orderCancelled ? 'Cancelled before shipping' : 'Completed — Paid in full'],
        ['Date', bill.dateLabel],
        ['Buyer name', bill.customerName],
        ['Mobile number', bill.mobile],
        ['Delivery / pickup address', bill.address],
        ['Phone purchased', bill.phoneName],
        ['Device verification', bill.ceirSummary || bill.ownershipStatus || 'Verified (CEIR, bill & physical check passed)'],
        ['Phone price', formatInr(bill.phonePriceInr)],
        [`Amount paid (${bill.paymentMethod}, test)`, formatInr(bill.paidAmountInr)],
        ['Balance remaining', '₹0 — Paid in full'],
        ['Return policy', '24-hour return request window (exact refund rules TBD)'],
        ['Shop', `${displayShopName} — ${displayShopAddress}`],
        ...(displayShopPhone ? ([['Shop phone', displayShopPhone]] as [string, string][]) : []),
        ...(displayShopHours ? ([['Shop hours', displayShopHours]] as [string, string][]) : []),
      ]
    : [
        ['Bill number', bill.billNo],
        ['Reservation status', effectiveStatus],
        ['Date', bill.dateLabel],
        ['Customer name', bill.customerName],
        ['Mobile number', bill.mobile],
        ['Customer address', bill.address],
        ['Phone reserved', bill.phoneName],
        ['Device verification', bill.ceirSummary || bill.ownershipStatus || 'Verified on inspection'],
        ['Phone price', formatInr(bill.phonePriceInr)],
        [`Amount paid (${bill.paymentMethod}, test)`, formatInr(bill.paidAmountInr)],
        [
          'Balance to pay',
          effectiveStatus === 'Completed'
            ? '₹0 — Completed'
            : effectiveStatus === 'Reserved'
              ? formatInr(bill.balanceInr)
              : 'Stopped (not payable)',
        ],
        ...(orderRecord?.arrivedAtShop ? ([['Shop arrival', 'Marked arrived at shop']] as [string, string][]) : []),
        ...(effectiveStatus === 'Cancelled'
          ? ([
              ['Cancellation deduction', `${formatInr(effectiveFee)}${orderRecord?.feeWaived ? ' (Waived)' : orderRecord?.removedByAdmin ? ' (Removed by admin)' : ' (30%)'}`],
              ['Refund amount', `${formatInr(effectiveRefund)} (${effectiveRefundStatus}${effectiveRefundMethod ? ` · ${effectiveRefundMethod}` : ''})`],
              ...(orderRecord?.feeWaiverReason ? ([['Waiver reason', orderRecord.feeWaiverReason]] as [string, string][]) : []),
              ...(orderRecord?.adminRemovalReason ? ([['Admin removal reason', orderRecord.adminRemovalReason]] as [string, string][]) : []),
            ] as [string, string][])
          : []),
        ...(effectiveStatus === 'Expired'
          ? ([['₹500 on expiry', 'TBD (Open Question)']] as [string, string][])
          : []),
        ['Visit our shop', `${displayShopName} — ${displayShopAddress}`],
        ...(displayShopPhone ? ([['Shop phone', displayShopPhone]] as [string, string][]) : []),
        ...(displayShopHours ? ([['Shop hours', displayShopHours]] as [string, string][]) : []),
      ];

  return (
    <div className="gsm-page-enter space-y-6">
      <article className="gsm-card relative mx-auto max-w-2xl overflow-hidden p-5 sm:p-8">
        <span
          aria-label={stampText}
          className={`gsm-stamp pointer-events-none absolute right-4 top-5 rounded-lg border-2 px-3 py-1 text-xs font-extrabold tracking-wide sm:right-6 sm:top-6 sm:text-sm ${stampColor}`}
        >
          {stampText}
        </span>

        <div className="pr-28">
          <p className="text-xs font-semibold text-[var(--gsm-accent-text)]">
            {isSaleBill ? 'GetSetMobiles · Buyer sale bill' : 'GetSetMobiles · Reservation bill'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[var(--gsm-ink)] sm:text-3xl">
            {isSaleBill ? 'Buyer sale bill' : 'Reservation bill'}
          </h1>
          <p className="font-mono mt-1 text-xs text-[var(--gsm-ink-muted)]">
            {bill.invoiceNo || bill.billNo} · {bill.dateLabel}
          </p>
        </div>

        {/* Live 24-hour server-clock countdown (Reservation only) */}
        {!isSaleBill && effectiveStatus === 'Reserved' && remainingMs !== null && (
          <div
            role="status"
            aria-live="polite"
            className={`gsm-info-box mt-5 p-4 ${
              isUrgent
                ? 'border-rose-500 bg-rose-500/15 text-rose-950 dark:text-rose-100'
                : isReminder
                  ? 'border-amber-500 bg-amber-500/15 text-amber-950 dark:text-amber-100'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-[var(--gsm-ink)]'
            }`}
          >
            <p className="flex items-center gap-1.5 text-xs font-bold">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isUrgent
                ? 'Urgent: less than 1 hour remaining'
                : isReminder
                  ? 'Reminder: less than 2 hours remaining before expiry'
                  : 'Time remaining (synced with server clock)'}
            </p>
            <p className="font-mono mt-1 text-2xl font-extrabold tabular-nums">
              {formatCountdown(remainingMs)}
            </p>
            {bill.expiresAt && (
              <p className="mt-1 text-xs opacity-85">
                Expires at: {new Date(bill.expiresAt).toLocaleString('en-IN')}. Changing your device
                clock or refreshing will not reset this timer.
              </p>
            )}
          </div>
        )}

        {!isSaleBill && effectiveStatus === 'Expired' && (
          <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-950 dark:text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              This 24-hour reservation has expired. The phone has been unlocked and balance payment
              is stopped. What happens to the ₹500 on expiry is currently TBD (Open Question).
            </span>
          </div>
        )}

        {/* Interactive 4-step shop-visit flow (Reservation only) */}
        {!isSaleBill && effectiveStatus === 'Reserved' && (
          <div className="gsm-no-print mt-6 space-y-2">
            <div
              role="tablist"
              aria-label="Shop visit steps"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {SHOP_STEPS.map((step, idx) => {
                const active = activeStep === idx;
                return (
                  <button
                    key={step.label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveStep(idx)}
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                        : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                    }`}
                  >
                    {idx + 1}. {step.label}
                  </button>
                );
              })}
            </div>
            <p aria-live="polite" className="gsm-card-muted p-3 text-sm text-[var(--gsm-ink)]">
              {SHOP_STEPS[activeStep].detail}
            </p>
          </div>
        )}

        <dl className="mt-6 divide-y divide-[var(--gsm-border)] border-y border-[var(--gsm-border)] text-sm">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
            >
              <dt className="font-medium text-[var(--gsm-ink-muted)]">{label}</dt>
              <dd className="font-semibold text-[var(--gsm-ink)] sm:text-right">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
          {isSaleBill
            ? 'Test mode buyer sale bill — formal GST tax-invoice requirements are TBD (Open Question). Retain this bill for support or 24-hour return requests; IMEI, seller ID, and original purchase bill records stay restricted to authorised admin.'
            : 'Test mode bill — not a tax invoice. Cancelling within 24 hours deducts 30% (₹150) and refunds ₹350. What happens to the ₹500 when a reservation expires is TBD (Open Question).'}
        </p>

        {cancelError && (
          <p role="alert" className="mt-3 text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
            {cancelError}
          </p>
        )}

        {/* Cancel confirmation panel */}
        {!isSaleBill && confirmCancel && effectiveStatus === 'Reserved' && (
          <div className="gsm-no-print mt-4 space-y-3 rounded-xl border border-rose-500/45 bg-rose-500/10 p-4 text-sm text-[var(--gsm-ink)]">
            <p className="font-bold">Cancel this reservation?</p>
            <p className="text-xs leading-relaxed">
              Cancelling within 24 hours deducts <strong>30% (₹150)</strong> and initiates a refund
              of <strong>₹350</strong> (test mode). The phone will unlock immediately for other
              buyers.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => {
                  setCancelError('');
                  setCancelBusy(true);
                  void onCancelReservation(bill.billNo)
                    .then((err) => {
                      if (err) setCancelError(err);
                      else setConfirmCancel(false);
                    })
                    .finally(() => setCancelBusy(false));
                }}
                className="gsm-btn min-h-[40px] border border-[#b91c1c] bg-[#b91c1c] px-4 text-xs text-white"
              >
                {cancelBusy ? 'Cancelling...' : 'Yes, cancel & refund ₹350'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="gsm-btn gsm-btn-outline min-h-[40px] px-4 text-xs"
              >
                Keep reservation
              </button>
            </div>
          </div>
        )}

        <div className="gsm-no-print mt-6 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onOpenOrders}
            className="gsm-btn gsm-btn-outline"
          >
            My orders &amp; reservations
          </button>
          <button
            type="button"
            onClick={() => onCopyBillNo(bill.invoiceNo || bill.billNo)}
            className="gsm-btn gsm-btn-outline"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy bill number
          </button>
          <button type="button" onClick={handleDownload} className="gsm-btn gsm-btn-outline">
            <Download className="h-4 w-4" aria-hidden="true" />
            Download bill
          </button>
          <button type="button" onClick={() => window.print()} className="gsm-btn gsm-btn-secondary">
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print / Save PDF
          </button>
          {!isSaleBill && effectiveStatus === 'Reserved' && (
            <>
              <button
                type="button"
                onClick={() => onPayBalance(bill.phoneId)}
                className="gsm-btn gsm-btn-cta"
              >
                Pay balance ({formatInr(bill.balanceInr)})
              </button>
              {!confirmCancel && (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="gsm-btn gsm-btn-outline text-xs text-[#b91c1c] dark:text-[#fca5a5]"
                >
                  Cancel reservation (₹350 refund)
                </button>
              )}
            </>
          )}
        </div>
      </article>
    </div>
  );
}
