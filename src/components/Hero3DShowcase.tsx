import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import {
  createHero3DStage,
  getPreferredHeroView,
  resolveFeaturedHeroPhones,
  type Hero3DStageController,
  type HeroViewPreset,
} from '../lib/phone3dScene';
import type { PhoneItem } from '../types/navigation';
import { resolveShowcasePhotoSlot } from './PhoneVisual';

export interface Hero3DShowcaseProps {
  phones: PhoneItem[];
  availableCount: number;
  uniqueBrandCount: number;
  cart: number[];
  onShopCollection: () => void;
  onBrowseLikeNew: () => void;
  onViewDetails: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
}

const VIEW_PRESETS: Array<{ id: HeroViewPreset; label: string; ariaLabel: string }> = [
  { id: 'front', label: 'Front', ariaLabel: 'Show front view' },
  { id: 'back', label: 'Back', ariaLabel: 'Show back view' },
  { id: 'angle', label: '¾', ariaLabel: 'Show three-quarter angle view' },
];

export function Hero3DShowcase({
  phones,
  availableCount,
  uniqueBrandCount,
  cart,
  onShopCollection,
  onBrowseLikeNew,
  onViewDetails,
  onToggleCart,
}: Hero3DShowcaseProps) {
  const featured = useMemo(() => resolveFeaturedHeroPhones(phones, 5), [phones]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewPreset, setViewPreset] = useState<HeroViewPreset>(() =>
    featured[0] ? getPreferredHeroView(featured[0]) : 'angle',
  );
  const [selectedFinishByPhone, setSelectedFinishByPhone] = useState<Record<number, string>>({});
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglFallback, setWebglFallback] = useState(false);

  const stageHostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<Hero3DStageController | null>(null);

  const safeIndex = featured.length > 0 ? activeIndex % featured.length : 0;
  const activePhone = featured[safeIndex];
  const activeFinishHex = activePhone
    ? selectedFinishByPhone[activePhone.id] ?? activePhone.colorVariants?.[0]?.hex
    : undefined;
  const isInCart = activePhone ? cart.includes(activePhone.id) : false;
  const isSold = activePhone?.status === 'Sold';
  const isReserved = activePhone?.status === 'Reserved';
  const isUnavailable = isSold || isReserved;

  // Refs for latest values inside mount-once WebGL setup
  const activePhoneRef = useRef<PhoneItem | undefined>(activePhone);
  const activeFinishRef = useRef<string | undefined>(activeFinishHex);
  const viewPresetRef = useRef<HeroViewPreset>(viewPreset);
  activePhoneRef.current = activePhone;
  activeFinishRef.current = activeFinishHex;
  viewPresetRef.current = viewPreset;

  // Keep index valid if catalog changes
  useEffect(() => {
    if (featured.length > 0 && activeIndex >= featured.length) {
      setActiveIndex(0);
    }
  }, [featured.length, activeIndex]);

  // Mount isolated Three.js stage exactly once
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = stageHostRef.current;
    if (!canvas || !host) return;

    const controller = createHero3DStage(canvas, {
      onContextLost: () => setWebglFallback(true),
      onContextRestored: () => setWebglFallback(false),
    });

    if (!controller.isSupported()) {
      controller.dispose();
      setWebglFallback(true);
      return;
    }

    controllerRef.current = controller;

    const syncTheme = () => {
      controller.setTheme(document.documentElement.classList.contains('dark'));
    };
    syncTheme();

    const rect = host.getBoundingClientRect();
    controller.resize(rect.width || 480, rect.height || 440);

    if (activePhoneRef.current) {
      controller.setPhone(activePhoneRef.current, activeFinishRef.current);
      controller.setPreset(viewPresetRef.current, true);
    }

    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box && box.width > 0 && box.height > 0) {
        controller.resize(box.width, box.height);
      }
    });
    ro.observe(host);

    const mo = new MutationObserver(syncTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      ro.disconnect();
      mo.disconnect();
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Push active phone & finish tint into the live WebGL stage
  useEffect(() => {
    if (!activePhone || !controllerRef.current) return;
    controllerRef.current.setPhone(activePhone, activeFinishHex);
  }, [activePhone, activeFinishHex]);

  // Push view preset changes into the live WebGL stage
  useEffect(() => {
    controllerRef.current?.setPreset(viewPreset);
  }, [viewPreset]);

  // Global "H" shortcut to toggle control dock when not typing in a field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectUnit = (nextIdx: number) => {
    if (featured.length === 0) return;
    const wrapped = (nextIdx + featured.length) % featured.length;
    setActiveIndex(wrapped);
    const nextPhone = featured[wrapped];
    if (nextPhone) {
      setViewPreset(getPreferredHeroView(nextPhone));
    }
  };

  const fallbackPhoto = useMemo(() => {
    if (!activePhone) return null;
    const preferredSide: 'front' | 'back' = viewPreset === 'back' ? 'back' : 'front';
    return resolveShowcasePhotoSlot(activePhone, preferredSide);
  }, [activePhone, viewPreset]);

  const handleHeroKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (featured.length <= 1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectUnit(safeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectUnit(safeIndex - 1);
    }
  };

  const activeConditionColor =
    activePhone?.status === 'Sold'
      ? 'text-[var(--gsm-danger-ink)]'
      : activePhone?.status === 'Reserved'
        ? 'text-[var(--gsm-warning-ink)]'
        : 'text-[var(--gsm-success-ink)]';

  return (
    <section
      aria-label="Featured 3D smartphone showcase"
      onKeyDown={handleHeroKeyDown}
      className="relative overflow-hidden rounded-2xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] shadow-[var(--gsm-glass-shadow)]"
    >
      <div className="grid grid-cols-1 items-stretch lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        {/* Editorial Column (DOM, zero reveal delay) */}
        <div className="order-2 flex flex-col justify-between gap-7 px-5 py-7 sm:px-8 sm:py-9 lg:order-1 lg:px-10 lg:py-10">
          <div className="space-y-4">
            <p className="font-mono text-[11px] font-medium tracking-[0.08em] uppercase text-[var(--gsm-accent-text)]">
              Small-batch inspected · Pre-owned smartphones
            </p>
            <h1 className="font-display text-[clamp(2.65rem,5.2vw,4.75rem)] font-extrabold leading-[0.94] tracking-tight text-[var(--gsm-ink)] [text-wrap:balance]">
              Verified phones, honestly graded.
            </h1>
            <p className="max-w-[54ch] text-[15px] leading-[1.58] text-[var(--gsm-ink-muted)] sm:text-[17px]">
              Every device is individually checked, clearly photographed, and held for 24 hours on
              reservation — zero inflated specs, zero hidden deductions.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onShopCollection}
                className="gsm-btn gsm-btn-cta px-6 text-sm"
              >
                Shop collection
              </button>
              <button
                type="button"
                onClick={onBrowseLikeNew}
                className="gsm-btn gsm-btn-view px-5 text-sm"
              >
                Browse like-new units
              </button>
            </div>

            <dl className="flex flex-wrap items-baseline gap-x-7 gap-y-2 border-t border-[var(--gsm-border)] pt-4">
              <div className="flex items-baseline gap-2">
                <dt className="text-xs text-[var(--gsm-ink-muted)]">Available now</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-[var(--gsm-ink)]">
                  {availableCount}
                </dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="text-xs text-[var(--gsm-ink-muted)]">Brands</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-[var(--gsm-ink)]">
                  {uniqueBrandCount}
                </dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="text-xs text-[var(--gsm-ink-muted)]">Hold window</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-[var(--gsm-ink)]">
                  24 hrs
                </dd>
              </div>
            </dl>
          </div>

          {activePhone && (
            <div className="space-y-3 border-t border-[var(--gsm-border)] pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-medium text-[var(--gsm-ink-muted)]">
                    <span>{activePhone.brand}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{activePhone.condition}</span>
                    <span aria-hidden="true"> · </span>
                    <span className={activeConditionColor}>{activePhone.status}</span>
                  </p>
                  <p className="truncate font-display text-2xl font-bold leading-tight text-[var(--gsm-ink)]">
                    {activePhone.name}
                  </p>
                </div>
                <p className="font-mono text-xl font-semibold tabular-nums text-[var(--gsm-ink)]">
                  {formatInr(activePhone.priceInr)}
                </p>
              </div>

              {activePhone.colorVariants && activePhone.colorVariants.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" aria-label="Finish preview">
                  <span className="text-xs text-[var(--gsm-ink-muted)]">Finish:</span>
                  {activePhone.colorVariants.slice(0, 4).map((variant) => {
                    const selected = activeFinishHex === variant.hex;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() =>
                          setSelectedFinishByPhone((prev) => ({
                            ...prev,
                            [activePhone.id]: variant.hex,
                          }))
                        }
                        aria-label={`Preview ${variant.name} frame finish`}
                        aria-pressed={selected}
                        title={variant.name}
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full border transition-transform ${
                          selected
                            ? 'scale-110 border-[var(--gsm-ink)] ring-2 ring-[var(--gsm-accent)] ring-offset-1 ring-offset-[var(--gsm-surface-solid)]'
                            : 'border-[var(--gsm-border-strong)] opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: variant.hex }}
                      />
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onViewDetails(activePhone.id)}
                  className="gsm-btn gsm-btn-outline min-h-[44px] px-4 text-sm"
                >
                  Inspect unit
                </button>
                <button
                  type="button"
                  disabled={isUnavailable}
                  onClick={() => onToggleCart(activePhone.id)}
                  className="gsm-btn gsm-btn-primary min-h-[44px] px-4 text-sm disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSold
                      ? 'Sold out'
                      : isReserved
                        ? 'Reserved'
                        : isInCart
                          ? 'In bag'
                          : 'Add to bag'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Interactive 3D Stage (isolated canvas mount, solid opaque controls) */}
        <div
          className="relative order-1 flex h-[380px] flex-col justify-between overflow-hidden border-b border-[var(--gsm-border)] bg-[radial-gradient(circle_at_50%_46%,var(--gsm-surface-solid)_0%,var(--gsm-surface-muted)_68%)] sm:h-[450px] lg:order-2 lg:h-full lg:min-h-[540px] lg:border-b-0 lg:border-l"
          onPointerEnter={() => controllerRef.current?.setPaused(true)}
          onPointerLeave={() => controllerRef.current?.setPaused(false)}
          onFocus={() => controllerRef.current?.setPaused(true)}
          onBlur={() => controllerRef.current?.setPaused(false)}
        >
          {/* Dedicated empty WebGL mount surface — zero React HUD overlays nested inside */}
          <div
            ref={stageHostRef}
            className="absolute inset-0 h-full w-full"
            aria-hidden={webglFallback}
          >
            {!webglFallback && (
              <canvas
                ref={canvasRef}
                aria-label={
                  activePhone
                    ? `Interactive 3D view of ${activePhone.name}. Drag to rotate.`
                    : 'Interactive 3D phone showcase'
                }
                className="block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
              />
            )}
          </div>

          {/* Graceful 2D fallback when WebGL is unavailable or context is lost */}
          {webglFallback && activePhone && (
            <div className="relative z-10 flex h-full w-full items-center justify-center p-8 pb-20">
              <div className="flex h-full max-h-[300px] w-full max-w-[230px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] p-4 text-center shadow-sm">
                {fallbackPhoto?.url ? (
                  <img
                    src={fallbackPhoto.url}
                    alt={`${activePhone.name} ${fallbackPhoto.side} view${
                      fallbackPhoto.kind === 'reference' ? ' (Reference image)' : ''
                    }`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="space-y-2">
                    <p className="font-mono text-xs uppercase tracking-wider text-[var(--gsm-ink-muted)]">
                      {activePhone.brand}
                    </p>
                    <p className="font-display text-2xl font-bold text-[var(--gsm-ink)]">
                      {activePhone.name}
                    </p>
                    <p className="font-mono text-sm font-semibold tabular-nums text-[var(--gsm-accent-text)]">
                      {formatInr(activePhone.priceInr)}
                    </p>
                    <p className="text-xs text-[var(--gsm-ink-muted)]">Photo coming soon</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Subtle drag affordance caption (top center, unboxed, non-blocking) */}
          {!webglFallback && dockExpanded && (
            <div className="pointer-events-none relative z-10 flex items-center justify-center px-4 pt-3.5">
              <p className="font-mono text-[11px] tracking-wide text-[var(--gsm-ink-muted)]">
                Drag to rotate · Use H to hide controls
              </p>
            </div>
          )}

          {/* Collapsible Bottom Control Dock (solid opaque surface) */}
          <div className="pointer-events-none relative z-20 mt-auto flex flex-col items-center gap-1.5 px-3 pb-3.5">
            <button
              type="button"
              onClick={() => setDockExpanded((prev) => !prev)}
              aria-expanded={dockExpanded}
              title="Toggle controls (H)"
              className="pointer-events-auto inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] px-3 py-1 text-xs font-medium text-[var(--gsm-ink)] shadow-sm transition-colors hover:border-[var(--gsm-accent)]"
            >
              {dockExpanded ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hide controls</span>
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Show controls</span>
                </>
              )}
            </button>

            {dockExpanded && (
              <div
                role="toolbar"
                aria-label="3D viewer controls"
                className="pointer-events-auto flex max-w-[calc(100vw-2rem)] flex-nowrap items-center justify-center gap-0.5 overflow-x-auto rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-solid)] p-1 shadow-md sm:gap-1"
              >
                {featured.length > 1 && (
                  <div className="flex shrink-0 items-center gap-0.5 border-r border-[var(--gsm-border)] pr-1">
                    <button
                      type="button"
                      onClick={() => selectUnit(safeIndex - 1)}
                      aria-label="Previous featured phone"
                      className="inline-flex h-[36px] w-[32px] shrink-0 items-center justify-center rounded-lg text-[var(--gsm-ink)] transition-colors hover:bg-[var(--gsm-surface-muted)] sm:w-[36px]"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                      aria-live="polite"
                      className="min-w-[44px] whitespace-nowrap px-0.5 text-center font-mono text-[11px] font-semibold tabular-nums text-[var(--gsm-ink)] sm:min-w-[52px] sm:px-1 sm:text-xs"
                    >
                      {String(safeIndex + 1).padStart(2, '0')} / {String(featured.length).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => selectUnit(safeIndex + 1)}
                      aria-label="Next featured phone"
                      className="inline-flex h-[36px] w-[32px] shrink-0 items-center justify-center rounded-lg text-[var(--gsm-ink)] transition-colors hover:bg-[var(--gsm-surface-muted)] sm:w-[36px]"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-0.5">
                  {VIEW_PRESETS.map((preset) => {
                    const active = viewPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setViewPreset(preset.id);
                          controllerRef.current?.setPreset(preset.id);
                        }}
                        aria-label={preset.ariaLabel}
                        aria-pressed={active}
                        className={`inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors sm:px-3 ${
                          active
                            ? 'bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                            : 'text-[var(--gsm-ink)] hover:bg-[var(--gsm-surface-muted)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const preferred = activePhone ? getPreferredHeroView(activePhone) : 'angle';
                      setViewPreset(preferred);
                      controllerRef.current?.setPreset(preferred);
                    }}
                    aria-label="Reset camera angle"
                    title="Reset view"
                    className="inline-flex h-[36px] w-[32px] shrink-0 items-center justify-center rounded-lg text-[var(--gsm-ink-muted)] transition-colors hover:bg-[var(--gsm-surface-muted)] hover:text-[var(--gsm-ink)] sm:w-[36px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
