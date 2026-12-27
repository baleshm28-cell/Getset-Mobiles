import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRecommendationEngine,
  RecommendationServiceError,
  type CatalogListingSnapshot,
} from '../server/recommendations.ts';

function makeSampleCatalog(): CatalogListingSnapshot[] {
  return [
    {
      id: 101,
      name: 'Apple iPhone 13',
      brand: 'Apple',
      ramGb: 4,
      storageGb: 128,
      ageMonths: 14,
      condition: 'Excellent',
      priceInr: 38000,
      status: 'Sold', // Must NEVER be recommended
    },
    {
      id: 102,
      name: 'Samsung Galaxy S23',
      brand: 'Samsung',
      ramGb: 8,
      storageGb: 256,
      ageMonths: 10,
      condition: 'Excellent',
      priceInr: 39000,
      status: 'Reserved', // Locked — must NEVER be recommended
    },
    {
      id: 103,
      name: 'OnePlus 11R',
      brand: 'OnePlus',
      ramGb: 8,
      storageGb: 128,
      ageMonths: 8,
      condition: 'Very good',
      priceInr: 23500,
      status: 'Available',
    },
    {
      id: 104,
      name: 'Google Pixel 7a',
      brand: 'Google',
      ramGb: 8,
      storageGb: 128,
      ageMonths: 6,
      condition: 'Excellent',
      priceInr: 24500,
      status: 'Available',
    },
    {
      id: 105,
      name: 'Samsung Galaxy A54',
      brand: 'Samsung',
      ramGb: 8,
      storageGb: 128,
      ageMonths: 5,
      condition: 'Excellent',
      priceInr: 21000,
      status: 'Available',
    },
    {
      id: 106,
      name: 'Xiaomi Redmi Note 13',
      brand: 'Xiaomi',
      ramGb: 6,
      storageGb: 128,
      ageMonths: 3,
      condition: 'Very good',
      priceInr: 12500,
      status: 'Available',
    },
  ];
}

test('Strictly excludes Sold and Reserved phones from Recommended for you and Similar phones', async () => {
  const catalog = makeSampleCatalog();
  const engine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: null,
  });

  const recs = await engine.getRecommendations({
    personalizationEnabled: true,
    consentGiven: true,
    budgetMaxInr: 45000,
    searches: ['Samsung', 'Apple'],
    wishlistIds: [101, 102], // Even if wishlisted, Sold (101) & Reserved (102) must NEVER show
    viewedIds: [102],
  });

  const recIds = recs.items.map((i) => i.phoneId);
  assert.equal(recIds.includes(101), false, 'Sold phone must never appear in Recommended for you');
  assert.equal(recIds.includes(102), false, 'Reserved phone must never appear in Recommended for you');
  assert.ok(recIds.length > 0, 'Available phones should still be returned');

  const similar = engine.getSimilarPhones(102, 6);
  const simIds = similar.items.map((i) => i.phoneId);
  assert.equal(simIds.includes(101), false, 'Sold phone must never appear in Similar phones');
  assert.equal(simIds.includes(102), false, 'Reserved phone must never appear in Similar phones');
  assert.equal(similar.items[0].phoneId, 105, 'Available same-brand Samsung phone ranked first');
  assert.match(similar.items[0].reason, /Samsung/i);
});

test('Personalizes using budget, searches, views, wishlist, and purchases with short reasons', async () => {
  const catalog = makeSampleCatalog();
  const engine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: null,
  });

  const recs = await engine.getRecommendations({
    personalizationEnabled: true,
    consentGiven: true,
    budgetMaxInr: 25000,
    searches: ['Pixel'],
    viewedIds: [104],
    wishlistIds: [103],
    purchasedPhoneIds: [106], // Previously bought Xiaomi — already owned should be skipped
  });

  assert.equal(recs.mode, 'personalized');
  assert.equal(recs.items.some((i) => i.phoneId === 106), false, 'Past purchased phone skipped');
  assert.ok(
    recs.items[0].phoneId === 103 || recs.items[0].phoneId === 104,
    'Wishlist / Search signals prioritized at top',
  );
  for (const item of recs.items) {
    assert.ok(item.reason.trim().length >= 5, 'Each recommendation must carry a short reason');
  }
});

test('Cold-start new users and opted-out users see newest & popular available phones', async () => {
  const catalog = makeSampleCatalog();
  const engine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: null,
  });

  // New user (no signals, no consent yet)
  const coldStart = await engine.getRecommendations({
    personalizationEnabled: false,
    consentGiven: false,
  });
  assert.equal(coldStart.mode, 'newest_and_popular');
  assert.ok(coldStart.items.length > 0);
  assert.ok(coldStart.items.every((i) => ![101, 102].includes(i.phoneId)));

  // User turns personalisation OFF despite signals present
  const optedOut = await engine.getRecommendations({
    personalizationEnabled: false,
    consentGiven: true,
    searches: ['Pixel'],
    wishlistIds: [103],
    budgetMaxInr: 25000,
  });
  assert.equal(optedOut.mode, 'newest_and_popular', 'Signals ignored when personalizationEnabled is false');
  assert.equal(optedOut.aiStatus, 'not_needed');
});

