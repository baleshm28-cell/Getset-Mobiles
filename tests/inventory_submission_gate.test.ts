import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createFraudCheckEngine, FraudCheckError } from '../server/fraudCheck.ts';
import { createPaymentEngine } from '../server/payments.ts';
import { SAMPLE_PHONES } from '../src/data/samplePhones.ts';
import { buildFirestorePhonePayload } from '../src/lib/storefrontFirestore.ts';

const ROOT = path.resolve(process.cwd());

test('Inventory fix 1: editing already-Available sample phone with Pending check succeeds without submissionId', () => {
  const fraud = createFraudCheckEngine({
    imeiHashSecret: 'inventory-fix-test-secret-0123456789abcdef',
  });
  const payments = createPaymentEngine({
    beforeListPhone: (input) => fraud.assertListingAllowed(input),
  });

  // Phone #1 (Motorola Edge 40) is seeded as Available with ownershipStatus: Pending check
  const updated = payments.syncAdminPhone({
    phoneId: 1,
    name: 'Motorola Edge 40',
    priceInr: 17999,
    status: 'Available',
    ownershipStatus: 'Pending check',
  });
  assert.equal(updated.priceInr, 17999);
  assert.equal(updated.status, 'Available');
});

test('Inventory fix 2: Phase 2 fail-closed gate still blocks new Available, relist without submissionId, and Not verified', () => {
  const fraud = createFraudCheckEngine({
    imeiHashSecret: 'inventory-fix-test-secret-0123456789abcdef',
  });
  const payments = createPaymentEngine({
    beforeListPhone: (input) => fraud.assertListingAllowed(input),
  });

  // New phone without submissionId -> blocked (409 submission_required)
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 999,
        name: 'Unverified Unit',
        priceInr: 20000,
        status: 'Available',
        ownershipStatus: 'Pending check',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'fraud_blocked',
  );

  // Relisting Reserved phone (#3) to Available without submissionId -> blocked
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 3,
        priceInr: 22999,
        status: 'Available',
        ownershipStatus: 'Verified',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'submission_required',
  );

  // Marking an already-Available phone as Not verified -> blocked
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 1,
        priceInr: 18499,
        status: 'Available',
        ownershipStatus: 'Not verified',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'fraud_blocked',
  );
});

test('Inventory fix 3: AdminViews wires submissionId field and keeps IMEI format check honest', () => {
  const adminSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminViews.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

  assert.ok(
    adminSrc.includes('formSubmissionId') && adminSrc.includes('aria-label="Verified submission ID"'),
    'AdminViews Inventory form must expose a verified submissionId input/selector',
  );
  assert.ok(
    adminSrc.includes('setFormOwnership(res.ownershipStatus)'),
    'Check IMEI(s) button must preserve server ownershipStatus (Pending check), not force Verified',
  );
  assert.ok(
    appSrc.includes('submissionId: submissionIdForServer') && appSrc.includes('submissionId: target.id'),
    'App.tsx must forward submissionId to syncAdminPhoneStrict and save it on approved in-memory phones',
  );
});

test('Inventory fix 4: public Firestore /phones payload never leaks submissionId', () => {
  const payload = buildFirestorePhonePayload({
    ...SAMPLE_PHONES[0],
    submissionId: 'GSM-S1-SECRET',
  });
  assert.equal('submissionId' in payload, false, 'submissionId must be stripped from public /phones docs');
});
