interface PhoneMarkProps {
  className?: string;
  frameClassName?: string;
  detailClassName?: string;
  accentClassName?: string;
}

export function PhoneLogoMark({
  className = 'h-7 w-5 shrink-0',
  frameClassName = 'stroke-[#ff8a1f]',
  detailClassName = 'stroke-[#f7ecd5]',
  accentClassName = 'fill-[#d6456b]',
}: PhoneMarkProps) {
  return (
    <svg viewBox="0 0 24 36" fill="none" aria-hidden="true" className={className}>
      <rect
        x="2"
        y="2"
        width="20"
        height="32"
        rx="5"
        strokeWidth="3"
        className={frameClassName}
      />
      <path
        d="M9 7h6M9 29h6"
        strokeWidth="2.5"
        strokeLinecap="round"
        className={detailClassName}
      />
      <path d="M6 23l12-10v10H6z" className={accentClassName} />
    </svg>
  );
}

interface BrandLogoProps {
  surface?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  hideMark?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'text-base',
  md: 'text-lg sm:text-xl',
  lg: 'text-3xl sm:text-5xl',
};

const MARK_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-5 w-3.5',
  md: 'h-6 w-4',
  lg: 'h-11 w-7 sm:h-14 sm:w-9',
};

export function BrandLogo({
  surface = 'dark',
  size = 'md',
  hideMark = false,
}: BrandLogoProps) {
  const isDark = surface === 'dark';

  return (
    <span
      className={`font-display inline-flex shrink-0 items-center whitespace-nowrap font-extrabold tracking-tight ${SIZE_CLASSES[size]}`}
      aria-label="GetSetMobiles"
    >
      <span className={isDark ? 'text-[#ff8a1f]' : 'text-[#b83c08]'}>Get</span>
      <span className={isDark ? 'text-[#f7ecd5]' : 'text-[#4a3520]'}>Set</span>
      <span className={isDark ? 'text-[#e0567a]' : 'text-[#9d174d]'}>Mobiles</span>
      {!hideMark && (
        <PhoneLogoMark
          className={`ml-1.5 shrink-0 ${MARK_CLASSES[size]}`}
          frameClassName={isDark ? 'stroke-[#ff8a1f]' : 'stroke-[#b83c08]'}
          detailClassName={isDark ? 'stroke-[#f7ecd5]' : 'stroke-[#4a3520]'}
          accentClassName={isDark ? 'fill-[#d6456b]' : 'fill-[#9d174d]'}
        />
      )}
    </span>
  );
}
