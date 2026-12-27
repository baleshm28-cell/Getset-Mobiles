import { auth } from './firebase';
import type {
  AdminCustomerSummary,
  ListingReportPayload,
  PhoneReview,
  RefundMethod,
  ShopProfile,
} from '../types/navigation';

export interface DeliveryCheckPayload {
  pinCode: string;
  serviceable: boolean;
  areaLabel: string | null;
  etaDays: '2 to 3 days' | null;
  message: string;
  policyNote: string;
  isSampleRegistry: boolean;
}

export interface ServerReturnPayload {
  id: string;
  orderId: string;
  phoneId: number;
  phoneName: string;
  amountPaidInr: number;
  userId: string;
  userEmail: string;
  reason: string;
  status: 'requested' | 'accepted' | 'rejected';
  adminNote: string;
  refundRule: 'TBD';
  refundMethod?: RefundMethod;
  refundStatus?: 'pending' | 'processing' | 'refunded';
  requestedAt: number;
  decidedAt: number | null;
}

export interface ServerSupportTicketPayload {
  id: string;
  userId: string;
  userEmail: string;
  message: string;
  reply: string;
  status: 'Open' | 'Replied';
  createdAt: number;
  repliedAt: number | null;
}

export interface SalesReportPayload {
  period: 'weekly' | 'monthly';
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
  buckets: {
    label: string;
    orders: number;
    revenueInr: number;
  }[];
}

export interface SalesDemandInsightsPayload {
  period: 'weekly' | 'monthly';
  generatedAt: number;
  periodStartAt: number;
  dataSourceNote: string;
  salesSummary: {
    totalPaidOrders: number;
    fullPurchases: number;
    reservations: number;
    balanceCompletions: number;
    revenueInr: number;
    refundTotals: 'TBD';
    buckets: {
      label: string;
      orders: number;
      revenueInr: number;
    }[];
  };
  topModels: {
    phoneId: number;
    modelName: string;
    brand: string;
    unitsSold: number;
    reservationsCount: number;
    revenueInr: number;
  }[];
  slowStock: {
    phoneId: number;
    modelName: string;
    brand: string;
    priceInr: number;
    ageMonths: number | null;
    daysListed: number;
    condition: string;
    isSample: boolean;
    reason: string;
  }[];
  zeroResultSearches: {
    totalMissesInWindow: number;
    uniqueQueriesInWindow: number;
    items: {
      query: string;
      count: number;
      lastSearchedAt: number;
      inWindowCount: number;
    }[];
    privacyNotice: string;
  };
  cancellationsAndReturns: {
    returnsRequested: number;
    returnsAccepted: number;
    returnsRejected: number;
    returnsTotal: number;
    returnRatePct: number | null;
    cancelledReservations: number;
    expiredReservations: number;
    failedPaymentCheckouts: number;
    totalCancellationFeesInr: number;
    totalReservationRefundsInr: number;
    expiredPendingTbdCount: number;
    cancellationRatePct: number | null;
  };
  forecast: {
    reliable: boolean;
    label: 'Not enough data' | 'Observed run-rate';
    minOrdersRequired: number;
    currentPaidOrders: number;
    projectedNextWindowOrders: number | null;
    projectedNextWindowRevenueInr: number | null;
    note: string;
  };
  aiInsights: {
    status: 'used' | 'unavailable_fallback' | 'unsure_manual_review' | 'not_configured';
    explanation: string;
    suggestedActions: string[];
    manualReviewRequired: boolean;
    notice: string;
  };
  marketTrends: {
    status: 'used' | 'unavailable_fallback' | 'not_configured';
    summary: string;
    highlights: string[];
    sources: { title: string; url: string }[];
    queriedModels: string[];
    disclaimer: string;
    notice: string;
    groundingDate?: number;
  };
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function checkDeliveryPin(pinCode: string): Promise<DeliveryCheckPayload> {
  const res = await fetch('/api/delivery/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pinCode }),
  });
  return parseJsonOrThrow<DeliveryCheckPayload>(res);
}

export async function fetchServerReturns(): Promise<ServerReturnPayload[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/returns', { headers });
  const data = await parseJsonOrThrow<{ returns: ServerReturnPayload[] }>(res);
  return data.returns;
}

export async function submitServerReturnRequest(params: {
  orderId: string;
  reason: string;
}): Promise<ServerReturnPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/returns', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ returnRequest: ServerReturnPayload }>(res);
  return data.returnRequest;
}

