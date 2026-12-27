import assert from 'node:assert/strict';
import {
  createPriceEstimatorEngine,
  EstimatorServiceError,
  type EstimateInput,
} from '../server/estimator.ts';

async function runTests() {
  console.log('--- Smart Price Estimator Test Suite ---');

  // 1. Normal input with admin-rules fallback (no past sales)
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });
    const input: EstimateInput = {
      brand: 'Samsung',
      model: 'Galaxy S22',
      storageGb: 128,
      ramGb: 8,
      ageMonths: 18,
      condition: 'Good',
      repairs: ['none'],
      accessories: ['box', 'bill'],
      originalPriceInr: 45000,
    };

    const res = await engine.calculateEstimate(input);
    assert.ok(res.recommendedInr > 10000, 'Recommended price should be a reasonable value');
    assert.ok(res.estimateMinInr < res.recommendedInr, 'Min should be less than recommended');
    assert.ok(res.estimateMaxInr > res.recommendedInr, 'Max should be greater than recommended');
    assert.equal(res.basis, 'admin_rules', 'Should use admin rules when no past sales');
    assert.equal(res.isRoughEstimate, true, 'Should be flagged as rough estimate');
    assert.equal(res.sampleSalesCount, 0, 'Past sales count should be 0');
    assert.equal(res.needsManualReview, false, 'Known model with no major repairs should not force manual review');
    assert.ok(Array.isArray(res.reasons) && res.reasons.length >= 2, 'Should provide bullet reasons');
    assert.ok(res.reasons.some((r) => r.includes('depreciation')), 'Should explain age depreciation');
    console.log('PASS 1: Normal input produces valid range, rough admin-rule basis, and clear reasons.');
  }

  // 2. Wrong / invalid inputs and invalid rule updates rejected with 400 EstimatorServiceError
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });

    await assert.rejects(
      async () => {
        await engine.calculateEstimate({
          brand: '',
          model: 'iPhone 13',
          storageGb: 128,
          ramGb: 6,
          ageMonths: 12,
          condition: 'Good',
          repairs: [],
          accessories: [],
        });
      },
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_BRAND',
      'Should reject empty brand with 400 INVALID_BRAND',
    );

    await assert.rejects(
      async () => {
        await engine.calculateEstimate({
          brand: 'Apple',
          model: '',
          storageGb: 128,
          ramGb: 6,
          ageMonths: 12,
          condition: 'Good',
          repairs: [],
          accessories: [],
        });
      },
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_MODEL',
      'Should reject empty model with 400 INVALID_MODEL',
    );

    await assert.rejects(
      async () => {
        await engine.calculateEstimate({
          brand: 'Apple',
          model: 'iPhone 13',
          storageGb: 128,
          ramGb: 6,
          ageMonths: -5,
          condition: 'Good',
          repairs: [],
          accessories: [],
        });
      },
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_AGE',
      'Should reject negative age with 400 INVALID_AGE',
    );

    await assert.rejects(
      async () => {
        await engine.calculateEstimate({
          brand: 'Apple',
          model: 'iPhone 13',
          storageGb: 99999,
          ramGb: 6,
          ageMonths: 12,
          condition: 'Good',
          repairs: [],
          accessories: [],
        });
      },
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_STORAGE',
      'Should reject invalid storage with 400 INVALID_STORAGE',
    );

    assert.throws(
      () => engine.updateValuationRules({ annualDepreciationPct: 2 }, 'admin@getsetmobiles.com'),
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_RULE_VALUE',
      'Should reject out-of-bounds annualDepreciationPct',
    );

    assert.throws(
      () => engine.updateCalibrationFinalPrice('EST-1', 0, 'bad price'),
      (err: unknown) => err instanceof EstimatorServiceError && err.statusCode === 400 && err.code === 'INVALID_FINAL_PRICE',
      'Should reject non-positive finalPriceInr',
    );
    console.log('PASS 2: Wrong inputs, out-of-bounds rules, and invalid inspected price rejected with 400.');
  }

  // 3. Past sales grounding kicks in when verified sales threshold is met
  {
    const mockSales = [
      { brand: 'OnePlus', model: 'OnePlus 11', priceInr: 32000 },
      { brand: 'OnePlus', model: 'OnePlus 11', priceInr: 31500 },
      { brand: 'OnePlus', model: 'OnePlus 11', priceInr: 33000 },
    ];

    const engine = createPriceEstimatorEngine({
      aiClient: null,
      mockSalesData: mockSales,
    });

    const res = await engine.calculateEstimate({
      brand: 'OnePlus',
      model: 'OnePlus 11',
      storageGb: 256,
      ramGb: 16,
      ageMonths: 10,
      condition: 'Excellent',
      repairs: ['none'],
      accessories: ['box', 'bill', 'charger'],
    });

    assert.equal(res.basis, 'past_sales', 'Basis should switch to past_sales');
    assert.equal(res.isRoughEstimate, false, 'Should not be marked as rough estimate');
    assert.equal(res.sampleSalesCount, 3, 'Sample sales count should match 3');
    assert.ok(res.reasons.some((r) => r.includes('3 verified past sales')), 'Reasons should reference past sales');
    console.log('PASS 3: Past sales grounding engages when threshold is satisfied.');
  }

  // 4. Admin updates valuation rules and subsequent calculations update
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });
    const input: EstimateInput = {
      brand: 'Samsung',
      model: 'Galaxy S21',
      storageGb: 128,
      ramGb: 8,
      ageMonths: 24,
      condition: 'Good',
      repairs: ['none'],
      accessories: [],
      originalPriceInr: 50000,
    };

    const before = await engine.calculateEstimate(input);

    engine.updateValuationRules({ annualDepreciationPct: 45 }, 'admin@getsetmobiles.com');
    const rules = engine.getValuationRules();
    assert.equal(rules.annualDepreciationPct, 45, 'Rules should reflect updated annual depreciation');

    const after = await engine.calculateEstimate(input);
    assert.ok(after.recommendedInr < before.recommendedInr, 'Higher depreciation should lower the recommended valuation');
    console.log(`PASS 4: Admin rule updates persist and dynamically reweight valuations (before: ₹${before.recommendedInr}, after: ₹${after.recommendedInr}).`);
  }

  // 5. Repair penalties and accessories bonuses apply correctly
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });
    const baseInput: EstimateInput = {
      brand: 'Apple',
      model: 'iPhone 12',
      storageGb: 128,
      ramGb: 4,
      ageMonths: 20,
      condition: 'Good',
      repairs: ['none'],
      accessories: [],
      originalPriceInr: 45000,
    };

    const pristine = await engine.calculateEstimate(baseInput);

    const withRepairs = await engine.calculateEstimate({
      ...baseInput,
      repairs: ['screen_third_party', 'battery_replaced'],
    });

    assert.ok(withRepairs.recommendedInr < pristine.recommendedInr, 'Third-party screen & battery repair should deduct valuation');
    assert.ok(withRepairs.reasons.some((r) => r.includes('repairs')), 'Reasons must cite the reported repairs');

    const withAccessories = await engine.calculateEstimate({
      ...baseInput,
      accessories: ['box', 'bill', 'charger', 'cable'],
    });

    assert.ok(withAccessories.recommendedInr > pristine.recommendedInr, 'Box, bill, charger, cable should add value bonus');
    console.log('PASS 5: Repair penalties and accessory bonuses calculate accurately.');
  }

  // 6. Save estimate on submit + admin final inspected price calibration + fallback upsert
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });
    const estimate = await engine.calculateEstimate({
      brand: 'Google',
      model: 'Pixel 7',
      storageGb: 128,
      ramGb: 8,
      ageMonths: 14,
      condition: 'Good',
      repairs: ['none'],
      accessories: ['box'],
      originalPriceInr: 42000,
    });

    assert.ok(estimate.valuationId, 'Valuation must have a tracking ID');

    const saved = engine.recordCalibration({
      sellRequestId: 'GSM-S201',
      brand: 'Google',
      model: 'Pixel 7',
      storageGb: 128,
      ramGb: 8,
      ageMonths: 14,
      condition: 'Good',
      repairs: ['none'],
      accessories: ['box'],
      estimatedMinInr: estimate.estimateMinInr,
      estimatedMaxInr: estimate.estimateMaxInr,
      recommendedInr: estimate.recommendedInr,
      basis: estimate.basis,
    });
    assert.equal(saved.id, 'GSM-S201');

    const updated = engine.updateCalibrationFinalPrice(
      'GSM-S201',
      23500,
      'Display verified flawless, minor edge scuff.',
    );
    assert.equal(updated.finalPriceInr, 23500, 'Final price should be recorded');
    assert.equal(updated.adminNote, 'Display verified flawless, minor edge scuff.');

    const upserted = engine.updateCalibrationFinalPrice(
      'GSM-S101',
      14200,
      'Sample device verified.',
      {
        sellRequestId: 'GSM-S101',
        brand: 'Apple',
        model: 'iPhone 11',
        recommendedInr: 15400,
        estimatedMinInr: 14200,
        estimatedMaxInr: 16600,
        basis: 'admin_rules',
      },
    );
    assert.equal(upserted.finalPriceInr, 14200);
    assert.equal(engine.getCalibrationHistory().length, 2, 'Calibration history should contain both records');
    console.log('PASS 6: Submitted estimates and final inspected prices save and calibrate cleanly.');
  }

  // 7. Failure & unsure cases: AI failure, AI unsure, unknown model, and major repair flag manual review
  {
    const failedAiEngine = createPriceEstimatorEngine({ forceAiFailure: true });
    const failRes = await failedAiEngine.calculateEstimate({
      brand: 'Samsung',
      model: 'Galaxy S23',
      storageGb: 256,
      ramGb: 8,
      ageMonths: 12,
      condition: 'Very good',
      repairs: ['none'],
      accessories: ['box'],
    });
    assert.equal(failRes.aiStatus, 'unavailable_fallback');
    assert.equal(failRes.needsManualReview, true);
    assert.ok(failRes.statusMessage && failRes.statusMessage.includes('manual admin review'));
    assert.ok(failRes.recommendedInr > 0, 'Still returns rule-based fallback price range');

    const unsureAiEngine = createPriceEstimatorEngine({ forceAiUnsure: true });
    const unsureRes = await unsureAiEngine.calculateEstimate({
      brand: 'Other',
      model: 'Xperia Prototype X99',
      storageGb: 128,
      ramGb: 8,
      ageMonths: 10,
      condition: 'Good',
      repairs: ['motherboard_repaired'],
      accessories: [],
    });
    assert.equal(unsureRes.aiStatus, 'unsure_manual_review');
    assert.equal(unsureRes.needsManualReview, true);
    assert.ok(unsureRes.statusMessage && unsureRes.statusMessage.length > 10);
    console.log('PASS 7: AI failure, AI unsure, unlisted model, and motherboard repair clearly flag manual review.');
  }

  // 8. Seller condition notes risk flagging & technician inspection checklist
  {
    const engine = createPriceEstimatorEngine({ aiClient: null });
    const res = await engine.calculateEstimate({
      brand: 'Apple',
      model: 'iPhone 13',
      storageGb: 128,
      ramGb: 4,
      ageMonths: 18,
      condition: 'Good',
      repairs: ['none'],
      accessories: ['box'],
      notes: 'Small hairline crack near corner and Face ID not working reliably.',
    });

    assert.equal(res.needsManualReview, true, 'Defect notes should flag manual review');
    assert.ok(res.noteRiskFlags.length >= 2, 'Should flag both screen crack and biometric keywords');
    assert.ok(
      res.inspectionChecklist.some((item) => item.toLowerCase().includes('face id')),
      'Checklist should include targeted Face ID check',
    );
    console.log('PASS 8: Seller notes defect scan flags risks and generates targeted inspection checks.');
  }

  // 9. Admin calibration insights (zero inspected, drift calculation, and AI-failure fallback)
  {
    const engine = createPriceEstimatorEngine({ forceAiFailure: true });
    const emptyInsights = await engine.generateCalibrationInsights();
    assert.equal(emptyInsights.inspectedCount, 0);

    engine.upsertCalibrationRecords([
      {
        id: 'CAL-T1',
        sellRequestId: 'GSM-T1',
        brand: 'Samsung',
        model: 'Galaxy S23',
        storageGb: 256,
        ramGb: 8,
        ageMonths: 12,
        condition: 'Good',
        repairs: ['none'],
        accessories: [],
        estimatedMinInr: 28000,
        estimatedMaxInr: 33000,
        recommendedInr: 30000,
        basis: 'admin_rules',
        finalPriceInr: 26000,
        inspectedAt: Date.now(),
        createdAt: Date.now(),
      },
      {
        id: 'CAL-T2',
        sellRequestId: 'GSM-T2',
        brand: 'Apple',
        model: 'iPhone 13',
        storageGb: 128,
        ramGb: 4,
        ageMonths: 18,
        condition: 'Good',
        repairs: ['none'],
        accessories: ['box'],
        estimatedMinInr: 26000,
        estimatedMaxInr: 30000,
        recommendedInr: 28000,
        basis: 'admin_rules',
        finalPriceInr: 25000,
        inspectedAt: Date.now(),
        createdAt: Date.now(),
      },
    ]);

    const insights = await engine.generateCalibrationInsights();
    assert.equal(insights.inspectedCount, 2);
    assert.equal(insights.avgDeltaInr, -3500);
    assert.equal(insights.aiUsed, false);
    assert.ok(insights.summary.includes('LOWER'), 'Should report negative drift honestly');
    assert.ok(insights.suggestions.length >= 1, 'Should suggest rule calibration');
    console.log('PASS 9: Admin calibration insights compute accurate drift and degrade gracefully when AI fails.');
  }

  console.log('ALL 9 SMART ESTIMATOR TESTS PASSED.');
}

void runTests();
