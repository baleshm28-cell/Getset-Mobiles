import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import type { PhoneItem } from '../types/navigation';
import { PhoneDuo } from './PhoneVisual';

interface HeroCarouselProps {
  phones: PhoneItem[];
  onViewPhone: (phoneId: number) => void;
}

const SLIDE_GRADIENTS = [
  'from-[#0f2966] via-[#1c3d8c] to-[#111827]',
  'from-[#3d0c35] via-[#6d1f4b] to-[#1f0b18]',
  'from-[#0a362e] via-[#0f5e53] to-[#101c1a]',
  'from-[#471a09] via-[#7c2d12] to-[#1c0f0a]',
  'from-[#1e1b4b] via-[#3730a3] to-[#0f172a]',
];

export function HeroCarousel({ phones, onViewPhone }: HeroCarouselProps) {
  const slides = useMemo(() => {
    const newest = [...phones].sort((a, b) => (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id);
    const sold = newest.filter((p) => p.status === 'Sold').slice(0, 2);
    const active = newest.filter((p) => p.status !== 'Sold').slice(0, 3);
    return [...active.slice(0, 2), ...sold, ...active.slice(2)].slice(0, 5);
  }, [phones]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const dragStartX = useRef<number | null>(null);
  const movedRef = useRef(false);

  const count = slides.length;

  useEffect(() => {
    if (paused || count <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  if (count === 0) return null;

  const currentIndex = index % count;

  const go = (delta: number) => {
    setIndex((prev) => (prev + delta + count) % count);
  };

  return (
    <section
      aria-label="Latest and recently sold phones"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onPointerDown={(e) => {
        dragStartX.current = e.clientX;
        movedRef.current = false;
      }}
      onPointerUp={(e) => {
        if (dragStartX.current === null) return;
        const delta = e.clientX - dragStartX.current;
        if (Math.abs(delta) > 40) {
          movedRef.current = true;
          go(delta < 0 ? 1 : -1);
        }
        dragStartX.current = null;
      }}
      className="relative overflow-hidden rounded-2xl border border-[var(--gsm-border)] shadow-lg touch-pan-y select-none"
    >
      <div
        className="flex transition-transform duration-500 ease-out"
        style={{ transform: `translate3d(-${currentIndex * 100}%, 0, 0)` }}
      >
        {slides.map((phone, i) => {
          const statusLine =
            phone.status === 'Sold'
              ? 'Recently sold · Sample'
              : phone.status === 'Reserved'
                ? 'Reserved · Sample'
                : 'Just in · Sample';
          return (
            <div
              key={phone.id}
              aria-hidden={i !== currentIndex}
              className={`group grid min-h-[290px] w-full shrink-0 grid-cols-1 items-center gap-6 bg-gradient-to-br ${SLIDE_GRADIENTS[i % SLIDE_GRADIENTS.length]} px-12 py-8 text-white sm:grid-cols-[1.15fr_1fr] sm:px-16 md:min-h-[320px]`}
            >
              <div className="text-center sm:text-left">
                <p className="text-xs font-semibold text-amber-200">{statusLine}</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-4xl">
                  {phone.name}
                </h2>
                <p className="mt-2 text-sm text-white/85">
                  {phone.ramGb !== undefined ? `${phone.ramGb} GB RAM` : 'RAM: Not provided'} ·{' '}
                  {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Storage: Not provided'} ·{' '}
                  {phone.condition}
                </p>
                <p className="font-mono mt-3 text-2xl font-bold tabular-nums text-[#ffc857]">
                  {formatInr(phone.priceInr)}
                </p>
                <div className="mt-5 flex justify-center sm:justify-start">
                  <button
                    type="button"
                    tabIndex={i === currentIndex ? 0 : -1}
                    onClick={() => {
                      if (!movedRef.current) onViewPhone(phone.id);
                    }}
                    className="gsm-btn gsm-btn-secondary"
                  >
                    View details
                  </button>
                </div>
              </div>

              <div
                onClick={() => {
                  if (!movedRef.current) onViewPhone(phone.id);
                }}
                className="flex cursor-pointer justify-center"
              >
                <PhoneDuo phone={phone} size="lg" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Prev / Next arrows */}
      <button
        type="button"
        onClick={() => go(-1)}
        aria-label="Previous featured phone"
        className="absolute left-2.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#111827] shadow-md transition-transform hover:scale-105 active:scale-95"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => go(1)}
        aria-label="Next featured phone"
        className="absolute right-2.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#111827] shadow-md transition-transform hover:scale-105 active:scale-95"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Pagination dots */}
      <div
        className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2"
        role="tablist"
        aria-label="Choose featured slide"
      >
        {slides.map((phone, i) => {
          const active = i === currentIndex;
          return (
            <button
              key={phone.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`Show slide ${i + 1}: ${phone.name}`}
              onClick={() => setIndex(i)}
              className={`h-2.5 rounded-full transition-all duration-200 ${
                active ? 'w-7 bg-[#ffc857]' : 'w-2.5 bg-white/55 hover:bg-white/80'
              }`}
            />
          );
        })}
      </div>
    </section>
  );
}
