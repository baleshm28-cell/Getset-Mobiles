import type { CatalogFilters, PhoneItem, SampleOrderTrack } from '../types/navigation';
import { LICENSED_PHONE_MEDIA } from './phoneMediaLicense';

/**
 * Sample catalog data for browsing preview.
 * - Only verified CC-licensed local model photographs (/public/assets/phones/) are included and marked "Reference image".
 * - Zero GSMArena / Flipkart / Amazon / unverified third-party photos.
 * - Missing angles & unphotographed models honestly display "Photo not available".
 * - Any specification not confirmed for a listing is omitted so the UI shows "Not provided" (zero guessing).
 */
const PIXEL_7A_MEDIA = LICENSED_PHONE_MEDIA['google-pixel-7a'];
const GALAXY_S22_MEDIA = LICENSED_PHONE_MEDIA['samsung-galaxy-s22'];
const IPHONE_13_MEDIA = LICENSED_PHONE_MEDIA['apple-iphone-13'];

export const SAMPLE_PHONES: PhoneItem[] = [
  {
    id: 1,
    name: 'Motorola Edge 40',
    brand: 'Motorola',
    colour: 'Nebula Green',
    colorVariants: [
      { id: 'nebula-green', name: 'Nebula Green', hex: '#6f9573' },
      { id: 'eclipse-black', name: 'Eclipse Black', hex: '#1e293b' },
      { id: 'lunar-blue', name: 'Lunar Blue', hex: '#2563eb' },
    ],
    ramGb: 8,
    storageGb: 256,
    ageMonths: 5,
    condition: 'Excellent',
    priceInr: 18499,
    status: 'Available',
    displayInches: 6.5,
    cameraMp: 50,
    batteryMah: 4400,
    accentHex: '#7c3aed',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for Motorola Edge 40 (no unlicensed photos shown)',
  },
  {
    id: 2,
    name: 'OnePlus 11R',
    brand: 'OnePlus',
    colour: 'Galactic Silver',
    colorVariants: [
      { id: 'galactic-silver', name: 'Galactic Silver', hex: '#b9cad6' },
      { id: 'sonic-black', name: 'Sonic Black', hex: '#1e293b' },
      { id: 'solar-red', name: 'Solar Red', hex: '#b91c1c' },
    ],
    ramGb: 8,
    storageGb: 128,
    ageMonths: 9,
    condition: 'Excellent',
    priceInr: 24999,
    status: 'Available',
    displayInches: 6.7,
    cameraMp: 50,
    batteryMah: 5000,
    accentHex: '#7c3aed',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for OnePlus 11R (no unlicensed photos shown)',
  },
  {
    id: 3,
    name: 'Google Pixel 7a',
    brand: 'Google',
    colour: 'Snow / Charcoal',
    colorVariants: [
      { id: 'snow', name: 'Snow', hex: '#f1f5f9' },
      { id: 'charcoal', name: 'Charcoal', hex: '#4b5056' },
      { id: 'sea', name: 'Sea Blue', hex: '#60a5fa' },
    ],
    ramGb: 8,
    storageGb: 128,
    ageMonths: 11,
    condition: 'Very good',
    priceInr: 22999,
    status: 'Reserved',
    displayInches: 6.1,
    cameraMp: 64,
    batteryMah: 4385,
    accentHex: '#4b5056',
    ownershipStatus: 'Pending check',
    referencePhotos: [
      {
        side: PIXEL_7A_MEDIA.side,
        url: PIXEL_7A_MEDIA.localPath,
        kind: 'reference',
        caption: `Reference image · ${PIXEL_7A_MEDIA.license} (${PIXEL_7A_MEDIA.author}, Wikimedia Commons)`,
      },
    ],
    backPhotoUrl: PIXEL_7A_MEDIA.localPath,
    photoSourceNote: `Reference image (${PIXEL_7A_MEDIA.license}, Wikimedia Commons) · Actual unit photos pending`,
  },
  {
    id: 4,
    name: 'Realme 11 Pro',
    brand: 'Realme',
    colour: 'Oasis Green',
    colorVariants: [
      { id: 'oasis-green', name: 'Oasis Green', hex: '#6b825e' },
      { id: 'sunrise-beige', name: 'Sunrise Beige', hex: '#d4a359' },
      { id: 'astral-black', name: 'Astral Black', hex: '#1e293b' },
    ],
    ramGb: 8,
    storageGb: 256,
    ageMonths: 12,
    condition: 'Good',
    priceInr: 15999,
    status: 'Available',
    displayInches: 6.7,
    cameraMp: 100,
    batteryMah: 5000,
    accentHex: '#6b825e',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for Realme 11 Pro (no unlicensed photos shown)',
  },
  {
    id: 5,
    name: 'Samsung Galaxy S22',
    brand: 'Samsung',
    colour: 'Phantom White',
    colorVariants: [
      { id: 'phantom-white', name: 'Phantom White', hex: '#e5e7eb' },
      { id: 'pink-gold', name: 'Pink Gold', hex: '#ec4899' },
      { id: 'bora-purple', name: 'Bora Purple', hex: '#a78bfa' },
    ],
    ramGb: 8,
    storageGb: 128,
    ageMonths: 14,
    condition: 'Excellent',
    priceInr: 28999,
    status: 'Sold',
    displayInches: 6.1,
    cameraMp: 50,
    batteryMah: 3700,
    accentHex: '#7c3aed',
    ownershipStatus: 'Pending check',
    referencePhotos: [
      {
        side: GALAXY_S22_MEDIA.side,
        url: GALAXY_S22_MEDIA.localPath,
        kind: 'reference',
        caption: `Reference image · ${GALAXY_S22_MEDIA.license} (${GALAXY_S22_MEDIA.author}, Wikimedia Commons)`,
      },
    ],
    frontPhotoUrl: GALAXY_S22_MEDIA.localPath,
    photoSourceNote: `Reference image (${GALAXY_S22_MEDIA.license}, Wikimedia Commons) · Actual unit photos pending`,
  },
  {
    id: 6,
    name: 'Vivo V27',
    brand: 'Vivo',
    colour: 'Magic Blue',
    colorVariants: [
      { id: 'magic-blue', name: 'Magic Blue', hex: '#9fc0de' },
      { id: 'noble-black', name: 'Noble Black', hex: '#1e293b' },
    ],
    ramGb: 8,
    storageGb: 256,
    ageMonths: 16,
    condition: 'Very good',
    priceInr: 19999,
    status: 'Available',
    displayInches: 6.7,
    cameraMp: 50,
    batteryMah: 4600,
    accentHex: '#6b9ac4',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for Vivo V27 (no unlicensed photos shown)',
  },
  {
    id: 7,
    name: 'Redmi Note 12 Pro',
    brand: 'Redmi',
    colour: 'Stardust Purple',
    colorVariants: [
      { id: 'stardust-purple', name: 'Stardust Purple', hex: '#c3b3d6' },
      { id: 'glacier-blue', name: 'Glacier Blue', hex: '#60a5fa' },
      { id: 'onyx-black', name: 'Onyx Black', hex: '#1e293b' },
    ],
    ramGb: 6,
    storageGb: 128,
    ageMonths: 18,
    condition: 'Good',
    priceInr: 12499,
    status: 'Available',
    displayInches: 6.6,
    cameraMp: 48,
    batteryMah: 5000,
    accentHex: '#9d7fc4',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for Redmi Note 12 Pro (no unlicensed photos shown)',
  },
  {
    id: 8,
    name: 'Oppo Reno 8T',
    brand: 'Oppo',
    colour: 'Sunrise Gold',
    colorVariants: [
      { id: 'sunrise-gold', name: 'Sunrise Gold', hex: '#f0cf9e' },
      { id: 'midnight-black', name: 'Midnight Black', hex: '#1e293b' },
    ],
    ramGb: 8,
    storageGb: 128,
    ageMonths: 20,
    condition: 'Fair',
    priceInr: 13999,
    status: 'Available',
    displayInches: 6.7,
    cameraMp: 108,
    batteryMah: 4500,
    accentHex: '#d4a359',
    ownershipStatus: 'Pending check',
    photoSourceNote: 'Upload licensed/actual photos for Oppo Reno 8T (no unlicensed photos shown)',
  },
  {
    id: 9,
    name: 'Apple iPhone 13',
    brand: 'Apple',
    colour: 'Starlight White',
    colorVariants: [
      { id: 'starlight', name: 'Starlight White', hex: '#f8fafc' },
      { id: 'blue', name: 'Blue', hex: '#276791' },
      { id: 'midnight', name: 'Midnight', hex: '#1e293b' },
    ],
    ramGb: 4,
    storageGb: 128,
    ageMonths: 30,
    condition: 'Good',
    priceInr: 33999,
    status: 'Sold',
    displayInches: 6.1,
    cameraMp: 12,
    batteryMah: 3240,
    accentHex: '#276791',
    ownershipStatus: 'Pending check',
    referencePhotos: [
      {
        side: IPHONE_13_MEDIA.side,
        url: IPHONE_13_MEDIA.localPath,
        kind: 'reference',
        caption: `Reference image · ${IPHONE_13_MEDIA.license} (${IPHONE_13_MEDIA.author}, Wikimedia Commons)`,
      },
    ],
    backPhotoUrl: IPHONE_13_MEDIA.localPath,
    photoSourceNote: `Reference image (${IPHONE_13_MEDIA.license}, Wikimedia Commons) · Actual unit photos pending`,
  },
];

