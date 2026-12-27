import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import {
  PHOTO_SIDES,
  type PhoneItem,
  type PhonePhotoSlot,
  type PhotoSide,
} from '../types/navigation';

export const PHONE_ANGLES = PHOTO_SIDES.map((s) => s.label);

export function toPhonePhotoSlug(phoneName: string): string {
  return (
    phoneName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'phone'
  );
}

export function getMissingPhotoSides(phone: PhoneItem): {
  side: PhotoSide;
  label: string;
  filename: string;
}[] {
  const slug = toPhonePhotoSlug(phone.name);
  const { bySide } = resolvePhoneGallery(phone);
  return PHOTO_SIDES.filter((s) => !bySide[s.id]?.url).map((s) => ({
    side: s.id,
    label: s.label,
    filename: `${slug}-${s.id}.jpg`,
  }));
}

export function getMissingPhotoFilesLabel(
  phone: PhoneItem,
  sidesOnly: PhotoSide[] = ['front', 'back'],
): string {
  const missing = getMissingPhotoSides(phone);
  const targeted = missing.filter((m) => sidesOnly.includes(m.side));
  const list = targeted.length > 0 ? targeted : missing;
  if (list.length === 0) return '';
  return `Need: ${list.map((m) => m.filename).join(', ')}`;
}

/**
 * Resolves the photo slots for a phone strictly in trust order:
 * 1) Seller actual unit photos come FIRST.
 * 2) Model reference images follow and are explicitly labelled "Reference image".
 * Never fabricates or copies a photo for a missing side.
 */
export function resolvePhoneGallery(phone: PhoneItem): {
  unitSlots: PhonePhotoSlot[];
  referenceSlots: PhonePhotoSlot[];
  allAvailableSlots: PhonePhotoSlot[];
  bySide: Record<PhotoSide, PhonePhotoSlot | null>;
} {
  const unitSlots = [...(phone.unitPhotos ?? [])];
  const referenceSlots = [...(phone.referencePhotos ?? [])];

  if (unitSlots.length === 0 && referenceSlots.length === 0) {
    if (phone.frontPhotoUrl) {
      referenceSlots.push({
        side: 'front',
        url: phone.frontPhotoUrl,
        kind: 'reference',
        caption: 'Reference image — actual unit photo pending',
      });
    }
    if (phone.backPhotoUrl) {
      referenceSlots.push({
        side: 'back',
        url: phone.backPhotoUrl,
        kind: 'reference',
        caption: 'Reference image — actual unit photo pending',
      });
    }
  }

  const bySide: Record<PhotoSide, PhonePhotoSlot | null> = {
    front: null,
    back: null,
    left: null,
    right: null,
    top: null,
    bottom: null,
  };

  for (const s of PHOTO_SIDES) {
    const unitMatch = unitSlots.find((p) => p.side === s.id);
    const refMatch = referenceSlots.find((p) => p.side === s.id);
    bySide[s.id] = unitMatch ?? refMatch ?? null;
  }

  const allAvailableSlots = [...unitSlots, ...referenceSlots].filter((s) => Boolean(s.url));

  return { unitSlots, referenceSlots, allAvailableSlots, bySide };
}

export function resolveShowcasePhotoSlot(
  phone: PhoneItem,
  preferredSide: 'front' | 'back' = 'front',
): PhonePhotoSlot | null {
  const { bySide, allAvailableSlots } = resolvePhoneGallery(phone);
  const otherSide: 'front' | 'back' = preferredSide === 'front' ? 'back' : 'front';
  return bySide[preferredSide] ?? bySide[otherSide] ?? allAvailableSlots[0] ?? null;
}

interface PhoneSlotImageProps {
  phoneName: string;
  slot: PhonePhotoSlot | null;
  sideLabel: string;
  className?: string;
  missingFilename?: string;
  compactFallback?: boolean;
}

