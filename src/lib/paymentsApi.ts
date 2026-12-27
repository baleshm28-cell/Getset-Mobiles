import { auth } from './firebase';
import type {
  OrderTrackingStep,
  OwnershipCheckStatus,
  PaymentMethod,
  PhoneStatus,
  RefundMethod,
  RefundStatus,
  ReservationFormInput,
  ReservationStatus,
} from '../types/navigation';
import type { CheckoutMode } from '../components/CheckoutView';

export interface PaymentConfigResponse {
  mode: 'razorpay_test' | 'server_test_simulator';
  razorpayConfigured: boolean;
  testModeOnly: boolean;
  keyId: string | null;
  lockTtlSeconds: number;
  reservationHoldSeconds: number;
  reservationTokenInr: number;
  cancellationFeePct: number;
  cancellationFeeInr: number;
  cancellationRefundInr: number;
  serverNow: number;
}

export interface ServerBillPayload {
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
  shopAddress?: string;
  shopPhone?: string;
  shopHours?: string;
}

export interface ServerOrderPayload {
  internalOrderId: string;
  providerOrderId: string;
  mode: CheckoutMode;
  engineMode: 'razorpay_test' | 'server_test_simulator';
  phoneId: number;
  phoneName: string;
  userId?: string;
  userEmail?: string;
  paymentMethod: PaymentMethod;
  pinCode?: string;
  serverPriceInr: number;
  amountInr: number;
  amountPaise: number;
  currency: 'INR';
  status: 'pending' | 'paid' | 'failed';
  paymentId?: string;
  invoiceNo?: string;
  createdAt?: number;
  updatedAt?: number;
  note: string;
  trackingStep?: OrderTrackingStep;
  orderCancelled?: boolean;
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
  bill?: ServerBillPayload;
}

export interface CatalogStatePhoneEntry {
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

export interface CreateOrderResponse {
  order: ServerOrderPayload;
  keyId: string | null;
  simulatorTokenHint: string | null;
  serverNow: number;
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

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    return { 'Content-Type': 'application/json' };
  }
  try {
    const token = await user.getIdToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  } catch {
    return { 'Content-Type': 'application/json' };
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchPaymentConfig(): Promise<PaymentConfigResponse> {
  const res = await fetch('/api/payments/config');
  return parseJsonOrThrow<PaymentConfigResponse>(res);
}

export async function fetchServerCatalogState(): Promise<{
  serverNow: number;
  phones: Record<number, CatalogStatePhoneEntry>;
}> {
  const headers = await getOptionalAuthHeaders();
  const res = await fetch('/api/payments/catalog-state', { headers });
  return parseJsonOrThrow(res);
}

export async function fetchMyServerOrders(): Promise<{
  serverNow: number;
  orders: ServerOrderPayload[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/orders/me', { headers });
  return parseJsonOrThrow(res);
}

export async function createServerPaymentOrder(params: {
  phoneId: number;
  mode: CheckoutMode;
  paymentMethod: PaymentMethod;
  pinCode?: string;
  customerInfo?: Omit<ReservationFormInput, 'paymentMethod'>;
  reservationTermsAccepted?: boolean;
}): Promise<CreateOrderResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/payments/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<CreateOrderResponse>(res);
}

export async function requestSimulatedSignature(internalOrderId: string): Promise<{
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/payments/simulate-sign', {
    method: 'POST',
    headers,
    body: JSON.stringify({ internalOrderId }),
  });
  return parseJsonOrThrow(res);
}

export async function verifyServerPayment(params: {
  internalOrderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ order: ServerOrderPayload }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res);
}

