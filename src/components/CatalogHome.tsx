import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck, Sparkles } from 'lucide-react';
import {
  DEFAULT_FILTERS,
  deriveBrandOptions,
  filterAndSortPhones,
  formatInr,
} from '../data/samplePhones';
import { matchesPriceBand } from '../lib/storefrontState';
import {
  fetchPersonalizedRecommendations,
  type RecommendationPlacement,
  type RecommendationResponseData,
} from '../lib/recommendationsApi';
import { recordZeroResultSearch } from '../lib/operationsApi';
import type { CatalogFilters, PhoneItem } from '../types/navigation';
import { Hero3DShowcase } from './Hero3DShowcase';
import { PhoneCard } from './PhoneCard';
import { EmptyState } from './StatePanel';

interface CatalogHomeProps {
  phones: PhoneItem[];
  announcement: string;
  filters: CatalogFilters;
  onChangeFilters: (next: CatalogFilters) => void;
  wishlist: number[];
  cart: number[];
  recentlyViewedIds: number[];
  searchHistory: string[];
  purchasedPhoneIds: number[];
  personalizationEnabled: boolean;
  consentGiven: boolean;
  consentPromptDismissed: boolean;
  onTogglePersonalization: (enabled: boolean) => void;
  onGrantConsent: () => void;
  onDeclineConsent: () => void;
  onTrackRecommendation: (
    eventType: 'view' | 'add_to_cart',
    phoneId: number,
    placement: RecommendationPlacement,
  ) => void;
  onViewDetails: (phoneId: number) => void;
  onToggleWishlist: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
  onReserve: (phoneId: number) => void;
  onOpenCart: () => void;
  onOpenWishlist: () => void;
}

interface ShoppingListConfig {
  id: string;
  title: string;
  items: PhoneItem[];
  reasonById?: Record<number, { reason: string; isSampleBaseline?: boolean }>;
  placement?: RecommendationPlacement;
  onViewAll: () => void;
}

