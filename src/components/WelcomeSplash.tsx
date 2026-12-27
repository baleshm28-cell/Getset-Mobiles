import { useEffect, useState } from 'react';

interface WelcomeSplashProps {
  onComplete: () => void;
}

type SplashStage =
  | 'words-1'
  | 'words-2'
  | 'words-3'
  | 'joined'
  | 'phone'
  | 'gsm'
  | 'zoom'
  | 'done';

export function WelcomeSplash({ onComplete }: WelcomeSplashProps) {
  const [stage, setStage] = useState<SplashStage>('words-1');
  const [reducedFadeOut, setReducedFadeOut] = useState(false);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reducedMotion) {
      const fadeTimer = window.setTimeout(() => setReducedFadeOut(true), 420);
      const doneTimer = window.setTimeout(() => {
        setStage('done');
        onComplete();
      }, 900);
      return () => {
        window.clearTimeout(fadeTimer);
        window.clearTimeout(doneTimer);
      };
    }

    // ~4-second smooth sequence:
    // a) "Get", "Set", "Mobiles" pop up one by one & join as "GetSetMobiles" (0–1150ms)
    // b) Phone frame appears (1150–1650ms)
    // c) "GSM" appears inside screen with navy-to-light fire trail flowing right (1650–2650ms)
    // d) Phone turns horizontal and zooms until screen fills display (2650–4000ms)
    const timers = [
      window.setTimeout(() => setStage('words-2'), 280),
      window.setTimeout(() => setStage('words-3'), 560),
      window.setTimeout(() => setStage('joined'), 880),
      window.setTimeout(() => setStage('phone'), 1180),
      window.setTimeout(() => setStage('gsm'), 1660),
      window.setTimeout(() => setStage('zoom'), 2650),
      window.setTimeout(() => {
        setStage('done');
        onComplete();
      }, 4000),
    ];

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [onComplete, reducedMotion]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setStage('done');
        onComplete();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onComplete]);

  if (stage === 'done') {
    return null;
  }

  const showWord2 = stage !== 'words-1';
  const showWord3 = stage !== 'words-1' && stage !== 'words-2';
  const isJoined =
    stage === 'joined' || stage === 'phone' || stage === 'gsm' || stage === 'zoom';
  const showPhone = stage === 'phone' || stage === 'gsm' || stage === 'zoom';
  const showGsm = stage === 'gsm' || stage === 'zoom';
  const isZooming = stage === 'zoom';

  if (reducedMotion) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label="Skip welcome animation"
        onClick={() => {
          setStage('done');
          onComplete();
        }}
        style={{ backgroundImage: 'var(--gsm-bg-gradient)' }}
        className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center px-6 text-center text-[var(--gsm-ink)] transition-opacity duration-500 ${
          reducedFadeOut ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <p className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl">
          GetSetMobiles
        </p>
        <p className="mt-2 text-base font-medium text-[var(--gsm-accent-text)]">
          GSM · Verified Pre-Owned Smartphones
        </p>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Tap anywhere to skip welcome animation"
      onClick={() => {
        setStage('done');
        onComplete();
      }}
      style={{ backgroundImage: 'var(--gsm-bg-gradient)' }}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden px-4 text-center text-[var(--gsm-ink)]"
    >
      {/* a) "Get", "Set", "Mobiles" pop up sequentially from below and join as "GetSetMobiles" */}
      <div
        className={`flex items-baseline justify-center font-display text-3xl font-extrabold tracking-tight transition-all duration-300 sm:text-5xl ${
          isJoined ? 'gap-0' : 'gap-2.5 sm:gap-3.5'
        } ${isZooming ? 'opacity-0 -translate-y-4' : 'opacity-100'}`}
      >
        <span className="gsm-splash-word-pop inline-block text-[var(--gsm-ink)]">Get</span>
        {showWord2 && (
          <span className="gsm-splash-word-pop inline-block text-[var(--gsm-accent)]">
            Set
          </span>
        )}
        {showWord3 && (
          <span className="gsm-splash-word-pop inline-block text-[var(--gsm-ink)]">
            Mobiles
          </span>
        )}
      </div>

      {/* b) Phone frame appears after the name; c) GSM + navy-to-light fire trail; d) Horizontal turn + zoom */}
      <div className="mt-7 flex h-44 items-center justify-center sm:h-52">
        {showPhone && (
          <div
            aria-hidden="true"
            className={`relative flex h-40 w-24 items-center justify-center rounded-[1.85rem] border-[3px] border-[var(--gsm-border-strong)] bg-[#0b1026] p-2 shadow-2xl sm:h-48 sm:w-28 ${
              isZooming ? 'gsm-splash-turn-zoom' : 'gsm-splash-phone-frame'
            }`}
          >
            {/* Speaker / camera notch */}
            <div className="absolute top-2 h-1.5 w-7 rounded-full bg-slate-700" />

            {/* Phone Screen */}
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[1.35rem]"
              style={{
                background:
                  'linear-gradient(135deg, #090d24 0%, #172554 45%, #3b82f6 82%, #e0f2fe 100%)',
              }}
            >
              {/* Navy blue to light fire-like trail flowing rightward */}
              {showGsm && (
                <div
                  className="gsm-splash-fire-trail pointer-events-none absolute inset-y-4 left-0 w-[130%] rounded-full blur-[6px]"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(15,23,42,0.15) 0%, rgba(30,58,138,0.85) 28%, rgba(56,189,248,0.92) 66%, rgba(248,250,252,0.98) 100%)',
                  }}
                />
              )}

              {/* "GSM" kept upright & unmistakably crisp even while frame turns horizontal and zooms */}
              {showGsm && (
                <span
                  className={`gsm-splash-gsm-text relative z-10 font-display text-xl font-black tracking-wider text-white drop-shadow-[0_2px_10px_rgba(15,23,42,0.95)] transition-transform duration-500 sm:text-2xl ${
                    isZooming ? '-rotate-90 scale-110' : 'rotate-0'
                  }`}
                >
                  GSM
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <span
        className={`mt-6 text-sm font-medium text-[var(--gsm-ink-muted)] transition-opacity duration-300 ${
          isZooming ? 'opacity-0' : 'opacity-90'
        }`}
      >
        Tap anywhere to skip
      </span>
    </div>
  );
}
