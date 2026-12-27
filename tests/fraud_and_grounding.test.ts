import assert from 'node:assert/strict';
import test from 'node:test';
import type { GeminiInteractionsLike } from '../server/geminiService.ts';
import {
  buildPrivacySafeFraudPrompt,
  buildPublicModelReferencePrompt,
  CEIR_PORTAL_URL,
  createFraudCheckEngine,
  FraudCheckError,
} from '../server/fraudCheck.ts';
import {
  createPriceEstimatorEngine,
  extractUrlCitations,
  sanitizePublicMarketQuery,
} from '../server/estimator.ts';
import { createPaymentEngine, PaymentServiceError } from '../server/payments.ts';

// Luhn-valid 15-digit test IMEIs
const IMEI_VALID_A = '490154203237518';
const IMEI_VALID_B = '356938035643809';
const IMEI_VALID_C = '867530912345673';
const IMEI_VALID_D = '490154203237500';

test('FraudCheckEngine: masks IMEI, detects duplicates, blacklists, copied photos, unusual prices & bill mismatches', async () => {
  const fraud = createFraudCheckEngine({ aiClient: null });

  // 1. Clean baseline submission
  const first = await fraud.screenSellSubmission({
    submissionId: 'SUB-101',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 14,
    condition: 'Very good',
    askingPriceInr: 31000,
    estimatedRecommendedInr: 32000,
    imeiRaw: IMEI_VALID_A,
    billProvided: true,
    billRefSummary: 'Croma Bengaluru invoice 2024 Samsung S23',
    sellerIdType: 'Aadhaar (masked last 4)',
    sellerIdLast4: '7821',
    sellerInspectionReady: true,
    photoNames: ['front_s23_actual.jpg', 'back_s23_actual.jpg'],
    photoHashes: ['aaa111bbb222', 'ccc333ddd444'],
    consentGiven: true,
  });

  assert.equal(first.imeiValid, true);
  assert.equal(first.imeiMasked, '490154*****7518');
  assert.ok(!first.imeiMasked.includes(IMEI_VALID_A));
  assert.equal(first.blockedFromApproval, false);
  assert.equal(first.ceirCheck.mode, 'manual_admin_ceir');
  assert.equal(first.ceirCheck.ceirStatus, 'manual_check_required');
  assert.equal(first.ceirCheck.portalUrl, CEIR_PORTAL_URL);
  assert.equal(first.prerequisitesSummary.billReady, true);
  assert.equal(first.prerequisitesSummary.sellerIdReady, true);

  // 2. Duplicate IMEI + copied photo hash + unusually low price on second submission
  const duplicateSub = await fraud.screenSellSubmission({
    submissionId: 'SUB-102',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 14,
    condition: 'Very good',
    askingPriceInr: 9000, // 28% of 32000 -> UNUSUAL_PRICE_LOW
    estimatedRecommendedInr: 32000,
    imeiRaw: IMEI_VALID_A, // Repeated IMEI!
    billProvided: false,
    sellerIdType: 'PAN (masked)',
    sellerIdLast4: '123F',
    photoNames: ['other_front.jpg'],
    photoHashes: ['aaa111bbb222'], // Copied photo hash!
    consentGiven: true,
  });

  assert.equal(duplicateSub.isDuplicateImei, true);
  assert.equal(duplicateSub.hasCopiedPhotos, true);
  assert.equal(duplicateSub.hasUnusualPrice, true);
  assert.equal(duplicateSub.hasSuspiciousBill, true);
  assert.equal(duplicateSub.blockedFromApproval, true);
  assert.equal(duplicateSub.riskLevel, 'blocked');
  assert.ok(duplicateSub.flags.some((f) => f.code === 'REPEATED_IMEI'));
  assert.ok(duplicateSub.flags.some((f) => f.code === 'COPIED_PHOTOS'));
  assert.ok(duplicateSub.flags.some((f) => f.code === 'UNUSUAL_PRICE_LOW'));

  // 3. Mismatched bill model/brand should block approval
  const mismatchSub = await fraud.screenSellSubmission({
    submissionId: 'SUB-103',
    brand: 'Apple',
    modelName: 'iPhone 14',
    storageGb: 128,
    ageMonths: 18,
    condition: 'Good',
    askingPriceInr: 33000,
    estimatedRecommendedInr: 34000,
    imeiRaw: IMEI_VALID_B,
    billProvided: true,
    billRefSummary: 'OnePlus 11 store receipt Jan 2024',
    sellerIdType: 'Aadhaar (masked last 4)',
    sellerIdLast4: '4490',
    photoNames: ['ip14_1.jpg'],
    consentGiven: true,
  });

  assert.equal(mismatchSub.hasMismatch, true);
  assert.equal(mismatchSub.blockedFromApproval, true);
  assert.equal(mismatchSub.riskLevel, 'blocked');

  // 4. Blacklisted IMEI blocks immediately
  fraud.addToBlacklist({
    imeiRaw: IMEI_VALID_C,
    reason: 'Reported lost via Sanchar Saathi',
    source: 'admin',
    addedBy: 'admin@getsetmobiles.com',
  });

  const blacklistedSub = await fraud.screenSellSubmission({
    submissionId: 'SUB-104',
    brand: 'OnePlus',
    modelName: 'OnePlus 12',
    storageGb: 256,
    ageMonths: 6,
    condition: 'Excellent',
    askingPriceInr: 42000,
    imeiRaw: IMEI_VALID_C,
    billProvided: true,
    billRefSummary: 'OnePlus Official Store invoice',
    sellerIdType: 'Aadhaar (masked last 4)',
    sellerIdLast4: '9911',
    photoNames: ['op12_1.jpg'],
    consentGiven: true,
  });

  assert.equal(blacklistedSub.isBlacklisted, true);
  assert.equal(blacklistedSub.blockedFromApproval, true);
  assert.equal(blacklistedSub.ceirCheck.ceirStatus, 'blacklisted');
});