export const DEFAULT_FILTERS: CatalogFilters = {
  query: '',
  brand: '',
  minRamGb: 0,
  minStorageGb: 0,
  maxAgeMonths: 0,
  condition: '',
  maxPriceInr: 150000,
  sort: 'new',
};

export const SAMPLE_ORDER_TRACKS: SampleOrderTrack[] = [
  {
    id: 'SAMPLE-1001',
    phoneName: 'OnePlus 11R (Sample)',
    kind: 'Order',
    step: 0,
    note: 'Sample preview only · Delivery timeline & PIN zones TBD',
  },
];

export function deriveBrandOptions(phones: PhoneItem[]): string[] {
  return Array.from(new Set(phones.map((p) => p.brand.trim()).filter(Boolean))).sort();
}

export const BRAND_OPTIONS = deriveBrandOptions(SAMPLE_PHONES);

export function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatPhoneAge(months?: number): string {
  if (months === undefined || months === null || !Number.isFinite(months) || months < 0) {
    return 'Not provided';
  }
  if (months < 12) {
    return months === 1 ? '1 month old' : `${months} months old`;
  }
  const years = (months / 12).toFixed(1).replace(/\.0$/, '');
  return years === '1' ? '1 year old' : `${years} years old`;
}

export function filterAndSortPhones(
  phones: PhoneItem[],
  filters: CatalogFilters,
): PhoneItem[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  // Normalize spaced memory units (e.g. "8 gb" -> "8gb") so queries match formatted specs.
  const compactQuery = normalizedQuery.replace(/(\d+)\s+(gb|tb|mah|mp)\b/g, '$1$2');
  const queryTokens = compactQuery.split(/\s+/).filter(Boolean);

  return phones
    .filter((p) => {
      if (queryTokens.length > 0) {
        const ram = p.ramGb !== undefined ? `${p.ramGb}gb ${p.ramGb} gb` : '';
        const storage = p.storageGb !== undefined ? `${p.storageGb}gb ${p.storageGb} gb` : '';
        const haystack = `${p.name} ${p.brand} ${p.condition} ${p.colour ?? ''} ${ram} ${storage}`.toLowerCase();
        const matchesAll = queryTokens.every((token) =>
          /^\d+(gb|tb|mah|mp)$/.test(token)
            ? new RegExp(`\\b${token}\\b`).test(haystack)
            : haystack.includes(token),
        );
        if (!matchesAll) return false;
      }
      if (filters.brand && p.brand !== filters.brand) return false;
      if (filters.minRamGb > 0 && (p.ramGb ?? 0) < filters.minRamGb) return false;
      if (filters.minStorageGb > 0 && (p.storageGb ?? 0) < filters.minStorageGb) return false;
      if (filters.maxAgeMonths > 0 && (p.ageMonths ?? Number.POSITIVE_INFINITY) > filters.maxAgeMonths) return false;
      if (filters.condition && p.condition !== filters.condition) return false;
      if (filters.priceBand) {
        const bandMatch =
          filters.priceBand === 'under-10k'
            ? p.priceInr < 10000
            : filters.priceBand === '10k-20k'
              ? p.priceInr >= 10000 && p.priceInr <= 20000
              : filters.priceBand === '20k-40k'
                ? p.priceInr > 20000 && p.priceInr <= 40000
                : p.priceInr > 40000;
        if (!bandMatch) return false;
        if (filters.priceBand !== 'premium' && p.priceInr > filters.maxPriceInr) return false;
        return true;
      }
      if (filters.minPriceInr !== undefined && filters.minPriceInr > 0 && p.priceInr < filters.minPriceInr) return false;
      if (p.priceInr > filters.maxPriceInr) return false;
      return true;
    })
    .sort((a, b) => {
      switch (filters.sort) {
        case 'old':
          return (b.ageMonths ?? 0) - (a.ageMonths ?? 0);
        case 'low':
          return a.priceInr - b.priceInr;
        case 'high':
          return b.priceInr - a.priceInr;
        case 'new':
        default:
          return (a.ageMonths ?? 999) - (b.ageMonths ?? 999) || a.id - b.id;
      }
    });
}
