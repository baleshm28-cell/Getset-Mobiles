import type { ServerPaymentOrder } from './payments.ts';

export type ReturnRequestStatus = 'requested' | 'accepted' | 'rejected';
export type SupportTicketStatus = 'Open' | 'Replied';
export type SalesReportPeriod = 'weekly' | 'monthly';

export type RefundMethodOption = 'Online (test mode)' | 'Cash';
export type ReturnRefundState = 'pending' | 'processing' | 'refunded';

export interface ServerShopProfile {
  ownerName: string;
  shopName: string;
  fullAddress: string;
  phone: string;
  hours: string;
  ownerPhotoUrl?: string;
  shopPhotoUrl?: string;
  lat: number;
  lng: number;
  isSample: boolean;
  updatedAt: number;
}

export interface ServerPhoneReview {
  id: string;
  phoneId: number;
  phoneName: string;
  userId: string;
  userName: string;
  orderId: string;
  rating: number;
  comment: string;
  hidden: boolean;
  hideReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ServerAdminCustomerSummary {
  userId: string;
  customerName: string;
  mobileMasked?: string;
  ordersCount: number;
  reservationsCount: number;
  completedSpendInr: number;
  lastActivityAt: number;
}

export interface ServerReturnRecord {
  id: string;
  orderId: string;
  phoneId: number;
  phoneName: string;
  amountPaidInr: number;
  userId: string;
  userEmail: string;
  reason: string;
  status: ReturnRequestStatus;
  adminNote: string;
  refundRule: 'TBD';
  refundMethod?: RefundMethodOption;
  refundStatus?: ReturnRefundState;
  requestedAt: number;
  decidedAt: number | null;
}

export interface ServerSupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  message: string;
  reply: string;
  status: SupportTicketStatus;
  createdAt: number;
  repliedAt: number | null;
}

export interface ServerListingReport {
  id: string;
  phoneId: number;
  phoneName: string;
  userId: string;
  userEmail: string;
  reason: string;
  details: string;
  status: 'Open' | 'Reviewed';
  createdAt: number;
}

export interface DeliveryCheckResult {
  pinCode: string;
  serviceable: boolean;
  areaLabel: string | null;
  etaDays: '2 to 3 days' | null;
  message: string;
  policyNote: string;
  isSampleRegistry: true;
}

export interface SalesReportBucket {
  label: string;
  orders: number;
  revenueInr: number;
}

export interface SalesReportResult {
  period: SalesReportPeriod;
  generatedAt: number;
  periodStartAt: number;
  totalPaidOrders: number;
  fullPurchases: number;
  reservations: number;
  balanceCompletions: number;
  revenueInr: number;
  returnsRequested: number;
  returnsAccepted: number;
  returnsRejected: number;
  refundTotals: 'TBD';
  policyNote: string;
  buckets: SalesReportBucket[];
}

export class OperationServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const RETURN_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sample test PIN registry ONLY — final serviceable PIN code list and courier rules are TBD.
 */
const SAMPLE_DELIVERY_AREAS = new Map<string, string>([
  ['560001', 'Sample test area (Bengaluru CBD)'],
  ['560038', 'Sample test area (Indiranagar)'],
  ['400001', 'Sample test area (Mumbai Fort)'],
  ['110001', 'Sample test area (New Delhi Central)'],
  ['500001', 'Sample test area (Hyderabad Central)'],
  ['600001', 'Sample test area (Chennai Central)'],
]);

export interface OperationsEngineDeps {
  getOrderById: (orderId: string) => ServerPaymentOrder | undefined;
  getPaidOrders: () => ServerPaymentOrder[];
  nowFn?: () => number;
}

const DEFAULT_SHOP_PROFILE: ServerShopProfile = {
  ownerName: 'Balesh M (Sample Owner)',
  shopName: 'GetSetMobiles Studio',
  fullAddress: 'Shop 14, Sample Tech Arcade, MG Road, Bengaluru 560001',
  phone: '+91 98000 11223',
  hours: '10:30 AM – 8:30 PM (Daily, Sample Hours)',
  lat: 12.9716,
  lng: 77.5946,
  isSample: true,
  updatedAt: Date.now(),
};

