import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  classifyGeminiError,
  extractGeminiJsonObject,
} from '../server/geminiService.ts';
import {
  createPriceEstimatorEngine,
  sanitizePublicMarketQuery,
} from '../server/estimator.ts';
import { createMobiiEngine, type GeminiInteractionsLike } from '../server/mobii.ts';
import { createOperationsEngine, OperationServiceError } from '../server/operations.ts';
import {
  createPaymentEngine,
  PaymentServiceError,
  RESERVATION_CANCEL_FEE_INR,
  RESERVATION_REFUND_INR,
  RESERVE_TOKEN_INR,
} from '../server/payments.ts';
import { LICENSED_PHONE_MEDIA } from '../src/data/phoneMediaLicense.ts';
import { SAMPLE_PHONES } from '../src/data/samplePhones.ts';

test('Gemini helper extracts JSON wrapped in Markdown fences and classifies billing errors', () => {
  const parsed = extractGeminiJsonObject<{ reply: string; unknown: boolean }>(
    '```json\n{"reply":"Hello from Mobii","unknown":false}\n```',
  );
  assert.equal(parsed?.reply, 'Hello from Mobii');
  assert.equal(parsed?.unknown, false);

  assert.equal(
    classifyGeminiError(new Error('Google Search Grounding requires billing to be enabled')),
    'billing_required',
  );
  assert.equal(
    classifyGeminiError(new Error('429 Resource has been exhausted quota exceeded')),
    'quota_exceeded',
  );
});

test('Price Advisor labels Rough estimate when Search is unavailable and strips IMEI/PII from query', async () => {
  const query = sanitizePublicMarketQuery(
    'Google',
    'Pixel 7a IMEI 354829104910294 +919876543210 buyer@test.com',
    128,
    11,
    'Good',
  );
  assert.ok(!query.includes('354829104910294'));
  assert.ok(!query.includes('9876543210'));
  assert.ok(!query.includes('buyer@test.com'));

  const estimator = createPriceEstimatorEngine({
    getPaidOrders: () => [],
    aiClient: null,
  });

  const result = await estimator.calculateEstimate({
    brand: 'Google',
    model: 'Pixel 7a',
    storageGb: 128,
    ramGb: 8,
    ageMonths: 11,
    condition: 'Very good',
    repairs: ['none'],
    accessories: ['box'],
  });

  assert.equal(result.isRoughEstimate, true);
  assert.equal(result.groundingStatus, 'not_configured');
  assert.ok(typeof result.createdAt === 'number' && result.createdAt > 0);
  assert.ok(result.groundingNotice && result.groundingNotice.length > 0);
  assert.ok(result.estimateMinInr > 0 && result.estimateMaxInr >= result.estimateMinInr);

  // Also check unavailable Search fallback marks Rough estimate
  const estWithBillingErr = createPriceEstimatorEngine({
    getPaidOrders: () => [],
    runAiInTest: true,
    aiClient: {
      interactions: {
        create: async () => {
          throw new Error('Google Search Grounding requires billing to be enabled');
        },
      },
    },
  });
  const res2 = await estWithBillingErr.calculateEstimate({
    brand: 'Google',
    model: 'Pixel 7a',
    storageGb: 128,
    ramGb: 8,
    ageMonths: 11,
    condition: 'Very good',
    repairs: ['none'],
    accessories: ['box'],
  });
  assert.equal(res2.isRoughEstimate, true);
  assert.equal(res2.groundingStatus, 'billing_required');
});

test('Mobii answers catalog/shop queries even when Pinecone is unavailable and extracts JSON inside Markdown fences', async () => {
  let capturedSysInstr = '';
  const fakeAiClient: GeminiInteractionsLike = {
    interactions: {
      create: async (params: Record<string, unknown>) => {
        capturedSysInstr = String(params['system_instruction'] ?? '');
        return {
          output_text:
            '```json\n{"reply":"We have verified phones starting under ₹20,000 at MG Road Bengaluru.","unknown":false,"suggestSupport":false,"requiresConfirmation":false,"suggestedAction":"home"}\n```',
        };
      },
    },
  };

  const payments = createPaymentEngine();
  const ops = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
  });
  ops.updateShopProfile({
    ownerName: 'Asha',
    shopName: 'GetSetMobiles Central',
    fullAddress: '22 MG Road, Bengaluru',
    phone: '+91 90000 11111',
    hours: '10:00 AM – 9:00 PM',
  });

  const mobii = createMobiiEngine({
    client: fakeAiClient,
    searchFaqs: async () => {
      throw new Error('Pinecone unavailable');
    },
    getListings: () =>
      SAMPLE_PHONES.map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand,
        priceInr: p.priceInr,
        status: p.status,
        condition: p.condition,
        ramGb: p.ramGb ?? null,
        storageGb: p.storageGb ?? null,
        ageMonths: p.ageMonths ?? null,
      })),
    getUserOrders: () => [],
    getShopProfile: ops.getShopProfile,
  });

  const res = await mobii.ask({
    callerKey: 'test-mobii-caller',
    message: 'Phones under ₹20,000 and shop address?',
  });
  assert.equal(res.unknown, false);
  assert.equal(res.suggestedAction, 'home');
  assert.match(res.reply, /MG Road Bengaluru/);
  assert.ok(capturedSysInstr.includes('GetSetMobiles Central'));
});