export async function decideServerReturn(params: {
  returnId: string;
  status: 'accepted' | 'rejected';
  adminNote?: string;
  refundMethod?: RefundMethod;
  refundStatus?: 'pending' | 'processing' | 'refunded';
}): Promise<ServerReturnPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/returns/${encodeURIComponent(params.returnId)}/decision`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      status: params.status,
      adminNote: params.adminNote,
      ...(params.refundMethod ? { refundMethod: params.refundMethod } : {}),
      ...(params.refundStatus ? { refundStatus: params.refundStatus } : {}),
    }),
  });
  const data = await parseJsonOrThrow<{ returnRequest: ServerReturnPayload }>(res);
  return data.returnRequest;
}

export async function fetchServerTickets(): Promise<ServerSupportTicketPayload[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/support/tickets', { headers });
  const data = await parseJsonOrThrow<{ tickets: ServerSupportTicketPayload[] }>(res);
  return data.tickets;
}

export async function submitServerSupportTicket(
  message: string,
): Promise<ServerSupportTicketPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/support/tickets', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message }),
  });
  const data = await parseJsonOrThrow<{ ticket: ServerSupportTicketPayload }>(res);
  return data.ticket;
}

export async function replyServerSupportTicket(params: {
  ticketId: string;
  reply: string;
}): Promise<ServerSupportTicketPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/support/tickets/${encodeURIComponent(params.ticketId)}/reply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reply: params.reply }),
  });
  const data = await parseJsonOrThrow<{ ticket: ServerSupportTicketPayload }>(res);
  return data.ticket;
}

export async function fetchSalesReport(
  period: 'weekly' | 'monthly',
): Promise<SalesReportPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/reports/sales?period=${encodeURIComponent(period)}`, {
    headers,
  });
  return parseJsonOrThrow<SalesReportPayload>(res);
}

export async function submitListingReport(params: {
  phoneId: number;
  phoneName: string;
  reason: string;
  details?: string;
}): Promise<ListingReportPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/reports/listing', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ report: ListingReportPayload }>(res);
  return data.report;
}

export async function fetchAdminListingReports(): Promise<ListingReportPayload[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/listing-reports', { headers });
  const data = await parseJsonOrThrow<{ reports: ListingReportPayload[] }>(res);
  return data.reports;
}

export async function reviewAdminListingReport(reportId: string): Promise<ListingReportPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/listing-reports/${encodeURIComponent(reportId)}/review`, {
    method: 'PATCH',
    headers,
  });
  const data = await parseJsonOrThrow<{ report: ListingReportPayload }>(res);
  return data.report;
}

export async function recordZeroResultSearch(params: {
  query: string;
  consentGiven: boolean;
}): Promise<void> {
  if (!params.consentGiven) return;
  const trimmed = params.query.trim();
  if (trimmed.length < 3) return;
  await fetch('/api/search/zero-result', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: trimmed, consentGiven: true }),
  }).catch(() => {
    // Non-blocking analytics ping
  });
}

export async function fetchAdminDemandInsights(
  period: 'weekly' | 'monthly',
  includeMarketTrends = true,
): Promise<SalesDemandInsightsPayload> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams({
    period,
    includeMarketTrends: includeMarketTrends ? '1' : '0',
  });
  const res = await fetch(`/api/admin/insights/sales-demand?${qs.toString()}`, {
    headers,
  });
  const data = await parseJsonOrThrow<{ insights: SalesDemandInsightsPayload }>(res);
  return data.insights;
}

export async function fetchShopProfile(): Promise<ShopProfile> {
  const res = await fetch('/api/shop-profile');
  const data = await parseJsonOrThrow<{ shopProfile: ShopProfile }>(res);
  return data.shopProfile;
}

export async function updateAdminShopProfile(patch: Partial<ShopProfile>): Promise<ShopProfile> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/shop-profile', {
    method: 'PUT',
    headers,
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ shopProfile: ShopProfile }>(res);
  return data.shopProfile;
}

export async function fetchPhoneReviews(phoneId: number): Promise<PhoneReview[]> {
  const res = await fetch(`/api/phones/${encodeURIComponent(String(phoneId))}/reviews`);
  const data = await parseJsonOrThrow<{ reviews: PhoneReview[] }>(res);
  return data.reviews;
}

export async function submitPhoneReview(params: {
  phoneId: number;
  rating: number;
  comment: string;
}): Promise<PhoneReview> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/phones/${encodeURIComponent(String(params.phoneId))}/reviews`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ rating: params.rating, comment: params.comment }),
  });
  const data = await parseJsonOrThrow<{ review: PhoneReview }>(res);
  return data.review;
}

export async function fetchAdminReviews(): Promise<PhoneReview[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/reviews', { headers });
  const data = await parseJsonOrThrow<{ reviews: PhoneReview[] }>(res);
  return data.reviews;
}

export async function moderateAdminReview(params: {
  reviewId: string;
  hidden: boolean;
  hideReason?: string;
}): Promise<PhoneReview> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/reviews/${encodeURIComponent(params.reviewId)}/moderate`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ hidden: params.hidden, hideReason: params.hideReason }),
  });
  const data = await parseJsonOrThrow<{ review: PhoneReview }>(res);
  return data.review;
}

export async function fetchAdminCustomers(): Promise<AdminCustomerSummary[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/customers', { headers });
  const data = await parseJsonOrThrow<{ customers: AdminCustomerSummary[] }>(res);
  return data.customers;
}
