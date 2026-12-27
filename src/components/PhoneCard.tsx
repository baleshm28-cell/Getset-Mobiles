import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Heart, Lock, ShoppingCart } from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import { flyElementToTarget } from '../lib/flyToCart';
import type { PhoneItem } from '../types/navigation';
import { PhoneDuo, resolvePhoneGallery } from './PhoneVisual';

interface PhoneCardProps {
  phone: PhoneItem;
  isWishlisted: boolean;
  isInCart: boolean;
  reason?: string;
  isSampleBaseline?: boolean;
  onViewDetails: (phoneId: number) => void;
  onToggleWishlist: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
}

export function PhoneCard({
  phone,
  isWishlisted,
  isInCart,
  reason,
  isSampleBaseline,
  onViewDetails,
  onToggleWishlist,
  onToggleCart,
  onBuyNow,
}: PhoneCardProps) {
  const available = phone.status === 'Available';
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const variants = phone.colorVariants ?? [];
  const activeVariant = variants[selectedVariantIdx];
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const { unitSlots, referenceSlots } = resolvePhoneGallery(phone);
  const photoLabel =
    unitSlots.length > 0
      ? 'Actual unit photo'
      : referenceSlots.length > 0
        ? 'Reference image'
        : 'Photo not available';

  const handleCardPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const tx = (e.clientX - rect.left) / rect.width - 0.5;
    const ty = (e.clientY - rect.top) / rect.height - 0.5;
    e.currentTarget.style.transform = `translateY(-4px) perspective(1100px) rotateX(${(-ty * 7).toFixed(2)}deg) rotateY(${(tx * 7).toFixed(2)}deg)`;
  };

  const handleCardPointerLeave = (e: ReactPointerEvent<HTMLElement>) => {
    e.currentTarget.style.transform = '';
  };

  const handleAddCartClick = () => {
    if (!isInCart && available) {
      const targetSelector =
        typeof window !== 'undefined' && window.innerWidth >= 768
          ? '#gsm-header-cart-btn'
          : '#gsm-mobile-cart-btn';
      flyElementToTarget({
        sourceEl: stageContainerRef.current,
        targetSelector,
        accentHex: phone.accentHex || '#9c4221',
        label: phone.name,
      });
    }
    onToggleCart(phone.id);
  };

  const handleWishlistClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    try {
      e.currentTarget.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.26)', offset: 0.45 },
          { transform: 'scale(1)' },
        ],
        { duration: 240, easing: 'ease-out' },
      );
    } catch {
      // Ignore if WAAPI is unavailable
    }
    onToggleWishlist(phone.id);
  };

  return (
    <article
      onPointerMove={handleCardPointerMove}
      onPointerLeave={handleCardPointerLeave}
      className="gsm-card group flex h-full flex-col overflow-hidden p-3 sm:p-3.5"
    >
      {/* Real phone photo in its own clean frame — zero outer card/border box */}
      <div ref={stageContainerRef} className="w-full">
        <button
          type="button"
          onClick={() => onViewDetails(phone.id)}
          aria-label={`Open ${phone.name} details`}
          className={`flex w-full items-center justify-center overflow-hidden py-1 transition-transform duration-200 group-hover:scale-[1.02] active:scale-[0.98] ${
            available ? '' : 'opacity-85'
          }`}
        >
          <div className="flex w-full items-center justify-center">
            <PhoneDuo
              phone={phone}
              size="md"
              frontOverrideUrl={activeVariant?.frontUrl}
              backOverrideUrl={activeVariant?.backUrl}
            />
          </div>
        </button>
      </div>

      {/* Photo source & status strictly BELOW the photo */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-[var(--gsm-ink-muted)]">
        <span className="truncate">{photoLabel}</span>
        {!available ? (
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--gsm-accent-text)]">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {phone.status === 'Sold' ? 'Sold out' : 'Reserved'}
          </span>
        ) : (
          <span className="shrink-0 font-semibold text-[var(--gsm-success-ink)]">
            Available
          </span>
        )}
      </div>

      {/* Details */}
      <div className="mt-1.5 flex flex-1 flex-col">
        <p className="truncate text-[11px] font-medium text-[var(--gsm-ink-muted)]">
          {phone.brand} · {formatPhoneAge(phone.ageMonths)}
        </p>
        <h3 className="font-display mt-0.5 line-clamp-1 text-lg font-bold tracking-tight text-[var(--gsm-ink)] sm:text-xl">
          {phone.name}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--gsm-ink-muted)]">
          {phone.ramGb !== undefined ? `${phone.ramGb} GB` : 'RAM N/A'} ·{' '}
          {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Storage N/A'} ·{' '}
          {phone.condition}
        </p>
        {variants.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={`${phone.name} colours`}>
            {variants.map((variant, idx) => {
              const selected = idx === selectedVariantIdx;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => setSelectedVariantIdx(idx)}
                  aria-label={`Show ${phone.name} in ${variant.name}`}
                  aria-pressed={selected}
                  title={variant.name}
                  className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 active:scale-95 ${
                    selected
                      ? 'border-[var(--gsm-ink)] ring-2 ring-[var(--gsm-accent)] ring-offset-1 ring-offset-[var(--gsm-surface)]'
                      : 'border-black/20 dark:border-white/30'
                  }`}
                  style={{ backgroundColor: variant.hex }}
                />
              );
            })}
            <span className="truncate text-[10px] font-medium text-[var(--gsm-ink-muted)]">
              {activeVariant?.name ?? phone.colour}
            </span>
          </div>
        )}
        {reason && (
          <p className="mt-1.5 line-clamp-2 rounded-lg bg-[var(--gsm-accent-soft)] px-2 py-1 text-[11px] font-medium leading-snug text-[var(--gsm-ink)]">
            {reason}
            {isSampleBaseline ? ' (Sample)' : ''}
          </p>
        )}

        {/* Price + Wishlist & Cart icon buttons */}
        <div className="mt-2.5 flex items-center justify-between gap-1">
          <span className="font-mono text-base font-bold tabular-nums text-[var(--gsm-ink)] sm:text-lg">
            {formatInr(phone.priceInr)}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={handleWishlistClick}
              aria-label={isWishlisted ? `Remove ${phone.name} from wishlist` : `Save ${phone.name} to wishlist`}
              aria-pressed={isWishlisted}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 active:scale-95 ${
                isWishlisted
                  ? 'bg-rose-600/15 text-[var(--gsm-danger-ink)]'
                  : 'text-[var(--gsm-ink-muted)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)]'
              }`}
            >
              <Heart
                className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
            {available && (
              <button
                type="button"
                onClick={handleAddCartClick}
                aria-label={isInCart ? `Remove ${phone.name} from cart` : `Add ${phone.name} to cart`}
                aria-pressed={isInCart}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 active:scale-95 ${
                  isInCart
                    ? 'bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]'
                    : 'text-[var(--gsm-ink-muted)] hover:bg-[var(--gsm-accent-soft)] hover:text-[var(--gsm-accent-text)]'
                }`}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Equal Footer Actions (distinct colors for View details vs Buy now) */}
        <div className="mt-auto grid grid-cols-1 gap-1.5 pt-3">
          <button
            type="button"
            onClick={() => onViewDetails(phone.id)}
            className="gsm-btn gsm-btn-view min-h-[40px] w-full px-2.5 py-2 text-xs"
          >
            View details
          </button>
          {available ? (
            <button
              type="button"
              onClick={() => onBuyNow(phone.id)}
              className="gsm-btn gsm-btn-cta min-h-[40px] w-full px-2.5 py-2 text-xs"
            >
              Buy now
            </button>
          ) : (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="gsm-btn min-h-[40px] w-full cursor-not-allowed border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2.5 py-2 text-xs text-[var(--gsm-ink-muted)] opacity-70"
            >
              {phone.status}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
