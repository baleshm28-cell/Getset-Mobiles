import crypto from 'node:crypto';
import { SAMPLE_PHONES } from '../src/data/samplePhones.ts';
import type {
  OrderTrackingStep,
  OwnershipCheckStatus,
  PaymentMethod,
  PhoneStatus,
  RefundMethod,
  RefundStatus,
  ReservationStatus,
} from '../src/types/navigation.ts';

export type PaymentMode = 'buy' | 'reserve' | 'balance';
export type PaymentEngineMode = 'razorpay_test' | 'server_test_simulator';
export type PaymentOutcomeStatus = 'pending' | 'paid' | 'failed';

export interface ReservationCustomerInfo {
  customerName: string;
  mobile: string;
  address: string;
}

export interface ServerPhoneRecord {
  id: number;
  name: string;
  priceInr: number;
  status: PhoneStatus;
  reservedByUid: string | null;
  reservationBillNo: string | null;
  reservationCustomer: ReservationCustomerInfo | null;
  reservedAt: number | null;
  reservationExpiresAt: number | null;
  pendingOrderId: string | null;
  pendingByUid: string | null;
  lockExpiresAt: number | null;
  imeiMasked?: string;
  imei2Masked?: string;
  ownershipStatus: OwnershipCheckStatus;
  listedAt: number;
  isSample: boolean;
  hidden?: boolean;
}

export interface ServerBillRecord {
  billKind?: 'reservation' | 'sale';
  billNo: string;
  invoiceNo?: string;
  paymentId?: string;
  dateLabel: string;
  customerName: string;
  mobile: string;
  address: string;
  paymentMethod: PaymentMethod;
  phoneId: number;
  phoneName: string;
  phonePriceInr: number;
  paidAmountInr: number;
  balanceInr: number;
  ownershipStatus?: OwnershipCheckStatus;
  ceirSummary?: string;
  status?: ReservationStatus;
  reservedAt?: number;
  expiresAt?: number;
  cancelledAt?: number;
  expiredAt?: number;
  completedAt?: number;
  cancellationFeeInr?: number;
  refundAmountInr?: number;
  refundStatus?: RefundStatus;
  refundMethod?: RefundMethod;
  shopName?: string;
  shopAddress: string;
  shopPhone?: string;
  shopHours?: string;
}

export interface ServerPaymentOrder {
  internalOrderId: string;
  providerOrderId: string;
  mode: PaymentMode;
  engineMode: PaymentEngineMode;
  phoneId: number;
  phoneName: string;
  userId: string;
  userEmail: string;
  paymentMethod: PaymentMethod;
  pinCode?: string;
  customerInfo?: ReservationCustomerInfo;
  serverPriceInr: number;
  amountInr: number;
  amountPaise: number;
  currency: 'INR';
  status: PaymentOutcomeStatus;
  paymentId?: string;
  invoiceNo?: string;
  createdAt: number;
  updatedAt: number;
  note: string;
  // Full-order delivery tracking (ONLY for mode === 'buy' | 'balance')
  trackingStep: OrderTrackingStep;
  orderCancelled?: boolean;
  // 24-hour reservation fields (ONLY for mode === 'reserve')
  reservationStatus?: ReservationStatus;
  reservedAt?: number;
  expiresAt?: number;
  cancelledAt?: number;
  expiredAt?: number;
  completedAt?: number;
  collectedByAdmin?: boolean;
  arrivedAtShop?: boolean;
  arrivedAt?: number;
  feeWaived?: boolean;
  feeWaiverReason?: string;
  removedByAdmin?: boolean;
  adminRemovalReason?: string;
  cancellationFeeInr?: number;
  refundAmountInr?: number;
  refundStatus?: RefundStatus;
  refundMethod?: RefundMethod;
  refundRefId?: string;
  refundedAt?: number;
  convertedOrderId?: string;
  bill?: ServerBillRecord;
}

export class PaymentServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const RESERVE_TOKEN_INR = 500;
export const RESERVATION_HOLD_MS = 24 * 60 * 60 * 1000; // 24 hours from successful payment
export const RESERVATION_REMINDER_MS = 2 * 60 * 60 * 1000; // 2-hour expiry reminder window
export const RESERVATION_URGENT_MS = 60 * 60 * 1000; // Highlight when < 1 hour remains
export const RESERVATION_CANCEL_FEE_PCT = 30;
export const RESERVATION_CANCEL_FEE_INR = 150; // 30% of ₹500
export const RESERVATION_REFUND_INR = 350; // 70% of ₹500
export const SHOP_ADDRESS_TBD =
  'TBD (real shop address and opening hours will be published before launch)';

const LOCK_TTL_MS = 10 * 60 * 1000; // 10-minute temporary checkout lock
const MAX_ACTIVE_LOCKS_PER_USER = 2; // Prevent single-user inventory lock DoS
const RAZORPAY_ORDERS_ENDPOINT = 'https://api.razorpay.com/v1/orders';

/**
 * Validates a 15-digit IMEI via the Luhn algorithm and returns ONLY a masked form.
 * Full IMEI values are never stored or exposed anywhere.
 */
