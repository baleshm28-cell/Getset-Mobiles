/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { AdminViews, type AdminPhoneInput } from './components/AdminViews';
import { CatalogHome } from './components/CatalogHome';
import { CheckoutView, type CheckoutMode } from './components/CheckoutView';
import { LoginScreen } from './components/LoginScreen';
import { DeveloperPanelView, MaintenanceNoticeView } from './components/MaintenanceViews';
import { MobiiAssistant } from './components/MobiiAssistant';
import { NavigationShell, type ActiveAuthSummary, type SidebarNavKey } from './components/NavigationShell';
import { PageViews } from './components/PageViews';
import { PaymentSuccessView, type PaymentResultState } from './components/PaymentSuccessView';
import { PhoneDetailView } from './components/PhoneDetailView';
import { ProfileView } from './components/ProfileView';
import { ReservationBillView } from './components/ReservationBillView';
import { SellView } from './components/SellView';
import { LoadingState } from './components/StatePanel';
import { SupportView } from './components/SupportView';
import { WelcomeSplash } from './components/WelcomeSplash';
import { CartDrawer } from './components/CartDrawer';
import { DEFAULT_FILTERS, SAMPLE_PHONES, deriveBrandOptions } from './data/samplePhones';
import { getEffectiveServerNow, RESERVATION_REMINDER_WINDOW_MS } from './lib/countdown';
import {
  isBlockedRouteHash,
  removeUnavailableCartItems,
  sanitizeIdList,
  sanitizeStoredOrders,
  sanitizeStoredPhones,
  sanitizeStoredSellRequests,
  toggleCartItem,
} from './lib/storefrontState';
import { applyVisualThemeAttributes, readInitialVisualTheme } from './lib/themePreset';
import { auth, ensureUserProfile, resolveServerRole } from './lib/firebase';
import {
  disableServerMaintenance,
  enableServerMaintenance,
  fetchAdminMaintenanceStatus,
  fetchMaintenanceStatus,
  submitServerDeveloperNote,
  verifyServerDeveloperKey,
} from './lib/maintenanceApi';
import {
  decideServerReturn,
  fetchServerReturns,
  fetchServerTickets,
  fetchShopProfile,
  replyServerSupportTicket,
  submitServerReturnRequest,
  submitServerSupportTicket,
  type ServerReturnPayload,
  type ServerSupportTicketPayload,
} from './lib/operationsApi';
import {
  fetchValuationRules,
  saveSubmittedEstimateRecord,
  updateServerValuationRules,
} from './lib/estimatorApi';
import {
  loadSellRequestsFromFirestore,
  loadValuationRulesFromFirestore,
  saveSellRequestToFirestore,
  updateSellRequestInFirestore,
} from './lib/estimatorFirestore';
import {
  cancelServerOrder,
  cancelServerReservation,
  fetchMyServerOrders,
  fetchServerCatalogState,
  resetServerDemoLocks,
  syncAdminPhoneStrict,
  syncAdminPhoneToServer,
  type ServerOrderPayload,
} from './lib/paymentsApi';
import {
  screenSellSubmission,
  verifyAdminSellRequest,
} from './lib/fraudApi';
import {
  trackRecommendationEvent,
  type RecommendationPlacement,
} from './lib/recommendationsApi';
import {
  loadUserRecommendationPrefs,
  logRecommendationEventToFirestore,
  saveUserRecommendationPrefs,
} from './lib/recommendationsFirestore';
import {
  hydrateServerFaqsFromSnapshot,
  loadFaqsFromFirestore,
} from './lib/faqsApi';
import {
  deleteCatalogPhoneFromFirestore,
  loadAnnouncementFromFirestore,
  loadCatalogPhonesFromFirestore,
  loadMaintenanceBannerFromFirestore,
  loadUserSavedPhoneIdsFromFirestore,
  saveAnnouncementToFirestore,
  saveCatalogPhoneToFirestore,
  saveMaintenanceBannerToFirestore,
  setUserSavedPhoneInFirestore,
} from './lib/storefrontFirestore';
import type { SellSubmissionDraft } from './components/SellView';
import type {
  AdminRouteId,
  AppNotification,
  CatalogFilters,
  CeirStatus,
  OrderRecord,
  PhoneItem,
  PhonePhotoSlot,
  PhysicalInspectionStatus,
  PreviewRole,
  RefundMethod,
  RouteId,
  ScreenState,
  SellRequestRecord,
  ShopProfile,
  SupportTicket,
  ThemeMode,
  VerificationDocStatus,
  VisualTheme,
} from './types/navigation';

const THEME_STORAGE_KEY = 'gsm_theme';
const WISHLIST_STORAGE_KEY = 'gsm_wishlist_v1';
const CART_STORAGE_KEY = 'gsm_cart_v1';
const ORDERS_STORAGE_KEY = 'gsm_orders_v1';
const PHONES_STORAGE_KEY = 'gsm_phones_v1';
const SELL_REQUESTS_STORAGE_KEY = 'gsm_sell_requests_v1';
const ANNOUNCEMENT_STORAGE_KEY = 'gsm_announcement_v1';
const REC_PREFS_STORAGE_KEY = 'gsm_rec_prefs_v1';
const SEARCH_HISTORY_STORAGE_KEY = 'gsm_search_history_v1';

interface LocalRecPrefs {
  personalizationEnabled: boolean;
  consentGiven: boolean;
  consentPromptDismissed: boolean;
}

interface NavHistoryEntry {
  route: RouteId;
  label: string;
  selectedPhoneId: number;
  ordersTab: 'orders' | 'reservations';
  homeSection: 'top' | 'new' | 'brands';
  filters: CatalogFilters;
  scrollY: number;
}

const SKIP_BACK_HISTORY_ROUTES = new Set<RouteId>(['login', 'checkout', 'payment-success']);

const BACK_ROUTE_LABELS: Partial<Record<RouteId, string>> = {
  home: 'Home',
  detail: 'Phone details',
  sell: 'Sell phone',
  about: 'About',
  cart: 'Cart',
  wishlist: 'Wishlist',
  orders: 'Orders & Reservations',
  support: 'Support',
  profile: 'Profile',
  bill: 'Bill',
  'admin-dashboard': 'Admin Home',
  'admin-phones': 'Inventory',
  'admin-orders': 'Orders',
  'admin-reservations': 'Reservations',
  'admin-requests': 'Seller Requests',
  'admin-returns': 'Returns & Refunds',
  'admin-customers': 'Customers',
  'admin-reviews': 'Reviews',
  'admin-support': 'Support',
  'admin-reports': 'Sales Insights',
  'admin-price-advisor': 'Price Advisor',
  'admin-shop-profile': 'Shop Profile',
  'admin-faqs': 'Mobii FAQs',
  'admin-maintenance': 'Maintenance',
  'developer-panel': 'Developer Panel',
};

function readLocalRecPrefs(): LocalRecPrefs {
  try {
    const raw = window.localStorage.getItem(REC_PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        personalizationEnabled: false,
        consentGiven: false,
        consentPromptDismissed: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalRecPrefs>;
    return {
      personalizationEnabled: Boolean(parsed.personalizationEnabled),
      consentGiven: Boolean(parsed.consentGiven),
      consentPromptDismissed: Boolean(parsed.consentPromptDismissed),
    };
  } catch {
    return {
      personalizationEnabled: false,
      consentGiven: false,
      consentPromptDismissed: false,
    };
  }
}

function readSearchHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

const ADMIN_ROUTES: AdminRouteId[] = [
  'admin-dashboard',
  'admin-phones',
  'admin-orders',
  'admin-reservations',
  'admin-requests',
  'admin-returns',
  'admin-customers',
  'admin-reviews',
  'admin-support',
  'admin-reports',
  'admin-price-advisor',
  'admin-shop-profile',
  'admin-faqs',
  'admin-maintenance',
];

const INITIAL_SELL_REQUESTS: SellRequestRecord[] = [
  {
    id: 'GSM-S101',
    isSample: true,
    modelName: 'iPhone 11',
    brand: 'Apple',
    ramGb: 4,
    storageGb: 64,
    boughtPriceInr: 49900,
    ageMonths: 28,
    condition: 'Good',
    hasBoxAndBill: true,
    description: 'Sample submission: light micro-scratches on frame, battery works fine.',
    photoNames: ['front-sample.jpg', 'back-sample.jpg'],
    hasVideo: false,
    estimatedPriceInr: 15400,
    estimateBasis: 'sample_data',
    askingPriceInr: 15000,
    status: 'Submitted',
    submittedDate: 'Sample entry',
  },
];

function mapServerTicket(t: ServerSupportTicketPayload): SupportTicket {
  return {
    id: t.id,
    message: t.message,
    reply: t.reply,
    status: t.status,
    createdAt: new Date(t.createdAt).toLocaleDateString('en-IN'),
  };
}

function mapServerOrderToRecord(o: ServerOrderPayload): OrderRecord {
  const isReservation = o.mode === 'reserve';
  return {
    id: o.internalOrderId,
    phoneId: o.phoneId,
    phoneName: o.phoneName,
    kind: isReservation ? 'Reservation' : 'Order',
    amountPaidInr: o.amountInr,
    totalPriceInr: o.serverPriceInr,
    paymentMethod: o.paymentMethod,
    dateLabel: new Date(o.createdAt ?? Date.now()).toLocaleDateString('en-IN'),
    pinCode: o.pinCode,
    note: o.note,
    step: o.trackingStep ?? 0,
    orderCancelled: o.orderCancelled,
    bill: o.bill,
    balancePaid: isReservation ? o.reservationStatus === 'Completed' && !o.collectedByAdmin : true,
    invoiceNo: o.invoiceNo,
    paymentId: o.paymentId,
    reservationStatus: o.reservationStatus,
    reservedAt: o.reservedAt,
    expiresAt: o.expiresAt,
    cancelledAt: o.cancelledAt,
    expiredAt: o.expiredAt,
    completedAt: o.completedAt,
    collectedByAdmin: o.collectedByAdmin,
    arrivedAtShop: o.arrivedAtShop,
    arrivedAt: o.arrivedAt,
    feeWaived: o.feeWaived,
    feeWaiverReason: o.feeWaiverReason,
    removedByAdmin: o.removedByAdmin,
    adminRemovalReason: o.adminRemovalReason,
    cancellationFeeInr: o.cancellationFeeInr,
    refundAmountInr: o.refundAmountInr,
    refundStatus: o.refundStatus,
    refundMethod: o.refundMethod,
    refundRefId: o.refundRefId,
    refundedAt: o.refundedAt,
    convertedOrderId: o.convertedOrderId,
  };
}

const ACCENT_PALETTE = ['#64748b', '#1d4ed8', '#be2b5b', '#0f766e', '#7c3aed', '#b45309'];

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors in private iframes
  }
  return 'dark';
}

function readIdList(key: string): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    return sanitizeIdList(JSON.parse(raw));
  } catch {
    // Ignore parse/storage errors
  }
  return [];
}

function readOrders(): OrderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeStoredOrders(JSON.parse(raw));
  } catch {
    // Ignore
  }
  return [];
}