test('Validates wrong inputs cleanly with 400 RecommendationServiceError', async () => {
  const catalog = makeSampleCatalog();
  const engine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: null,
  });

  await assert.rejects(
    () =>
      engine.getRecommendations({
        personalizationEnabled: true,
        consentGiven: true,
        budgetMaxInr: -500,
      }),
    (err: unknown) =>
      err instanceof RecommendationServiceError &&
      err.statusCode === 400 &&
      err.code === 'invalid_budget',
  );

  await assert.rejects(
    () =>
      engine.getRecommendations({
        personalizationEnabled: true,
        consentGiven: true,
        wishlistIds: [-3],
      }),
    (err: unknown) =>
      err instanceof RecommendationServiceError &&
      err.statusCode === 400 &&
      err.code === 'invalid_phone_id',
  );

  assert.throws(
    () => engine.getSimilarPhones(0),
    (err: unknown) =>
      err instanceof RecommendationServiceError &&
      err.statusCode === 400 &&
      err.code === 'invalid_phone_id',
  );

  assert.throws(
    () =>
      engine.trackEvent({
        eventType: 'unknown_event' as any,
        phoneId: 103,
        placement: 'recommended_for_you',
      }),
    (err: unknown) =>
      err instanceof RecommendationServiceError &&
      err.statusCode === 400 &&
      err.code === 'invalid_event_type',
  );
});

test('Handles AI failure and AI unsure responses with clear notice and fallback', async () => {
  const catalog = makeSampleCatalog();

  // Case 1: AI throws an error
  const failingEngine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: {
      interactions: {
        create: async () => {
          throw new Error('Upstream Gemini timeout');
        },
      },
    },
  });

  const failedRes = await failingEngine.getRecommendations({
    personalizationEnabled: true,
    consentGiven: true,
    searches: ['Pixel'],
    budgetMaxInr: 30000,
  });
  assert.equal(failedRes.aiStatus, 'unavailable_fallback');
  assert.equal(failedRes.needsManualReview, true);
  assert.match(failedRes.statusMessage ?? '', /unavailable|manual review/i);
  assert.ok(failedRes.items.length > 0, 'Still returns deterministic available recommendations');

  // Case 2: AI reports unsure=true
  const unsureEngine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({
            unsure: true,
            statusNote: 'Conflicting user signals — manual review fallback active.',
            picks: [],
          }),
        }),
      },
    },
  });

  const unsureRes = await unsureEngine.getRecommendations({
    personalizationEnabled: true,
    consentGiven: true,
    searches: ['Xiaomi'],
  });
  assert.equal(unsureRes.aiStatus, 'unsure_manual_review');
  assert.equal(unsureRes.needsManualReview, true);
  assert.equal(unsureRes.mode, 'newest_and_popular');
  assert.ok(unsureRes.items.length > 0);
});

test('Tracks recommendation funnel counts (viewed, addedToCart, bought) accurately for Admin', () => {
  const catalog = makeSampleCatalog();
  const engine = createRecommendationEngine({
    getListings: () => catalog,
    aiClient: null,
  });

  engine.trackEvent({
    eventType: 'view',
    phoneId: 103,
    placement: 'recommended_for_you',
    userId: 'user-1',
  });
  engine.trackEvent({
    eventType: 'add_to_cart',
    phoneId: 103,
    placement: 'recommended_for_you',
    userId: 'user-1',
  });
  engine.trackEvent({
    eventType: 'view',
    phoneId: 104,
    placement: 'similar_phones',
    userId: 'user-2',
  });

  // Server purchase attribution converts attributed user-1 purchase of 103 into a bought event
  const attributed = engine.recordVerifiedPurchaseAttribution('user-1', 103, 'ORD-9001');
  assert.equal(attributed, true);

  const nonAttributed = engine.recordVerifiedPurchaseAttribution('user-9', 105, 'ORD-9002');
  assert.equal(nonAttributed, false);

  const stats = engine.getAdminAnalytics();
  assert.equal(stats.viewedCount, 2);
  assert.equal(stats.addedToCartCount, 1);
  assert.equal(stats.boughtCount, 1);
  assert.equal(stats.viewToCartRatePct, 50);
  assert.equal(stats.cartToBuyRatePct, 100);
  assert.equal(stats.byPlacement.recommended_for_you.bought, 1);
  assert.equal(stats.byPlacement.similar_phones.viewed, 1);
  assert.equal(stats.hasRecordedEvents, true);
});
