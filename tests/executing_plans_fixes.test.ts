import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_FILTERS,
  SAMPLE_PHONES,
  filterAndSortPhones,
  formatInr,
} from '../src/data/samplePhones';
import {
  countUnavailableCartItems,
  matchesPriceBand,
  removeUnavailableCartItems,
  sanitizeStoredOrders,
  sanitizeStoredPhones,
  sanitizeStoredSellRequests,
} from '../src/lib/storefrontState';
import { createPriceEstimatorEngine } from '../server/estimator';
import { createRecommendationEngine } from '../server/recommendations';
import type { PhoneItem } from '../src/types/navigation';

test('Task 2: matchesPriceBand and filterAndSortPhones match exact carousel boundaries', () => {
  const phones: PhoneItem[] = [
    { ...SAMPLE_PHONES[0], id: 1, priceInr: 9999 },
    { ...SAMPLE_PHONES[0], id: 2, priceInr: 10000 },
    { ...SAMPLE_PHONES[0], id: 3, priceInr: 20000 },
    { ...SAMPLE_PHONES[0], id: 4, priceInr: 20001 },
    { ...SAMPLE_PHONES[0], id: 5, priceInr: 30000 },
    { ...SAMPLE_PHONES[0], id: 6, priceInr: 40000 },
    { ...SAMPLE_PHONES[0], id: 7, priceInr: 40001 },
    { ...SAMPLE_PHONES[0], id: 8, priceInr: 185000 },
  ];

  assert.deepEqual(
    phones.filter((p) => matchesPriceBand(p.priceInr, 'under-10k')).map((p) => p.id),
    [1],
  );
  assert.deepEqual(
    filterAndSortPhones(phones, { ...DEFAULT_FILTERS, priceBand: 'under-10k' }).map((p) => p.id),
    [1],
  );
  assert.deepEqual(
    filterAndSortPhones(phones, { ...DEFAULT_FILTERS, priceBand: '10k-20k' }).map((p) => p.id),
    [2, 3],
  );
  assert.deepEqual(
    filterAndSortPhones(phones, { ...DEFAULT_FILTERS, priceBand: '20k-40k' }).map((p) => p.id),
    [4, 5, 6],
  );
  assert.deepEqual(
    filterAndSortPhones(phones, { ...DEFAULT_FILTERS, priceBand: 'premium' }).map((p) => p.id),
    [7, 8],
  );
});

test('Task 3: removeUnavailableCartItems and countUnavailableCartItems include deleted phone IDs', () => {
  const catalog: PhoneItem[] = [
    { ...SAMPLE_PHONES[0], id: 1, status: 'Available' },
    { ...SAMPLE_PHONES[0], id: 2, status: 'Reserved' },
  ];
  assert.equal(countUnavailableCartItems([1, 2, 999], catalog), 2);
  const result = removeUnavailableCartItems([1, 2, 999], catalog);
  assert.deepEqual(result.nextCart, [1]);
  assert.deepEqual(result.removedIds, [2, 999]);
});

test('Task 4: formatInr returns ₹0 for NaN and Infinity instead of ₹NaN or ₹∞', () => {
  assert.equal(formatInr(Number.NaN), '₹0');
  assert.equal(formatInr(Number.POSITIVE_INFINITY), '₹0');
  assert.equal(formatInr(Number.NEGATIVE_INFINITY), '₹0');
  assert.equal(formatInr(12999), '₹12,999');
});

