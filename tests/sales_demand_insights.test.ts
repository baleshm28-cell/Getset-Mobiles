import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPublicMarketTrendQuery,
  createInsightsEngine,
  InsightsServiceError,
  sanitizeSearchMissQuery,
} from '../server/insights.ts';
import { createOperationsEngine } from '../server/operations.ts';
import { createPaymentEngine } from '../server/payments.ts';

test('Sales & demand insights: computes weekly/monthly sales, top models, slow stock, cancellations, returns, and "Not enough data" forecast when sparse', async () => {
  let currentTime = 1_750_000_000_000;
  const nowFn = () => currentTime;
  const payments = createPaymentEngine({ nowFn });
  const operations = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
    nowFn,
  });
  const insights = createInsightsEngine({
    getSalesReport: operations.getSalesReport,
    getAllOrders: payments.getAllOrders,
    getAllReturns: () => operations.listReturns('admin-uid', true),
    getCatalogSnapshot: payments.getCatalogSnapshot,
    nowFn,
    minOrdersForForecast: 5,
    aiClient: null,
  });

  // 1. Complete 1 full purchase (#1) + 1 cancelled reservation (#2) + 1 return request
  const buy1 = await payments.createOrder({
    userId: 'user-1',
    userEmail: 'u1@example.com',
    phoneId: 1,
    mode: 'buy',
    paymentMethod: 'UPI',
    pinCode: '560001',
  });
  const sig1 = payments.createSimulatedSignedPayment('user-1', buy1.order.internalOrderId);
  payments.verifyPayment({
    userId: 'user-1',
    internalOrderId: buy1.order.internalOrderId,
    razorpayOrderId: buy1.order.providerOrderId,
    razorpayPaymentId: sig1.razorpayPaymentId,
    razorpaySignature: sig1.razorpaySignature,
  });

  operations.createReturnRequest({
    userId: 'user-1',
    userEmail: 'u1@example.com',
    orderId: buy1.order.internalOrderId,
    reason: 'Speaker volume is slightly low during calls',
  });

  const res2 = await payments.createOrder({
    userId: 'user-2',
    userEmail: 'u2@example.com',
    phoneId: 2,
    mode: 'reserve',
    paymentMethod: 'UPI',
    reservationTermsAccepted: true,
    customerInfo: {
      customerName: 'Asha',
      mobile: '9876543210',
      address: 'Indiranagar, Bengaluru',
    },
  });
  const sig2 = payments.createSimulatedSignedPayment('user-2', res2.order.internalOrderId);
  payments.verifyPayment({
    userId: 'user-2',
    internalOrderId: res2.order.internalOrderId,
    razorpayOrderId: res2.order.providerOrderId,
    razorpayPaymentId: sig2.razorpayPaymentId,
    razorpaySignature: sig2.razorpaySignature,
  });
  payments.cancelReservation('user-2', res2.order.internalOrderId);

  // Advance clock by 2 days & add a consented zero-result search
  currentTime += 2 * 24 * 60 * 60 * 1000;
  insights.recordZeroResultSearch({ query: 'iPhone 15 Pro 256GB', consentGiven: true });
  insights.recordZeroResultSearch({ query: 'iPhone 15 Pro 256GB', consentGiven: true });

  const weekly = await insights.generateSalesDemandInsights({ period: 'weekly' });

  assert.equal(weekly.period, 'weekly');
  assert.equal(weekly.salesSummary.totalPaidOrders, 2); // 1 buy + 1 cancelled reserve (paid ₹500)
  assert.equal(weekly.salesSummary.fullPurchases, 1);
  assert.equal(weekly.salesSummary.reservations, 1);
  assert.equal(weekly.topModels.length, 2);
  assert.equal(weekly.topModels[0].phoneId, 1);
  assert.equal(weekly.topModels[0].unitsSold, 1);
  assert.ok(weekly.slowStock.length > 0);
  assert.equal(weekly.slowStock[0].isSample, true);
  assert.equal(weekly.cancellationsAndReturns.cancelledReservations, 1);
  assert.equal(weekly.cancellationsAndReturns.totalCancellationFeesInr, 150);
  assert.equal(weekly.cancellationsAndReturns.totalReservationRefundsInr, 350);
  assert.equal(weekly.cancellationsAndReturns.returnsRequested, 1);
  assert.equal(weekly.cancellationsAndReturns.returnRatePct, 100);
  assert.equal(weekly.zeroResultSearches.totalMissesInWindow, 2);
  assert.equal(weekly.zeroResultSearches.items[0].query, 'iPhone 15 Pro 256GB');

  // Must explicitly say "Not enough data" when paid orders < 5
  assert.equal(weekly.forecast.reliable, false);
  assert.equal(weekly.forecast.label, 'Not enough data');
  assert.match(weekly.forecast.note, /Not enough data/i);
  assert.equal(weekly.forecast.projectedNextWindowOrders, null);
});

