import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Gift,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import { getBestPhotoForSide } from '../lib/phone3dScene';
import { CONDITION_MEANINGS, type PhoneItem } from '../types/navigation';

export type DrawerSheetId = 'specs' | 'cart' | 'note';

export interface GiftNoteState {
  coverIndex: number;
  message: string;
}

interface ShowcaseDrawerProps {
  open: boolean;
  sheet: DrawerSheetId;
  phone: PhoneItem | null;
  allPhones: PhoneItem[];
  cartIds: number[];
  giftNote: GiftNoteState;
  onChangeGiftNote: (next: GiftNoteState) => void;
  onClose: () => void;
  onNavigateSheet: (next: DrawerSheetId) => void;
  onSelectPhone: (phoneId: number) => void;
  onToggleCart: (phoneId: number, triggerEl?: HTMLElement | null) => void;
  onReserve: (phoneId: number) => void;
  onViewDetails: (phoneId: number) => void;
  onOpenFullCart: () => void;
}

const GIFT_COVERS = [
  {
    id: 'for-you',
    title: 'For you!',
    subtitle: 'Verified Smartphone Gift',
    bg: '#f7d8e0',
    ink: '#2d121c',
    accent: '#be2b5b',
  },
  {
    id: 'congrats',
    title: 'Upgrade!',
    subtitle: 'Tested 30-Point Check',
    bg: '#d9ecdf',
    ink: '#13271c',
    accent: '#15803d',
  },
  {
    id: 'care',
    title: 'With care',
    subtitle: 'GetSetMobiles Sealed Box',
    bg: '#f1e6d8',
    ink: '#231a14',
    accent: '#9c4221',
  },
] as const;

type DeliverySlotId = 'standard' | 'morning' | 'evening';

const SHEET_ORDER: DrawerSheetId[] = ['specs', 'cart', 'note'];