test('Task 4: storage sanitizers drop malformed entries and preserve valid records', () => {
  const validPhone = { ...SAMPLE_PHONES[0], id: 10, brand: 'Google', name: 'Pixel 7a', priceInr: 25999, status: 'Available' };
  const phones = sanitizeStoredPhones([
    null,
    {},
    { id: 0, brand: 'X', name: 'Y', priceInr: 1000, status: 'Available' },
    { id: 11, brand: '', name: 'NoBrand', priceInr: 1000, status: 'Available' },
    { id: 12, brand: 'Apple', name: 'BadPrice', priceInr: Number.NaN, status: 'Available' },
    validPhone,
  ]);
  assert.deepEqual(phones.map((p) => p.id), [10]);

  const validOrder = {
    id: 'ORD-1',
    phoneId: 10,
    phoneName: 'Pixel 7a',
    kind: 'Order',
    amountPaidInr: 25999,
    totalPriceInr: 25999,
    paymentMethod: 'UPI',
    dateLabel: 'Today',
    note: '',
    step: 0,
  };
  const orders = sanitizeStoredOrders([
    null,
    { id: '', totalPriceInr: 100, amountPaidInr: 100 },
    { id: 'ORD-BAD', totalPriceInr: Number.NaN, amountPaidInr: 100 },
    validOrder,
  ]);
  assert.deepEqual(orders.map((o) => o.id), ['ORD-1']);

  const validSell = {
    id: 'SELL-1',
    brand: 'OnePlus',
    modelName: 'OnePlus 11R',
    boughtPriceInr: 39999,
    ramGb: 8,
    storageGb: 128,
    ageMonths: 8,
    condition: 'Good',
    hasBoxAndBill: true,
    description: '',
    photoNames: [],
    hasVideo: false,
  };
  const sells = sanitizeStoredSellRequests([
    null,
    { id: '', brand: 'X', modelName: 'Y' },
    { id: 'SELL-BAD', brand: '', modelName: 'Y' },
    validSell,
  ]);
  assert.deepEqual(sells.map((s) => s.id), ['SELL-1']);
});

test('Task 5: hydrateAnalytics ignores Infinity, NaN, and negative counters', () => {
  const engine = createRecommendationEngine({
    getListings: () => [],
    getPaidOrders: () => [],
    aiClient: null,
  });
  const after = engine.hydrateAnalytics({
    viewedCount: Number.POSITIVE_INFINITY,
    addedToCartCount: Number.NaN,
    boughtCount: -5,
    byPlacement: {
      recommended_for_you: {
        viewed: Number.POSITIVE_INFINITY,
        addedToCart: 3,
        bought: Number.NaN,
      },
      similar_phones: {
        viewed: 2,
        addedToCart: -1,
        bought: 0,
      },
    },
    topPhones: [
      {
        phoneId: Number.NaN,
        phoneName: 'Bad',
        viewed: 99,
        addedToCart: 10,
        bought: 1,
      },
      {
        phoneId: 10,
        phoneName: 'Pixel 7a',
        viewed: Number.POSITIVE_INFINITY,
        addedToCart: 4,
        bought: 1,
      },
    ],
  });
  assert.equal(after.viewedCount, 0);
  assert.equal(after.addedToCartCount, 0);
  assert.equal(after.boughtCount, 0);
  assert.equal(after.byPlacement.recommended_for_you.viewed, 0);
  assert.equal(after.byPlacement.recommended_for_you.addedToCart, 3);
  assert.equal(after.byPlacement.similar_phones.viewed, 2);
  assert.equal(after.byPlacement.similar_phones.addedToCart, 0);
  assert.equal(after.topPhones.length, 1);
  assert.equal(after.topPhones[0].phoneId, 10);
  assert.equal(after.topPhones[0].viewed, 0);
  assert.equal(after.topPhones[0].addedToCart, 4);
});

test('Task 5: upsertCalibrationRecords ignores malformed records and sanitizes non-finite fields', () => {
  const estimator = createPriceEstimatorEngine({ aiClient: null });
  estimator.upsertCalibrationRecords([
    null as unknown as never,
    { id: '' } as unknown as never,
    {
      id: 'CAL-GOOD',
      brand: 'Apple',
      model: 'iPhone 13',
      storageGb: 128,
      ramGb: 4,
      ageMonths: 14,
      condition: 'Good',
      repairs: ['none'],
      accessories: [],
      estimatedLowInr: 30000,
      estimatedRecommendedInr: 33000,
      estimatedHighInr: 36000,
      finalPriceInr: Number.NaN,
      createdAt: Number.NaN,
    } as unknown as never,
  ]);
  const history = estimator.getCalibrationHistory();
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'CAL-GOOD');
  assert.ok(Number.isFinite(history[0].createdAt) && history[0].createdAt > 0);
  assert.equal(history[0].finalPriceInr, undefined);
});
