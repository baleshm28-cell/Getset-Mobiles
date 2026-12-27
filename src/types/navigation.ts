export type ThemeMode = 'dark' | 'light';

export type VisualTheme = 'glass' | 'legacy';

export type PreviewRole = 'user' | 'admin' | 'developer';

export type ScreenState = 'ready' | 'loading' | 'empty' | 'error';

export type PhoneCondition = 'Excellent' | 'Very good' | 'Good' | 'Fair';

export type PhoneStatus = 'Available' | 'Reserved' | 'Sold';

export type PhotoSide = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export type PhotoKind = 'unit' | 'reference';

export interface PhonePhotoSlot {
  side: PhotoSide;
  url: string;
  kind: PhotoKind;
  caption?: string;
}

export type UserRouteId =
  | 'login'
  | 'home'
  | 'detail'
  | 'sell'
  | 'about'
  | 'cart'
  | 'wishlist'
  | 'orders'
  | 'support'
  | 'profile'
  | 'checkout'
  | 'payment-success'
  | 'bill';

export type AdminRouteId =
  | 'admin-dashboard'
  | 'admin-phones'
  | 'admin-orders'
  | 'admin-reservations'
  | 'admin-requests'
  | 'admin-returns'
  | 'admin-customers'
  | 'admin-reviews'
  | 'admin-support'
  | 'admin-reports'
  | 'admin-price-advisor'
  | 'admin-shop-profile'
  | 'admin-faqs'
  | 'admin-maintenance';

export type DeveloperRouteId = 'developer-panel';

export type RouteId = UserRouteId | AdminRouteId | DeveloperRouteId;

export type PaymentMethod = 'UPI' | 'Card';

export type ReservationStatus = 'Reserved' | 'Cancelled' | 'Expired' | 'Completed';

export type OrderTrackingStep = 0 | 1 | 2 | 3;

export const ORDER_TRACKING_STEPS = [
  'Confirmed',
  'Shipped',
  'Out for delivery',
  'Delivered',
] as const;

export const PHOTO_SIDES: { id: PhotoSide; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
];

export const CONDITION_MEANINGS: Record<PhoneCondition, string> = {
  Excellent: 'Minimal or no visible signs of use on screen and body; tested working.',
  'Very good': 'Light micro-scratches only visible up close; screen and functions intact.',
  Good: 'Visible everyday scratches or light scuffs on frame/body; fully functional.',
  Fair: 'Noticeable cosmetic wear or marks; any known faults must be listed below.',
};

export type OwnershipCheckStatus = 'Pending check' | 'Verified' | 'Not verified';

export interface PhoneColorVariant {
  id: string;
  name: string;
  hex: string;
  frontUrl?: string;
  backUrl?: string;
}

export interface PhoneItem {
  id: number;
  name: string;
  brand: string;
  colour?: string;
  colorVariants?: PhoneColorVariant[];
  ramGb?: number;
  storageGb?: number;
  ageMonths?: number;
  condition: PhoneCondition;
  conditionMeaning?: string;
  priceInr: number;
  status: PhoneStatus;
  // Core hardware specs (never guessed — undefined renders "Not provided")
  displayInches?: number;
  displayDetails?: string;
  processor?: string;
  cameraMp?: number;
  cameraDetails?: string;
  batteryMah?: number;
  os?: string;
  network?: string;
  simType?: string;
  // Used-unit condition & provenance
  batteryHealthPct?: number;
  repairs?: string;
  replacedParts?: string;
  knownFaults?: string;
  warranty?: string;
  boxIncluded?: boolean;
  chargerIncluded?: boolean;
  billIncluded?: boolean;
  sellerType?: string;
  // Masked IMEIs & ownership check (admin-only visibility; full IMEIs are never stored)
  imeiMasked?: string;
  imei2Masked?: string;
  ownershipStatus?: OwnershipCheckStatus;
  /** Admin-only reference to the verified server sell submission record; excluded from public /phones docs. */
  submissionId?: string;
  // Media: actual unit photos (shown first, with scratch notes) + optional model reference photos
  accentHex: string;
  hidden?: boolean;
  unitPhotos?: PhonePhotoSlot[];
  referencePhotos?: PhonePhotoSlot[];
  frontPhotoUrl?: string;
  backPhotoUrl?: string;
  photoSourceNote: string;
}