function SwipeablePhoneRow({
  id,
  title,
  items,
  reasonById,
  placement,
  wishlist,
  cart,
  onTrackRecommendation,
  onViewDetails,
  onToggleWishlist,
  onToggleCart,
  onBuyNow,
  onViewAll,
  headerExtra,
}: {
  id?: string;
  title: string;
  items: PhoneItem[];
  reasonById?: Record<number, { reason: string; isSampleBaseline?: boolean }>;
  placement?: RecommendationPlacement;
  wishlist: number[];
  cart: number[];
  onTrackRecommendation?: (
    eventType: 'view' | 'add_to_cart',
    phoneId: number,
    placement: RecommendationPlacement,
  ) => void;
  onViewDetails: (phoneId: number) => void;
  onToggleWishlist: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
  onViewAll: () => void;
  headerExtra?: React.ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);

  if (items.length === 0) return null;

  const scrollRow = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <section id={id} aria-label={title} className="scroll-mt-24 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-[var(--gsm-ink)] sm:text-xl">
            {title}
          </h2>
          {headerExtra}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => scrollRow(-1)}
              aria-label={`Scroll ${title} left`}
              className="gsm-glass-control inline-flex h-8 w-8 items-center justify-center rounded-full"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollRow(1)}
              aria-label={`Scroll ${title} right`}
              className="gsm-glass-control inline-flex h-8 w-8 items-center justify-center rounded-full"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={onViewAll}
            className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-[var(--gsm-accent-text)] underline underline-offset-4 hover:opacity-80 sm:text-sm"
          >
            View all
          </button>
        </div>
      </div>

      <div
        ref={rowRef}
        className="gsm-no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 sm:gap-4"
      >
        {items.map((phone) => {
          const reasonEntry = reasonById?.[phone.id];
          return (
            <div
              key={`${title}-${phone.id}`}
              className="w-[172px] shrink-0 snap-start sm:w-[205px] lg:w-[218px]"
            >
              <PhoneCard
                phone={phone}
                isWishlisted={wishlist.includes(phone.id)}
                isInCart={cart.includes(phone.id)}
                reason={reasonEntry?.reason}
                isSampleBaseline={reasonEntry?.isSampleBaseline}
                onViewDetails={(id) => {
                  if (placement && onTrackRecommendation) {
                    onTrackRecommendation('view', id, placement);
                  }
                  onViewDetails(id);
                }}
                onToggleWishlist={onToggleWishlist}
                onToggleCart={(id) => {
                  if (placement && onTrackRecommendation && !cart.includes(id)) {
                    onTrackRecommendation('add_to_cart', id, placement);
                  }
                  onToggleCart(id);
                }}
                onBuyNow={(id) => {
                  if (placement && onTrackRecommendation) {
                    onTrackRecommendation('view', id, placement);
                  }
                  onBuyNow(id);
                }}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function CatalogHome({
  phones,
  announcement,
  filters,
  onChangeFilters,
  wishlist,
  cart,
  recentlyViewedIds,
  searchHistory,
  purchasedPhoneIds,
  personalizationEnabled,
  consentGiven,
  consentPromptDismissed,
  onTogglePersonalization,
  onGrantConsent,
  onDeclineConsent,
  onTrackRecommendation,
  onViewDetails,
  onToggleWishlist,
  onToggleCart,
  onBuyNow,
  onReserve,
  onOpenCart,
  onOpenWishlist,
}: CatalogHomeProps) {
  const brandRowRef = useRef<HTMLDivElement>(null);
  const [recData, setRecData] = useState<RecommendationResponseData | null>(null);
  const [recFallbackNote, setRecFallbackNote] = useState<string>('');
  const [galleryCategory, setGalleryCategory] = useState<
    'all' | 'available' | 'flagship' | 'midrange' | 'budget' | 'likenew'
  >('all');

  const availablePhones = useMemo(
    () => phones.filter((p) => p.status === 'Available'),
    [phones],
  );

  const uniqueBrandCount = useMemo(
    () => new Set(phones.map((p) => p.brand)).size,
    [phones],
  );

  useEffect(() => {
    let active = true;
    const budgetMaxInr = filters.maxPriceInr < 150000 ? filters.maxPriceInr : undefined;
    const searches = filters.query.trim()
      ? [filters.query.trim(), ...searchHistory.filter((s) => s !== filters.query.trim())]
      : searchHistory;

    const timer = window.setTimeout(() => {
      void fetchPersonalizedRecommendations({
        personalizationEnabled,
        consentGiven,
        budgetMaxInr,
        searches: searches.slice(0, 8),
        viewedIds: recentlyViewedIds,
        wishlistIds: wishlist,
        purchasedPhoneIds,
        cartIds: cart,
        limit: 8,
      })
        .then((res) => {
          if (!active) return;
          setRecData(res);
          setRecFallbackNote('');
        })
        .catch(() => {
          if (!active) return;
          setRecFallbackNote(
            'Live recommendation server was unreachable — showing local available catalog picks (manual review fallback).',
          );
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    cart,
    consentGiven,
    filters.maxPriceInr,
    filters.query,
    personalizationEnabled,
    purchasedPhoneIds,
    recentlyViewedIds,
    searchHistory,
    wishlist,
  ]);

  const filteredPhones = useMemo(
    () => filterAndSortPhones(phones, filters),
    [phones, filters],
  );

  const lastRecordedZeroQueryRef = useRef<string>('');
  useEffect(() => {
    const trimmed = filters.query.trim();
    if (!consentGiven || trimmed.length < 3 || filteredPhones.length > 0) {
      return;
    }
    const normalized = trimmed.toLowerCase();
    if (lastRecordedZeroQueryRef.current === normalized) {
      return;
    }
    const timer = window.setTimeout(() => {
      lastRecordedZeroQueryRef.current = normalized;
      void recordZeroResultSearch({ query: trimmed, consentGiven: true });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [consentGiven, filteredPhones.length, filters.query]);

  const hasActiveFilter =
    filters.brand !== '' ||
    filters.minRamGb > 0 ||
    filters.minStorageGb > 0 ||
    filters.maxAgeMonths > 0 ||
    filters.condition !== '' ||
    Boolean(filters.minPriceInr && filters.minPriceInr > 0) ||
    Boolean(filters.priceBand) ||
    filters.maxPriceInr < 150000 ||
    filters.query.trim() !== '' ||
    filters.sort !== 'new';

  const scrollToAllPhones = () => {
    window.setTimeout(() => {
      document.getElementById('gsm-all-phones')?.scrollIntoView({ behavior: 'smooth' });
    }, 30);
  };

  const categoryCounts = useMemo(() => {
    return {
      all: filteredPhones.length,
      available: filteredPhones.filter((p) => p.status === 'Available').length,
      flagship: filteredPhones.filter((p) => p.priceInr >= 24000).length,
      midrange: filteredPhones.filter((p) => p.priceInr >= 15000 && p.priceInr < 24000).length,
      budget: filteredPhones.filter((p) => p.priceInr < 15000).length,
      likenew: filteredPhones.filter((p) => p.condition === 'Excellent').length,
    };
  }, [filteredPhones]);

  const galleryPhones = useMemo(() => {
    switch (galleryCategory) {
      case 'available':
        return filteredPhones.filter((p) => p.status === 'Available');
      case 'flagship':
        return filteredPhones.filter((p) => p.priceInr >= 24000);
      case 'midrange':
        return filteredPhones.filter((p) => p.priceInr >= 15000 && p.priceInr < 24000);
      case 'budget':
        return filteredPhones.filter((p) => p.priceInr < 15000);
      case 'likenew':
        return filteredPhones.filter((p) => p.condition === 'Excellent');
      case 'all':
      default:
        return filteredPhones;
    }
  }, [filteredPhones, galleryCategory]);

  const resetFilters = () => {
    setGalleryCategory('all');
    onChangeFilters({ ...DEFAULT_FILTERS });
  };

  // Precomputed shopping lists (empty lists stay hidden automatically)
  const newestArrivals = useMemo(
    () =>
      [...phones].sort(
        (a, b) => (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id,
      ),
    [phones],
  );

  const recommendedPhones = useMemo(() => {
    const byId = new Map(availablePhones.map((p) => [p.id, p]));
    if (recData && recData.items.length > 0) {
      const list: PhoneItem[] = [];
      const reasonById: Record<number, { reason: string; isSampleBaseline?: boolean }> = {};
      for (const entry of recData.items) {
        const phone = byId.get(entry.phoneId);
        // Strictly guarantee only Available phones render even if client status changed just now
        if (!phone || phone.status !== 'Available') continue;
        byId.delete(entry.phoneId);
        list.push(phone);
        reasonById[phone.id] = {
          reason: entry.reason,
          isSampleBaseline: entry.isSampleBaseline,
        };
      }
      if (list.length > 0) {
        return { list, reasonById };
      }
    }

    // Immediate/offline fallback strictly using Available phones (newest & popular)
    const fallbackList = [...availablePhones]
      .sort((a, b) => (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id)
      .slice(0, 8);
    const reasonById: Record<number, { reason: string; isSampleBaseline?: boolean }> = {};
    for (const p of fallbackList) {
      reasonById[p.id] = {
        reason:
          (p.ageMonths ?? 99) <= 6
            ? `New arrival (${p.ageMonths} mo) · ${p.condition}`
            : `Popular ${p.brand} · ${p.condition}`,
        isSampleBaseline: true,
      };
    }
    return { list: fallbackList, reasonById };
  }, [availablePhones, recData]);

  const under10k = useMemo(
    () => phones.filter((p) => matchesPriceBand(p.priceInr, 'under-10k')),
    [phones],
  );
  const band10to20k = useMemo(
    () => phones.filter((p) => matchesPriceBand(p.priceInr, '10k-20k')),
    [phones],
  );
  const band20to40k = useMemo(
    () => phones.filter((p) => matchesPriceBand(p.priceInr, '20k-40k')),
    [phones],
  );
  const premiumPhones = useMemo(
    () => phones.filter((p) => matchesPriceBand(p.priceInr, 'premium')),
    [phones],
  );
  const likeNewPhones = useMemo(
    () => phones.filter((p) => p.condition === 'Excellent'),
    [phones],
  );

  const recentlyViewedPhones = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => phones.find((p) => p.id === id))
        .filter((p): p is PhoneItem => Boolean(p)),
    [phones, recentlyViewedIds],
  );

  const similarPhones = useMemo(() => {
    const anchor =
      recentlyViewedPhones[0] ??
      availablePhones[0] ??
      newestArrivals[0];
    if (!anchor) return { list: [] as PhoneItem[], reasonById: {} as Record<number, { reason: string }> };

    // Strictly Available phones only — never show Sold or Reserved phones
    const matches = availablePhones
      .filter(
        (p) =>
          p.id !== anchor.id &&
          (p.brand === anchor.brand || Math.abs(p.priceInr - anchor.priceInr) <= 10000),
      )
      .slice(0, 8);

    const reasonById: Record<number, { reason: string }> = {};
    for (const p of matches) {
      reasonById[p.id] = {
        reason:
          p.brand === anchor.brand
            ? `Same ${anchor.brand} brand as ${anchor.name}`
            : `Close to ${anchor.name} price range`,
      };
    }
    return { list: matches, reasonById };
  }, [availablePhones, newestArrivals, recentlyViewedPhones]);

  const wishlistPhones = useMemo(
    () => phones.filter((p) => wishlist.includes(p.id)),
    [phones, wishlist],
  );

  const brandSummaries = useMemo(() => {
    return deriveBrandOptions(phones).map((brand) => {
      const matches = phones.filter((p) => p.brand === brand);
      if (matches.length === 0) return null;
      const lowestPrice = Math.min(...matches.map((m) => m.priceInr));
      return { brand, count: matches.length, lowestPrice };
    }).filter((x): x is { brand: string; count: number; lowestPrice: number } => Boolean(x));
  }, [phones]);

  const preBrandLists: ShoppingListConfig[] = [
    {
      id: 'newest',
      title: 'Newest arrivals',
      items: newestArrivals,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({ ...DEFAULT_FILTERS, sort: 'new' });
        scrollToAllPhones();
      },
    },
    {
      id: 'under-10k',
      title: 'Under ₹10,000',
      items: under10k,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({
          ...DEFAULT_FILTERS,
          priceBand: 'under-10k',
          maxPriceInr: 10000,
          sort: 'low',
        });
        scrollToAllPhones();
      },
    },
    {
      id: '10k-20k',
      title: '₹10,000 to ₹20,000',
      items: band10to20k,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({
          ...DEFAULT_FILTERS,
          priceBand: '10k-20k',
          minPriceInr: 10000,
          maxPriceInr: 20000,
          sort: 'low',
        });
        scrollToAllPhones();
      },
    },
    {
      id: '20k-40k',
      title: '₹20,000 to ₹40,000',
      items: band20to40k,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({
          ...DEFAULT_FILTERS,
          priceBand: '20k-40k',
          minPriceInr: 20001,
          maxPriceInr: 40000,
          sort: 'high',
        });
        scrollToAllPhones();
      },
    },
    {
      id: 'premium',
      title: 'Premium',
      items: premiumPhones,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({
          ...DEFAULT_FILTERS,
          priceBand: 'premium',
          minPriceInr: 40001,
          sort: 'high',
        });
        scrollToAllPhones();
      },
    },
  ];

  const postBrandLists: ShoppingListConfig[] = [
    {
      id: 'like-new',
      title: 'Like new',
      items: likeNewPhones,
      onViewAll: () => {
        setGalleryCategory('likenew');
        onChangeFilters({ ...DEFAULT_FILTERS, condition: 'Excellent' });
        scrollToAllPhones();
      },
    },
    {
      id: 'recently-viewed',
      title: 'Recently viewed',
      items: recentlyViewedPhones,
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({ ...DEFAULT_FILTERS });
        scrollToAllPhones();
      },
    },
    {
      id: 'similar-phones',
      title: 'Similar phones',
      items: similarPhones.list,
      reasonById: similarPhones.reasonById,
      placement: 'similar_phones',
      onViewAll: () => {
        setGalleryCategory('all');
        onChangeFilters({ ...DEFAULT_FILTERS });
        scrollToAllPhones();
      },
    },
    {
      id: 'my-wishlist',
      title: 'My wishlist',
      items: wishlistPhones,
      onViewAll: onOpenWishlist,
    },
  ];

  if (phones.length === 0) {
    return (
      <div className="gsm-page-enter space-y-6">
        {announcement && (
          <div role="status" className="gsm-card px-4 py-3 text-sm font-medium text-[var(--gsm-ink)]">
            <span className="font-bold text-[var(--gsm-accent)]">Update: </span>
            {announcement}
          </div>
        )}
        <EmptyState
          title="No phones listed yet"
          description="Check back soon — verified second-hand phones appear here as soon as they are approved."
        />
      </div>
    );
  }

  return (
    <div className="gsm-page-enter space-y-8">
      {/* 0. Unified Interactive 3D Editorial Hero */}
      <Hero3DShowcase
        phones={phones}
        availableCount={availablePhones.length}
        uniqueBrandCount={uniqueBrandCount}
        cart={cart}
        onShopCollection={scrollToAllPhones}
        onBrowseLikeNew={() => {
          setGalleryCategory('likenew');
          scrollToAllPhones();
        }}
        onViewDetails={onViewDetails}
        onToggleCart={onToggleCart}
      />

      {announcement && (
        <div
          role="status"
          className="gsm-info-box rounded-xl px-4 py-3 text-sm font-medium text-[var(--gsm-ink)]"
        >
          <span className="font-bold text-[var(--gsm-accent-text)]">Update: </span>
          {announcement}
        </div>
      )}

      {/* 3. Shopping Lists (swipeable rows, "View all", empty lists automatically hidden) */}
      <div className="space-y-8">
        {/* DPDP Personalisation Consent Prompt (shown until user accepts or keeps generic) */}
        {!consentGiven && !consentPromptDismissed && (
          <section
            aria-label="Personalised recommendations consent"
            className="gsm-info-box flex flex-col gap-3 rounded-2xl border-[var(--gsm-accent)]/35 bg-[var(--gsm-accent-soft)] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[var(--gsm-ink)]">
                  Personalise your phone suggestions?
                </p>
                <p className="text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                  With your consent (DPDP Act 2023), we use your budget, searches, views, wishlist,
                  and purchases to highlight available phones that fit you. Until then, you see
                  newest &amp; popular picks. You can turn this off anytime.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={onGrantConsent}
                className="gsm-btn gsm-btn-primary min-h-[38px] px-3.5 text-xs"
              >
                Allow personalisation
              </button>
              <button
                type="button"
                onClick={onDeclineConsent}
                className="gsm-btn gsm-btn-outline min-h-[38px] px-3.5 text-xs"
              >
                Keep generic
              </button>
            </div>
          </section>
        )}

        {/* Recommended for you (or Newest & popular when new / opted out — strictly Available phones only) */}
        {recommendedPhones.list.length > 0 && (
          <div className="space-y-2">
            {(recFallbackNote || recData?.statusMessage) && (
              <p
                role="status"
                className="gsm-info-box rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-[var(--gsm-ink)]"
              >
                {recFallbackNote || recData?.statusMessage}
              </p>
            )}
            <SwipeablePhoneRow
              title="Recommended for you"
              items={recommendedPhones.list}
              reasonById={recommendedPhones.reasonById}
              placement="recommended_for_you"
              wishlist={wishlist}
              cart={cart}
              onTrackRecommendation={onTrackRecommendation}
              onViewDetails={onViewDetails}
              onToggleWishlist={onToggleWishlist}
              onToggleCart={onToggleCart}
              onBuyNow={onBuyNow}
              onViewAll={() => {
                setGalleryCategory('available');
                onChangeFilters({ ...DEFAULT_FILTERS, sort: 'new' });
                scrollToAllPhones();
              }}
              headerExtra={
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--gsm-ink-muted)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--gsm-accent)]" aria-hidden="true" />
                    {recData?.mode === 'personalized'
                      ? 'Matched to your activity'
                      : 'Newest & popular available picks'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!consentGiven && !personalizationEnabled) {
                        onGrantConsent();
                      } else {
                        onTogglePersonalization(!personalizationEnabled);
                      }
                    }}
                    aria-pressed={personalizationEnabled && consentGiven}
                    className="gsm-glass-control rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  >
                    {personalizationEnabled && consentGiven
                      ? 'Personalisation: On (Turn off)'
                      : 'Personalisation: Off'}
                  </button>
                </div>
              }
            />
          </div>
        )}

        {preBrandLists.map((list) => (
          <SwipeablePhoneRow
            key={list.id}
            id={list.id === 'newest' ? 'gsm-section-newest' : undefined}
            title={list.title}
            items={list.items}
            reasonById={list.reasonById}
            placement={list.placement}
            wishlist={wishlist}
            cart={cart}
            onTrackRecommendation={onTrackRecommendation}
            onViewDetails={onViewDetails}
            onToggleWishlist={onToggleWishlist}
            onToggleCart={onToggleCart}
            onBuyNow={onBuyNow}
            onViewAll={list.onViewAll}
          />
        ))}

        {/* Shop by brand swipeable row */}
        {brandSummaries.length > 0 && (
          <section id="gsm-shop-by-brand" aria-label="Shop by brand" className="scroll-mt-24 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--gsm-ink)] sm:text-xl">
                Shop by brand
              </h2>
              <div className="flex items-center gap-1.5">
                <div className="hidden items-center gap-1 sm:flex">
                  <button
                    type="button"
                    onClick={() =>
                      brandRowRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                    }
                    aria-label="Scroll brands left"
                    className="gsm-glass-control inline-flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      brandRowRef.current?.scrollBy({ left: 240, behavior: 'smooth' })
                    }
                    aria-label="Scroll brands right"
                    className="gsm-glass-control inline-flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGalleryCategory('all');
                    onChangeFilters({ ...DEFAULT_FILTERS });
                    scrollToAllPhones();
                  }}
                  className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-[var(--gsm-accent-text)] underline underline-offset-4 hover:opacity-80 sm:text-sm"
                >
                  View all
                </button>
              </div>
            </div>

            <div
              ref={brandRowRef}
              className="gsm-no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1"
            >
              {brandSummaries.map((b) => {
                const selected = filters.brand === b.brand;
                return (
                  <button
                    key={b.brand}
                    type="button"
                    onClick={() => {
                      setGalleryCategory('all');
                      onChangeFilters({
                        ...filters,
                        brand: selected ? '' : b.brand,
                      });
                      scrollToAllPhones();
                    }}
                    className={`gsm-card flex w-[148px] shrink-0 snap-start flex-col items-start justify-between p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--gsm-accent)] sm:w-[168px] ${
                      selected ? 'border-[var(--gsm-accent)] ring-2 ring-[var(--gsm-accent)]/30' : ''
                    }`}
                  >
                    <span className="text-sm font-bold text-[var(--gsm-ink)]">{b.brand}</span>
                    <span className="mt-1 text-xs text-[var(--gsm-ink-muted)]">
                      {b.count} {b.count === 1 ? 'model' : 'models'}
                    </span>
                    <span className="font-mono mt-2 text-xs font-semibold tabular-nums text-[var(--gsm-accent-text)]">
                      From {formatInr(b.lowestPrice)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {postBrandLists.map((list) => (
          <SwipeablePhoneRow
            key={list.id}
            title={list.title}
            items={list.items}
            reasonById={list.reasonById}
            placement={list.placement}
            wishlist={wishlist}
            cart={cart}
            onTrackRecommendation={onTrackRecommendation}
            onViewDetails={onViewDetails}
            onToggleWishlist={onToggleWishlist}
            onToggleCart={onToggleCart}
            onBuyNow={onBuyNow}
            onViewAll={list.onViewAll}
          />
        ))}
      </div>

      {/* 4. Category-Filterable Product Gallery — Full width (2 mobile / 4 tablet / 6 large) */}
      <section id="gsm-all-phones" aria-label="Product gallery" className="scroll-mt-24 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
              Collection gallery
            </h2>
            <p className="mt-0.5 text-xs text-[var(--gsm-ink-muted)] tabular-nums sm:text-sm">
              {galleryPhones.length} {galleryPhones.length === 1 ? 'phone' : 'phones'} ·{' '}
              {filters.sort === 'new'
                ? 'Newest first'
                : filters.sort === 'old'
                  ? 'Oldest first'
                  : filters.sort === 'low'
                    ? 'Price: low to high'
                    : 'Price: high to low'}
            </p>
          </div>
          {(hasActiveFilter || galleryCategory !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Interactive category filter controls */}
        <div
          role="tablist"
          aria-label="Filter collection by category"
          className="gsm-no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[var(--gsm-border)] pb-3"
        >
          {(
            [
              { id: 'all', label: 'All units', count: categoryCounts.all },
              { id: 'available', label: 'Available now', count: categoryCounts.available },
              { id: 'flagship', label: 'Flagships (₹24k+)', count: categoryCounts.flagship },
              { id: 'midrange', label: 'Mid-range (₹15k–24k)', count: categoryCounts.midrange },
              { id: 'budget', label: 'Budget (<₹15k)', count: categoryCounts.budget },
              { id: 'likenew', label: 'Like new', count: categoryCounts.likenew },
            ] as const
          ).map((tab) => {
            const active = galleryCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGalleryCategory(tab.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                    : 'bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {galleryPhones.length === 0 ? (
          <EmptyState
            title="No phones match this category or filter"
            description="Switch to All units or clear filters to browse the full verified catalog."
            actionLabel="Reset gallery filters"
            onAction={resetFilters}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 sm:gap-4">
            {galleryPhones.map((phone) => (
              <PhoneCard
                key={phone.id}
                phone={phone}
                isWishlisted={wishlist.includes(phone.id)}
                isInCart={cart.includes(phone.id)}
                onViewDetails={onViewDetails}
                onToggleWishlist={onToggleWishlist}
                onToggleCart={onToggleCart}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
