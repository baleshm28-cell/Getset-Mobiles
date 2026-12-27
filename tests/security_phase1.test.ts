import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createFraudCheckEngine, FraudCheckError } from '../server/fraudCheck.ts';

// Valid Luhn 15-digit test IMEIs (dummy fixtures only — never real devices)
const IMEI_A = '490154203237518';
const IMEI_B = '356938035643809';
const IMEI_C = '867530912345673';

test('Phase 1: IMEI hash secret never falls back to static literal or RAZORPAY_KEY_SECRET', () => {
  const prevImeiSecret = process.env.IMEI_HASH_SECRET;
  const prevRzpSecret = process.env.RAZORPAY_KEY_SECRET;
  try {
    delete process.env.IMEI_HASH_SECRET;
    process.env.RAZORPAY_KEY_SECRET = 'dummy-rzp-secret-for-test-only';

    const engine1 = createFraudCheckEngine();
    const engine2 = createFraudCheckEngine();

    const hash1 = engine1.hashImei(IMEI_A);
    const hash2 = engine2.hashImei(IMEI_A);
    assert.ok(hash1 && hash2);
    assert.notEqual(
      hash1,
      hash2,
      'Engines without IMEI_HASH_SECRET must use independent ephemeral random keys',
    );

    const staticFallbackEngine = createFraudCheckEngine({
      imeiHashSecret: 'getsetmobiles-imei-hash-salt-v1',
    });
    assert.notEqual(
      hash1,
      staticFallbackEngine.hashImei(IMEI_A),
      'Must never produce the old hardcoded static fallback hash',
    );

    const rzpEngine = createFraudCheckEngine({
      imeiHashSecret: 'dummy-rzp-secret-for-test-only',
    });
    assert.notEqual(
      hash1,
      rzpEngine.hashImei(IMEI_A),
      'Must never reuse RAZORPAY_KEY_SECRET for IMEI hashing',
    );

    // Explicit IMEI_HASH_SECRET remains deterministic
    const det1 = createFraudCheckEngine({ imeiHashSecret: 'test-dedicated-imei-secret-0123456789abcdef' });
    const det2 = createFraudCheckEngine({ imeiHashSecret: 'test-dedicated-imei-secret-0123456789abcdef' });
    assert.equal(det1.hashImei(IMEI_A), det2.hashImei(IMEI_A));
  } finally {
    if (prevImeiSecret === undefined) delete process.env.IMEI_HASH_SECRET;
    else process.env.IMEI_HASH_SECRET = prevImeiSecret;
    if (prevRzpSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevRzpSecret;
  }
});

test('Phase 1: fraudCheck blocks cross-user submissionId overwrite and reviewed rescreening', async () => {
  const engine = createFraudCheckEngine({
    imeiHashSecret: 'test-dedicated-imei-secret-0123456789abcdef',
  });

  // User A creates a submission
  await engine.screenSellSubmission({
    submissionId: 'SUB-OWNER-1',
    userId: 'user-a',
    brand: 'Apple',
    modelName: 'iPhone 13',
    storageGb: 128,
    ageMonths: 14,
    condition: 'Good',
    askingPriceInr: 32000,
    imeiRaw: IMEI_A,
    billProvided: true,
    sellerIdType: 'PAN',
    sellerIdLast4: '1234',
    photoNames: ['iphone13_a.jpg'],
    consentGiven: true,
  });

  // User B attempts to overwrite User A's submissionId -> 403 forbidden
  await assert.rejects(
    () =>
      engine.screenSellSubmission({
        submissionId: 'SUB-OWNER-1',
        userId: 'user-b',
        brand: 'Apple',
        modelName: 'iPhone 13',
        storageGb: 128,
        ageMonths: 14,
        condition: 'Fair',
        askingPriceInr: 1000,
        imeiRaw: IMEI_B,
        billProvided: false,
        photoNames: ['spoof.jpg'],
        consentGiven: true,
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 403 && err.code === 'forbidden',
  );

  // User A's state remains untouched
  const afterAttack = engine.getSubmissionState('SUB-OWNER-1');
  assert.equal(afterAttack?.userId, 'user-a');
  assert.equal(afterAttack?.askingPriceInr, 32000);
  assert.equal(afterAttack?.billProvided, true);

  // User A can still re-screen while status is Submitted
  const ownRescreen = await engine.screenSellSubmission({
    submissionId: 'SUB-OWNER-1',
    userId: 'user-a',
    brand: 'Apple',
    modelName: 'iPhone 13',
    storageGb: 128,
    ageMonths: 14,
    condition: 'Very good',
    askingPriceInr: 33000,
    imeiRaw: IMEI_A,
    billProvided: true,
    sellerIdType: 'PAN',
    sellerIdLast4: '1234',
    photoNames: ['iphone13_a.jpg'],
    consentGiven: true,
  });
  assert.equal(ownRescreen.isDuplicateImei, false, 'Own rescreen must not self-flag duplicate');

  // Admin reviews & approves submission
  const approved = engine.verifyAndDecideSubmission({
    submissionId: 'SUB-OWNER-1',
    adminEmail: 'admin@test.local',
    ceirStatus: 'clear',
    billStatus: 'verified',
    sellerIdStatus: 'verified',
    physicalInspectionStatus: 'passed',
    decision: 'Approved',
  });
  assert.equal(approved.decisionStatus, 'Approved');
  assert.equal(approved.userId, 'user-a');

  // Even User A cannot rescreen after admin review -> 409 already_reviewed
  await assert.rejects(
    () =>
      engine.screenSellSubmission({
        submissionId: 'SUB-OWNER-1',
        userId: 'user-a',
        brand: 'Apple',
        modelName: 'iPhone 13',
        storageGb: 128,
        ageMonths: 14,
        condition: 'Good',
        askingPriceInr: 33000,
        imeiRaw: IMEI_A,
        billProvided: true,
        photoNames: ['iphone13_a.jpg'],
        consentGiven: true,
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'already_reviewed',
  );
});

test('Phase 1: user-scoped screening ignores client imeiMasked and approval requires server imeiHash', async () => {
  const engine = createFraudCheckEngine({
    imeiHashSecret: 'test-dedicated-imei-secret-0123456789abcdef',
  });

  // Client attempts to supply pre-masked IMEI without raw 15-digit IMEI
  const spoofed = await engine.screenSellSubmission({
    submissionId: 'SUB-MASK-SPOOF',
    userId: 'user-c',
    brand: 'OnePlus',
    modelName: 'OnePlus 11',
    storageGb: 256,
    ageMonths: 8,
    condition: 'Good',
    askingPriceInr: 30000,
    imeiMasked: '490154*****7518',
    billProvided: true,
    photoNames: ['op11.jpg'],
    consentGiven: true,
  });
  assert.equal(spoofed.imeiMasked, '');
  assert.equal(spoofed.imeiHash, '');

  // Admin approval blocked because server imeiHash is missing
  assert.throws(
    () =>
      engine.verifyAndDecideSubmission({
        submissionId: 'SUB-MASK-SPOOF',
        adminEmail: 'admin@test.local',
        imeiMasked: '490154*****7518',
        ceirStatus: 'clear',
        billStatus: 'verified',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'imei_required',
  );

  // Dual-SIM approval also requires imei2Hash
  await engine.screenSellSubmission({
    submissionId: 'SUB-DUAL-NOHASH2',
    userId: 'user-c',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 10,
    condition: 'Good',
    askingPriceInr: 32000,
    hasDualSim: true,
    imeiRaw: IMEI_B,
    imei2Masked: '867530*****5673',
    billProvided: true,
    photoNames: ['s23.jpg'],
    consentGiven: true,
  });
  assert.throws(
    () =>
      engine.verifyAndDecideSubmission({
        submissionId: 'SUB-DUAL-NOHASH2',
        adminEmail: 'admin@test.local',
        ceirStatus: 'clear',
        ceir2Status: 'clear',
        billStatus: 'verified',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) =>
      err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'imei2_required',
  );

  // Valid dual-SIM raw IMEIs succeed cleanly
  await engine.screenSellSubmission({
    submissionId: 'SUB-DUAL-NOHASH2',
    userId: 'user-c',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 10,
    condition: 'Good',
    askingPriceInr: 32000,
    hasDualSim: true,
    imeiRaw: IMEI_B,
    imei2Raw: IMEI_C,
    billProvided: true,
    photoNames: ['s23.jpg'],
    consentGiven: true,
  });
  const ok = engine.verifyAndDecideSubmission({
    submissionId: 'SUB-DUAL-NOHASH2',
    adminEmail: 'admin@test.local',
    ceirStatus: 'clear',
    ceir2Status: 'clear',
    billStatus: 'verified',
    sellerIdStatus: 'verified',
    physicalInspectionStatus: 'passed',
    decision: 'Approved',
  });
  assert.equal(ok.decisionStatus, 'Approved');
});

test('Phase 1: reset-demo route requires admin and public/assets/aistudio is removed', () => {
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  const routeIdx = serverSource.indexOf("'/api/payments/reset-demo'");
  assert.ok(routeIdx > 0, 'reset-demo route must exist');
  const routeSnippet = serverSource.slice(routeIdx, routeIdx + 350);
  assert.ok(
    routeSnippet.includes('requireAuth') && routeSnippet.includes('requireBootstrappedAdmin'),
    'reset-demo route must enforce both requireAuth and requireBootstrappedAdmin',
  );
  assert.ok(
    routeSnippet.includes("process.env.NODE_ENV === 'production'"),
    'reset-demo route must be disabled in production',
  );

  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'public/assets/aistudio')),
    false,
    'public/assets/aistudio must not exist',
  );
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'docs/internal')),
    true,
    'internal docs should be moved to docs/internal',
  );
});
