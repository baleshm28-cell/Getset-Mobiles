import {
  classifyGeminiError,
  DEFAULT_GEMINI_MODEL,
  extractGeminiJsonObject,
  extractGeminiUrlCitations,
  getGeminiClient,
  withGeminiRetry,
  type GeminiInteractionsLike,
} from './geminiService.ts';
import type { ServerPaymentOrder } from './payments.ts';

export type PhoneCondition = 'Excellent' | 'Very good' | 'Good' | 'Fair';

export type RepairType =
  | 'none'
  | 'screen_authorized'
  | 'screen_third_party'
  | 'battery_replaced'
  | 'camera_repaired'
  | 'motherboard_repaired'
  | 'other';

export type AccessoryType = 'box' | 'bill' | 'charger' | 'cable';

export interface EstimateInput {
  brand: string;
  model: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  repairs: RepairType[];
  accessories: AccessoryType[];
  originalPriceInr?: number;
  notes?: string;
}

export interface ValuationRules {
  brandTierMultipliers: Record<string, number>;
  annualDepreciationPct: number;
  maxDepreciationPct: number;
  conditionMultipliers: Record<PhoneCondition, number>;
  repairDeductions: Record<RepairType, number>;
  accessoriesBonuses: Record<AccessoryType, number>;
  minSalesThreshold: number;
  minValuationFloorInr: number;
  updatedAt: number;
  updatedBy: string;
}

export type EstimateAiStatus =
  | 'used'
  | 'unavailable_fallback'
  | 'unsure_manual_review'
  | 'not_needed';

export interface GroundingSource {
  url: string;
  title?: string;
}

export interface SmartEstimateResult {
  estimateMinInr: number;
  estimateMaxInr: number;
  recommendedInr: number;
  basis: 'past_sales' | 'admin_rules' | 'ai_assisted';
  isRoughEstimate: boolean;
  sampleSalesCount: number;
  reasons: string[];
  inspectionChecklist: string[];
  noteRiskFlags: string[];
  negotiableNote: string;
  valuationId: string;
  createdAt: number;
  aiStatus: EstimateAiStatus;
  needsManualReview: boolean;
  statusMessage?: string;
  groundingUsed?: boolean;
  groundingStatus?: 'used' | 'unavailable_fallback' | 'billing_required' | 'not_configured';
  groundingDate?: number;
  groundingNotice?: string;
  groundingSummary?: string;
  groundingSources?: GroundingSource[];
  marketReferenceRangeInr?: { min: number; max: number };
}

export interface CalibrationRecord {
  id: string;
  sellRequestId?: string;
  userId?: string;
  brand: string;
  model: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  repairs: RepairType[];
  accessories: AccessoryType[];
  estimatedMinInr: number;
  estimatedMaxInr: number;
  recommendedInr: number;
  basis: string;
  finalPriceInr?: number;
  inspectedAt?: number;
  adminNote?: string;
  createdAt: number;
}

export interface CalibrationInsightsResult {
  inspectedCount: number;
  totalRecords: number;
  avgDeltaInr: number;
  avgDeltaPct: number;
  aiUsed: boolean;
  summary: string;
  suggestions: string[];
  statusMessage?: string;
}

export class EstimatorServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const DEFAULT_VALUATION_RULES: ValuationRules = {
  brandTierMultipliers: {
    Apple: 1.08,
    Samsung: 1.0,
    OnePlus: 0.96,
    Google: 0.95,
    Xiaomi: 0.88,
    Vivo: 0.86,
    Oppo: 0.86,
    Realme: 0.84,
    Motorola: 0.84,
    Other: 0.82,
  },
  annualDepreciationPct: 22,
  maxDepreciationPct: 75,
  conditionMultipliers: {
    Excellent: 1.0,
    'Very good': 0.92,
    Good: 0.82,
    Fair: 0.68,
  },
  repairDeductions: {
    none: 0,
    screen_authorized: 0.08,
    screen_third_party: 0.18,
    battery_replaced: 0.06,
    camera_repaired: 0.12,
    motherboard_repaired: 0.25,
    other: 0.1,
  },
  accessoriesBonuses: {
    box: 0.03,
    bill: 0.04,
    charger: 0.03,
    cable: 0.01,
  },
  minSalesThreshold: 3,
  minValuationFloorInr: 500,
  updatedAt: Date.now(),
  updatedBy: 'system_default',
};

// Rough launch reference prices used ONLY when no original price or past sales exist
const REFERENCE_MODEL_BASELINES: Record<string, number> = {
  'iphone 15 pro max': 149900,
  'iphone 15 pro': 129900,
  'iphone 15': 69900,
  'iphone 14 pro max': 129900,
  'iphone 14': 59900,
  'iphone 13': 49900,
  'iphone 12': 39900,
  'iphone 11': 32900,
  'galaxy s24 ultra': 129999,
  'galaxy s23 ultra': 104999,
  'galaxy s23': 54999,
  'galaxy s22': 39999,
  'galaxy s21': 28999,
  'galaxy a54': 32999,
  'galaxy a34': 24999,
  'oneplus 12': 64999,
  'oneplus 11': 49999,
  'oneplus 10 pro': 42999,
  'oneplus 9 pro': 34999,
  'oneplus nord 3': 28999,
  'pixel 8 pro': 89999,
  'pixel 8': 64999,
  'pixel 7a': 34999,
  'redmi note 13 pro': 24999,
  'redmi note 12': 14999,
};

function inferBaselinePrice(
  brand: string,
  model: string,
  storageGb: number,
): { price: number; knownModel: boolean } {
  const normalized = model.toLowerCase().trim();
  for (const [key, price] of Object.entries(REFERENCE_MODEL_BASELINES)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      const storageBump = storageGb > 128 ? (storageGb / 128 - 1) * 0.12 : 0;
      return { price: Math.round(price * (1 + storageBump)), knownModel: true };
    }
  }

  // Generic tier fallback when model is unlisted and no original price provided
  const brandLower = brand.toLowerCase();
  let base = 25000;
  if (brandLower.includes('apple')) base = 55000;
  else if (brandLower.includes('samsung')) base = 35000;
  else if (brandLower.includes('oneplus') || brandLower.includes('google')) base = 38000;
  else if (brandLower.includes('xiaomi') || brandLower.includes('redmi') || brandLower.includes('realme')) {
    base = 18000;
  }

  if (storageGb >= 512) base *= 1.35;
  else if (storageGb >= 256) base *= 1.18;
  return { price: Math.round(base), knownModel: false };
}