export function createOperationsEngine(deps: OperationsEngineDeps) {
  const nowFn = deps.nowFn ?? Date.now;

  const returns = new Map<string, ServerReturnRecord>();
  const tickets = new Map<string, ServerSupportTicket>();
  const listingReports = new Map<string, ServerListingReport>();
  const reviews = new Map<string, ServerPhoneReview>();
  let shopProfile: ServerShopProfile = { ...DEFAULT_SHOP_PROFILE, updatedAt: nowFn() };
  let returnSeq = 100;
  let ticketSeq = 100;
  let reportSeq = 100;
  let reviewSeq = 100;

  function checkDeliveryPin(rawPin: string): DeliveryCheckResult {
    const pinCode = String(rawPin ?? '').trim();
    if (!/^\d{6}$/.test(pinCode)) {
      throw new OperationServiceError(
        400,
        'invalid_pin',
        'Enter a valid 6-digit Indian PIN code.',
      );
    }

    const areaLabel = SAMPLE_DELIVERY_AREAS.get(pinCode) ?? null;
    if (areaLabel) {
      return {
        pinCode,
        serviceable: true,
        areaLabel,
        etaDays: '2 to 3 days',
        message: `Estimated delivery: 2 to 3 days for ${pinCode} (${areaLabel}).`,
        policyNote: 'Sample test PIN registry only. Final serviceable PIN list and delivery fees are TBD.',
        isSampleRegistry: true,
      };
    }

    return {
      pinCode,
      serviceable: false,
      areaLabel: null,
      etaDays: null,
      message: `Delivery to PIN ${pinCode} is outside our current sample test zone. You can still choose shop pickup (address TBD).`,
      policyNote: 'Sample test PIN registry only. Final serviceable PIN list and courier rules are TBD.',
      isSampleRegistry: true,
    };
  }

  function createReturnRequest(params: {
    userId: string;
    userEmail: string;
    orderId: string;
    reason: string;
  }): ServerReturnRecord {
    const orderId = String(params.orderId ?? '').trim();
    if (!orderId) {
      throw new OperationServiceError(400, 'invalid_order_id', 'Order ID is required.');
    }

    const reason = String(params.reason ?? '').trim();
    if (reason.length < 5 || reason.length > 500) {
      throw new OperationServiceError(
        400,
        'invalid_reason',
        'Describe your return reason (5 to 500 characters).',
      );
    }

    const order = deps.getOrderById(orderId);
    if (!order) {
      throw new OperationServiceError(
        404,
        'order_not_found',
        'Order not found on the server. Only verified server orders can request a return.',
      );
    }

    if (order.userId !== params.userId) {
      throw new OperationServiceError(
        403,
        'forbidden',
        'You can only request a return for your own order.',
      );
    }

    if (order.status !== 'paid') {
      throw new OperationServiceError(
        409,
        'order_not_paid',
        'Only verified paid orders are eligible to submit a return request.',
      );
    }

    if (order.mode === 'reserve') {
      throw new OperationServiceError(
        409,
        'reservation_not_returnable',
        'Reservations hold a phone for ₹500 (cancellation/refund rules are TBD). Contact 24x7 support for help.',
      );
    }

    for (const existing of returns.values()) {
      if (existing.orderId === order.internalOrderId) {
        throw new OperationServiceError(
          409,
          'duplicate_return',
          `A return request (${existing.id}) already exists for this order.`,
        );
      }
    }

    const now = nowFn();
    // Exact 24-hour start trigger (delivery vs purchase) is TBD; server enforces 24h from verified order timestamp.
    if (now - order.updatedAt > RETURN_WINDOW_MS) {
      throw new OperationServiceError(
        409,
        'return_window_expired',
        'The 24-hour return request window has closed for this order (exact start trigger TBD). Please contact 24x7 support.',
      );
    }

    returnSeq += 1;
    const record: ServerReturnRecord = {
      id: `GSM-RET${returnSeq}`,
      orderId: order.internalOrderId,
      phoneId: order.phoneId,
      phoneName: order.phoneName,
      amountPaidInr: order.amountInr,
      userId: params.userId,
      userEmail: params.userEmail,
      reason,
      status: 'requested',
      adminNote: '',
      refundRule: 'TBD',
      requestedAt: now,
      decidedAt: null,
    };

    returns.set(record.id, record);
    return record;
  }

  function listReturns(userId: string, isAdmin: boolean): ServerReturnRecord[] {
    const out: ServerReturnRecord[] = [];
    for (const record of returns.values()) {
      if (isAdmin || record.userId === userId) {
        out.push(record);
      }
    }
    return out.sort((a, b) => b.requestedAt - a.requestedAt);
  }

  function decideReturn(params: {
    returnId: string;
    status: 'accepted' | 'rejected';
    adminNote?: string;
    refundMethod?: RefundMethodOption;
    refundStatus?: ReturnRefundState;
  }): ServerReturnRecord {
    const returnId = String(params.returnId ?? '').trim();
    const record = returns.get(returnId);
    if (!record) {
      throw new OperationServiceError(404, 'return_not_found', 'Return request not found.');
    }

    if (params.status !== 'accepted' && params.status !== 'rejected') {
      throw new OperationServiceError(
        400,
        'invalid_status',
        'Return decision must be accepted or rejected.',
      );
    }

    // Allow setting refund payout once when already accepted & not yet refunded; block double refund!
    if (record.status === 'accepted' && params.refundMethod && params.refundStatus === 'refunded') {
      if (record.refundStatus === 'refunded') {
        throw new OperationServiceError(
          409,
          'already_refunded',
          'Return refund has already been issued and cannot be refunded twice.',
        );
      }
      record.refundMethod = params.refundMethod;
      record.refundStatus = 'refunded';
      if (params.adminNote?.trim()) {
        record.adminNote = params.adminNote.trim().slice(0, 400);
      }
      return record;
    }

    if (record.status !== 'requested') {
      throw new OperationServiceError(
        409,
        'already_decided',
        `This return request is already ${record.status} and cannot be changed again.`,
      );
    }

    if (
      params.refundMethod !== undefined &&
      params.refundMethod !== 'Online (test mode)' &&
      params.refundMethod !== 'Cash'
    ) {
      throw new OperationServiceError(
        400,
        'invalid_refund_method',
        'Refund method must be "Online (test mode)" or "Cash".',
      );
    }

    const cleanNote = String(params.adminNote ?? '').trim().slice(0, 400);
    record.status = params.status;
    if (params.status === 'accepted') {
      if (params.refundMethod) record.refundMethod = params.refundMethod;
      record.refundStatus = params.refundStatus ?? 'processing';
    } else {
      record.refundStatus = 'pending';
    }
    record.adminNote =
      cleanNote ||
      (params.status === 'accepted'
        ? `Return accepted${record.refundMethod ? ` (${record.refundMethod})` : ''}. Refund fee/timeline policy TBD.`
        : 'Return declined after review. Contact 24x7 support for questions.');
    record.decidedAt = nowFn();

    return record;
  }

  function createSupportTicket(params: {
    userId: string;
    userEmail: string;
    message: string;
  }): ServerSupportTicket {
    const message = String(params.message ?? '').trim();
    if (message.length < 3 || message.length > 1000) {
      throw new OperationServiceError(
        400,
        'invalid_message',
        'Support message must be between 3 and 1000 characters.',
      );
    }

    ticketSeq += 1;
    const ticket: ServerSupportTicket = {
      id: `GSM-T${ticketSeq}`,
      userId: params.userId,
      userEmail: params.userEmail,
      message,
      reply: '',
      status: 'Open',
      createdAt: nowFn(),
      repliedAt: null,
    };

    tickets.set(ticket.id, ticket);
    return ticket;
  }

  function listSupportTickets(userId: string, isAdmin: boolean): ServerSupportTicket[] {
    const out: ServerSupportTicket[] = [];
    for (const ticket of tickets.values()) {
      if (isAdmin || ticket.userId === userId) {
        out.push(ticket);
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  function replySupportTicket(params: {
    ticketId: string;
    reply: string;
  }): ServerSupportTicket {
    const ticketId = String(params.ticketId ?? '').trim();
    const ticket = tickets.get(ticketId);
    if (!ticket) {
      throw new OperationServiceError(404, 'ticket_not_found', 'Support ticket not found.');
    }

    const reply = String(params.reply ?? '').trim();
    if (reply.length < 1 || reply.length > 1000) {
      throw new OperationServiceError(
        400,
        'invalid_reply',
        'Reply must be between 1 and 1000 characters.',
      );
    }

    if (ticket.status !== 'Open') {
      throw new OperationServiceError(
        409,
        'already_replied',
        'This support ticket has already received an admin reply.',
      );
    }

    ticket.reply = reply;
    ticket.status = 'Replied';
    ticket.repliedAt = nowFn();
    return ticket;
  }

  function getSalesReport(periodInput: string): SalesReportResult {
    if (periodInput !== 'weekly' && periodInput !== 'monthly') {
      throw new OperationServiceError(
        400,
        'invalid_period',
        'Report period must be weekly or monthly.',
      );
    }

    const period: SalesReportPeriod = periodInput;
    const now = nowFn();
    const windowDays = period === 'weekly' ? 7 : 28;
    const periodStartAt = now - windowDays * DAY_MS;

    const paidOrders = deps
      .getPaidOrders()
      .filter((order) => order.updatedAt >= periodStartAt && order.updatedAt <= now);

    let fullPurchases = 0;
    let reservations = 0;
    let balanceCompletions = 0;
    let revenueInr = 0;

    for (const order of paidOrders) {
      revenueInr += order.amountInr;
      if (order.mode === 'buy') fullPurchases += 1;
      else if (order.mode === 'reserve') reservations += 1;
      else if (order.mode === 'balance') balanceCompletions += 1;
    }

    let returnsRequested = 0;
    let returnsAccepted = 0;
    let returnsRejected = 0;
    for (const ret of returns.values()) {
      if (ret.requestedAt >= periodStartAt && ret.requestedAt <= now) {
        if (ret.status === 'requested') returnsRequested += 1;
        else if (ret.status === 'accepted') returnsAccepted += 1;
        else if (ret.status === 'rejected') returnsRejected += 1;
      }
    }

    const buckets: SalesReportBucket[] = [];
    if (period === 'weekly') {
      const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (let i = 6; i >= 0; i--) {
        const bucketEnd = now - i * DAY_MS;
        const bucketStart = bucketEnd - DAY_MS;
        const d = new Date(bucketEnd);
        const matching = paidOrders.filter(
          (o) => o.updatedAt > bucketStart && o.updatedAt <= bucketEnd,
        );
        buckets.push({
          label: weekdayLabels[d.getDay()],
          orders: matching.length,
          revenueInr: matching.reduce((sum, o) => sum + o.amountInr, 0),
        });
      }
    } else {
      for (let w = 0; w < 4; w++) {
        const bucketStart = periodStartAt + w * 7 * DAY_MS;
        const bucketEnd = w === 3 ? now : bucketStart + 7 * DAY_MS;
        const matching = paidOrders.filter((o) =>
          w === 0
            ? o.updatedAt >= bucketStart && o.updatedAt <= bucketEnd
            : o.updatedAt > bucketStart && o.updatedAt <= bucketEnd,
        );
        buckets.push({
          label: `Week ${w + 1}`,
          orders: matching.length,
          revenueInr: matching.reduce((sum, o) => sum + o.amountInr, 0),
        });
      }
    }

    return {
      period,
      generatedAt: now,
      periodStartAt,
      totalPaidOrders: paidOrders.length,
      fullPurchases,
      reservations,
      balanceCompletions,
      revenueInr,
      returnsRequested,
      returnsAccepted,
      returnsRejected,
      refundTotals: 'TBD',
      policyNote:
        'Calculated strictly from verified server order records. Refund amounts and payout rules remain TBD.',
      buckets,
    };
  }

  function createListingReport(params: {
    userId: string;
    userEmail: string;
    phoneId: number;
    phoneName: string;
    reason: string;
    details?: string;
  }): ServerListingReport {
    if (!Number.isInteger(params.phoneId) || params.phoneId <= 0) {
      throw new OperationServiceError(400, 'invalid_phone', 'Invalid listing selected.');
    }
    const reason = String(params.reason ?? '').trim();
    if (reason.length < 3 || reason.length > 120) {
      throw new OperationServiceError(400, 'invalid_reason', 'Select or enter a report reason.');
    }
    const details = String(params.details ?? '').trim().slice(0, 600);
    const phoneName = String(params.phoneName ?? '').trim().slice(0, 120) || `Phone #${params.phoneId}`;
    reportSeq += 1;
    const record: ServerListingReport = {
      id: `GSM-REP${reportSeq}`,
      phoneId: params.phoneId,
      phoneName,
      userId: params.userId,
      userEmail: params.userEmail,
      reason,
      details,
      status: 'Open',
      createdAt: nowFn(),
    };
    listingReports.set(record.id, record);
    return record;
  }

  function listListingReports(isAdmin: boolean): ServerListingReport[] {
    if (!isAdmin) {
      throw new OperationServiceError(403, 'forbidden', 'Admin permission required.');
    }
    return Array.from(listingReports.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  function markListingReportReviewed(reportId: string): ServerListingReport {
    const record = listingReports.get(reportId);
    if (!record) {
      throw new OperationServiceError(404, 'report_not_found', 'Listing report not found.');
    }
    record.status = 'Reviewed';
    return record;
  }

  function getShopProfile(): ServerShopProfile {
    return { ...shopProfile };
  }

  function updateShopProfile(input: Partial<ServerShopProfile>): ServerShopProfile {
    const cleanStr = (val: unknown, fallback: string, max = 200) => {
      if (typeof val !== 'string') return fallback;
      const trimmed = val.trim().slice(0, max);
      return trimmed || fallback;
    };

    const ownerName = cleanStr(input.ownerName, shopProfile.ownerName, 100);
    const shopName = cleanStr(input.shopName, shopProfile.shopName, 120);
    const fullAddress = cleanStr(input.fullAddress, shopProfile.fullAddress, 280);
    const phone = cleanStr(input.phone, shopProfile.phone, 40);
    const hours = cleanStr(input.hours, shopProfile.hours, 120);

    const lat =
      typeof input.lat === 'number' && Number.isFinite(input.lat) && input.lat >= -90 && input.lat <= 90
        ? Number(input.lat.toFixed(6))
        : shopProfile.lat;
    const lng =
      typeof input.lng === 'number' && Number.isFinite(input.lng) && input.lng >= -180 && input.lng <= 180
        ? Number(input.lng.toFixed(6))
        : shopProfile.lng;

    const sanitizePhoto = (raw: unknown, current?: string): string | undefined => {
      if (raw === '') return undefined;
      if (typeof raw !== 'string') return current;
      const trimmed = raw.trim();
      if (/^https?:\/\//i.test(trimmed) || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) {
        return trimmed.slice(0, 120_000);
      }
      return current;
    };

    shopProfile = {
      ownerName,
      shopName,
      fullAddress,
      phone,
      hours,
      ownerPhotoUrl: sanitizePhoto(input.ownerPhotoUrl, shopProfile.ownerPhotoUrl),
      shopPhotoUrl: sanitizePhoto(input.shopPhotoUrl, shopProfile.shopPhotoUrl),
      lat,
      lng,
      isSample: false,
      updatedAt: nowFn(),
    };
    return { ...shopProfile };
  }

  function listPhoneReviews(phoneId: number, includeHidden = false): ServerPhoneReview[] {
    const out: ServerPhoneReview[] = [];
    for (const r of reviews.values()) {
      if (r.phoneId === phoneId && (includeHidden || !r.hidden)) {
        out.push(r);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function listAllReviewsForAdmin(): ServerPhoneReview[] {
    return Array.from(reviews.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function createPhoneReview(params: {
    userId: string;
    userName: string;
    phoneId: number;
    rating: number;
    comment: string;
  }): ServerPhoneReview {
    if (!Number.isInteger(params.phoneId) || params.phoneId <= 0) {
      throw new OperationServiceError(400, 'invalid_phone', 'Select a valid phone to review.');
    }
    const rating = Math.round(Number(params.rating));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new OperationServiceError(400, 'invalid_rating', 'Rating must be between 1 and 5 stars.');
    }
    const comment = String(params.comment ?? '').trim().slice(0, 600);
    if (comment.length < 5) {
      throw new OperationServiceError(
        400,
        'invalid_comment',
        'Please write at least 5 characters about your experience.',
      );
    }

    // Verified buyer gate: user MUST have a paid, non-cancelled full purchase ('buy' | 'balance') of this phoneId
    const paidOrders = deps.getPaidOrders();
    const verifiedOrder = paidOrders.find(
      (o) =>
        o.userId === params.userId &&
        o.phoneId === params.phoneId &&
        o.status === 'paid' &&
        (o.mode === 'buy' || o.mode === 'balance') &&
        !o.orderCancelled,
    );
    if (!verifiedOrder) {
      throw new OperationServiceError(
        403,
        'verified_buyer_required',
        'Only a buyer with a successful purchase of this phone can add a rating and review.',
      );
    }

    const now = nowFn();
    const dedupeKey = `${params.phoneId}:${params.userId}`;
    const existing = reviews.get(dedupeKey);
    if (existing) {
      existing.rating = rating;
      existing.comment = comment;
      existing.userName = String(params.userName || existing.userName).trim().slice(0, 80) || 'Verified Buyer';
      existing.updatedAt = now;
      return existing;
    }

    reviewSeq += 1;
    const review: ServerPhoneReview = {
      id: `GSM-REV${reviewSeq}`,
      phoneId: params.phoneId,
      phoneName: verifiedOrder.phoneName,
      userId: params.userId,
      userName: String(params.userName || verifiedOrder.userEmail || 'Verified Buyer').trim().slice(0, 80),
      orderId: verifiedOrder.internalOrderId,
      rating,
      comment,
      hidden: false,
      createdAt: now,
      updatedAt: now,
    };
    reviews.set(dedupeKey, review);
    return review;
  }

  function moderatePhoneReview(params: {
    reviewId: string;
    hidden: boolean;
    hideReason?: string;
  }): ServerPhoneReview {
    let target: ServerPhoneReview | undefined;
    for (const r of reviews.values()) {
      if (r.id === params.reviewId) {
        target = r;
        break;
      }
    }
    if (!target) {
      throw new OperationServiceError(404, 'review_not_found', 'Review not found.');
    }
    if (params.hidden) {
      const reason = String(params.hideReason ?? '').trim().slice(0, 200);
      if (reason.length < 3) {
        throw new OperationServiceError(
          400,
          'reason_required',
          'Please provide a reason for hiding this review.',
        );
      }
      target.hidden = true;
      target.hideReason = reason;
    } else {
      target.hidden = false;
      target.hideReason = undefined;
    }
    target.updatedAt = nowFn();
    return target;
  }

  function getAdminCustomers(allOrders: ServerPaymentOrder[]): ServerAdminCustomerSummary[] {
    const map = new Map<string, ServerAdminCustomerSummary>();
    for (const o of allOrders) {
      if (!o.userId || o.status !== 'paid') continue;
      const cur = map.get(o.userId) ?? {
        userId: o.userId,
        customerName:
          o.customerInfo?.customerName?.trim() ||
          o.bill?.customerName?.trim() ||
          o.userEmail ||
          o.userId,
        mobileMasked: o.customerInfo?.mobile
          ? `XXXXXX${o.customerInfo.mobile.slice(-4)}`
          : undefined,
        ordersCount: 0,
        reservationsCount: 0,
        completedSpendInr: 0,
        lastActivityAt: o.updatedAt,
      };
      if (o.customerInfo?.customerName?.trim() && cur.customerName === o.userId) {
        cur.customerName = o.customerInfo.customerName.trim();
      }
      if (!cur.mobileMasked && o.customerInfo?.mobile) {
        cur.mobileMasked = `XXXXXX${o.customerInfo.mobile.slice(-4)}`;
      }
      if (o.mode === 'reserve') {
        cur.reservationsCount += 1;
      } else {
        cur.ordersCount += 1;
      }
      if (!o.orderCancelled) {
        cur.completedSpendInr += o.amountInr;
      }
      if (o.updatedAt > cur.lastActivityAt) {
        cur.lastActivityAt = o.updatedAt;
      }
      map.set(o.userId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  }

  function resetDemoOperations(): void {
    returns.clear();
    tickets.clear();
    listingReports.clear();
    reviews.clear();
    shopProfile = { ...DEFAULT_SHOP_PROFILE, updatedAt: nowFn() };
    returnSeq = 100;
    ticketSeq = 100;
    reportSeq = 100;
    reviewSeq = 100;
  }

  return {
    checkDeliveryPin,
    createReturnRequest,
    listReturns,
    decideReturn,
    createSupportTicket,
    listSupportTickets,
    replySupportTicket,
    getSalesReport,
    createListingReport,
    listListingReports,
    markListingReportReviewed,
    getShopProfile,
    updateShopProfile,
    listPhoneReviews,
    listAllReviewsForAdmin,
    createPhoneReview,
    moderatePhoneReview,
    getAdminCustomers,
    resetDemoOperations,
  };
}