test('FraudCheckEngine: Gemini advisory AI uses no web search, redacts PII, and handles AI failure gracefully', async () => {
  const capturedCalls: Record<string, unknown>[] = [];
  const mockAi: GeminiInteractionsLike = {
    interactions: {
      create: async (params: Record<string, unknown>) => {
        capturedCalls.push(params);
        return {
          output_text: JSON.stringify({
            unsure: false,
            riskLevel: 'medium',
            summary: 'Check original store invoice timestamp before final payout.',
            recommendedChecks: ['Confirm IMEI on phone body matches bill', 'Verify seller ID card'],
          }),
        };
      },
    },
  };

  // Ensure prompt sanitizer strips raw 15-digit IMEIs and emails
  const sanitizedPrompt = buildPrivacySafeFraudPrompt({
    brand: 'Samsung',
    modelName: 'Galaxy S23 490154203237518 seller@example.com',
    storageGb: 128,
    ageMonths: 12,
    condition: 'Good',
    askingPriceInr: 29000,
    estimatedRecommendedInr: 30000,
    isDuplicateImei: false,
    isBlacklisted: false,
    copiedPhotoCount: 0,
    billProvided: true,
    billMismatchClue: null,
    priceRatioPct: 97,
    flags: [],
  });
  assert.ok(!sanitizedPrompt.includes('490154203237518'));
  assert.ok(!sanitizedPrompt.includes('seller@example.com'));

  const fraudWithAi = createFraudCheckEngine({ aiClient: mockAi, runAiInTest: true });
  const res = await fraudWithAi.screenSellSubmission({
    submissionId: 'SUB-AI-1',
    brand: 'Apple',
    modelName: 'iPhone 13',
    storageGb: 128,
    ageMonths: 20,
    condition: 'Good',
    askingPriceInr: 26000,
    estimatedRecommendedInr: 27000,
    imeiRaw: IMEI_VALID_D,
    billProvided: true,
    billRefSummary: 'Imagine Apple Store invoice',
    sellerIdType: 'Aadhaar (masked last 4)',
    sellerIdLast4: '1122',
    photoNames: ['ip13_front.jpg'],
    consentGiven: true,
  });

  assert.equal(res.aiStatus, 'used');
  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0].tools, undefined, 'Fraud screening must NEVER enable web search');
  assert.equal(capturedCalls[0].store, false);

  // Force AI failure -> deterministic fallback with manual review
  const fraudFallback = createFraudCheckEngine({ forceAiFailure: true });
  const fallbackRes = await fraudFallback.screenSellSubmission({
    submissionId: 'SUB-AI-FAIL',
    brand: 'Apple',
    modelName: 'iPhone 13',
    storageGb: 128,
    ageMonths: 20,
    condition: 'Good',
    askingPriceInr: 26000,
    imeiRaw: IMEI_VALID_D,
    billProvided: true,
    billRefSummary: 'Invoice 2023',
    sellerIdType: 'PAN (masked)',
    sellerIdLast4: '4321',
    photoNames: ['ip13_back.jpg'],
    consentGiven: true,
  });
  assert.equal(fallbackRes.aiStatus, 'unavailable_fallback');
  assert.equal(fallbackRes.needsManualReview, true);
});