const NOTE_RISK_PATTERNS: { regex: RegExp; flag: string; check: string }[] = [
  {
    regex: /\b(crack|cracked|shatter|shattered|broken glass|spiderweb)\b/i,
    flag: 'Seller notes mention cracked/broken glass or screen',
    check: 'Inspect front display & back glass closely under bright light for hairline cracks',
  },
  {
    regex: /\b(green line|pink line|dead pixel|burn[- ]?in|tint|flicker|touch issue|ghost touch)\b/i,
    flag: 'Seller notes mention display anomaly or touch defect',
    check: 'Run full RGB screen uniformity & multi-touch grid test',
  },
  {
    regex: /\b(water|liquid|moisture|wet|submerged|rain)\b/i,
    flag: 'Seller notes mention liquid/moisture exposure',
    check: 'Check SIM-tray Liquid Contact Indicator (LCI) and internal corrosion',
  },
  {
    regex: /\b(face id|faceid|fingerprint|touch id|biometric)\b/i,
    flag: 'Seller notes reference biometric sensor behaviour',
    check: 'Verify Face ID / fingerprint enrollment and unlock reliability',
  },
  {
    regex: /\b(battery drain|swollen|bulge|overheat|heating)\b/i,
    flag: 'Seller notes mention battery drain, swelling, or overheating',
    check: 'Check battery cycle/health diagnostic & inspect chassis for swelling',
  },
  {
    regex: /\b(camera|lens|focus|blur|shake|ois|speaker|mic|network|sim|charging port)\b/i,
    flag: 'Seller notes mention camera, audio, charging, or cellular hardware',
    check: 'Test all camera lenses, mic/speaker clarity, charging wattage & dual-SIM signal',
  },
];

function buildDeterministicNotesAndChecklist(
  condition: PhoneCondition,
  repairs: RepairType[],
  accessories: AccessoryType[],
  cleanNotes: string,
): { noteRiskFlags: string[]; inspectionChecklist: string[] } {
  const noteRiskFlags: string[] = [];
  const checklist = new Set<string>([
    'Verify 15-digit IMEI matches Settings (*#06#) and confirm device is not EMI/carrier locked',
    condition === 'Fair' || condition === 'Good'
      ? 'Check frame dents, charging port wear, and speaker mesh cleanliness'
      : 'Confirm pristine display coating and zero frame scuffs under bright light',
  ]);

  if (repairs.includes('screen_third_party') || repairs.includes('screen_authorized')) {
    checklist.add('Test True Tone / auto-brightness, touch responsiveness, and display colour uniformity');
  }
  if (repairs.includes('battery_replaced')) {
    checklist.add('Verify battery health % and check for genuine battery warning in Settings');
  }
  if (repairs.includes('camera_repaired')) {
    checklist.add('Test ultrawide, main, and front camera focus & OIS stability');
  }
  if (repairs.includes('motherboard_repaired')) {
    checklist.add('Run extended Wi-Fi, Bluetooth, GPS, and thermal stress check for board stability');
  }
  if (accessories.includes('box') || accessories.includes('bill')) {
    checklist.add('Match original box/invoice IMEI against device settings');
  }

  if (cleanNotes) {
    for (const rule of NOTE_RISK_PATTERNS) {
      if (rule.regex.test(cleanNotes)) {
        noteRiskFlags.push(rule.flag);
        checklist.add(rule.check);
      }
    }
  }

  return {
    noteRiskFlags,
    inspectionChecklist: Array.from(checklist).slice(0, 6),
  };
}

/**
 * Builds a strictly public, non-PII market pricing query for Google Search Grounding.
 * Strips any accidental 10–16 digit numbers (IMEIs/phones/Aadhaar), emails, or invoice terms.
 */
export function sanitizePublicMarketQuery(
  brand: string,
  model: string,
  storageGb: number,
  ageMonths: number,
  condition: PhoneCondition,
): string {
  const stripPrivate = (s: string) =>
    s
      .replace(/\b\d{10,16}\b/g, '')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
      .replace(/\b(imei|aadhaar|pan|gstin|invoice|bill\s*no)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  const safeBrand = stripPrivate(brand).slice(0, 40);
  const safeModel = stripPrivate(model).slice(0, 60);
  return `Typical second-hand refurbished resale price range in India (INR) for ${safeBrand} ${safeModel} ${storageGb}GB (~${ageMonths} months old, ${condition} condition). Summarize in 1-2 short sentences with approximate INR price range.`;
}

export function extractUrlCitations(steps: unknown): GroundingSource[] {
  if (!Array.isArray(steps)) return [];
  const seen = new Set<string>();
  const out: GroundingSource[] = [];

  for (const step of steps) {
    if (!step || typeof step !== 'object' || (step as { type?: unknown }).type !== 'model_output') {
      continue;
    }
    const content = (step as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (!block || typeof block !== 'object' || (block as { type?: unknown }).type !== 'text') {
        continue;
      }
      const annotations = (block as { annotations?: unknown }).annotations;
      if (!Array.isArray(annotations)) continue;
      for (const ann of annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const typed = ann as { type?: unknown; url?: unknown; title?: unknown };
        if (typed.type === 'url_citation' && typeof typed.url === 'string') {
          try {
            const parsedUrl = new URL(typed.url);
            if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
              const normalizedUrl = parsedUrl.toString();
              if (!seen.has(normalizedUrl)) {
                seen.add(normalizedUrl);
                out.push({
                  url: normalizedUrl,
                  title:
                    typeof typed.title === 'string' && typed.title.trim()
                      ? typed.title.trim().slice(0, 120)
                      : parsedUrl.hostname,
                });
              }
            }
          } catch {
            // Skip malformed URLs
          }
        }
      }
    }
  }
  return out.slice(0, 5);
}

