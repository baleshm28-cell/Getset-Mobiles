import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  MessageSquareWarning,
  Package,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Store,
  Table2,
  Trash2,
  Users,
  Video,
  Wrench,
} from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import { getEffectiveServerNow } from '../lib/countdown';
import {
  fetchPublicAiStatus,
  syncAdminCatalogToPinecone,
  testAdminAiConnections,
  type AdminAiConnectionTestResult,
  type PublicAiStatus,
} from '../lib/aiStatusApi';
import {
  fetchCalibrationHistory,
  fetchCalibrationInsights,
  fetchValuationRules,
  recordFinalInspectedPrice,
  updateServerValuationRules,
  type CalibrationHistoryItem,
  type CalibrationInsightsData,
  type ValuationRulesData,
} from '../lib/estimatorApi';
import {
  loadCalibrationHistoryFromFirestore,
  loadValuationRulesFromFirestore,
  saveCalibrationRecordToFirestore,
  saveValuationRulesToFirestore,
} from '../lib/estimatorFirestore';
import {
  addFraudBlacklistEntry,
  fetchAdminPublicReference,
  fetchFraudBlacklist,
  runAdminCeirCheck,
  type BlacklistEntryPayload,
  type PublicMarketReferencePayload,
} from '../lib/fraudApi';
import {
  fetchAdminDemandInsights,
  fetchAdminListingReports,
  fetchSalesReport,
  reviewAdminListingReport,
  type SalesDemandInsightsPayload,
  type SalesReportPayload,
  type ServerReturnPayload,
} from '../lib/operationsApi';
import {
  fetchAdminOrders,
  fetchAdminReservations,
  validateServerImei,
  type ServerOrderPayload,
} from '../lib/paymentsApi';
import {
  fetchAdminRecommendationAnalytics,
  hydrateAdminRecommendationAnalytics,
  type RecommendationAdminAnalyticsData,
} from '../lib/recommendationsApi';
import {
  loadRecommendationAnalyticsFromFirestore,
  saveRecommendationAnalyticsToFirestore,
} from '../lib/recommendationsFirestore';
import {
  PHOTO_SIDES,
  type AdminRouteId,
  type CeirStatus,
  type ListingReportPayload,
  type OwnershipCheckStatus,
  type PhoneCondition,
  type PhoneItem,
  type PhonePhotoSlot,
  type PhoneStatus,
  type PhotoSide,
  type PhysicalInspectionStatus,
  type RefundMethod,
  type ScreenState,
  type SellRequestRecord,
  type SellRequestStatus,
  type ShopProfile,
  type SupportTicket,
  type VerificationDocStatus,
} from '../types/navigation';
import { AdminFaqsView } from './AdminFaqsView';
import {
  AdminCustomersSection,
  AdminOrdersSection,
  AdminPriceAdvisorSection,
  AdminReservationsSection,
  AdminReturnsSection,
  AdminReviewsSection,
} from './AdminReviewsAndCustomers';
import { AdminSalesCharts } from './AdminSalesCharts';
import { AdminShopMap } from './AdminShopMap';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

const CONDITIONS: PhoneCondition[] = ['Excellent', 'Very good', 'Good', 'Fair'];
const STATUSES: PhoneStatus[] = ['Available', 'Reserved', 'Sold'];
const SELLER_STAGES: ('All' | SellRequestStatus)[] = [
  'All',
  'New',
  'Submitted',
  'IMEI Check',
  'Inspection',
  'Changes Requested',
  'Approved',
  'Rejected',
  'Paid',
];

export interface AdminPhoneInput {
  id?: number;
  name: string;
  brand: string;
  colour?: string;
  priceInr: number;
  ageMonths: number;
  ramGb: number;
  storageGb: number;
  displayInches: number;
  processor?: string;
  cameraMp: number;
  batteryMah: number;
  os?: string;
  network?: string;
  simType?: string;
  batteryHealthPct?: number;
  repairs?: string;
  replacedParts?: string;
  knownFaults?: string;
  warranty?: string;
  boxIncluded?: boolean;
  chargerIncluded?: boolean;
  billIncluded?: boolean;
  sellerType?: string;
  imeiRawForServer?: string;
  imei2RawForServer?: string;
  imeiMasked?: string;
  imei2Masked?: string;
  ownershipStatus?: OwnershipCheckStatus;
  submissionId?: string;
  unitPhotos?: PhonePhotoSlot[];
  hidden?: boolean;
  condition: PhoneCondition;
  status: PhoneStatus;
}

interface AdminViewsProps {
  route: AdminRouteId;
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onNavigate: (route: AdminRouteId) => void;
  phones: PhoneItem[];
  returns: ServerReturnPayload[];
  sellRequests: SellRequestRecord[];
  tickets: SupportTicket[];
  announcement: string;
  maintenanceActive: boolean;
  maintenanceKeyVersion: number;
  maintenanceDevCount: number;
  accessKey: string;
  lastDevNote: string;
  serverOffsetMs?: number;
  shopProfile?: ShopProfile | null;
  onShopProfileUpdated?: (profile: ShopProfile) => void;
  onSavePhone: (input: AdminPhoneInput) => Promise<string | null> | void;
  onUpdatePrice: (phoneId: number, priceInr: number) => void;
  onTogglePhoneHidden?: (phoneId: number, hidden: boolean) => void;
  onDeletePhone: (phoneId: number) => void;
  onPublishAnnouncement: (message: string) => void;
  onReviewSellRequest: (
    id: string,
    decision:
      | 'New'
      | 'IMEI Check'
      | 'Inspection'
      | 'Changes Requested'
      | 'Under Review'
      | 'Approved'
      | 'Rejected'
      | 'Paid',
    reason: string,
    payoutAmountInr?: number,
    payoutRef?: string,
    finalPriceInr?: number,
    verification?: {
      ceirStatus?: CeirStatus;
      ceir2Status?: CeirStatus;
      ceirCheckedDate?: string;
      ceirReferenceId?: string;
      billStatus?: VerificationDocStatus;
      sellerIdStatus?: VerificationDocStatus;
      physicalInspectionStatus?: PhysicalInspectionStatus;
    },
  ) => Promise<string | null> | void;
  onAdminReservationCollected?: (reservation: ServerOrderPayload) => void;
  onOrderUpdatedFromAdmin?: (order: ServerOrderPayload) => void;
  onAdminNotifyUser?: (title: string, message: string) => void;
  onReviewReturn: (
    returnId: string,
    status: 'accepted' | 'rejected',
    adminNote: string,
    refundMethod?: RefundMethod,
    refundStatus?: 'pending' | 'processing' | 'refunded',
  ) => Promise<string | null>;
  onReplyTicket: (ticketId: string, reply: string) => Promise<string | null>;
  onEnableOrRotateMaintenance: () => Promise<string | null>;
  onDisableMaintenance: () => Promise<string | null>;
  onCopyKey: () => void;
  onSwitchToDeveloper: () => void;
}

const SECTION_META: Record<
  AdminRouteId,
  { title: string; subtitle: string; icon: typeof LayoutDashboard }
> = {
  'admin-dashboard': {
    title: 'Admin Home',
    subtitle: 'Live shop metrics, active queues, recent activity & quick actions.',
    icon: LayoutDashboard,
  },
  'admin-phones': {
    title: 'Inventory',
    subtitle: 'Grid and table management for listings, prices, visibility & specs.',
    icon: Smartphone,
  },
  'admin-orders': {
    title: 'Orders',
    subtitle: 'Inspect verified orders, update delivery stages & cancel pre-shipping.',
    icon: Package,
  },
  'admin-reservations': {
    title: 'Reservations',
    subtitle: '24-hour holds, shop arrivals, fee waivers, refunds & safe removal.',
    icon: Clock,
  },
  'admin-requests': {
    title: 'Seller Requests',
    subtitle: 'Verify seller photos, videos, IMEI checks & inspection stages.',
    icon: ClipboardList,
  },
  'admin-returns': {
    title: 'Returns & Refunds',
    subtitle: 'Decide return requests and record test-mode or cash refunds.',
    icon: RotateCcw,
  },
  'admin-customers': {
    title: 'Customers',
    subtitle: 'Buyer profiles, order counts & active reservations.',
    icon: Users,
  },
  'admin-reviews': {
    title: 'Reviews',
    subtitle: 'Moderate verified buyer ratings & hide abusive feedback.',
    icon: MessageSquareWarning,
  },
  'admin-support': {
    title: 'Support & FAQs',
    subtitle: 'Reply to customer queries, reported listings & Mobii FAQs.',
    icon: Headphones,
  },
  'admin-reports': {
    title: 'Sales Insights',
    subtitle: 'Weekly and monthly graphs, top sold phones & demand analytics.',
    icon: BarChart3,
  },
  'admin-price-advisor': {
    title: 'Price Advisor',
    subtitle: 'Search-grounded valuation comparator, calibration & rules.',
    icon: Sparkles,
  },
  'admin-shop-profile': {
    title: 'Shop Profile',
    subtitle: 'Owner details, storefront address for bills & OpenStreetMap pin.',
    icon: Store,
  },
  'admin-faqs': {
    title: 'Mobii FAQs & Pinecone',
    subtitle: 'Approved help entries synced with Gemini embeddings & Pinecone.',
    icon: BookOpen,
  },
  'admin-maintenance': {
    title: 'Maintenance',
    subtitle: 'Toggle maintenance banner and rotate developer access keys.',
    icon: Wrench,
  },
};

function getMissingSellerItems(req: SellRequestRecord): string[] {
  const missing: string[] = [];
  if (!req.unitPhotoUrls?.length && !req.photoNames.length) missing.push('Unit photos');
  if (!req.hasVideo) missing.push('Short video clip');
  if (!req.imeiMasked) missing.push('IMEI 1');
  if (req.hasDualSim && !req.imei2Masked) missing.push('IMEI 2 (Dual-SIM)');
  if (!req.billProvided && req.billStatus !== 'verified') missing.push('Purchase bill');
  if (!req.sellerIdMasked && req.sellerIdStatus !== 'verified') missing.push('Seller ID');
  if (req.ceirStatus !== 'clear') missing.push('CEIR Clear check');
  if (req.physicalInspectionStatus !== 'passed') missing.push('Physical inspection Passed');
  return missing;
}