export function ShowcaseDrawer({
  open,
  sheet,
  phone,
  allPhones,
  cartIds,
  giftNote,
  onChangeGiftNote,
  onClose,
  onNavigateSheet,
  onSelectPhone,
  onToggleCart,
  onReserve,
  onViewDetails,
  onOpenFullCart,
}: ShowcaseDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlotId>('standard');
  const [noteOpened, setNoteOpened] = useState<boolean>(false);
  const [clearedBackup, setClearedBackup] = useState<string>('');

  // Dynamic 14:00 local cutoff for tomorrow's morning delivery preview
  const morningLocked = useMemo(() => {
    const now = new Date();
    return now.getHours() >= 14;
  }, [open]);

  const effectiveDeliverySlot: DeliverySlotId =
    morningLocked && deliverySlot === 'morning' ? 'evening' : deliverySlot;

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (sheet === 'note') {
          onNavigateSheet('cart');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, sheet, onClose, onNavigateSheet]);

  const cartPhones = useMemo(
    () =>
      cartIds
        .map((id) => allPhones.find((p) => p.id === id))
        .filter((p): p is PhoneItem => Boolean(p)),
    [allPhones, cartIds],
  );

  const cartSubtotal = useMemo(
    () => cartPhones.reduce((sum, item) => sum + item.priceInr, 0),
    [cartPhones],
  );

  const alternativeAvailablePhone = useMemo(
    () =>
      allPhones.find(
        (p) =>
          p.status === 'Available' &&
          p.id !== phone?.id &&
          Boolean(
            p.unitPhotos?.some((u) => u.url) ||
              p.referencePhotos?.some((r) => r.url) ||
              p.frontPhotoUrl,
          ),
      ) ?? allPhones.find((p) => p.status === 'Available' && p.id !== phone?.id),
    [allPhones, phone],
  );

  if (!open) return null;

  const sheetNum = String(SHEET_ORDER.indexOf(sheet) + 1).padStart(2, '0');
  const photoInfo = phone
    ? getBestPhotoForSide(phone, 'front')
    : { url: null, kind: 'none' as const };
  const isInCart = phone ? cartIds.includes(phone.id) : false;

  const noteLen = giftNote.message.trim().length;
  const noteFontSize =
    noteLen < 35 ? '26px' : noteLen < 75 ? '21px' : '17px';
  const cover = GIFT_COVERS[giftNote.coverIndex] ?? GIFT_COVERS[0];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Warm translucent backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#3a121c]/40 backdrop-blur-[2px] transition-opacity"
      />

      {/* Slide-over solid drawer container */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={
          sheet === 'specs'
            ? 'Verified mobile specs and condition'
            : sheet === 'cart'
              ? 'Cart preview and delivery slots'
              : 'Folding gift note studio'
        }
        className="gsm-solid-panel relative z-10 flex h-full w-full max-w-[540px] flex-col overflow-hidden border-l"
      >
        {/* Top Drawer Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            {sheet !== 'specs' && (
              <button
                type="button"
                onClick={() => onNavigateSheet(sheet === 'note' ? 'cart' : 'specs')}
                className="gsm-btn gsm-btn-outline min-h-[38px] rounded-full px-3 py-1 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            <span className="font-mono text-xs font-semibold tracking-[0.14em] text-[var(--gsm-accent-text)]">
              {sheetNum} / 03
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {(['specs', 'cart', 'note'] as DrawerSheetId[]).map((tab) => {
              const active = sheet === tab;
              const label =
                tab === 'specs' ? 'Specs' : tab === 'cart' ? `Bag (${cartIds.length})` : 'Note';
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onNavigateSheet(tab)}
                  className={`min-h-[36px] rounded-full px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--gsm-accent)] text-white'
                      : 'text-[var(--gsm-ink)] hover:bg-[var(--gsm-accent-soft)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="ml-1 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] text-[var(--gsm-ink)] transition-colors hover:border-[var(--gsm-border-strong)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Scrollable Sheet Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {sheet === 'specs' && phone && (
            <div className="space-y-5">
              {/* Header preview card with real mobile screen thumbnail */}
              <div className="flex items-center gap-4 rounded-2xl border border-[#ebdce0] bg-white p-4 shadow-sm dark:border-white/15 dark:bg-white/5">
                <div className="flex h-28 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-[var(--gsm-surface-photo)] p-1.5">
                  {photoInfo.url ? (
                    <img
                      src={photoInfo.url}
                      alt={`${phone.name} ${photoInfo.kind === 'unit' ? 'actual unit' : 'reference'} front view`}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-1 text-center text-[9px] font-medium text-slate-600">
                      Photo not available
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <span className="inline-block rounded-full bg-[#be2b5b]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#9d174d] dark:bg-[#be2b5b]/30 dark:text-rose-200">
                    {photoInfo.kind === 'unit'
                      ? 'Actual unit photo'
                      : photoInfo.kind === 'reference'
                        ? 'Reference image'
                        : 'Photo not available'}
                  </span>
                  <h2 className="truncate text-lg font-bold text-[#2b151e] dark:text-white">
                    {phone.name}
                  </h2>
                  <p className="text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                    {phone.brand} · Colour: {phone.colour ?? 'Not provided'} ·{' '}
                    {formatPhoneAge(phone.ageMonths)}
                  </p>
                  <p className="font-mono text-base font-bold text-[#9d174d] tabular-nums dark:text-[#ffc857]">
                    {formatInr(phone.priceInr)}
                  </p>
                </div>
              </div>

              {/* Condition & known faults transparency block */}
              <div className="rounded-2xl border border-[#ebdce0] bg-white/80 p-4 space-y-2 dark:border-white/15 dark:bg-white/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6e4b58] dark:text-rose-200">
                    <ShieldCheck className="h-4 w-4 text-[#9d174d] dark:text-[#ffc857]" aria-hidden="true" />
                    Condition: {phone.condition}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      phone.status === 'Available'
                        ? 'bg-emerald-600/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : 'bg-amber-500/20 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {phone.status}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#4f333e] dark:text-[#e2ccd3]">
                  {phone.conditionMeaning || CONDITION_MEANINGS[phone.condition]}
                </p>
                <p className="text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                  <strong>Repairs / parts:</strong> {phone.repairs ?? 'Not provided'} ·{' '}
                  <strong>Known faults:</strong> {phone.knownFaults ?? 'Not provided'}
                </p>
              </div>

              {/* Verified specs grid — zero guessing ("Not provided") */}
              <div className="rounded-2xl border border-[#ebdce0] bg-white p-4 dark:border-white/15 dark:bg-white/5">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#6e4b58] dark:text-[#e6b8c4]">
                  Verified device details
                </h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">RAM / Storage</dt>
                    <dd className="font-semibold">
                      {phone.ramGb !== undefined ? `${phone.ramGb} GB` : 'Not provided'} /{' '}
                      {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">Display</dt>
                    <dd className="font-semibold">
                      {phone.displayDetails
                        ? phone.displayDetails
                        : phone.displayInches !== undefined
                          ? `${phone.displayInches}" panel`
                          : 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">Cameras</dt>
                    <dd className="font-semibold">
                      {phone.cameraDetails
                        ? phone.cameraDetails
                        : phone.cameraMp !== undefined
                          ? `${phone.cameraMp} MP main`
                          : 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">Battery / Health</dt>
                    <dd className="font-semibold">
                      {phone.batteryMah !== undefined ? `${phone.batteryMah} mAh` : 'Not provided'}
                      {phone.batteryHealthPct !== undefined ? ` (${phone.batteryHealthPct}%)` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">Processor / OS</dt>
                    <dd className="font-semibold">
                      {phone.processor || phone.os
                        ? `${phone.processor ?? 'Not provided'} · ${phone.os ?? ''}`
                        : 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#7e5b67] dark:text-[#cbb0b9]">Box &amp; Warranty</dt>
                    <dd className="font-semibold">
                      {phone.warranty ?? 'Not provided'} ·{' '}
                      {phone.boxIncluded === undefined
                        ? 'Box: Not provided'
                        : phone.boxIncluded
                          ? 'Box included'
                          : 'No box'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Alternative available phone prompt if this phone is Sold or Reserved */}
              {phone.status !== 'Available' && alternativeAvailablePhone && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    This phone is currently {phone.status.toLowerCase()}. Ready to lock today:
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#2b151e] dark:text-white">
                        {alternativeAvailablePhone.name}
                      </p>
                      <p className="font-mono text-xs font-semibold text-[#9d174d] dark:text-[#ffc857]">
                        {formatInr(alternativeAvailablePhone.priceInr)} ·{' '}
                        {alternativeAvailablePhone.condition}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectPhone(alternativeAvailablePhone.id)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#2b151e] px-3.5 text-xs font-semibold text-white transition-transform hover:scale-[1.02] dark:bg-[#ffc857] dark:text-[#22120a]"
                    >
                      <span>View {alternativeAvailablePhone.brand}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Drawer CTAs */}
              <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                {phone.status === 'Available' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      if (isInCart) {
                        onNavigateSheet('cart');
                      } else {
                        onToggleCart(phone.id, e.currentTarget);
                      }
                    }}
                    className="gsm-btn gsm-btn-primary w-full text-xs sm:text-sm"
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>{isInCart ? 'In bag · Open summary' : 'Add to bag'}</span>
                  </button>
                )}

                {phone.status === 'Available' && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReserve(phone.id);
                    }}
                    className="gsm-btn gsm-btn-secondary w-full text-xs sm:text-sm"
                  >
                    <span>Reserve ₹500 (24h)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewDetails(phone.id);
                  }}
                  className={`gsm-btn gsm-btn-outline w-full text-xs sm:text-sm ${
                    phone.status === 'Available' ? 'sm:col-span-2' : 'sm:col-span-2'
                  }`}
                >
                  <span>Open full 6-angle inspection page</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {sheet === 'cart' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#2b151e] dark:text-white">
                  Quick bag &amp; delivery
                </h2>
                <p className="mt-1 text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                  Review selected devices, add an optional folding gift card, then continue to
                  server-verified checkout.
                </p>
              </div>

              {cartPhones.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d8c1c8] bg-white/70 p-6 text-center dark:border-white/20 dark:bg-white/5">
                  <ShoppingBag
                    className="mx-auto mb-2 h-8 w-8 text-[#9d174d] dark:text-[#ffc857]"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold">Your bag is empty</p>
                  <p className="mt-1 text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                    Tap &ldquo;Add to bag&rdquo; on any available mobile in the 3D showcase.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {cartPhones.map((item) => {
                    const thumb = getBestPhotoForSide(item, 'front');
                    return (
                      <li
                        key={item.id}
                        className="flex items-center gap-3 rounded-2xl border border-[#ebdce0] bg-white p-3 dark:border-white/15 dark:bg-white/5"
                      >
                        <div className="flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80 bg-[var(--gsm-surface-photo)] p-1">
                          {thumb.url ? (
                            <img
                              src={thumb.url}
                              alt={item.name}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[8px] font-medium text-slate-500">N/A</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{item.name}</p>
                          <p className="text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                            {item.condition} ·{' '}
                            {item.storageGb ? `${item.storageGb} GB` : 'Storage: Not provided'}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums text-[#9d174d] dark:text-[#ffc857]">
                          {formatInr(item.priceInr)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleCart(item.id)}
                          aria-label={`Remove ${item.name} from bag`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#7e5b67] hover:bg-rose-500/15 hover:text-[#9d174d] dark:text-white/70 dark:hover:text-rose-200"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Delivery selector with supported PIN 2–3 day copy & 14:00 cutoff rule */}
              <div className="rounded-2xl border border-[#ebdce0] bg-white p-4 space-y-2.5 dark:border-white/15 dark:bg-white/5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6e4b58] dark:text-[#e6b8c4]">
                  <Truck className="h-4 w-4 text-[#9d174d] dark:text-[#ffc857]" aria-hidden="true" />
                  <span>Delivery speed preview</span>
                </div>
                <div className="space-y-2">
                  {[
                    {
                      id: 'standard' as DeliverySlotId,
                      label: 'Standard Insured Courier (2–3 days)',
                      hint: 'Available in supported PIN codes · Fee finalized at PIN check',
                      disabled: false,
                    },
                    {
                      id: 'morning' as DeliverySlotId,
                      label: 'Next-day Morning Van (10 am – 1 pm)',
                      hint: morningLocked
                        ? 'Past 2:00 pm dispatch cutoff — try evening slot'
                        : 'Order before 2:00 pm for morning dispatch (zone TBD)',
                      disabled: morningLocked,
                    },
                    {
                      id: 'evening' as DeliverySlotId,
                      label: 'Next-day Evening Van (5 pm – 8 pm)',
                      hint: 'Priority OTP hand-off at doorstep (zone TBD)',
                      disabled: false,
                    },
                  ].map((opt) => {
                    const selected = effectiveDeliverySlot === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => setDeliverySlot(opt.id)}
                        className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                          opt.disabled
                            ? 'cursor-not-allowed border-dashed border-[#e0ced3] opacity-55 dark:border-white/10'
                            : selected
                              ? 'border-[#be2b5b] bg-[#be2b5b]/10 dark:bg-[#be2b5b]/20'
                              : 'border-[#ebdce0] hover:border-[#be2b5b]/50 dark:border-white/15'
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold">{opt.label}</p>
                          <p className="mt-0.5 text-[11px] text-[#6e4b58] dark:text-[#d5bcc3]">
                            {opt.hint}
                          </p>
                        </div>
                        {selected && (
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#9d174d] dark:text-[#ffc857]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Folding Gift Note preview card */}
              <button
                type="button"
                onClick={() => onNavigateSheet('note')}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#ebdce0] bg-white p-4 text-left transition-colors hover:border-[#be2b5b] dark:border-white/15 dark:bg-white/5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#be2b5b]/12 text-[#9d174d] dark:bg-[#be2b5b]/25 dark:text-[#ffc857]">
                    <Gift className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold">
                      {giftNote.message.trim() ? 'Edit folding gift note' : 'Add a folding gift note'}
                    </p>
                    <p className="truncate text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                      {giftNote.message.trim()
                        ? `“${giftNote.message.trim()}” · Cover: ${cover.title}`
                        : 'Optional 3D card with handwritten message (free preview)'}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#9d174d] dark:text-[#ffc857]" aria-hidden="true" />
              </button>

              {/* Subtotal & Checkout CTA */}
              <div className="rounded-2xl border border-[#ebdce0] bg-white p-4 space-y-3 dark:border-white/15 dark:bg-white/5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#6e4b58] dark:text-[#d5bcc3]">Devices subtotal</span>
                  <span className="font-mono text-base font-bold tabular-nums text-[#2b151e] dark:text-[#ffc857]">
                    {formatInr(cartSubtotal)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={cartPhones.length === 0}
                  onClick={() => {
                    onClose();
                    onOpenFullCart();
                  }}
                  className="gsm-btn gsm-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Continue to full cart &amp; checkout</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {sheet === 'note' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-[#2b151e] dark:text-white">
                    Folding Gift Note
                  </h2>
                  <p className="text-xs text-[#6e4b58] dark:text-[#d5bcc3]">
                    Pick a card cover, fold it open in 3D, and preview your handwritten note.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNoteOpened((prev) => !prev)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[#dcc8ce] bg-white px-3.5 text-xs font-semibold text-[#2b151e] shadow-sm hover:bg-[#faf0f2] dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{noteOpened ? 'Fold note' : 'Open note'}</span>
                </button>
              </div>

              {/* 3D Folding Card Stage */}
              <div className="gsm-note-perspective mx-auto w-full max-w-[300px] py-2">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={noteOpened ? 'Fold gift note shut' : 'Open gift note card'}
                  onClick={() => setNoteOpened((prev) => !prev)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setNoteOpened((prev) => !prev);
                    }
                  }}
                  className={`relative mx-auto aspect-[3/4] w-full cursor-pointer select-none ${
                    noteOpened ? 'gsm-note-opened' : 'gsm-note-closed'
                  }`}
                >
                  {/* Inside Note Surface */}
                  <div className="absolute inset-0 flex flex-col justify-between rounded-2xl border border-[#e3d3d8] bg-[#fffdfa] p-6 text-[#2b151e] shadow-xl">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-[#8d5263]">
                      <span>GetSetMobiles</span>
                      <span>Verified Gift</span>
                    </div>
                    <p
                      className="gsm-caveat flex-1 py-4 leading-[1.25] break-words text-[#2b151e]"
                      style={{ fontSize: noteFontSize }}
                    >
                      {giftNote.message.trim() ||
                        'Hope you love your new verified phone! Enjoy every snap and call.'}
                    </p>
                    <p className="text-right font-mono text-[10px] text-[#8d5263]">
                      Tap card to {noteOpened ? 'fold' : 'open'}
                    </p>
                  </div>

                  {/* Hinged Front Cover Leaf (rotates Y from -6deg to -173deg) */}
                  <div
                    className="gsm-note-cover-fold absolute inset-0 flex flex-col justify-between rounded-2xl border border-black/15 p-6 shadow-xl"
                    style={{
                      backgroundColor: cover.bg,
                      color: cover.ink,
                      transform: noteOpened ? 'rotateY(-173deg)' : 'rotateY(-6deg)',
                      backfaceVisibility: 'hidden',
                    }}
                  >
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] opacity-75">
                      {cover.subtitle}
                    </span>

                    {/* Pure geometric mobile silhouette SVG */}
                    <svg
                      viewBox="0 0 120 120"
                      className="mx-auto my-2 h-28 w-28"
                      aria-hidden="true"
                    >
                      <rect
                        x="34"
                        y="14"
                        width="52"
                        height="92"
                        rx="10"
                        fill="none"
                        stroke={cover.accent}
                        strokeWidth="4"
                      />
                      <rect
                        x="48"
                        y="22"
                        width="24"
                        height="4"
                        rx="2"
                        fill={cover.accent}
                      />
                      <circle cx="60" cy="60" r="14" fill={cover.accent} opacity="0.2" />
                      <path
                        d="M52 60l6 6 11-12"
                        fill="none"
                        stroke={cover.accent}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>

                    <div>
                      <p className="gsm-anton text-4xl tracking-tight">{cover.title}</p>
                      <p className="mt-1 text-[11px] font-medium opacity-75">
                        Click to unfold inside message
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cover Picker */}
              <div className="grid grid-cols-3 gap-2">
                {GIFT_COVERS.map((c, idx) => {
                  const active = giftNote.coverIndex === idx;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeGiftNote({ ...giftNote, coverIndex: idx })}
                      className={`rounded-xl border px-3 py-2 text-center text-xs font-bold transition-all ${
                        active
                          ? 'border-[#be2b5b] ring-2 ring-[#be2b5b]/35'
                          : 'border-[#ebdce0] opacity-80 hover:opacity-100 dark:border-white/15'
                      }`}
                      style={{ backgroundColor: c.bg, color: c.ink }}
                    >
                      {c.title}
                    </button>
                  );
                })}
              </div>

              {/* Handwritten Message Input */}
              <label className="block space-y-1.5 text-xs">
                <span className="flex items-center justify-between font-semibold text-[#4f333e] dark:text-[#e2ccd3]">
                  <span>Your handwritten message</span>
                  <span className="font-mono tabular-nums">
                    {giftNote.message.length} / 120
                  </span>
                </span>
                <textarea
                  rows={3}
                  maxLength={120}
                  value={giftNote.message}
                  onFocus={() => setNoteOpened(true)}
                  onChange={(e) =>
                    onChangeGiftNote({ ...giftNote, message: e.target.value })
                  }
                  placeholder="Write a personal note for the recipient..."
                  className="w-full rounded-xl border border-[#dcc8ce] bg-white px-3.5 py-2.5 text-sm text-[#2b151e] placeholder:text-[#9c7985] dark:border-white/15 dark:bg-white/10 dark:text-white dark:placeholder:text-white/50"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (giftNote.message) {
                        setClearedBackup(giftNote.message);
                        onChangeGiftNote({ ...giftNote, message: '' });
                      }
                    }}
                    disabled={!giftNote.message}
                    className="min-h-[38px] rounded-full border border-[#dcc8ce] px-3 text-xs font-semibold disabled:opacity-45 dark:border-white/20"
                  >
                    Clear
                  </button>
                  {clearedBackup && !giftNote.message && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeGiftNote({ ...giftNote, message: clearedBackup });
                        setClearedBackup('');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#dcc8ce] px-3 text-xs font-semibold dark:border-white/20"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateSheet('cart')}
                  className="gsm-btn gsm-btn-primary text-xs sm:text-sm"
                >
                  <span>Done · Back to bag</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