export async function cancelServerReservation(reservationId: string): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/reservations/${encodeURIComponent(reservationId)}/cancel`, {
    method: 'POST',
    headers,
  });
  return parseJsonOrThrow(res);
}

export async function cancelServerOrder(
  orderId: string,
  reason?: string,
): Promise<{ order: ServerOrderPayload; serverNow: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason }),
  });
  return parseJsonOrThrow(res);
}

export async function adminCancelServerOrder(
  orderId: string,
  reason?: string,
): Promise<{ order: ServerOrderPayload; serverNow: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAdminReservations(): Promise<{
  serverNow: number;
  reservations: ServerOrderPayload[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/reservations', { headers });
  return parseJsonOrThrow(res);
}

export async function collectAdminReservation(reservationId: string): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/reservations/${encodeURIComponent(reservationId)}/collect`, {
    method: 'POST',
    headers,
  });
  return parseJsonOrThrow(res);
}

export async function arriveAdminReservation(reservationId: string): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/reservations/${encodeURIComponent(reservationId)}/arrive`, {
    method: 'POST',
    headers,
  });
  return parseJsonOrThrow(res);
}

export async function waiveAdminReservationFee(
  reservationId: string,
  reason: string,
): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/admin/reservations/${encodeURIComponent(reservationId)}/waive-fee`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason }),
    },
  );
  return parseJsonOrThrow(res);
}

export async function refundAdminReservation(
  reservationId: string,
  method: RefundMethod,
): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/reservations/${encodeURIComponent(reservationId)}/refund`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ method }),
  });
  return parseJsonOrThrow(res);
}

export async function removeAdminReservation(
  reservationId: string,
  reason: string,
): Promise<{
  reservation: ServerOrderPayload;
  serverNow: number;
  userNotification: { userId: string; title: string; message: string };
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/reservations/${encodeURIComponent(reservationId)}/remove`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAdminOrders(): Promise<{
  serverNow: number;
  orders: ServerOrderPayload[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/orders', { headers });
  return parseJsonOrThrow(res);
}

export async function updateAdminOrderTracking(
  orderId: string,
  step: OrderTrackingStep,
): Promise<{ order: ServerOrderPayload }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/tracking`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ step }),
  });
  return parseJsonOrThrow(res);
}

export async function validateServerImei(
  imei: string,
  imei2?: string,
): Promise<{
  valid: boolean;
  imeiMasked: string;
  imei2Masked?: string;
  ownershipStatus: OwnershipCheckStatus;
  note: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/imei/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ imei, ...(imei2 ? { imei2 } : {}) }),
  });
  return parseJsonOrThrow(res);
}

export async function markServerPaymentFailed(
  internalOrderId: string,
  reason?: string,
): Promise<{ order: ServerOrderPayload }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/payments/mark-failed', {
    method: 'POST',
    headers,
    body: JSON.stringify({ internalOrderId, reason }),
  });
  return parseJsonOrThrow(res);
}

export async function markServerPaymentPending(
  internalOrderId: string,
): Promise<{ order: ServerOrderPayload }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/payments/mark-pending', {
    method: 'POST',
    headers,
    body: JSON.stringify({ internalOrderId }),
  });
  return parseJsonOrThrow(res);
}

export async function syncAdminPhoneStrict(params: {
  phoneId: number;
  name?: string;
  priceInr: number;
  status?: PhoneStatus;
  imei?: string;
  imei2?: string;
  submissionId?: string;
  ownershipStatus?: OwnershipCheckStatus;
  hidden?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/payments/sync-admin-phone', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error || `Catalog check failed (${res.status})` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach catalog verification server.',
    };
  }
}

export async function syncAdminPhoneToServer(params: {
  phoneId: number;
  name?: string;
  priceInr: number;
  status?: PhoneStatus;
  imei?: string;
  imei2?: string;
  submissionId?: string;
  ownershipStatus?: OwnershipCheckStatus;
  hidden?: boolean;
}): Promise<void> {
  await syncAdminPhoneStrict(params);
}

export async function resetServerDemoLocks(): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/payments/reset-demo', {
      method: 'POST',
      headers,
    });
  } catch {
    // Ignore when Razorpay keys disable demo reset or signed out
  }
}

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    if ('Razorpay' in window) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}
