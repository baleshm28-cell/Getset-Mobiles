import assert from 'node:assert/strict';
import {
  createPaymentEngine,
  PaymentServiceError,
  RESERVATION_CANCEL_FEE_INR,
  RESERVATION_HOLD_MS,
  RESERVATION_REFUND_INR,
  validateAndMaskImei,
} from '../server/payments.ts';
import { createOperationsEngine, OperationServiceError } from '../server/operations.ts';

async function runTests() {
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  const customer = {
    customerName: 'Asha Rao',
    mobile: '9876543210',
    address: '42 MG Road, Bengaluru 560001',
  };

  async function reserveAndVerify(
    engine: ReturnType<typeof createPaymentEngine>,
    userId: string,
    phoneId: number,
  ) {
    const created = await engine.createOrder({
      userId,
      userEmail: `${userId}@example.com`,
      phoneId,
      mode: 'reserve',
      paymentMethod: 'UPI',
      customerInfo: customer,
      reservationTermsAccepted: true,
    });
    const signed = engine.createSimulatedSignedPayment(userId, created.order.internalOrderId);
    return engine.verifyPayment({
      userId,
      internalOrderId: created.order.internalOrderId,
      razorpayOrderId: signed.razorpayOrderId,
      razorpayPaymentId: signed.razorpayPaymentId,
      razorpaySignature: signed.razorpaySignature,
    });
  }

  await test('1. Reserve requires explicit agreement when reservationTermsAccepted is false', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    await assert.rejects(
      () =>
        engine.createOrder({
          userId: 'buyer-a',
          userEmail: 'a@example.com',
          phoneId: 1,
          mode: 'reserve',
          paymentMethod: 'UPI',
          customerInfo: customer,
          reservationTermsAccepted: false,
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 400,
    );
  });

  await test('2. Reservation sets exact 24h server-clock window and auto-expires unlocking phone', async () => {
    let clock = 1_700_000_000_000;
    const engine = createPaymentEngine({
      razorpayKeyId: '',
      razorpayKeySecret: '',
      nowFn: () => clock,
    });

    const verified = await reserveAndVerify(engine, 'buyer-a', 1);
    assert.equal(verified.reservationStatus, 'Reserved');
    assert.equal(verified.reservedAt, clock);
    assert.equal(verified.expiresAt, clock + RESERVATION_HOLD_MS);
    assert.equal(engine.getCatalogState('buyer-b')[1].status, 'Reserved');

    // Still active 1 second before expiry
    clock += RESERVATION_HOLD_MS - 1000;
    assert.equal(engine.getCatalogState('buyer-b')[1].status, 'Reserved');

    // At 24h mark -> auto-expires, unlocks phone, refundStatus=tbd, stops balance payment
    clock += 1000;
    const catAfter = engine.getCatalogState('buyer-b');
    assert.equal(catAfter[1].status, 'Available');

    const mine = engine.listOrdersByUser('buyer-a');
    const expiredRes = mine.find((o) => o.internalOrderId === verified.internalOrderId);
    assert.ok(expiredRes);
    assert.equal(expiredRes.reservationStatus, 'Expired');
    assert.equal(expiredRes.refundStatus, 'tbd');
    assert.equal(expiredRes.bill?.status, 'Expired');

    // Balance payment must be rejected after expiry
    await assert.rejects(
      () =>
        engine.createOrder({
          userId: 'buyer-a',
          userEmail: 'a@example.com',
          phoneId: 1,
          mode: 'balance',
          paymentMethod: 'UPI',
          pinCode: '560001',
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );
  });

  await test('3. Cancel within 24h deducts 30% (Rs 150), refunds Rs 350, unlocks phone, updates bill', async () => {
    let clock = 1_700_000_000_000;
    const engine = createPaymentEngine({
      razorpayKeyId: '',
      razorpayKeySecret: '',
      nowFn: () => clock,
    });

    const verified = await reserveAndVerify(engine, 'buyer-a', 2);
    clock += 2 * 60 * 60 * 1000; // 2 hours later

    // Non-owner cannot cancel
    assert.throws(
      () => engine.cancelReservation('buyer-b', verified.internalOrderId),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 403,
    );

    const { reservation } = engine.cancelReservation('buyer-a', verified.internalOrderId);
    assert.equal(reservation.reservationStatus, 'Cancelled');
    assert.equal(reservation.cancellationFeeInr, RESERVATION_CANCEL_FEE_INR);
    assert.equal(reservation.refundAmountInr, RESERVATION_REFUND_INR);
    assert.equal(reservation.refundStatus, 'processing');
    assert.ok(reservation.refundRefId);
    assert.equal(reservation.bill?.status, 'Cancelled');
    assert.equal(reservation.bill?.refundAmountInr, 350);
    assert.equal(engine.getCatalogState('buyer-b')[2].status, 'Available');

    // Cannot cancel twice
    assert.throws(
      () => engine.cancelReservation('buyer-a', verified.internalOrderId),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );
  });

  await test('4. Cancel blocked after 24h expiry', async () => {
    let clock = 1_700_000_000_000;
    const engine = createPaymentEngine({
      razorpayKeyId: '',
      razorpayKeySecret: '',
      nowFn: () => clock,
    });
    const verified = await reserveAndVerify(engine, 'buyer-a', 4);
    clock += RESERVATION_HOLD_MS + 1;
    assert.throws(
      () => engine.cancelReservation('buyer-a', verified.internalOrderId),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );
  });

  await test('5. Balance payment completes reservation (stops timer) and creates tracked full Order', async () => {
    let clock = 1_700_000_000_000;
    const engine = createPaymentEngine({
      razorpayKeyId: '',
      razorpayKeySecret: '',
      nowFn: () => clock,
    });
    const reserved = await reserveAndVerify(engine, 'buyer-a', 1);

    // Tracking update must fail on reservation
    assert.throws(
      () => engine.updateOrderTrackingStep(reserved.internalOrderId, 1),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );

    clock += 60 * 60 * 1000;
    const balCreated = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 1,
      mode: 'balance',
      paymentMethod: 'Card',
      pinCode: '560001',
    });
    assert.equal(balCreated.order.amountInr, balCreated.order.serverPriceInr - 500);
    const signed = engine.createSimulatedSignedPayment('buyer-a', balCreated.order.internalOrderId);
    const fullOrder = engine.verifyPayment({
      userId: 'buyer-a',
      internalOrderId: balCreated.order.internalOrderId,
      razorpayOrderId: signed.razorpayOrderId,
      razorpayPaymentId: signed.razorpayPaymentId,
      razorpaySignature: signed.razorpaySignature,
    });
    assert.equal(fullOrder.trackingStep, 0);
    assert.ok(fullOrder.invoiceNo);
    assert.equal(engine.getCatalogState('buyer-b')[1].status, 'Sold');

    // Original reservation is Completed and linked
    const updatedRes = engine
      .listOrdersByUser('buyer-a')
      .find((o) => o.internalOrderId === reserved.internalOrderId);
    assert.ok(updatedRes);
    assert.equal(updatedRes.reservationStatus, 'Completed');
    assert.equal(updatedRes.convertedOrderId, fullOrder.internalOrderId);

    // Admin can advance 4-step delivery tracking on full order (0..3)
    const shipped = engine.updateOrderTrackingStep(fullOrder.internalOrderId, 1);
    assert.equal(shipped.trackingStep, 1);
    const delivered = engine.updateOrderTrackingStep(fullOrder.internalOrderId, 3);
    assert.equal(delivered.trackingStep, 3);
  });

  await test('6. Admin can mark active reservation as collected (Completed + Sold)', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const reserved = await reserveAndVerify(engine, 'buyer-a', 2);
    const { reservation } = engine.markReservationCollected(reserved.internalOrderId);
    assert.equal(reservation.reservationStatus, 'Completed');
    assert.equal(reservation.collectedByAdmin, true);
    assert.equal(engine.getCatalogState('buyer-b')[2].status, 'Sold');
  });

  await test('7. IMEI validator enforces Luhn 15-digit check and returns only masked value', () => {
    // Valid Luhn 15-digit test IMEI
    const valid = validateAndMaskImei('490154203237518');
    assert.equal(valid.valid, true);
    assert.equal(valid.imeiMasked.includes('542032'), false, 'Middle digits must be masked');
    assert.ok(valid.imeiMasked.endsWith('7518'));

    const short = validateAndMaskImei('123456');
    assert.equal(short.valid, false);

    const badCheck = validateAndMaskImei('490154203237519');
    assert.equal(badCheck.valid, false);
  });

  await test('8. Listing reports require admin to list and can be marked Reviewed', () => {
    const ops = createOperationsEngine({
      getOrderById: () => undefined,
      getPaidOrders: () => [],
    });
    const created = ops.createListingReport({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 1,
      phoneName: 'Motorola Edge 40',
      reason: 'Missing or misleading photo',
      details: 'Please add actual unit back photo.',
    });
    assert.equal(created.status, 'Open');

    assert.throws(
      () => ops.listListingReports(false),
      (err: unknown) => err instanceof OperationServiceError && err.statusCode === 403,
    );

    const list = ops.listListingReports(true);
    assert.equal(list.length, 1);

    const reviewed = ops.markListingReportReviewed(created.id);
    assert.equal(reviewed.status, 'Reviewed');
  });

  console.log(`\nALL ${passed} RESERVATION LIFECYCLE TESTS PASSED`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