test('Sales & demand insights: consent gating, PII stripping, invalid input handling, and sufficient-data forecast', async () => {
  const now = 1_750_000_000_000;
  const payments = createPaymentEngine({ nowFn: () => now });
  const operations = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
    nowFn: () => now,
  });
  const insights = createInsightsEngine({
    getSalesReport: operations.getSalesReport,
    getAllOrders: payments.getAllOrders,
    getAllReturns: () => [],
    getCatalogSnapshot: payments.getCatalogSnapshot,
    nowFn: () => now,
    minOrdersForForecast: 3,
    aiClient: null,
  });

  // 1. Refuse zero-result telemetry without consent
  assert.throws(
    () => insights.recordZeroResultSearch({ query: 'Nothing Phone 2', consentGiven: false }),
    (err: unknown) => err instanceof InsightsServiceError && err.statusCode === 403,
  );

  // 2. Reject wrong/too-short query or invalid period
  assert.throws(
    () => insights.recordZeroResultSearch({ query: 'a', consentGiven: true }),
    (err: unknown) => err instanceof InsightsServiceError && err.statusCode === 400,
  );
  await assert.rejects(
    () => insights.generateSalesDemandInsights({ period: 'yearly' }),
    (err: unknown) => err instanceof InsightsServiceError && err.statusCode === 400,
  );

  // 3. Strip emails, 15-digit IMEIs, Aadhaar/PAN, and phone numbers
  const stripped = sanitizeSearchMissQuery(
    'Pixel 8 user@example.com 490154203237518 ABCDE1234F 9876543210 imei',
  );
  assert.ok(!stripped.includes('user@example.com'));
  assert.ok(!stripped.includes('490154203237518'));
  assert.ok(!stripped.includes('ABCDE1234F'));
  assert.ok(!stripped.includes('9876543210'));
  assert.ok(!/\bimei\b/i.test(stripped));
  assert.equal(stripped, 'Pixel 8');

  const publicQuery = buildPublicMarketTrendQuery([
    'OnePlus 11R 490154203237518',
    'secret@gmail.com',
  ]);
  assert.ok(!publicQuery.includes('490154203237518'));
  assert.ok(!publicQuery.includes('secret@gmail.com'));

  // 4. Add 3 paid orders -> meets minOrdersForForecast=3
  for (const phoneId of [1, 2, 4]) {
    const ord = await payments.createOrder({
      userId: `buyer-${phoneId}`,
      userEmail: `b${phoneId}@example.com`,
      phoneId,
      mode: 'buy',
      paymentMethod: 'Card',
      pinCode: '560001',
    });
    const sig = payments.createSimulatedSignedPayment(
      `buyer-${phoneId}`,
      ord.order.internalOrderId,
    );
    payments.verifyPayment({
      userId: `buyer-${phoneId}`,
      internalOrderId: ord.order.internalOrderId,
      razorpayOrderId: ord.order.providerOrderId,
      razorpayPaymentId: sig.razorpayPaymentId,
      razorpaySignature: sig.razorpaySignature,
    });
  }

  const monthly = await insights.generateSalesDemandInsights({ period: 'monthly' });
  assert.equal(monthly.forecast.reliable, true);
  assert.equal(monthly.forecast.label, 'Observed run-rate');
  assert.equal(monthly.forecast.projectedNextWindowOrders, 3);
  assert.ok((monthly.forecast.projectedNextWindowRevenueInr ?? 0) > 0);
});