test('FraudCheckEngine: official CEIR API mode vs manual mode and admin approval / catalog listing hard blocks', async () => {
  // 1. Official CEIR endpoint configured -> calls official API cleanly
  let calledUrl = '';
  const officialEngine = createFraudCheckEngine({
    ceirApiEndpoint: 'https://ceir-partner.example.gov.in/v1/check',
    ceirApiKey: 'test-ceir-token',
    aiClient: null,
    fetchImpl: (async (url: string | URL | Request) => {
      calledUrl = String(url);
      return new Response(
        JSON.stringify({
          status: 'clear',
          blacklisted: false,
          referenceId: 'CEIR-TX-9988',
          message: 'No lost/stolen report found in DoT CEIR.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch,
  });

  const ceirRes = await officialEngine.verifyCeirStatus(IMEI_VALID_A);
  assert.equal(calledUrl, 'https://ceir-partner.example.gov.in/v1/check');
  assert.equal(ceirRes.mode, 'official_ceir_api');
  assert.equal(ceirRes.verifiedByOfficialApi, true);
  assert.equal(ceirRes.ceirStatus, 'clear');
  assert.equal(ceirRes.referenceId, 'CEIR-TX-9988');

  // 2. Enforce 4 prerequisites + hard blocks on admin approval
  await officialEngine.screenSellSubmission({
    submissionId: 'SUB-GATE-1',
    brand: 'Google',
    modelName: 'Pixel 8',
    storageGb: 128,
    ageMonths: 10,
    condition: 'Very good',
    askingPriceInr: 34000,
    imeiRaw: IMEI_VALID_B,
    billProvided: true,
    billRefSummary: 'Flipkart GST invoice Pixel 8',
    sellerIdType: 'Aadhaar (masked last 4)',
    sellerIdLast4: '8080',
    photoNames: ['pixel8_a.jpg'],
    consentGiven: true,
  });

  // Missing bill/ID/inspection verification -> throws 400
  assert.throws(
    () =>
      officialEngine.verifyAndDecideSubmission({
        submissionId: 'SUB-GATE-1',
        adminEmail: 'admin@getsetmobiles.com',
        ceirStatus: 'clear',
        billStatus: 'pending',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'bill_verification_required',
  );

  // All 4 passed -> Approved succeeds
  const approved = officialEngine.verifyAndDecideSubmission({
    submissionId: 'SUB-GATE-1',
    adminEmail: 'admin@getsetmobiles.com',
    ceirStatus: 'clear',
    billStatus: 'verified',
    sellerIdStatus: 'verified',
    physicalInspectionStatus: 'passed',
    decision: 'Approved',
  });
  assert.equal(approved.decisionStatus, 'Approved');

  // Marking mismatched or blacklisted -> 409 fraud_blocked
  assert.throws(
    () =>
      officialEngine.verifyAndDecideSubmission({
        submissionId: 'SUB-GATE-1',
        adminEmail: 'admin@getsetmobiles.com',
        ceirStatus: 'blacklisted',
        billStatus: 'verified',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'fraud_blocked',
  );

  // 3. Catalog listing hook blocks Not verified, Blacklisted, and Duplicate IMEIs
  const payments = createPaymentEngine({
    beforeListPhone: (input) => {
      if (input.status === 'Available' && input.ownershipStatus === 'Not verified') {
        throw new FraudCheckError(409, 'ownership_not_verified', 'Blocked: Not verified phone');
      }
      if (input.imei && input.imei.trim()) {
        officialEngine.registerCatalogImei(input.phoneId, input.imei);
      }
    },
  });

  // Blacklisted IMEI (IMEI_VALID_B was blacklisted above) cannot be listed
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 501,
        name: 'Blocked Pixel 8',
        priceInr: 36000,
        status: 'Available',
        imei: IMEI_VALID_B,
        ownershipStatus: 'Verified',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 409,
  );

  // Not verified Available listing blocked
  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 502,
        name: 'Unverified Phone',
        priceInr: 20000,
        status: 'Available',
        imei: IMEI_VALID_D,
        ownershipStatus: 'Not verified',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 409,
  );

  // First Verified listing registers IMEI; second catalog phone reusing same IMEI is blocked as duplicate!
  payments.syncAdminPhone({
    phoneId: 503,
    name: 'Verified Galaxy S23',
    priceInr: 35000,
    status: 'Available',
    imei: IMEI_VALID_D,
    ownershipStatus: 'Verified',
  });

  assert.throws(
    () =>
      payments.syncAdminPhone({
        phoneId: 504,
        name: 'Duplicate Galaxy S23',
        priceInr: 34000,
        status: 'Available',
        imei: IMEI_VALID_D,
        ownershipStatus: 'Verified',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 409 && err.code === 'duplicate_imei',
  );
});

test('SmartPriceEstimator: Google Search Grounding strips PII, attaches url_citation sources, and degrades cleanly on error', async () => {
  // 1. Public query sanitizer never leaks 15-digit IMEI, email, or invoice/IMEI words
  const cleanQuery = sanitizePublicMarketQuery(
    'Samsung imei 490154203237518',
    'Galaxy S23 user@example.com invoice',
    128,
    12,
    'Very good',
  );
  assert.ok(!cleanQuery.includes('490154203237518'));
  assert.ok(!cleanQuery.includes('user@example.com'));
  assert.ok(!/\bimei\b/i.test(cleanQuery));

  // 2. extractUrlCitations accepts valid http/https and discards malformed URLs
  const extracted = extractUrlCitations([
    {
      type: 'model_output',
      content: [
        {
          type: 'text',
          annotations: [
            { type: 'url_citation', url: 'https://www.cashify.in/sell-samsung-galaxy-s23', title: 'Cashify India' },
            { type: 'url_citation', url: 'javascript:alert(1)', title: 'Bad URL' },
            { type: 'url_citation', url: 'https://www.flipkart.com/refurbished', title: 'Flipkart Refurbished' },
          ],
        },
      ],
    },
  ]);
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].url, 'https://www.cashify.in/sell-samsung-galaxy-s23');

  // 3. Full estimator run with mocked Gemini Google Search + AI explanation
  const calls: Record<string, unknown>[] = [];
  let callIndex = 0;
  const mockAi: GeminiInteractionsLike = {
    interactions: {
      create: async (params: Record<string, unknown>) => {
        calls.push(params);
        callIndex += 1;
        if (callIndex === 1) {
          return {
            output_text: 'Typical used Galaxy S23 128GB resale prices in India range from ₹30,000 to ₹36,500 depending on condition.',
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    annotations: [
                      {
                        type: 'url_citation',
                        url: 'https://www.cashify.in/sell-samsung-galaxy-s23',
                        title: 'Cashify Market Reference',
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
            reasons: ['Live market reference sits around ₹30k–₹36.5k.', 'Very good condition retains strong demand.'],
            noteRiskFlags: [],
            inspectionChecklist: ['Verify AMOLED uniformity', 'Check CEIR clearance'],
          }),
        };
      },
    },
  };

  const estimator = createPriceEstimatorEngine({
    aiClient: mockAi,
    runAiInTest: true,
    enableSearchGrounding: true,
  });

  const estimate = await estimator.calculateEstimate({
    brand: 'Samsung',
    model: 'Galaxy S23',
    storageGb: 128,
    ramGb: 8,
    ageMonths: 14,
    condition: 'Very good',
    repairs: ['none'],
    accessories: ['box', 'bill'],
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].tools, [{ type: 'google_search' }]);
  assert.equal(calls[0].store, false);
  assert.equal(estimate.groundingUsed, true);
  assert.ok(estimate.groundingSummary?.includes('₹30,000'));
  assert.equal(estimate.groundingSources?.length, 1);
  assert.deepEqual(estimate.marketReferenceRangeInr, { min: 30000, max: 36500 });

  // 4. Clean degradation when Search / AI throws
  const failingAi: GeminiInteractionsLike = {
    interactions: {
      create: async () => {
        throw new Error('Network quota exceeded');
      },
    },
  };
  const fallbackEstimator = createPriceEstimatorEngine({
    aiClient: failingAi,
    runAiInTest: true,
    enableSearchGrounding: true,
  });
  const degraded = await fallbackEstimator.calculateEstimate({
    brand: 'Samsung',
    model: 'Galaxy S23',
    storageGb: 128,
    ramGb: 8,
    ageMonths: 14,
    condition: 'Very good',
    repairs: ['none'],
    accessories: ['box'],
  });
  assert.equal(degraded.groundingUsed, false);
  assert.ok(degraded.recommendedInr > 5000);
});

test('PaymentEngine: generates full post-sale buyer bill for direct buy and balance completion', async () => {
  const payments = createPaymentEngine();

  // Direct purchase on phone #1
  const createdBuy = await payments.createOrder({
    mode: 'buy',
    phoneId: 1,
    userId: 'buyer-1',
    userEmail: 'buyer1@example.com',
    paymentMethod: 'UPI',
    pinCode: '560001',
    customerInfo: {
      customerName: 'Aarav Rao',
      mobile: '9876543210',
      address: 'MG Road, Bengaluru',
    },
  });
  const signedBuy = payments.createSimulatedSignedPayment('buyer-1', createdBuy.order.internalOrderId);
  const verifiedBuy = payments.verifyPayment({
    userId: 'buyer-1',
    internalOrderId: createdBuy.order.internalOrderId,
    ...signedBuy,
  });

  assert.equal(verifiedBuy.status, 'paid');
  assert.ok(verifiedBuy.bill);
  assert.equal(verifiedBuy.bill.billKind, 'sale');
  assert.ok(verifiedBuy.bill.invoiceNo?.startsWith('GSM-INV'));
  assert.equal(verifiedBuy.bill.paymentId, signedBuy.razorpayPaymentId);
  assert.equal(verifiedBuy.bill.balanceInr, 0);
  assert.equal(verifiedBuy.bill.paidAmountInr, verifiedBuy.serverPriceInr);
  assert.equal(verifiedBuy.bill.status, 'Completed');

  // Reserve phone #2 then convert via balance payment -> reservation bill + sale bill
  const createdReserve = await payments.createOrder({
    mode: 'reserve',
    phoneId: 2,
    userId: 'buyer-2',
    userEmail: 'buyer2@example.com',
    paymentMethod: 'Card',
    reservationTermsAccepted: true,
    customerInfo: {
      customerName: 'Meera Nair',
      mobile: '9123456789',
      address: 'Kochi, Kerala',
    },
  });
  const signedRes = payments.createSimulatedSignedPayment('buyer-2', createdReserve.order.internalOrderId);
  const verifiedRes = payments.verifyPayment({
    userId: 'buyer-2',
    internalOrderId: createdReserve.order.internalOrderId,
    ...signedRes,
  });
  assert.equal(verifiedRes.bill?.billKind, 'reservation');

  // Invalid other buyer cannot pay balance
  await assert.rejects(
    () =>
      payments.createOrder({
        mode: 'balance',
        phoneId: 2,
        userId: 'other-user',
        userEmail: 'other@example.com',
        paymentMethod: 'UPI',
      }),
    (err: unknown) => err instanceof PaymentServiceError && err.statusCode === 403,
  );

  // Valid buyer pays balance -> receives full sale bill
  const createdBal = await payments.createOrder({
    mode: 'balance',
    phoneId: 2,
    userId: 'buyer-2',
    userEmail: 'buyer2@example.com',
    paymentMethod: 'UPI',
    pinCode: '560034',
  });
  const signedBal = payments.createSimulatedSignedPayment('buyer-2', createdBal.order.internalOrderId);
  const verifiedBal = payments.verifyPayment({
    userId: 'buyer-2',
    internalOrderId: createdBal.order.internalOrderId,
    ...signedBal,
  });

  assert.ok(verifiedBal.bill);
  assert.equal(verifiedBal.bill.billKind, 'sale');
  assert.ok(verifiedBal.bill.invoiceNo?.startsWith('GSM-INV'));
  assert.equal(verifiedBal.bill.customerName, 'Meera Nair');
  assert.equal(verifiedBal.bill.balanceInr, 0);
  assert.equal(verifiedBal.bill.paidAmountInr, verifiedBal.serverPriceInr);
  assert.equal('imeiMasked' in verifiedBal.bill, false, 'Buyer bills must not expose IMEI');
});

test('FraudCheckEngine: Dual-SIM IMEI 2 validation, duplicate/blacklist checks, manual CEIR date & gate', async () => {
  const fraud = createFraudCheckEngine({ aiClient: null });

  // 1. Missing DPDP consent -> 400 consent_required
  await assert.rejects(
    () =>
      fraud.screenSellSubmission({
        submissionId: 'DUAL-NOCONSENT',
        brand: 'Samsung',
        modelName: 'Galaxy S23',
        storageGb: 128,
        ageMonths: 10,
        condition: 'Good',
        askingPriceInr: 28000,
        imeiRaw: IMEI_VALID_A,
        billProvided: true,
        photoNames: ['s23.jpg'],
        consentGiven: false,
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'consent_required',
  );

  // 2. Dual-SIM with identical IMEI 1 === IMEI 2 -> blocked as mismatched
  const identicalDual = await fraud.screenSellSubmission({
    submissionId: 'DUAL-SAME',
    brand: 'OnePlus',
    modelName: 'OnePlus 11R',
    storageGb: 128,
    ageMonths: 8,
    condition: 'Good',
    askingPriceInr: 22000,
    hasDualSim: true,
    imeiRaw: IMEI_VALID_A,
    imei2Raw: IMEI_VALID_A,
    billProvided: true,
    billRefSummary: 'OnePlus store receipt OnePlus 11R',
    sellerIdType: 'Aadhaar',
    sellerIdLast4: '3322',
    photoNames: ['op_front.jpg'],
    consentGiven: true,
  });
  assert.equal(identicalDual.hasMismatch, true);
  assert.equal(identicalDual.blockedFromApproval, true);

  // 3. Valid Dual-SIM screening (IMEI 1 + distinct IMEI 2)
  const dualOk = await fraud.screenSellSubmission({
    submissionId: 'DUAL-OK',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 12,
    condition: 'Very good',
    askingPriceInr: 31000,
    hasDualSim: true,
    imeiRaw: IMEI_VALID_B,
    imei2Raw: IMEI_VALID_C,
    billProvided: true,
    billRefSummary: 'Croma Galaxy S23 GST receipt',
    sellerIdType: 'PAN',
    sellerIdLast4: '912F',
    sellerInspectionReady: true,
    photoNames: ['s23_dual.jpg'],
    consentGiven: true,
  });
  assert.equal(dualOk.hasDualSim, true);
  assert.equal(dualOk.imeiValid, true);
  assert.equal(dualOk.imei2Valid, true);
  assert.equal(dualOk.imei2Masked, '867530*****5673');
  assert.equal(dualOk.blockedFromApproval, false);

  // 4. Future CEIR check date -> 400 invalid_ceir_date
  assert.throws(
    () =>
      fraud.verifyAndDecideSubmission({
        submissionId: 'DUAL-OK',
        adminEmail: 'admin@getsetmobiles.com',
        ceirStatus: 'clear',
        ceir2Status: 'clear',
        ceirCheckedAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
        billStatus: 'verified',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'invalid_ceir_date',
  );

  // 5. Approval blocked when Dual-SIM IMEI 2 CEIR status is not "clear"
  assert.throws(
    () =>
      fraud.verifyAndDecideSubmission({
        submissionId: 'DUAL-OK',
        adminEmail: 'admin@getsetmobiles.com',
        ceirStatus: 'clear',
        ceir2Status: 'manual_check_required',
        ceirCheckedAt: Date.now(),
        billStatus: 'verified',
        sellerIdStatus: 'verified',
        physicalInspectionStatus: 'passed',
        decision: 'Approved',
      }),
    (err: unknown) => err instanceof FraudCheckError && err.statusCode === 400 && err.code === 'ceir2_check_required',
  );

  // 6. Both CEIR checks Clear + valid CEIR check date -> Approved succeeds
  const checkDateMs = Date.now() - 3600_000;
  const approvedDual = fraud.verifyAndDecideSubmission({
    submissionId: 'DUAL-OK',
    adminEmail: 'admin@getsetmobiles.com',
    ceirStatus: 'clear',
    ceir2Status: 'clear',
    ceirCheckedAt: checkDateMs,
    ceirReferenceId: 'SAATHI-2026-991',
    billStatus: 'verified',
    sellerIdStatus: 'verified',
    physicalInspectionStatus: 'passed',
    decision: 'Approved',
  });
  assert.equal(approvedDual.decisionStatus, 'Approved');
  assert.equal(approvedDual.ceir2Status, 'clear');
  assert.equal(approvedDual.ceirCheckedAt, checkDateMs);

  // 7. Reusing IMEI 2 across another submission or catalog listing is caught as duplicate
  const dupByImei2 = await fraud.screenSellSubmission({
    submissionId: 'DUAL-DUP2',
    brand: 'Samsung',
    modelName: 'Galaxy S23',
    storageGb: 128,
    ageMonths: 12,
    condition: 'Good',
    askingPriceInr: 28000,
    hasDualSim: true,
    imeiRaw: IMEI_VALID_D,
    imei2Raw: IMEI_VALID_C, // Already used as IMEI 2 in DUAL-OK!
    billProvided: true,
    billRefSummary: 'Samsung S23 Store Receipt',
    sellerIdType: 'Aadhaar',
    sellerIdLast4: '1111',
    photoNames: ['dup2.jpg'],
    consentGiven: true,
  });
  assert.equal(dupByImei2.isDuplicateImei, true);
  assert.equal(dupByImei2.blockedFromApproval, true);
});

test('FraudCheckEngine & PaymentEngine: admin-only IMEI/bill visibility and PII-free public Google Search fallback', async () => {
  // 1. Public catalog hides IMEI fields for regular users / anonymous viewers, shows for admin
  const payments = createPaymentEngine();
  payments.syncAdminPhone({
    phoneId: 1,
    name: 'Motorola Edge 40',
    priceInr: 18499,
    status: 'Available',
    imei: IMEI_VALID_A,
    imei2: IMEI_VALID_B,
    ownershipStatus: 'Verified',
  });

  const userView = payments.getCatalogState('buyer-uid', false);
  const adminView = payments.getCatalogState('admin-uid', true);

  assert.equal(userView[1].imeiMasked, undefined, 'Non-admin viewer must NEVER see IMEI 1');
  assert.equal(userView[1].imei2Masked, undefined, 'Non-admin viewer must NEVER see IMEI 2');
  assert.equal(userView[1].ownershipStatus, 'Verified');
  assert.equal(adminView[1].imeiMasked, '490154*****7518');
  assert.equal(adminView[1].imei2Masked, '356938*****3809');

  // 2. Public Search prompt strips IMEIs, emails, Aadhaar/PAN, invoice/bill keywords
  const safePublicPrompt = buildPublicModelReferencePrompt({
    brand: 'Apple',
    modelName: 'iPhone 14 imei 490154203237518 bill user@test.in',
    storageGb: 128,
    askingPriceInr: 36000,
  });
  assert.ok(!safePublicPrompt.includes('490154203237518'));
  assert.ok(!safePublicPrompt.includes('user@test.in'));
  assert.ok(safePublicPrompt.includes('Do NOT perform IMEI verification'));

  // 3. fetchPublicListingContext uses Gemini Google Search and surfaces HTTPS citation sources
  const searchCalls: Record<string, unknown>[] = [];
  const fraudWithSearch = createFraudCheckEngine({
    runAiInTest: true,
    aiClient: {
      interactions: {
        create: async (params: Record<string, unknown>) => {
          searchCalls.push(params);
          return {
            output_text: 'iPhone 14 128GB supports Dual SIM (nano + eSIM) and typically lists around ₹34,000–₹40,000 used in India.',
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    annotations: [
                      {
                        type: 'url_citation',
                        url: 'https://www.apple.com/in/iphone-14/specs/',
                        title: 'Apple India Specs',
                      },
                    ],
                  },
                ],
              },
            ],
          };
        },
      },
    },
  });

  const pubOk = await fraudWithSearch.fetchPublicListingContext({
    brand: 'Apple',
    modelName: 'iPhone 14',
    storageGb: 128,
    askingPriceInr: 36000,
  });
  assert.equal(searchCalls.length, 1);
  assert.deepEqual(searchCalls[0].tools, [{ type: 'google_search' }]);
  assert.equal(searchCalls[0].store, false);
  assert.equal(pubOk.status, 'used');
  assert.equal(pubOk.sources.length, 1);
  assert.equal(pubOk.sources[0].url, 'https://www.apple.com/in/iphone-14/specs/');
  assert.ok(pubOk.note.includes('Not IMEI verification'));

  // 4. Failure / quota error degrades cleanly to manual fallback
  const fraudSearchFail = createFraudCheckEngine({ forceAiFailure: true });
  const pubFail = await fraudSearchFail.fetchPublicListingContext({
    brand: 'Apple',
    modelName: 'iPhone 14',
    storageGb: 128,
    askingPriceInr: 36000,
  });
  assert.equal(pubFail.status, 'unavailable_fallback');
  assert.equal(pubFail.sources.length, 0);
  assert.ok(pubFail.summary.includes('manual review'));
});

