import type {
  OrderRecord,
  PhoneItem,
  PreviewRole,
  PriceBandId,
  SellRequestRecord,
} from '../types/navigation';

export interface ToggleCartResult {
  nextCart: number[];
  action: 'added' | 'removed' | 'blocked';
  blockedStatus?: PhoneItem['status'];
}

export interface RemoveUnavailableResult {
  nextCart: number[];
  removedIds: number[];
}

export function matchesPriceBand(priceInr: number, band: PriceBandId): boolean {
  if (!Number.isFinite(priceInr)) return false;
  switch (band) {
    case 'under-10k':
      return priceInr < 10000;
    case '10k-20k':
      return priceInr >= 10000 && priceInr <= 20000;
    case '20k-40k':
      return priceInr > 20000 && priceInr <= 40000;
    case 'premium':
      return priceInr > 40000;
    default:
      return true;
  }
}

export function sanitizeIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    if (typeof item === 'number' && Number.isInteger(item) && item > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

const VALID_PHONE_STATUSES = new Set<string>(['Available', 'Reserved', 'Sold']);

export function sanitizeStoredPhones(raw: unknown): PhoneItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is PhoneItem => {
    if (!item || typeof item !== 'object') return false;
    const p = item as Record<string, unknown>;
    return (
      typeof p.id === 'number' &&
      Number.isInteger(p.id) &&
      p.id > 0 &&
      typeof p.name === 'string' &&
      p.name.trim().length > 0 &&
      typeof p.brand === 'string' &&
      p.brand.trim().length > 0 &&
      typeof p.priceInr === 'number' &&
      Number.isFinite(p.priceInr) &&
      p.priceInr >= 0 &&
      typeof p.status === 'string' &&
      VALID_PHONE_STATUSES.has(p.status)
    );
  });
}

export function sanitizeStoredOrders(raw: unknown): OrderRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is OrderRecord => {
    if (!item || typeof item !== 'object') return false;
    const o = item as Record<string, unknown>;
    return (
      typeof o.id === 'string' &&
      o.id.trim().length > 0 &&
      typeof o.totalPriceInr === 'number' &&
      Number.isFinite(o.totalPriceInr) &&
      o.totalPriceInr >= 0 &&
      typeof o.amountPaidInr === 'number' &&
      Number.isFinite(o.amountPaidInr) &&
      o.amountPaidInr >= 0
    );
  });
}

export function sanitizeStoredSellRequests(raw: unknown): SellRequestRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is SellRequestRecord => {
    if (!item || typeof item !== 'object') return false;
    const s = item as Record<string, unknown>;
    return (
      typeof s.id === 'string' &&
      s.id.trim().length > 0 &&
      typeof s.brand === 'string' &&
      s.brand.trim().length > 0 &&
      typeof s.modelName === 'string' &&
      s.modelName.trim().length > 0
    );
  });
}

export function toggleCartItem(
  cart: number[],
  phones: PhoneItem[],
  phoneId: number,
): ToggleCartResult {
  if (cart.includes(phoneId)) {
    return {
      nextCart: cart.filter((id) => id !== phoneId),
      action: 'removed',
    };
  }
  const phone = phones.find((p) => p.id === phoneId);
  if (phone && phone.status !== 'Available') {
    return {
      nextCart: cart,
      action: 'blocked',
      blockedStatus: phone.status,
    };
  }
  return {
    nextCart: [...cart, phoneId],
    action: 'added',
  };
}

export function countUnavailableCartItems(cart: number[], phones: PhoneItem[]): number {
  const byId = new Map(phones.map((p) => [p.id, p]));
  let count = 0;
  for (const id of cart) {
    const phone = byId.get(id);
    if (!phone || phone.status !== 'Available') {
      count += 1;
    }
  }
  return count;
}

export function removeUnavailableCartItems(
  cart: number[],
  phones: PhoneItem[],
): RemoveUnavailableResult {
  const byId = new Map(phones.map((p) => [p.id, p]));
  const nextCart: number[] = [];
  const removedIds: number[] = [];
  for (const id of cart) {
    const phone = byId.get(id);
    if (!phone || phone.status !== 'Available') {
      removedIds.push(id);
    } else {
      nextCart.push(id);
    }
  }
  return { nextCart, removedIds };
}

export function isBlockedRouteHash(
  rawHash: string,
  verifiedRole: PreviewRole,
  adminRoutes: readonly string[],
): boolean {
  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) return false;
  if (cleaned === 'developer-panel') {
    return verifiedRole !== 'developer';
  }
  if (adminRoutes.includes(cleaned)) {
    return verifiedRole !== 'admin';
  }
  return false;
}
