import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createFraudCheckEngine, FraudCheckError } from '../server/fraudCheck.ts';
import { createPaymentEngine } from '../server/payments.ts';

const IMEI_A = '490154203237518';
const IMEI_B = '356938035643809';

test('Phase 2: fail-closed listing blocks new Available phone without submissionId or missing server record', async () => {
  const fraud = createFraudCheckEngine({
    imeiHashSecret: 'phase2-test-imei-secret-0123456789abcdef',
  });
  const payments = createPaymentEngine({
    beforeListPhone: (input) => fraud.assertListingAllowed(input),
  });

  // 1. Listing a new Available phone WITHOUT submissionId -> blocked (409 submission_required)
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 901,
        name: 'No Submission Phone',
        priceInr: 25000,
        status: 'Available',
        ownershipStatus: 'Verified',
        imei: IMEI_A,
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'submission_required',
  );

  // 2. Listing a new Available phone with UNKNOWN/restarted submissionId -> blocked (409 submission_not_found)
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 902,
        name: 'Missing Record Phone',
        priceInr: 26000,
        status: 'Available',
        ownershipStatus: 'Verified',
        submissionId: 'SUB-LOST-AFTER-RESTART',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'submission_not_found',
  );

  // 3. Re-listing an existing Sold phone as Available without submissionId -> blocked
  payments.syncAdminPhone({
    phoneId: 1,
    priceInr: 49999,
    status: 'Sold',
  });
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 1,
        priceInr: 49999,
        status: 'Available',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'submission_required',
  );

  // 4. Price-only update on an already-Available catalog phone still works (no regression)
  const priceUpdated = payments.syncAdminPhone({
    phoneId: 2,
    priceInr: 41500,
  });
  assert.equal(priceUpdated.priceInr, 41500);
});

test('Phase 2: screened-but-unapproved submission blocked; fully approved submission lists and blocks duplicate hash', async () => {
  const fraud = createFraudCheckEngine({
    imeiHashSecret: 'phase2-test-imei-secret-0123456789abcdef',
  });
  const payments = createPaymentEngine({
    beforeListPhone: (input) => fraud.assertListingAllowed(input),
  });

  // Screen valid submission (still Submitted, NOT yet verified/approved)
  await fraud.screenSellSubmission({
    submissionId: 'SUB-P2-OK',
    userId: 'seller-1',
    brand: 'Apple',
    modelName: 'iPhone 13',
    storageGb: 128,
    ageMonths: 12,
    condition: 'Very good',
    askingPriceInr: 36000,
    imeiRaw: IMEI_A,
    billProvided: true,
    sellerIdType: 'PAN',
    sellerIdLast4: '4321',
    photoNames: ['p2_a.jpg'],
    consentGiven: true,
  });

  // Attempt to list before admin verification/approval -> blocked
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 910,
        name: 'Unapproved Phone',
        priceInr: 38000,
        status: 'Available',
        ownershipStatus: 'Verified',
        submissionId: 'SUB-P2-OK',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'fraud_blocked',
  );

  // Approve with all checks passing
  fraud.verifyAndDecideSubmission({
    submissionId: 'SUB-P2-OK',
    adminEmail: 'admin@test.local',
    ceirStatus: 'clear',
    billStatus: 'verified',
    sellerIdStatus: 'verified',
    physicalInspectionStatus: 'passed',
    decision: 'Approved',
  });

  // Listing now succeeds even without re-sending raw IMEI
  const listed = payments.syncAdminPhone({
    phoneId: 910,
    name: 'Verified iPhone 13',
    priceInr: 38000,
    status: 'Available',
    ownershipStatus: 'Verified',
    submissionId: 'SUB-P2-OK',
  });
  assert.equal(listed.id, 910);
  assert.equal(listed.status, 'Available');

  // Re-listing the same approved submission hash onto a DIFFERENT phoneId -> blocked as duplicate_imei
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 911,
        name: 'Duplicate Clone Phone',
        priceInr: 38000,
        status: 'Available',
        ownershipStatus: 'Verified',
        submissionId: 'SUB-P2-OK',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'duplicate_imei',
  );

  // Blacklisting after approval blocks any subsequent listing attempt for that hash
  fraud.addToBlacklist({
    imeiRaw: IMEI_B,
    reason: 'Stolen test fixture',
    source: 'admin',
    addedBy: 'admin@test.local',
  });
  await fraud.screenSellSubmission({
    submissionId: 'SUB-P2-BLK',
    userId: 'seller-2',
    brand: 'OnePlus',
    modelName: 'OnePlus 11',
    storageGb: 128,
    ageMonths: 8,
    condition: 'Good',
    askingPriceInr: 29000,
    imeiRaw: IMEI_B,
    billProvided: true,
    photoNames: ['blk.jpg'],
    consentGiven: true,
  });
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 912,
        name: 'Blacklisted Phone',
        priceInr: 31000,
        status: 'Available',
        ownershipStatus: 'Verified',
        submissionId: 'SUB-P2-BLK',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'fraud_blocked',
  );
});

test('Phase 2: firestore.rules sell_requests create forbids pre-setting verification results', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const start = rules.indexOf('match /sell_requests/{requestId}');
  assert.ok(start > 0);
  const createBlock = rules.slice(start, rules.indexOf('allow update:', start));

  assert.ok(createBlock.includes("incoming().ownershipStatus == 'Pending check'"));
  assert.ok(createBlock.includes("incoming().billStatus in ['missing', 'pending']"));
  assert.ok(createBlock.includes("incoming().sellerIdStatus in ['missing', 'pending']"));
  assert.ok(createBlock.includes("incoming().ceirStatus in ['pending', 'not_checked', 'manual_check_required']"));
  assert.ok(createBlock.includes("incoming().ceir2Status in ['pending', 'not_checked', 'manual_check_required']"));
  assert.ok(createBlock.includes("incoming().physicalInspectionStatus == 'pending'"));
  assert.ok(createBlock.includes("incoming().payoutStatus == 'TBD'"));
  assert.ok(createBlock.includes("incoming().fraudRiskLevel in ['medium', 'high', 'blocked']"));
  assert.ok(createBlock.includes("!('ceirCheckedAt' in incoming())"));
  assert.ok(createBlock.includes("!('ceirReferenceId' in incoming())"));
  assert.ok(createBlock.includes("!('fraudRiskScore' in incoming())"));
});