export function validateAndMaskImei(rawImei: string): {
  valid: boolean;
  imeiMasked: string;
  reason?: string;
} {
  const digits = String(rawImei ?? '').replace(/\D/g, '');
  if (!/^\d{15}$/.test(digits)) {
    return {
      valid: false,
      imeiMasked: '',
      reason: 'IMEI must be exactly 15 digits.',
    };
  }
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(digits[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  if (sum % 10 !== 0) {
    return {
      valid: false,
      imeiMasked: '',
      reason: 'IMEI check digit is invalid. Double-check by dialing *#06#.',
    };
  }
  return {
    valid: true,
    imeiMasked: `${digits.slice(0, 6)}*****${digits.slice(11)}`,
  };
}

export interface PaymentShopMeta {
  shopName: string;
  fullAddress: string;
  phone: string;
  hours: string;
}

export interface PaymentEngineOptions {
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  fetchImpl?: typeof fetch;
  nowFn?: () => number;
  getShopProfile?: () => PaymentShopMeta;
  beforeListPhone?: (input: {
    phoneId: number;
    name?: string;
    imei?: string;
    imei2?: string;
    submissionId?: string;
    ownershipStatus?: OwnershipCheckStatus;
    status?: PhoneStatus;
    isNewPhone?: boolean;
    existingStatus?: PhoneStatus;
  }) => void;
}

export function createPaymentEngine(options: PaymentEngineOptions = {}) {
  const keyId = (options.razorpayKeyId ?? process.env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (options.razorpayKeySecret ?? process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  const hasRazorpayKeys = keyId.length > 0 && keySecret.length > 0;
  const engineMode: PaymentEngineMode = hasRazorpayKeys
    ? 'razorpay_test'
    : 'server_test_simulator';

  const hmacSecret = hasRazorpayKeys
    ? keySecret
    : crypto.randomBytes(32).toString('hex');

  const fetchFn = options.fetchImpl ?? fetch;
  const nowFn = options.nowFn ?? Date.now;

  const catalog = new Map<number, ServerPhoneRecord>();
  const orders = new Map<string, ServerPaymentOrder>();
  let orderSeq = 2000;
  let billSeq = 1000;
  let invoiceSeq = 5000;

  function seedCatalog(): void {
    catalog.clear();
    orders.clear();
    orderSeq = 2000;
    billSeq = 1000;
    invoiceSeq = 5000;
    for (const phone of SAMPLE_PHONES) {
      catalog.set(phone.id, {
        id: phone.id,
        name: phone.name,
        priceInr: phone.priceInr,
        status: phone.status,
        reservedByUid: null,
        reservationBillNo: null,
        reservationCustomer: null,
        reservedAt: null,
        reservationExpiresAt: null,
        pendingOrderId: null,
        pendingByUid: null,
        lockExpiresAt: null,
        imeiMasked: phone.imeiMasked,
        ownershipStatus: phone.ownershipStatus ?? 'Pending check',
        listedAt: nowFn(),
        isSample: true,
      });
    }
  }

  seedCatalog();

  function sweepExpiredLocksAndReservations(now = nowFn()): void {
    // 1. Release temporary unpaid checkout locks
    for (const phone of catalog.values()) {
      if (phone.pendingOrderId && phone.lockExpiresAt !== null && now > phone.lockExpiresAt) {
        const pendingOrder = orders.get(phone.pendingOrderId);
        if (pendingOrder && pendingOrder.status === 'pending') {
          pendingOrder.status = 'failed';
          pendingOrder.updatedAt = now;
          pendingOrder.note = 'Payment window expired; phone lock released automatically.';
        }
        phone.pendingOrderId = null;
        phone.pendingByUid = null;
        phone.lockExpiresAt = null;
      }
    }

    // 2. Expire 24-hour reservations whose server deadline has passed
    for (const order of orders.values()) {
      if (
        order.mode === 'reserve' &&
        order.status === 'paid' &&
        order.reservationStatus === 'Reserved' &&
        order.expiresAt !== undefined &&
        now >= order.expiresAt
      ) {
        order.reservationStatus = 'Expired';
        order.expiredAt = now;
        order.updatedAt = now;
        order.refundStatus = 'tbd';
        order.note =
          '24-hour reservation expired. Phone unlocked and balance payment stopped. Handling of the ₹500 on expiry is TBD.';
        if (order.bill) {
          order.bill.status = 'Expired';
          order.bill.expiredAt = now;
          order.bill.refundStatus = 'tbd';
        }

        const phone = catalog.get(order.phoneId);
        if (
          phone &&
          phone.reservationBillNo === order.internalOrderId &&
          phone.status === 'Reserved'
        ) {
          phone.status = 'Available';
          phone.reservedByUid = null;
          phone.reservationBillNo = null;
          phone.reservationCustomer = null;
          phone.reservedAt = null;
          phone.reservationExpiresAt = null;
        }
      }
    }
  }

  function signPayload(providerOrderId: string, paymentId: string): string {
    return crypto
      .createHmac('sha256', hmacSecret)
      .update(`${providerOrderId}|${paymentId}`)
      .digest('hex');
  }

  function verifySignatureConstantTime(
    providerOrderId: string,
    paymentId: string,
    providedSignature: string,
  ): boolean {
    if (typeof providedSignature !== 'string' || !/^[a-f0-9]{64}$/i.test(providedSignature)) {
      return false;
    }
    const expectedHex = signPayload(providerOrderId, paymentId);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(providedSignature.toLowerCase(), 'hex');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  }

  function releasePhonePendingLock(phone: ServerPhoneRecord, orderId: string): void {
    if (phone.pendingOrderId === orderId) {
      phone.pendingOrderId = null;
      phone.pendingByUid = null;
      phone.lockExpiresAt = null;
    }
  }

  function clearPhoneReservation(phone: ServerPhoneRecord): void {
    phone.reservedByUid = null;
    phone.reservationBillNo = null;
    phone.reservationCustomer = null;
    phone.reservedAt = null;
    phone.reservationExpiresAt = null;
  }

  function getConfig() {
    return {
      mode: engineMode,
      razorpayConfigured: hasRazorpayKeys,
      testModeOnly: true,
      keyId: hasRazorpayKeys ? keyId : null,
      lockTtlSeconds: LOCK_TTL_MS / 1000,
      reservationHoldSeconds: RESERVATION_HOLD_MS / 1000,
      reservationTokenInr: RESERVE_TOKEN_INR,
      cancellationFeePct: RESERVATION_CANCEL_FEE_PCT,
      cancellationFeeInr: RESERVATION_CANCEL_FEE_INR,
      cancellationRefundInr: RESERVATION_REFUND_INR,
      serverNow: nowFn(),
    };
  }

  function getCatalogState(viewerUid: string | null, isAdmin = false) {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);
    const out: Record<
      number,
      {
        status: PhoneStatus;
        priceInr: number;
        isPendingPayment: boolean;
        lockedByMe: boolean;
        reservedByMe: boolean;
        lockExpiresAt: number | null;
        reservationBillNo: string | null;
        reservedAt: number | null;
        reservationExpiresAt: number | null;
        imeiMasked?: string;
        imei2Masked?: string;
        ownershipStatus: OwnershipCheckStatus;
        hidden?: boolean;
      }
    > = {};

    for (const phone of catalog.values()) {
      const reservedByMe = Boolean(viewerUid && phone.reservedByUid === viewerUid);
      out[phone.id] = {
        status: phone.status,
        priceInr: phone.priceInr,
        isPendingPayment: Boolean(phone.pendingOrderId),
        lockedByMe: Boolean(viewerUid && phone.pendingByUid === viewerUid),
        reservedByMe,
        lockExpiresAt: phone.pendingOrderId ? phone.lockExpiresAt : null,
        reservationBillNo: reservedByMe ? phone.reservationBillNo : null,
        reservedAt: reservedByMe ? phone.reservedAt : null,
        reservationExpiresAt: reservedByMe ? phone.reservationExpiresAt : null,
        ...(isAdmin && phone.imeiMasked ? { imeiMasked: phone.imeiMasked } : {}),
        ...(isAdmin && phone.imei2Masked ? { imei2Masked: phone.imei2Masked } : {}),
        ownershipStatus: phone.ownershipStatus,
        ...(phone.hidden ? { hidden: true } : {}),
      };
    }
    return out;
  }

  function getServerNow(): number {
    return nowFn();
  }

  function syncAdminPhone(input: {
    phoneId: number;
    name?: string;
    priceInr: number;
    status?: PhoneStatus;
    imei?: string;
    imei2?: string;
    submissionId?: string;
    ownershipStatus?: OwnershipCheckStatus;
    hidden?: boolean;
  }) {
    if (!Number.isInteger(input.phoneId) || input.phoneId <= 0) {
      throw new PaymentServiceError(400, 'invalid_phone', 'Invalid phone ID.');
    }
    if (!Number.isFinite(input.priceInr) || input.priceInr < 100 || input.priceInr > 500000) {
      throw new PaymentServiceError(400, 'invalid_price', 'Price must be between ₹100 and ₹5,00,000.');
    }

    let imeiMasked: string | undefined;
    let imei2Masked: string | undefined;
    if (input.imei && input.imei.trim().length > 0) {
      const check = validateAndMaskImei(input.imei);
      if (!check.valid) {
        throw new PaymentServiceError(400, 'invalid_imei', check.reason || 'Invalid IMEI.');
      }
      imeiMasked = check.imeiMasked;
    }
    if (input.imei2 && input.imei2.trim().length > 0) {
      const check2 = validateAndMaskImei(input.imei2);
      if (!check2.valid) {
        throw new PaymentServiceError(400, 'invalid_imei', check2.reason || 'Invalid IMEI 2.');
      }
      if (input.imei && input.imei.replace(/\D/g, '') === input.imei2.replace(/\D/g, '')) {
        throw new PaymentServiceError(400, 'duplicate_imei', 'IMEI 1 and IMEI 2 cannot be the same number.');
      }
      imei2Masked = check2.imeiMasked;
    }

    const existingBeforeHook = catalog.get(input.phoneId);
    if (options.beforeListPhone) {
      options.beforeListPhone({
        phoneId: input.phoneId,
        name: input.name,
        imei: input.imei,
        imei2: input.imei2,
        submissionId: input.submissionId,
        ownershipStatus: input.ownershipStatus,
        status: input.status,
        isNewPhone: !existingBeforeHook,
        existingStatus: existingBeforeHook?.status,
      });
    }

    const existing = catalog.get(input.phoneId);
    if (!existing) {
      const created: ServerPhoneRecord = {
        id: input.phoneId,
        name: (input.name ?? `Phone #${input.phoneId}`).trim().slice(0, 120),
        priceInr: Math.round(input.priceInr),
        status: input.status ?? 'Available',
        reservedByUid: null,
        reservationBillNo: null,
        reservationCustomer: null,
        reservedAt: null,
        reservationExpiresAt: null,
        pendingOrderId: null,
        pendingByUid: null,
        lockExpiresAt: null,
        imeiMasked,
        imei2Masked,
        ownershipStatus: input.ownershipStatus ?? (imeiMasked ? 'Verified' : 'Pending check'),
        listedAt: nowFn(),
        isSample: false,
        hidden: Boolean(input.hidden),
      };
      catalog.set(input.phoneId, created);
      return created;
    }

    existing.priceInr = Math.round(input.priceInr);
    if (input.name) existing.name = input.name.trim().slice(0, 120);
    if (input.status && !existing.pendingOrderId) {
      existing.status = input.status;
    }
    if (imeiMasked) {
      existing.imeiMasked = imeiMasked;
    }
    if (imei2Masked) {
      existing.imei2Masked = imei2Masked;
    }
    if (input.ownershipStatus) {
      existing.ownershipStatus = input.ownershipStatus;
    }
    if (typeof input.hidden === 'boolean') {
      existing.hidden = input.hidden;
    }
    return existing;
  }

  async function createOrder(params: {
    userId: string;
    userEmail: string;
    phoneId: number;
    mode: PaymentMode;
    paymentMethod: PaymentMethod;
    pinCode?: string;
    customerInfo?: ReservationCustomerInfo;
    reservationTermsAccepted?: boolean;
  }): Promise<{
    order: ServerPaymentOrder;
    keyId: string | null;
    simulatorTokenHint: string | null;
    serverNow: number;
  }> {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    if (!Number.isInteger(params.phoneId) || params.phoneId <= 0) {
      throw new PaymentServiceError(400, 'invalid_phone', 'Select a valid phone.');
    }
    if (!['buy', 'reserve', 'balance'].includes(params.mode)) {
      throw new PaymentServiceError(400, 'invalid_mode', 'Invalid payment mode.');
    }
    if (!['UPI', 'Card'].includes(params.paymentMethod)) {
      throw new PaymentServiceError(400, 'invalid_method', 'Payment method must be UPI or Card.');
    }

    const cleanPin = params.pinCode?.trim() ?? '';
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      throw new PaymentServiceError(400, 'invalid_pin', 'PIN code must be 6 digits.');
    }

    let cleanCustomer: ReservationCustomerInfo | undefined;
    if (params.mode === 'reserve') {
      if (params.reservationTermsAccepted === false) {
        throw new PaymentServiceError(
          400,
          'terms_required',
          'Please agree to the 24-hour reservation and cancellation rules before paying ₹500.',
        );
      }
      const name = params.customerInfo?.customerName?.trim() ?? '';
      const mobile = (params.customerInfo?.mobile ?? '').replace(/\D/g, '');
      const address = params.customerInfo?.address?.trim() ?? '';
      if (name.length < 2 || name.length > 100) {
        throw new PaymentServiceError(400, 'invalid_name', 'Enter a valid full name.');
      }
      if (!/^\d{10}$/.test(mobile)) {
        throw new PaymentServiceError(400, 'invalid_mobile', 'Enter a valid 10-digit mobile number.');
      }
      if (address.length < 5 || address.length > 400) {
        throw new PaymentServiceError(400, 'invalid_address', 'Enter a valid address.');
      }
      cleanCustomer = { customerName: name, mobile, address };
    } else if (params.customerInfo) {
      const name = params.customerInfo.customerName?.trim() ?? '';
      const mobile = (params.customerInfo.mobile ?? '').replace(/\D/g, '');
      const address = params.customerInfo.address?.trim() ?? '';
      if (name.length < 2 || name.length > 100) {
        throw new PaymentServiceError(400, 'invalid_name', 'Enter a valid full name.');
      }
      if (!/^\d{10}$/.test(mobile)) {
        throw new PaymentServiceError(400, 'invalid_mobile', 'Enter a valid 10-digit mobile number.');
      }
      if (address.length < 5 || address.length > 400) {
        throw new PaymentServiceError(400, 'invalid_address', 'Enter a valid delivery address.');
      }
      cleanCustomer = { customerName: name, mobile, address };
    }

    const phone = catalog.get(params.phoneId);
    if (!phone) {
      throw new PaymentServiceError(404, 'phone_not_found', 'Phone not found on server catalog.');
    }

    if (phone.pendingOrderId) {
      throw new PaymentServiceError(
        409,
        'phone_locked',
        'Another checkout is already in progress for this phone. Please wait or pick another phone.',
      );
    }

    let userActiveLocks = 0;
    for (const p of catalog.values()) {
      if (p.pendingOrderId && p.pendingByUid === params.userId) {
        userActiveLocks += 1;
      }
    }
    if (userActiveLocks >= MAX_ACTIVE_LOCKS_PER_USER) {
      throw new PaymentServiceError(
        429,
        'too_many_active_locks',
        `You already have ${MAX_ACTIVE_LOCKS_PER_USER} active checkout locks. Complete or cancel an existing checkout before locking another phone.`,
      );
    }

    if (params.mode === 'balance') {
      if (phone.status !== 'Reserved') {
        throw new PaymentServiceError(
          409,
          'reservation_expired',
          'This reservation is no longer active (it may have expired or been cancelled).',
        );
      }
      if (phone.reservedByUid !== params.userId) {
        throw new PaymentServiceError(
          403,
          'not_reservation_owner',
          'Only the buyer who reserved this phone can pay the remaining balance.',
        );
      }
      if (phone.reservationExpiresAt !== null && now >= phone.reservationExpiresAt) {
        sweepExpiredLocksAndReservations(now);
        throw new PaymentServiceError(
          409,
          'reservation_expired',
          'Your 24-hour reservation has expired. The phone is now unlocked and balance payment is stopped.',
        );
      }
    } else if (phone.status !== 'Available') {
      throw new PaymentServiceError(
        409,
        'already_taken',
        `This phone is already ${phone.status} and cannot be booked twice.`,
      );
    }

    // ---- Server-Side Price Calculation ----
    const serverPriceInr = phone.priceInr;
    const amountInr =
      params.mode === 'reserve'
        ? RESERVE_TOKEN_INR
        : params.mode === 'balance'
          ? Math.max(0, serverPriceInr - RESERVE_TOKEN_INR)
          : serverPriceInr;
    const amountPaise = Math.round(amountInr * 100);

    orderSeq += 1;
    const internalOrderId =
      params.mode === 'reserve' ? `GSM-R${++billSeq}` : `GSM-O${orderSeq}`;
    phone.pendingOrderId = internalOrderId;
    phone.pendingByUid = params.userId;
    phone.lockExpiresAt = now + LOCK_TTL_MS;

    let providerOrderId = `sim_order_${crypto.randomBytes(6).toString('hex')}`;

    try {
      if (hasRazorpayKeys) {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const response = await fetchFn(RAZORPAY_ORDERS_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: internalOrderId,
            notes: {
              phoneId: String(phone.id),
              mode: params.mode,
              userId: params.userId,
            },
          }),
        });

        if (!response.ok) {
          throw new PaymentServiceError(
            502,
            'gateway_error',
            'Razorpay test order could not be created right now.',
          );
        }

        const data = (await response.json()) as { id?: unknown };
        if (typeof data.id !== 'string' || !data.id.startsWith('order_')) {
          throw new PaymentServiceError(
            502,
            'gateway_invalid_response',
            'Razorpay returned an unexpected order response.',
          );
        }
        providerOrderId = data.id;
      }
    } catch (err) {
      releasePhonePendingLock(phone, internalOrderId);
      throw err;
    }

    const order: ServerPaymentOrder = {
      internalOrderId,
      providerOrderId,
      mode: params.mode,
      engineMode,
      phoneId: phone.id,
      phoneName: phone.name,
      userId: params.userId,
      userEmail: params.userEmail,
      paymentMethod: params.paymentMethod,
      pinCode: cleanPin || undefined,
      customerInfo: cleanCustomer,
      serverPriceInr,
      amountInr,
      amountPaise,
      currency: 'INR',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      trackingStep: 0,
      note: 'Awaiting server-side payment verification. Order is not confirmed yet.',
    };

    orders.set(internalOrderId, order);

    return {
      order,
      keyId: hasRazorpayKeys ? keyId : null,
      simulatorTokenHint: hasRazorpayKeys ? null : providerOrderId,
      serverNow: now,
    };
  }

  function createSimulatedSignedPayment(userId: string, internalOrderId: string) {
    if (hasRazorpayKeys) {
      throw new PaymentServiceError(
        403,
        'simulator_disabled',
        'Simulator signing is disabled while Razorpay keys are configured.',
      );
    }
    const order = orders.get(internalOrderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Order not found.');
    }
    if (order.userId !== userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You do not own this order.');
    }
    if (order.status !== 'pending') {
      throw new PaymentServiceError(409, 'order_not_pending', `Order is already ${order.status}.`);
    }
    const paymentId = `sim_pay_${crypto.randomBytes(6).toString('hex')}`;
    const signature = signPayload(order.providerOrderId, paymentId);
    return {
      razorpayOrderId: order.providerOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
    };
  }

  function verifyPayment(params: {
    userId: string;
    internalOrderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): ServerPaymentOrder {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const order = orders.get(params.internalOrderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Payment order not found.');
    }
    if (order.userId !== params.userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You cannot verify another buyer’s order.');
    }
    if (order.status === 'paid') {
      return order;
    }
    if (order.status === 'failed') {
      throw new PaymentServiceError(
        409,
        'order_failed',
        'This payment already failed and the phone lock was released.',
      );
    }

    const phone = catalog.get(order.phoneId);
    if (!phone) {
      throw new PaymentServiceError(404, 'phone_not_found', 'Phone record missing.');
    }

    if (
      params.razorpayOrderId !== order.providerOrderId ||
      typeof params.razorpayPaymentId !== 'string' ||
      params.razorpayPaymentId.trim().length < 6
    ) {
      order.status = 'failed';
      order.updatedAt = now;
      order.note = 'Verification rejected: order/payment ID mismatch. Lock released.';
      releasePhonePendingLock(phone, order.internalOrderId);
      throw new PaymentServiceError(400, 'verification_mismatch', 'Payment verification failed. Phone released.');
    }

    const signatureOk = verifySignatureConstantTime(
      order.providerOrderId,
      params.razorpayPaymentId,
      params.razorpaySignature,
    );

    if (!signatureOk) {
      order.status = 'failed';
      order.updatedAt = now;
      order.note = 'Verification rejected: invalid payment signature. Phone lock released.';
      releasePhonePendingLock(phone, order.internalOrderId);
      throw new PaymentServiceError(
        400,
        'invalid_signature',
        'Payment signature did not match. Order was NOT confirmed and the phone lock was released.',
      );
    }

    if (phone.pendingOrderId !== order.internalOrderId) {
      order.status = 'failed';
      order.updatedAt = now;
      order.note = 'Verification rejected: lock expired or held by another session.';
      throw new PaymentServiceError(
        409,
        'lock_lost',
        'Your reservation lock expired before verification completed.',
      );
    }

    const dateLabel = new Date(now).toLocaleDateString('en-IN');
    order.status = 'paid';
    order.paymentId = params.razorpayPaymentId;
    order.updatedAt = now;

    releasePhonePendingLock(phone, order.internalOrderId);

    const shopMeta = options.getShopProfile?.();
    const resolvedShopName = shopMeta?.shopName || 'GetSetMobiles';
    const resolvedShopAddress = shopMeta?.fullAddress || SHOP_ADDRESS_TBD;
    const resolvedShopPhone = shopMeta?.phone || '';
    const resolvedShopHours = shopMeta?.hours || '';

    if (order.mode === 'reserve') {
      const expiresAt = now + RESERVATION_HOLD_MS;
      phone.status = 'Reserved';
      phone.reservedByUid = order.userId;
      phone.reservationBillNo = order.internalOrderId;
      phone.reservationCustomer = order.customerInfo ?? null;
      phone.reservedAt = now;
      phone.reservationExpiresAt = expiresAt;

      order.reservationStatus = 'Reserved';
      order.reservedAt = now;
      order.expiresAt = expiresAt;
      order.refundStatus = 'none';
      order.note =
        'Verified server-side (test mode). Reserved for 24 hours from payment. Cancel within 24h deducts 30% (₹150) and refunds ₹350.';
      order.bill = {
        billKind: 'reservation',
        billNo: order.internalOrderId,
        paymentId: params.razorpayPaymentId,
        dateLabel,
        customerName: order.customerInfo?.customerName ?? 'Buyer',
        mobile: order.customerInfo?.mobile ?? '',
        address: order.customerInfo?.address ?? '',
        paymentMethod: order.paymentMethod,
        phoneId: phone.id,
        phoneName: phone.name,
        phonePriceInr: order.serverPriceInr,
        paidAmountInr: RESERVE_TOKEN_INR,
        balanceInr: Math.max(0, order.serverPriceInr - RESERVE_TOKEN_INR),
        ownershipStatus: phone.ownershipStatus,
        status: 'Reserved',
        reservedAt: now,
        expiresAt,
        refundStatus: 'none',
        shopName: resolvedShopName,
        shopAddress: resolvedShopAddress,
        shopPhone: resolvedShopPhone,
        shopHours: resolvedShopHours,
      };
    } else if (order.mode === 'balance') {
      const priorCustomer = phone.reservationCustomer;
      const priorBillNo = phone.reservationBillNo ?? order.internalOrderId;
      const priorReservation = phone.reservationBillNo
        ? orders.get(phone.reservationBillNo)
        : undefined;

      if (priorReservation) {
        priorReservation.reservationStatus = 'Completed';
        priorReservation.completedAt = now;
        priorReservation.convertedOrderId = order.internalOrderId;
        priorReservation.updatedAt = now;
        priorReservation.note =
          'Balance paid and converted to full order. Reservation timer stopped.';
        if (priorReservation.bill) {
          priorReservation.bill.status = 'Completed';
          priorReservation.bill.completedAt = now;
          priorReservation.bill.balanceInr = 0;
          priorReservation.bill.paidAmountInr = order.serverPriceInr;
        }
      }

      clearPhoneReservation(phone);
      phone.status = 'Sold';
      order.invoiceNo = `GSM-INV${++invoiceSeq}`;
      order.trackingStep = 0;
      order.note = order.pinCode
        ? `Balance verified server-side (test mode) for PIN ${order.pinCode}. Order confirmed — tracking started.`
        : 'Balance verified server-side (test mode). Order confirmed — ready for shop pickup or delivery.';
      order.bill = {
        billKind: 'sale',
        billNo: order.invoiceNo || priorBillNo,
        invoiceNo: order.invoiceNo,
        paymentId: params.razorpayPaymentId,
        dateLabel,
        customerName: priorCustomer?.customerName ?? (order.userEmail || 'Verified Buyer'),
        mobile: priorCustomer?.mobile ?? 'On file',
        address:
          priorCustomer?.address ??
          (order.pinCode ? `Delivery PIN ${order.pinCode}` : 'Shop pickup / delivery'),
        paymentMethod: order.paymentMethod,
        phoneId: phone.id,
        phoneName: phone.name,
        phonePriceInr: order.serverPriceInr,
        paidAmountInr: order.serverPriceInr,
        balanceInr: 0,
        ownershipStatus: phone.ownershipStatus,
        ceirSummary:
          phone.ownershipStatus === 'Verified'
            ? 'Verified CEIR, bill, ID & physical check passed'
            : 'Pre-launch record (check admin inspection notes)',
        status: 'Completed',
        completedAt: now,
        refundStatus: 'not_applicable',
        shopName: resolvedShopName,
        shopAddress: resolvedShopAddress,
        shopPhone: resolvedShopPhone,
        shopHours: resolvedShopHours,
      };
    } else {
      phone.status = 'Sold';
      order.invoiceNo = `GSM-INV${++invoiceSeq}`;
      order.trackingStep = 0;
      order.note = order.pinCode
        ? `Payment verified server-side (test mode) for PIN ${order.pinCode}. Order confirmed — tracking started.`
        : 'Payment verified server-side (test mode). Order confirmed.';
      order.bill = {
        billKind: 'sale',
        billNo: order.invoiceNo,
        invoiceNo: order.invoiceNo,
        paymentId: params.razorpayPaymentId,
        dateLabel,
        customerName:
          order.customerInfo?.customerName?.trim() || order.userEmail || 'Verified Buyer',
        mobile: order.customerInfo?.mobile?.trim() || 'On file',
        address:
          order.customerInfo?.address?.trim() ||
          (order.pinCode ? `Delivery PIN ${order.pinCode}` : 'Shop pickup / delivery'),
        paymentMethod: order.paymentMethod,
        phoneId: phone.id,
        phoneName: phone.name,
        phonePriceInr: order.serverPriceInr,
        paidAmountInr: order.serverPriceInr,
        balanceInr: 0,
        ownershipStatus: phone.ownershipStatus,
        ceirSummary:
          phone.ownershipStatus === 'Verified'
            ? 'Verified CEIR, bill, ID & physical check passed'
            : 'Pre-launch record (check admin inspection notes)',
        status: 'Completed',
        completedAt: now,
        refundStatus: 'not_applicable',
        shopName: resolvedShopName,
        shopAddress: resolvedShopAddress,
        shopPhone: resolvedShopPhone,
        shopHours: resolvedShopHours,
      };
    }

    return order;
  }

  /**
   * Cancels an active reservation within 24 hours on the server:
   * - Deducts 30% (₹150) cancellation fee
   * - Refunds ₹350 (test-mode refund reference generated server-side)
   * - Unlocks phone back to Available and updates bill
   */
  function cancelReservation(userId: string, reservationId: string): {
    reservation: ServerPaymentOrder;
    serverNow: number;
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.userId !== userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You can only cancel your own reservation.');
    }
    if (reservation.status !== 'paid') {
      throw new PaymentServiceError(409, 'not_paid', 'Only paid reservations can be cancelled.');
    }
    if (reservation.reservationStatus === 'Expired') {
      throw new PaymentServiceError(
        409,
        'reservation_expired',
        'This reservation has already expired and cannot be cancelled. Expiry fee handling is TBD.',
      );
    }
    if (reservation.reservationStatus !== 'Reserved') {
      throw new PaymentServiceError(
        409,
        'cannot_cancel',
        `Reservation is already ${reservation.reservationStatus}.`,
      );
    }
    if (reservation.expiresAt !== undefined && now >= reservation.expiresAt) {
      sweepExpiredLocksAndReservations(now);
      throw new PaymentServiceError(
        409,
        'reservation_expired',
        'The 24-hour reservation window has passed. This reservation is now Expired.',
      );
    }

    reservation.reservationStatus = 'Cancelled';
    reservation.cancelledAt = now;
    reservation.updatedAt = now;
    reservation.cancellationFeeInr = RESERVATION_CANCEL_FEE_INR;
    reservation.refundAmountInr = RESERVATION_REFUND_INR;
    reservation.refundStatus = 'processing';
    reservation.refundRefId = hasRazorpayKeys
      ? `rfnd_pending_${crypto.randomBytes(5).toString('hex')}`
      : `sim_rfnd_${crypto.randomBytes(5).toString('hex')}`;
    reservation.note = `Cancelled within 24 hours. 30% fee (${RESERVATION_CANCEL_FEE_INR}) deducted; refund of ₹${RESERVATION_REFUND_INR} initiated (test mode).`;

    if (reservation.bill) {
      reservation.bill.status = 'Cancelled';
      reservation.bill.cancelledAt = now;
      reservation.bill.cancellationFeeInr = RESERVATION_CANCEL_FEE_INR;
      reservation.bill.refundAmountInr = RESERVATION_REFUND_INR;
      reservation.bill.refundStatus = 'processing';
    }

    const phone = catalog.get(reservation.phoneId);
    if (phone && phone.reservationBillNo === reservation.internalOrderId) {
      clearPhoneReservation(phone);
      phone.status = 'Available';
    }

    return { reservation, serverNow: now };
  }

  /**
   * Admin marks an active reservation as collected at the shop.
   * Stops the timer, sets reservation status to Completed, and phone status to Sold.
   */
  function markReservationCollected(reservationId: string): {
    reservation: ServerPaymentOrder;
    serverNow: number;
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.reservationStatus !== 'Reserved') {
      throw new PaymentServiceError(
        409,
        'not_active',
        `Cannot mark collected — reservation is ${reservation.reservationStatus}.`,
      );
    }

    reservation.reservationStatus = 'Completed';
    reservation.collectedByAdmin = true;
    reservation.completedAt = now;
    reservation.updatedAt = now;
    reservation.refundStatus = 'not_applicable';
    reservation.note = 'Marked collected by admin at shop. Timer stopped.';
    if (reservation.bill) {
      reservation.bill.status = 'Completed';
      reservation.bill.completedAt = now;
      reservation.bill.balanceInr = 0;
      reservation.bill.paidAmountInr = reservation.serverPriceInr;
      reservation.bill.refundStatus = 'not_applicable';
    }

    const phone = catalog.get(reservation.phoneId);
    if (phone && phone.reservationBillNo === reservation.internalOrderId) {
      clearPhoneReservation(phone);
      phone.status = 'Sold';
    }

    return { reservation, serverNow: now };
  }

  /**
   * Cancels a full paid order strictly BEFORE shipping (trackingStep === 0).
   * Unlocks phone back to Available and opens refund status ('processing'; exact fee/SLA TBD).
   */
  function cancelOrder(
    userId: string,
    orderId: string,
    cancelOpts?: { isAdmin?: boolean; reason?: string },
  ): { order: ServerPaymentOrder; serverNow: number } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const order = orders.get(orderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Order not found.');
    }
    if (!cancelOpts?.isAdmin && order.userId !== userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You can only cancel your own order.');
    }
    if (order.mode === 'reserve') {
      throw new PaymentServiceError(
        409,
        'use_reservation_cancel',
        'Reservations use the reservation cancellation flow.',
      );
    }
    if (order.status !== 'paid') {
      throw new PaymentServiceError(409, 'order_not_paid', 'Only confirmed paid orders can be cancelled.');
    }
    if (order.orderCancelled) {
      throw new PaymentServiceError(409, 'already_cancelled', 'Order is already cancelled.');
    }
    if (order.trackingStep >= 1) {
      throw new PaymentServiceError(
        409,
        'already_shipped',
        'Orders cannot be cancelled after shipping has started. Contact 24x7 support or use the 24-hour return flow after delivery.',
      );
    }

    const reasonText = String(cancelOpts?.reason ?? '').trim().slice(0, 200);
    order.orderCancelled = true;
    order.cancelledAt = now;
    order.updatedAt = now;
    order.refundAmountInr = order.amountInr;
    order.refundStatus = 'processing';
    order.refundRefId = hasRazorpayKeys
      ? `rfnd_ord_${crypto.randomBytes(5).toString('hex')}`
      : `sim_ord_rfnd_${crypto.randomBytes(5).toString('hex')}`;
    order.note = reasonText
      ? `Cancelled before shipping (${cancelOpts?.isAdmin ? 'by admin' : 'by buyer'}): ${reasonText}. Refund handling/timeline is TBD (test mode).`
      : `Cancelled before shipping (${cancelOpts?.isAdmin ? 'by admin' : 'by buyer'}). Phone unlocked; refund handling/timeline is TBD (test mode).`;

    if (order.bill) {
      order.bill.status = 'Cancelled';
      order.bill.cancelledAt = now;
      order.bill.refundAmountInr = order.amountInr;
      order.bill.refundStatus = 'processing';
    }

    const phone = catalog.get(order.phoneId);
    if (phone && phone.status === 'Sold') {
      clearPhoneReservation(phone);
      phone.status = 'Available';
    }

    return { order, serverNow: now };
  }

  /**
   * Admin marks that the reserved buyer has arrived at the physical shop.
   */
  function markReservationArrived(reservationId: string): {
    reservation: ServerPaymentOrder;
    serverNow: number;
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.reservationStatus !== 'Reserved') {
      throw new PaymentServiceError(
        409,
        'not_active',
        `Cannot mark arrived — reservation is ${reservation.reservationStatus}.`,
      );
    }

    reservation.arrivedAtShop = true;
    reservation.arrivedAt = now;
    reservation.updatedAt = now;
    reservation.note = 'Customer marked arrived at GetSetMobiles shop. Owner can optionally waive the 30% deduction if cancelled.';
    return { reservation, serverNow: now };
  }

  /**
   * Owner manually waives the 30% (₹150) cancellation deduction after customer arrival,
   * recording a mandatory reason and setting refundable amount to ₹500 (never after refund is issued).
   */
  function waiveReservationDeduction(
    reservationId: string,
    reason: string,
  ): {
    reservation: ServerPaymentOrder;
    serverNow: number;
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const cleanReason = String(reason ?? '').trim().slice(0, 300);
    if (cleanReason.length < 3) {
      throw new PaymentServiceError(
        400,
        'reason_required',
        'Please record a brief reason (at least 3 characters) for waiving the ₹150 deduction.',
      );
    }

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.refundStatus === 'refunded') {
      throw new PaymentServiceError(
        409,
        'already_refunded',
        'Refund has already been recorded and cannot be altered.',
      );
    }
    if (!reservation.arrivedAtShop && reservation.reservationStatus === 'Reserved') {
      throw new PaymentServiceError(
        409,
        'customer_not_arrived',
        'Mark the customer as arrived at the shop before waiving the ₹150 service deduction.',
      );
    }
    if (reservation.reservationStatus === 'Completed') {
      throw new PaymentServiceError(
        409,
        'already_completed',
        'Completed reservations do not have a cancellation deduction to waive.',
      );
    }

    reservation.feeWaived = true;
    reservation.feeWaiverReason = cleanReason;
    reservation.cancellationFeeInr = 0;
    reservation.refundAmountInr = RESERVE_TOKEN_INR;
    if (reservation.reservationStatus === 'Cancelled') {
      reservation.refundStatus = 'processing';
    }
    reservation.updatedAt = now;
    reservation.note = `₹150 deduction waived by owner (${cleanReason}). Full ₹500 eligible for refund.`;

    if (reservation.bill) {
      reservation.bill.cancellationFeeInr = 0;
      reservation.bill.refundAmountInr = RESERVE_TOKEN_INR;
    }

    return { reservation, serverNow: now };
  }

  /**
   * Admin records a reservation refund as Cash or Online (test mode).
   * Strictly enforces NEVER REFUNDING TWICE (HTTP 409 if already refunded).
   */
  function recordReservationRefund(
    reservationId: string,
    method: RefundMethod,
  ): {
    reservation: ServerPaymentOrder;
    serverNow: number;
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    if (method !== 'Online (test mode)' && method !== 'Cash') {
      throw new PaymentServiceError(
        400,
        'invalid_refund_method',
        'Refund method must be "Online (test mode)" or "Cash".',
      );
    }

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.refundStatus === 'refunded') {
      throw new PaymentServiceError(
        409,
        'already_refunded',
        'Refund has already been completed for this reservation and cannot be issued twice.',
      );
    }
    if (
      reservation.reservationStatus !== 'Cancelled' &&
      reservation.reservationStatus !== 'Expired'
    ) {
      throw new PaymentServiceError(
        409,
        'cannot_refund_active',
        'Cancel or remove the reservation before recording a refund.',
      );
    }

    const resolvedFee =
      reservation.feeWaived || reservation.removedByAdmin
        ? 0
        : (reservation.cancellationFeeInr ?? RESERVATION_CANCEL_FEE_INR);
    const resolvedRefundAmount =
      typeof reservation.refundAmountInr === 'number' && reservation.refundAmountInr >= 0
        ? reservation.refundAmountInr
        : reservation.feeWaived || reservation.removedByAdmin
          ? RESERVE_TOKEN_INR
          : RESERVATION_REFUND_INR;

    reservation.cancellationFeeInr = resolvedFee;
    reservation.refundAmountInr = resolvedRefundAmount;
    reservation.refundStatus = 'refunded';
    reservation.refundMethod = method;
    reservation.refundedAt = now;
    reservation.updatedAt = now;
    if (!reservation.refundRefId) {
      reservation.refundRefId =
        method === 'Cash'
          ? `cash_rfnd_${crypto.randomBytes(4).toString('hex')}`
          : `online_test_rfnd_${crypto.randomBytes(4).toString('hex')}`;
    }
    reservation.note = `Refunded ₹${resolvedRefundAmount} via ${method} (Ref: ${reservation.refundRefId}).`;

    if (reservation.bill) {
      reservation.bill.cancellationFeeInr = resolvedFee;
      reservation.bill.refundAmountInr = resolvedRefundAmount;
      reservation.bill.refundStatus = 'refunded';
      reservation.bill.refundMethod = method;
    }

    return { reservation, serverNow: now };
  }

  /**
   * Admin removes an active reservation with a mandatory reason, unlocks the phone,
   * applies NO ₹150 deduction (full ₹500 refundable), and creates a user notification.
   */
  function adminRemoveReservation(
    reservationId: string,
    reason: string,
  ): {
    reservation: ServerPaymentOrder;
    serverNow: number;
    userNotification: {
      userId: string;
      title: string;
      message: string;
    };
  } {
    const now = nowFn();
    sweepExpiredLocksAndReservations(now);

    const cleanReason = String(reason ?? '').trim().slice(0, 300);
    if (cleanReason.length < 3) {
      throw new PaymentServiceError(
        400,
        'reason_required',
        'Admin removal reason (at least 3 characters) is required.',
      );
    }

    const reservation = orders.get(reservationId);
    if (!reservation || reservation.mode !== 'reserve') {
      throw new PaymentServiceError(404, 'reservation_not_found', 'Reservation not found.');
    }
    if (reservation.reservationStatus !== 'Reserved') {
      throw new PaymentServiceError(
        409,
        'not_active',
        `Only active reservations can be removed (current status: ${reservation.reservationStatus}).`,
      );
    }

    reservation.reservationStatus = 'Cancelled';
    reservation.removedByAdmin = true;
    reservation.adminRemovalReason = cleanReason;
    reservation.feeWaived = true;
    reservation.cancelledAt = now;
    reservation.updatedAt = now;
    reservation.cancellationFeeInr = 0;
    reservation.refundAmountInr = RESERVE_TOKEN_INR;
    reservation.refundStatus = 'processing';
    reservation.refundRefId = `admin_rem_${crypto.randomBytes(4).toString('hex')}`;
    reservation.note = `Removed by admin (no ₹150 deduction): ${cleanReason}. Full ₹${RESERVE_TOKEN_INR} queued for refund.`;

    if (reservation.bill) {
      reservation.bill.status = 'Cancelled';
      reservation.bill.cancelledAt = now;
      reservation.bill.cancellationFeeInr = 0;
      reservation.bill.refundAmountInr = RESERVE_TOKEN_INR;
      reservation.bill.refundStatus = 'processing';
    }

    const phone = catalog.get(reservation.phoneId);
    if (phone && phone.reservationBillNo === reservation.internalOrderId) {
      clearPhoneReservation(phone);
      phone.status = 'Available';
    }

    return {
      reservation,
      serverNow: now,
      userNotification: {
        userId: reservation.userId,
        title: `Reservation removed: ${reservation.phoneName}`,
        message: `Admin removed reservation ${reservation.internalOrderId} with no ₹150 deduction (₹${RESERVE_TOKEN_INR} eligible for refund). Reason: ${cleanReason}`,
      },
    };
  }

  /**
   * Admin updates delivery tracking step for a FULL ORDER only (0..3).
   * Reservations never have delivery tracking.
   */
  function updateOrderTrackingStep(orderId: string, step: number): ServerPaymentOrder {
    const order = orders.get(orderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Order not found.');
    }
    if (order.mode === 'reserve') {
      throw new PaymentServiceError(
        409,
        'reservation_no_tracking',
        'Reservations do not have delivery tracking. Pay the balance or mark collected instead.',
      );
    }
    if (order.orderCancelled) {
      throw new PaymentServiceError(
        409,
        'order_cancelled',
        'Cancelled orders cannot change delivery tracking.',
      );
    }
    if (order.status !== 'paid') {
      throw new PaymentServiceError(409, 'order_not_paid', 'Only verified paid orders can be tracked.');
    }
    if (!Number.isInteger(step) || step < 0 || step > 3) {
      throw new PaymentServiceError(
        400,
        'invalid_step',
        'Tracking step must be 0 (Confirmed), 1 (Shipped), 2 (Out for delivery), or 3 (Delivered).',
      );
    }
    order.trackingStep = step as OrderTrackingStep;
    order.updatedAt = nowFn();
    return order;
  }

  function listAllReservations(): ServerPaymentOrder[] {
    sweepExpiredLocksAndReservations();
    const out: ServerPaymentOrder[] = [];
    for (const order of orders.values()) {
      if (order.mode === 'reserve' && order.status === 'paid') {
        out.push(order);
      }
    }
    return out.sort((a, b) => (b.reservedAt ?? b.createdAt) - (a.reservedAt ?? a.createdAt));
  }

  function markFailed(userId: string, internalOrderId: string, reason?: string): ServerPaymentOrder {
    sweepExpiredLocksAndReservations();
    const order = orders.get(internalOrderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Order not found.');
    }
    if (order.userId !== userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You do not own this order.');
    }
    if (order.status === 'paid') {
      throw new PaymentServiceError(409, 'already_paid', 'Cannot fail an already verified order.');
    }

    order.status = 'failed';
    order.updatedAt = nowFn();
    order.note =
      reason?.trim().slice(0, 200) ||
      'Payment failed or cancelled. Order was NOT confirmed and phone lock was released.';

    const phone = catalog.get(order.phoneId);
    if (phone) {
      releasePhonePendingLock(phone, order.internalOrderId);
    }

    return order;
  }

  function markPending(userId: string, internalOrderId: string): ServerPaymentOrder {
    sweepExpiredLocksAndReservations();
    const order = orders.get(internalOrderId);
    if (!order) {
      throw new PaymentServiceError(404, 'order_not_found', 'Order not found.');
    }
    if (order.userId !== userId) {
      throw new PaymentServiceError(403, 'forbidden', 'You do not own this order.');
    }
    if (order.status === 'paid') {
      return order;
    }
    if (order.status !== 'pending') {
      throw new PaymentServiceError(
        409,
        'invalid_status_transition',
        `Cannot mark order pending from status '${order.status}'.`,
      );
    }

    order.status = 'pending';
    order.updatedAt = nowFn();
    order.note =
      'Payment is still pending confirmation from the gateway. Order is NOT confirmed yet.';
    return order;
  }

  function resetDemoState(): void {
    if (hasRazorpayKeys) {
      throw new PaymentServiceError(
        403,
        'reset_disabled',
        'Demo reset is disabled while Razorpay keys are configured.',
      );
    }
    seedCatalog();
  }

  function getOrderById(orderId: string): ServerPaymentOrder | undefined {
    sweepExpiredLocksAndReservations();
    return orders.get(orderId);
  }

  function getPaidOrders(): ServerPaymentOrder[] {
    sweepExpiredLocksAndReservations();
    const out: ServerPaymentOrder[] = [];
    for (const order of orders.values()) {
      if (order.status === 'paid') {
        out.push(order);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function getAllOrders(): ServerPaymentOrder[] {
    sweepExpiredLocksAndReservations();
    return Array.from(orders.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function listOrdersByUser(userId: string): ServerPaymentOrder[] {
    sweepExpiredLocksAndReservations();
    const out: ServerPaymentOrder[] = [];
    for (const order of orders.values()) {
      if (order.userId === userId) {
        out.push(order);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function getCatalogSnapshot() {
    sweepExpiredLocksAndReservations();
    const out = [];
    for (const phone of catalog.values()) {
      const meta = SAMPLE_PHONES.find((p) => p.id === phone.id);
      out.push({
        id: phone.id,
        name: phone.name,
        brand: meta?.brand ?? phone.name.split(/\s+/)[0] ?? 'Unknown',
        ramGb: meta?.ramGb ?? null,
        storageGb: meta?.storageGb ?? null,
        ageMonths: meta?.ageMonths ?? null,
        condition: meta?.condition ?? 'TBD',
        priceInr: phone.priceInr,
        status: phone.status,
        listedAt: phone.listedAt,
        isSample: phone.isSample,
      });
    }
    return out.sort((a, b) => a.priceInr - b.priceInr);
  }

  return {
    getConfig,
    getServerNow,
    getCatalogState,
    getCatalogSnapshot,
    syncAdminPhone,
    createOrder,
    createSimulatedSignedPayment,
    verifyPayment,
    cancelReservation,
    cancelOrder,
    markReservationCollected,
    markReservationArrived,
    waiveReservationDeduction,
    recordReservationRefund,
    adminRemoveReservation,
    updateOrderTrackingStep,
    listAllReservations,
    markFailed,
    markPending,
    resetDemoState,
    getOrderById,
    getPaidOrders,
    getAllOrders,
    listOrdersByUser,
    sweepExpiredLocksAndReservations,
  };
}
