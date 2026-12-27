import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createPriceEstimatorEngine, EstimatorServiceError } from '../server/estimator.ts';
import { createMaintenanceEngine, MaintenanceServiceError } from '../server/maintenance.ts';
import { createMobiiEngine } from '../server/mobii.ts';
import { createPaymentEngine, PaymentServiceError } from '../server/payments.ts';

test('Phase 5: markPending refuses resurrection from failed/expired states and stays idempotent on paid', async () => {
  const payments = createPaymentEngine();
  const catalog = payments.getCatalogState(null, false);
  const availableIds = Object.entries(catalog)
    .filter(([, p]) => p.status === 'Available')
    .map(([id]) => Number(id));
  assert.ok(availableIds.length >= 2);

  // Created -> pending succeeds
  const created = await payments.createOrder({
    userId: 'p5-user-1',
    userEmail: 'p5-1@test.local',
    phoneId: availableIds[0],
    mode: 'buy',
    paymentMethod: 'UPI',
    pinCode: '560001',
  });
  const pending = payments.markPending('p5-user-1', created.order.internalOrderId);
  assert.equal(pending.status, 'pending');

  // Pending -> failed -> pending MUST throw 409
  const failed = payments.markFailed('p5-user-1', created.order.internalOrderId, 'User cancelled');
  assert.equal(failed.status, 'failed');
  assert.throws(
    () => payments.markPending('p5-user-1', created.order.internalOrderId),
    (err: unknown) =>
      err instanceof PaymentServiceError &&
      err.statusCode === 409 &&
      err.code === 'invalid_status_transition',
  );

  // Paid order stays paid idempotently
  const buyPaid = await payments.createOrder({
    userId: 'p5-user-2',
    userEmail: 'p5-2@test.local',
    phoneId: availableIds[1],
    mode: 'buy',
    paymentMethod: 'UPI',
    pinCode: '560001',
  });
  const sig = payments.createSimulatedSignedPayment('p5-user-2', buyPaid.order.internalOrderId);
  payments.verifyPayment({
    userId: 'p5-user-2',
    internalOrderId: buyPaid.order.internalOrderId,
    razorpayOrderId: buyPaid.order.providerOrderId,
    razorpayPaymentId: sig.razorpayPaymentId,
    razorpaySignature: sig.razorpaySignature,
  });
  const afterPending = payments.markPending('p5-user-2', buyPaid.order.internalOrderId);
  assert.equal(afterPending.status, 'paid');
});

test('Phase 5: estimator rejects excessive originalPriceInr (> 500000) and invalid list elements', async () => {
  const estimator = createPriceEstimatorEngine({
    getPaidOrders: () => [],
    aiClient: null,
  });

  await assert.rejects(
    () =>
      estimator.calculateEstimate({
        brand: 'Apple',
        model: 'iPhone 14',
        storageGb: 128,
        ramGb: 6,
        ageMonths: 12,
        condition: 'Good',
        repairs: ['none'],
        accessories: ['box'],
        originalPriceInr: 999_999,
      }),
    (err: unknown) =>
      err instanceof EstimatorServiceError &&
      err.statusCode === 400 &&
      err.code === 'INVALID_ORIGINAL_PRICE',
  );

  await assert.rejects(
    () =>
      estimator.calculateEstimate({
        brand: 'Apple',
        model: 'iPhone 14',
        storageGb: 128,
        ramGb: 6,
        ageMonths: 12,
        condition: 'Good',
        repairs: ['none'],
        accessories: ['box'],
        originalPriceInr: -100,
      }),
    (err: unknown) =>
      err instanceof EstimatorServiceError &&
      err.statusCode === 400 &&
      err.code === 'INVALID_ORIGINAL_PRICE',
  );

  const ok = await estimator.calculateEstimate({
    brand: 'Apple',
    model: 'iPhone 14',
    storageGb: 128,
    ramGb: 6,
    ageMonths: 12,
    condition: 'Good',
    repairs: [{ bad: true } as unknown as 'none', 'none'],
    accessories: [123 as unknown as 'box', 'box'],
    originalPriceInr: 79_900,
  });
  assert.ok(ok.recommendedInr > 0 && ok.recommendedInr <= 500_000);
});