function extractInrRangeFromText(text: string): { min: number; max: number } | undefined {
  const matches = Array.from(text.matchAll(/(?:₹|INR|Rs\.?)\s*([0-9][0-9,]{2,6})/gi));
  const vals = matches
    .map((m) => Number(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 300000);
  if (vals.length === 0) return undefined;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return { min, max };
}

export interface PriceEstimatorEngine {
  getValuationRules(): ValuationRules;
  updateValuationRules(rules: Partial<ValuationRules>, updatedBy: string): ValuationRules;
  calculateEstimate(input: EstimateInput): Promise<SmartEstimateResult>;
  recordCalibration(record: Omit<CalibrationRecord, 'id' | 'createdAt'>): CalibrationRecord;
  upsertCalibrationRecords(records: CalibrationRecord[]): void;
  updateCalibrationFinalPrice(
    id: string,
    finalPriceInr: number,
    adminNote?: string,
    fallbackContext?: Partial<Omit<CalibrationRecord, 'id' | 'createdAt'>>,
  ): CalibrationRecord;
  getCalibrationHistory(): CalibrationRecord[];
  generateCalibrationInsights(): Promise<CalibrationInsightsResult>;
}

export function createPriceEstimatorEngine(options?: {
  getPaidOrders?: () => ServerPaymentOrder[];
  aiClient?: GeminiInteractionsLike | null;
  mockSalesData?: Array<{ brand: string; model: string; priceInr: number }>;
  forceAiFailure?: boolean;
  forceAiUnsure?: boolean;
  runAiInTest?: boolean;
  enableSearchGrounding?: boolean;
}): PriceEstimatorEngine {
  let currentRules: ValuationRules = {
    ...DEFAULT_VALUATION_RULES,
    brandTierMultipliers: { ...DEFAULT_VALUATION_RULES.brandTierMultipliers },
    conditionMultipliers: { ...DEFAULT_VALUATION_RULES.conditionMultipliers },
    repairDeductions: { ...DEFAULT_VALUATION_RULES.repairDeductions },
    accessoriesBonuses: { ...DEFAULT_VALUATION_RULES.accessoriesBonuses },
  };
  const calibrationRecords: CalibrationRecord[] = [];
  const marketGroundingCache = new Map<
    string,
    {
      expiresAt: number;
      summary: string;
      sources: GroundingSource[];
      rangeInr?: { min: number; max: number };
    }
  >();

  const ai: GeminiInteractionsLike | null =
    options && 'aiClient' in options
      ? ((options.aiClient ?? null) as GeminiInteractionsLike | null)
      : (getGeminiClient() as unknown as GeminiInteractionsLike | null);

  const getPastSalesForModel = (brand: string, model: string): number[] => {
    const prices: number[] = [];
    const bNorm = brand.toLowerCase().trim();
    const mNorm = model.toLowerCase().trim();

    if (options?.getPaidOrders) {
      const paid = options.getPaidOrders();
      for (const order of paid) {
        const orderPhoneName = (order.phoneName || '').toLowerCase();
        if (
          orderPhoneName.includes(mNorm) ||
          (mNorm.length >= 4 && orderPhoneName.includes(mNorm.slice(0, 8)))
        ) {
          prices.push(order.amountInr);
        }
      }
    }

    if (options?.mockSalesData) {
      for (const item of options.mockSalesData) {
        if (
          item.brand.toLowerCase() === bNorm &&
          (item.model.toLowerCase().includes(mNorm) || mNorm.includes(item.model.toLowerCase()))
        ) {
          prices.push(item.priceInr);
        }
      }
    }

    return prices;
  };

  const updateValuationRules = (
    updates: Partial<ValuationRules>,
    updatedBy: string,
  ): ValuationRules => {
    if (!updates || typeof updates !== 'object') {
      throw new EstimatorServiceError(400, 'INVALID_RULES', 'Valuation rules payload is required.');
    }

    const nextRules: ValuationRules = {
      ...currentRules,
      brandTierMultipliers: { ...currentRules.brandTierMultipliers },
      conditionMultipliers: { ...currentRules.conditionMultipliers },
      repairDeductions: { ...currentRules.repairDeductions },
      accessoriesBonuses: { ...currentRules.accessoriesBonuses },
    };

    if (updates.annualDepreciationPct !== undefined) {
      const v = Number(updates.annualDepreciationPct);
      if (!Number.isFinite(v) || v < 5 || v > 60) {
        throw new EstimatorServiceError(
          400,
          'INVALID_RULE_VALUE',
          'Annual depreciation must be between 5% and 60%.',
        );
      }
      nextRules.annualDepreciationPct = v;
    }

    if (updates.maxDepreciationPct !== undefined) {
      const v = Number(updates.maxDepreciationPct);
      if (!Number.isFinite(v) || v < 30 || v > 95) {
        throw new EstimatorServiceError(
          400,
          'INVALID_RULE_VALUE',
          'Max depreciation cap must be between 30% and 95%.',
        );
      }
      nextRules.maxDepreciationPct = v;
    }

    if (updates.minSalesThreshold !== undefined) {
      const v = Number(updates.minSalesThreshold);
      if (!Number.isInteger(v) || v < 1 || v > 50) {
        throw new EstimatorServiceError(
          400,
          'INVALID_RULE_VALUE',
          'Past sales threshold must be an integer between 1 and 50.',
        );
      }
      nextRules.minSalesThreshold = v;
    }

    if (updates.minValuationFloorInr !== undefined) {
      const v = Number(updates.minValuationFloorInr);
      if (!Number.isFinite(v) || v < 100 || v > 50000) {
        throw new EstimatorServiceError(
          400,
          'INVALID_RULE_VALUE',
          'Minimum valuation floor must be between ₹100 and ₹50,000.',
        );
      }
      nextRules.minValuationFloorInr = Math.round(v);
    }

    if (updates.conditionMultipliers) {
      for (const grade of ['Excellent', 'Very good', 'Good', 'Fair'] as const) {
        const val = updates.conditionMultipliers[grade];
        if (val !== undefined) {
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0.2 || n > 1.2) {
            throw new EstimatorServiceError(
              400,
              'INVALID_RULE_VALUE',
              `Condition multiplier for ${grade} must be between 0.2 and 1.2.`,
            );
          }
          nextRules.conditionMultipliers[grade] = n;
        }
      }
    }

    if (updates.repairDeductions) {
      for (const [k, rawVal] of Object.entries(updates.repairDeductions)) {
        const n = Number(rawVal);
        if (!Number.isFinite(n) || n < 0 || n > 0.7) {
          throw new EstimatorServiceError(
            400,
            'INVALID_RULE_VALUE',
            `Repair deduction for ${k} must be between 0 and 0.7.`,
          );
        }
        nextRules.repairDeductions[k as RepairType] = n;
      }
    }

    if (updates.accessoriesBonuses) {
      for (const [k, rawVal] of Object.entries(updates.accessoriesBonuses)) {
        const n = Number(rawVal);
        if (!Number.isFinite(n) || n < 0 || n > 0.25) {
          throw new EstimatorServiceError(
            400,
            'INVALID_RULE_VALUE',
            `Accessory bonus for ${k} must be between 0 and 0.25.`,
          );
        }
        nextRules.accessoriesBonuses[k as AccessoryType] = n;
      }
    }

    nextRules.updatedAt = Date.now();
    nextRules.updatedBy = updatedBy || 'admin';
    currentRules = nextRules;
    return { ...currentRules };
  };

  const calculateEstimate = async (input: EstimateInput): Promise<SmartEstimateResult> => {
    if (!input.brand || typeof input.brand !== 'string' || !input.brand.trim()) {
      throw new EstimatorServiceError(400, 'INVALID_BRAND', 'Brand name is required.');
    }
    if (!input.model || typeof input.model !== 'string' || !input.model.trim()) {
      throw new EstimatorServiceError(400, 'INVALID_MODEL', 'Model name is required.');
    }
    if (!Number.isFinite(input.storageGb) || input.storageGb <= 0 || input.storageGb > 2048) {
      throw new EstimatorServiceError(
        400,
        'INVALID_STORAGE',
        'Storage must be between 1 and 2048 GB.',
      );
    }
    if (!Number.isFinite(input.ramGb) || input.ramGb <= 0 || input.ramGb > 64) {
      throw new EstimatorServiceError(400, 'INVALID_RAM', 'RAM must be between 1 and 64 GB.');
    }
    if (!Number.isFinite(input.ageMonths) || input.ageMonths < 0 || input.ageMonths > 180) {
      throw new EstimatorServiceError(
        400,
        'INVALID_AGE',
        'Age in months must be between 0 and 180.',
      );
    }
    const validConditions: PhoneCondition[] = ['Excellent', 'Very good', 'Good', 'Fair'];
    if (!validConditions.includes(input.condition)) {
      throw new EstimatorServiceError(
        400,
        'INVALID_CONDITION',
        'Valid condition grade is required.',
      );
    }

    if (
      input.originalPriceInr !== undefined &&
      (!Number.isFinite(input.originalPriceInr) ||
        input.originalPriceInr <= 0 ||
        input.originalPriceInr > 500_000)
    ) {
      throw new EstimatorServiceError(
        400,
        'INVALID_ORIGINAL_PRICE',
        'Original purchase price must be between ₹1 and ₹5,00,000.',
      );
    }

    const cleanBrand = input.brand.trim().slice(0, 50);
    const cleanModel = input.model.trim().slice(0, 80);
    const validRepairs: RepairType[] = [
      'none',
      'screen_authorized',
      'screen_third_party',
      'battery_replaced',
      'camera_repaired',
      'motherboard_repaired',
      'other',
    ];
    const cleanRepairs = Array.isArray(input.repairs)
      ? input.repairs
          .slice(0, 7)
          .filter((r): r is RepairType => typeof r === 'string' && validRepairs.includes(r as RepairType))
      : [];
    const validAccessories: AccessoryType[] = ['box', 'bill', 'charger', 'cable'];
    const cleanAccessories = Array.isArray(input.accessories)
      ? input.accessories
          .slice(0, 4)
          .filter((a): a is AccessoryType => typeof a === 'string' && validAccessories.includes(a as AccessoryType))
      : [];

    const pastSales = getPastSalesForModel(cleanBrand, cleanModel);
    const hasEnoughSales = pastSales.length >= currentRules.minSalesThreshold;

    let baseValuation: number;
    let basis: 'past_sales' | 'admin_rules' = 'admin_rules';
    let isRoughEstimate = true;
    let knownModel = true;

    if (hasEnoughSales) {
      basis = 'past_sales';
      isRoughEstimate = false;
      baseValuation = pastSales.reduce((a, b) => a + b, 0) / pastSales.length;
    } else {
      basis = 'admin_rules';
      isRoughEstimate = true;
      const hasUserOriginalPrice =
        input.originalPriceInr !== undefined &&
        Number.isFinite(input.originalPriceInr) &&
        input.originalPriceInr > 0;
      const inferred = inferBaselinePrice(cleanBrand, cleanModel, input.storageGb);
      knownModel = hasUserOriginalPrice || inferred.knownModel;
      const baseline = hasUserOriginalPrice ? Number(input.originalPriceInr) : inferred.price;

      const brandMult =
        currentRules.brandTierMultipliers[cleanBrand] ??
        currentRules.brandTierMultipliers.Other ??
        0.85;

      const years = input.ageMonths / 12;
      const rawDepreciation = (currentRules.annualDepreciationPct / 100) * years;
      const cappedDepreciation = Math.min(currentRules.maxDepreciationPct / 100, rawDepreciation);
      const ageFactor = Math.max(0.18, 1 - cappedDepreciation);

      baseValuation = baseline * brandMult * ageFactor;
    }

    const condMult = currentRules.conditionMultipliers[input.condition] ?? 0.82;

    let repairPenaltySum = 0;
    for (const r of cleanRepairs) {
      repairPenaltySum += currentRules.repairDeductions[r] ?? 0;
    }
    const repairFactor = Math.max(0.4, 1 - repairPenaltySum);

    let accessoriesBonusSum = 0;
    for (const a of cleanAccessories) {
      accessoriesBonusSum += currentRules.accessoriesBonuses[a] ?? 0;
    }
    const accessoriesFactor = 1 + accessoriesBonusSum;

    const rawRecommended = baseValuation * condMult * repairFactor * accessoriesFactor;
    const roundedRecommended = Math.max(
      currentRules.minValuationFloorInr,
      Math.round(rawRecommended / 100) * 100,
    );

    const minSpread = Math.max(
      currentRules.minValuationFloorInr,
      Math.round((roundedRecommended * 0.92) / 100) * 100,
    );
    const maxSpread = Math.round((roundedRecommended * 1.08) / 100) * 100;

    const ruleReasons: string[] = [];
    if (basis === 'past_sales') {
      ruleReasons.push(
        `Anchored on ${pastSales.length} verified past sales of similar ${cleanBrand} ${cleanModel} units (average ₹${Math.round(baseValuation).toLocaleString('en-IN')}).`,
      );
    } else {
      ruleReasons.push(
        `Rough estimate calculated via admin rules (${currentRules.annualDepreciationPct}% annual depreciation for ${input.ageMonths} months old device).`,
      );
    }

    ruleReasons.push(
      `Condition grade "${input.condition}" applied (${Math.round(condMult * 100)}% multiplier).`,
    );

    if (cleanRepairs.length > 0 && !cleanRepairs.includes('none')) {
      const repLabels = cleanRepairs.map((r) => r.replace(/_/g, ' ')).join(', ');
      ruleReasons.push(
        `Deductions applied for reported repairs: ${repLabels} (-${Math.round(repairPenaltySum * 100)}%).`,
      );
    } else {
      ruleReasons.push('Zero repair deductions: all original components reported.');
    }

    if (cleanAccessories.length > 0) {
      const accLabels = cleanAccessories
        .map((a) => a.charAt(0).toUpperCase() + a.slice(1))
        .join(', ');
      ruleReasons.push(
        `Accessories bonus added for: ${accLabels} (+${Math.round(accessoriesBonusSum * 100)}%).`,
      );
    } else {
      ruleReasons.push('No accessories included (standard handset-only valuation).');
    }

    const cleanNotes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
    const deterministicMeta = buildDeterministicNotesAndChecklist(
      input.condition,
      cleanRepairs,
      cleanAccessories,
      cleanNotes,
    );

    let finalReasons = ruleReasons;
    let finalChecklist = deterministicMeta.inspectionChecklist;
    let finalNoteRiskFlags = deterministicMeta.noteRiskFlags;
    let finalBasis: 'past_sales' | 'admin_rules' | 'ai_assisted' = basis;
    let aiStatus: EstimateAiStatus = 'not_needed';
    let needsManualReview =
      !knownModel ||
      cleanRepairs.includes('motherboard_repaired') ||
      cleanRepairs.includes('other') ||
      finalNoteRiskFlags.length > 0;
    let statusMessage: string | undefined =
      finalNoteRiskFlags.length > 0
        ? `Seller notes contain potential defect indicators (${finalNoteRiskFlags[0]}). Flagged for manual admin inspection.`
        : !knownModel
          ? 'This exact model lacks past sales history; showing a rough rule estimate and flagging for manual admin review.'
          : cleanRepairs.includes('motherboard_repaired')
            ? 'Motherboard/major repairs require manual technician inspection before final pricing.'
            : undefined;

    const canRunAi =
      Boolean(ai) &&
      !options?.forceAiUnsure &&
      !options?.forceAiFailure &&
      (options?.runAiInTest === true || process.env.NODE_ENV !== 'test');
    const canRunSearchGrounding = canRunAi && options?.enableSearchGrounding !== false;

    let groundingUsed = false;
    let groundingStatus: 'used' | 'unavailable_fallback' | 'billing_required' | 'not_configured' =
      'not_configured';
    let groundingDate: number | undefined;
    let groundingNotice: string | undefined;
    let groundingSummary: string | undefined;
    let groundingSources: GroundingSource[] | undefined;
    let marketReferenceRangeInr: { min: number; max: number } | undefined;

    if (canRunSearchGrounding && ai) {
      const cacheKey = `${cleanBrand.toLowerCase()}|${cleanModel.toLowerCase()}|${input.storageGb}|${input.condition}`;
      const cached = marketGroundingCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        groundingUsed = cached.sources.length > 0 || Boolean(cached.summary);
        groundingStatus = groundingUsed ? 'used' : 'unavailable_fallback';
        groundingDate = cached.expiresAt - 15 * 60 * 1000;
        groundingSummary = cached.summary;
        groundingSources = cached.sources;
        marketReferenceRangeInr = cached.rangeInr;
        groundingNotice = groundingUsed
          ? 'Live Google Search market prices loaded (cached 15 min, no personal data or IMEI sent).'
          : 'Google Search returned empty results — marked as Rough estimate.';
      } else {
        try {
          const timeoutPromise = new Promise<null>((_, reject) =>
            setTimeout(() => reject(new Error('GROUNDING_TIMEOUT')), 10000),
          );
          const publicQuery = sanitizePublicMarketQuery(
            cleanBrand,
            cleanModel,
            input.storageGb,
            input.ageMonths,
            input.condition,
          );
          const groundingPromise = withGeminiRetry(() =>
            ai.interactions.create({
              model: DEFAULT_GEMINI_MODEL,
              input: publicQuery,
              tools: [{ type: 'google_search' }],
              generation_config: { thinking_level: 'low' },
              store: false,
            }),
          );
          const gRes = (await Promise.race([groundingPromise, timeoutPromise])) as {
            output_text?: string;
            steps?: unknown;
          } | null;

          if (gRes && typeof gRes.output_text === 'string' && gRes.output_text.trim()) {
            const cleanText = gRes.output_text.trim().replace(/\s+/g, ' ').slice(0, 360);
            const sources = [
              ...extractGeminiUrlCitations(gRes.steps),
              ...extractUrlCitations(gRes.steps),
            ].filter((s, idx, arr) => arr.findIndex((x) => x.url === s.url) === idx);
            const parsedRange = extractInrRangeFromText(cleanText);
            const nowTs = Date.now();
            groundingUsed = true;
            groundingStatus = 'used';
            groundingDate = nowTs;
            groundingSummary = cleanText;
            groundingSources = sources;
            marketReferenceRangeInr = parsedRange;
            groundingNotice =
              sources.length > 0
                ? `Grounded with ${sources.length} Google Search source(s) on ${new Date(nowTs).toLocaleDateString('en-IN')}. Never uses personal data or IMEI.`
                : `Grounded with Google Search on ${new Date(nowTs).toLocaleDateString('en-IN')}. Never uses personal data or IMEI.`;
            marketGroundingCache.set(cacheKey, {
              expiresAt: nowTs + 15 * 60 * 1000,
              summary: cleanText,
              sources,
              rangeInr: parsedRange,
            });
          } else {
            groundingUsed = false;
            groundingStatus = 'unavailable_fallback';
            groundingNotice =
              'Google Search returned no market data — labeled Rough estimate using GetSetMobiles admin rules.';
          }
        } catch (err) {
          groundingUsed = false;
          const errCat = classifyGeminiError(err);
          if (errCat === 'billing_required' || errCat === 'auth_invalid') {
            groundingStatus = 'billing_required';
            groundingNotice =
              'Google Search Grounding requires an enabled billing tier or Search permissions on GEMINI_API_KEY. Using internal rules as a Rough estimate.';
          } else {
            groundingStatus = 'unavailable_fallback';
            groundingNotice =
              errCat === 'timeout'
                ? 'Google Search Grounding timed out. Using internal rules as a Rough estimate.'
                : errCat === 'quota_exceeded'
                  ? 'Google Search Grounding hit rate/quota limits. Using internal rules as a Rough estimate.'
                  : 'Google Search Grounding is temporarily unavailable. Using internal rules as a Rough estimate.';
          }
        }
      }
    } else if (!ai) {
      groundingStatus = 'not_configured';
      groundingNotice =
        'GEMINI_API_KEY is not configured on the server. Using internal rules as a Rough estimate.';
    } else if (options?.enableSearchGrounding === false) {
      groundingStatus = 'not_configured';
      groundingNotice = 'Live Google Search disabled for this request — Rough estimate from rules.';
    } else if (options?.forceAiFailure) {
      groundingStatus = 'unavailable_fallback';
      groundingNotice = 'Google Search unavailable — using internal rules as a Rough estimate.';
    }

    if (options?.forceAiUnsure) {
      aiStatus = 'unsure_manual_review';
      needsManualReview = true;
      statusMessage =
        'AI valuation summary is unsure for this device configuration. Showing rough admin-rule range; manual admin review will set the final price.';
    } else if (options?.forceAiFailure) {
      aiStatus = 'unavailable_fallback';
      needsManualReview = true;
      statusMessage =
        'AI explanation service failed. Showing deterministic admin-rule range; manual admin review will confirm your final price.';
    } else if (canRunAi && ai) {
      try {
        const timeoutPromise = new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('AI_TIMEOUT')), 10000),
        );

        const promptInput = `
You are a smartphone valuation assistant for GetSetMobiles India.
Given this second-hand phone valuation:
- Phone: ${cleanBrand} ${cleanModel} (${input.ramGb}GB RAM / ${input.storageGb}GB Storage)
- Age: ${input.ageMonths} months
- Condition: ${input.condition}
- Repairs: ${cleanRepairs.join(', ') || 'none'}
- Accessories: ${cleanAccessories.join(', ') || 'none'}
- Seller notes: ${cleanNotes || '(none provided)'}
- Calculated Range: ₹${minSpread.toLocaleString('en-IN')} to ₹${maxSpread.toLocaleString('en-IN')} (Recommended: ₹${roundedRecommended.toLocaleString('en-IN')})
- Basis: ${basis === 'past_sales' ? 'Verified past sales' : 'Admin rule formula (rough estimate)'}
${groundingSummary ? `- Live public market context: ${groundingSummary}` : ''}

Tasks:
1. Set "unsure": true if the model name looks nonsensical/unidentifiable OR if seller notes contradict the selected condition/repairs (e.g., undisclosed screen crack, water damage, dead biometrics).
2. Generate 3 to 4 short, plain-English bullet points ("reasons") explaining the price range without inventing extra fees or sales counts.
3. Generate "noteRiskFlags" (empty array if no undisclosed defect risks in seller notes).
4. Generate 3 to 4 concise "inspectionChecklist" steps for the GetSetMobiles technician to verify before paying the seller.
Return strict JSON.
`.trim();

        const aiPromise = withGeminiRetry(() =>
          ai.interactions.create({
            model: DEFAULT_GEMINI_MODEL,
            input: promptInput,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  unsure: { type: 'boolean' },
                  reasons: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '3 to 4 short explanation bullet points.',
                  },
                  noteRiskFlags: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Any defect or contradiction flags spotted in seller notes.',
                  },
                  inspectionChecklist: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '3 to 4 concrete technician inspection checks.',
                  },
                },
                required: ['unsure', 'reasons', 'noteRiskFlags', 'inspectionChecklist'],
              },
            },
          }),
        );

        const res = (await Promise.race([aiPromise, timeoutPromise])) as {
          output_text?: string;
        } | null;
        const parsed = res?.output_text
          ? extractGeminiJsonObject<{
              unsure?: boolean;
              reasons?: unknown[];
              noteRiskFlags?: unknown[];
              inspectionChecklist?: unknown[];
            }>(res.output_text)
          : null;
        if (parsed) {
          if (Array.isArray(parsed.noteRiskFlags)) {
            const cleanedFlags = parsed.noteRiskFlags
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .slice(0, 4);
            finalNoteRiskFlags = Array.from(new Set([...finalNoteRiskFlags, ...cleanedFlags])).slice(0, 4);
          }
          if (Array.isArray(parsed.inspectionChecklist)) {
            const cleanedChecks = parsed.inspectionChecklist
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .slice(0, 5);
            if (cleanedChecks.length > 0) finalChecklist = cleanedChecks;
          }
          if (parsed.unsure || finalNoteRiskFlags.length > 0) {
            aiStatus = parsed.unsure ? 'unsure_manual_review' : 'used';
            needsManualReview = true;
            statusMessage = parsed.unsure
              ? 'AI flagged this model or seller notes for manual review. Showing rough admin-rule range; technician inspection will confirm final offer.'
              : `Notes indicate possible issue (${finalNoteRiskFlags[0]}). Flagged for physical inspection review.`;
          }
          if (Array.isArray(parsed.reasons) && parsed.reasons.length >= 2) {
            finalReasons = parsed.reasons
              .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
              .slice(0, 4);
            finalBasis = basis === 'past_sales' ? 'past_sales' : 'ai_assisted';
            if (!parsed.unsure) aiStatus = 'used';
          }
        } else {
          aiStatus = 'unavailable_fallback';
          needsManualReview = true;
          statusMessage =
            'Live AI assistant returned an unexpected format or timed out. Showing Rough estimate from admin rules; manual admin review will confirm the final price.';
        }
      } catch (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: unknown }).status)
            : 0;
        const msg = err instanceof Error ? err.message : '';
        aiStatus = 'unavailable_fallback';
        needsManualReview = true;
        finalReasons = ruleReasons;
        if (msg === 'AI_TIMEOUT') {
          statusMessage =
            'Live AI assistant timed out. Showing deterministic admin-rule estimate; manual admin review will confirm the final price.';
        } else if (status === 429) {
          statusMessage =
            'Live AI assistant reached quota limit. Showing deterministic admin-rule estimate; manual admin review will confirm the final price.';
        } else if (status === 400 || status === 403) {
          statusMessage =
            'Live AI configuration error on server. Showing deterministic admin-rule estimate; manual admin review will confirm the final price.';
        } else {
          statusMessage =
            'Live AI assistant is temporarily unavailable. Showing clear admin-rule estimate; manual admin review will confirm the final price.';
        }
      }
    }

    const valuationId = `EST-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 899 + 100)}`;

    const finalIsRoughEstimate = isRoughEstimate || (!groundingUsed && basis !== 'past_sales');

    const result: SmartEstimateResult = {
      estimateMinInr: minSpread,
      estimateMaxInr: maxSpread,
      recommendedInr: roundedRecommended,
      basis: finalBasis,
      isRoughEstimate: finalIsRoughEstimate,
      sampleSalesCount: pastSales.length,
      reasons: finalReasons,
      inspectionChecklist: finalChecklist,
      noteRiskFlags: finalNoteRiskFlags,
      negotiableNote:
        'This estimate is negotiable. GetSetMobiles admin sets the final price after physical & diagnostic inspection.',
      valuationId,
      createdAt: Date.now(),
      aiStatus,
      needsManualReview,
      statusMessage,
      groundingUsed,
      groundingStatus,
      ...(groundingDate ? { groundingDate } : {}),
      ...(groundingNotice ? { groundingNotice } : {}),
      groundingSummary,
      groundingSources,
      marketReferenceRangeInr,
    };

    return result;
  };

  return {
    getValuationRules: () => ({ ...currentRules }),
    updateValuationRules,
    calculateEstimate,
    recordCalibration: (data) => {
      const record: CalibrationRecord = {
        ...data,
        id: data.sellRequestId || `CAL-${Date.now().toString(36).toUpperCase()}`,
        createdAt: Date.now(),
      };
      calibrationRecords.unshift(record);
      return record;
    },
    updateCalibrationFinalPrice: (id, finalPriceInr, adminNote, fallbackContext) => {
      if (!Number.isFinite(finalPriceInr) || finalPriceInr <= 0) {
        throw new EstimatorServiceError(
          400,
          'INVALID_FINAL_PRICE',
          'Final inspected price must be greater than ₹0.',
        );
      }
      const existing = calibrationRecords.find(
        (r) => r.id === id || r.sellRequestId === id,
      );
      if (existing) {
        existing.finalPriceInr = Math.round(finalPriceInr);
        existing.inspectedAt = Date.now();
        if (adminNote) existing.adminNote = adminNote;
        return existing;
      }

      const created: CalibrationRecord = {
        id,
        sellRequestId: fallbackContext?.sellRequestId ?? id,
        brand: fallbackContext?.brand || 'Unknown',
        model: fallbackContext?.model || 'Submitted Phone',
        storageGb: fallbackContext?.storageGb ?? 128,
        ramGb: fallbackContext?.ramGb ?? 8,
        ageMonths: fallbackContext?.ageMonths ?? 12,
        condition: fallbackContext?.condition ?? 'Good',
        repairs: fallbackContext?.repairs ?? ['none'],
        accessories: fallbackContext?.accessories ?? [],
        estimatedMinInr: fallbackContext?.estimatedMinInr ?? Math.round(finalPriceInr),
        estimatedMaxInr: fallbackContext?.estimatedMaxInr ?? Math.round(finalPriceInr),
        recommendedInr: fallbackContext?.recommendedInr ?? Math.round(finalPriceInr),
        basis: fallbackContext?.basis || 'admin_rules',
        finalPriceInr: Math.round(finalPriceInr),
        inspectedAt: Date.now(),
        adminNote,
        createdAt: Date.now(),
      };
      calibrationRecords.unshift(created);
      return created;
    },
    upsertCalibrationRecords: (records) => {
      if (!Array.isArray(records)) return;
      for (const incomingRec of records) {
        if (!incomingRec || typeof incomingRec !== 'object') continue;
        if (typeof incomingRec.id !== 'string' || !incomingRec.id.trim()) continue;
        const sanitized: CalibrationRecord = {
          ...incomingRec,
          id: incomingRec.id.trim(),
          createdAt:
            typeof incomingRec.createdAt === 'number' &&
            Number.isFinite(incomingRec.createdAt) &&
            incomingRec.createdAt > 0
              ? incomingRec.createdAt
              : Date.now(),
          finalPriceInr:
            typeof incomingRec.finalPriceInr === 'number' &&
            Number.isFinite(incomingRec.finalPriceInr) &&
            incomingRec.finalPriceInr > 0
              ? incomingRec.finalPriceInr
              : undefined,
        };
        const idx = calibrationRecords.findIndex(
          (r) => r.id === sanitized.id || (sanitized.sellRequestId && r.sellRequestId === sanitized.sellRequestId),
        );
        if (idx >= 0) {
          calibrationRecords[idx] = {
            ...calibrationRecords[idx],
            ...sanitized,
            createdAt:
              typeof incomingRec.createdAt === 'number' &&
              Number.isFinite(incomingRec.createdAt) &&
              incomingRec.createdAt > 0
                ? incomingRec.createdAt
                : calibrationRecords[idx].createdAt,
          };
        } else {
          calibrationRecords.push(sanitized);
        }
      }
      calibrationRecords.sort((a, b) => b.createdAt - a.createdAt);
    },
    getCalibrationHistory: () => [...calibrationRecords],
    generateCalibrationInsights: async (): Promise<CalibrationInsightsResult> => {
      const inspected = calibrationRecords.filter((r) => typeof r.finalPriceInr === 'number' && r.finalPriceInr > 0);
      const totalRecords = calibrationRecords.length;
      const inspectedCount = inspected.length;

      if (inspectedCount === 0) {
        return {
          inspectedCount: 0,
          totalRecords,
          avgDeltaInr: 0,
          avgDeltaPct: 0,
          aiUsed: false,
          summary:
            totalRecords === 0
              ? 'No calibration records yet. Submit sell requests and record final inspected prices to unlock accuracy analysis.'
              : `${totalRecords} submitted estimate(s) awaiting technician inspection. Record final inspected prices to analyze rule drift.`,
          suggestions: [
            'Approve at least 2–3 sell requests with final inspected prices to compare estimated vs actual payouts.',
          ],
        };
      }

      const deltas = inspected.map((r) => (r.finalPriceInr ?? r.recommendedInr) - r.recommendedInr);
      const avgDeltaInr = Math.round(deltas.reduce((a, b) => a + b, 0) / inspectedCount);
      const pctDeltas = inspected.map((r) =>
        r.recommendedInr > 0 ? (((r.finalPriceInr ?? r.recommendedInr) - r.recommendedInr) / r.recommendedInr) * 100 : 0,
      );
      const avgDeltaPct = Number((pctDeltas.reduce((a, b) => a + b, 0) / inspectedCount).toFixed(1));

      const deterministicSummary =
        avgDeltaInr === 0
          ? `Across ${inspectedCount} inspected device(s), estimates matched final inspected prices exactly (0% drift).`
          : avgDeltaInr < 0
            ? `Across ${inspectedCount} inspected device(s), final inspected offers averaged ₹${Math.abs(avgDeltaInr).toLocaleString('en-IN')} (${Math.abs(avgDeltaPct)}%) LOWER than automated estimates.`
            : `Across ${inspectedCount} inspected device(s), final inspected offers averaged ₹${avgDeltaInr.toLocaleString('en-IN')} (+${avgDeltaPct}%) HIGHER than automated estimates.`;

      const deterministicSuggestions: string[] = [];
      if (avgDeltaPct <= -7) {
        deterministicSuggestions.push(
          `Consider increasing Annual Depreciation (${currentRules.annualDepreciationPct}%) slightly or tightening Condition Multipliers by ~${Math.min(0.08, Math.abs(avgDeltaPct) / 100).toFixed(2)} to avoid over-quoting sellers.`,
        );
      } else if (avgDeltaPct >= 7) {
        deterministicSuggestions.push(
          `Automated quotes appear conservative (+${avgDeltaPct}% below final offers). Slightly lowering Annual Depreciation (${currentRules.annualDepreciationPct}%) could improve seller conversion.`,
        );
      } else {
        deterministicSuggestions.push(
          'Current valuation rules sit within ±7% of final inspected offers—no urgent multiplier changes required.',
        );
      }

      if (ai && process.env.NODE_ENV !== 'test' && !options?.forceAiFailure) {
        try {
          const timeoutPromise = new Promise<null>((_, reject) =>
            setTimeout(() => reject(new Error('AI_TIMEOUT')), 10000),
          );
          const sampleRows = inspected
            .slice(0, 12)
            .map(
              (r) =>
                `- ${r.brand} ${r.model} (${r.condition}, repairs: ${r.repairs.join('+') || 'none'}): Est ₹${r.recommendedInr} vs Final ₹${r.finalPriceInr}${r.adminNote ? ` [Note: ${r.adminNote}]` : ''}`,
            )
            .join('\n');

          const aiPromise = withGeminiRetry(() =>
            ai.interactions.create({
              model: DEFAULT_GEMINI_MODEL,
              input: `
You are a pricing analyst helping GetSetMobiles admins calibrate second-hand phone valuation rules.
Current rules: annualDepreciationPct=${currentRules.annualDepreciationPct}%, conditionMultipliers=${JSON.stringify(currentRules.conditionMultipliers)}, repairDeductions=${JSON.stringify(currentRules.repairDeductions)}.
Statistical summary: ${deterministicSummary}
Inspected calibration records:
${sampleRows}

Provide a concise 1-sentence summary and 2-3 specific, data-backed suggestions for tuning the rules above (without inventing sales not listed). Return JSON: { "summary": string, "suggestions": string[] }.
`.trim(),
              generation_config: { thinking_level: 'low' },
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    summary: { type: 'string' },
                    suggestions: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['summary', 'suggestions'],
                },
              },
            }),
          );

          const res = (await Promise.race([aiPromise, timeoutPromise])) as { output_text?: string } | null;
          const parsed = res?.output_text
            ? extractGeminiJsonObject<{ summary?: string; suggestions?: unknown[] }>(res.output_text)
            : null;
          if (parsed) {
            const aiSuggestions = Array.isArray(parsed.suggestions)
              ? parsed.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
              : [];
            if (parsed.summary && aiSuggestions.length > 0) {
              return {
                inspectedCount,
                totalRecords,
                avgDeltaInr,
                avgDeltaPct,
                aiUsed: true,
                summary: parsed.summary.trim(),
                suggestions: aiSuggestions,
              };
            }
          }
        } catch {
          return {
            inspectedCount,
            totalRecords,
            avgDeltaInr,
            avgDeltaPct,
            aiUsed: false,
            summary: deterministicSummary,
            suggestions: deterministicSuggestions,
            statusMessage: 'Live Gemini analysis unavailable; showing deterministic calibration statistics.',
          };
        }
      }

      return {
        inspectedCount,
        totalRecords,
        avgDeltaInr,
        avgDeltaPct,
        aiUsed: false,
        summary: deterministicSummary,
        suggestions: deterministicSuggestions,
      };
    },
  };
}