export function PhoneSlotImage({
  phoneName,
  slot,
  sideLabel,
  className = 'h-36 w-auto',
  compactFallback = false,
}: PhoneSlotImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!slot || !slot.url || failedSrc === slot.url) {
    return (
      <div
        role="img"
        aria-label={`${phoneName} ${sideLabel} photo coming soon`}
        className={`flex flex-col items-center justify-center gap-1 rounded-[1.2rem] bg-[var(--gsm-surface-muted)] px-2 py-3 text-center text-[var(--gsm-ink-muted)] ${className}`}
      >
        <ImageOff className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
        <span className="text-[11px] font-semibold leading-tight">
          Photo not available
        </span>
        {!compactFallback && (
          <span className="max-w-[220px] text-[10px] leading-tight opacity-85">
            Photo coming soon
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={slot.url}
      alt={`${phoneName} ${sideLabel} view (${slot.kind === 'unit' ? 'actual unit photo' : 'Reference image'})`}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(slot.url)}
      className={`select-none rounded-[1.15rem] object-contain shadow-md ${className}`}
    />
  );
}

interface PhoneVisualProps {
  phone: PhoneItem;
  angleIndex?: number;
  className?: string;
}

export function PhoneVisual({
  phone,
  angleIndex = 0,
  className = 'h-36 w-auto',
}: PhoneVisualProps) {
  const safeIndex =
    ((angleIndex % PHOTO_SIDES.length) + PHOTO_SIDES.length) % PHOTO_SIDES.length;
  const side = PHOTO_SIDES[safeIndex];
  const { bySide } = resolvePhoneGallery(phone);
  return (
    <PhoneSlotImage
      phoneName={phone.name}
      slot={bySide[side.id]}
      sideLabel={side.label}
      className={className}
    />
  );
}

interface PhoneDuoProps {
  phone: PhoneItem;
  size?: 'sm' | 'md' | 'lg';
  frontOverrideUrl?: string;
  backOverrideUrl?: string;
}

export function PhoneDuo({ phone, size = 'md', frontOverrideUrl, backOverrideUrl }: PhoneDuoProps) {
  const { allAvailableSlots } = resolvePhoneGallery(phone);
  const displaySlots: PhonePhotoSlot[] = [];

  if (frontOverrideUrl) {
    displaySlots.push({
      side: 'front',
      url: frontOverrideUrl,
      kind: 'reference',
      caption: `${phone.name} finish`,
    });
  }
  if (backOverrideUrl && backOverrideUrl !== frontOverrideUrl) {
    displaySlots.push({
      side: 'back',
      url: backOverrideUrl,
      kind: 'reference',
      caption: `${phone.name} finish`,
    });
  }

  if (displaySlots.length === 0) {
    for (const s of allAvailableSlots) {
      if (!displaySlots.some((existing) => existing.url === s.url)) {
        displaySlots.push(s);
      }
      if (displaySlots.length >= 2) break;
    }
  }

  const singleClass =
    size === 'lg'
      ? 'h-48 sm:h-56 w-auto max-w-[240px]'
      : size === 'sm'
        ? 'h-28 w-auto max-w-[120px]'
        : 'h-36 sm:h-40 w-auto max-w-[175px]';
  const pairClass =
    size === 'lg'
      ? 'h-44 sm:h-52 w-auto max-w-[140px]'
      : size === 'sm'
        ? 'h-24 w-auto max-w-[78px]'
        : 'h-32 sm:h-36 w-auto max-w-[104px]';

  if (displaySlots.length === 0) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 rounded-[1.25rem] bg-[var(--gsm-surface-muted)] px-3 py-4 text-center text-[var(--gsm-ink-muted)] ${
          size === 'lg' ? 'h-44 w-full max-w-[280px]' : size === 'sm' ? 'h-28 w-full max-w-[200px]' : 'h-36 w-full'
        }`}
      >
        <ImageOff className="h-5 w-5 shrink-0 opacity-75" aria-hidden="true" />
        <span className="text-xs font-semibold">Photo coming soon</span>
      </div>
    );
  }

  if (displaySlots.length === 1) {
    const only = displaySlots[0];
    return (
      <div className="flex w-full items-center justify-center py-1 transition-transform duration-200 group-hover:-translate-y-0.5">
        <PhoneSlotImage
          phoneName={phone.name}
          slot={only}
          sideLabel={only.side}
          className={singleClass}
          compactFallback
        />
      </div>
    );
  }

  return (
    <div className="flex items-end justify-center gap-2.5 py-1">
      {displaySlots.map((slot) => (
        <div
          key={`${slot.kind}-${slot.side}-${slot.url.slice(-16)}`}
          className="flex items-center justify-center transition-transform duration-200 group-hover:-translate-y-0.5"
        >
          <PhoneSlotImage
            phoneName={phone.name}
            slot={slot}
            sideLabel={slot.side}
            className={pairClass}
            compactFallback
          />
        </div>
      ))}
    </div>
  );
}
