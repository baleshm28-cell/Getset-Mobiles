import assert from 'node:assert/strict';
import {
  createOperationsEngine,
  OperationServiceError,
  RETURN_WINDOW_MS,
} from '../server/operations.ts';
import { createPaymentEngine } from '../server/payments.ts';

function expectOpError(
  fn: () => unknown,
  statusCode: number,
  code: string,
  label: string,
) {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof OperationServiceError, `${label}: expected OperationServiceError`);
  assert.equal(caught.statusCode, statusCode, `${label}: expected HTTP ${statusCode}, got ${caught.statusCode}`);
  assert.equal(caught.code, code, `${label}: expected code ${code}, got ${caught.code}`);
}

async function runTests() {
  let now = Date.UTC(2026, 11, 20, 10, 0, 0);
  const clock = () => now;

  const payments = createPaymentEngine({ nowFn: clock });
  const ops = createOperationsEngine({
    getOrderById: payments.getOrderById,
    getPaidOrders: payments.getPaidOrders,
    nowFn: clock,
  });

  // Helper: create & verify a simulated payment order on the server
  async function completePaidOrder(params: {
    userId: string;
    userEmail: string;
    phoneId: number;
    mode: 'buy' | 'reserve' | 'balance';
    customerInfo?: { customerName: string; mobile: string; address: string };
  }) {
    const created = await payments.createOrder({
      ...params,
      paymentMethod: 'UPI',
    });
    const signed = payments.createSimulatedSignedPayment(
      params.userId,
      created.order.internalOrderId,
    );
    return payments.verifyPayment({
      userId: params.userId,
      internalOrderId: created.order.internalOrderId,
      ...signed,
    });
  }

  // ---- Test 1: Real-order sales reports start at zero (no fake numbers) ----
  const emptyWeekly = ops.getSalesReport('weekly');
  assert.equal(emptyWeekly.totalPaidOrders, 0);
  assert.equal(emptyWeekly.revenueInr, 0);
  assert.equal(emptyWeekly.refundTotals, 'TBD');
  expectOpError(() => ops.getSalesReport('yearly'), 400, 'invalid_period', 'invalid report period');
  console.log('PASS 1: Empty real-order sales report returns 0 orders, ₹0 revenue, refundTotals TBD');

  // ---- Test 2: Delivery PIN check (2-3 day message, outside zone, malformed) ----
  const pinOk = ops.checkDeliveryPin('560001');
  assert.equal(pinOk.serviceable, true);
  assert.equal(pinOk.etaDays, '2 to 3 days');
  assert.match(pinOk.message, /2 to 3 days/i);
  assert.equal(pinOk.isSampleRegistry, true);

  const pinOut = ops.checkDeliveryPin('999999');
  assert.equal(pinOut.serviceable, false);
  assert.equal(pinOut.etaDays, null);

  expectOpError(() => ops.checkDeliveryPin('5600'), 400, 'invalid_pin', 'short PIN');
  expectOpError(() => ops.checkDeliveryPin('56A001'), 400, 'invalid_pin', 'alpha PIN');
  console.log('PASS 2: Delivery PIN check validates format & returns 2 to 3 days for sample supported PINs');

  // ---- Test 3: Create real verified orders + failed/pending orders ----
  const paidBuyA = await completePaidOrder({
    userId: 'user-a',
    userEmail: 'alice@example.com',
    phoneId: 1,
    mode: 'buy',
  });
  const paidBuyB = await completePaidOrder({
    userId: 'user-b',
    userEmail: 'bob@example.com',
    phoneId: 2,
    mode: 'buy',
  });
  const paidReserveC = await completePaidOrder({
    userId: 'user-a',
    userEmail: 'alice@example.com',
    phoneId: 4,
    mode: 'reserve',
    customerInfo: {
      customerName: 'Alice Test',
      mobile: '9876543210',
      address: '12 Sample Road, Bengaluru',
    },
  });
  const paidBalanceC = await completePaidOrder({
    userId: 'user-a',
    userEmail: 'alice@example.com',
    phoneId: 4,
    mode: 'balance',
  });

  // Also create a failed order and a pending order — neither should count in sales report
  const failedAttempt = await payments.createOrder({
    userId: 'user-b',
    userEmail: 'bob@example.com',
    phoneId: 6,
    mode: 'buy',
    paymentMethod: 'Card',
  });
  payments.markFailed('user-b', failedAttempt.order.internalOrderId, 'Card declined');

  const pendingAttempt = await payments.createOrder({
    userId: 'user-b',
    userEmail: 'bob@example.com',
    phoneId: 7,
    mode: 'buy',
    paymentMethod: 'UPI',
  });
  payments.markPending('user-b', pendingAttempt.order.internalOrderId);

  // ---- Test 4: 24-hour return requests & ownership/status guards ----
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        orderId: paidBuyA.internalOrderId,
        reason: 'no',
      }),
    400,
    'invalid_reason',
    'short return reason',
  );
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        orderId: 'GSM-NOPE',
        reason: 'Missing order test',
      }),
    404,
    'order_not_found',
    'missing order',
  );
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-b',
        userEmail: 'bob@example.com',
        orderId: paidBuyA.internalOrderId,
        reason: 'Trying to return another buyer order',
      }),
    403,
    'forbidden',
    'non-owner return blocked',
  );
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-b',
        userEmail: 'bob@example.com',
        orderId: failedAttempt.order.internalOrderId,
        reason: 'Failed payment return attempt',
      }),
    409,
    'order_not_paid',
    'failed order return blocked',
  );
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-b',
        userEmail: 'bob@example.com',
        orderId: pendingAttempt.order.internalOrderId,
        reason: 'Pending payment return attempt',
      }),
    409,
    'order_not_paid',
    'pending order return blocked',
  );
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        orderId: paidReserveC.internalOrderId,
        reason: 'Trying to return reservation token',
      }),
    409,
    'reservation_not_returnable',
    'reservation token return blocked',
  );

  // Valid return within 24h by owner A
  const retA = ops.createReturnRequest({
    userId: 'user-a',
    userEmail: 'alice@example.com',
    orderId: paidBuyA.internalOrderId,
    reason: 'Speaker volume is lower than expected',
  });
  assert.equal(retA.status, 'requested');
  assert.equal(retA.refundRule, 'TBD');

  // Duplicate return blocked
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        orderId: paidBuyA.internalOrderId,
        reason: 'Duplicate return request test',
      }),
    409,
    'duplicate_return',
    'duplicate return blocked',
  );

  // Valid return within 24h by owner B (we'll reject it)
  const retB = ops.createReturnRequest({
    userId: 'user-b',
    userEmail: 'bob@example.com',
    orderId: paidBuyB.internalOrderId,
    reason: 'Changed mind after purchase',
  });
  assert.equal(retB.status, 'requested');

  // Isolation check: User A only sees A's return, Admin sees both
  assert.equal(ops.listReturns('user-a', false).length, 1);
  assert.equal(ops.listReturns('user-a', false)[0].id, retA.id);
  assert.equal(ops.listReturns('user-b', false).length, 1);
  assert.equal(ops.listReturns('admin-uid', true).length, 2);
  console.log('PASS 3: Return request ownership, paid status, duplicate check, and list isolation verified');

  // ---- Test 5: Admin return decisions & strict state transition lock ----
  const decidedA = ops.decideReturn({
    returnId: retA.id,
    status: 'accepted',
    adminNote: 'Inspection scheduled; refund details TBD.',
  });
  assert.equal(decidedA.status, 'accepted');
  assert.equal(decidedA.refundRule, 'TBD');
  assert.ok(decidedA.decidedAt !== null);

  const decidedB = ops.decideReturn({
    returnId: retB.id,
    status: 'rejected',
    adminNote: 'Outside policy criteria (TBD).',
  });
  assert.equal(decidedB.status, 'rejected');

  expectOpError(
    () => ops.decideReturn({ returnId: retA.id, status: 'rejected' }),
    409,
    'already_decided',
    'cannot flip accepted return to rejected',
  );
  console.log('PASS 4: Return decisions enforce requested -> accepted/rejected and block double decisions');

  // ---- Test 6: 24-hour window expiry check (clock moves +25h) ----
  now += RETURN_WINDOW_MS + 60 * 60 * 1000;
  expectOpError(
    () =>
      ops.createReturnRequest({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        orderId: paidBalanceC.internalOrderId,
        reason: 'Requesting return after 25 hours',
      }),
    409,
    'return_window_expired',
    'return window expired after 24h',
  );
  console.log('PASS 5: Return request rejected cleanly after 24-hour window closes');

  // ---- Test 7: 24x7 Support tickets, visibility isolation, and admin reply transition ----
  expectOpError(
    () =>
      ops.createSupportTicket({
        userId: 'user-a',
        userEmail: 'alice@example.com',
        message: 'hi',
      }),
    400,
    'invalid_message',
    'short support message',
  );

  const tA = ops.createSupportTicket({
    userId: 'user-a',
    userEmail: 'alice@example.com',
    message: 'When will my phone be dispatched?',
  });
  const tB = ops.createSupportTicket({
    userId: 'user-b',
    userEmail: 'bob@example.com',
    message: 'Is PIN 560001 eligible for 2 to 3 day delivery?',
  });
  assert.equal(tA.status, 'Open');
  assert.equal(tB.status, 'Open');

  assert.equal(ops.listSupportTickets('user-a', false).length, 1);
  assert.equal(ops.listSupportTickets('user-a', false)[0].id, tA.id);
  assert.equal(ops.listSupportTickets('admin-uid', true).length, 2);

  expectOpError(
    () => ops.replySupportTicket({ ticketId: tA.id, reply: '   ' }),
    400,
    'invalid_reply',
    'empty admin reply rejected',
  );

  const repliedA = ops.replySupportTicket({
    ticketId: tA.id,
    reply: 'Your order is confirmed; exact dispatch slot is TBD.',
  });
  assert.equal(repliedA.status, 'Replied');
  assert.ok(repliedA.repliedAt !== null);

  expectOpError(
    () => ops.replySupportTicket({ ticketId: tA.id, reply: 'Second reply' }),
    409,
    'already_replied',
    'double admin reply blocked',
  );
  console.log('PASS 6: Support tickets enforce ownership isolation and Open -> Replied transitions');

  // ---- Test 8: Real-order weekly & monthly sales report accuracy ----
  const expectedRevenue =
    paidBuyA.amountInr +
    paidBuyB.amountInr +
    paidReserveC.amountInr +
    paidBalanceC.amountInr;

  const weekly = ops.getSalesReport('weekly');
  assert.equal(weekly.totalPaidOrders, 4);
  assert.equal(weekly.fullPurchases, 2);
  assert.equal(weekly.reservations, 1);
  assert.equal(weekly.balanceCompletions, 1);
  assert.equal(weekly.revenueInr, expectedRevenue);
  assert.equal(weekly.returnsRequested, 0);
  assert.equal(weekly.returnsAccepted, 1);
  assert.equal(weekly.returnsRejected, 1);
  assert.equal(weekly.refundTotals, 'TBD');
  assert.equal(weekly.buckets.length, 7);

  const monthly = ops.getSalesReport('monthly');
  assert.equal(monthly.totalPaidOrders, 4);
  assert.equal(monthly.revenueInr, expectedRevenue);
  assert.equal(monthly.buckets.length, 4);
  assert.equal(monthly.refundTotals, 'TBD');
  console.log(`PASS 7: Weekly & monthly sales reports exact from real orders (4 paid, ₹${expectedRevenue}, failed/pending excluded, refunds TBD)`);

  console.log('\nALL 7 STAGE 9 TESTS PASSED.');
}

void runTests().catch((err) => {
  console.error('Stage 9 test failed:', err);
  process.exit(1);
});