test('Customer pre-shipping cancelOrder, reservation arrival/waiver/removal & strict non-double refund rules', async () => {
  const now = Date.UTC(2026, 11, 25, 10, 0, 0);
  const opsRef = {
    shopProfile: undefined as
      | ReturnType<ReturnType<typeof createOperationsEngine>['getShopProfile']>
      | undefined,
  };
  const payments = createPaymentEngine({
    nowFn: () => now,
    getShopProfile: () => opsRef.shopProfile!,
  });
  const ops = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
    nowFn: () => now,
  });
  opsRef.shopProfile = ops.updateShopProfile({
    ownerName: 'Balesh M',
    shopName: 'GetSetMobiles Koramangala',
    fullAddress: '88 80 Feet Road, Koramangala, Bengaluru 560034',
    phone: '+91 80000 12345',
    hours: '10:30 AM – 8:30 PM',
  });

  const catalog = payments.getCatalogState(null, false);
  const availIds = Object.entries(catalog)
    .filter(([, p]) => p.status === 'Available')
    .map(([id]) => Number(id));
  assert.ok(availIds.length >= 3);

  // 1) Full order cancelled strictly BEFORE shipping (trackingStep === 0)
  const buyOrder = await payments.createOrder({
    userId: 'buyer-1',
    userEmail: 'buyer1@test.local',
    phoneId: availIds[0],
    mode: 'buy',
    paymentMethod: 'UPI',
    pinCode: '560034',
  });
  const buySig = payments.createSimulatedSignedPayment('buyer-1', buyOrder.order.internalOrderId);
  const paidBuy = payments.verifyPayment({
    userId: 'buyer-1',
    internalOrderId: buyOrder.order.internalOrderId,
    ...buySig,
  });
  assert.equal(paidBuy.bill?.shopName, 'GetSetMobiles Koramangala');
  assert.equal(paidBuy.bill?.shopAddress, '88 80 Feet Road, Koramangala, Bengaluru 560034');

  const cancelledOrder = payments.cancelOrder('buyer-1', paidBuy.internalOrderId, {
    reason: 'Changed mind before dispatch',
  });
  assert.equal(cancelledOrder.order.orderCancelled, true);
  assert.equal(payments.getCatalogState(null, false)[availIds[0]].status, 'Available');

  // Cannot cancel after shipping starts
  const shipOrder = await payments.createOrder({
    userId: 'buyer-1',
    userEmail: 'buyer1@test.local',
    phoneId: availIds[0],
    mode: 'buy',
    paymentMethod: 'Card',
    pinCode: '560034',
  });
  const shipSig = payments.createSimulatedSignedPayment('buyer-1', shipOrder.order.internalOrderId);
  payments.verifyPayment({
    userId: 'buyer-1',
    internalOrderId: shipOrder.order.internalOrderId,
    ...shipSig,
  });
  payments.updateOrderTrackingStep(shipOrder.order.internalOrderId, 1);
  assert.throws(
    () => payments.cancelOrder('buyer-1', shipOrder.order.internalOrderId),
    (err: unknown) =>
      err instanceof PaymentServiceError &&
      err.statusCode === 409 &&
      err.code === 'already_shipped',
  );

  // 2) Normal reservation cancel deducts 30% (₹150) & refunds ₹350, and blocks double refund
  const rsv1 = await payments.createOrder({
    userId: 'buyer-2',
    userEmail: 'buyer2@test.local',
    phoneId: availIds[1],
    mode: 'reserve',
    paymentMethod: 'UPI',
    customerInfo: { customerName: 'Riya Sharma', mobile: '9876543210', address: 'Bengaluru' },
  });
  const rsv1Sig = payments.createSimulatedSignedPayment('buyer-2', rsv1.order.internalOrderId);
  payments.verifyPayment({
    userId: 'buyer-2',
    internalOrderId: rsv1.order.internalOrderId,
    ...rsv1Sig,
  });
  const cancelledRsv = payments.cancelReservation('buyer-2', rsv1.order.internalOrderId);
  assert.equal(cancelledRsv.reservation.cancellationFeeInr, RESERVATION_CANCEL_FEE_INR);
  assert.equal(cancelledRsv.reservation.refundAmountInr, RESERVATION_REFUND_INR);

  const refunded = payments.recordReservationRefund(
    rsv1.order.internalOrderId,
    'Online (test mode)',
  );
  assert.equal(refunded.reservation.refundStatus, 'refunded');
  assert.equal(refunded.reservation.refundMethod, 'Online (test mode)');

  // Strictly refuse second refund!
  assert.throws(
    () => payments.recordReservationRefund(rsv1.order.internalOrderId, 'Cash'),
    (err: unknown) =>
      err instanceof PaymentServiceError &&
      err.statusCode === 409 &&
      err.code === 'already_refunded',
  );

  // 3) Arrived at shop -> Owner waives ₹150 deduction with mandatory reason -> full ₹500 refund
  const rsv2 = await payments.createOrder({
    userId: 'buyer-3',
    userEmail: 'buyer3@test.local',
    phoneId: availIds[1],
    mode: 'reserve',
    paymentMethod: 'UPI',
    customerInfo: { customerName: 'Arjun', mobile: '9811122233', address: 'Indiranagar' },
  });
  const rsv2Sig = payments.createSimulatedSignedPayment('buyer-3', rsv2.order.internalOrderId);
  payments.verifyPayment({
    userId: 'buyer-3',
    internalOrderId: rsv2.order.internalOrderId,
    ...rsv2Sig,
  });
  payments.markReservationArrived(rsv2.order.internalOrderId);
  const waived = payments.waiveReservationDeduction(
    rsv2.order.internalOrderId,
    'Customer arrived on time and inspected unit in person',
  );
  assert.equal(waived.reservation.feeWaived, true);
  assert.equal(waived.reservation.cancellationFeeInr, 0);
  assert.equal(waived.reservation.refundAmountInr, RESERVE_TOKEN_INR);

  // 4) Admin removal: mandatory reason, unlocks phone, no ₹150 deduction, creates notification
  const rsv3 = await payments.createOrder({
    userId: 'buyer-4',
    userEmail: 'buyer4@test.local',
    phoneId: availIds[2],
    mode: 'reserve',
    paymentMethod: 'UPI',
    customerInfo: { customerName: 'Kiran Nair', mobile: '9822233344', address: 'HSR Layout, Bengaluru' },
  });
  const rsv3Sig = payments.createSimulatedSignedPayment('buyer-4', rsv3.order.internalOrderId);
  payments.verifyPayment({
    userId: 'buyer-4',
    internalOrderId: rsv3.order.internalOrderId,
    ...rsv3Sig,
  });
  const removed = payments.adminRemoveReservation(
    rsv3.order.internalOrderId,
    'Device failed secondary battery health check before handover',
  );
  assert.equal(removed.reservation.removedByAdmin, true);
  assert.equal(removed.reservation.cancellationFeeInr, 0);
  assert.equal(removed.reservation.refundAmountInr, RESERVE_TOKEN_INR);
  assert.equal(payments.getCatalogState(null, false)[availIds[2]].status, 'Available');
  assert.equal(removed.userNotification.userId, 'buyer-4');

  // 5) Verified-buyer-only ratings & reviews + admin moderation
  assert.throws(
    () =>
      ops.createPhoneReview({
        userId: 'buyer-2',
        userName: 'Non Buyer',
        phoneId: availIds[0],
        rating: 5,
        comment: 'Never bought this unit',
      }),
    (err: unknown) =>
      err instanceof OperationServiceError &&
      err.statusCode === 403 &&
      err.code === 'verified_buyer_required',
  );

  const review = ops.createPhoneReview({
    userId: 'buyer-1',
    userName: 'Buyer One',
    phoneId: availIds[0],
    rating: 5,
    comment: 'Clean display and battery checked out accurately.',
  });
  assert.equal(review.rating, 5);
  assert.equal(ops.listPhoneReviews(availIds[0]).length, 1);

  assert.throws(
    () => ops.moderatePhoneReview({ reviewId: review.id, hidden: true, hideReason: '' }),
    (err: unknown) =>
      err instanceof OperationServiceError &&
      err.statusCode === 400 &&
      err.code === 'reason_required',
  );
  ops.moderatePhoneReview({
    reviewId: review.id,
    hidden: true,
    hideReason: 'Contains abusive language',
  });
  assert.equal(ops.listPhoneReviews(availIds[0]).length, 0);
  assert.equal(ops.listAllReviewsForAdmin().length, 1);

  // 6) Admin customers summary masks phone number
  const customers = ops.getAdminCustomers(payments.getPaidOrders());
  const r2Cust = customers.find((c) => c.userId === 'buyer-2');
  assert.ok(r2Cust);
  assert.equal(r2Cust.mobileMasked, 'XXXXXX3210');
});

test('Phone media files exist locally with recorded licenses and zero GSMArena or wrong-model stock assets', () => {
  for (const media of Object.values(LICENSED_PHONE_MEDIA)) {
    assert.ok(media.license, `Missing license for ${media.modelName}`);
    assert.ok(media.sourcePageUrl.startsWith('https://'), `Missing source URL for ${media.modelName}`);
    const diskPath = path.resolve(process.cwd(), 'public', media.localPath.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing downloaded asset at ${diskPath}`);
  }

  for (const phone of SAMPLE_PHONES) {
    assert.ok(!JSON.stringify(phone).includes('GSMArena'));
    assert.ok(!JSON.stringify(phone).includes('phone_sapphire_'));
  }
});
