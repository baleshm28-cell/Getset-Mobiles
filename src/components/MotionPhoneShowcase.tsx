import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { ArrowLeft, ArrowRight, Plus, ShieldCheck } from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import { flyElementToTarget } from '../lib/flyToCart';
import { getBestPhotoForSide } from '../lib/phone3dScene';
import type { PhoneItem } from '../types/navigation';
import { PhoneSlotImage, resolveShowcasePhotoSlot } from './PhoneVisual';

interface MotionPhoneShowcaseProps {
  phones: PhoneItem[];
  cart: number[];
  onViewDetails: (phoneId: number) => void;
  onToggleCart: (phoneId: number) => void;
  onBuyNow: (phoneId: number) => void;
  onReserve: (phoneId: number) => void;
  onOpenFullCart?: () => void;
}

interface PillPalette {
  panel: string;
  hi: string;
  plus: string;
  tint: string;
  on: string;
  accent: string;
}

const PILL_PALETTES: PillPalette[] = [
  {
    panel: '#211712',
    hi: '#9c4221',
    plus: '#eba278',
    tint: '#f6f2ea',
    on: '#f6f2ea',
    accent: '#e0c6b0',
  },
  {
    panel: '#7c3318',
    hi: '#9c4221',
    plus: '#ffffff',
    tint: '#f6f2ea',
    on: '#ffffff',
    accent: '#f1e6d8',
  },
  {
    panel: '#2e231c',
    hi: '#c96432',
    plus: '#e0c6b0',
    tint: '#f6f2ea',
    on: '#f6f2ea',
    accent: '#eba278',
  },
  {
    panel: '#f1e9dc',
    hi: '#e4d6c2',
    plus: '#9c4221',
    tint: '#f6f2ea',
    on: '#231a14',
    accent: '#5c4d41',
  },
  {
    panel: '#3b251c',
    hi: '#b85028',
    plus: '#f1e6d8',
    tint: '#f6f2ea',
    on: '#f6f2ea',
    accent: '#eba278',
  },
];

type ConfigTabId = 'summary' | 'hardware' | 'angle' | 'actions';

interface ConfigTile {
  id: string;
  title: string;
  sub: string;
  swatchHex?: string;
  side?: 'front' | 'back';
  onSelect?: () => void;
}

// Prompt easings
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut3 = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out3 = (t: number) => 1 - Math.pow(1 - t, 3);
const out4 = (t: number) => 1 - Math.pow(1 - t, 4);
const in2 = (t: number) => t * t * (1.25 - 0.25 * t);

function splitBrandAndModel(phone: PhoneItem): { brandWord: string; modelWord: string } {
  const brand = (phone.brand || '').trim();
  const name = (phone.name || '').trim();
  if (brand && name.toLowerCase().startsWith(brand.toLowerCase())) {
    const rest = name.slice(brand.length).trim();
    if (rest) return { brandWord: brand, modelWord: rest };
  }
  const parts = name.split(/\s+/);
  if (parts.length <= 1) return { brandWord: brand || 'Phone', modelWord: name || 'Edition' };
  return { brandWord: parts[0], modelWord: parts.slice(1).join(' ') };
}

function TabLineIcon({ id }: { id: ConfigTabId }) {
  switch (id) {
    case 'summary':
      return (
        <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">
          <path d="M18 4.5 29 9v8.5c0 7.2-4.6 12.2-11 14-6.4-1.8-11-6.8-11-14V9l11-4.5Z" />
          <path d="m13.5 18 3 3 6.2-6.2" />
        </svg>
      );
    case 'hardware':
      return (
        <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">
          <rect x="9" y="9" width="18" height="18" rx="3" />
          <rect x="14" y="14" width="8" height="8" rx="1.2" />
          <path d="M14 4.5V9M22 4.5V9M14 27v4.5M22 27v4.5M4.5 14H9M4.5 22H9M27 14h4.5M27 22h4.5" />
        </svg>
      );
    case 'angle':
      return (
        <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">
          <rect x="10.5" y="4.5" width="15" height="27" rx="3" />
          <path d="M15.5 8h5M16.5 27.5h3" />
        </svg>
      );
    case 'actions':
      return (
        <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-full w-full">
          <path d="M8.5 13h19l-1.6 16.5h-15.8L8.5 13Z" />
          <path d="M13.5 13v-2.2a4.5 4.5 0 0 1 9 0V13" />
        </svg>
      );
  }
}

