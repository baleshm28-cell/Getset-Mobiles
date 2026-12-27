import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Battery,
  BatteryCharging,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Flag,
  HardDrive,
  Heart,
  Layers,
  Lock,
  Package,
  Palette,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Star,
  Tag,
  Wifi,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getTranslations, type AppLanguage } from '../lib/i18n';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import {
  formatCountdown,
  getEffectiveServerNow,
  RESERVATION_REMINDER_WINDOW_MS,
  RESERVATION_URGENT_WINDOW_MS,
} from '../lib/countdown';
import { fetchPhoneReviews, submitListingReport, submitPhoneReview } from '../lib/operationsApi';
import {
  fetchSimilarPhones,
  type RecommendationPlacement,
  type RecommendedPhoneEntry,
} from '../lib/recommendationsApi';
import {
  CONDITION_MEANINGS,
  PHOTO_SIDES,
  type OrderRecord,
  type PhoneItem,
  type PhonePhotoSlot,
  type PhoneReview,
  type ScreenState,
} from '../types/navigation';
import { PhoneCard } from './PhoneCard';
import {
  getMissingPhotoSides,
  PhoneSlotImage,
  resolvePhoneGallery,
  toPhonePhotoSlug,
} from './PhoneVisual';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

interface PhoneDetailViewProps {
  phone: PhoneItem | undefined;
  allPhones: PhoneItem[];
  wishlist: number[];
  cart: number[];
  recentlyViewedIds: number[];
  activeReservation?: OrderRecord;
  orders?: OrderRecord[];
  serverOffsetMs: number;
  isSignedIn: boolean;
  screenState: ScreenState;
  language?: AppLanguage;
  onChangeState: (state: ScreenState) => void;
  onBack: () => void;
  onViewDetails: (phoneId: number) => void;
  onToggleWishlist: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
  onReserve: (phoneId: number) => void;
  onViewBill: (order: OrderRecord) => void;
  onPayBalance: (phoneId: number) => void;
  onRequireLogin: () => void;
  onReservationExpired: () => void;
  onTrackRecommendation?: (
    eventType: 'view' | 'add_to_cart',
    phoneId: number,
    placement: RecommendationPlacement,
  ) => void;
}

function showOrNotProvided(val: string | number | undefined | null, suffix = ''): string {
  if (val === undefined || val === null || String(val).trim() === '') {
    return 'Not provided';
  }
  return `${val}${suffix}`;
}

function showBoolOrNotProvided(val: boolean | undefined): string {
  if (val === undefined) return 'Not provided';
  return val ? 'Included' : 'Not included';
}

const REPORT_REASONS = [
  'Wrong or misleading specs',
  'Photo does not match model',
  'Missing scratches / fault disclosure',
  'Suspicious price or ownership concern',
  'Duplicate or already sold listing',
];