export type SortOption = 'new' | 'old' | 'low' | 'high';

export type PriceBandId = 'under-10k' | '10k-20k' | '20k-40k' | 'premium';

export interface CatalogFilters {
  query: string;
  brand: string;
  minRamGb: number;
  minStorageGb: number;
  maxAgeMonths: number;
  condition: '' | PhoneCondition;
  minPriceInr?: number;
  maxPriceInr: number;
  priceBand?: PriceBandId;
  sort: SortOption;
}

export interface SampleOrderTrack {
  id: string;
  phoneName: string;
  kind: 'Order';
  step: OrderTrackingStep;
  note: string;
}

export interface ReservationBill {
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

export type ReturnStatus = 'none' | 'requested' | 'accepted' | 'rejected';

export type RefundStatus = 'none' | 'processing' | 'refunded' | 'tbd' | 'not_applicable';

export type RefundMethod = 'Online (test mode)' | 'Cash';

export interface ShopProfile {
  ownerName: string;
  shopName: string;
  fullAddress: string;
  phone: string;
  hours: string;
  ownerPhotoUrl?: string;
  shopPhotoUrl?: string;
  lat: number;
  lng: number;
  isSample?: boolean;
  updatedAt: number;
}

export interface PhoneReview {
  id: string;
  phoneId: number;
  phoneName: string;
  userId: string;
  userName: string;
  orderId: string;
  rating: number;
  comment: string;
  hidden?: boolean;
  hideReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AdminCustomerSummary {
  userId: string;
  customerName: string;
  mobileMasked?: string;
  ordersCount: number;
  reservationsCount: number;
  completedSpendInr: number;
  lastActivityAt: number;
}

export interface OrderRecord {
  id: string;
  phoneId: number;
  phoneName: string;
  kind: 'Order' | 'Reservation';
  amountPaidInr: number;
  totalPriceInr: number;
  paymentMethod: PaymentMethod;
  dateLabel: string;
  note: string;
  pinCode?: string;
  /** Tracking step applies strictly to kind === 'Order'. Never shown for Reservations. */
  step: OrderTrackingStep;
  // Order cancellation (allowed strictly before shipping, i.e., step === 0)
  orderCancelled?: boolean;
  cancelledAt?: number;
  // Reservation-specific lifecycle & server timestamps
  reservationStatus?: ReservationStatus;
  reservedAt?: number;
  expiresAt?: number;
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
  // Invoice & payment metadata
  invoiceNo?: string;
  paymentId?: string;
  // Return workflow (Orders only)
  returnRequested?: boolean;
  returnStatus?: ReturnStatus;
  returnId?: string;
  returnReason?: string;
  returnAdminNote?: string;
  returnRefundMethod?: RefundMethod;
  bill?: ReservationBill;
  balancePaid?: boolean;
}

export interface ReservationFormInput {
  customerName: string;
  mobile: string;
  address: string;
  paymentMethod: PaymentMethod;
}

export type RepairType =
  | 'none'
  | 'screen_authorized'
  | 'screen_third_party'
  | 'battery_replaced'
  | 'camera_repaired'
  | 'motherboard_repaired'
  | 'other';

export type AccessoryType = 'box' | 'bill' | 'charger' | 'cable';

export type EstimateAiStatus =
  | 'used'
  | 'unavailable_fallback'
  | 'unsure_manual_review'
  | 'not_needed';

export interface GroundingSource {
  url: string;
  title?: string;
}

export interface SmartEstimateResult {
  estimateMinInr: number;
  estimateMaxInr: number;
  recommendedInr: number;
  basis: 'past_sales' | 'admin_rules' | 'ai_assisted';
  isRoughEstimate: boolean;
  sampleSalesCount: number;
  reasons: string[];
  inspectionChecklist?: string[];
  noteRiskFlags?: string[];
  negotiableNote: string;
  valuationId: string;
  createdAt: number;
  aiStatus: EstimateAiStatus;
  needsManualReview: boolean;
  statusMessage?: string;
  groundingUsed?: boolean;
  groundingStatus?: 'used' | 'unavailable_fallback' | 'billing_required' | 'not_configured';
  groundingDate?: number;
  groundingNotice?: string;
  groundingSummary?: string;
  groundingSources?: GroundingSource[];
  marketReferenceRangeInr?: { min: number; max: number };
}

export type CeirStatus =
  | 'not_checked'
  | 'manual_check_required'
  | 'clear'
  | 'blacklisted'
  | 'duplicate'
  | 'mismatched';

export type VerificationDocStatus = 'missing' | 'pending' | 'verified' | 'mismatched';
export type PhysicalInspectionStatus = 'pending' | 'passed' | 'failed' | 'mismatched';
export type FraudRiskLevel = 'low' | 'medium' | 'high' | 'blocked';

export interface FraudFlagPayload {
  code: string;
  severity: 'info' | 'warning' | 'critical' | 'blocker';
  message: string;
}

export type SellRequestStatus =
  | 'New'
  | 'Submitted'
  | 'IMEI Check'
  | 'Inspection'
  | 'Changes Requested'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Paid';

export interface SellRequestRecord {
  id: string;
  userId?: string;
  valuationId?: string;
  isSample?: boolean;
  modelName: string;
  brand: string;
  ramGb: number;
  storageGb: number;
  boughtPriceInr: number;
  ageMonths: number;
  condition: PhoneCondition;
  hasBoxAndBill: boolean;
  description: string;
  photoNames: string[];
  unitPhotoUrls?: string[];
  hasVideo: boolean;
  videoName?: string;
  videoUrl?: string;
  estimatedPriceInr: number;
  estimateMinInr?: number;
  estimateMaxInr?: number;
  recommendedInr?: number;
  estimateBasis?: string;
  estimateReasons?: string[];
  inspectionChecklist?: string[];
  noteRiskFlags?: string[];
  needsManualReview?: boolean;
  estimateStatusMessage?: string;
  repairsList?: RepairType[];
  accessoriesList?: AccessoryType[];
  askingPriceInr: number;
  finalPriceInr?: number;
  inspectedAt?: number;
  inspectionNote?: string;
  changesRequestedNote?: string;
  consentGiven?: boolean;
  status: SellRequestStatus;
  rejectReason?: string;
  submittedDate: string;
  // Masked IMEIs & ownership verification (IMEI/bills/IDs visible strictly to authorized Admin)
  hasDualSim?: boolean;
  imeiMasked?: string;
  imei2Masked?: string;
  ownershipStatus?: OwnershipCheckStatus;
  // Purchase bill, seller ID, CEIR & fraud screening (masked/status only — no PII or full IMEI stored)
  billProvided?: boolean;
  billRefSummary?: string;
  billStatus?: VerificationDocStatus;
  sellerIdType?: string;
  sellerIdMasked?: string;
  sellerIdStatus?: VerificationDocStatus;
  ceirStatus?: CeirStatus;
  ceir2Status?: CeirStatus;
  ceirCheckedAt?: number;
  ceirReferenceId?: string;
  physicalInspectionStatus?: PhysicalInspectionStatus;
  fraudRiskLevel?: FraudRiskLevel;
  fraudRiskScore?: number;
  fraudFlags?: FraudFlagPayload[];
  fraudAiSummary?: string;
  blockedFromApproval?: boolean;
  blockReasons?: string[];
  publicReferenceSummary?: string;
  publicReferenceSources?: GroundingSource[];
  groundingSummary?: string;
  groundingSourceUrls?: string[];
  // Seller status timeline & payout record
  statusNote?: string;
  payoutAmountInr?: number;
  payoutRef?: string;
  payoutStatus?: 'Pending' | 'Paid' | 'TBD';
  payoutDate?: string;
}

export interface SupportTicket {
  id: string;
  message: string;
  reply: string;
  status: 'Open' | 'Replied';
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  kind: 'info' | 'warning' | 'success';
  createdAt: number;
  read: boolean;
}

export interface ListingReportPayload {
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