test('Sales & demand insights: Gemini advisory (no search tools) + separate Google Search citations + clean failure fallbacks', async () => {
  const now = 1_750_000_000_000;
  const payments = createPaymentEngine({ nowFn: () => now });
  const operations = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
    nowFn: () => now,
  });

  const capturedCalls: Record<string, unknown>[] = [];
  const mockAi = {
    interactions: {
      create: async (params: Record<string, unknown>) => {
        capturedCalls.push(params);
        if (Array.isArray(params.tools)) {
          return {
            output_text:
              'Mid-range 5G phones like OnePlus 11R and Google Pixel 7a show steady resale demand in India.',
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    annotations: [
                      {
                        type: 'url_citation',
                        url: 'https://example.com/india-refurbished-market',
                        title: 'India Refurbished Smartphone Trends',
                      },
                      {
                        type: 'url_citation',
                        url: 'javascript:alert(1)',
                        title: 'Unsafe URL must be skipped',
                      },
                    ],
                  },
                ],
              },
            ],
          };
        }
        return {
          output_text: JSON.stringify({
            unsure: false,
            explanation:
              'Database shows 1 verified sale so far, which is not enough data for a forecast.',
            suggestedActions: [
              'Collect at least 5 verified orders before projecting weekly stock targets.',
              'Review aging sample catalog listings.',
            ],
          }),
        };
      },
    },
  };

  const insights = createInsightsEngine({
    getSalesReport: operations.getSalesReport,
    getAllOrders: payments.getAllOrders,
    getAllReturns: () => [],
    getCatalogSnapshot: payments.getCatalogSnapshot,
    nowFn: () => now,
    aiClient: mockAi,
    runAiInTest: true,
    enableSearchGrounding: true,
  });

  const res = await insights.generateSalesDemandInsights({ period: 'weekly' });
  assert.equal(capturedCalls.length, 2);
  // First call: internal explanation MUST NOT use web search
  assert.equal(capturedCalls[0].tools, undefined);
  assert.equal(capturedCalls[0].store, false);
  // Second call: external market trends uses Gemini google_search on public model names ONLY
  assert.deepEqual(capturedCalls[1].tools, [{ type: 'google_search' }]);
  assert.equal(capturedCalls[1].store, false);

  assert.equal(res.aiInsights.status, 'used');
  assert.match(res.aiInsights.explanation, /not enough data/i);
  assert.equal(res.marketTrends.status, 'used');
  assert.equal(res.marketTrends.sources.length, 1);
  assert.equal(res.marketTrends.sources[0].url, 'https://example.com/india-refurbished-market');
  assert.match(res.marketTrends.disclaimer, /strictly separate/i);

  // Failure fallback verification: AI and Search errors never crash or drop DB figures
  const failingInsights = createInsightsEngine({
    getSalesReport: operations.getSalesReport,
    getAllOrders: payments.getAllOrders,
    getAllReturns: () => [],
    getCatalogSnapshot: payments.getCatalogSnapshot,
    nowFn: () => now,
    aiClient: {
      interactions: {
        create: async () => {
          throw new Error('Upstream 503');
        },
      },
    },
    runAiInTest: true,
    enableSearchGrounding: true,
  });

  const fallbackRes = await failingInsights.generateSalesDemandInsights({ period: 'monthly' });
  assert.equal(fallbackRes.aiInsights.status, 'unavailable_fallback');
  assert.equal(fallbackRes.aiInsights.manualReviewRequired, true);
  assert.equal(fallbackRes.marketTrends.status, 'unavailable_fallback');
  assert.equal(fallbackRes.forecast.label, 'Not enough data');
  assert.ok(fallbackRes.slowStock.length > 0);
});