export function PhoneDetailView({
  phone,
  allPhones,
  wishlist,
  cart,
  recentlyViewedIds,
  activeReservation,
  orders = [],
  serverOffsetMs,
  isSignedIn,
  screenState,
  language = 'en',
  onChangeState,
  onBack,
  onViewDetails,
  onToggleWishlist,
  onToggleCart,
  onBuyNow,
  onReserve,
  onViewBill,
  onPayBalance,
  onRequireLogin,
  onReservationExpired,
  onTrackRecommendation,
}: PhoneDetailViewProps) {
  const tr = getTranslations(language);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState<1 | 1.75 | 2.5>(1.75);
  const [tickNow, setTickNow] = useState(() => getEffectiveServerNow(serverOffsetMs));
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState('');
  const [similarEntries, setSimilarEntries] = useState<RecommendedPhoneEntry[]>([]);
  const [reviews, setReviews] = useState<PhoneReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [activeSpecTile, setActiveSpecTile] = useState<string | null>(null);
  const swipeStartX = useRef<number | null>(null);
  const expiryTriggeredRef = useRef(false);

  useEffect(() => {
    setSelectedIdx(0);
    setSelectedVariantIdx(0);
    setZoomOpen(false);
    setReportOpen(false);
    setReportError('');
    setReportSuccess('');
    expiryTriggeredRef.current = false;
  }, [phone?.id]);

  useEffect(() => {
    if (!phone?.id) {
      setSimilarEntries([]);
      setReviews([]);
      return;
    }
    let active = true;
    void fetchSimilarPhones(phone.id, 6)
      .then((res) => {
        if (active) setSimilarEntries(res.items);
      })
      .catch(() => {
        if (active) setSimilarEntries([]);
      });
    void fetchPhoneReviews(phone.id)
      .then((list) => {
        if (active) setReviews(list);
      })
      .catch(() => {
        if (active) setReviews([]);
      });
    return () => {
      active = false;
    };
  }, [phone?.id]);

  useEffect(() => {
    if (!activeReservation?.expiresAt || activeReservation.reservationStatus !== 'Reserved') {
      return;
    }
    const timer = window.setInterval(() => {
      const now = getEffectiveServerNow(serverOffsetMs);
      setTickNow(now);
      if (activeReservation.expiresAt && now >= activeReservation.expiresAt && !expiryTriggeredRef.current) {
        expiryTriggeredRef.current = true;
        onReservationExpired();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeReservation, onReservationExpired, serverOffsetMs]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  const colorVariants = phone?.colorVariants ?? [];
  const activeColorVariant = colorVariants[selectedVariantIdx] ?? null;

  const gallerySlides = useMemo(() => {
    if (!phone) return [];
    const { unitSlots, referenceSlots, bySide } = resolvePhoneGallery(phone);
    // Actual unit photos ALWAYS come first (including extra scratch close-ups)
    const slides: { key: string; label: string; slot: PhonePhotoSlot | null }[] = [];
    for (const u of unitSlots) {
      const sideLabel = PHOTO_SIDES.find((s) => s.id === u.side)?.label ?? u.side;
      slides.push({
        key: `unit-${u.side}-${u.url.slice(-12)}`,
        label: sideLabel,
        slot: u,
      });
    }
    // Then ensure all 6 canonical angles are represented (using selected colour finish photos when available)
    for (const s of PHOTO_SIDES) {
      if (unitSlots.some((u) => u.side === s.id)) continue;
      let slot: PhonePhotoSlot | null = referenceSlots.find((r) => r.side === s.id) ?? bySide[s.id] ?? null;
      if (activeColorVariant && s.id === 'front' && activeColorVariant.frontUrl) {
        slot = {
          side: 'front',
          url: activeColorVariant.frontUrl,
          kind: 'reference',
          caption: `${activeColorVariant.name} finish — reference studio photo`,
        };
      } else if (activeColorVariant && s.id === 'back' && activeColorVariant.backUrl) {
        slot = {
          side: 'back',
          url: activeColorVariant.backUrl,
          kind: 'reference',
          caption: `${activeColorVariant.name} finish — reference studio photo`,
        };
      }
      slides.push({
        key: `side-${s.id}-${activeColorVariant?.id ?? 'default'}`,
        label: s.label,
        slot,
      });
    }
    return slides;
  }, [phone, activeColorVariant]);

  if (screenState === 'loading') {
    return <LoadingState label="Loading phone details..." />;
  }

  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load this phone right now. Try again to reload the details."
        onRetry={() => onChangeState('ready')}
      />
    );
  }

  if (!phone || screenState === 'empty') {
    return (
      <EmptyState
        title="Phone not found"
        description="This listing may have been removed. Return to Home to browse available phones."
        actionLabel="Back to home"
        onAction={onBack}
      />
    );
  }

  const available = phone.status === 'Available';
  const wishlisted = wishlist.includes(phone.id);
  const inCart = cart.includes(phone.id);
  const safeIdx = gallerySlides.length > 0 ? selectedIdx % gallerySlides.length : 0;
  const activeSlide = gallerySlides[safeIdx] ?? { key: 'empty', label: 'Front', slot: null };

  const remainingMs =
    activeReservation?.reservationStatus === 'Reserved' && activeReservation.expiresAt
      ? Math.max(0, activeReservation.expiresAt - tickNow)
      : null;
  const isUrgent = remainingMs !== null && remainingMs > 0 && remainingMs < RESERVATION_URGENT_WINDOW_MS;
  const isReminder =
    remainingMs !== null && remainingMs > 0 && remainingMs <= RESERVATION_REMINDER_WINDOW_MS;

  const turn = (delta: number) => {
    if (gallerySlides.length === 0) return;
    setSelectedIdx((prev) => (prev + delta + gallerySlides.length) % gallerySlides.length);
  };

  const similarPhones = useMemo(() => {
    if (!phone) return [];
    const availableById = new Map(
      allPhones.filter((p) => p.status === 'Available' && p.id !== phone.id).map((p) => [p.id, p]),
    );
    const out: { phone: PhoneItem; reason: string }[] = [];
    for (const entry of similarEntries) {
      const candidate = availableById.get(entry.phoneId);
      if (candidate) {
        out.push({ phone: candidate, reason: entry.reason });
        availableById.delete(entry.phoneId);
      }
    }
    if (out.length === 0) {
      const localMatches = Array.from(availableById.values())
        .sort((a, b) => {
          const brandScore = (p: PhoneItem) => (p.brand === phone.brand ? -1 : 0);
          return (
            brandScore(a) - brandScore(b) ||
            Math.abs(a.priceInr - phone.priceInr) - Math.abs(b.priceInr - phone.priceInr)
          );
        })
        .slice(0, 4);
      for (const candidate of localMatches) {
        out.push({
          phone: candidate,
          reason:
            candidate.brand === phone.brand
              ? `Same ${phone.brand} brand & available`
              : 'Similar price range & available',
        });
      }
    }
    return out;
  }, [allPhones, phone, similarEntries]);

  const morePhones = allPhones
    .filter((p) => p.id !== phone.id)
    .sort((a, b) => (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id);
  const recentPhones = recentlyViewedIds
    .filter((id) => id !== phone.id)
    .map((id) => allPhones.find((p) => p.id === id))
    .filter((p): p is PhoneItem => Boolean(p));

  const coreSpecRows = [
    { label: 'Brand', value: phone.brand, icon: Tag },
    { label: 'Model', value: phone.name, icon: Smartphone },
    { label: 'Colour', value: showOrNotProvided(activeColorVariant?.name ?? phone.colour), icon: Palette },
    { label: 'Price', value: formatInr(phone.priceInr), icon: Award },
    { label: 'RAM', value: phone.ramGb !== undefined ? `${phone.ramGb} GB` : tr.notProvided, icon: Layers },
    { label: 'Storage', value: phone.storageGb !== undefined ? `${phone.storageGb} GB` : tr.notProvided, icon: HardDrive },
    { label: 'Age', value: formatPhoneAge(phone.ageMonths), icon: Clock },
    {
      label: 'Display',
      value:
        phone.displayDetails ||
        (phone.displayInches !== undefined ? `${phone.displayInches.toFixed(1)} in` : tr.notProvided),
      icon: Smartphone,
    },
    { label: 'Processor', value: showOrNotProvided(phone.processor), icon: Cpu },
    {
      label: 'Cameras',
      value:
        phone.cameraDetails ||
        (phone.cameraMp !== undefined ? `${phone.cameraMp} MP` : tr.notProvided),
      icon: Camera,
    },
    {
      label: 'Battery',
      value: phone.batteryMah !== undefined ? `${phone.batteryMah} mAh` : tr.notProvided,
      icon: BatteryCharging,
    },
    { label: 'OS', value: showOrNotProvided(phone.os), icon: Layers },
    { label: 'Network', value: showOrNotProvided(phone.network), icon: Wifi },
    { label: 'SIM type', value: showOrNotProvided(phone.simType), icon: Smartphone },
  ];

  const conditionSpecRows = [
    {
      label: 'Condition grade',
      value: `${phone.condition} — ${phone.conditionMeaning || CONDITION_MEANINGS[phone.condition]}`,
      icon: Award,
    },
    {
      label: 'Battery health',
      value: phone.batteryHealthPct !== undefined ? `${phone.batteryHealthPct}%` : tr.notProvided,
      icon: Battery,
    },
    { label: 'Repairs', value: showOrNotProvided(phone.repairs), icon: Wrench },
    { label: 'Replaced parts', value: showOrNotProvided(phone.replacedParts), icon: Wrench },
    { label: 'Known faults', value: showOrNotProvided(phone.knownFaults), icon: Flag },
    { label: 'Warranty', value: showOrNotProvided(phone.warranty), icon: ShieldCheck },
    { label: 'Original box', value: showBoolOrNotProvided(phone.boxIncluded), icon: Package },
    { label: 'Charger', value: showBoolOrNotProvided(phone.chargerIncluded), icon: BatteryCharging },
    { label: 'Seller type', value: showOrNotProvided(phone.sellerType), icon: Tag },
    {
      label: 'Ownership & CEIR',
      value:
        phone.ownershipStatus === 'Verified'
          ? 'Verified (IMEI, bill, ID & inspection cleared)'
          : phone.ownershipStatus || 'Pending check',
      icon: ShieldCheck,
    },
  ];

  const isVerifiedBuyer = Boolean(
    isSignedIn &&
      orders.some(
        (o) => o.kind === 'Order' && !o.orderCancelled && o.phoneId === phone.id,
      ),
  );
  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null;

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!phone) return;
    if (!isSignedIn) {
      onRequireLogin();
      return;
    }
    setReviewError('');
    setReviewSuccess('');
    setReviewBusy(true);
    try {
      const saved = await submitPhoneReview({
        phoneId: phone.id,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setReviewComment('');
      setReviewSuccess('Thank you! Your verified buyer review has been posted.');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not post review.');
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireLogin();
      return;
    }
    setReportError('');
    setReportSuccess('');
    setReportBusy(true);
    try {
      const saved = await submitListingReport({
        phoneId: phone!.id,
        phoneName: phone!.name,
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportSuccess(`Report ${saved.id} submitted to admin for review.`);
      setReportDetails('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportBusy(false);
    }
  }

  const missingSides = getMissingPhotoSides(phone);
  const slug = toPhonePhotoSlug(phone.name);

  return (
    <div className="gsm-page-enter space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
            {phone.name}
          </h1>
          <p className="mt-1 text-base italic text-[var(--gsm-accent-text)]">
            Look closer, choose better.
          </p>
        </div>
        {phone.photoSourceNote && (
          <p className="gsm-info-box px-3 py-1.5 text-xs font-medium text-[var(--gsm-ink-muted)]">
            {phone.photoSourceNote}
          </p>
        )}
      </div>

      {/* Live 24-hour reservation countdown banner shown strictly to the reserving customer */}
      {activeReservation && activeReservation.reservationStatus === 'Reserved' && remainingMs !== null && (
        <section
          role="status"
          aria-live="polite"
          className={`gsm-info-box p-4 sm:p-5 ${
            isUrgent
              ? 'border-rose-500 bg-rose-500/15 text-rose-950 dark:text-rose-100'
              : isReminder
                ? 'border-amber-500 bg-amber-500/15 text-amber-950 dark:text-amber-100'
                : 'border-emerald-500/50 bg-emerald-500/10 text-[var(--gsm-ink)]'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-bold">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isUrgent
                    ? 'Less than 1 hour left on your reservation!'
                    : isReminder
                      ? 'Reminder: less than 2 hours left on your reservation'
                      : 'Reserved for you'}
                </span>
              </p>
              <p className="font-mono text-2xl font-extrabold tabular-nums">
                {formatCountdown(remainingMs)}
              </p>
              <p className="text-xs opacity-90">
                Bill {activeReservation.id} · Calculated from the server clock. If it reaches zero,
                this phone unlocks automatically and balance payment stops.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onViewBill(activeReservation)}
                className="gsm-btn gsm-btn-outline text-xs sm:text-sm"
              >
                View bill
              </button>
              <button
                type="button"
                onClick={() => onPayBalance(phone.id)}
                className="gsm-btn gsm-btn-cta text-xs sm:text-sm"
              >
                Pay balance
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Top split: clean 6-angle gallery + purchase module */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.08fr_1fr] lg:items-start">
        <section className="gsm-card space-y-4 p-4 sm:p-6">
          {/* Real phone photo in its own clean phone frame — NO outer card, border, or drawn frame */}
          <div
            role="region"
            aria-label={`${phone.name} ${activeSlide.label} photo. Swipe left or right to change view.`}
            onPointerDown={(e) => {
              swipeStartX.current = e.clientX;
            }}
            onPointerUp={(e) => {
              if (swipeStartX.current === null) return;
              const delta = e.clientX - swipeStartX.current;
              if (Math.abs(delta) > 35) {
                turn(delta < 0 ? 1 : -1);
              }
              swipeStartX.current = null;
            }}
            className="flex min-h-[300px] touch-pan-y select-none items-center justify-center py-2 sm:min-h-[380px]"
          >
            <PhoneSlotImage
              phoneName={phone.name}
              slot={activeSlide.slot}
              sideLabel={activeSlide.label}
              missingFilename={`${slug}-${activeSlide.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jpg`}
              className="h-[270px] w-full max-w-[360px] rounded-[1.5rem] object-contain shadow-xl sm:h-[340px]"
            />
          </div>

          {/* Caption, kind label & zoom button placed strictly BELOW the image */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--gsm-ink)]">
                {activeSlide.label} view ·{' '}
                <span className="text-[var(--gsm-accent-text)]">
                  {activeSlide.slot
                    ? activeSlide.slot.kind === 'unit'
                      ? 'Actual unit photo'
                      : 'Reference image'
                    : 'Photo not available'}
                </span>
              </p>
              {activeSlide.slot?.caption && (
                <p className="text-[var(--gsm-ink-muted)]">{activeSlide.slot.caption}</p>
              )}
            </div>
            {activeSlide.slot && (
              <button
                type="button"
                onClick={() => {
                  setZoomScale(1.75);
                  setZoomOpen(true);
                }}
                className="gsm-btn gsm-btn-outline min-h-[38px] px-3 py-1 text-xs"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                Zoom
              </button>
            )}
          </div>

          {/* Prev / Next arrows */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => turn(-1)}
              aria-label="Previous phone view"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)] active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <p aria-live="polite" className="text-sm font-medium text-[var(--gsm-ink-muted)]">
              {safeIdx + 1} of {gallerySlides.length} · Swipe to switch sides
            </p>
            <button
              type="button"
              onClick={() => turn(1)}
              aria-label="Next phone view"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)] active:scale-95"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* 6-side thumbnails (actual unit photos first) */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {gallerySlides.map((slide, idx) => {
              const active = safeIdx === idx;
              return (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  aria-pressed={active}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink-muted)] hover:border-[var(--gsm-accent)]'
                  }`}
                >
                  <div className="flex h-12 w-full items-center justify-center overflow-hidden">
                    <PhoneSlotImage
                      phoneName={phone.name}
                      slot={slide.slot}
                      sideLabel={slide.label}
                      compactFallback
                      className="h-full w-full rounded-lg object-contain shadow-xs"
                    />
                  </div>
                  <span className="truncate">{slide.label}</span>
                  <span className="text-[10px] font-normal opacity-80">
                    {slide.slot
                      ? slide.slot.kind === 'unit'
                        ? 'Unit'
                        : 'Ref'
                      : 'Missing'}
                  </span>
                </button>
              );
            })}
          </div>

          {missingSides.length > 0 && (
            <div className="gsm-info-box p-3 text-xs text-[var(--gsm-ink-muted)]">
              <p className="font-semibold text-[var(--gsm-ink)]">
                Missing side photos ({missingSides.length})
              </p>
              <p className="mt-1 font-mono text-[11px] leading-relaxed">
                Files needed: {missingSides.map((m) => m.filename).join(', ')}
              </p>
            </div>
          )}
        </section>

        {/* Purchase summary */}
        <section className="gsm-card space-y-5 p-5 sm:p-6">
          <div>
            <p className="text-sm font-medium text-[var(--gsm-ink-muted)]">
              {phone.brand} · {phone.condition} condition · {formatPhoneAge(phone.ageMonths)}
            </p>
            <div className="font-mono mt-2 text-3xl font-bold tabular-nums text-[var(--gsm-ink)] sm:text-4xl">
              {formatInr(phone.priceInr)}
            </div>
            <p className="mt-1 text-sm font-medium text-[var(--gsm-ink-muted)]">
              Status: <strong>{phone.status}</strong>
            </p>
          </div>

          {/* Interactive colour / finish selector using real mobile studio photos */}
          {colorVariants.length > 0 && (
            <div className="space-y-2.5 border-t border-[var(--gsm-border)] pt-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--gsm-ink-muted)]">
                  Colour finish
                </span>
                <span className="font-bold text-[var(--gsm-ink)]">
                  {activeColorVariant?.name ?? phone.colour}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {colorVariants.map((variant, idx) => {
                  const selected = idx === selectedVariantIdx;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantIdx(idx);
                        setSelectedIdx(0);
                      }}
                      aria-pressed={selected}
                      className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                        selected
                          ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)] shadow-sm'
                          : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink-muted)] hover:border-[var(--gsm-accent)] hover:text-[var(--gsm-ink)]'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-black/20 dark:border-white/30"
                        style={{ backgroundColor: variant.hex }}
                        aria-hidden="true"
                      />
                      <span>{variant.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--gsm-ink-muted)]">
                Select a colour finish tag; verified actual unit &amp; reference photos load above.
              </p>
            </div>
          )}

          <div className="gsm-info-box flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
            <span>
              <strong>Ownership &amp; CEIR check:</strong> {phone.ownershipStatus || 'Pending check'}.
              IMEI numbers, purchase bills, and seller identity records are verified internally and
              restricted strictly to authorised admin.
            </span>
          </div>

          {!available && !activeReservation && (
            <div className="gsm-info-box flex items-start gap-2.5 p-3.5 text-sm font-medium text-[var(--gsm-ink)]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
              <span>
                {phone.status === 'Sold'
                  ? 'This phone is already sold.'
                  : 'Reserved. This phone is locked for the customer who reserved it.'}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            {available && (
              <>
                <button
                  type="button"
                  onClick={() => onBuyNow(phone.id)}
                  className="gsm-btn gsm-btn-cta flex-1"
                >
                  {tr.buyNow}
                </button>
                <button
                  type="button"
                  onClick={() => onReserve(phone.id)}
                  className="gsm-btn gsm-btn-view flex-1"
                >
                  {tr.reserveFor500}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onToggleWishlist(phone.id)}
              aria-pressed={wishlisted}
              className={`gsm-btn flex-1 ${wishlisted ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
            >
              <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} aria-hidden="true" />
              {wishlisted ? tr.savedLabel : tr.saveLabel}
            </button>
            {available && (
              <button
                type="button"
                onClick={() => onToggleCart(phone.id)}
                aria-pressed={inCart}
                className={`gsm-btn flex-1 ${inCart ? 'gsm-btn-primary' : 'gsm-btn-outline'}`}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                {inCart ? tr.inCartLabel : tr.addToCart}
              </button>
            )}
          </div>

          {/* Reservation & policy summary */}
          <ul className="space-y-1.5 border-t border-[var(--gsm-border)] pt-4 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
            <li>• Reserve for ₹500 to lock the phone for 24 hours (server clock).</li>
            <li>• Cancel within 24 hours: 30% fee (₹150) deducted, ₹350 refunded.</li>
            <li>• If the 24-hour reservation expires: phone unlocks &amp; fee handling is TBD.</li>
            <li>• 2 to 3 day delivery in applicable areas (final PIN list TBD).</li>
            <li>• 24-hour return request window (exact refund rules TBD).</li>
          </ul>

          {/* Report listing */}
          <div className="border-t border-[var(--gsm-border)] pt-4">
            {!reportOpen ? (
              <button
                type="button"
                onClick={() => {
                  setReportOpen(true);
                  setReportError('');
                  setReportSuccess('');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[var(--gsm-ink-muted)] underline underline-offset-4 hover:text-[var(--gsm-accent)]"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Report this listing
              </button>
            ) : (
              <form onSubmit={(e) => void handleSubmitReport(e)} className="gsm-card-muted space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--gsm-ink)]">Report listing</p>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    aria-label="Close report form"
                    className="rounded-lg p-1 text-[var(--gsm-ink-muted)] hover:text-[var(--gsm-ink)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <select
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-xs text-[var(--gsm-ink)]"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Optional details for admin review"
                  className="w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 py-2 text-xs text-[var(--gsm-ink)]"
                />
                {reportError && (
                  <p role="alert" className="text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
                    {reportError}
                  </p>
                )}
                {reportSuccess && (
                  <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {reportSuccess}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={reportBusy}
                  className="gsm-btn gsm-btn-primary min-h-[40px] text-xs"
                >
                  {reportBusy ? 'Submitting...' : 'Submit report'}
                </button>
              </form>
            )}
          </div>
        </section>
      </div>

      {/* Clean, Responsive Interactive Spec Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <section className="gsm-card min-w-0 space-y-4 overflow-hidden p-5 sm:p-6">
          <div className="space-y-1 border-b border-[var(--gsm-border)] pb-3">
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">{tr.phoneSpecsHeading}</h2>
            <p className="text-xs text-[var(--gsm-ink-muted)]">{tr.phoneSpecsSub}</p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {coreSpecRows.map((row) => {
              const Icon = row.icon;
              const selected = activeSpecTile === `core-${row.label}`;
              const missing = row.value === 'Not provided' || row.value === tr.notProvided;
              return (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => setActiveSpecTile(selected ? null : `core-${row.label}`)}
                  aria-pressed={selected}
                  className={`gsm-spec-tile flex min-w-0 w-full flex-col items-start gap-1.5 overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    selected
                      ? 'border-[var(--gsm-border-strong)] bg-[var(--gsm-accent-soft)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] hover:border-[var(--gsm-border-strong)] hover:bg-[var(--gsm-accent-soft)]/50'
                  }`}
                >
                  <span className="flex w-full min-w-0 items-center gap-2 text-xs font-medium text-[var(--gsm-ink-muted)]">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 break-words">{row.label}</span>
                  </span>
                  <span
                    className={`w-full min-w-0 break-words [overflow-wrap:anywhere] pl-8 text-sm font-semibold leading-snug tabular-nums text-[var(--gsm-ink)] ${
                      missing ? 'font-normal italic opacity-70' : ''
                    }`}
                  >
                    {row.value}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section
          aria-label={tr.conditionChecksHeading}
          className="gsm-card min-w-0 space-y-4 overflow-hidden p-5 sm:p-6"
        >
          <div className="space-y-1 border-b border-[var(--gsm-border)] pb-3">
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">{tr.conditionChecksHeading}</h2>
            <p className="text-xs text-[var(--gsm-ink-muted)]">{tr.conditionChecksSub}</p>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {conditionSpecRows.map((row) => {
              const Icon = row.icon;
              const selected = activeSpecTile === `cond-${row.label}`;
              const missing = row.value === 'Not provided' || row.value === tr.notProvided;
              return (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => setActiveSpecTile(selected ? null : `cond-${row.label}`)}
                  aria-pressed={selected}
                  className={`gsm-spec-tile flex min-w-0 w-full flex-col gap-1.5 overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-colors sm:flex-row sm:items-start sm:justify-between sm:gap-4 ${
                    selected
                      ? 'border-[var(--gsm-border-strong)] bg-[var(--gsm-accent-soft)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] hover:border-[var(--gsm-border-strong)] hover:bg-[var(--gsm-accent-soft)]/50'
                  }`}
                >
                  <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-[var(--gsm-ink-muted)] sm:mt-0.5">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="whitespace-nowrap">{row.label}</span>
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] pl-8 text-sm font-semibold leading-snug text-[var(--gsm-ink)] sm:pl-0 sm:text-right ${
                      missing ? 'font-normal italic opacity-70' : ''
                    }`}
                  >
                    {row.value}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Verified Buyer Ratings & Reviews */}
      <section className="gsm-card space-y-5 p-5 sm:p-6" aria-label="Verified buyer reviews">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">{tr.buyerReviewsHeading}</h2>
            <p className="text-xs text-[var(--gsm-ink-muted)]">
              {tr.verifiedBuyerRuleNote}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 py-2">
            <Star className="h-5 w-5 fill-amber-400 text-amber-500" aria-hidden="true" />
            <span className="font-mono text-lg font-extrabold text-[var(--gsm-ink)]">
              {avgRating ? `${avgRating} / 5` : 'No ratings yet'}
            </span>
            <span className="text-xs text-[var(--gsm-ink-muted)]">
              ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
            </span>
          </div>
        </div>

        {isVerifiedBuyer ? (
          <form onSubmit={(e) => void handleSubmitReview(e)} className="gsm-card-muted space-y-3 p-4">
            <p className="text-sm font-bold text-[var(--gsm-ink)]">Add your verified buyer review</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--gsm-ink-muted)]">Your rating:</span>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star} star${star === 1 ? '' : 's'}`}
                  aria-pressed={reviewRating === star}
                  onClick={() => setReviewRating(star)}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                    reviewRating >= star
                      ? 'border-amber-500 bg-amber-500/20 text-amber-500'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink-muted)]'
                  }`}
                >
                  <Star className={`h-4 w-4 ${reviewRating >= star ? 'fill-current' : ''}`} />
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              maxLength={600}
              required
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share battery life, screen condition, or shop service (min 5 chars)"
              className="gsm-input w-full px-3 py-2 text-sm"
            />
            {reviewError && (
              <p role="alert" className="text-xs font-semibold text-[var(--gsm-danger-ink)]">
                {reviewError}
              </p>
            )}
            {reviewSuccess && (
              <p role="status" className="text-xs font-semibold text-[var(--gsm-success-ink)]">
                {reviewSuccess}
              </p>
            )}
            <button
              type="submit"
              disabled={reviewBusy || reviewComment.trim().length < 5}
              className="gsm-btn gsm-btn-primary text-xs sm:text-sm disabled:opacity-50"
            >
              {reviewBusy ? 'Posting review...' : 'Post verified review'}
            </button>
          </form>
        ) : (
          <p className="gsm-info-box p-3 text-xs text-[var(--gsm-ink-muted)]">
            Want to rate this phone? Complete a purchase first — only verified buyers can leave ratings and reviews.
          </p>
        )}

        {reviews.length === 0 ? (
          <p className="text-sm text-[var(--gsm-ink-muted)]">
            No customer reviews yet for this model.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {reviews.map((rev) => (
              <article key={rev.id} className="gsm-card-muted space-y-1.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--gsm-ink)]">{rev.userName}</p>
                  <div className="flex items-center gap-0.5 text-amber-500" aria-label={`${rev.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${s <= rev.rating ? 'fill-current' : 'opacity-30'}`}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs font-medium text-[var(--gsm-success-ink)]">
                  Verified buyer · {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                </p>
                <p className="text-sm leading-relaxed text-[var(--gsm-ink)]">{rev.comment}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recently viewed */}
      {recentPhones.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-[var(--gsm-ink)]">Recently viewed</h2>
          <div className="flex flex-wrap gap-2">
            {recentPhones.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onViewDetails(item.id)}
                className="gsm-btn gsm-btn-outline text-sm"
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Similar phones (strictly Available phones only, with short reasons) */}
      {similarPhones.length > 0 && (
        <section aria-label="Similar phones" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-bold text-[var(--gsm-ink)]">Similar phones</h2>
            <p className="text-xs text-[var(--gsm-ink-muted)]">
              Only available phones shown (sold &amp; locked phones excluded)
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {similarPhones.map(({ phone: item, reason }) => (
              <PhoneCard
                key={`similar-${item.id}`}
                phone={item}
                reason={reason}
                isWishlisted={wishlist.includes(item.id)}
                isInCart={cart.includes(item.id)}
                onViewDetails={(id) => {
                  onTrackRecommendation?.('view', id, 'similar_phones');
                  onViewDetails(id);
                }}
                onToggleWishlist={onToggleWishlist}
                onToggleCart={(id) => {
                  if (!cart.includes(id)) {
                    onTrackRecommendation?.('add_to_cart', id, 'similar_phones');
                  }
                  onToggleCart(id);
                }}
                onBuyNow={(id) => {
                  onTrackRecommendation?.('view', id, 'similar_phones');
                  onBuyNow(id);
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* More phones */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[var(--gsm-ink)]">More phones</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {morePhones.map((item) => (
            <PhoneCard
              key={item.id}
              phone={item}
              isWishlisted={wishlist.includes(item.id)}
              isInCart={cart.includes(item.id)}
              onViewDetails={onViewDetails}
              onToggleWishlist={onToggleWishlist}
              onToggleCart={onToggleCart}
              onBuyNow={onBuyNow}
            />
          ))}
        </div>
      </section>

      {/* Interactive zoom lightbox modal with side switching */}
      {zoomOpen && activeSlide.slot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Zoomed ${phone.name} ${activeSlide.label} view`}
          className="fixed inset-0 z-50 flex flex-col bg-black/92 p-4 text-white backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <p className="text-sm font-semibold">
              {phone.name} · {activeSlide.label} (
              {activeSlide.slot.kind === 'unit' ? 'Actual unit photo' : 'Reference image'})
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => turn(-1)}
                aria-label="Previous zoomed view"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => turn(1)}
                aria-label="Next zoomed view"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoomScale((s) => (s === 2.5 ? 1.75 : 1))}
                aria-label="Zoom out"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20"
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-xs tabular-nums">{zoomScale.toFixed(2)}×</span>
              <button
                type="button"
                onClick={() => setZoomScale((s) => (s === 1 ? 1.75 : 2.5))}
                aria-label="Zoom in"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close zoom viewer"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-auto rounded-2xl border border-white/40 bg-white/95 p-6 shadow-2xl">
            <img
              src={activeSlide.slot.url}
              alt={`${phone.name} ${activeSlide.label} zoomed`}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${zoomScale})` }}
              className="max-h-[75vh] w-auto origin-center object-contain transition-transform duration-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