function dedupePhonesById(items: PhoneItem[]): PhoneItem[] {
  const seen = new Map<number, PhoneItem>();
  let maxId = items.reduce(
    (max, p) => (typeof p.id === 'number' && Number.isFinite(p.id) ? Math.max(max, p.id) : max),
    0,
  );
  const out: PhoneItem[] = [];
  for (const item of items) {
    const existing = seen.get(item.id);
    if (!existing) {
      seen.set(item.id, item);
      out.push(item);
      continue;
    }
    if (
      existing.name === item.name &&
      existing.brand === item.brand &&
      existing.priceInr === item.priceInr &&
      existing.storageGb === item.storageGb
    ) {
      continue;
    }
    maxId += 1;
    const reassigned: PhoneItem = { ...item, id: maxId };
    seen.set(maxId, reassigned);
    out.push(reassigned);
  }
  return out;
}

function readPhones(): PhoneItem[] {
  if (typeof window === 'undefined') return SAMPLE_PHONES;
  try {
    const raw = window.localStorage.getItem(PHONES_STORAGE_KEY);
    if (!raw) return SAMPLE_PHONES;
    const valid = sanitizeStoredPhones(JSON.parse(raw));
    if (valid.length > 0) {
      return dedupePhonesById(valid);
    }
  } catch {
    // Ignore
  }
  return SAMPLE_PHONES;
}

function readSellRequests(): SellRequestRecord[] {
  if (typeof window === 'undefined') return INITIAL_SELL_REQUESTS;
  try {
    const raw = window.localStorage.getItem(SELL_REQUESTS_STORAGE_KEY);
    if (!raw) return INITIAL_SELL_REQUESTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return sanitizeStoredSellRequests(parsed);
    }
  } catch {
    // Ignore
  }
  return INITIAL_SELL_REQUESTS;
}