export function AdminViews({
  route,
  screenState,
  onChangeState,
  onNavigate,
  phones,
  returns,
  sellRequests,
  tickets,
  announcement,
  maintenanceActive,
  maintenanceKeyVersion,
  maintenanceDevCount,
  accessKey,
  lastDevNote,
  serverOffsetMs = 0,
  shopProfile,
  onShopProfileUpdated,
  onSavePhone,
  onUpdatePrice,
  onTogglePhoneHidden,
  onDeletePhone,
  onPublishAnnouncement,
  onReviewSellRequest,
  onAdminReservationCollected,
  onOrderUpdatedFromAdmin,
  onAdminNotifyUser,
  onReviewReturn,
  onReplyTicket,
  onEnableOrRotateMaintenance,
  onDisableMaintenance,
  onCopyKey,
  onSwitchToDeveloper,
}: AdminViewsProps) {
  // Inventory form & view state
  const [invView, setInvView] = useState<'grid' | 'table'>('grid');
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState<'all' | PhoneStatus | 'hidden'>('all');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formName, setFormName] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formAge, setFormAge] = useState('6');
  const [formRam, setFormRam] = useState('8');
  const [formStorage, setFormStorage] = useState('128');
  const [formDisplay, setFormDisplay] = useState('6.5');
  const [formCamera, setFormCamera] = useState('50');
  const [formBattery, setFormBattery] = useState('5000');
  const [formCondition, setFormCondition] = useState<PhoneCondition>('Good');
  const [formStatus, setFormStatus] = useState<PhoneStatus>('Available');
  const [formColour, setFormColour] = useState('');
  const [formProcessor, setFormProcessor] = useState('');
  const [formOs, setFormOs] = useState('');
  const [formNetwork, setFormNetwork] = useState('');
  const [formSimType, setFormSimType] = useState('');
  const [formBatteryHealth, setFormBatteryHealth] = useState('');
  const [formRepairs, setFormRepairs] = useState('');
  const [formReplacedParts, setFormReplacedParts] = useState('');
  const [formKnownFaults, setFormKnownFaults] = useState('');
  const [formWarranty, setFormWarranty] = useState('');
  const [formSellerType, setFormSellerType] = useState('');
  const [formBox, setFormBox] = useState<'' | 'yes' | 'no'>('');
  const [formCharger, setFormCharger] = useState<'' | 'yes' | 'no'>('');
  const [formBill, setFormBill] = useState<'' | 'yes' | 'no'>('');
  const [formImeiInput, setFormImeiInput] = useState('');
  const [formImeiMasked, setFormImeiMasked] = useState('');
  const [formImei2Input, setFormImei2Input] = useState('');
  const [formImei2Masked, setFormImei2Masked] = useState('');
  const [formImeiMsg, setFormImeiMsg] = useState('');
  const [formOwnership, setFormOwnership] = useState<OwnershipCheckStatus>('Pending check');
  const [formSubmissionId, setFormSubmissionId] = useState('');
  const [formUnitUrls, setFormUnitUrls] = useState<Partial<Record<PhotoSide, string>>>({});
  const [formUnitCaptions, setFormUnitCaptions] = useState<Partial<Record<PhotoSide, string>>>({});
  const [formError, setFormError] = useState('');
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const [priceError, setPriceError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState(announcement);

  // Seller requests filters & verification drafts
  const [reqView, setReqView] = useState<'cards' | 'table'>('cards');
  const [reqSearch, setReqSearch] = useState('');
  const [reqStageFilter, setReqStageFilter] = useState<'All' | SellRequestStatus>('All');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [payoutRefs, setPayoutRefs] = useState<Record<string, string>>({});
  const [finalPriceDrafts, setFinalPriceDrafts] = useState<Record<string, string>>({});
  const [inspectedError, setInspectedError] = useState('');
  const [ceirDrafts, setCeirDrafts] = useState<Record<string, CeirStatus>>({});
  const [ceir2Drafts, setCeir2Drafts] = useState<Record<string, CeirStatus>>({});
  const [ceirDateDrafts, setCeirDateDrafts] = useState<Record<string, string>>({});
  const [ceirRefDrafts, setCeirRefDrafts] = useState<Record<string, string>>({});
  const [billStatusDrafts, setBillStatusDrafts] = useState<Record<string, VerificationDocStatus>>({});
  const [sellerIdStatusDrafts, setSellerIdStatusDrafts] = useState<Record<string, VerificationDocStatus>>({});
  const [inspectionStatusDrafts, setInspectionStatusDrafts] = useState<Record<string, PhysicalInspectionStatus>>({});
  const [ceirLookupInputs, setCeirLookupInputs] = useState<Record<string, string>>({});
  const [ceirLookupMsgs, setCeirLookupMsgs] = useState<Record<string, string>>({});
  const [ceirLookupBusyId, setCeirLookupBusyId] = useState<string | null>(null);
  const [publicRefDrafts, setPublicRefDrafts] = useState<Record<string, PublicMarketReferencePayload>>({});
  const [publicRefBusyId, setPublicRefBusyId] = useState<string | null>(null);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [blacklistEntries, setBlacklistEntries] = useState<BlacklistEntryPayload[]>([]);
  const [blacklistImei, setBlacklistImei] = useState('');
  const [blacklistReason, setBlacklistReason] = useState('');
  const [blacklistMsg, setBlacklistMsg] = useState('');
  const [blacklistBusy, setBlacklistBusy] = useState(false);

  // Support, Orders, Reservations, Reports & Advisor state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyError, setReplyError] = useState('');
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [supportSearch, setSupportSearch] = useState('');
  const [supportTab, setSupportTab] = useState<'tickets' | 'reports' | 'faqs'>('tickets');

  const [adminReservations, setAdminReservations] = useState<ServerOrderPayload[]>([]);
  const [adminFullOrders, setAdminFullOrders] = useState<ServerOrderPayload[]>([]);
  const [listingReports, setListingReports] = useState<ListingReportPayload[]>([]);
  const [opsBusyId, setOpsBusyId] = useState<string | null>(null);

  const [valuationRules, setValuationRules] = useState<ValuationRulesData | null>(null);
  const [savingRules, setSavingRules] = useState(false);
  const [rulesSuccessMsg, setRulesSuccessMsg] = useState('');
  const [rulesErrorMsg, setRulesErrorMsg] = useState('');
  const [calibrationHistory, setCalibrationHistory] = useState<CalibrationHistoryItem[]>([]);
  const [calibrationInsights, setCalibrationInsights] = useState<CalibrationInsightsData | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const [reportPeriod, setReportPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [reportData, setReportData] = useState<SalesReportPayload | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [demandInsights, setDemandInsights] = useState<SalesDemandInsightsPayload | null>(null);
  const [recAnalytics, setRecAnalytics] = useState<RecommendationAdminAnalyticsData | null>(null);

  const [aiStatus, setAiStatus] = useState<PublicAiStatus | null>(null);
  const [aiTestResult, setAiTestResult] = useState<AdminAiConnectionTestResult | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiSyncing, setAiSyncing] = useState(false);
  const [aiActionMsg, setAiActionMsg] = useState('');
  const [aiActionError, setAiActionError] = useState('');
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintError, setMaintError] = useState('');

  const loadCalibrationHistory = useCallback(async () => {
    try {
      const [srvRes, fsRes] = await Promise.allSettled([
        fetchCalibrationHistory(),
        loadCalibrationHistoryFromFirestore(),
      ]);
      const merged = new Map<string, CalibrationHistoryItem>();
      if (fsRes.status === 'fulfilled' && fsRes.value) {
        for (const item of fsRes.value) merged.set(item.sellRequestId || item.id, item);
      }
      if (srvRes.status === 'fulfilled') {
        for (const item of srvRes.value) {
          const key = item.sellRequestId || item.id;
          merged.set(key, { ...(merged.get(key) ?? item), ...item });
        }
      }
      setCalibrationHistory(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
    } catch {
      // Ignore offline calibration read
    }
  }, []);

  const loadAdminOps = useCallback(async () => {
    const [resData, ordData, repData] = await Promise.allSettled([
      fetchAdminReservations(),
      fetchAdminOrders(),
      fetchAdminListingReports(),
    ]);
    if (resData.status === 'fulfilled') setAdminReservations(resData.value.reservations);
    if (ordData.status === 'fulfilled') setAdminFullOrders(ordData.value.orders);
    if (repData.status === 'fulfilled') setListingReports(repData.value);
  }, []);

  const loadReportsData = useCallback(async (period: 'weekly' | 'monthly') => {
    setReportLoading(true);
    setReportError('');
    try {
      const [rep, dem] = await Promise.allSettled([
        fetchSalesReport(period),
        fetchAdminDemandInsights(period, true),
      ]);
      if (rep.status === 'fulfilled') setReportData(rep.value);
      else setReportError(rep.reason instanceof Error ? rep.reason.message : 'Report load failed.');
      if (dem.status === 'fulfilled') setDemandInsights(dem.value);
    } finally {
      setReportLoading(false);
    }
  }, []);

  const loadRecommendationAnalytics = useCallback(async () => {
    try {
      const [srvRes, fsRes] = await Promise.allSettled([
        fetchAdminRecommendationAnalytics(),
        loadRecommendationAnalyticsFromFirestore(),
      ]);
      const srvData = srvRes.status === 'fulfilled' ? srvRes.value : null;
      const fsData = fsRes.status === 'fulfilled' ? fsRes.value : null;
      if (fsData && srvData && (fsData.viewedCount ?? 0) > srvData.viewedCount) {
        const merged = await hydrateAdminRecommendationAnalytics(fsData);
        if (merged) {
          setRecAnalytics(merged);
          return;
        }
      }
      if (srvData) {
        setRecAnalytics(srvData);
        if (srvData.hasRecordedEvents) void saveRecommendationAnalyticsToFirestore(srvData);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const loadAdminValuationRules = useCallback(async () => {
    const [srvRes, fsRes] = await Promise.allSettled([
      fetchValuationRules(),
      loadValuationRulesFromFirestore(),
    ]);
    const srvRules = srvRes.status === 'fulfilled' ? srvRes.value : null;
    const fsRules = fsRes.status === 'fulfilled' ? fsRes.value : null;
    if (fsRules && (!srvRules || fsRules.updatedAt > srvRules.updatedAt)) {
      setValuationRules(fsRules);
    } else if (srvRules) {
      setValuationRules(srvRules);
    }
  }, []);

  const loadBlacklist = useCallback(async () => {
    try {
      setBlacklistEntries(await fetchFraudBlacklist());
    } catch {
      // Ignore if signed out
    }
  }, []);

  useEffect(() => {
    if (screenState !== 'ready') return;
    if (
      route === 'admin-dashboard' ||
      route === 'admin-orders' ||
      route === 'admin-reservations' ||
      route === 'admin-support'
    ) {
      void loadAdminOps();
    }
    if (route === 'admin-dashboard' || route === 'admin-reports') {
      void loadReportsData(reportPeriod);
      void loadRecommendationAnalytics();
    }
    if (route === 'admin-dashboard') {
      void fetchPublicAiStatus().then(setAiStatus).catch(() => {});
    }
    if (route === 'admin-requests' || route === 'admin-price-advisor') {
      void loadAdminValuationRules();
      void loadCalibrationHistory();
      if (route === 'admin-requests') void loadBlacklist();
    }
  }, [
    loadAdminOps,
    loadAdminValuationRules,
    loadBlacklist,
    loadCalibrationHistory,
    loadRecommendationAnalytics,
    loadReportsData,
    reportPeriod,
    route,
    screenState,
  ]);

  const resetPhoneForm = () => {
    setEditingId(null);
    setFormName('');
    setFormBrand('');
    setFormPrice('');
    setFormAge('6');
    setFormRam('8');
    setFormStorage('128');
    setFormDisplay('6.5');
    setFormCamera('50');
    setFormBattery('5000');
    setFormCondition('Good');
    setFormStatus('Available');
    setFormColour('');
    setFormProcessor('');
    setFormOs('');
    setFormNetwork('');
    setFormSimType('');
    setFormBatteryHealth('');
    setFormRepairs('');
    setFormReplacedParts('');
    setFormKnownFaults('');
    setFormWarranty('');
    setFormSellerType('');
    setFormBox('');
    setFormCharger('');
    setFormBill('');
    setFormImeiInput('');
    setFormImeiMasked('');
    setFormImei2Input('');
    setFormImei2Masked('');
    setFormImeiMsg('');
    setFormOwnership('Pending check');
    setFormSubmissionId('');
    setFormUnitUrls({});
    setFormUnitCaptions({});
    setFormError('');
  };

  const startEditPhone = (phone: PhoneItem) => {
    setEditingId(phone.id);
    setFormName(phone.name);
    setFormBrand(phone.brand);
    setFormPrice(String(phone.priceInr));
    setFormAge(String(phone.ageMonths ?? 0));
    setFormRam(String(phone.ramGb ?? 8));
    setFormStorage(String(phone.storageGb ?? 128));
    setFormDisplay(String(phone.displayInches ?? 6.5));
    setFormCamera(String(phone.cameraMp ?? 50));
    setFormBattery(String(phone.batteryMah ?? 5000));
    setFormCondition(phone.condition);
    setFormStatus(phone.status);
    setFormColour(phone.colour ?? '');
    setFormProcessor(phone.processor ?? '');
    setFormOs(phone.os ?? '');
    setFormNetwork(phone.network ?? '');
    setFormSimType(phone.simType ?? '');
    setFormBatteryHealth(phone.batteryHealthPct !== undefined ? String(phone.batteryHealthPct) : '');
    setFormRepairs(phone.repairs ?? '');
    setFormReplacedParts(phone.replacedParts ?? '');
    setFormKnownFaults(phone.knownFaults ?? '');
    setFormWarranty(phone.warranty ?? '');
    setFormSellerType(phone.sellerType ?? '');
    setFormBox(phone.boxIncluded === undefined ? '' : phone.boxIncluded ? 'yes' : 'no');
    setFormCharger(phone.chargerIncluded === undefined ? '' : phone.chargerIncluded ? 'yes' : 'no');
    setFormBill(phone.billIncluded === undefined ? '' : phone.billIncluded ? 'yes' : 'no');
    setFormImeiInput('');
    setFormImeiMasked(phone.imeiMasked ?? '');
    setFormImei2Input('');
    setFormImei2Masked(phone.imei2Masked ?? '');
    setFormImeiMsg('');
    setFormOwnership(phone.ownershipStatus ?? 'Pending check');
    setFormSubmissionId(phone.submissionId ?? '');
    const urlMap: Partial<Record<PhotoSide, string>> = {};
    const capMap: Partial<Record<PhotoSide, string>> = {};
    for (const slot of phone.unitPhotos ?? []) {
      urlMap[slot.side] = slot.url;
      if (slot.caption) capMap[slot.side] = slot.caption;
    }
    setFormUnitUrls(urlMap);
    setFormUnitCaptions(capMap);
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    const cleanBrand = formBrand.trim() || cleanName.split(/\s+/)[0] || '';
    const priceNum = Number(formPrice);
    const ageNum = Number(formAge);
    const ramNum = Number(formRam);
    const storageNum = Number(formStorage);
    const displayNum = Number(formDisplay);
    const cameraNum = Number(formCamera);
    const batteryNum = Number(formBattery);

    if (!cleanName || !cleanBrand) return setFormError('Enter both phone name and brand.');
    if (!Number.isFinite(priceNum) || priceNum <= 0) return setFormError('Enter a valid price above ₹0.');
    if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 120) return setFormError('Enter age between 0 and 120 months.');
    if (ramNum <= 0 || storageNum <= 0 || displayNum <= 0 || cameraNum <= 0 || batteryNum <= 0) {
      return setFormError('RAM, storage, display, camera & battery must be positive numbers.');
    }

    const parsedBattHealth = formBatteryHealth.trim() ? Number(formBatteryHealth) : undefined;
    if (parsedBattHealth !== undefined && (!Number.isFinite(parsedBattHealth) || parsedBattHealth < 1 || parsedBattHealth > 100)) {
      return setFormError('Battery health must be between 1 and 100%.');
    }

    const unitPhotos: PhonePhotoSlot[] = [];
    for (const side of PHOTO_SIDES) {
      const url = (formUnitUrls[side.id] ?? '').trim();
      if (url && (url.startsWith('/') || url.startsWith('https://') || url.startsWith('data:image/'))) {
        unitPhotos.push({
          side: side.id,
          url,
          kind: 'unit',
          caption: (formUnitCaptions[side.id] ?? '').trim() || undefined,
        });
      }
    }

    setFormError('');
    const errMsg = await onSavePhone({
      id: editingId ?? undefined,
      name: cleanName,
      brand: cleanBrand,
      colour: formColour.trim() || undefined,
      priceInr: Math.round(priceNum),
      ageMonths: Math.round(ageNum),
      ramGb: Math.round(ramNum),
      storageGb: Math.round(storageNum),
      displayInches: displayNum,
      processor: formProcessor.trim() || undefined,
      cameraMp: Math.round(cameraNum),
      batteryMah: Math.round(batteryNum),
      os: formOs.trim() || undefined,
      network: formNetwork.trim() || undefined,
      simType: formSimType.trim() || undefined,
      batteryHealthPct: parsedBattHealth !== undefined ? Math.round(parsedBattHealth) : undefined,
      repairs: formRepairs.trim() || undefined,
      replacedParts: formReplacedParts.trim() || undefined,
      knownFaults: formKnownFaults.trim() || undefined,
      warranty: formWarranty.trim() || undefined,
      sellerType: formSellerType.trim() || undefined,
      boxIncluded: formBox === '' ? undefined : formBox === 'yes',
      chargerIncluded: formCharger === '' ? undefined : formCharger === 'yes',
      billIncluded: formBill === '' ? undefined : formBill === 'yes',
      imeiRawForServer: formImeiInput.trim() || undefined,
      imei2RawForServer: formImei2Input.trim() || undefined,
      imeiMasked: formImeiMasked || undefined,
      imei2Masked: formImei2Masked || undefined,
      ownershipStatus: formOwnership,
      submissionId: formSubmissionId.trim() || undefined,
      unitPhotos: unitPhotos.length > 0 ? unitPhotos : undefined,
      condition: formCondition,
      status: formStatus,
    });
    if (typeof errMsg === 'string' && errMsg) {
      setFormError(errMsg);
      return;
    }
    resetPhoneForm();
  };

  const approvedSubmissions = useMemo(
    () => sellRequests.filter((r) => r.status === 'Approved' || r.status === 'Paid'),
    [sellRequests],
  );
  const editingPhone = editingId !== null ? phones.find((p) => p.id === editingId) : undefined;
  const requiresSubmissionId =
    formStatus === 'Available' && (!editingPhone || editingPhone.status !== 'Available');

  // Filtered Inventory & Seller Requests
  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return phones.filter((p) => {
      if (invStatusFilter === 'hidden' && !p.hidden) return false;
      if (invStatusFilter !== 'all' && invStatusFilter !== 'hidden' && p.status !== invStatusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.condition.toLowerCase().includes(q)
      );
    });
  }, [invSearch, invStatusFilter, phones]);

  const filteredSellRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return sellRequests.filter((r) => {
      if (reqStageFilter !== 'All') {
        if (reqStageFilter === 'IMEI Check' && r.status !== 'IMEI Check' && r.status !== 'Under Review') return false;
        if (reqStageFilter === 'New' && r.status !== 'New' && r.status !== 'Submitted') return false;
        if (reqStageFilter !== 'IMEI Check' && reqStageFilter !== 'New' && r.status !== reqStageFilter) return false;
      }
      if (!q) return true;
      return (
        r.modelName.toLowerCase().includes(q) ||
        r.brand.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [reqSearch, reqStageFilter, sellRequests]);

  // Dashboard metrics
  const todayStart = useMemo(() => {
    const d = new Date(getEffectiveServerNow(serverOffsetMs));
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, [serverOffsetMs]);

  const todaysSalesInr = adminFullOrders
    .filter((o) => !o.orderCancelled && (o.createdAt ?? 0) >= todayStart)
    .reduce((sum, o) => sum + o.amountInr, 0);
  const activeReservationsCount = adminReservations.filter((r) => (r.reservationStatus ?? 'Reserved') === 'Reserved').length;
  const pendingSellsCount = sellRequests.filter((r) =>
    ['New', 'Submitted', 'IMEI Check', 'Inspection', 'Under Review', 'Changes Requested'].includes(r.status),
  ).length;
  const availableStockCount = phones.filter((p) => p.status === 'Available' && !p.hidden).length;
  const pendingReturnsCount = returns.filter((r) => r.status === 'requested').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'Open').length;

  const SectionIcon = SECTION_META[route].icon;

  return (
    <div key={route} className="gsm-page-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)] transition-transform duration-200 hover:scale-105">
            <SectionIcon className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-3xl">
              {SECTION_META[route].title}
            </h1>
            <p className="text-sm text-[var(--gsm-ink-muted)] sm:text-base">
              {SECTION_META[route].subtitle}
            </p>
          </div>
        </div>
      </div>

      {screenState === 'loading' && <LoadingState label={`Loading ${SECTION_META[route].title.toLowerCase()}...`} />}
      {screenState === 'error' && (
        <ErrorState
          description={`Could not load ${SECTION_META[route].title.toLowerCase()} right now.`}
          onRetry={() => onChangeState('ready')}
        />
      )}
      {screenState === 'empty' && (
        <EmptyState
          title="Empty preview state"
          description="Switch back to Ready view to manage this section."
          actionLabel="Return to ready view"
          onAction={() => onChangeState('ready')}
        />
      )}

      {/* 1. ADMIN HOME */}
      {screenState === 'ready' && route === 'admin-dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Today's sales", value: formatInr(todaysSalesInr), route: 'admin-reports' as const, icon: BarChart3 },
              { label: 'Paid orders', value: adminFullOrders.filter((o) => !o.orderCancelled).length, route: 'admin-orders' as const, icon: Package },
              { label: 'Active reserves', value: activeReservationsCount, route: 'admin-reservations' as const, icon: Clock },
              { label: 'Pending sells', value: pendingSellsCount, route: 'admin-requests' as const, icon: ClipboardList },
              { label: 'Available stock', value: availableStockCount, route: 'admin-phones' as const, icon: Smartphone },
              { label: 'Returns / Open', value: `${pendingReturnsCount} / ${openTicketsCount}`, route: 'admin-returns' as const, icon: RotateCcw },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => onNavigate(kpi.route)}
                  className="gsm-card group flex flex-col items-start p-4 text-left hover:border-[var(--gsm-accent)] active:scale-[0.98]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--gsm-ink-muted)]">{kpi.label}</span>
                    <Icon className="h-4 w-4 text-[var(--gsm-accent-text)] transition-transform duration-200 group-hover:scale-110" />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-bold tabular-nums text-[var(--gsm-ink)]">
                    {kpi.value}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Interactive quick-open grid covering every section */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['admin-phones', 'Inventory', `${phones.length} phones (${availableStockCount} ready)`],
                ['admin-orders', 'Orders', `${adminFullOrders.length} verified orders`],
                ['admin-reservations', 'Reservations', `${activeReservationsCount} active holds`],
                ['admin-requests', 'Seller Requests', `${pendingSellsCount} awaiting verification`],
                ['admin-returns', 'Returns & Refunds', `${pendingReturnsCount} pending returns`],
                ['admin-customers', 'Customers', 'Profiles, orders & holds'],
                ['admin-reviews', 'Reviews', 'Buyer ratings moderation'],
                ['admin-support', 'Support & FAQs', `${openTicketsCount} open messages`],
                ['admin-reports', 'Sales Insights', 'Sales & demand graphs'],
                ['admin-price-advisor', 'Price Advisor', 'Google Search comparator'],
                ['admin-shop-profile', 'Shop Profile', shopProfile?.shopName || 'Address & OSM pin'],
                ['admin-maintenance', 'Maintenance', maintenanceActive ? 'Active (locked)' : 'Off (live store)'],
              ] as const
            ).map(([id, title, subtitle]) => {
              const Icon = SECTION_META[id].icon;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigate(id)}
                  className="gsm-card group flex items-center gap-3.5 p-4 text-left hover:border-[var(--gsm-accent)] active:scale-[0.98]"
                >
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)] transition-transform duration-200 group-hover:scale-110">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[var(--gsm-ink)]">{title}</h2>
                    <p className="truncate text-xs text-[var(--gsm-ink-muted)]">{subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Recent Activity + Gemini & Pinecone Diagnostics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="gsm-card space-y-3 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Recent activity</h2>
                <button type="button" onClick={() => void loadAdminOps()} className="gsm-btn gsm-btn-outline min-h-[36px] px-3 text-xs">
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>
              <div className="divide-y divide-[var(--gsm-border)] text-sm">
                {[
                  ...adminFullOrders.slice(0, 2).map((o) => ({
                    id: o.internalOrderId,
                    title: `Order: ${o.phoneName}`,
                    meta: `${formatInr(o.amountInr)} · ${o.orderCancelled ? 'Cancelled' : 'Confirmed'}`,
                    route: 'admin-orders' as const,
                  })),
                  ...adminReservations.slice(0, 2).map((r) => ({
                    id: r.internalOrderId,
                    title: `Reservation: ${r.phoneName}`,
                    meta: `${r.bill?.customerName || 'Customer'} · ${r.reservationStatus ?? 'Reserved'}`,
                    route: 'admin-reservations' as const,
                  })),
                  ...sellRequests.slice(0, 2).map((s) => ({
                    id: s.id,
                    title: `Sell request: ${s.modelName}`,
                    meta: `${formatInr(s.askingPriceInr)} · ${s.status}`,
                    route: 'admin-requests' as const,
                  })),
                ].slice(0, 5).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate(ev.route)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-[var(--gsm-accent-text)]"
                  >
                    <span className="font-semibold text-[var(--gsm-ink)]">{ev.title}</span>
                    <span className="font-mono text-xs text-[var(--gsm-ink-muted)]">{ev.meta}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="gsm-card space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-[var(--gsm-ink)]">AI &amp; Search health</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={aiTesting}
                    onClick={() => {
                      setAiTesting(true);
                      setAiActionError('');
                      setAiActionMsg('');
                      void testAdminAiConnections()
                        .then((res) => {
                          setAiTestResult(res);
                          setAiActionMsg(res.ok ? 'Gemini & Pinecone passed.' : 'Check failed details below.');
                        })
                        .catch((err) => setAiActionError(err instanceof Error ? err.message : 'Test failed.'))
                        .finally(() => setAiTesting(false));
                    }}
                    className="gsm-btn gsm-btn-primary min-h-[38px] px-3 text-xs"
                  >
                    {aiTesting ? 'Testing...' : 'Test connections'}
                  </button>
                  <button
                    type="button"
                    disabled={aiSyncing}
                    onClick={() => {
                      setAiSyncing(true);
                      setAiActionError('');
                      setAiActionMsg('');
                      void syncAdminCatalogToPinecone()
                        .then((res) => setAiActionMsg(`Synced ${res.count} phones to "${res.indexName}".`))
                        .catch((err) => setAiActionError(err instanceof Error ? err.message : 'Sync failed.'))
                        .finally(() => setAiSyncing(false));
                    }}
                    className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                  >
                    {aiSyncing ? 'Syncing...' : 'Sync catalog'}
                  </button>
                </div>
              </div>
              {aiActionError && <p role="alert" className="text-xs font-semibold text-[var(--gsm-danger-ink)]">{aiActionError}</p>}
              {aiActionMsg && <p role="status" className="text-xs font-semibold text-[var(--gsm-success-ink)]">{aiActionMsg}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="gsm-card-muted p-3.5">
                  <p className="font-bold">Gemini AI</p>
                  <p className="mt-1 text-[var(--gsm-ink-muted)]">
                    {aiTestResult ? (aiTestResult.gemini.ok ? 'Connected' : aiTestResult.gemini.error || 'Failed') : aiStatus?.geminiConfigured ? 'Key configured on server' : 'Key missing'}
                  </p>
                </div>
                <div className="gsm-card-muted p-3.5">
                  <p className="font-bold">Pinecone Index</p>
                  <p className="mt-1 text-[var(--gsm-ink-muted)]">
                    {aiTestResult ? (aiTestResult.pinecone.ok ? 'Ready' : aiTestResult.pinecone.error || 'Failed') : aiStatus?.pineconeConfigured ? 'Key configured on server' : 'Key missing'}
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 2. INVENTORY */}
      {screenState === 'ready' && route === 'admin-phones' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.35fr_0.95fr] xl:items-start">
            <form onSubmit={handleSavePhone} className="gsm-card space-y-4 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                  {editingId ? 'Edit phone listing' : 'Add phone to inventory'}
                </h2>
                {editingId && (
                  <button type="button" onClick={resetPhoneForm} className="text-xs font-bold text-[var(--gsm-accent-text)] underline">
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Phone name</span>
                  <input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="e.g., Pixel 8a" className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Brand</span>
                  <input value={formBrand} onChange={(e) => setFormBrand(e.target.value)} placeholder="e.g., Google" className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Price (₹)</span>
                  <input type="number" min={1} value={formPrice} onChange={(e) => setFormPrice(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Age (mo)</span>
                  <input type="number" min={0} value={formAge} onChange={(e) => setFormAge(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">RAM (GB)</span>
                  <input type="number" min={1} value={formRam} onChange={(e) => setFormRam(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Storage (GB)</span>
                  <input type="number" min={1} value={formStorage} onChange={(e) => setFormStorage(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Display (in)</span>
                  <input type="number" step="0.1" min={1} value={formDisplay} onChange={(e) => setFormDisplay(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Camera (MP)</span>
                  <input type="number" min={1} value={formCamera} onChange={(e) => setFormCamera(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Battery (mAh)</span>
                  <input type="number" min={1} value={formBattery} onChange={(e) => setFormBattery(e.target.value)} className="gsm-input font-mono mt-1 min-h-[44px] w-full px-3 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Condition</span>
                  <select value={formCondition} onChange={(e) => setFormCondition(e.target.value as PhoneCondition)} className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm">
                    {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="font-semibold text-[var(--gsm-ink)]">Stock status</span>
                  <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as PhoneStatus)} className="gsm-input mt-1 min-h-[44px] w-full px-3 text-sm">
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>

              {formStatus === 'Available' && (
                <div className="space-y-2.5 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--gsm-ink)]">
                      Verified server submission ID
                      {requiresSubmissionId ? ' (required to list as Available)' : ' (optional for updates)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('admin-requests')}
                      className="font-semibold text-[var(--gsm-accent-text)] underline underline-offset-2"
                    >
                      Go to Seller Requests
                    </button>
                  </div>
                  {approvedSubmissions.length > 0 && (
                    <select
                      aria-label="Select approved seller submission"
                      value={approvedSubmissions.some((s) => s.id === formSubmissionId) ? formSubmissionId : ''}
                      onChange={(e) => {
                        setFormSubmissionId(e.target.value);
                        if (e.target.value) setFormOwnership('Verified');
                      }}
                      className="gsm-input min-h-[40px] w-full px-3 text-xs"
                    >
                      <option value="">Choose an approved seller submission…</option>
                      {approvedSubmissions.map((req) => (
                        <option key={req.id} value={req.id}>
                          {req.id} · {req.brand} {req.modelName} ({req.storageGb} GB) · {req.status}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    value={formSubmissionId}
                    onChange={(e) => setFormSubmissionId(e.target.value)}
                    placeholder="Or enter verified submission ID (e.g., GSM-S1-ABCD)"
                    aria-label="Verified submission ID"
                    className="gsm-input font-mono min-h-[40px] w-full px-3 text-xs"
                  />
                  <p className="text-[var(--gsm-ink-muted)]">
                    {requiresSubmissionId
                      ? 'Listing a new phone or changing Reserved/Sold to Available requires an approved Seller Request where IMEI, CEIR, bill, seller ID, and inspection all passed. To save draft edits without a submission ID, set Stock status to Reserved or Sold.'
                      : 'Leave unchanged when only updating price, specs, or photos on an already-Available phone.'}
                  </p>
                </div>
              )}

              <details className="rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3.5 text-xs">
                <summary className="cursor-pointer font-bold text-[var(--gsm-ink)]">
                  Extended specs, IMEI check &amp; unit photos
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input value={formColour} onChange={(e) => setFormColour(e.target.value)} placeholder="Colour" className="gsm-input min-h-[40px] px-3 text-xs" />
                    <input value={formProcessor} onChange={(e) => setFormProcessor(e.target.value)} placeholder="Processor" className="gsm-input min-h-[40px] px-3 text-xs" />
                    <input value={formOs} onChange={(e) => setFormOs(e.target.value)} placeholder="OS" className="gsm-input min-h-[40px] px-3 text-xs" />
                    <input value={formNetwork} onChange={(e) => setFormNetwork(e.target.value)} placeholder="Network (5G)" className="gsm-input min-h-[40px] px-3 text-xs" />
                    <input value={formSimType} onChange={(e) => setFormSimType(e.target.value)} placeholder="SIM type" className="gsm-input min-h-[40px] px-3 text-xs" />
                    <input type="number" min={1} max={100} value={formBatteryHealth} onChange={(e) => setFormBatteryHealth(e.target.value)} placeholder="Battery health %" className="gsm-input font-mono min-h-[40px] px-3 text-xs" />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input value={formImeiInput} maxLength={15} inputMode="numeric" onChange={(e) => setFormImeiInput(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder={formImeiMasked ? `IMEI 1: ${formImeiMasked}` : '15-digit IMEI 1'} className="gsm-input font-mono min-h-[40px] px-3 text-xs" />
                    <input value={formImei2Input} maxLength={15} inputMode="numeric" onChange={(e) => setFormImei2Input(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder={formImei2Masked ? `IMEI 2: ${formImei2Masked}` : '15-digit IMEI 2 (optional)'} className="gsm-input font-mono min-h-[40px] px-3 text-xs" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={formImeiInput.length !== 15}
                      onClick={() => {
                        void validateServerImei(formImeiInput, formImei2Input.trim() || undefined)
                          .then((res) => {
                            setFormImeiMasked(res.imeiMasked);
                            if (res.imei2Masked) setFormImei2Masked(res.imei2Masked);
                            setFormOwnership(res.ownershipStatus);
                            setFormImeiInput('');
                            setFormImei2Input('');
                            setFormImeiMsg(
                              `Format valid & masked: ${res.imeiMasked}. Complete CEIR, bill, ID & inspection checks in Seller Requests to mark Verified.`,
                            );
                          })
                          .catch((err) => setFormImeiMsg(err instanceof Error ? err.message : 'Invalid IMEI'));
                      }}
                      className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                    >
                      Check IMEI(s)
                    </button>
                    <select value={formOwnership} onChange={(e) => setFormOwnership(e.target.value as OwnershipCheckStatus)} className="gsm-input min-h-[38px] px-2 text-xs">
                      <option value="Pending check">Pending check</option>
                      <option value="Verified">Verified</option>
                      <option value="Not verified">Not verified</option>
                    </select>
                  </div>
                  {formImeiMsg && <p className="font-semibold text-[var(--gsm-accent-text)]">{formImeiMsg}</p>}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PHOTO_SIDES.map((side) => (
                      <div key={side.id} className="space-y-1">
                        <input
                          value={formUnitUrls[side.id] ?? ''}
                          onChange={(e) => setFormUnitUrls((prev) => ({ ...prev, [side.id]: e.target.value }))}
                          placeholder={`${side.label} photo URL (/assets/... or https://)`}
                          className="gsm-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                        <input
                          value={formUnitCaptions[side.id] ?? ''}
                          onChange={(e) => setFormUnitCaptions((prev) => ({ ...prev, [side.id]: e.target.value }))}
                          placeholder={`${side.label} note`}
                          className="gsm-input min-h-[34px] w-full px-2.5 text-[11px]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </details>

              {formError && <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{formError}</p>}
              <button type="submit" className="gsm-btn gsm-btn-primary">
                {editingId ? 'Save changes' : 'Add phone'}
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onPublishAnnouncement(announcementDraft.trim());
              }}
              className="gsm-card space-y-4 p-5 sm:p-6"
            >
              <div className="flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Storefront banner update</h2>
              </div>
              <textarea
                rows={3}
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                placeholder="Banner announcement on User Home (leave empty to clear)"
                className="gsm-input w-full px-3.5 py-2.5 text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="gsm-btn gsm-btn-primary">Publish banner</button>
                {announcement && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnnouncementDraft('');
                      onPublishAnnouncement('');
                    }}
                    className="gsm-btn gsm-btn-outline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Inventory grid / table with Hide, Edit, Price & Delete */}
          <section className="gsm-card space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                Inventory ({filteredInventory.length} of {phones.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInvView('grid')}
                  className={`gsm-btn min-h-[38px] px-3 text-xs ${invView === 'grid' ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setInvView('table')}
                  className={`gsm-btn min-h-[38px] px-3 text-xs ${invView === 'table' ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
                >
                  <Table2 className="h-4 w-4" aria-hidden="true" />
                  Table
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
                <input
                  type="search"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Search model, brand, condition..."
                  className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
                />
              </div>
              <select
                aria-label="Filter inventory status"
                value={invStatusFilter}
                onChange={(e) => setInvStatusFilter(e.target.value as typeof invStatusFilter)}
                className="gsm-input min-h-[44px] px-3 text-sm"
              >
                <option value="all">All phones</option>
                <option value="Available">Available</option>
                <option value="Reserved">Reserved</option>
                <option value="Sold">Sold</option>
                <option value="hidden">Hidden from store</option>
              </select>
            </div>

            {priceError && <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{priceError}</p>}

            {invView === 'grid' ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredInventory.map((phone) => (
                  <div key={phone.id} className="gsm-card-muted flex flex-col justify-between gap-3 p-4">
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-[var(--gsm-ink)]">{phone.name}</h3>
                        <span className="rounded-md bg-[var(--gsm-accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--gsm-accent-text)]">
                          {phone.hidden ? 'Hidden' : phone.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--gsm-ink-muted)]">
                        {phone.brand} · {phone.ramGb ?? '?'}GB / {phone.storageGb ?? '?'}GB · {phone.condition} · {formatPhoneAge(phone.ageMonths)}
                      </p>
                      <p className="font-mono text-base font-bold text-[var(--gsm-ink)]">{formatInr(phone.priceInr)}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--gsm-border)]">
                      <input
                        type="number"
                        min={1}
                        aria-label={`Price for ${phone.name}`}
                        value={priceDrafts[phone.id] ?? String(phone.priceInr)}
                        onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [phone.id]: e.target.value }))}
                        className="gsm-input font-mono min-h-[38px] w-24 px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = Number(priceDrafts[phone.id] ?? phone.priceInr);
                          if (!Number.isFinite(next) || next <= 0) return setPriceError(`Enter valid price for ${phone.name}`);
                          setPriceError('');
                          onUpdatePrice(phone.id, Math.round(next));
                        }}
                        className="gsm-btn gsm-btn-outline min-h-[38px] px-2.5 text-xs"
                      >
                        Price
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePhoneHidden?.(phone.id, !phone.hidden)}
                        className="gsm-btn gsm-btn-outline min-h-[38px] px-2.5 text-xs"
                      >
                        {phone.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        {phone.hidden ? 'Show' : 'Hide'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditPhone(phone)}
                        className="gsm-btn gsm-btn-outline min-h-[38px] px-2.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {confirmDeleteId === phone.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePhone(phone.id);
                              setConfirmDeleteId(null);
                            }}
                            className="gsm-btn gsm-btn-danger min-h-[38px] px-2.5 text-xs"
                          >
                            Confirm
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="gsm-btn gsm-btn-outline min-h-[38px] px-2 text-xs">
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteId(phone.id)} className="gsm-btn gsm-btn-outline min-h-[38px] px-2.5 text-xs">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[var(--gsm-border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--gsm-surface-muted)] text-xs uppercase text-[var(--gsm-ink-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Model</th>
                      <th className="px-4 py-3 font-bold">Specs</th>
                      <th className="px-4 py-3 font-bold">Status</th>
                      <th className="px-4 py-3 font-bold">Price</th>
                      <th className="px-4 py-3 text-right font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gsm-border)]">
                    {filteredInventory.map((phone) => (
                      <tr key={phone.id} className="hover:bg-[var(--gsm-accent-soft)]/40">
                        <td className="px-4 py-3 font-bold text-[var(--gsm-ink)]">{phone.name}</td>
                        <td className="px-4 py-3 text-xs text-[var(--gsm-ink-muted)]">
                          {phone.ramGb ?? '?'}GB / {phone.storageGb ?? '?'}GB · {phone.condition}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {phone.hidden ? 'Hidden' : phone.status}
                        </td>
                        <td className="font-mono px-4 py-3 font-bold">{formatInr(phone.priceInr)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => onTogglePhoneHidden?.(phone.id, !phone.hidden)} className="gsm-btn gsm-btn-outline min-h-[34px] px-2.5 text-xs">
                              {phone.hidden ? 'Show' : 'Hide'}
                            </button>
                            <button type="button" onClick={() => startEditPhone(phone)} className="gsm-btn gsm-btn-outline min-h-[34px] px-2.5 text-xs">
                              Edit
                            </button>
                            <button type="button" onClick={() => onDeletePhone(phone.id)} className="gsm-btn gsm-btn-danger min-h-[34px] px-2.5 text-xs">
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 3. ORDERS */}
      {screenState === 'ready' && route === 'admin-orders' && (
        <AdminOrdersSection
          orders={adminFullOrders}
          onRefresh={loadAdminOps}
          onOrderUpdated={(updated) => {
            setAdminFullOrders((prev) =>
              prev.map((x) => (x.internalOrderId === updated.internalOrderId ? updated : x)),
            );
            onOrderUpdatedFromAdmin?.(updated);
          }}
        />
      )}

      {/* 4. RESERVATIONS */}
      {screenState === 'ready' && route === 'admin-reservations' && (
        <AdminReservationsSection
          reservations={adminReservations}
          serverOffsetMs={serverOffsetMs}
          onRefresh={loadAdminOps}
          onReservationUpdated={(updated) => {
            setAdminReservations((prev) =>
              prev.map((x) => (x.internalOrderId === updated.internalOrderId ? updated : x)),
            );
            onAdminReservationCollected?.(updated);
            onOrderUpdatedFromAdmin?.(updated);
          }}
          onNotifyUser={onAdminNotifyUser}
        />
      )}

      {/* 5. SELLER REQUESTS */}
      {screenState === 'ready' && route === 'admin-requests' && (
        <div className="space-y-6">
          <section className="gsm-card space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                Seller Requests ({filteredSellRequests.length} of {sellRequests.length})
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReqView('cards')}
                  className={`gsm-btn min-h-[38px] px-3 text-xs ${reqView === 'cards' ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
                >
                  <LayoutGrid className="h-4 w-4" /> Cards
                </button>
                <button
                  type="button"
                  onClick={() => setReqView('table')}
                  className={`gsm-btn min-h-[38px] px-3 text-xs ${reqView === 'table' ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
                >
                  <Table2 className="h-4 w-4" /> Table
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
                <input
                  type="search"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Search seller submission ID, brand, model..."
                  className="gsm-input min-h-[44px] w-full pl-9 pr-3 text-sm"
                />
              </div>
              <select
                aria-label="Filter seller stage"
                value={reqStageFilter}
                onChange={(e) => setReqStageFilter(e.target.value as typeof reqStageFilter)}
                className="gsm-input min-h-[44px] px-3 text-sm"
              >
                {SELLER_STAGES.map((st) => (
                  <option key={st} value={st}>{st === 'All' ? 'All stages' : st}</option>
                ))}
              </select>
            </div>

            {inspectedError && (
              <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{inspectedError}</p>
            )}

            {filteredSellRequests.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--gsm-ink-muted)]">No matching seller requests.</p>
            ) : reqView === 'table' ? (
              <div className="overflow-x-auto rounded-xl border border-[var(--gsm-border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--gsm-surface-muted)] text-xs uppercase text-[var(--gsm-ink-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Model &amp; ID</th>
                      <th className="px-4 py-3 font-bold">Stage</th>
                      <th className="px-4 py-3 font-bold">Asking / Est</th>
                      <th className="px-4 py-3 font-bold">Required items</th>
                      <th className="px-4 py-3 text-right font-bold">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gsm-border)]">
                    {filteredSellRequests.map((req) => {
                      const missing = getMissingSellerItems(req);
                      return (
                        <tr key={req.id} className="hover:bg-[var(--gsm-accent-soft)]/40">
                          <td className="px-4 py-3 font-bold">
                            {req.modelName}
                            <span className="block font-mono text-xs font-normal text-[var(--gsm-ink-muted)]">{req.id}</span>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">{req.status}</td>
                          <td className="font-mono px-4 py-3 text-xs font-bold">{formatInr(req.askingPriceInr)}</td>
                          <td className="px-4 py-3 text-xs text-[var(--gsm-ink-muted)]">
                            {missing.length === 0 ? 'All ready' : missing.join(', ')}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button type="button" onClick={() => setReqView('cards')} className="gsm-btn gsm-btn-outline min-h-[34px] px-3 text-xs">
                              Open card
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-[var(--gsm-border)]">
                {filteredSellRequests.map((req) => {
                  const missing = getMissingSellerItems(req);
                  const hasDualSimGate = Boolean(req.hasDualSim || req.imei2Masked);
                  const ceirVal: CeirStatus = ceirDrafts[req.id] ?? req.ceirStatus ?? 'manual_check_required';
                  const ceir2Val: CeirStatus = ceir2Drafts[req.id] ?? req.ceir2Status ?? 'manual_check_required';
                  const defaultDateStr = req.ceirCheckedAt ? new Date(req.ceirCheckedAt).toISOString().slice(0, 10) : '';
                  const ceirDateVal = ceirDateDrafts[req.id] ?? defaultDateStr;
                  const billVal: VerificationDocStatus = billStatusDrafts[req.id] ?? req.billStatus ?? (req.billProvided ? 'pending' : 'missing');
                  const idVal: VerificationDocStatus = sellerIdStatusDrafts[req.id] ?? req.sellerIdStatus ?? (req.sellerIdMasked ? 'pending' : 'missing');
                  const inspVal: PhysicalInspectionStatus = inspectionStatusDrafts[req.id] ?? req.physicalInspectionStatus ?? 'pending';
                  const isBlocked =
                    Boolean(req.blockedFromApproval) ||
                    ceirVal === 'blacklisted' ||
                    ceirVal === 'duplicate' ||
                    ceirVal === 'mismatched' ||
                    (hasDualSimGate && (ceir2Val === 'blacklisted' || ceir2Val === 'duplicate' || ceir2Val === 'mismatched')) ||
                    billVal === 'mismatched' ||
                    idVal === 'mismatched' ||
                    inspVal === 'mismatched' ||
                    inspVal === 'failed';
                  const allGatesReady =
                    !isBlocked &&
                    Boolean(req.imeiMasked) &&
                    ceirVal === 'clear' &&
                    (!hasDualSimGate || (Boolean(req.imei2Masked) && ceir2Val === 'clear')) &&
                    billVal === 'verified' &&
                    idVal === 'verified' &&
                    inspVal === 'passed';
                  const isEditableStage = ['New', 'Submitted', 'IMEI Check', 'Inspection', 'Changes Requested', 'Under Review'].includes(req.status);
                  const activePubRef = publicRefDrafts[req.id];
                  const pubSummary = activePubRef?.summary ?? req.publicReferenceSummary;
                  const pubSources = activePubRef?.sources ?? req.publicReferenceSources;

                  return (
                    <div key={req.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[var(--gsm-ink)]">{req.modelName}</h3>
                            <span className="rounded-md bg-[var(--gsm-accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--gsm-accent-text)]">
                              {req.status}
                            </span>
                            {(req.isSample || req.submittedDate === 'Sample entry') && (
                              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-[var(--gsm-warning-ink)]">
                                Sample data
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--gsm-ink-muted)]">
                            {req.brand} · {req.ramGb}GB/{req.storageGb}GB · {formatPhoneAge(req.ageMonths)} · {req.condition} · Box/bill: {req.hasBoxAndBill ? 'Yes' : 'No'}
                          </p>
                          <p className="mt-1 text-sm text-[var(--gsm-ink)]">{req.description}</p>
                        </div>
                        <span className="font-mono text-base font-bold text-[var(--gsm-ink)]">
                          Ask: {formatInr(req.askingPriceInr)}
                        </span>
                      </div>

                      {/* Missing / Required Checklist */}
                      {missing.length > 0 && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs">
                          <p className="font-bold text-[var(--gsm-warning-ink)]">
                            Required before approval ({missing.length} missing):
                          </p>
                          <p className="mt-0.5 text-[var(--gsm-ink)]">{missing.join(' · ')}</p>
                        </div>
                      )}

                      {/* Seller Uploaded Photos & Video */}
                      {(req.unitPhotoUrls?.length || req.photoNames.length > 0 || req.hasVideo) && (
                        <div className="gsm-card-muted space-y-2.5 p-3.5 text-xs">
                          <p className="font-bold text-[var(--gsm-ink)]">
                            Seller uploaded media ({req.unitPhotoUrls?.length ?? req.photoNames.length} photo(s)
                            {req.hasVideo ? ` · Video: ${req.videoName || 'attached'}` : ''})
                          </p>
                          {req.unitPhotoUrls && req.unitPhotoUrls.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {req.unitPhotoUrls.map((url, idx) => (
                                <img
                                  key={idx}
                                  src={url}
                                  alt={`${req.modelName} seller upload ${idx + 1}`}
                                  className="h-24 w-20 rounded-lg border border-[var(--gsm-border)] object-cover"
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="text-[var(--gsm-ink-muted)]">Files: {req.photoNames.join(', ')}</p>
                          )}
                          {req.hasVideo && req.videoUrl && (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--gsm-accent-text)]">
                                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                Seller inspection video
                              </span>
                              <video src={req.videoUrl} controls className="max-h-48 rounded-lg border border-[var(--gsm-border)]" />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Public Reference & Verification Controls */}
                      <div className="gsm-card-muted space-y-3 p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-bold text-[var(--gsm-ink)]">
                            {isBlocked ? <ShieldAlert className="h-4 w-4 text-[var(--gsm-danger-ink)]" /> : <ShieldCheck className="h-4 w-4 text-[var(--gsm-accent-text)]" />}
                            IMEI ({req.imeiMasked || 'Missing'}) · ID ({req.sellerIdMasked || 'Missing'}) · Bill ({req.billProvided ? 'Provided' : 'Missing'})
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={publicRefBusyId === req.id}
                              onClick={() => {
                                setPublicRefBusyId(req.id);
                                void fetchAdminPublicReference({
                                  brand: req.brand,
                                  modelName: req.modelName,
                                  storageGb: req.storageGb,
                                  askingPriceInr: req.askingPriceInr,
                                })
                                  .then((res) => setPublicRefDrafts((p) => ({ ...p, [req.id]: res })))
                                  .finally(() => setPublicRefBusyId(null));
                              }}
                              className="gsm-btn gsm-btn-outline min-h-[34px] px-2.5 text-xs"
                            >
                              <Globe className="h-3.5 w-3.5" />
                              {publicRefBusyId === req.id ? 'Checking...' : 'Check Search Price'}
                            </button>
                            <a href="https://ceir.sancharsaathi.gov.in" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[var(--gsm-accent-text)] underline">
                              <ExternalLink className="h-3.5 w-3.5" /> CEIR Portal
                            </a>
                          </div>
                        </div>

                        {pubSummary && <p className="text-[var(--gsm-ink-muted)]">{pubSummary}</p>}
                        {pubSources && pubSources.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {pubSources.map((src, i) => (
                              <a key={i} href={src.url} target="_blank" rel="noopener noreferrer" className="text-[var(--gsm-accent-text)] underline">
                                {src.title || `Source ${i + 1}`}
                              </a>
                            ))}
                          </div>
                        )}

                        {isEditableStage && (
                          <div className="space-y-3 border-t border-[var(--gsm-border)] pt-3">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              <select value={ceirVal} onChange={(e) => setCeirDrafts((p) => ({ ...p, [req.id]: e.target.value as CeirStatus }))} aria-label="CEIR 1 status" className="gsm-input min-h-[36px] px-2 text-xs">
                                <option value="manual_check_required">CEIR 1: Pending</option>
                                <option value="clear">CEIR 1: Clear</option>
                                <option value="blacklisted">CEIR 1: Blacklisted</option>
                                <option value="duplicate">CEIR 1: Duplicate</option>
                                <option value="mismatched">CEIR 1: Mismatched</option>
                              </select>
                              <select value={billVal} onChange={(e) => setBillStatusDrafts((p) => ({ ...p, [req.id]: e.target.value as VerificationDocStatus }))} aria-label="Bill verification" className="gsm-input min-h-[36px] px-2 text-xs">
                                <option value="pending">Bill: Pending</option>
                                <option value="verified">Bill: Verified</option>
                                <option value="mismatched">Bill: Mismatched</option>
                                <option value="missing">Bill: Missing</option>
                              </select>
                              <select value={idVal} onChange={(e) => setSellerIdStatusDrafts((p) => ({ ...p, [req.id]: e.target.value as VerificationDocStatus }))} aria-label="Seller ID verification" className="gsm-input min-h-[36px] px-2 text-xs">
                                <option value="pending">Seller ID: Pending</option>
                                <option value="verified">Seller ID: Verified</option>
                                <option value="mismatched">Seller ID: Mismatched</option>
                                <option value="missing">Seller ID: Missing</option>
                              </select>
                              <select value={inspVal} onChange={(e) => setInspectionStatusDrafts((p) => ({ ...p, [req.id]: e.target.value as PhysicalInspectionStatus }))} aria-label="Physical inspection" className="gsm-input min-h-[36px] px-2 text-xs">
                                <option value="pending">Inspection: Pending</option>
                                <option value="passed">Inspection: Passed</option>
                                <option value="failed">Inspection: Failed</option>
                                <option value="mismatched">Inspection: Mismatched</option>
                              </select>
                            </div>

                            {/* Quick CEIR check */}
                            <div className="flex flex-wrap gap-2">
                              <input
                                value={ceirLookupInputs[req.id] ?? ''}
                                maxLength={15}
                                inputMode="numeric"
                                onChange={(e) => setCeirLookupInputs((p) => ({ ...p, [req.id]: e.target.value.replace(/\D/g, '').slice(0, 15) }))}
                                placeholder="Enter 15-digit IMEI for CEIR test lookup"
                                className="gsm-input font-mono min-h-[36px] flex-1 px-2.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={ceirLookupBusyId === req.id || (ceirLookupInputs[req.id] ?? '').length !== 15}
                                onClick={() => {
                                  const raw = ceirLookupInputs[req.id] ?? '';
                                  setCeirLookupBusyId(req.id);
                                  void runAdminCeirCheck(raw)
                                    .then((res) => {
                                      setCeirDrafts((p) => ({ ...p, [req.id]: res.status }));
                                      setCeirDateDrafts((p) => ({ ...p, [req.id]: new Date(res.checkedAt ?? Date.now()).toISOString().slice(0, 10) }));
                                      if (res.referenceId) setCeirRefDrafts((p) => ({ ...p, [req.id]: res.referenceId! }));
                                      setCeirLookupMsgs((p) => ({ ...p, [req.id]: res.message }));
                                      setCeirLookupInputs((p) => ({ ...p, [req.id]: '' }));
                                    })
                                    .catch((err) => setCeirLookupMsgs((p) => ({ ...p, [req.id]: err instanceof Error ? err.message : 'Failed' })))
                                    .finally(() => setCeirLookupBusyId(null));
                                }}
                                className="gsm-btn gsm-btn-outline min-h-[36px] px-3 text-xs"
                              >
                                Run CEIR check
                              </button>
                            </div>
                            {ceirLookupMsgs[req.id] && <p className="text-[var(--gsm-accent-text)]">{ceirLookupMsgs[req.id]}</p>}

                            {/* Action Row: Stage buttons + Approve + Ask for Changes + Reject */}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                value={finalPriceDrafts[req.id] ?? String(req.recommendedInr ?? req.askingPriceInr)}
                                onChange={(e) => setFinalPriceDrafts((p) => ({ ...p, [req.id]: e.target.value }))}
                                aria-label="Inspected price"
                                className="gsm-input font-mono min-h-[38px] w-28 px-2.5 text-xs"
                              />
                              <input
                                type="text"
                                value={rejectReasons[req.id] ?? ''}
                                onChange={(e) => setRejectReasons((p) => ({ ...p, [req.id]: e.target.value }))}
                                placeholder="Inspection note / missing item request / reject reason"
                                className="gsm-input min-h-[38px] flex-1 px-3 text-xs"
                              />
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  ['IMEI Check', 'Move to IMEI Check'],
                                  ['Inspection', 'Move to Inspection'],
                                ] as const
                              ).map(([stage, btnLabel]) => (
                                <button
                                  key={stage}
                                  type="button"
                                  disabled={reviewBusyId === req.id}
                                  onClick={() => {
                                    setReviewBusyId(req.id);
                                    void Promise.resolve(
                                      onReviewSellRequest(
                                        req.id,
                                        stage,
                                        rejectReasons[req.id]?.trim() || `Moved to ${stage}`,
                                        undefined,
                                        undefined,
                                        undefined,
                                        {
                                          ceirStatus: ceirVal,
                                          ceir2Status: hasDualSimGate ? ceir2Val : undefined,
                                          ceirCheckedDate: ceirDateVal || undefined,
                                          ceirReferenceId: ceirRefDrafts[req.id] ?? req.ceirReferenceId,
                                          billStatus: billVal,
                                          sellerIdStatus: idVal,
                                          physicalInspectionStatus: inspVal,
                                        },
                                      ),
                                    ).finally(() => setReviewBusyId(null));
                                  }}
                                  className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                                >
                                  {btnLabel}
                                </button>
                              ))}

                              <button
                                type="button"
                                disabled={reviewBusyId === req.id}
                                onClick={() => {
                                  const msg = (rejectReasons[req.id] ?? '').trim() || `Please upload: ${missing.join(', ') || 'missing verification items'}`;
                                  setReviewBusyId(req.id);
                                  void Promise.resolve(
                                    onReviewSellRequest(req.id, 'Changes Requested', msg),
                                  ).finally(() => setReviewBusyId(null));
                                }}
                                className="gsm-btn gsm-btn-secondary min-h-[38px] px-3 text-xs"
                              >
                                Ask for changes
                              </button>

                              <button
                                type="button"
                                disabled={!allGatesReady || reviewBusyId === req.id}
                                onClick={() => {
                                  const finalPrice = Number(finalPriceDrafts[req.id] ?? (req.recommendedInr ?? req.askingPriceInr));
                                  if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
                                    return setInspectedError(`Enter a valid inspected price for ${req.modelName}.`);
                                  }
                                  setInspectedError('');
                                  setReviewBusyId(req.id);
                                  const note = rejectReasons[req.id]?.trim() || 'CEIR, bill, ID & physical inspection passed.';
                                  void Promise.resolve(
                                    onReviewSellRequest(req.id, 'Approved', note, undefined, undefined, finalPrice, {
                                      ceirStatus: ceirVal,
                                      ceir2Status: hasDualSimGate ? ceir2Val : undefined,
                                      ceirCheckedDate: ceirDateVal || new Date().toISOString().slice(0, 10),
                                      ceirReferenceId: ceirRefDrafts[req.id] ?? req.ceirReferenceId,
                                      billStatus: billVal,
                                      sellerIdStatus: idVal,
                                      physicalInspectionStatus: inspVal,
                                    }),
                                  )
                                    .then((errMsg) => {
                                      if (typeof errMsg === 'string' && errMsg) return setInspectedError(errMsg);
                                      void recordFinalInspectedPrice({
                                        estimateId: req.valuationId || req.id,
                                        sellRequestId: req.id,
                                        finalPriceInr: finalPrice,
                                        adminNote: note,
                                      })
                                        .then((rec) => saveCalibrationRecordToFirestore(rec).catch(() => {}))
                                        .catch(() => {});
                                    })
                                    .finally(() => setReviewBusyId(null));
                                }}
                                className="gsm-btn gsm-btn-primary min-h-[38px] px-3 text-xs disabled:opacity-50"
                              >
                                Approve &amp; List
                              </button>

                              <button
                                type="button"
                                disabled={reviewBusyId === req.id}
                                onClick={() => {
                                  setReviewBusyId(req.id);
                                  void Promise.resolve(
                                    onReviewSellRequest(
                                      req.id,
                                      'Rejected',
                                      rejectReasons[req.id]?.trim() || 'Declined after inspection.',
                                    ),
                                  ).finally(() => setReviewBusyId(null));
                                }}
                                className="gsm-btn gsm-btn-danger min-h-[38px] px-3 text-xs"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {req.status === 'Approved' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={payoutRefs[req.id] ?? ''}
                            onChange={(e) => setPayoutRefs((p) => ({ ...p, [req.id]: e.target.value }))}
                            placeholder="Payout ref / UPI UTR"
                            className="gsm-input font-mono min-h-[40px] flex-1 px-3 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void onReviewSellRequest(
                                req.id,
                                'Paid',
                                'Seller payout recorded.',
                                req.finalPriceInr ?? req.askingPriceInr,
                                payoutRefs[req.id]?.trim() || 'SIM-PAYOUT',
                              )
                            }
                            className="gsm-btn gsm-btn-secondary min-h-[40px] px-3 text-xs"
                          >
                            Record payout ({formatInr(req.finalPriceInr ?? req.askingPriceInr)})
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* IMEI Blacklist */}
          <section className="gsm-card space-y-3 p-5 sm:p-6">
            <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
              IMEI Blacklist Registry ({blacklistEntries.length})
            </h2>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={blacklistImei} maxLength={15} inputMode="numeric" onChange={(e) => setBlacklistImei(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder="15-digit IMEI" className="gsm-input font-mono min-h-[42px] flex-1 px-3 text-xs" />
              <input value={blacklistReason} onChange={(e) => setBlacklistReason(e.target.value)} placeholder="Blacklist reason" className="gsm-input min-h-[42px] flex-1 px-3 text-xs" />
              <button
                type="button"
                disabled={blacklistBusy || blacklistImei.length !== 15}
                onClick={() => {
                  setBlacklistBusy(true);
                  void addFraudBlacklistEntry(blacklistImei, blacklistReason.trim() || 'Reported blacklisted')
                    .then((entry) => {
                      setBlacklistEntries((p) => [entry, ...p.filter((x) => x.imeiHash !== entry.imeiHash)]);
                      setBlacklistImei('');
                      setBlacklistReason('');
                      setBlacklistMsg(`Blacklisted ${entry.imeiMasked}`);
                    })
                    .catch((err) => setBlacklistMsg(err instanceof Error ? err.message : 'Failed'))
                    .finally(() => setBlacklistBusy(false));
                }}
                className="gsm-btn gsm-btn-danger min-h-[42px] px-4 text-xs"
              >
                Block IMEI
              </button>
            </div>
            {blacklistMsg && <p className="text-xs font-semibold text-[var(--gsm-accent-text)]">{blacklistMsg}</p>}
          </section>
        </div>
      )}

      {/* 6. RETURNS & REFUNDS */}
      {screenState === 'ready' && route === 'admin-returns' && (
        <AdminReturnsSection returns={returns} onReviewReturn={onReviewReturn} />
      )}

      {/* 7. CUSTOMERS */}
      {screenState === 'ready' && route === 'admin-customers' && <AdminCustomersSection />}

      {/* 8. REVIEWS */}
      {screenState === 'ready' && route === 'admin-reviews' && <AdminReviewsSection />}

      {/* 9. SUPPORT & FAQS */}
      {screenState === 'ready' && route === 'admin-support' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['tickets', `Customer messages (${tickets.length})`],
                ['reports', `Reported listings (${listingReports.length})`],
                ['faqs', 'Mobii Help FAQs'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSupportTab(tab)}
                className={`gsm-btn min-h-[40px] px-4 text-xs sm:text-sm ${
                  supportTab === tab ? 'gsm-btn-primary' : 'gsm-btn-outline'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {supportTab === 'tickets' && (
            <section className="gsm-card space-y-4 p-5 sm:p-6">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gsm-ink-muted)]" />
                <input
                  type="search"
                  value={supportSearch}
                  onChange={(e) => setSupportSearch(e.target.value)}
                  placeholder="Search messages or ticket IDs..."
                  className="gsm-input min-h-[42px] w-full pl-9 pr-3 text-sm"
                />
              </div>
              {replyError && <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{replyError}</p>}
              {tickets.length === 0 ? (
                <p className="py-4 text-sm text-[var(--gsm-ink-muted)]">No support messages yet.</p>
              ) : (
                <div className="divide-y divide-[var(--gsm-border)]">
                  {tickets
                    .filter((t) =>
                      !supportSearch.trim()
                        ? true
                        : t.message.toLowerCase().includes(supportSearch.toLowerCase()) ||
                          t.id.toLowerCase().includes(supportSearch.toLowerCase()),
                    )
                    .map((ticket) => (
                      <div key={ticket.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between text-xs text-[var(--gsm-ink-muted)]">
                          <span className="font-mono">{ticket.id}</span>
                          <span>{ticket.status} · {ticket.createdAt}</span>
                        </div>
                        <p className="text-sm font-semibold text-[var(--gsm-ink)]">{ticket.message}</p>
                        {ticket.reply ? (
                          <p className="text-sm font-medium text-[var(--gsm-accent-text)]">Reply: {ticket.reply}</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={replyDrafts[ticket.id] ?? ''}
                              onChange={(e) => setReplyDrafts((p) => ({ ...p, [ticket.id]: e.target.value }))}
                              placeholder="Type reply..."
                              className="gsm-input min-h-[40px] flex-1 px-3 text-sm"
                            />
                            <button
                              type="button"
                              disabled={replyBusyId === ticket.id}
                              onClick={() => {
                                const reply = (replyDrafts[ticket.id] ?? '').trim();
                                if (!reply) return setReplyError('Type a reply first.');
                                setReplyError('');
                                setReplyBusyId(ticket.id);
                                void onReplyTicket(ticket.id, reply)
                                  .then((err) => {
                                    if (err) setReplyError(err);
                                    else setReplyDrafts((p) => ({ ...p, [ticket.id]: '' }));
                                  })
                                  .finally(() => setReplyBusyId(null));
                              }}
                              className="gsm-btn gsm-btn-primary min-h-[40px] px-4 text-xs"
                            >
                              {replyBusyId === ticket.id ? 'Sending...' : 'Reply'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </section>
          )}

          {supportTab === 'reports' && (
            <section className="gsm-card space-y-3 p-5 sm:p-6">
              {listingReports.length === 0 ? (
                <p className="text-sm text-[var(--gsm-ink-muted)]">No reported listings.</p>
              ) : (
                <div className="divide-y divide-[var(--gsm-border)]">
                  {listingReports.map((rep) => (
                    <div key={rep.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div>
                        <p className="font-bold text-[var(--gsm-ink)]">{rep.phoneName} · {rep.reason}</p>
                        <p className="text-xs text-[var(--gsm-ink-muted)]">{rep.userEmail || rep.userId} · {rep.status}</p>
                      </div>
                      {rep.status === 'Open' && (
                        <button
                          type="button"
                          disabled={opsBusyId === rep.id}
                          onClick={() => {
                            setOpsBusyId(rep.id);
                            void reviewAdminListingReport(rep.id)
                              .then((updated) => setListingReports((p) => p.map((x) => (x.id === updated.id ? updated : x))))
                              .finally(() => setOpsBusyId(null));
                          }}
                          className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
                        >
                          Mark reviewed
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {supportTab === 'faqs' && <AdminFaqsView />}
        </div>
      )}

      {/* 10. SALES INSIGHTS */}
      {screenState === 'ready' && route === 'admin-reports' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {(['weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setReportPeriod(period)}
                  className={`gsm-btn capitalize ${reportPeriod === period ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
                >
                  {period}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={reportLoading}
              onClick={() => void loadReportsData(reportPeriod)}
              className="gsm-btn gsm-btn-outline text-sm"
            >
              <RefreshCw className={`h-4 w-4 ${reportLoading ? 'animate-spin' : ''}`} />
              Refresh insights
            </button>
          </div>

          {reportError && (
            <ErrorState description={reportError} onRetry={() => void loadReportsData(reportPeriod)} />
          )}

          <AdminSalesCharts
            period={reportPeriod}
            reportData={reportData}
            demandInsights={demandInsights}
            recAnalytics={recAnalytics}
            phones={phones}
            reservations={adminReservations}
          />

          {demandInsights && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section className="gsm-card space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[var(--gsm-ink)]">AI store summary</h3>
                  <span className="text-xs font-semibold text-[var(--gsm-ink-muted)]">
                    {demandInsights.aiInsights.status}
                  </span>
                </div>
                <p className="text-sm text-[var(--gsm-ink)]">{demandInsights.aiInsights.explanation}</p>
                <p className="text-xs text-[var(--gsm-ink-muted)]">{demandInsights.aiInsights.notice}</p>
              </section>

              <section className="gsm-card space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[var(--gsm-ink)]">Market trends (Google Search)</h3>
                  {demandInsights.marketTrends.groundingDate && (
                    <span className="text-xs text-[var(--gsm-ink-muted)]">
                      {new Date(demandInsights.marketTrends.groundingDate).toLocaleDateString('en-IN')}
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-[var(--gsm-warning-ink)]">{demandInsights.marketTrends.notice}</p>
                <ul className="list-disc space-y-1 pl-4 text-sm text-[var(--gsm-ink)]">
                  {demandInsights.marketTrends.highlights.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              </section>
            </div>
          )}
        </div>
      )}

      {/* 11. PRICE ADVISOR */}
      {screenState === 'ready' && route === 'admin-price-advisor' && (
        <div className="space-y-6">
          <AdminPriceAdvisorSection />

          {/* Valuation Rules Editor */}
          <section className="gsm-card space-y-4 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-[var(--gsm-accent-text)]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Fallback &amp; Rough Estimate Rules</h2>
            </div>
            {valuationRules ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="block text-sm">
                    <span className="font-semibold">Annual Depr (%)</span>
                    <input type="number" min={5} max={60} value={valuationRules.annualDepreciationPct} onChange={(e) => setValuationRules((p) => p ? { ...p, annualDepreciationPct: Number(e.target.value) } : p)} className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm" />
                  </label>
                  <label className="block text-sm">
                    <span className="font-semibold">Max Depr Cap (%)</span>
                    <input type="number" min={30} max={95} value={valuationRules.maxDepreciationPct} onChange={(e) => setValuationRules((p) => p ? { ...p, maxDepreciationPct: Number(e.target.value) } : p)} className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm" />
                  </label>
                  <label className="block text-sm">
                    <span className="font-semibold">Sales Threshold</span>
                    <input type="number" min={1} max={50} value={valuationRules.minSalesThreshold} onChange={(e) => setValuationRules((p) => p ? { ...p, minSalesThreshold: Number(e.target.value) } : p)} className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm" />
                  </label>
                  <label className="block text-sm">
                    <span className="font-semibold">Min Floor (₹)</span>
                    <input type="number" min={100} max={50000} value={valuationRules.minValuationFloorInr} onChange={(e) => setValuationRules((p) => p ? { ...p, minValuationFloorInr: Number(e.target.value) } : p)} className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm" />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={savingRules}
                    onClick={() => {
                      setSavingRules(true);
                      setRulesErrorMsg('');
                      setRulesSuccessMsg('');
                      void updateServerValuationRules(valuationRules)
                        .then(async (saved) => {
                          setValuationRules(saved);
                          await saveValuationRulesToFirestore(saved, 'admin');
                          setRulesSuccessMsg('Valuation rules saved.');
                        })
                        .catch((err) => setRulesErrorMsg(err instanceof Error ? err.message : 'Save failed.'))
                        .finally(() => setSavingRules(false));
                    }}
                    className="gsm-btn gsm-btn-primary"
                  >
                    {savingRules ? 'Saving...' : 'Save valuation rules'}
                  </button>
                  {rulesSuccessMsg && <span className="text-sm font-semibold text-[var(--gsm-success-ink)]">{rulesSuccessMsg}</span>}
                  {rulesErrorMsg && <span className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{rulesErrorMsg}</span>}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--gsm-ink-muted)]">Loading rules...</p>
            )}
          </section>

          {/* Calibration insights */}
          <section className="gsm-card space-y-3 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                Price Calibration History ({calibrationHistory.length})
              </h2>
              <button
                type="button"
                disabled={insightsLoading}
                onClick={() => {
                  setInsightsLoading(true);
                  void fetchCalibrationInsights(calibrationHistory)
                    .then(setCalibrationInsights)
                    .finally(() => setInsightsLoading(false));
                }}
                className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {insightsLoading ? 'Analyzing...' : 'Gemini drift insights'}
              </button>
            </div>
            {calibrationInsights && (
              <p className="gsm-card-muted p-3 text-sm">{calibrationInsights.summary}</p>
            )}
            {calibrationHistory.length > 0 && (
              <div className="divide-y divide-[var(--gsm-border)] text-xs">
                {calibrationHistory.slice(0, 8).map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2">
                    <span className="font-semibold">{c.brand} {c.model} ({c.condition})</span>
                    <span className="font-mono">
                      Est {formatInr(c.recommendedInr)}
                      {c.finalPriceInr ? ` → Final ${formatInr(c.finalPriceInr)}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 12. SHOP PROFILE */}
      {screenState === 'ready' && route === 'admin-shop-profile' && (
        <AdminShopMap initialProfile={shopProfile} onProfileSaved={onShopProfileUpdated} />
      )}

      {/* 13. MAINTENANCE */}
      {screenState === 'ready' && route === 'admin-maintenance' && (
        <div className="gsm-card max-w-2xl space-y-5 p-6">
          <div>
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">
              Maintenance mode: {maintenanceActive ? 'ON' : 'OFF'}
            </h2>
            <p className="mt-1 text-sm text-[var(--gsm-ink-muted)]">
              {maintenanceActive
                ? 'Customer storefront paused. Developer key active.'
                : 'Storefront live for shoppers.'}
            </p>
            {maintenanceKeyVersion > 0 && (
              <p className="font-mono mt-1 text-xs text-[var(--gsm-ink-muted)]">
                Key v{maintenanceKeyVersion} · Active dev sessions: {maintenanceDevCount}
              </p>
            )}
          </div>

          {maintenanceActive && accessKey && (
            <div className="gsm-card-muted space-y-2 p-4">
              <p className="text-xs font-bold text-[var(--gsm-ink-muted)]">One-time developer access key</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <code className="font-mono select-all text-xl font-bold text-[var(--gsm-accent-text)]">
                  {accessKey}
                </code>
                <button type="button" onClick={onCopyKey} className="gsm-btn gsm-btn-outline text-xs">
                  <Copy className="h-4 w-4" /> Copy
                </button>
              </div>
            </div>
          )}

          {lastDevNote && (
            <p className="gsm-card-muted p-3 text-sm text-[var(--gsm-ink)]">Developer note: {lastDevNote}</p>
          )}
          {maintError && <p role="alert" className="text-sm font-semibold text-[var(--gsm-danger-ink)]">{maintError}</p>}

          <div className="flex flex-wrap gap-3">
            {maintenanceActive ? (
              <>
                <button
                  type="button"
                  disabled={maintBusy}
                  onClick={() => {
                    setMaintBusy(true);
                    void onDisableMaintenance()
                      .then((err) => { if (err) setMaintError(err); })
                      .finally(() => setMaintBusy(false));
                  }}
                  className="gsm-btn gsm-btn-primary"
                >
                  {maintBusy ? 'Updating...' : 'Turn off & revoke key'}
                </button>
                <button
                  type="button"
                  disabled={maintBusy}
                  onClick={() => {
                    setMaintBusy(true);
                    void onEnableOrRotateMaintenance()
                      .then((err) => { if (err) setMaintError(err); })
                      .finally(() => setMaintBusy(false));
                  }}
                  className="gsm-btn gsm-btn-outline"
                >
                  Rotate key
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={maintBusy}
                onClick={() => {
                  setMaintBusy(true);
                  void onEnableOrRotateMaintenance()
                    .then((err) => { if (err) setMaintError(err); })
                    .finally(() => setMaintBusy(false));
                }}
                className="gsm-btn gsm-btn-primary"
              >
                {maintBusy ? 'Generating...' : 'Turn on & create key'}
              </button>
            )}
            <button type="button" onClick={onSwitchToDeveloper} className="gsm-btn gsm-btn-secondary">
              Developer access info
            </button>
          </div>
        </div>
      )}

      {/* Standalone FAQ route alias */}
      {screenState === 'ready' && route === 'admin-faqs' && <AdminFaqsView />}
    </div>
  );
}
