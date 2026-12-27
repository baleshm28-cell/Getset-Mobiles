/**
 * Compositor-only "fly to cart" arc animation matching the Stride motion template.
 * Uses fixed clone layers with transform/opacity keyframes and safely skips under
 * prefers-reduced-motion.
 */
export function flyElementToTarget(params: {
  sourceEl: HTMLElement | null;
  targetSelector: string;
  accentHex?: string;
  label?: string;
  imageUrl?: string;
  delayMs?: number;
  onLand?: () => void;
}): void {
  const {
    sourceEl,
    targetSelector,
    accentHex = '#3A5EB8',
    label = 'Phone',
    imageUrl,
    delayMs = 0,
    onLand,
  } = params;

  if (
    typeof window === 'undefined' ||
    !sourceEl ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    onLand?.();
    return;
  }

  const targetEl = document.querySelector<HTMLElement>(targetSelector);
  if (!targetEl) {
    onLand?.();
    return;
  }

  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = targetEl.getBoundingClientRect();
  if (srcRect.width < 4 || srcRect.height < 4 || dstRect.width < 4) {
    onLand?.();
    return;
  }

  const srcCx = srcRect.left + srcRect.width / 2;
  const srcCy = srcRect.top + srcRect.height / 2;
  const dstCx = dstRect.left + dstRect.width / 2;
  const dstCy = dstRect.top + dstRect.height / 2;
  const dx = dstCx - srcCx;
  const dy = dstCy - srcCy;
  const lift = Math.max(96, Math.min(160, 0.35 * Math.abs(dy) + 80));

  const ghost = document.createElement('div');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.position = 'fixed';
  ghost.style.left = `${srcRect.left}px`;
  ghost.style.top = `${srcRect.top}px`;
  ghost.style.width = `${srcRect.width}px`;
  ghost.style.height = `${srcRect.height}px`;
  ghost.style.zIndex = '90';
  ghost.style.pointerEvents = 'none';
  ghost.style.transformOrigin = 'center center';
  ghost.style.overflow = 'hidden';

  if (imageUrl) {
    ghost.style.borderRadius = '22px';
    ghost.style.filter = 'drop-shadow(0 18px 28px rgba(14,20,38,0.28))';
    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = '';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'contain';
    ghost.appendChild(img);
  } else {
    ghost.style.borderRadius = '18px';
    ghost.style.border = `2px solid ${accentHex}`;
    ghost.style.background = `radial-gradient(circle at 30% 25%, #ffffff 0%, ${accentHex} 95%)`;
    ghost.style.boxShadow = '0 10px 18px rgba(14, 20, 38, 0.25)';
    ghost.style.display = 'flex';
    ghost.style.alignItems = 'center';
    ghost.style.justifyContent = 'center';
    ghost.style.color = '#0E1426';
    ghost.style.fontWeight = '700';
    ghost.style.fontSize = '11px';
    ghost.style.textAlign = 'center';
    ghost.style.padding = '6px';
    ghost.textContent = label.slice(0, 22);
  }

  document.body.appendChild(ghost);

  const inOut3 = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const in2 = (t: number) => t * t * (1.25 - 0.25 * t);
  const duration = 850;
  const startAt = performance.now() + delayMs;
  let cancelled = false;

  const finish = () => {
    if (cancelled) return;
    cancelled = true;
    ghost.remove();
    try {
      targetEl.animate(
        [
          { transform: 'scale(1, 1)' },
          { transform: 'scale(0.8, 1.15)', offset: 0.35 },
          { transform: 'scale(1.15, 0.9)', offset: 0.7 },
          { transform: 'scale(1, 1)' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' },
      );
    } catch {
      // Ignore if WAAPI is unavailable
    }
    onLand?.();
  };

  const step = (now: number) => {
    if (cancelled) return;
    if (now < startAt) {
      requestAnimationFrame(step);
      return;
    }
    const rawT = Math.min(1, (now - startAt) / duration);
    const e = inOut3(rawT);
    const arcY = -Math.sin(Math.PI * e) * lift;
    const tx = dx * e;
    const ty = dy * e + arcY;
    const scale = 1 + (0.06 - 1) * in2(e);
    const opacity = rawT > 0.85 ? Math.max(0, 1 - (rawT - 0.85) / 0.15) : 1;

    ghost.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    ghost.style.opacity = opacity.toFixed(3);

    if (rawT < 1) {
      requestAnimationFrame(step);
    } else {
      finish();
    }
  };

  requestAnimationFrame(step);
}