function readAnnouncement(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ANNOUNCEMENT_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [visualTheme, setVisualTheme] = useState<VisualTheme>(readInitialVisualTheme);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [verifiedRole, setVerifiedRole] = useState<PreviewRole>('user');
  const [isGuest, setIsGuest] = useState(false);
  const [role, setRole] = useState<PreviewRole>('user');
  const [route, setRoute] = useState<RouteId>('login');
  const [ordersTab, setOrdersTab] = useState<'orders' | 'reservations'>('orders');
  const [homeSection, setHomeSection] = useState<'top' | 'new' | 'brands'>('top');
  const [navHistory, setNavHistory] = useState<NavHistoryEntry[]>([]);
  const navHistoryRef = useRef<NavHistoryEntry[]>([]);
  const [screenState, setScreenState] = useState<ScreenState>('ready');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);
  const [splashKey, setSplashKey] = useState(0);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [accessDeniedRoute, setAccessDeniedRoute] = useState<string | null>(null);

  const [phones, setPhones] = useState<PhoneItem[]>(readPhones);
  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const [selectedPhoneId, setSelectedPhoneId] = useState<number>(SAMPLE_PHONES[0].id);
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>('buy');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [paymentResultStatus, setPaymentResultStatus] = useState<PaymentResultState>('paid');
  const [paymentResultMessage, setPaymentResultMessage] = useState<string>('');
  const [wishlist, setWishlist] = useState<number[]>(() => readIdList(WISHLIST_STORAGE_KEY));
  const [cart, setCart] = useState<number[]>(() => readIdList(CART_STORAGE_KEY));
  const [orders, setOrders] = useState<OrderRecord[]>(readOrders);
  const [sellRequests, setSellRequests] = useState<SellRequestRecord[]>(readSellRequests);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [serverReturns, setServerReturns] = useState<ServerReturnPayload[]>([]);
  const [announcement, setAnnouncement] = useState<string>(readAnnouncement);
  const [maintenanceActive, setMaintenanceActive] = useState(false);
  const [maintenanceKeyVersion, setMaintenanceKeyVersion] = useState(0);
  const [maintenanceDevCount, setMaintenanceDevCount] = useState(0);
  const [accessKey, setAccessKey] = useState('');
  const [devUnlocked, setDevUnlocked] = useState(false);
  const [lastDevNote, setLastDevNote] = useState('');
  const [recentlyViewed, setRecentlyViewed] = useState<number[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>(readSearchHistory);
  const [recPrefs, setRecPrefs] = useState<LocalRecPrefs>(readLocalRecPrefs);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [shopProfile, setShopProfile] = useState<ShopProfile | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toast, setToast] = useState<string>('');

  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => {
      setAuthReady((ready) => {
        if (!ready) {
          console.warn('Firebase Auth state check reached fallback timeout; continuing with guest session.');
          return true;
        }
        return ready;
      });
    }, 2500);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      window.clearTimeout(fallbackTimer);
      if (!user) {
        setFirebaseUser(null);
        setVerifiedRole('user');
        setRole('user');
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      setIsGuest(false);
      try {
        await ensureUserProfile(user);
      } catch {
        // Profile creation/sync errors are surfaced in console via handleFirestoreError
      }
      const nextRole = await resolveServerRole(user);
      setVerifiedRole(nextRole);
      setRole(nextRole);
      try {
        const fsPrefs = await loadUserRecommendationPrefs(user.uid);
        if (fsPrefs) {
          setRecPrefs((prev) => ({
            ...prev,
            personalizationEnabled: fsPrefs.personalizationEnabled,
            consentGiven: fsPrefs.consentGiven,
            consentPromptDismissed: fsPrefs.consentGiven ? true : prev.consentPromptDismissed,
          }));
        }
      } catch {
        // Keep local preferences if offline
      }
      setRoute((prev) => {
        if (prev === 'login') {
          return nextRole === 'admin'
            ? 'admin-dashboard'
            : nextRole === 'developer'
              ? 'developer-panel'
              : 'home';
        }
        if (nextRole !== 'admin' && ADMIN_ROUTES.includes(prev as AdminRouteId)) {
          return 'home';
        }
        if (nextRole !== 'developer' && prev === 'developer-panel') {
          return nextRole === 'admin' ? 'admin-dashboard' : 'home';
        }
        return prev;
      });
      setAuthReady(true);
    });

    return () => {
      window.clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  // Sync public maintenance status (and admin metadata when verified admin)
  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      fetchMaintenanceStatus(),
      loadMaintenanceBannerFromFirestore(),
    ]).then(([srvRes, fsRes]) => {
      if (!active) return;
      const srv = srvRes.status === 'fulfilled' ? srvRes.value : null;
      const fsBanner = fsRes.status === 'fulfilled' ? fsRes.value : null;
      if (srv) {
        setMaintenanceActive(srv.active);
        setLastDevNote(srv.lastDevNote || fsBanner?.lastUpdateNote || '');
        if (!srv.active) {
          setAccessKey('');
          setDevUnlocked(false);
        }
      } else if (fsBanner?.lastUpdateNote) {
        setLastDevNote((prev) => prev || fsBanner.lastUpdateNote);
      }
    });

    if (firebaseUser && verifiedRole === 'admin') {
      void fetchAdminMaintenanceStatus()
        .then((adminStatus) => {
          if (!active) return;
          setMaintenanceActive(adminStatus.active);
          setMaintenanceKeyVersion(adminStatus.keyVersion);
          setMaintenanceDevCount(adminStatus.activeDeveloperCount);
          if (adminStatus.lastDevNote) {
            setLastDevNote(adminStatus.lastDevNote);
          }
        })
        .catch(() => {
          // Ignore if token expired
        });
    }
    return () => {
      active = false;
    };
  }, [firebaseUser, route, verifiedRole]);

  // Load public catalog additions/overrides, homepage announcement & shop profile on startup
  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      loadCatalogPhonesFromFirestore(),
      loadAnnouncementFromFirestore(),
      fetchShopProfile(),
    ]).then(([phonesRes, annRes, shopRes]) => {
      if (!active) return;
      if (phonesRes.status === 'fulfilled' && phonesRes.value && phonesRes.value.length > 0) {
        const fsPhones = phonesRes.value;
        setPhones((prev) => {
          const byId = new Map<number, PhoneItem>();
          for (const p of prev) byId.set(p.id, p);
          for (const fp of fsPhones) {
            const existing = byId.get(fp.id);
            byId.set(fp.id, existing ? { ...existing, ...fp, imeiMasked: existing.imeiMasked, imei2Masked: existing.imei2Masked, ownershipStatus: existing.ownershipStatus } : fp);
          }
          return dedupePhonesById(Array.from(byId.values()));
        });
      }
      if (annRes.status === 'fulfilled' && annRes.value !== null) {
        setAnnouncement(annRes.value);
      }
      if (shopRes.status === 'fulfilled' && shopRes.value) {
        setShopProfile(shopRes.value);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync authoritative catalog state, server clock, and signed-in user's orders/reservations
  const syncFromServer = useCallback(async () => {
    try {
      const cat = await fetchServerCatalogState();
      setServerOffsetMs(cat.serverNow - Date.now());
      setPhones((prev) =>
        prev.map((p) => {
          const entry = cat.phones[p.id];
          if (!entry) return p;
          return {
            ...p,
            status: entry.status,
            priceInr: entry.priceInr,
            hidden: entry.hidden ?? p.hidden,
            imeiMasked: verifiedRole === 'admin' ? (entry.imeiMasked ?? p.imeiMasked) : undefined,
            imei2Masked: verifiedRole === 'admin' ? (entry.imei2Masked ?? p.imei2Masked) : undefined,
            ownershipStatus: entry.ownershipStatus ?? p.ownershipStatus,
          };
        }),
      );
    } catch {
      // Keep local catalog if offline
    }

    if (!firebaseUser) return;
    try {
      const mine = await fetchMyServerOrders();
      setServerOffsetMs(mine.serverNow - Date.now());
      const mapped = mine.orders
        .filter((o) => o.status === 'paid')
        .map(mapServerOrderToRecord);
      setOrders((prev) => {
        const returnByOrderId = new Map<string, OrderRecord>();
        for (const r of prev) {
          if (r.returnRequested || r.returnId) returnByOrderId.set(r.id, r);
        }
        return mapped.map((m) => {
          const retMatch = serverReturns.find((sr) => sr.orderId === m.id);
          const prevRet = returnByOrderId.get(m.id);
          if (retMatch) {
            return {
              ...m,
              returnRequested: true,
              returnId: retMatch.id,
              returnStatus: retMatch.status,
              returnReason: retMatch.reason,
              returnAdminNote: retMatch.adminNote,
              returnRefundMethod: retMatch.refundMethod,
            };
          }
          if (prevRet) {
            return {
              ...m,
              returnRequested: prevRet.returnRequested,
              returnId: prevRet.returnId,
              returnStatus: prevRet.returnStatus,
              returnReason: prevRet.returnReason,
              returnAdminNote: prevRet.returnAdminNote,
              returnRefundMethod: prevRet.returnRefundMethod,
            };
          }
          return m;
        });
      });
    } catch {
      // Ignore if auth token not ready
    }
  }, [firebaseUser, serverReturns, verifiedRole]);

  useEffect(() => {
    void syncFromServer();
  }, [syncFromServer]);

  // Create in-app 2-hour expiry reminder notifications (once per reservation)
  useEffect(() => {
    const checkReminders = () => {
      const now = getEffectiveServerNow(serverOffsetMs);
      const due = orders.filter((o) => {
        if (o.kind !== 'Reservation') return false;
        const active =
          o.reservationStatus === 'Reserved' || (!o.reservationStatus && !o.balancePaid);
        if (!active || !o.expiresAt) return false;
        const remaining = o.expiresAt - now;
        return remaining > 0 && remaining <= RESERVATION_REMINDER_WINDOW_MS;
      });
      if (due.length === 0) return;
      setNotifications((prev) => {
        const next = [...prev];
        let changed = false;
        for (const res of due) {
          const nid = `rem-2h-${res.id}`;
          if (next.some((n) => n.id === nid)) continue;
          const minsLeft = Math.max(1, Math.round(((res.expiresAt ?? now) - now) / 60000));
          next.unshift({
            id: nid,
            title: `Reservation expiring soon: ${res.phoneName}`,
            message: `Less than 2 hours left (${minsLeft} min remaining). Complete balance payment or cancel within 24h (30% / ₹150 fee, ₹350 refund).`,
            createdAt: now,
            kind: 'warning',
            read: false,
          });
          changed = true;
        }
        return changed ? next.slice(0, 30) : prev;
      });
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(timer);
  }, [orders, serverOffsetMs]);

  // Load server-scoped returns & support tickets for signed-in user or admin
  useEffect(() => {
    if (!firebaseUser) {
      setServerReturns([]);
      setTickets([]);
      return;
    }
    let active = true;
    void Promise.allSettled([fetchServerReturns(), fetchServerTickets()]).then(
      ([retRes, tktRes]) => {
        if (!active) return;
        if (retRes.status === 'fulfilled') {
          const list = retRes.value;
          setServerReturns(list);
          setOrders((prev) =>
            prev.map((o) => {
              const match = list.find((r) => r.orderId === o.id);
              if (!match) return o;
              return {
                ...o,
                returnRequested: true,
                returnId: match.id,
                returnStatus: match.status,
                returnReason: match.reason,
                returnAdminNote: match.adminNote,
              };
            }),
          );
        }
        if (tktRes.status === 'fulfilled') {
          setTickets(tktRes.value.map(mapServerTicket));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [firebaseUser, verifiedRole]);

  // Hydrate persistent sell requests and valuation rules from Firestore when signed in
  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;

    void loadSellRequestsFromFirestore(verifiedRole === 'admin')
      .then((cloudItems) => {
        if (!active || !cloudItems) return;
        setSellRequests((prev) => {
          const merged = new Map<string, SellRequestRecord>();
          for (const item of cloudItems) {
            merged.set(item.id, item);
          }
          for (const localItem of prev) {
            if (!merged.has(localItem.id)) {
              merged.set(localItem.id, localItem);
            }
          }
          return Array.from(merged.values());
        });
      })
      .catch(() => {
        // Offline or rule errors handled gracefully by estimatorFirestore
      });

    if (verifiedRole === 'admin') {
      void Promise.allSettled([
        loadValuationRulesFromFirestore(),
        fetchValuationRules(),
        loadFaqsFromFirestore(),
      ]).then(([fsRes, srvRes, faqRes]) => {
        if (!active) return;
        if (fsRes.status === 'fulfilled' && fsRes.value) {
          const fsRules = fsRes.value;
          const srvRules = srvRes.status === 'fulfilled' ? srvRes.value : null;
          if (!srvRules || fsRules.updatedAt > srvRules.updatedAt) {
            void updateServerValuationRules(fsRules).catch(() => {});
          }
        }
        if (faqRes.status === 'fulfilled' && faqRes.value && faqRes.value.length > 0) {
          void hydrateServerFaqsFromSnapshot(faqRes.value).catch(() => {});
        }
      });
    }

    // Hydrate signed-in user's wishlist and cart from Firestore (/users/{uid}/wishlist & /cart)
    void Promise.allSettled([
      loadUserSavedPhoneIdsFromFirestore(firebaseUser.uid, 'wishlist'),
      loadUserSavedPhoneIdsFromFirestore(firebaseUser.uid, 'cart'),
    ]).then(([wishRes, cartRes]) => {
      if (!active) return;
      if (wishRes.status === 'fulfilled' && wishRes.value) {
        const cloudWish = wishRes.value;
        setWishlist((prev) => Array.from(new Set([...cloudWish, ...prev])));
      }
      if (cartRes.status === 'fulfilled' && cartRes.value) {
        const cloudCart = cartRes.value;
        setCart((prev) => Array.from(new Set([...cloudCart, ...prev])));
      }
    });

    return () => {
      active = false;
    };
  }, [firebaseUser, verifiedRole]);

  useEffect(() => {
    applyVisualThemeAttributes(visualTheme, theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme, visualTheme]);

  useEffect(() => {
    navHistoryRef.current = navHistory;
  }, [navHistory]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // Ignore
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      const sanitizedOrders = orders.map(
        ({ pinCode: _pin, paymentId: _pid, refundRefId: _rid, bill: _bill, ...safeOrder }) => safeOrder,
      );
      window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(sanitizedOrders));
    } catch {
      // Ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PHONES_STORAGE_KEY, JSON.stringify(phones));
    } catch {
      // Ignore
    }
  }, [phones]);

  useEffect(() => {
    try {
      const sanitizedSellRequests = sellRequests.map(
        ({
          imeiMasked: _i1,
          imei2Masked: _i2,
          billRefSummary: _billRef,
          sellerIdMasked: _sid,
          ceirReferenceId: _ceirRef,
          payoutRef: _payRef,
          ...safeRequest
        }) => safeRequest,
      );
      window.localStorage.setItem(SELL_REQUESTS_STORAGE_KEY, JSON.stringify(sanitizedSellRequests));
    } catch {
      // Ignore
    }
  }, [sellRequests]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ANNOUNCEMENT_STORAGE_KEY, announcement);
    } catch {
      // Ignore
    }
  }, [announcement]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleChangeVisualTheme = useCallback(
    (next: VisualTheme) => {
      setVisualTheme(next);
      showToast(
        next === 'legacy'
          ? 'Restored previous visual theme — features & data unchanged'
          : 'Glass UI theme enabled',
      );
    },
    [showToast],
  );

  const pushHistorySnapshot = useCallback(() => {
    if (SKIP_BACK_HISTORY_ROUTES.has(route)) return;
    const entry: NavHistoryEntry = {
      route,
      label:
        route === 'orders'
          ? ordersTab === 'reservations'
            ? 'Reservations'
            : 'Orders'
          : BACK_ROUTE_LABELS[route] ?? 'Previous page',
      selectedPhoneId,
      ordersTab,
      homeSection,
      filters: { ...filters },
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
    };
    setNavHistory((prev) => [...prev.slice(-24), entry]);
  }, [filters, homeSection, ordersTab, route, selectedPhoneId]);

  const clearAccessDenied = useCallback(() => {
    setAccessDeniedRoute(null);
    if (typeof window !== 'undefined' && window.location.hash) {
      if (isBlockedRouteHash(window.location.hash, 'user', ADMIN_ROUTES)) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }, []);

  const handleNavigate = useCallback(
    (nextRoute: RouteId) => {
      if (ADMIN_ROUTES.includes(nextRoute as AdminRouteId) && verifiedRole !== 'admin') {
        setAccessDeniedRoute(nextRoute);
        showToast('Access restricted — admin sections require a verified admin account.');
        return;
      }
      if (nextRoute === 'developer-panel' && verifiedRole !== 'developer') {
        setAccessDeniedRoute(nextRoute);
        showToast('Developer access requires a server-assigned developer account.');
        return;
      }
      clearAccessDenied();
      const protectedUserRoutes: RouteId[] = ['sell', 'support', 'orders', 'checkout', 'bill', 'profile'];
      if (!firebaseUser && protectedUserRoutes.includes(nextRoute)) {
        showToast('Sign in to access this feature.');
        setRoute('login');
        return;
      }
      if (nextRoute !== route) {
        pushHistorySnapshot();
      }
      setRoute(nextRoute);
      setScreenState('ready');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [clearAccessDenied, firebaseUser, pushHistorySnapshot, route, showToast, verifiedRole],
  );

  // Guard manual hash navigation (e.g. #admin-dashboard or #developer-panel)
  useEffect(() => {
    const checkHashAccess = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (!hash) return;
      if (isBlockedRouteHash(window.location.hash, verifiedRole, ADMIN_ROUTES)) {
        setAccessDeniedRoute(hash);
      }
    };
    checkHashAccess();
    window.addEventListener('hashchange', checkHashAccess);
    return () => window.removeEventListener('hashchange', checkHashAccess);
  }, [verifiedRole]);

  const handleSelectShopSection = useCallback(
    (section: 'top' | 'new' | 'brands') => {
      clearAccessDenied();
      if (route !== 'home' || homeSection !== section) {
        pushHistorySnapshot();
      }
      setHomeSection(section);
      if (section === 'new') {
        setFilters((prev) => ({ ...prev, sort: 'new' }));
      }
      setRoute('home');
      setScreenState('ready');
      window.setTimeout(() => {
        if (section === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (section === 'new') {
          const el =
            document.getElementById('gsm-section-newest') ||
            document.getElementById('gsm-all-phones');
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (section === 'brands') {
          document.getElementById('gsm-shop-by-brand')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }
      }, 45);
    },
    [clearAccessDenied, homeSection, pushHistorySnapshot, route],
  );

  const handleSelectOrdersTab = useCallback(
    (tab: 'orders' | 'reservations') => {
      clearAccessDenied();
      if (!firebaseUser) {
        showToast('Sign in to view your reservations and orders.');
        setRoute('login');
        return;
      }
      if (route !== 'orders' || ordersTab !== tab) {
        pushHistorySnapshot();
      }
      setOrdersTab(tab);
      setRoute('orders');
      setScreenState('ready');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [clearAccessDenied, firebaseUser, ordersTab, pushHistorySnapshot, route, showToast],
  );

  const handleGoBack = useCallback(() => {
    clearAccessDenied();
    const stack = navHistoryRef.current;
    const candidate = [...stack].reverse().find((item) => !SKIP_BACK_HISTORY_ROUTES.has(item.route));
    if (candidate) {
      const idx = stack.lastIndexOf(candidate);
      setNavHistory(stack.slice(0, idx));
      setRoute(candidate.route);
      setSelectedPhoneId(candidate.selectedPhoneId);
      setOrdersTab(candidate.ordersTab);
      setHomeSection(candidate.homeSection);
      setFilters(candidate.filters);
      setScreenState('ready');
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: candidate.scrollY, behavior: 'auto' });
      });
      return;
    }

    // Safe fallback when history is empty: never log out and never re-enter checkout
    const fallbackRoute: RouteId =
      verifiedRole === 'developer' && role === 'developer'
        ? 'developer-panel'
        : verifiedRole === 'admin' && role === 'admin'
          ? 'admin-dashboard'
          : 'home';
    setRoute(fallbackRoute);
    setHomeSection('top');
    setScreenState('ready');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [clearAccessDenied, role, verifiedRole]);

  const updateRecPrefs = useCallback(
    (next: LocalRecPrefs) => {
      setRecPrefs(next);
      try {
        window.localStorage.setItem(REC_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage restrictions
      }
      if (firebaseUser) {
        void saveUserRecommendationPrefs(firebaseUser.uid, {
          personalizationEnabled: next.personalizationEnabled,
          consentGiven: next.consentGiven,
        });
      }
    },
    [firebaseUser],
  );

  const handleTogglePersonalization = useCallback(
    (enabled: boolean) => {
      updateRecPrefs({
        personalizationEnabled: enabled,
        consentGiven: enabled ? true : recPrefs.consentGiven,
        consentPromptDismissed: true,
      });
      showToast(
        enabled
          ? 'Personalised phone recommendations turned on'
          : 'Personalisation turned off — showing newest & popular phones',
      );
    },
    [recPrefs.consentGiven, showToast, updateRecPrefs],
  );

  const handleGrantConsent = useCallback(() => {
    updateRecPrefs({
      personalizationEnabled: true,
      consentGiven: true,
      consentPromptDismissed: true,
    });
    showToast('Personalised recommendations enabled');
  }, [showToast, updateRecPrefs]);

  const handleDeclineConsent = useCallback(() => {
    updateRecPrefs({
      personalizationEnabled: false,
      consentGiven: false,
      consentPromptDismissed: true,
    });
    showToast('Personalisation kept off — showing newest & popular phones');
  }, [showToast, updateRecPrefs]);

  const handleTrackRecommendation = useCallback(
    (eventType: 'view' | 'add_to_cart', phoneId: number, placement: RecommendationPlacement) => {
      const targetPhone = phones.find((p) => p.id === phoneId);
      void trackRecommendationEvent({ eventType, phoneId, placement });
      if (firebaseUser) {
        void logRecommendationEventToFirestore({
          phoneId,
          phoneName: targetPhone?.name,
          eventType,
          placement,
        });
      }
    },
    [firebaseUser, phones],
  );

  const handleFiltersChange = useCallback((next: CatalogFilters) => {
    setFilters(next);
    const trimmed = next.query.trim();
    if (trimmed.length >= 2) {
      setSearchHistory((prev) => {
        const updated = [trimmed, ...prev.filter((s) => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 10);
        try {
          window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // Ignore storage restrictions
        }
        return updated;
      });
    }
  }, []);

  const handleViewDetails = useCallback(
    (phoneId: number) => {
      pushHistorySnapshot();
      setSelectedPhoneId(phoneId);
      setRecentlyViewed((prev) => [phoneId, ...prev.filter((id) => id !== phoneId)].slice(0, 5));
      setRoute('detail');
      setScreenState('ready');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushHistorySnapshot],
  );

  const handleToggleWishlist = useCallback(
    (phoneId: number) => {
      const exists = wishlist.includes(phoneId);
      setWishlist((prev) => (prev.includes(phoneId) ? prev.filter((id) => id !== phoneId) : [...prev, phoneId]));
      showToast(exists ? 'Removed from wishlist' : 'Saved to wishlist');
      if (firebaseUser) {
        void setUserSavedPhoneInFirestore(firebaseUser.uid, 'wishlist', phoneId, !exists).catch(() => {});
      }
    },
    [firebaseUser, showToast, wishlist],
  );

  const handleToggleCart = useCallback(
    (phoneId: number) => {
      const result = toggleCartItem(cart, phones, phoneId);
      if (result.action === 'blocked') {
        showToast(`Cannot add — this phone is ${result.blockedStatus}`);
        return;
      }
      setCart(result.nextCart);
      showToast(result.action === 'removed' ? 'Removed from cart' : 'Added to cart');
      if (firebaseUser) {
        void setUserSavedPhoneInFirestore(
          firebaseUser.uid,
          'cart',
          phoneId,
          result.action === 'added',
        ).catch(() => {});
      }
    },
    [cart, firebaseUser, phones, showToast],
  );

  const handleRemoveUnavailableFromCart = useCallback(() => {
    const { nextCart, removedIds } = removeUnavailableCartItems(cart, phones);
    if (removedIds.length === 0) return;
    setCart(nextCart);
    showToast(
      `Removed ${removedIds.length} unavailable ${removedIds.length === 1 ? 'phone' : 'phones'} from cart`,
    );
    if (firebaseUser) {
      for (const id of removedIds) {
        void setUserSavedPhoneInFirestore(firebaseUser.uid, 'cart', id, false).catch(() => {});
      }
    }
  }, [cart, firebaseUser, phones, showToast]);

  const handleOpenCheckout = useCallback(
    (phoneId: number, mode: CheckoutMode) => {
      clearAccessDenied();
      if (!firebaseUser) {
        showToast('Please sign in before buying or reserving a phone.');
        setRoute('login');
        return;
      }
      pushHistorySnapshot();
      setSelectedPhoneId(phoneId);
      setCheckoutMode(mode);
      setRoute('checkout');
      setScreenState('ready');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [clearAccessDenied, firebaseUser, pushHistorySnapshot, showToast],
  );

  const pushNotification = useCallback((item: Omit<AppNotification, 'createdAt' | 'read'>) => {
    setNotifications((prev) => {
      if (prev.some((n) => n.id === item.id)) return prev;
      return [{ ...item, createdAt: Date.now(), read: false }, ...prev].slice(0, 30);
    });
  }, []);

  const handlePaymentVerified = useCallback(
    (serverOrder: ServerOrderPayload) => {
      const dateLabel = new Date().toLocaleDateString('en-IN');

      if (serverOrder.mode === 'reserve') {
        const newOrder: OrderRecord = mapServerOrderToRecord(serverOrder);
        setPhones((prev) =>
          prev.map((p) => (p.id === serverOrder.phoneId ? { ...p, status: 'Reserved' } : p)),
        );
        setCart((prev) => prev.filter((id) => id !== serverOrder.phoneId));
        setOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
        setActiveOrderId(newOrder.id);
        setPaymentResultStatus('paid');
        setPaymentResultMessage('');
        setRoute('bill');
        setScreenState('ready');
        pushNotification({
          id: `res-${serverOrder.internalOrderId}`,
          title: `Reserved: ${serverOrder.phoneName}`,
          message: 'Phone locked for 24 hours from server timestamp. View the live countdown on your bill or My reservations.',
          kind: 'info',
        });
        showToast(`${serverOrder.phoneName} reserved & verified`);
        window.scrollTo({ top: 0, behavior: 'auto' });
        void syncFromServer();
        return;
      }

      if (serverOrder.mode === 'balance') {
        const newFullOrder: OrderRecord = {
          id: serverOrder.internalOrderId,
          phoneId: serverOrder.phoneId,
          phoneName: serverOrder.phoneName,
          kind: 'Order',
          amountPaidInr: serverOrder.serverPriceInr,
          totalPriceInr: serverOrder.serverPriceInr,
          paymentMethod: serverOrder.paymentMethod,
          dateLabel,
          pinCode: serverOrder.pinCode,
          note: serverOrder.note,
          step: serverOrder.trackingStep ?? 0,
          invoiceNo: serverOrder.invoiceNo,
          paymentId: serverOrder.paymentId,
          bill: serverOrder.bill,
          balancePaid: true,
        };

        setPhones((prev) =>
          prev.map((p) => (p.id === serverOrder.phoneId ? { ...p, status: 'Sold' } : p)),
        );
        setOrders((prev) => {
          const updatedPrev = prev.map((o) => {
            if (
              o.kind === 'Reservation' &&
              o.phoneId === serverOrder.phoneId &&
              (o.reservationStatus === 'Reserved' || (!o.reservationStatus && !o.balancePaid))
            ) {
              return {
                ...o,
                reservationStatus: 'Completed' as const,
                completedAt: serverOrder.completedAt ?? Date.now(),
                balancePaid: true,
                convertedOrderId: serverOrder.internalOrderId,
                note: 'Balance paid — converted to full order. Timer stopped.',
                bill: o.bill ? { ...o.bill, status: 'Completed' as const } : o.bill,
              };
            }
            return o;
          });
          return [newFullOrder, ...updatedPrev.filter((o) => o.id !== newFullOrder.id)];
        });
        setActiveOrderId(newFullOrder.id);
        setPaymentResultStatus('paid');
        setPaymentResultMessage('');
        setRoute('payment-success');
        setScreenState('ready');
        pushNotification({
          id: `bal-${serverOrder.internalOrderId}`,
          title: `Order confirmed: ${serverOrder.phoneName}`,
          message: 'Balance verified. Reservation timer stopped, buyer bill generated, and 4-step delivery tracking started in My orders.',
          kind: 'success',
        });
        showToast(`Balance verified (₹${serverOrder.amountInr.toLocaleString('en-IN')})`);
        window.scrollTo({ top: 0, behavior: 'auto' });
        void syncFromServer();
        return;
      }

      const newOrder: OrderRecord = {
        id: serverOrder.internalOrderId,
        phoneId: serverOrder.phoneId,
        phoneName: serverOrder.phoneName,
        kind: 'Order',
        amountPaidInr: serverOrder.amountInr,
        totalPriceInr: serverOrder.serverPriceInr,
        paymentMethod: serverOrder.paymentMethod,
        dateLabel,
        pinCode: serverOrder.pinCode,
        note: serverOrder.note,
        step: serverOrder.trackingStep ?? 0,
        invoiceNo: serverOrder.invoiceNo,
        paymentId: serverOrder.paymentId,
        bill: serverOrder.bill,
        balancePaid: true,
      };
      setPhones((prev) =>
        prev.map((p) => (p.id === serverOrder.phoneId ? { ...p, status: 'Sold' } : p)),
      );
      setCart((prev) => prev.filter((id) => id !== serverOrder.phoneId));
      setOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
      setActiveOrderId(newOrder.id);
      setPaymentResultStatus('paid');
      setPaymentResultMessage('');
      setRoute('payment-success');
      setScreenState('ready');
      pushNotification({
        id: `ord-${serverOrder.internalOrderId}`,
        title: `Order confirmed: ${serverOrder.phoneName}`,
        message: 'Payment verified on server. Track Confirmed → Shipped → Out for delivery → Delivered in My orders.',
        kind: 'success',
      });
      showToast('Payment verified on server');
      window.scrollTo({ top: 0, behavior: 'auto' });
      void syncFromServer();
    },
    [pushNotification, showToast, syncFromServer],
  );

  const handleCancelReservation = useCallback(
    async (reservationId: string): Promise<string | null> => {
      try {
        const result = await cancelServerReservation(reservationId);
        setServerOffsetMs(result.serverNow - Date.now());
        const updated = mapServerOrderToRecord(result.reservation);
        setOrders((prev) => prev.map((o) => (o.id === reservationId ? { ...o, ...updated } : o)));
        setPhones((prev) =>
          prev.map((p) =>
            p.id === updated.phoneId ? { ...p, status: 'Available' } : p,
          ),
        );
        pushNotification({
          id: `cancel-${reservationId}`,
          title: `Reservation cancelled: ${updated.phoneName}`,
          message: `Deducted ₹${updated.cancellationFeeInr ?? 150} (30%). Refund of ₹${updated.refundAmountInr ?? 350} is processing (ref: ${updated.refundRefId ?? 'pending'}).`,
          kind: 'info',
        });
        showToast('Reservation cancelled — phone unlocked & ₹350 refund initiated');
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not cancel reservation.';
      }
    },
    [pushNotification, showToast],
  );

  const handleCancelOrder = useCallback(
    async (orderId: string, reason?: string): Promise<string | null> => {
      try {
        const result = await cancelServerOrder(orderId, reason);
        setServerOffsetMs(result.serverNow - Date.now());
        const updated = mapServerOrderToRecord(result.order);
        setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...updated } : o)));
        setPhones((prev) =>
          prev.map((p) =>
            p.id === updated.phoneId ? { ...p, status: 'Available' } : p,
          ),
        );
        pushNotification({
          id: `cancel-order-${orderId}`,
          title: `Order cancelled: ${updated.phoneName}`,
          message: updated.note || 'Cancelled before shipping. Phone relisted as Available.',
          kind: 'info',
        });
        showToast('Order cancelled before shipping');
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not cancel order.';
      }
    },
    [pushNotification, showToast],
  );

  const handlePaymentOutcome = useCallback(
    (status: 'failed' | 'pending', message: string) => {
      setPaymentResultStatus(status);
      setPaymentResultMessage(message);
      setRoute('payment-success');
      setScreenState('ready');
      showToast(
        status === 'pending'
          ? 'Payment pending — order not confirmed'
          : 'Payment failed — lock released',
      );
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [showToast],
  );

  const handleViewBill = useCallback(
    (order: OrderRecord) => {
      pushHistorySnapshot();
      setActiveOrderId(order.id);
      setSelectedPhoneId(order.phoneId);
      setRoute('bill');
      setScreenState('ready');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushHistorySnapshot],
  );

  const handleCopyBillNo = useCallback(
    (billNo: string) => {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(billNo)
          .then(() => showToast('Bill number copied'))
          .catch(() => showToast(billNo));
      } else {
        showToast(billNo);
      }
    },
    [showToast],
  );

  const handleRequestReturn = useCallback(
    async (orderId: string, reason: string): Promise<string | null> => {
      try {
        const created = await submitServerReturnRequest({ orderId, reason });
        setServerReturns((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  returnRequested: true,
                  returnId: created.id,
                  returnStatus: created.status,
                  returnReason: created.reason,
                  returnAdminNote: created.adminNote,
                  note: 'Return request submitted on server. Refund rules are TBD.',
                }
              : o,
          ),
        );
        showToast(`Return requested (${created.id})`);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not submit return request.';
      }
    },
    [showToast],
  );

  const handleSubmitSellRequest = useCallback(
    async (input: SellSubmissionDraft): Promise<string | null> => {
      const nextNum = 101 + sellRequests.length;
      const uniqueSuffix = Date.now().toString(36).toUpperCase().slice(-4);
      const submissionId = `GSM-S${nextNum}-${uniqueSuffix}`;
      const {
        imeiRawForScreen,
        imei2RawForScreen,
        sellerIdLast4ForScreen,
        photoHashesForScreen,
        ...cleanInput
      } = input;

      let screeningResult: Awaited<ReturnType<typeof screenSellSubmission>> | null = null;
      if (firebaseUser && imeiRawForScreen) {
        try {
          screeningResult = await screenSellSubmission({
            submissionId,
            brand: cleanInput.brand,
            modelName: cleanInput.modelName,
            storageGb: cleanInput.storageGb,
            ramGb: cleanInput.ramGb,
            ageMonths: cleanInput.ageMonths,
            condition: cleanInput.condition,
            askingPriceInr: cleanInput.askingPriceInr,
            estimatedRecommendedInr: cleanInput.recommendedInr ?? cleanInput.estimatedPriceInr,
            repairs: cleanInput.repairsList,
            accessories: cleanInput.accessoriesList,
            hasDualSim: Boolean(cleanInput.hasDualSim),
            imei: imeiRawForScreen,
            imei2: imei2RawForScreen,
            billProvided: Boolean(cleanInput.billProvided),
            billRefSummary: cleanInput.billRefSummary,
            sellerIdType: cleanInput.sellerIdType,
            sellerIdLast4: sellerIdLast4ForScreen,
            photoHashes: photoHashesForScreen,
            photoFilenames: cleanInput.photoNames,
            includePublicReference: true,
          });
        } catch (err) {
          return err instanceof Error ? err.message : 'IMEI & fraud verification failed.';
        }
      }

      const isBlocked = Boolean(screeningResult?.blockedFromApproval);
      const record: SellRequestRecord = {
        ...cleanInput,
        userId: firebaseUser?.uid,
        id: submissionId,
        status: isBlocked ? 'Rejected' : 'Submitted',
        submittedDate: new Date().toLocaleDateString('en-IN'),
        ...(screeningResult
          ? {
              hasDualSim: screeningResult.hasDualSim,
              imeiMasked: screeningResult.imeiMasked,
              imei2Masked: screeningResult.imei2Masked || cleanInput.imei2Masked,
              ceirStatus: screeningResult.ceirCheck.status,
              ceir2Status: screeningResult.ceir2Check?.status ?? cleanInput.ceir2Status,
              ceirCheckedAt: screeningResult.ceirCheck.checkedAt,
              ceirReferenceId: screeningResult.ceirCheck.referenceId,
              billStatus: screeningResult.billStatus,
              sellerIdMasked: screeningResult.sellerIdMasked || cleanInput.sellerIdMasked,
              sellerIdStatus: screeningResult.sellerIdStatus,
              physicalInspectionStatus: screeningResult.physicalInspectionStatus,
              fraudRiskLevel: screeningResult.riskLevel,
              fraudRiskScore: screeningResult.riskScore,
              fraudFlags: screeningResult.flags,
              fraudAiSummary: screeningResult.aiSummary,
              publicReferenceSummary: screeningResult.publicReference?.summary,
              publicReferenceSources: screeningResult.publicReference?.sources,
              blockedFromApproval: screeningResult.blockedFromApproval,
              blockReasons: screeningResult.blockReasons,
              needsManualReview: screeningResult.needsManualReview || cleanInput.needsManualReview,
              rejectReason: isBlocked ? screeningResult.blockReasons.join(' | ') : undefined,
              statusNote: isBlocked
                ? 'Blocked automatically by IMEI/fraud screening.'
                : screeningResult.ceirCheck.message,
            }
          : {}),
      };

      setSellRequests((prev) => [record, ...prev]);

      void saveSellRequestToFirestore(record).catch(() => {
        // Non-blocking fallback when offline or unverified
      });

      const recValue = record.recommendedInr ?? record.estimatedPriceInr;
      if (recValue > 0 && !isBlocked) {
        void saveSubmittedEstimateRecord({
          sellRequestId: record.id,
          brand: record.brand,
          model: record.modelName,
          storageGb: record.storageGb,
          ramGb: record.ramGb,
          ageMonths: record.ageMonths,
          condition: record.condition,
          repairs: record.repairsList ?? ['none'],
          accessories: record.accessoriesList ?? [],
          estimatedMinInr: record.estimateMinInr ?? recValue,
          estimatedMaxInr: record.estimateMaxInr ?? recValue,
          recommendedInr: recValue,
          basis: record.estimateBasis ?? 'admin_rules',
        }).catch(() => {
          // Non-blocking: admin calibration endpoint also receives fallbackContext upon inspection
        });
      }

      if (isBlocked) {
        showToast(`${record.id} blocked from approval & listing`);
      } else {
        showToast(`Sell request ${record.id} screened & submitted for review`);
      }
      return null;
    },
    [firebaseUser, sellRequests.length, showToast],
  );

  const handleSavePhone = useCallback(
    async (input: AdminPhoneInput): Promise<string | null> => {
      const targetPhoneId =
        input.id !== undefined ? input.id : phones.reduce((max, p) => Math.max(max, p.id), 0) + 1;

      const existingPhone = input.id !== undefined ? phones.find((p) => p.id === input.id) : undefined;
      const cleanSubId = input.submissionId?.trim() || undefined;
      const isListingTransition =
        !existingPhone || (input.status === 'Available' && existingPhone.status !== 'Available');
      const submissionIdChanged =
        Boolean(cleanSubId) && cleanSubId !== (existingPhone?.submissionId?.trim() || undefined);
      const submissionIdForServer =
        isListingTransition || submissionIdChanged ? cleanSubId : undefined;

      if (firebaseUser && verifiedRole === 'admin') {
        const syncRes = await syncAdminPhoneStrict({
          phoneId: targetPhoneId,
          name: input.name,
          priceInr: input.priceInr,
          status: input.status,
          imei: input.imeiRawForServer,
          imei2: input.imei2RawForServer,
          submissionId: submissionIdForServer,
          ownershipStatus: input.ownershipStatus,
        });
        if (!syncRes.ok) {
          return syncRes.error || 'Blocked by catalog verification rules.';
        }
      } else if (input.ownershipStatus !== 'Verified' && input.status === 'Available') {
        return 'Blocked: Only phones with "Verified" ownership status (IMEI, CEIR, bill & inspection) can be listed as Available.';
      }

      const extendedFields = {
        colour: input.colour,
        processor: input.processor,
        os: input.os,
        network: input.network,
        simType: input.simType,
        batteryHealthPct: input.batteryHealthPct,
        repairs: input.repairs,
        replacedParts: input.replacedParts,
        knownFaults: input.knownFaults,
        warranty: input.warranty,
        boxIncluded: input.boxIncluded,
        chargerIncluded: input.chargerIncluded,
        billIncluded: input.billIncluded,
        sellerType: input.sellerType,
        imeiMasked: verifiedRole === 'admin' ? input.imeiMasked : undefined,
        imei2Masked: verifiedRole === 'admin' ? input.imei2Masked : undefined,
        ownershipStatus: input.ownershipStatus,
        submissionId: cleanSubId ?? existingPhone?.submissionId,
        unitPhotos: input.unitPhotos,
        hidden: input.hidden,
      };

      if (input.id !== undefined) {
        setPhones((prev) =>
          prev.map((p) =>
            p.id === input.id
              ? {
                  ...p,
                  ...extendedFields,
                  name: input.name,
                  brand: input.brand,
                  priceInr: input.priceInr,
                  ageMonths: input.ageMonths,
                  ramGb: input.ramGb,
                  storageGb: input.storageGb,
                  displayInches: input.displayInches,
                  cameraMp: input.cameraMp,
                  batteryMah: input.batteryMah,
                  condition: input.condition,
                  status: input.status,
                }
              : p,
          ),
        );
        if (firebaseUser && verifiedRole === 'admin') {
          const existingPhone = phones.find((p) => p.id === input.id);
          void saveCatalogPhoneToFirestore({
            ...(existingPhone ?? { id: targetPhoneId, accentHex: '#2563EB' }),
            ...extendedFields,
            id: targetPhoneId,
            name: input.name,
            brand: input.brand,
            priceInr: input.priceInr,
            ageMonths: input.ageMonths,
            ramGb: input.ramGb,
            storageGb: input.storageGb,
            displayInches: input.displayInches,
            cameraMp: input.cameraMp,
            batteryMah: input.batteryMah,
            condition: input.condition,
            status: input.status,
            photoSourceNote:
              existingPhone?.photoSourceNote ??
              (input.unitPhotos?.length
                ? 'Actual unit photos attached by admin'
                : 'No actual unit photos uploaded yet — add real photos before publishing.'),
          }).catch(() => {});
        }
        showToast(`${input.name} updated`);
      } else {
        const newPhone: PhoneItem = {
          id: targetPhoneId,
          ...extendedFields,
          name: input.name,
          brand: input.brand,
          priceInr: input.priceInr,
          ageMonths: input.ageMonths,
          ramGb: input.ramGb,
          storageGb: input.storageGb,
          displayInches: input.displayInches,
          cameraMp: input.cameraMp,
          batteryMah: input.batteryMah,
          condition: input.condition,
          status: input.status,
          accentHex: ACCENT_PALETTE[targetPhoneId % ACCENT_PALETTE.length],
          photoSourceNote: input.unitPhotos?.length
            ? 'Actual unit photos attached by admin'
            : 'No actual unit photos uploaded yet — add real photos before publishing.',
        };
        setPhones((prev) => dedupePhonesById([newPhone, ...prev]));
        if (firebaseUser && verifiedRole === 'admin') {
          void saveCatalogPhoneToFirestore(newPhone).catch(() => {});
        }
        showToast(`${input.name} added to catalog`);
      }
      return null;
    },
    [firebaseUser, phones, showToast, verifiedRole],
  );

  const handleUpdatePrice = useCallback(
    (phoneId: number, priceInr: number) => {
      const target = phones.find((p) => p.id === phoneId);
      setPhones((prev) => prev.map((p) => (p.id === phoneId ? { ...p, priceInr } : p)));
      void syncAdminPhoneToServer({ phoneId, priceInr });
      if (firebaseUser && verifiedRole === 'admin' && target) {
        void saveCatalogPhoneToFirestore({ ...target, priceInr }).catch(() => {});
      }
      showToast('Price updated');
    },
    [firebaseUser, phones, showToast, verifiedRole],
  );

  const handleTogglePhoneHidden = useCallback(
    (phoneId: number, hidden: boolean) => {
      const target = phones.find((p) => p.id === phoneId);
      setPhones((prev) => prev.map((p) => (p.id === phoneId ? { ...p, hidden } : p)));
      if (target) {
        void syncAdminPhoneToServer({
          phoneId,
          priceInr: target.priceInr,
          hidden,
        });
      }
      showToast(hidden ? 'Phone hidden from shoppers' : 'Phone visible to shoppers');
    },
    [phones, showToast],
  );

  const handleOrderUpdatedFromAdmin = useCallback(
    (serverOrder: ServerOrderPayload) => {
      const mapped = mapServerOrderToRecord(serverOrder);
      setOrders((prev) => prev.map((o) => (o.id === mapped.id ? { ...o, ...mapped } : o)));
      if (serverOrder.orderCancelled || serverOrder.removedByAdmin || serverOrder.reservationStatus === 'Cancelled') {
        setPhones((prev) =>
          prev.map((p) => (p.id === serverOrder.phoneId ? { ...p, status: 'Available' } : p)),
        );
      }
    },
    [],
  );

  const handleAdminNotifyUser = useCallback(
    (title: string, message: string) => {
      pushNotification({
        id: `adm-note-${Date.now().toString(36)}`,
        title,
        message,
        kind: 'info',
      });
    },
    [pushNotification],
  );

  const handleDeletePhone = useCallback(
    (phoneId: number) => {
      setPhones((prev) => prev.filter((p) => p.id !== phoneId));
      setWishlist((prev) => prev.filter((id) => id !== phoneId));
      setCart((prev) => prev.filter((id) => id !== phoneId));
      if (firebaseUser && verifiedRole === 'admin') {
        void deleteCatalogPhoneFromFirestore(phoneId).catch(() => {});
      }
      showToast('Phone deleted from catalog');
    },
    [firebaseUser, showToast, verifiedRole],
  );

  const handlePublishAnnouncement = useCallback(
    (message: string) => {
      setAnnouncement(message);
      if (firebaseUser && verifiedRole === 'admin') {
        void saveAnnouncementToFirestore(message).catch(() => {});
      }
      showToast(message ? 'Announcement published to Home' : 'Announcement cleared');
    },
    [firebaseUser, showToast, verifiedRole],
  );

  const handleReviewSellRequest = useCallback(
    async (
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
    ): Promise<string | null> => {
      const target = sellRequests.find((r) => r.id === id);
      if (!target) return 'Sell request not found.';

      const approvedPrice =
        finalPriceInr && finalPriceInr > 0
          ? finalPriceInr
          : target.askingPriceInr > 0
            ? target.askingPriceInr
            : target.estimatedPriceInr;

      const parsedCeirCheckedAt = verification?.ceirCheckedDate
        ? Date.parse(`${verification.ceirCheckedDate}T12:00:00Z`)
        : target.ceirCheckedAt;

      const serverDecision =
        decision === 'Under Review' ||
        decision === 'New' ||
        decision === 'IMEI Check' ||
        decision === 'Inspection'
          ? 'Pending review'
          : decision === 'Changes Requested'
            ? 'Changes Requested'
            : decision;

      if (firebaseUser && verifiedRole === 'admin') {
        try {
          await verifyAdminSellRequest({
            submissionId: id,
            decision: serverDecision as
              | 'Pending review'
              | 'Changes Requested'
              | 'Approved'
              | 'Rejected'
              | 'Paid',
            ceirStatus: verification?.ceirStatus ?? target.ceirStatus,
            ceir2Status: verification?.ceir2Status ?? target.ceir2Status,
            ceirCheckedDate: verification?.ceirCheckedDate,
            ceirCheckedAt: Number.isFinite(parsedCeirCheckedAt) ? parsedCeirCheckedAt : undefined,
            ceirReferenceId: verification?.ceirReferenceId ?? target.ceirReferenceId,
            billStatus: verification?.billStatus ?? target.billStatus,
            sellerIdStatus: verification?.sellerIdStatus ?? target.sellerIdStatus,
            physicalInspectionStatus:
              verification?.physicalInspectionStatus ?? target.physicalInspectionStatus,
            finalPriceInr: finalPriceInr ?? (decision === 'Approved' ? approvedPrice : undefined),
            adminNote: reason,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Verification failed.';
          return msg;
        }
      }

      const hasDualSim = Boolean(target.hasDualSim || target.imei2Masked);
      const nextCeir = verification?.ceirStatus ?? target.ceirStatus;
      const nextCeir2 = verification?.ceir2Status ?? target.ceir2Status;
      const nextBill = verification?.billStatus ?? target.billStatus;
      const nextId = verification?.sellerIdStatus ?? target.sellerIdStatus;
      const nextInsp = verification?.physicalInspectionStatus ?? target.physicalInspectionStatus;

      if (decision === 'Approved') {
        if (
          target.blockedFromApproval ||
          nextCeir === 'blacklisted' ||
          nextCeir === 'duplicate' ||
          nextCeir === 'mismatched' ||
          (hasDualSim &&
            (nextCeir2 === 'blacklisted' ||
              nextCeir2 === 'duplicate' ||
              nextCeir2 === 'mismatched')) ||
          nextBill === 'mismatched' ||
          nextId === 'mismatched' ||
          nextInsp === 'mismatched' ||
          nextInsp === 'failed'
        ) {
          return 'Blocked: Blacklisted, duplicate, or mismatched phones cannot be approved or listed.';
        }
        if (
          !target.imeiMasked ||
          nextCeir !== 'clear' ||
          (hasDualSim && (!target.imei2Masked || nextCeir2 !== 'clear')) ||
          nextBill !== 'verified' ||
          nextId !== 'verified' ||
          nextInsp !== 'passed'
        ) {
          return 'Required before approval: valid IMEI(s), CEIR Clear for each slot, Bill Verified, Seller ID Verified, and Physical Inspection Passed.';
        }
      }

      if (decision === 'Approved') {
        const nextPhoneId = phones.reduce((max, p) => Math.max(max, p.id), 0) + 1;
        if (firebaseUser && verifiedRole === 'admin') {
          const syncRes = await syncAdminPhoneStrict({
            phoneId: nextPhoneId,
            name: `${target.modelName} (${target.storageGb} GB)`,
            priceInr: approvedPrice,
            status: 'Available',
            ownershipStatus: 'Verified',
            submissionId: target.id,
          });
          if (!syncRes.ok) {
            return syncRes.error || 'Catalog listing blocked by verification policy.';
          }
        }

        const sellerUnitPhotos: PhonePhotoSlot[] = (target.unitPhotoUrls ?? [])
          .filter((url): url is string => typeof url === 'string' && url.length > 0)
          .slice(0, 6)
          .map((url, idx) => ({
            side: (['front', 'back', 'left', 'right', 'top', 'bottom'][idx] ?? 'front') as PhonePhotoSlot['side'],
            url,
            kind: 'unit',
            caption: `Seller uploaded photo ${idx + 1}`,
          }));

        const listedPhone: PhoneItem = {
          id: nextPhoneId,
          name: `${target.modelName} (${target.storageGb} GB)`,
          brand: target.brand,
          ramGb: target.ramGb,
          storageGb: target.storageGb,
          ageMonths: target.ageMonths,
          condition: target.condition,
          priceInr: approvedPrice,
          status: 'Available',
          imeiMasked: verifiedRole === 'admin' ? target.imeiMasked : undefined,
          imei2Masked: verifiedRole === 'admin' ? target.imei2Masked : undefined,
          ownershipStatus: 'Verified',
          submissionId: target.id,
          accentHex: ACCENT_PALETTE[nextPhoneId % ACCENT_PALETTE.length],
          unitPhotos: sellerUnitPhotos.length > 0 ? sellerUnitPhotos : undefined,
          photoSourceNote:
            sellerUnitPhotos.length > 0
              ? 'Actual seller unit photos attached (verified).'
              : 'Verified (IMEI, CEIR, bill, seller ID & inspection) — upload unit photos before publishing.',
        };
        setPhones((prev) => dedupePhonesById([listedPhone, ...prev]));
        if (firebaseUser && verifiedRole === 'admin') {
          void saveCatalogPhoneToFirestore(listedPhone).catch(() => {});
        }
      }

      setSellRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: decision,
                statusNote: reason || r.statusNote,
                changesRequestedNote: decision === 'Changes Requested' ? reason : r.changesRequestedNote,
                rejectReason: decision === 'Rejected' ? reason : undefined,
                finalPriceInr: finalPriceInr ?? r.finalPriceInr,
                inspectedAt: finalPriceInr ? Date.now() : r.inspectedAt,
                inspectionNote: reason || r.inspectionNote,
                ceirStatus: nextCeir,
                ceir2Status: hasDualSim ? nextCeir2 : r.ceir2Status,
                ceirCheckedAt: Number.isFinite(parsedCeirCheckedAt)
                  ? parsedCeirCheckedAt
                  : r.ceirCheckedAt,
                ceirReferenceId: verification?.ceirReferenceId ?? r.ceirReferenceId,
                billStatus: nextBill,
                sellerIdStatus: nextId,
                physicalInspectionStatus: nextInsp,
                ownershipStatus:
                  decision === 'Approved'
                    ? 'Verified'
                    : nextCeir === 'blacklisted' ||
                        nextCeir === 'duplicate' ||
                        nextCeir === 'mismatched' ||
                        (hasDualSim &&
                          (nextCeir2 === 'blacklisted' ||
                            nextCeir2 === 'duplicate' ||
                            nextCeir2 === 'mismatched'))
                      ? 'Not verified'
                      : r.ownershipStatus,
                ...(decision === 'Paid'
                  ? {
                      payoutAmountInr,
                      payoutRef,
                      payoutStatus: 'Paid' as const,
                      payoutDate: new Date().toLocaleDateString('en-IN'),
                    }
                  : {}),
              }
            : r,
        ),
      );
      const firestoreStatus =
        decision === 'New' ||
        decision === 'IMEI Check' ||
        decision === 'Inspection' ||
        decision === 'Changes Requested'
          ? 'Under Review'
          : decision;
      void updateSellRequestInFirestore(
        id,
        {
          status: firestoreStatus,
          statusNote: reason || target.statusNote,
          ceirStatus: nextCeir,
          ...(hasDualSim && nextCeir2 ? { ceir2Status: nextCeir2 } : {}),
          ...(Number.isFinite(parsedCeirCheckedAt) ? { ceirCheckedAt: parsedCeirCheckedAt } : {}),
          ceirReferenceId: verification?.ceirReferenceId ?? target.ceirReferenceId,
          billStatus: nextBill,
          sellerIdStatus: nextId,
          physicalInspectionStatus: nextInsp,
          ...(decision === 'Approved' ? { ownershipStatus: 'Verified' as const } : {}),
          ...(decision === 'Rejected' ? { rejectReason: reason } : {}),
          ...(finalPriceInr
            ? {
                finalPriceInr,
                inspectedAt: Date.now(),
                inspectionNote: reason || target.inspectionNote,
              }
            : {}),
          ...(decision === 'Paid'
            ? {
                payoutAmountInr,
                payoutRef,
                payoutStatus: 'Paid' as const,
                payoutDate: new Date().toLocaleDateString('en-IN'),
              }
            : {}),
        },
        target,
      ).catch(() => {
        // Non-blocking if offline or sample entry
      });

      if (decision === 'Approved') {
        showToast(`${target.modelName} verified & approved at ₹${approvedPrice.toLocaleString('en-IN')}`);
      } else if (decision === 'Paid') {
        showToast(`Seller payout recorded (${payoutRef || 'done'})`);
      } else if (decision === 'Rejected') {
        showToast('Sell request rejected');
      } else if (decision === 'Changes Requested') {
        showToast('Seller asked to upload missing changes');
      } else {
        showToast(`Request ${id} moved to ${decision}`);
      }
      return null;
    },
    [firebaseUser, phones, sellRequests, showToast, verifiedRole],
  );

  const handleReviewReturn = useCallback(
    async (
      returnId: string,
      status: 'accepted' | 'rejected',
      adminNote: string,
      refundMethod?: RefundMethod,
      refundStatus?: 'pending' | 'processing' | 'refunded',
    ): Promise<string | null> => {
      try {
        const updated = await decideServerReturn({
          returnId,
          status,
          adminNote,
          refundMethod,
          refundStatus,
        });
        setServerReturns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setOrders((prev) =>
          prev.map((o) =>
            o.id === updated.orderId
              ? {
                  ...o,
                  returnRequested: true,
                  returnId: updated.id,
                  returnStatus: updated.status,
                  returnAdminNote: updated.adminNote,
                  returnRefundMethod: updated.refundMethod,
                  refundStatus:
                    updated.refundStatus === 'refunded'
                      ? 'refunded'
                      : updated.refundStatus === 'processing'
                        ? 'processing'
                        : o.refundStatus,
                  note:
                    updated.status === 'accepted'
                      ? `Return accepted (${updated.refundMethod || 'Method pending'}). Refund timeline is TBD.`
                      : 'Return rejected by admin. Contact 24x7 support for help.',
                }
              : o,
          ),
        );
        showToast(status === 'accepted' ? 'Return updated' : 'Return rejected');
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not update return decision.';
      }
    },
    [showToast],
  );

  const handleSubmitTicket = useCallback(
    async (message: string): Promise<string | null> => {
      try {
        const created = await submitServerSupportTicket(message);
        setTickets((prev) => [mapServerTicket(created), ...prev]);
        showToast(`Support ticket ${created.id} sent`);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not send support ticket.';
      }
    },
    [showToast],
  );

  const handleReplyTicket = useCallback(
    async (ticketId: string, reply: string): Promise<string | null> => {
      try {
        const updated = await replyServerSupportTicket({ ticketId, reply });
        setTickets((prev) =>
          prev.map((t) => (t.id === updated.id ? mapServerTicket(updated) : t)),
        );
        showToast('Reply sent');
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not send reply.';
      }
    },
    [showToast],
  );

  const handleEnableOrRotateMaintenance = useCallback(async (): Promise<string | null> => {
    try {
      const result = await enableServerMaintenance();
      setMaintenanceActive(result.status.active);
      setMaintenanceKeyVersion(result.status.keyVersion);
      setMaintenanceDevCount(result.status.activeDeveloperCount);
      setLastDevNote(result.status.lastDevNote);
      setAccessKey(result.accessKey);
      setDevUnlocked(false);
      void saveMaintenanceBannerToFirestore(result.status.active, result.status.lastDevNote).catch(() => {});
      showToast('Maintenance ON — new random key issued (old keys revoked)');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not enable maintenance mode.';
    }
  }, [showToast]);

  const handleDisableMaintenance = useCallback(async (): Promise<string | null> => {
    try {
      const status = await disableServerMaintenance();
      setMaintenanceActive(status.active);
      setMaintenanceKeyVersion(status.keyVersion);
      setMaintenanceDevCount(status.activeDeveloperCount);
      setLastDevNote(status.lastDevNote);
      setAccessKey('');
      setDevUnlocked(false);
      void saveMaintenanceBannerToFirestore(status.active, status.lastDevNote).catch(() => {});
      showToast('Maintenance OFF — key & developer sessions revoked');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not disable maintenance mode.';
    }
  }, [showToast]);

  const handleCopyKey = useCallback(() => {
    if (!accessKey) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(accessKey)
        .then(() => showToast('Developer key copied'))
        .catch(() => showToast('Copy failed — select the key manually'));
    } else {
      showToast('Copy not supported here — select the key manually');
    }
  }, [accessKey, showToast]);

  const handleUnlockDeveloper = useCallback(
    async (enteredKey: string): Promise<string | null> => {
      try {
        await verifyServerDeveloperKey(enteredKey);
        setDevUnlocked(true);
        showToast('Developer panel unlocked');
        return null;
      } catch (err) {
        setDevUnlocked(false);
        return err instanceof Error ? err.message : 'Access key verification failed.';
      }
    },
    [showToast],
  );

  const handleMarkDevUpdateComplete = useCallback(
    async (note: string): Promise<string | null> => {
      try {
        const status = await submitServerDeveloperNote(note);
        setLastDevNote(status.lastDevNote);
        setMaintenanceActive(status.active);
        showToast('Update note saved');
        return null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save update note.';
        if (/revoked|OFF/i.test(msg)) {
          setDevUnlocked(false);
          setMaintenanceActive(false);
        }
        return msg;
      }
    },
    [showToast],
  );

  const handleResetDemoData = useCallback(() => {
    setOrders([]);
    setServerReturns([]);
    setTickets([]);
    setCart([]);
    setActiveOrderId(null);
    if (verifiedRole === 'admin') {
      setPhones(SAMPLE_PHONES);
      void resetServerDemoLocks();
      showToast('Demo orders and catalog reset');
    } else {
      showToast('Local demo view cleared');
    }
  }, [showToast, verifiedRole]);

  const handleContinueAsGuest = useCallback(() => {
    setIsGuest(true);
    setRole('user');
    setRoute('home');
    setScreenState('ready');
    showToast('Browsing public catalog as guest');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [showToast]);

  const handleAuthComplete = useCallback(
    (message: string) => {
      showToast(message);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [showToast],
  );

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // Proceed to clear local session state regardless
    }
    setFirebaseUser(null);
    setVerifiedRole('user');
    setRole('user');
    setIsGuest(false);
    setWishlist([]);
    setCart([]);
    setOrders([]);
    setSellRequests(INITIAL_SELL_REQUESTS);
    setTickets([]);
    setServerReturns([]);
    setActiveOrderId(null);
    setAccessKey('');
    setDevUnlocked(false);
    setNavHistory([]);
    try {
      window.localStorage.removeItem(WISHLIST_STORAGE_KEY);
      window.localStorage.removeItem(CART_STORAGE_KEY);
      window.localStorage.removeItem(ORDERS_STORAGE_KEY);
      window.localStorage.removeItem(SELL_REQUESTS_STORAGE_KEY);
      window.localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setRoute('login');
    showToast('Signed out safely');
  }, [showToast]);

  const handleResendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent. Check your inbox.');
    } catch {
      showToast('Could not resend verification email right now.');
    }
  }, [showToast]);

  const handleChangeRoleSafe = useCallback(
    (next: PreviewRole) => {
      if (verifiedRole !== 'admin') return;
      setRole(next === 'admin' ? 'admin' : 'user');
    },
    [verifiedRole],
  );

  const handleCompleteWelcome = useCallback(() => {
    setShowWelcome(false);
  }, []);

  const handleReplayWelcome = useCallback(() => {
    setSplashKey((k) => k + 1);
    setShowWelcome(true);
  }, []);

  const selectedPhone = phones.find((p) => p.id === selectedPhoneId);
  const activeOrder = activeOrderId
    ? orders.find((o) => o.id === activeOrderId)
    : orders.find((o) => o.bill);
  const activeReservationForPhone = orders.find(
    (o) =>
      o.kind === 'Reservation' &&
      o.phoneId === selectedPhoneId &&
      (o.reservationStatus === 'Reserved' || (!o.reservationStatus && !o.balancePaid)),
  );
  const isOwnReservation = Boolean(activeReservationForPhone);
  const availableCartCount = cart.filter((id) =>
    phones.some((p) => p.id === id && p.status === 'Available'),
  ).length;

  const reservationsCount = orders.filter(
    (o) =>
      o.kind === 'Reservation' &&
      (o.reservationStatus === 'Reserved' || (!o.reservationStatus && !o.balancePaid)),
  ).length;
  const ordersCount = orders.filter((o) => o.kind !== 'Reservation').length;
  const activeSidebarKey: SidebarNavKey =
    route === 'home'
      ? homeSection === 'new'
        ? 'shop-new'
        : homeSection === 'brands'
          ? 'shop-brands'
          : 'shop-home'
      : route === 'orders'
        ? ordersTab === 'reservations'
          ? 'reservations'
          : 'orders'
        : route === 'detail' || route === 'checkout' || route === 'payment-success'
          ? 'shop-home'
          : route === 'bill'
            ? 'reservations'
            : (route as SidebarNavKey);
  const previousHistoryEntry = [...navHistory]
    .reverse()
    .find((item) => !SKIP_BACK_HISTORY_ROUTES.has(item.route));
  const canGoBack = Boolean(previousHistoryEntry) || route !== 'home';

  const authSummary: ActiveAuthSummary | null = firebaseUser
    ? {
        name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User',
        email: firebaseUser.email || '',
        emailVerified: firebaseUser.emailVerified,
        verifiedRole,
        isGuest: false,
      }
    : isGuest
      ? {
          name: 'Guest',
          email: '',
          emailVerified: false,
          verifiedRole: 'user',
          isGuest: true,
        }
      : null;

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <LoadingState label="Checking account session..." />
      </div>
    );
  }

  return (
    <>
      {showWelcome && <WelcomeSplash key={splashKey} onComplete={handleCompleteWelcome} />}

      {route === 'login' ? (
        <LoginScreen
          onContinueAsGuest={handleContinueAsGuest}
          onAuthComplete={handleAuthComplete}
          onToggleTheme={handleToggleTheme}
          theme={theme}
        />
      ) : (
        <NavigationShell
          route={route}
          activeSidebarKey={activeSidebarKey}
          canGoBack={canGoBack}
          previousPageLabel={previousHistoryEntry?.label}
          onBack={handleGoBack}
          onNavigate={handleNavigate}
          onSelectShopSection={handleSelectShopSection}
          onSelectOrdersTab={handleSelectOrdersTab}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          visualTheme={visualTheme}
          onChangeVisualTheme={handleChangeVisualTheme}
          role={role}
          onChangeRole={handleChangeRoleSafe}
          menuOpen={menuOpen}
          onToggleMenu={setMenuOpen}
          onReplayWelcome={handleReplayWelcome}
          onOpenLogin={() => handleNavigate('login')}
          onOpenCartDrawer={() => setCartDrawerOpen(true)}
          cartCount={availableCartCount}
          wishlistCount={wishlist.length}
          reservationsCount={reservationsCount}
          ordersCount={ordersCount}
          maintenanceActive={maintenanceActive}
          authUser={authSummary}
          onSignOut={handleSignOut}
          onResendVerification={handleResendVerification}
          filters={filters}
          onChangeFilters={handleFiltersChange}
          brandOptions={deriveBrandOptions(phones)}
          shopProfile={shopProfile}
          onSearchSubmit={() => {
            const q = filters.query.trim();
            if (q.length >= 2) {
              setSearchHistory((prev) => {
                const updated = [q, ...prev.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 10);
                try {
                  window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(updated));
                } catch {
                  // Ignore
                }
                return updated;
              });
            }
            window.setTimeout(() => {
              document.getElementById('gsm-all-phones')?.scrollIntoView({ behavior: 'smooth' });
            }, 30);
          }}
        >
          {accessDeniedRoute ||
          (ADMIN_ROUTES.includes(route as AdminRouteId) && verifiedRole !== 'admin') ||
          (route === 'developer-panel' && verifiedRole !== 'developer') ? (
            <section
              role="alert"
              className="gsm-card mx-auto my-8 max-w-lg space-y-4 p-8 text-center"
            >
              <p className="text-xs font-semibold tracking-wider text-[var(--gsm-danger-ink)]">
                Access restricted
              </p>
              <h1 className="font-display text-3xl font-bold text-[var(--gsm-ink)] sm:text-4xl">
                Private dashboard section
              </h1>
              <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
                This section is reserved strictly for verified store administrators. Customer
                accounts cannot view or access admin inventory, orders, seller verification, or
                reports.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    clearAccessDenied();
                    setRoute('home');
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                  className="gsm-btn gsm-btn-cta px-6 text-sm"
                >
                  Return to storefront
                </button>
              </div>
            </section>
          ) : verifiedRole === 'developer' && role === 'developer' ? (
            <DeveloperPanelView
              maintenanceActive={maintenanceActive}
              isUnlocked={devUnlocked}
              lastUpdateMessage={lastDevNote}
              onUnlock={handleUnlockDeveloper}
              onMarkUpdateComplete={handleMarkDevUpdateComplete}
            />
          ) : role === 'user' && maintenanceActive ? (
            <MaintenanceNoticeView />
          ) : verifiedRole === 'admin' && role === 'admin' ? (
            <AdminViews
              route={
                ADMIN_ROUTES.includes(route as AdminRouteId)
                  ? (route as AdminRouteId)
                  : 'admin-dashboard'
              }
              screenState={screenState}
              onChangeState={setScreenState}
              onNavigate={handleNavigate}
              phones={phones}
              returns={serverReturns}
              sellRequests={sellRequests}
              tickets={tickets}
              announcement={announcement}
              maintenanceActive={maintenanceActive}
              maintenanceKeyVersion={maintenanceKeyVersion}
              maintenanceDevCount={maintenanceDevCount}
              accessKey={accessKey}
              lastDevNote={lastDevNote}
              serverOffsetMs={serverOffsetMs}
              shopProfile={shopProfile}
              onShopProfileUpdated={setShopProfile}
              onSavePhone={handleSavePhone}
              onUpdatePrice={handleUpdatePrice}
              onTogglePhoneHidden={handleTogglePhoneHidden}
              onDeletePhone={handleDeletePhone}
              onPublishAnnouncement={handlePublishAnnouncement}
              onReviewSellRequest={handleReviewSellRequest}
              onAdminReservationCollected={() => {
                void syncFromServer();
                showToast('Reservation marked collected');
              }}
              onOrderUpdatedFromAdmin={handleOrderUpdatedFromAdmin}
              onAdminNotifyUser={handleAdminNotifyUser}
              onReviewReturn={handleReviewReturn}
              onReplyTicket={handleReplyTicket}
              onEnableOrRotateMaintenance={handleEnableOrRotateMaintenance}
              onDisableMaintenance={handleDisableMaintenance}
              onCopyKey={handleCopyKey}
              onSwitchToDeveloper={() => {
                showToast('Developer access requires signing in with a server-verified developer account.');
              }}
            />
          ) : route === 'home' ? (
            <CatalogHome
              phones={phones.filter((p) => !p.hidden)}
              announcement={announcement}
              filters={filters}
              onChangeFilters={handleFiltersChange}
              wishlist={wishlist}
              cart={cart}
              recentlyViewedIds={recentlyViewed}
              searchHistory={searchHistory}
              purchasedPhoneIds={orders.filter((o) => o.kind === 'Order').map((o) => o.phoneId)}
              personalizationEnabled={recPrefs.personalizationEnabled}
              consentGiven={recPrefs.consentGiven}
              consentPromptDismissed={recPrefs.consentPromptDismissed}
              onTogglePersonalization={handleTogglePersonalization}
              onGrantConsent={handleGrantConsent}
              onDeclineConsent={handleDeclineConsent}
              onTrackRecommendation={handleTrackRecommendation}
              onViewDetails={handleViewDetails}
              onToggleWishlist={handleToggleWishlist}
              onToggleCart={handleToggleCart}
              onBuyNow={(id) => handleOpenCheckout(id, 'buy')}
              onReserve={(id) => handleOpenCheckout(id, 'reserve')}
              onOpenCart={() => setCartDrawerOpen(true)}
              onOpenWishlist={() => handleNavigate('wishlist')}
            />
          ) : route === 'detail' ? (
            <PhoneDetailView
              phone={selectedPhone}
              allPhones={phones}
              wishlist={wishlist}
              cart={cart}
              recentlyViewedIds={recentlyViewed}
              activeReservation={activeReservationForPhone}
              orders={orders}
              serverOffsetMs={serverOffsetMs}
              isSignedIn={Boolean(firebaseUser)}
              screenState={screenState}
              onChangeState={setScreenState}
              onBack={() => handleNavigate('home')}
              onViewDetails={handleViewDetails}
              onToggleWishlist={handleToggleWishlist}
              onToggleCart={handleToggleCart}
              onBuyNow={(id) => handleOpenCheckout(id, 'buy')}
              onReserve={(id) => handleOpenCheckout(id, 'reserve')}
              onViewBill={handleViewBill}
              onPayBalance={(id) => handleOpenCheckout(id, 'balance')}
              onRequireLogin={() => handleNavigate('login')}
              onReservationExpired={() => void syncFromServer()}
              onTrackRecommendation={handleTrackRecommendation}
            />
          ) : route === 'sell' ? (
            <SellView
              submissions={sellRequests}
              screenState={screenState}
              onChangeState={setScreenState}
              onSubmitSellRequest={handleSubmitSellRequest}
              onBackHome={() => handleNavigate('home')}
            />
          ) : route === 'support' ? (
            <SupportView
              tickets={tickets}
              screenState={screenState}
              onChangeState={setScreenState}
              onSubmitTicket={handleSubmitTicket}
              shopProfile={shopProfile}
            />
          ) : route === 'profile' ? (
            <ProfileView
              user={firebaseUser}
              verifiedRole={verifiedRole}
              screenState={screenState}
              personalizationEnabled={recPrefs.personalizationEnabled}
              consentGiven={recPrefs.consentGiven}
              theme={theme}
              visualTheme={visualTheme}
              onToggleTheme={handleToggleTheme}
              onChangeVisualTheme={handleChangeVisualTheme}
              onTogglePersonalization={handleTogglePersonalization}
              onChangeState={setScreenState}
              onProfileUpdated={(name) => showToast(`Profile updated (${name})`)}
              onAccountDeleted={() => {
                void handleSignOut();
              }}
              onBackHome={() => handleNavigate('home')}
            />
          ) : route === 'checkout' ? (
            <CheckoutView
              key={`${selectedPhoneId ?? 'none'}-${checkoutMode}`}
              phone={selectedPhone}
              mode={checkoutMode}
              isOwnReservation={isOwnReservation}
              screenState={screenState}
              onChangeState={setScreenState}
              onBack={handleGoBack}
              onPaymentVerified={handlePaymentVerified}
              onPaymentOutcome={handlePaymentOutcome}
              shopProfile={shopProfile}
            />
          ) : route === 'bill' ? (
            <ReservationBillView
              bill={activeOrder?.bill}
              orderRecord={activeOrder}
              shopProfile={shopProfile}
              isBalancePaid={Boolean(activeOrder?.balancePaid)}
              reservationStatus={activeOrder?.reservationStatus}
              serverOffsetMs={serverOffsetMs}
              screenState={screenState}
              onChangeState={setScreenState}
              onCopyBillNo={handleCopyBillNo}
              onPayBalance={(id) => handleOpenCheckout(id, 'balance')}
              onCancelReservation={handleCancelReservation}
              onReservationExpired={() => void syncFromServer()}
              onOpenOrders={() => handleSelectOrdersTab('orders')}
              onBackHome={() => handleNavigate('home')}
            />
          ) : route === 'payment-success' ? (
            <PaymentSuccessView
              order={activeOrder}
              resultStatus={paymentResultStatus}
              resultMessage={paymentResultMessage}
              onOpenOrders={() => handleSelectOrdersTab('orders')}
              onViewBill={handleViewBill}
              onRetryCheckout={() => handleNavigate('checkout')}
              onBackHome={() => handleNavigate('home')}
            />
          ) : (
            <PageViews
              route={route}
              role={role}
              screenState={screenState}
              onChangeState={setScreenState}
              onNavigate={handleNavigate}
              onChangeRole={handleChangeRoleSafe}
              allPhones={phones}
              wishlist={wishlist}
              cart={cart}
              orders={orders}
              activeOrdersTab={ordersTab}
              onChangeOrdersTab={setOrdersTab}
              notifications={notifications}
              serverOffsetMs={serverOffsetMs}
              shopProfile={shopProfile}
              onViewDetails={handleViewDetails}
              onToggleWishlist={handleToggleWishlist}
              onToggleCart={handleToggleCart}
              onBuyNow={(id) => handleOpenCheckout(id, 'buy')}
              onReserve={(id) => handleOpenCheckout(id, 'reserve')}
              onViewBill={handleViewBill}
              onPayBalance={(id) => handleOpenCheckout(id, 'balance')}
              onCancelReservation={handleCancelReservation}
              onCancelOrder={handleCancelOrder}
              onReservationExpired={() => void syncFromServer()}
              onRequestReturn={handleRequestReturn}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </NavigationShell>
      )}

      {route !== 'login' && (
        <MobiiAssistant
          onOpenSupport={() => handleNavigate('support')}
          onOpenOrders={() => {
            setOrdersTab('orders');
            handleNavigate('orders');
          }}
          onOpenReservations={() => {
            setOrdersTab('reservations');
            handleNavigate('orders');
          }}
          onOpenSell={() => handleNavigate('sell')}
          onOpenHome={() => handleNavigate('home')}
          onOpenLogin={() => handleNavigate('login')}
        />
      )}

      <CartDrawer
        isOpen={cartDrawerOpen}
        onClose={() => setCartDrawerOpen(false)}
        cartIds={cart}
        phones={phones}
        onToggleCart={handleToggleCart}
        onRemoveUnavailable={handleRemoveUnavailableFromCart}
        onViewDetails={handleViewDetails}
        onCheckout={(id) => handleOpenCheckout(id, 'buy')}
        onViewFullCart={() => handleNavigate('cart')}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="gsm-no-print fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[var(--gsm-border-strong)] bg-[var(--gsm-chrome)] px-4 py-2.5 text-sm font-semibold text-white shadow-xl md:bottom-6"
        >
          {toast}
        </div>
      )}
    </>
  );
}
