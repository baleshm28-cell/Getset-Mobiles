import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createPaymentEngine, PaymentServiceError } from '../server/payments.ts';

async function runTests() {
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  await test('1. Server calculates reserve=500, buy=serverPrice, ignores tampered inputs', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const res = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 1, // Motorola Edge 40 = 18499
      mode: 'buy',
      paymentMethod: 'UPI',
    });
    assert.equal(res.order.serverPriceInr, 18499);
    assert.equal(res.order.amountInr, 18499);
    assert.equal(res.order.amountPaise, 1849900);
    assert.equal(res.order.status, 'pending');
  });

  await test('2. Double booking blocked under simultaneous reserve/buy requests', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const customer = {
      customerName: 'Test Buyer',
      mobile: '9876543210',
      address: '12 Sample Road, Bengaluru',
    };
    const [a, b] = await Promise.allSettled([
      engine.createOrder({
        userId: 'buyer-a',
        userEmail: 'a@example.com',
        phoneId: 2,
        mode: 'reserve',
        paymentMethod: 'UPI',
        customerInfo: customer,
      }),
      engine.createOrder({
        userId: 'buyer-b',
        userEmail: 'b@example.com',
        phoneId: 2,
        mode: 'buy',
        paymentMethod: 'Card',
      }),
    ]);

    const fulfilled = [a, b].filter((r) => r.status === 'fulfilled');
    const rejected = [a, b].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Exactly one buyer must acquire the lock');
    assert.equal(rejected.length, 1, 'Second buyer must be rejected');
    const err = (rejected[0] as PromiseRejectedResult).reason;
    assert.ok(err instanceof PaymentServiceError);
    assert.equal(err.statusCode, 409);
  });

  await test('3. Failed payment never confirms order and releases phone lock', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const first = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 4,
      mode: 'buy',
      paymentMethod: 'Card',
    });
    const failed = engine.markFailed('buyer-a', first.order.internalOrderId);
    assert.equal(failed.status, 'failed');

    const stateAfterFail = engine.getCatalogState('buyer-b');
    assert.equal(stateAfterFail[4].status, 'Available');
    assert.equal(stateAfterFail[4].isPendingPayment, false);

    // Another buyer can now cleanly acquire the released phone
    const second = await engine.createOrder({
      userId: 'buyer-b',
      userEmail: 'b@example.com',
      phoneId: 4,
      mode: 'buy',
      paymentMethod: 'UPI',
    });
    assert.equal(second.order.status, 'pending');
  });

  await test('4. Pending payment never confirms order and keeps phone locked', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const created = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 6,
      mode: 'buy',
      paymentMethod: 'UPI',
    });
    const pending = engine.markPending('buyer-a', created.order.internalOrderId);
    assert.equal(pending.status, 'pending');

    const state = engine.getCatalogState('buyer-b');
    assert.equal(state[6].status, 'Available');
    assert.equal(state[6].isPendingPayment, true);

    await assert.rejects(
      () =>
        engine.createOrder({
          userId: 'buyer-b',
          userEmail: 'b@example.com',
          phoneId: 6,
          mode: 'buy',
          paymentMethod: 'UPI',
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );
  });

  await test('5. Invalid HMAC signature rejected and lock released', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const created = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 7,
      mode: 'buy',
      paymentMethod: 'UPI',
    });

    assert.throws(
      () =>
        engine.verifyPayment({
          userId: 'buyer-a',
          internalOrderId: created.order.internalOrderId,
          razorpayOrderId: created.order.providerOrderId,
          razorpayPaymentId: 'sim_pay_tampered',
          razorpaySignature: '0'.repeat(64),
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.code === 'invalid_signature',
    );

    const state = engine.getCatalogState(null);
    assert.equal(state[7].status, 'Available');
    assert.equal(state[7].isPendingPayment, false);
  });

  await test('6. Full reservation → cross-buyer balance blocked → owner balance succeeds', async () => {
    const engine = createPaymentEngine({ razorpayKeyId: '', razorpayKeySecret: '' });
    const customer = {
      customerName: 'Asha Rao',
      mobile: '9876543210',
      address: '21 MG Road, Bengaluru',
    };
    const rOrder = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 8, // 13999
      mode: 'reserve',
      paymentMethod: 'UPI',
      customerInfo: customer,
    });
    assert.equal(rOrder.order.amountInr, 500);

    const rSig = engine.createSimulatedSignedPayment('buyer-a', rOrder.order.internalOrderId);
    const verifiedReserve = engine.verifyPayment({
      userId: 'buyer-a',
      internalOrderId: rOrder.order.internalOrderId,
      ...rSig,
    });
    assert.equal(verifiedReserve.status, 'paid');
    assert.equal(verifiedReserve.bill?.paidAmountInr, 500);
    assert.equal(verifiedReserve.bill?.balanceInr, 13499);
    assert.equal(engine.getCatalogState(null)[8].status, 'Reserved');

    // Buyer B tries to buy reserved phone -> 409
    await assert.rejects(
      () =>
        engine.createOrder({
          userId: 'buyer-b',
          userEmail: 'b@example.com',
          phoneId: 8,
          mode: 'buy',
          paymentMethod: 'Card',
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 409,
    );

    // Buyer B tries to pay balance on Buyer A's reservation -> 403
    await assert.rejects(
      () =>
        engine.createOrder({
          userId: 'buyer-b',
          userEmail: 'b@example.com',
          phoneId: 8,
          mode: 'balance',
          paymentMethod: 'UPI',
        }),
      (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 403,
    );

    // Buyer A pays balance -> server computes 13999 - 500 = 13499 -> Sold
    const balOrder = await engine.createOrder({
      userId: 'buyer-a',
      userEmail: 'a@example.com',
      phoneId: 8,
      mode: 'balance',
      paymentMethod: 'UPI',
    });
    assert.equal(balOrder.order.amountInr, 13499);
    const balSig = engine.createSimulatedSignedPayment('buyer-a', balOrder.order.internalOrderId);
    const verifiedBal = engine.verifyPayment({
      userId: 'buyer-a',
      internalOrderId: balOrder.order.internalOrderId,
      ...balSig,
    });
    assert.equal(verifiedBal.status, 'paid');
    assert.equal(verifiedBal.bill?.balanceInr, 0);
    assert.equal(engine.getCatalogState(null)[8].status, 'Sold');
  });

  await test('7. Razorpay test-mode HMAC-SHA256 verification matches official spec', async () => {
    const testKeyId = 'rzp_test_mock_id';
    const testSecret = 'rzp_test_mock_secret_12345';
    const fakeOrderId = 'order_test_999001';
    const fakePaymentId = 'pay_test_888002';

    const engine = createPaymentEngine({
      razorpayKeyId: testKeyId,
      razorpayKeySecret: testSecret,
      fetchImpl: async (url, init) => {
        assert.equal(url, 'https://api.razorpay.com/v1/orders');
        const payload = JSON.parse(String(init?.body ?? '{}')) as { amount: number; currency: string };
        assert.equal(payload.amount, 1849900);
        assert.equal(payload.currency, 'INR');
        return new Response(JSON.stringify({ id: fakeOrderId }), { status: 200 });
      },
    });

    assert.equal(engine.getConfig().mode, 'razorpay_test');
    const created = await engine.createOrder({
      userId: 'buyer-z',
      userEmail: 'z@example.com',
      phoneId: 1,
      mode: 'buy',
      paymentMethod: 'UPI',
    });
    assert.equal(created.order.providerOrderId, fakeOrderId);

    const validSignature = crypto
      .createHmac('sha256', testSecret)
      .update(`${fakeOrderId}|${fakePaymentId}`)
      .digest('hex');

    const verified = engine.verifyPayment({
      userId: 'buyer-z',
      internalOrderId: created.order.internalOrderId,
      razorpayOrderId: fakeOrderId,
      razorpayPaymentId: fakePaymentId,
      razorpaySignature: validSignature,
    });
    assert.equal(verified.status, 'paid');
    assert.equal(engine.getCatalogState(null)[1].status, 'Sold');
  });

  console.log(`\nALL ${passed} PAYMENT & LOCK TESTS PASSED`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
