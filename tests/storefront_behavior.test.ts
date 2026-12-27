import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FILTERS,
  SAMPLE_PHONES,
  deriveBrandOptions,
  filterAndSortPhones,
  formatPhoneAge,
} from '../src/data/samplePhones';
import { formatCountdown } from '../src/lib/countdown';
import {
  isBlockedRouteHash,
  removeUnavailableCartItems,
  sanitizeIdList,
  toggleCartItem,
} from '../src/lib/storefrontState';
import type { PhoneItem } from '../src/types/navigation';

test('formatPhoneAge returns Not provided for negative age', () => {
  assert.equal(formatPhoneAge(-3), 'Not provided');
});

test('formatPhoneAge uses singular month for 1 month old', () => {
  assert.equal(formatPhoneAge(1), '1 month old');
});

test('formatCountdown returns 00h 00m 00s for NaN', () => {
  assert.equal(formatCountdown(Number.NaN), '00h 00m 00s');
});

test('formatCountdown returns 00h 00m 00s for Infinity', () => {
  assert.equal(formatCountdown(Number.POSITIVE_INFINITY), '00h 00m 00s');
});

test('filterAndSortPhones matches spaced RAM spec query "8 gb"', () => {
  const results = filterAndSortPhones(SAMPLE_PHONES, {
    ...DEFAULT_FILTERS,
    query: '8 gb',
  });
  assert.ok(results.length > 0, 'Expected phones with 8 GB RAM to match "8 gb"');
  assert.ok(results.every((p) => p.ramGb === 8));
});

test('filterAndSortPhones matches multi-token query "pixel 128gb"', () => {
  const results = filterAndSortPhones(SAMPLE_PHONES, {
    ...DEFAULT_FILTERS,
    query: 'pixel 128gb',
  });
  assert.deepEqual(
    results.map((p) => p.name),
    ['Google Pixel 7a'],
  );
});

test('filterAndSortPhones enforces optional minPriceInr bound', () => {
  const budgetPhones: PhoneItem[] = [
    { ...SAMPLE_PHONES[0], id: 101, name: 'Budget A', priceInr: 8999 },
    { ...SAMPLE_PHONES[0], id: 102, name: 'Mid B', priceInr: 14999 },
    { ...SAMPLE_PHONES[0], id: 103, name: 'Upper C', priceInr: 22999 },
  ];
  const results = filterAndSortPhones(budgetPhones, {
    ...DEFAULT_FILTERS,
    minPriceInr: 10000,
    maxPriceInr: 20000,
  });
  assert.deepEqual(
    results.map((p) => p.id),
    [102],
  );
});

test('deriveBrandOptions includes dynamically added brands sorted and deduplicated', () => {
  const extended: PhoneItem[] = [
    ...SAMPLE_PHONES,
    { ...SAMPLE_PHONES[0], id: 201, brand: 'Nothing' },
    { ...SAMPLE_PHONES[0], id: 202, brand: '  Nothing  ' },
  ];
  const brands = deriveBrandOptions(extended);
  assert.ok(brands.includes('Nothing'));
  assert.equal(brands.filter((b) => b === 'Nothing').length, 1);
  assert.deepEqual(brands, [...brands].sort());
});

test('sanitizeIdList rejects NaN, Infinity, negatives, floats, non-numbers, and duplicates', () => {
  const input: unknown[] = [1, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null, 1, 0];
  assert.deepEqual(sanitizeIdList(input), [1]);
});

test('toggleCartItem removes Reserved phone already in cart', () => {
  const reservedPhone: PhoneItem = { ...SAMPLE_PHONES[0], id: 55, status: 'Reserved' };
  const result = toggleCartItem([55, 2], [reservedPhone], 55);
  assert.deepEqual(result.nextCart, [2]);
  assert.equal(result.action, 'removed');
});

test('toggleCartItem refuses adding Sold phone not in cart', () => {
  const soldPhone: PhoneItem = { ...SAMPLE_PHONES[0], id: 56, status: 'Sold' };
  const result = toggleCartItem([2], [soldPhone], 56);
  assert.deepEqual(result.nextCart, [2]);
  assert.equal(result.action, 'blocked');
  assert.equal(result.blockedStatus, 'Sold');
});

test('toggleCartItem adds Available phone not in cart', () => {
  const availPhone: PhoneItem = { ...SAMPLE_PHONES[0], id: 57, status: 'Available' };
  const result = toggleCartItem([2], [availPhone], 57);
  assert.deepEqual(result.nextCart, [2, 57]);
  assert.equal(result.action, 'added');
});

test('removeUnavailableCartItems drops Reserved and Sold IDs while preserving Available IDs', () => {
  const catalog: PhoneItem[] = [
    { ...SAMPLE_PHONES[0], id: 1, status: 'Available' },
    { ...SAMPLE_PHONES[0], id: 2, status: 'Reserved' },
    { ...SAMPLE_PHONES[0], id: 3, status: 'Sold' },
  ];
  const result = removeUnavailableCartItems([1, 2, 3], catalog);
  assert.deepEqual(result.nextCart, [1]);
  assert.deepEqual(result.removedIds, [2, 3]);
});

test('isBlockedRouteHash restricts admin and developer routes by verified role', () => {
  const adminRoutes = ['admin-dashboard', 'admin-phones'];
  assert.equal(isBlockedRouteHash('#admin-dashboard', 'user', adminRoutes), true);
  assert.equal(isBlockedRouteHash('#admin-dashboard', 'admin', adminRoutes), false);
  assert.equal(isBlockedRouteHash('#developer-panel', 'user', adminRoutes), true);
  assert.equal(isBlockedRouteHash('#developer-panel', 'admin', adminRoutes), true);
  assert.equal(isBlockedRouteHash('#developer-panel', 'developer', adminRoutes), false);
  assert.equal(isBlockedRouteHash('#home', 'user', adminRoutes), false);
});