test('Phase 5: Mobii blocks sensitive messages before caching in duplicate-guard state', async () => {
  let modelCalls = 0;
  const mobii = createMobiiEngine({
    client: {
      interactions: {
        create: async () => {
          modelCalls += 1;
          return { output_text: 'Safe reply' };
        },
      },
    },
    apiKey: 'dummy-test-key',
    getListings: () => [],
    getFallbackFaqs: () => [],
  });

  // Repeating the same sensitive message immediately should return safety-guard (NOT duplicate_request 429)
  // proving the sensitive text was never stored in lastSubmission!
  const first = await mobii.ask({
    callerKey: 'sens-user-1',
    message: 'My OTP is 123456 please help',
    userId: null,
  });
  assert.equal(first.model, 'safety-guard');

  const second = await mobii.ask({
    callerKey: 'sens-user-1',
    message: 'My OTP is 123456 please help',
    userId: null,
  });
  assert.equal(second.model, 'safety-guard');
  assert.equal(modelCalls, 0);
});

test('Phase 5/6: maintenance developer unlock expires after TTL and clears count', () => {
  let now = 1_750_000_000_000;
  const maintenance = createMaintenanceEngine({
    nowFn: () => now,
    unlockTtlMs: 30 * 60 * 1000, // 30 min test TTL
  });

  const { accessKey } = maintenance.enableMaintenance();
  const unlocked = maintenance.verifyDeveloperKey({
    uid: 'dev-1',
    isDeveloper: true,
    enteredKey: accessKey,
  });
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.expiresAt, now + 30 * 60 * 1000);
  assert.equal(maintenance.getAdminStatus().activeDeveloperCount, 1);

  // Works just before expiry
  now += 29 * 60 * 1000;
  const status = maintenance.recordDeveloperUpdate({
    uid: 'dev-1',
    isDeveloper: true,
    note: 'Deploying index patch',
  });
  assert.equal(status.lastDevNote, 'Deploying index patch');

  // Expires after TTL
  now += 2 * 60 * 1000;
  assert.throws(
    () =>
      maintenance.recordDeveloperUpdate({
        uid: 'dev-1',
        isDeveloper: true,
        note: 'Late update',
      }),
    (err: unknown) =>
      err instanceof MaintenanceServiceError &&
      err.statusCode === 403 &&
      err.code === 'unlock_expired',
  );
  assert.equal(maintenance.getAdminStatus().activeDeveloperCount, 0);
});

test('Phase 6: every /api/admin/* route and privileged mutation enforces requireAuth + requireBootstrappedAdmin', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  const routeRegex = /app\.(get|post|put|patch|delete)\s*\(\s*(['"`])([^'"`]+)\2([\s\S]{0,220}?)(?:async\s*)?\(/g;
  const discovered: Array<{ method: string; path: string; middleware: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = routeRegex.exec(src)) !== null) {
    discovered.push({
      method: match[1].toUpperCase(),
      path: match[3],
      middleware: match[4],
    });
  }

  assert.ok(discovered.length >= 30, `Expected >= 30 routes, found ${discovered.length}`);

  const adminRoutes = discovered.filter(
    (r) =>
      r.path.startsWith('/api/admin/') ||
      r.path.startsWith('/api/maintenance/admin/') ||
      r.path === '/api/payments/sync-admin-phone' ||
      r.path === '/api/payments/reset-demo' ||
      r.path === '/api/reports/sales' ||
      r.path === '/api/estimator/history' ||
      r.path === '/api/estimator/insights' ||
      r.path === '/api/estimator/calibration' ||
      (r.path === '/api/estimator/rules' && r.method === 'PUT') ||
      r.path === '/api/returns/:returnId/decision' ||
      r.path === '/api/support/tickets/:ticketId/reply',
  );

  for (const route of adminRoutes) {
    assert.ok(
      route.middleware.includes('requireAuth'),
      `Admin route ${route.method} ${route.path} is missing requireAuth`,
    );
    assert.ok(
      route.middleware.includes('requireBootstrappedAdmin'),
      `Admin route ${route.method} ${route.path} is missing requireBootstrappedAdmin`,
    );
  }
});