export function MotionPhoneShowcase({
  phones,
  cart,
  onViewDetails,
  onToggleCart,
  onBuyNow,
  onReserve,
  onOpenFullCart,
}: MotionPhoneShowcaseProps) {
  const featured = useMemo(() => {
    const hasRealUnit = (p: PhoneItem) => Boolean(p.unitPhotos?.some((u) => u.url));
    const hasAnyPhoto = (p: PhoneItem) =>
      Boolean(
        hasRealUnit(p) ||
          p.referencePhotos?.some((r) => r.url) ||
          p.frontPhotoUrl ||
          p.backPhotoUrl,
      );
    const ranked = [...phones].sort((a, b) => {
      const photoDiff = Number(hasAnyPhoto(b)) - Number(hasAnyPhoto(a));
      if (photoDiff !== 0) return photoDiff;
      const availDiff = Number(b.status === 'Available') - Number(a.status === 'Available');
      if (availDiff !== 0) return availDiff;
      return (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id;
    });
    return ranked.slice(0, 5);
  }, [phones]);

  const count = Math.max(1, featured.length);
  const startIndex = count >= 2 ? 1 : 0;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const queryParams = useMemo(() => {
    if (typeof window === 'undefined') return { still: false, noauto: false };
    const sp = new URLSearchParams(window.location.search);
    return {
      still: sp.has('still'),
      noauto: sp.has('noauto'),
    };
  }, []);

  const [activeIndex, setActiveIndex] = useState<number>(startIndex);
  const [displayedTitleModel, setDisplayedTitleModel] = useState<string>(() => {
    const p = featured[startIndex] ?? featured[0];
    return p ? splitBrandAndModel(p).modelWord : 'Mobile';
  });
  const [configOpen, setConfigOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ConfigTabId>('summary');
  const [selectedTileIdx, setSelectedTileIdx] = useState<number>(0);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [undoPhone, setUndoPhone] = useState<PhoneItem | null>(null);

  const stageRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const pillTextRef = useRef<HTMLDivElement | null>(null);
  const openPanelInnerRef = useRef<HTMLDivElement | null>(null);
  const openWatermarkRef = useRef<HTMLDivElement | null>(null);
  const plusBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const titleWordRef = useRef<HTMLSpanElement | null>(null);
  const controlsWrapRef = useRef<HTMLDivElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const rightColRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const suppressNextClickRef = useRef<boolean>(false);

  const safeIndex = ((activeIndex % count) + count) % count;
  const activePhone = featured[safeIndex] ?? featured[0];
  const palette = PILL_PALETTES[safeIndex % PILL_PALETTES.length];
  const { brandWord, modelWord } = activePhone
    ? splitBrandAndModel(activePhone)
    : { brandWord: 'GetSet', modelWord: 'Mobiles' };

  // Keep title word synced cleanly
  useEffect(() => {
    if (reducedMotion || queryParams.still) {
      setDisplayedTitleModel(modelWord);
    }
  }, [modelWord, queryParams.still, reducedMotion]);

  // Animation engine state (rAF driven)
  const engineRef = useRef({
    vw: 1280,
    vh: 780,
    isMobile: false,
    // Row position (fractional index)
    pos: startIndex,
    posFrom: startIndex,
    posTo: startIndex,
    slideStart: 0,
    slideDur: 0,
    // Active target & queue
    curIdx: startIndex,
    queuedDir: 0 as -1 | 0 | 1,
    busy: false,
    // Intro
    introStart: typeof performance !== 'undefined' ? performance.now() : 0,
    introDone: reducedMotion || queryParams.still,
    // Pill fade (0..1)
    pillAlpha: 1,
    pillAlphaFrom: 1,
    pillAlphaTo: 1,
    pillAlphaStart: 0,
    pillAlphaDur: 0,
    // Configurator morph
    isOpen: false,
    openP: 0,
    openFrom: 0,
    openTo: 0,
    openStart: 0,
    openDur: 0,
    settleP: 1,
    settleStart: 0,
    settleDur: 0,
    openUiShown: false,
    // Drag
    dragging: false,
    dragLocked: false,
    dragStartX: 0,
    dragStartY: 0,
    dragPos0: startIndex,
    dragVel: 0,
    dragLastX: 0,
    dragLastT: 0,
    // Wheel debounce
    smoothedDelta: 0,
    lastWheelTime: 0,
    lastStepTime: 0,
    wheelArmed: true,
    // Idle timer
    lastActivityAt: typeof performance !== 'undefined' ? performance.now() : 0,
    count,
    featuredSnapshot: featured,
  });

  useEffect(() => {
    engineRef.current.count = count;
    engineRef.current.featuredSnapshot = featured;
    if (engineRef.current.curIdx >= count) {
      engineRef.current.curIdx = 0;
      engineRef.current.pos = 0;
      setActiveIndex(0);
    }
  }, [count, featured]);

  // Helper to get responsive coordinate helpers matching desktop 1440x956 or mobile 390x844
  const getLayoutMetrics = (vw: number, vh: number) => {
    const isMobile = vw < 820 || vw / Math.max(1, vh) < 0.9;
    if (!isMobile) {
      const u = Math.min(vw / 1440, vh / 956);
      const fx = (vw - 1440 * u) / 2;
      const fy = (vh - 956 * u) / 2;
      const X = (x: number) => fx + x * u;
      const Y = (y: number) => fy + y * u;
      const w0 = 264 * u;
      const w1 = 196 * u;
      const gap = 46 * u;
      const d1 = w0 / 2 + gap + w1 / 2;
      const d2Diff = w1 + gap;
      const b0 = Y(615);
      const b1 = Y(588);
      return {
        isMobile,
        u,
        fx,
        fy,
        X,
        Y,
        w0,
        w1,
        d1,
        d2Diff,
        b0,
        b1,
        pillClosed: {
          x: vw / 2 - 126.5 * u,
          y: Y(110),
          w: 253 * u,
          h: 629 * u,
          r: [126.5 * u, 126.5 * u, 126.5 * u, 126.5 * u] as [number, number, number, number],
        },
        pillOpen: {
          x: 0,
          y: 0,
          w: fx + 602 * u,
          h: vh,
          r: [0, 80 * u, 80 * u, 0] as [number, number, number, number],
        },
        openPhone: {
          w: 320 * u,
          cx: X(301),
          bottom: Y(708),
        },
      };
    }

    const m = Math.min(vw / 390, vh / 844);
    const fx = (vw - 390 * m) / 2;
    const X = (x: number) => fx + x * m;
    const Y = (y: number) => y * m;
    const w0 = 188 * m;
    const w1 = 132 * m;
    const gap = 18 * m;
    const d1 = w0 / 2 + gap + w1 / 2;
    const d2Diff = w1 + gap;
    const b0 = Y(448);
    const b1 = Y(418);
    return {
      isMobile,
      u: m,
      fx,
      fy: 0,
      X,
      Y,
      w0,
      w1,
      d1,
      d2Diff,
      b0,
      b1,
      pillClosed: {
        x: vw / 2 - 78 * m,
        y: Y(120),
        w: 156 * m,
        h: 384 * m,
        r: [78 * m, 78 * m, 78 * m, 78 * m] as [number, number, number, number],
      },
      pillOpen: {
        x: 0,
        y: 0,
        w: vw,
        h: Y(384),
        r: [0, 0, 40 * m, 40 * m] as [number, number, number, number],
      },
      openPhone: {
        w: Math.min(200 * m, vw * 0.52),
        cx: vw / 2,
        bottom: Y(368),
      },
    };
  };

  const animatePillAlpha = useCallback(
    (to: number, dur: number) => {
      const st = engineRef.current;
      st.pillAlphaFrom = st.pillAlpha;
      st.pillAlphaTo = to;
      st.pillAlphaStart = performance.now();
      st.pillAlphaDur = reducedMotion || queryParams.still ? 0 : dur;
      if (st.pillAlphaDur === 0) st.pillAlpha = to;
    },
    [queryParams.still, reducedMotion],
  );

  const animateTitleWordSwap = useCallback(
    (nextWord: string) => {
      const el = titleWordRef.current;
      if (!el || reducedMotion || queryParams.still) {
        setDisplayedTitleModel(nextWord);
        return;
      }
      try {
        const outAnim = el.animate(
          [{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(0,-105%,0)' }],
          { duration: 260, easing: 'linear', fill: 'forwards' },
        );
        outAnim.onfinish = () => {
          setDisplayedTitleModel(nextWord);
          requestAnimationFrame(() => {
            try {
              el.animate(
                [{ transform: 'translate3d(0,105%,0)' }, { transform: 'translate3d(0,0,0)' }],
                { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
              );
            } catch {
              // Ignore WAAPI fallback
            }
          });
        };
      } catch {
        setDisplayedTitleModel(nextWord);
      }
    },
    [queryParams.still, reducedMotion],
  );

  const switchByDir = useCallback(
    (dir: 1 | -1) => {
      const st = engineRef.current;
      if (st.count <= 1 || st.isOpen) return;
      st.lastActivityAt = performance.now();
      if (st.busy) {
        st.queuedDir = dir;
        return;
      }

      st.busy = true;
      const targetIdx = ((st.curIdx + dir) % st.count + st.count) % st.count;
      const nextPhone = st.featuredSnapshot[targetIdx];
      const nextWord = nextPhone ? splitBrandAndModel(nextPhone).modelWord : 'Mobile';

      // Step 1: Pill + '+' fade out (300ms)
      animatePillAlpha(0, 300);

      const finishTimerDelay = reducedMotion || queryParams.still ? 0 : 300;
      window.setTimeout(() => {
        // Step 2: Update active phone, colors & title word mask
        st.curIdx = targetIdx;
        setActiveIndex(targetIdx);
        setPreviewSide('front');
        animateTitleWordSwap(nextWord);

        // Step 3: Row slides 1 slot (1000ms inOut3)
        st.posFrom = st.pos;
        st.posTo = st.pos + dir;
        st.slideStart = performance.now();
        st.slideDur = reducedMotion || queryParams.still ? 0 : 1000;
        if (st.slideDur === 0) st.pos = st.posTo;

        const slideWait = reducedMotion || queryParams.still ? 0 : 1000;
        window.setTimeout(() => {
          // Normalize position index after slide
          st.pos = targetIdx;
          st.posFrom = targetIdx;
          st.posTo = targetIdx;
          // Step 4: Pill fades back in (300ms)
          animatePillAlpha(1, 300);

          const fadeInWait = reducedMotion || queryParams.still ? 0 : 300;
          window.setTimeout(() => {
            st.busy = false;
            st.lastStepTime = performance.now();
            st.lastActivityAt = performance.now();
            if (st.queuedDir !== 0) {
              const q = st.queuedDir;
              st.queuedDir = 0;
              switchByDir(q);
            }
          }, fadeInWait);
        }, slideWait);
      }, finishTimerDelay);
    },
    [animatePillAlpha, animateTitleWordSwap, queryParams.still, reducedMotion],
  );

  const openConfigurator = useCallback(() => {
    const st = engineRef.current;
    if (st.isOpen || st.busy) return;
    st.isOpen = true;
    st.lastActivityAt = performance.now();
    setConfigOpen(true);
    setActiveTab('summary');
    setSelectedTileIdx(0);
    setPreviewSide('front');

    if (reducedMotion || queryParams.still) {
      st.openP = 1;
      st.settleP = 1;
      st.openUiShown = true;
      window.setTimeout(() => backBtnRef.current?.focus(), 40);
      return;
    }

    st.openFrom = st.openP;
    st.openTo = 1;
    st.openStart = performance.now();
    st.openDur = 600;
    st.settleP = 0;
    st.settleStart = performance.now() + 340;
    st.settleDur = 700;
    st.openUiShown = false;

    window.setTimeout(() => {
      st.openUiShown = true;
      backBtnRef.current?.focus();
    }, 380);
  }, [queryParams.still, reducedMotion]);

  const closeConfigurator = useCallback(() => {
    const st = engineRef.current;
    if (!st.isOpen) return;
    st.isOpen = false;
    st.openUiShown = false;
    st.lastActivityAt = performance.now();
    setConfigOpen(false);
    setPreviewSide('front');

    if (reducedMotion || queryParams.still) {
      st.openP = 0;
      st.settleP = 1;
      window.setTimeout(() => pillRef.current?.focus(), 40);
      return;
    }

    st.settleP = 1;
    st.openFrom = st.openP;
    st.openTo = 0;
    st.openStart = performance.now() + 180;
    st.openDur = 850;

    window.setTimeout(() => {
      pillRef.current?.focus();
    }, 900);
  }, [queryParams.still, reducedMotion]);

  // Measure stage dimensions & run continuous rAF frame loop
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const updateSize = () => {
      const rect = stageEl.getBoundingClientRect();
      engineRef.current.vw = rect.width || window.innerWidth;
      engineRef.current.vh = rect.height || window.innerHeight;
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(stageEl);
    window.addEventListener('resize', updateSize);

    // Failsafe ends intro at 4s even if slow network
    const failsafe = window.setTimeout(() => {
      engineRef.current.introDone = true;
    }, 4000);

    let rafId = 0;
    const renderFrame = (now: number) => {
      const st = engineRef.current;
      const metrics = getLayoutMetrics(st.vw, st.vh);

      // Intro progress (1.5s)
      let introP = 1;
      if (!st.introDone) {
        introP = clamp((now - st.introStart) / 1500, 0, 1);
        if (introP >= 1) st.introDone = true;
      }

      // Slide tween
      if (st.slideDur > 0) {
        const t = clamp((now - st.slideStart) / st.slideDur, 0, 1);
        st.pos = lerp(st.posFrom, st.posTo, inOut3(t));
        if (t >= 1) st.slideDur = 0;
      }

      // Pill fade tween
      if (st.pillAlphaDur > 0) {
        const t = clamp((now - st.pillAlphaStart) / st.pillAlphaDur, 0, 1);
        st.pillAlpha = lerp(st.pillAlphaFrom, st.pillAlphaTo, t);
        if (t >= 1) st.pillAlphaDur = 0;
      }

      // Open morph tween
      if (st.openDur > 0) {
        if (now >= st.openStart) {
          const t = clamp((now - st.openStart) / st.openDur, 0, 1);
          const eased = st.openTo === 1 ? in2(t) : out3(t);
          st.openP = lerp(st.openFrom, st.openTo, eased);
          if (t >= 1) {
            st.openP = st.openTo;
            st.openDur = 0;
          }
        }
      }

      // Right-edge overshoot settle tween
      if (st.settleDur > 0) {
        if (now >= st.settleStart) {
          const t = clamp((now - st.settleStart) / st.settleDur, 0, 1);
          st.settleP = out3(t);
          if (t >= 1) {
            st.settleP = 1;
            st.settleDur = 0;
          }
        }
      }

      // 1. Update Pill Panel geometry + overshoot + intro rise
      const pillEl = pillRef.current;
      if (pillEl) {
        const c = metrics.pillClosed;
        const o = metrics.pillOpen;
        const op = st.openP;
        const overshoot = st.isOpen ? (1 - st.settleP) * 0.09 * o.w : 0;
        const introSlide = st.introDone ? 0 : (1 - out4(clamp((introP - 0.2) / 0.8, 0, 1))) * 40 * metrics.u;
        const introFade = st.introDone ? 1 : out4(clamp((introP - 0.2) / 0.8, 0, 1));

        const x = lerp(c.x, o.x, op);
        const y = lerp(c.y, o.y, op) + introSlide * (1 - op);
        const w = lerp(c.w, o.w, op) + (metrics.isMobile ? 0 : overshoot);
        const h = lerp(c.h, o.h, op) + (metrics.isMobile ? overshoot * 0.5 : 0);
        const r0 = lerp(c.r[0], o.r[0], op);
        const r1 = lerp(c.r[1], o.r[1], op);
        const r2 = lerp(c.r[2], o.r[2], op);
        const r3 = lerp(c.r[3], o.r[3], op);

        pillEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        pillEl.style.width = `${w.toFixed(1)}px`;
        pillEl.style.height = `${h.toFixed(1)}px`;
        pillEl.style.borderRadius = `${r0.toFixed(1)}px ${r1.toFixed(1)}px ${r2.toFixed(1)}px ${r3.toFixed(1)}px`;
        pillEl.style.opacity = String(op > 0.05 ? 1 : st.pillAlpha * introFade);
      }

      // Closed-pill text & '+' button fade
      const closedOp = clamp(1 - st.openP * 4.5, 0, 1) * st.pillAlpha;
      if (pillTextRef.current) {
        pillTextRef.current.style.opacity = closedOp.toFixed(3);
      }
      if (plusBtnRef.current) {
        plusBtnRef.current.style.opacity = (st.isOpen ? 1 : closedOp).toFixed(3);
      }

      // Open watermark inside pill
      if (openWatermarkRef.current) {
        openWatermarkRef.current.style.opacity = clamp((st.openP - 0.25) * 1.4, 0, 1).toFixed(3);
      }

      // Title & bottom controls fade out on open (1 - openP * 3)
      const heroMetaOpacity =
        (st.introDone ? 1 : out3(clamp((introP - 0.45) / 0.55, 0, 1))) *
        clamp(1 - st.openP * 3, 0, 1);

      if (titleWrapRef.current) {
        titleWrapRef.current.style.opacity = heroMetaOpacity.toFixed(3);
      }
      if (controlsWrapRef.current) {
        const ctrlIntro = st.introDone ? 1 : out3(clamp((introP - 0.43) / 0.47, 0, 1));
        const liftY = st.introDone ? 0 : (1 - ctrlIntro) * 8;
        controlsWrapRef.current.style.opacity = (ctrlIntro * clamp(1 - st.openP * 3, 0, 1)).toFixed(3);
        controlsWrapRef.current.style.transform = `translate3d(0, ${liftY.toFixed(1)}px, 0)`;
      }

      // 2. Position all phones along the horizontal row (and morph active phone into open slot)
      const listCount = st.count;
      const inOutOpen = inOut3(st.openP);
      for (let i = 0; i < listCount; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        let k = (i - st.pos) % listCount;
        if (k > listCount / 2) k -= listCount;
        if (k < -listCount / 2) k += listCount;
        if (listCount <= 3 && k > 1.5) k -= listCount;

        const a = Math.abs(k);
        const slotDist = a <= 1 ? metrics.d1 * a : metrics.d1 + metrics.d2Diff * (a - 1);
        const rowCx = st.vw / 2 + Math.sign(k) * slotDist;
        const rowW = a < 1 ? lerp(metrics.w0, metrics.w1, a) : metrics.w1;
        const rowBottom = a < 1 ? lerp(metrics.b0, metrics.b1, a) : metrics.b1;

        const isCenter = i === st.curIdx;
        const curW = isCenter ? lerp(rowW, metrics.openPhone.w, inOutOpen) : rowW;
        const curH = curW * 1.42;
        const curCx = isCenter ? lerp(rowCx, metrics.openPhone.cx, inOutOpen) : rowCx;
        const curBottom = isCenter ? lerp(rowBottom, metrics.openPhone.bottom, inOutOpen) : rowBottom;

        // Load intro stagger (left first)
        const staggerT = st.introDone ? 1 : out4(clamp(introP * 1.6 - ((k + 2.5) / 5) * 0.6, 0, 1));
        const introSlideX = (1 - staggerT) * 90 * metrics.u;

        // Fade non-active phones on open: 1 - min(1, openP * 2.2)
        const nonActiveFade = isCenter ? 1 : 1 - Math.min(1, st.openP * 2.2);
        const baseVisibility = a > 2.35 ? clamp(1 - (a - 2.35) * 2, 0, 1) : 1;

        const leftPx = curCx - curW / 2 + introSlideX;
        const topPx = curBottom - curH;

        el.style.width = `${curW.toFixed(1)}px`;
        el.style.height = `${curH.toFixed(1)}px`;
        el.style.transform = `translate3d(${leftPx.toFixed(1)}px, ${topPx.toFixed(1)}px, 0)`;
        el.style.opacity = (staggerT * nonActiveFade * baseVisibility).toFixed(3);
        el.style.zIndex = isCenter ? '4' : '2';
        el.style.pointerEvents = nonActiveFade > 0.25 ? 'auto' : 'none';
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
      window.clearTimeout(failsafe);
    };
  }, []);

  // Autoplay loop: checks every 50ms, triggers switch 1000ms after idle/switch completion
  useEffect(() => {
    if (reducedMotion || queryParams.still || queryParams.noauto || count <= 1) return;
    const id = window.setInterval(() => {
      const st = engineRef.current;
      if (st.busy || st.isOpen || st.dragging || !st.introDone || document.visibilityState !== 'visible') {
        return;
      }
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 120 || rect.top > window.innerHeight - 100) return;
      if (performance.now() - Math.max(st.lastActivityAt, st.lastStepTime) < 2200) return;
      switchByDir(1);
    }, 50);
    return () => window.clearInterval(id);
  }, [count, queryParams.noauto, queryParams.still, reducedMotion, switchByDir]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'Escape' && engineRef.current.isOpen) {
        e.preventDefault();
        closeConfigurator();
        return;
      }
      if (engineRef.current.isOpen) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const rect = stageRef.current?.getBoundingClientRect();
        if (!rect || rect.bottom < 140) return;
        e.preventDefault();
        engineRef.current.lastActivityAt = performance.now();
        switchByDir(e.key === 'ArrowRight' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeConfigurator, switchByDir]);

  // Undo toast timer
  useEffect(() => {
    if (!undoPhone) return;
    const t = window.setTimeout(() => setUndoPhone(null), 4400);
    return () => window.clearTimeout(t);
  }, [undoPhone]);

  // Wheel / Trackpad single-step gesture filter (vertical scroll always passes through cleanly)
  const handleWheel = (e: ReactWheelEvent<HTMLElement>) => {
    const st = engineRef.current;
    if (st.isOpen || count <= 1) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const d = e.deltaX;
    const absD = Math.abs(d);
    if (absD < 8) return;

    e.preventDefault();
    const now = performance.now();
    st.lastActivityAt = now;

    if (now - st.lastWheelTime > 220) {
      st.wheelArmed = true;
    } else if (!st.wheelArmed && (!st.busy || now - st.lastStepTime > 350)) {
      if (absD >= 60 || absD > 1.6 * st.smoothedDelta + 3) {
        st.wheelArmed = true;
      }
    }

    st.smoothedDelta = 0.6 * st.smoothedDelta + 0.4 * absD;
    st.lastWheelTime = now;

    if (st.wheelArmed) {
      st.wheelArmed = false;
      switchByDir(d > 0 ? 1 : -1);
    }
  };

  // Pointer horizontal drag across the row
  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || engineRef.current.isOpen || engineRef.current.busy || count <= 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [role="button"]')) return;

    const st = engineRef.current;
    st.dragging = true;
    st.dragLocked = false;
    st.dragStartX = e.clientX;
    st.dragStartY = e.clientY;
    st.dragPos0 = st.pos;
    st.dragLastX = e.clientX;
    st.dragLastT = performance.now();
    st.dragVel = 0;
    st.lastActivityAt = performance.now();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = engineRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.dragStartX;
    const dy = e.clientY - st.dragStartY;
    const now = performance.now();
    st.lastActivityAt = now;

    if (!st.dragLocked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        st.dragging = false;
        return;
      }
      if (Math.abs(dx) > 8) {
        st.dragLocked = true;
        suppressNextClickRef.current = true;
        animatePillAlpha(0, 200);
      } else {
        return;
      }
    }

    const dt = Math.max(8, now - st.dragLastT);
    st.dragVel = (e.clientX - st.dragLastX) / dt;
    st.dragLastX = e.clientX;
    st.dragLastT = now;

    const metrics = getLayoutMetrics(st.vw, st.vh);
    st.pos = st.dragPos0 - dx / Math.max(80, metrics.d1);
  };

  const handlePointerUpOrCancel = () => {
    const st = engineRef.current;
    if (!st.dragging) return;
    st.dragging = false;
    if (!st.dragLocked) {
      suppressNextClickRef.current = false;
      return;
    }
    st.dragLocked = false;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 0);

    const metrics = getLayoutMetrics(st.vw, st.vh);
    const projected = st.pos - (st.dragVel * 150) / Math.max(80, metrics.d1);
    const targetOffset = clamp(Math.round(projected - st.dragPos0), -1, 1);
    const nextPosRaw = st.dragPos0 + targetOffset;
    const nextIdx = ((Math.round(nextPosRaw) % count) + count) % count;

    st.posFrom = st.pos;
    st.posTo = nextPosRaw;
    st.slideStart = performance.now();
    st.slideDur = reducedMotion ? 0 : 650;
    st.curIdx = nextIdx;
    setActiveIndex(nextIdx);
    setPreviewSide('front');

    const nextPhone = st.featuredSnapshot[nextIdx];
    if (nextPhone) {
      animateTitleWordSwap(splitBrandAndModel(nextPhone).modelWord);
    }

    window.setTimeout(() => {
      st.pos = nextIdx;
      st.posFrom = nextIdx;
      st.posTo = nextIdx;
      animatePillAlpha(1, 280);
      st.lastStepTime = performance.now();
      st.lastActivityAt = performance.now();
    }, reducedMotion ? 0 : 650);
  };

  const handlePlusBagClick = (phone: PhoneItem, triggerEl: HTMLElement | null) => {
    if (phone.status !== 'Available') {
      if (!configOpen) {
        openConfigurator();
      } else {
        onViewDetails(phone.id);
      }
      return;
    }

    if (cart.includes(phone.id)) {
      if (onOpenFullCart) {
        onOpenFullCart();
      } else {
        onViewDetails(phone.id);
      }
      return;
    }

    onToggleCart(phone.id);

    const photo = getBestPhotoForSide(phone, 'front');
    const centerCardEl = cardRefs.current[safeIndex] ?? triggerEl;
    const targetSelector =
      typeof window !== 'undefined' && window.innerWidth >= 768
        ? '#gsm-header-cart-btn'
        : '#gsm-mobile-cart-btn';

    flyElementToTarget({
      sourceEl: centerCardEl,
      targetSelector,
      accentHex: palette.accent,
      label: phone.name,
      imageUrl: photo.url || undefined,
    });
    setUndoPhone(phone);
  };

  if (!activePhone) return null;

  const counterNum = String(safeIndex + 1).padStart(2, '0');
  const totalNum = String(count).padStart(2, '0');
  const isAvailable = activePhone.status === 'Available';
  const isInCart = cart.includes(activePhone.id);

  // Build 4 tabs & 4 option tiles for the Configurator view (strictly grounded in real PhoneItem data)
  const ownershipText = activePhone.ownershipStatus || 'Pending check';
  const boxText = activePhone.boxIncluded === true ? 'Included' : activePhone.boxIncluded === false ? 'Not included' : 'Check on page';
  const chargerText = activePhone.chargerIncluded === true ? 'Included' : activePhone.chargerIncluded === false ? 'Not included' : 'Check on page';

  const tabMeta: { id: ConfigTabId; label: string; tiles: ConfigTile[] }[] = [
    {
      id: 'summary',
      label: 'Verification & Wear',
      tiles: [
        {
          id: 'status',
          title: activePhone.status,
          sub: isAvailable ? 'Ready to order' : 'Currently unavailable',
          swatchHex: isAvailable ? palette.accent : '#6B7280',
        },
        {
          id: 'condition',
          title: activePhone.condition,
          sub: formatPhoneAge(activePhone.ageMonths),
          swatchHex: palette.panel,
        },
        {
          id: 'ceir',
          title: ownershipText,
          sub: 'CEIR & ownership',
          swatchHex: ownershipText === 'Verified' ? '#06B6D4' : '#F5B942',
        },
        {
          id: 'return',
          title: '24h Return',
          sub: 'Inspection guarantee',
          swatchHex: '#1D4ED8',
        },
      ],
    },
    {
      id: 'hardware',
      label: 'Hardware Specs',
      tiles: [
        {
          id: 'ram',
          title: activePhone.ramGb !== undefined ? `${activePhone.ramGb} GB` : 'Not provided',
          sub: 'Memory (RAM)',
          swatchHex: '#1D4ED8',
        },
        {
          id: 'storage',
          title: activePhone.storageGb !== undefined ? `${activePhone.storageGb} GB` : 'Not provided',
          sub: 'Internal storage',
          swatchHex: '#0B1730',
        },
        {
          id: 'display',
          title: activePhone.displayInches !== undefined ? `${activePhone.displayInches}"` : 'Not provided',
          sub: 'Display size',
          swatchHex: '#06B6D4',
        },
        {
          id: 'camera',
          title: activePhone.cameraMp !== undefined ? `${activePhone.cameraMp} MP` : 'Not provided',
          sub: activePhone.batteryMah !== undefined ? `${activePhone.batteryMah} mAh` : 'Battery N/A',
          swatchHex: '#F5B942',
        },
      ],
    },
    {
      id: 'angle',
      label: 'Unit Photos & Box',
      tiles: [
        {
          id: 'front',
          title: 'Front view',
          sub: getBestPhotoForSide(activePhone, 'front').kind === 'unit' ? 'Actual unit' : 'Reference',
          side: 'front',
          swatchHex: palette.panel,
        },
        {
          id: 'back',
          title: 'Back view',
          sub: getBestPhotoForSide(activePhone, 'back').kind === 'unit' ? 'Actual unit' : 'Reference',
          side: 'back',
          swatchHex: palette.plus,
        },
        {
          id: 'box',
          title: 'Original Box',
          sub: boxText,
          swatchHex: '#E0F2FE',
        },
        {
          id: 'charger',
          title: 'Charger / Bill',
          sub: chargerText,
          swatchHex: '#0B1730',
        },
      ],
    },
    {
      id: 'actions',
      label: 'Buy & Reserve',
      tiles: [
        {
          id: 'bag',
          title: !isAvailable ? activePhone.status : isInCart ? 'View Bag' : 'Add to Bag',
          sub: isAvailable ? formatInr(activePhone.priceInr) : 'Check catalog',
          swatchHex: '#06B6D4',
          onSelect: () => handlePlusBagClick(activePhone, plusBtnRef.current),
        },
        {
          id: 'reserve',
          title: 'Reserve ₹500',
          sub: 'Hold for 24h',
          swatchHex: '#1D4ED8',
          onSelect: () => {
            if (isAvailable) onReserve(activePhone.id);
            else onViewDetails(activePhone.id);
          },
        },
        {
          id: 'buy',
          title: 'Buy Now',
          sub: formatInr(activePhone.priceInr),
          swatchHex: '#F5B942',
          onSelect: () => {
            if (isAvailable) onBuyNow(activePhone.id);
            else onViewDetails(activePhone.id);
          },
        },
        {
          id: 'details',
          title: 'Full Page',
          sub: 'All checks & reviews',
          swatchHex: '#0B1730',
          onSelect: () => onViewDetails(activePhone.id),
        },
      ],
    },
  ];

  const activeTabObj = tabMeta.find((t) => t.id === activeTab) ?? tabMeta[0];

  return (
    <section
      id="gsm-hero"
      ref={stageRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      aria-label="Verified smartphone lineup showcase"
      className="gsm-pill-stage gsm-hero-glass relative mb-6 h-[calc(100svh-124px)] min-h-[540px] max-h-[820px] w-full overflow-hidden rounded-[28px] touch-pan-y sm:mb-8"
      style={
        {
          '--cobalt': palette.panel,
          '--cobalt-hi': palette.hi,
          '--plus': palette.plus,
          '--tint': palette.tint,
          '--on': palette.on,
          '--accent': palette.accent,
        } as React.CSSProperties
      }
    >
      {/* Soft ambient glass glow orb matching active phone colour */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full opacity-35 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: 'var(--cobalt)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full opacity-25 blur-3xl transition-colors duration-700"
        style={{ backgroundColor: 'var(--accent)' }}
      />

      {/* Giant Title (z 1) — Bold Inter Tight Brand + Masked Newsreader Italic Model */}
      <div
        ref={titleWrapRef}
        aria-live="polite"
        className="pointer-events-none absolute bottom-[68px] left-5 z-[1] sm:bottom-[58px] sm:left-[max(28px,4.8vw)]"
      >
        <div
          className="overflow-hidden whitespace-nowrap"
          style={{
            fontSize: 'clamp(48px, 9.5vw, 137px)',
            lineHeight: 0.94,
            padding: '0.08em 0.1em 0.18em 0',
          }}
        >
          <span className="gsm-pill-sans font-bold tracking-[-0.012em]">{brandWord}</span>{' '}
          <span
            ref={titleWordRef}
            className="gsm-pill-serif inline-block font-normal tracking-[-0.02em]"
            style={{ fontSize: '1.13em' }}
          >
            {displayedTitleModel}
          </span>
        </div>
      </div>

      {/* Center Pill Panel (z 2 closed, morphs smoothly into full-height side panel / top sheet on open) */}
      <div
        ref={pillRef}
        onClick={() => {
          if (suppressNextClickRef.current) return;
          if (!configOpen) openConfigurator();
        }}
        className="absolute left-0 top-0 z-[2] overflow-hidden border border-white/45 shadow-[0_24px_60px_-16px_rgba(14,20,38,0.28),inset_0_1px_0_rgba(255,255,255,0.55)] backdrop-blur-[28px] backdrop-saturate-[185%]"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--cobalt) 68%, transparent)',
          backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.10) 100%)',
          color: 'var(--on)',
          cursor: configOpen ? 'default' : 'pointer',
          transition: 'background-color 700ms cubic-bezier(0.45, 0, 0.2, 1)',
        }}
      >
        {!configOpen && (
          <button
            type="button"
            aria-label={`Inspect ${activePhone.name}`}
            aria-expanded={configOpen}
            onClick={(e) => {
              e.stopPropagation();
              if (suppressNextClickRef.current) return;
              openConfigurator();
            }}
            className="absolute inset-0 z-[5] cursor-pointer rounded-[inherit] bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gsm-accent)]"
          />
        )}
        {/* Closed Pill Text Layer (z 3) */}
        <div
          ref={pillTextRef}
          className="pointer-events-none absolute inset-0 z-[3]"
          style={{ display: configOpen ? 'none' : 'block' }}
        >
          <p className="absolute inset-x-3 top-[6.8%] truncate text-center text-[13px] font-normal tracking-[-0.01em] sm:text-[17px]">
            {activePhone.name}
          </p>
          <p
            aria-hidden="true"
            className="gsm-pill-sans pointer-events-none absolute left-[28%] top-[14.5%] text-[68px] font-bold leading-[0.8] tracking-[-0.04em] sm:text-[118px]"
            style={{
              color: 'var(--cobalt-hi)',
              transition: 'color 700ms cubic-bezier(0.45, 0, 0.2, 1)',
            }}
          >
            {activePhone.brand.charAt(0).toUpperCase()}
          </p>
          <div className="absolute bottom-[8.5%] left-[14%] right-[36%]">
            <p
              className="text-[11px] font-medium sm:text-[13px]"
              style={{ color: 'color-mix(in srgb, var(--on) 62%, transparent)' }}
            >
              Price
            </p>
            <p className="font-mono text-[15px] font-semibold tracking-[0.005em] tabular-nums sm:text-[21px]">
              {formatInr(activePhone.priceInr)}
            </p>
          </div>
        </div>

        {/* Open Panel Header + Giant Brand Initial Watermark */}
        <div
          ref={openPanelInnerRef}
          className={`pointer-events-none absolute inset-0 z-[2] ${configOpen ? 'block' : 'hidden'}`}
        >
          {/* Open Panel Model Name */}
          <div
            className="absolute left-6 top-6 right-28 transition-all duration-500 sm:left-[70px] sm:top-[64px]"
            style={{
              opacity: configOpen ? 1 : 0,
              transform: configOpen ? 'translate3d(0,0,0)' : 'translate3d(0,16px,0)',
              transitionDelay: '160ms',
            }}
          >
            <p className="truncate text-[26px] font-light tracking-[-0.02em] sm:text-[46px]">
              {activePhone.name}
            </p>
            <p
              className="mt-1 flex items-center gap-1.5 text-xs font-medium"
              style={{ color: 'color-mix(in srgb, var(--on) 72%, transparent)' }}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {activePhone.condition} · {ownershipText}
              </span>
            </p>
          </div>

          {/* Open Watermark Behind Center Phone */}
          <div
            ref={openWatermarkRef}
            aria-hidden="true"
            className="gsm-pill-sans pointer-events-none absolute left-4 top-[108px] text-[170px] font-bold leading-[0.8] tracking-[-0.04em] sm:left-[64px] sm:top-[160px] sm:text-[310px]"
            style={{ color: 'color-mix(in srgb, var(--on) 10%, transparent)' }}
          >
            {activePhone.brand.charAt(0).toUpperCase()}
          </div>

          {/* Open Bottom-Left / Mobile Top-Right Price */}
          <div
            className="absolute right-20 top-6 text-right transition-all duration-500 sm:bottom-[58px] sm:left-[70px] sm:right-auto sm:top-auto sm:text-left"
            style={{
              opacity: configOpen ? 1 : 0,
              transform: configOpen ? 'translate3d(0,0,0)' : 'translate3d(0,16px,0)',
              transitionDelay: '220ms',
            }}
          >
            <p
              className="text-[11px] font-medium sm:text-[18px]"
              style={{ color: 'color-mix(in srgb, var(--on) 62%, transparent)' }}
            >
              Price
            </p>
            <p className="font-mono text-[20px] font-semibold tabular-nums sm:text-[36px]">
              {formatInr(activePhone.priceInr)}
            </p>
          </div>
        </div>

        {/* "+" Add-to-Bag Spring Button (z 5 inside pill) */}
        <button
          ref={plusBtnRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePlusBagClick(activePhone, e.currentTarget);
          }}
          aria-label={
            !isAvailable
              ? `Inspect ${activePhone.name} (${activePhone.status})`
              : isInCart
                ? `Open bag (${activePhone.name} added)`
                : `Add ${activePhone.name} to bag`
          }
          title={
            !isAvailable
              ? `${activePhone.status} — inspect`
              : isInCart
                ? 'In bag · View cart'
                : 'Add to bag'
          }
          className={`gsm-pill-plus absolute z-[6] flex items-center justify-center rounded-full text-white shadow-md ${
            configOpen
              ? 'right-4 top-5 h-11 w-11 sm:bottom-[54px] sm:left-[268px] sm:right-auto sm:top-auto sm:h-16 sm:w-16'
              : 'bottom-[7.5%] right-[12%] h-9 w-9 sm:bottom-[8.5%] sm:right-[13%] sm:h-11 sm:w-11'
          }`}
          style={{
            backgroundColor: 'var(--plus)',
          }}
        >
          {isInCart ? (
            <ShieldCheck className="h-5 w-5 stroke-[1.8]" aria-hidden="true" />
          ) : (
            <Plus className="h-5 w-5 stroke-[1.6] sm:h-6 sm:w-6" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Horizontal Phone Row (z 4 active, z 2 sides — renders real GetSetMobiles unit/reference photos) */}
      <div className="pointer-events-none absolute inset-0 z-[4]">
        {featured.map((phone, idx) => {
          const isActive = idx === safeIndex;
          const activeSide: 'front' | 'back' = isActive ? previewSide : 'front';
          const photoSlot = resolveShowcasePhotoSlot(phone, activeSide);
          return (
            <div
              key={phone.id}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              onClick={() => {
                if (suppressNextClickRef.current || configOpen) return;
                if (isActive) {
                  openConfigurator();
                } else {
                  let delta = idx - safeIndex;
                  if (delta > count / 2) delta -= count;
                  if (delta < -count / 2) delta += count;
                  switchByDir(delta >= 0 ? 1 : -1);
                }
              }}
              className="absolute left-0 top-0 flex cursor-pointer items-center justify-center"
            >
              <div className="relative flex h-full w-full flex-col items-center justify-end pb-1">
                {photoSlot ? (
                  <div className="flex h-[90%] w-[88%] flex-col items-center justify-center p-1">
                    <PhoneSlotImage
                      phoneName={phone.name}
                      slot={photoSlot}
                      sideLabel={photoSlot.side}
                      className="h-[88%] w-full rounded-[1.4rem] object-contain shadow-xl"
                    />
                    <span className="mt-1.5 truncate rounded-full bg-[var(--gsm-surface-solid)]/90 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--gsm-ink)]">
                      {photoSlot.kind === 'unit' ? 'Actual unit photo' : 'Reference image'}
                    </span>
                  </div>
                ) : (
                  <div className="flex h-[84%] w-[82%] flex-col items-center justify-center gap-1.5 rounded-[1.4rem] bg-[var(--gsm-surface-solid)] p-3 text-center text-[var(--gsm-ink)] shadow-xl">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--gsm-ink-muted)]">
                      {phone.brand}
                    </p>
                    <p className="text-xs font-bold leading-tight">{phone.name}</p>
                    <p className="text-[11px] font-semibold text-[var(--gsm-accent-text)]">
                      Photo coming soon
                    </p>
                    <span className="font-mono text-[11px] font-semibold text-[var(--gsm-ink)]">
                      {formatInr(phone.priceInr)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Closed Lower-Right Controls: "02 / 05" Counter & Two Round Arrows (z 6) */}
      <div
        ref={controlsWrapRef}
        className="absolute bottom-5 right-5 z-[6] flex items-center gap-3 sm:bottom-[64px] sm:right-[max(28px,4.8vw)] sm:gap-3.5"
        style={{ pointerEvents: configOpen ? 'none' : 'auto' }}
      >
        <p className="mr-2 font-mono text-[12px] font-semibold tabular-nums sm:mr-3 sm:text-[14px]">
          <span>{counterNum}</span>{' '}
          <span className="opacity-55">/ {totalNum}</span>
        </p>
        <button
          type="button"
          aria-label="Previous mobile"
          onClick={() => switchByDir(-1)}
          className="gsm-glass-control inline-flex h-11 w-11 items-center justify-center rounded-full sm:h-[40px] sm:w-[40px]"
        >
          <ArrowLeft className="h-4 w-4 stroke-[1.7]" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Next mobile"
          onClick={() => switchByDir(1)}
          className="gsm-glass-control inline-flex h-11 w-11 items-center justify-center rounded-full sm:h-[40px] sm:w-[40px]"
        >
          <ArrowRight className="h-4 w-4 stroke-[1.7]" aria-hidden="true" />
        </button>
      </div>

      {/* Open Configurator Right Column / Mobile Bottom Sheet */}
      {configOpen && (
        <div
          ref={rightColRef}
          role="region"
          aria-label={`Inspect ${activePhone.name}`}
          className="absolute inset-x-4 bottom-3 top-[396px] z-[7] flex flex-col justify-start overflow-y-auto px-1 py-2 sm:inset-y-0 sm:left-[clamp(370px,46vw,640px)] sm:right-[max(28px,4.5vw)] sm:justify-center sm:overflow-visible"
        >
          <div className="mx-auto w-full max-w-[600px] space-y-4 sm:space-y-5">
            {/* Back button (stagger 1) */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 transition-all duration-500"
              style={{ transitionDelay: '40ms' }}
            >
              <button
                ref={backBtnRef}
                type="button"
                onClick={closeConfigurator}
                className="gsm-btn gsm-btn-outline min-h-[40px] rounded-full px-4 text-xs sm:min-h-[42px] sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>

              <button
                type="button"
                onClick={() => onViewDetails(activePhone.id)}
                className="text-sm font-semibold text-[var(--gsm-accent-text)] underline underline-offset-4 hover:opacity-85"
              >
                Open full listing →
              </button>
            </div>

            {/* Heading: "Inspect / the phone" */}
            <div>
              <h2 className="gsm-pill-sans text-[34px] font-bold leading-[0.98] tracking-[-0.012em] text-[var(--gsm-ink)] sm:text-[60px]">
                Inspect
                <br />
                <span
                  className="gsm-pill-serif font-normal tracking-[-0.025em]"
                  style={{ fontSize: '1.15em' }}
                >
                  the phone
                </span>
              </h2>
            </div>

            {/* 4 Option Tabs */}
            <div role="tablist" aria-label="Phone inspection sections" className="grid grid-cols-4 gap-2.5 sm:max-w-[460px] sm:gap-4">
              {tabMeta.map((tab) => {
                const selected = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-label={tab.label}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSelectedTileIdx(0);
                    }}
                    className="flex h-[58px] items-center justify-center rounded-[14px] border p-3 transition-all hover:border-[var(--gsm-border-strong)] active:scale-95 sm:h-[78px] sm:p-5"
                    style={{
                      backgroundColor: selected ? 'var(--gsm-accent)' : 'var(--gsm-surface-solid)',
                      borderColor: selected ? 'var(--gsm-accent)' : 'var(--gsm-border)',
                      color: selected ? '#FFFFFF' : 'var(--gsm-ink)',
                    }}
                  >
                    <div className="h-7 w-7 sm:h-9 sm:w-9">
                      <TabLineIcon id={tab.id} />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Option Section Label */}
            <p className="gsm-pill-sans text-base font-bold text-[var(--gsm-ink)] sm:text-[20px]">
              {activeTabObj.label}
            </p>

            {/* 4 Option Tiles */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
              {activeTabObj.tiles.map((tile, idx) => {
                const selected = idx === selectedTileIdx;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      setSelectedTileIdx(idx);
                      if (tile.side) setPreviewSide(tile.side);
                      if (tile.onSelect) tile.onSelect();
                    }}
                    className="gsm-spec-tile flex min-h-[100px] flex-col items-center justify-between rounded-[14px] border px-2.5 pb-3 pt-4 text-center sm:min-h-[136px]"
                    style={{
                      backgroundColor: selected ? 'var(--gsm-accent-soft)' : 'var(--gsm-surface-solid)',
                      borderColor: selected ? 'var(--gsm-border-strong)' : 'var(--gsm-border)',
                      color: 'var(--gsm-ink)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-10 w-10 rounded-full border border-white/40 shadow-xs sm:h-12 sm:w-12"
                      style={{ backgroundColor: tile.swatchHex || palette.panel }}
                    />
                    <span className="mt-2 space-y-0.5">
                      <span className="block text-xs font-bold leading-tight sm:text-[13px]">
                        {tile.title}
                      </span>
                      <span className="block text-[10px] leading-tight text-[var(--gsm-ink-muted)] sm:text-[11px]">
                        {tile.sub}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Quick Bag Notification Toast */}
      {undoPhone && (
        <div
          role="status"
          aria-live="polite"
          className="gsm-solid-panel fixed right-4 top-20 z-50 flex items-center gap-3 rounded-2xl border px-4 py-3 text-[var(--gsm-ink)]"
        >
          <div className="text-xs">
            <p className="font-bold">Added {undoPhone.name}</p>
            <p className="text-[var(--gsm-ink-muted)]">Bag ({cart.length})</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setUndoPhone(null);
              if (onOpenFullCart) onOpenFullCart();
              else onViewDetails(undoPhone.id);
            }}
            className="gsm-btn gsm-btn-primary min-h-[36px] rounded-full px-3 py-1 text-xs"
          >
            View bag
          </button>
        </div>
      )}
    </section>
  );
}
