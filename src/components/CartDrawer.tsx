/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { ArrowRight, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import { countUnavailableCartItems } from '../lib/storefrontState';
import type { PhoneItem } from '../types/navigation';
import { PhoneSlotImage, resolvePhoneGallery } from './PhoneVisual';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartIds: number[];
  phones: PhoneItem[];
  onToggleCart: (phoneId: number) => void;
  onRemoveUnavailable?: () => void;
  onViewDetails: (phoneId: number) => void;
  onCheckout: (phoneId: number) => void;
  onViewFullCart: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  cartIds,
  phones,
  onToggleCart,
  onRemoveUnavailable,
  onViewDetails,
  onCheckout,
  onViewFullCart,
}: CartDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  const cartPhones = phones.filter((p) => cartIds.includes(p.id) && p.status === 'Available');
  const unavailableCount = countUnavailableCartItems(cartIds, phones);
  const cartTotal = cartPhones.reduce((sum, p) => sum + p.priceInr, 0);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart drawer"
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs transition-opacity"
      />

      <div className="pointer-events-none absolute inset-y-0 right-0 flex max-w-full pl-8">
        <div className="gsm-drawer-in gsm-solid-panel pointer-events-auto flex h-full w-screen max-w-md flex-col border-l border-[var(--gsm-border-strong)] shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--gsm-border)] px-5 py-4">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-2xl font-bold tracking-wide text-[var(--gsm-ink)]">
                Your Cart
              </h2>
              <span className="font-mono text-xs tabular-nums text-[var(--gsm-ink-muted)]">
                {cartPhones.length} {cartPhones.length === 1 ? 'item' : 'items'}
              </span>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close cart drawer"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-accent)] hover:bg-[var(--gsm-accent-soft)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Items list */}
          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {unavailableCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-600/30 bg-amber-500/10 px-3 py-2 text-xs text-[var(--gsm-ink)]">
                <p className="min-w-0 flex-1">
                  {unavailableCount}{' '}
                  {unavailableCount === 1 ? 'saved phone is' : 'saved phones are'} unavailable or no
                  longer listed and excluded from checkout.
                </p>
                {onRemoveUnavailable && (
                  <button
                    type="button"
                    onClick={onRemoveUnavailable}
                    className="shrink-0 font-semibold text-[var(--gsm-accent-text)] underline underline-offset-2 hover:opacity-80"
                  >
                    Remove unavailable
                  </button>
                )}
              </div>
            )}

            {cartPhones.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center space-y-3 p-6 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-accent-text)]">
                  <ShoppingBag className="h-7 w-7" aria-hidden="true" />
                </div>
                <h3 className="font-display text-2xl font-bold text-[var(--gsm-ink)]">
                  Your cart is empty
                </h3>
                <p className="max-w-xs text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
                  Add any available phone to hold it here. Your cart stays saved in your browser
                  even if you refresh.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="gsm-btn gsm-btn-cta mt-2 px-5 text-sm"
                >
                  Browse phones
                </button>
              </div>
            ) : (
              cartPhones.map((phone) => {
                const { allAvailableSlots } = resolvePhoneGallery(phone);
                const previewSlot = allAvailableSlots[0] ?? null;
                return (
                <article
                  key={phone.id}
                  className="flex items-start gap-3.5 border-b border-[var(--gsm-border)] pb-4 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewDetails(phone.id);
                    }}
                    aria-label={`View details for ${phone.name}`}
                    className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-photo)] p-1.5 transition-colors hover:border-[var(--gsm-accent)]"
                  >
                    <PhoneSlotImage
                      phoneName={phone.name}
                      slot={previewSlot}
                      sideLabel={previewSlot?.side ?? 'front'}
                      className="h-full w-full object-contain shadow-none"
                      compactFallback
                    />
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onViewDetails(phone.id);
                      }}
                      className="block max-w-full truncate text-left font-display text-lg font-bold leading-tight text-[var(--gsm-ink)] hover:text-[var(--gsm-accent-text)]"
                    >
                      {phone.name}
                    </button>
                    <p className="text-xs text-[var(--gsm-ink-muted)]">
                      {phone.colour ? `${phone.colour} · ` : ''}
                      {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Storage N/A'} ·{' '}
                      {phone.condition}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[var(--gsm-ink)]">
                        {formatInr(phone.priceInr)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleCart(phone.id)}
                          aria-label={`Remove ${phone.name} from cart`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--gsm-danger-ink)] transition-colors hover:border-[var(--gsm-danger-ink)]/30 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onCheckout(phone.id);
                          }}
                          className="gsm-btn gsm-btn-cta min-h-[34px] px-3 py-1 text-xs"
                        >
                          Checkout
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
                );
              })
            )}
          </div>

          {/* Footer / Subtotal & Actions */}
          {cartPhones.length > 0 && (
            <div className="space-y-3 border-t border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-5 py-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-[var(--gsm-ink-muted)]">Subtotal</span>
                <span className="font-mono text-xl font-semibold tabular-nums text-[var(--gsm-ink)]">
                  {formatInr(cartTotal)}
                </span>
              </div>
              <p className="text-xs text-[var(--gsm-ink-muted)]">
                Saved in this browser across refreshes. Each unit checks out individually.
              </p>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewFullCart();
                  }}
                  className="gsm-btn gsm-btn-view min-h-[44px] w-full text-xs sm:text-sm"
                >
                  View cart page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (cartPhones[0]) onCheckout(cartPhones[0].id);
                  }}
                  className="gsm-btn gsm-btn-cta min-h-[44px] w-full text-xs sm:text-sm"
                >
                  <span>Checkout</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
