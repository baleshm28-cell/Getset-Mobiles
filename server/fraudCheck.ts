import crypto from 'node:crypto';
import { extractUrlCitations, sanitizePublicMarketQuery } from './estimator.ts';
import {
  classifyGeminiError,
  DEFAULT_GEMINI_MODEL,
  extractGeminiJsonObject,
  extractGeminiUrlCitations,
  getGeminiClient,
  withGeminiRetry,
  type GeminiInteractionsLike,
} from './geminiService.ts';
import { validateAndMaskImei } from './payments.ts';

export const FRAUD_MODEL = DEFAULT_GEMINI_MODEL;
export const CEIR_PORTAL_URL = 'https://ceir.sancharsaathi.gov.in';

export type CeirStatus =
  | 'pending'
  | 'manual_check_required'
  | 'clear'
  | 'blacklisted'
  | 'duplicate'
  | 'mismatched';

export type VerificationDocStatus = 'pending' | 'verified' | 'mismatched' | 'missing';
export type PhysicalInspectionStatus = 'pending' | 'passed' | 'failed' | 'mismatched';
export type FraudRiskLevel = 'low' | 'medium' | 'high' | 'blocked';
export type FraudAiStatus = 'used' | 'unavailable_fallback' | 'unsure_manual_review' | 'not_needed';

export type SellerIdType =
  | 'Aadhaar (masked last 4)'
  | 'PAN (masked)'
  | 'Driving Licence (masked)'
  | 'Voter ID (masked)'
  | 'Passport (masked)';

export interface FraudFlag {
  code:
    | 'REPEATED_IMEI'
    | 'BLACKLISTED_IMEI'
    | 'COPIED_PHOTOS'
    | 'UNUSUAL_PRICE_LOW'
    | 'UNUSUAL_PRICE_HIGH'
    | 'SUSPICIOUS_BILL'
    | 'MISMATCHED_DETAILS'
    | 'MISSING_PREREQUISITE'
    | 'AI_RISK_NOTE';
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

export interface CeirCheckResult {
  mode: 'official_ceir_api' | 'manual_admin_ceir';
  imeiMasked: string;
  imeiHash: string;
  ceirStatus: CeirStatus;
  verifiedByOfficialApi: boolean;
  referenceId?: string;
  portalUrl: string;
  checkedAt: number;
  message: string;
}

export interface PublicReferenceSource {
  title: string;
  url: string;
}

export interface PublicMarketReferenceResult {
  status: 'used' | 'unavailable_fallback' | 'not_needed';
  summary: string;
  sources: PublicReferenceSource[];
  note: string;
}

export interface FraudScreenInput {
  submissionId?: string;
  userId?: string;
  brand: string;
  modelName: string;
  storageGb: number;
  ageMonths: number;
  condition: string;
  askingPriceInr: number;
  estimatedRecommendedInr?: number;
  hasDualSim?: boolean;
  imeiRaw?: string;
  imeiMasked?: string;
  imei2Raw?: string;
  imei2Masked?: string;
  billProvided: boolean;
  billRefSummary?: string;
  sellerIdType?: string;
  sellerIdLast4?: string;
  sellerInspectionReady?: boolean;
  photoNames: string[];
  photoHashes?: string[];
  notes?: string;
  consentGiven: boolean;
  includePublicReference?: boolean;
}

export interface FraudScreenResult {
  auditId: string;
  imeiValid: boolean;
  imeiMasked: string;
  imeiHash: string;
  hasDualSim: boolean;
  imei2Valid: boolean;
  imei2Masked: string;
  imei2Hash: string;
  isDuplicateImei: boolean;
  isBlacklisted: boolean;
  hasCopiedPhotos: boolean;
  hasUnusualPrice: boolean;
  hasSuspiciousBill: boolean;
  hasMismatch: boolean;
  blockedFromApproval: boolean;
  blockReasons: string[];
  riskLevel: FraudRiskLevel;
  riskScore: number;
  flags: FraudFlag[];
  aiSummary: string;
  aiRecommendedChecks: string[];
  aiStatus: FraudAiStatus;
  needsManualReview: boolean;
  ceirCheck: CeirCheckResult;
  ceir2Check: CeirCheckResult | null;
  publicReference?: PublicMarketReferenceResult;
  prerequisitesSummary: {
    imeiReady: boolean;
    imei2Ready: boolean;
    billReady: boolean;
    sellerIdReady: boolean;
    physicalInspectionReady: boolean;
  };
  createdAt: number;
}

export interface StoredSellVerificationState {
  submissionId: string;
  userId?: string;
  imeiMasked: string;
  imeiHash: string;
  hasDualSim: boolean;
  imei2Masked?: string;
  imei2Hash?: string;
  brand: string;
  modelName: string;
  askingPriceInr: number;
  photoNames: string[];
  photoHashes: string[];
  billProvided: boolean;
  billRefSummary: string;
  billStatus: VerificationDocStatus;
  sellerIdType: string;
  sellerIdMasked: string;
  sellerIdStatus: VerificationDocStatus;
  ceirStatus: CeirStatus;
  ceir2Status?: CeirStatus;
  ceirReferenceId?: string;
  ceirCheckedBy?: string;
  ceirCheckedAt?: number;
  physicalInspectionStatus: PhysicalInspectionStatus;
  inspectionNote?: string;
  inspectedBy?: string;
  inspectedAt?: number;
  riskLevel: FraudRiskLevel;
  flags: FraudFlag[];
  blockedFromApproval: boolean;
  blockReasons: string[];
  publicReferenceSummary?: string;
  publicReferenceSources?: PublicReferenceSource[];
  decisionStatus:
    | 'New'
    | 'Submitted'
    | 'IMEI Check'
    | 'Inspection'
    | 'Changes Requested'
    | 'Under Review'
    | 'Approved'
    | 'Rejected'
    | 'Paid';
  updatedAt: number;
}

export interface BlacklistEntry {
  imeiHash: string;
  imeiMasked: string;
  reason: string;
  source: 'ceir' | 'admin' | 'duplicate_fraud';
  addedBy: string;
  addedAt: number;
}

export class FraudCheckError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type FraudAiClient = GeminiInteractionsLike;

export interface FraudEngineOptions {
  imeiHashSecret?: string;
  ceirApiEndpoint?: string;
  ceirApiKey?: string;
  fetchImpl?: typeof fetch;
  aiClient?: FraudAiClient | null;
  runAiInTest?: boolean;
  forceAiFailure?: boolean;
  forceAiUnsure?: boolean;
  nowFn?: () => number;
}

const GENERIC_PHOTO_NAMES = new Set([
  'image.jpg',
  'image.jpeg',
  'image.png',
  'photo.jpg',
  'photo.png',
  'img_0001.jpg',
  'front.jpg',
  'back.jpg',
]);

export function sanitizeSellerIdLast4(raw: string | undefined): string {
  const cleaned = String(raw ?? '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (cleaned.length < 4) return '';
  return `****${cleaned.slice(-4)}`;
}

/**
 * Strips any accidental full IMEI (15 digits), mobile numbers, Aadhaar/PAN,
 * emails, or invoice IDs before sending anonymized risk signals to Gemini.
 * Also never used with web search.
 */
export function buildPrivacySafeFraudPrompt(signals: {
  brand: string;
  modelName: string;
  storageGb: number;
  ageMonths: number;
  condition: string;
  askingPriceInr: number;
  estimatedRecommendedInr?: number;
  hasDualSim?: boolean;
  isDuplicateImei: boolean;
  isBlacklisted: boolean;
  copiedPhotoCount: number;
  billProvided: boolean;
  billMismatchClue: string | null;
  priceRatioPct: number | null;
  flags: FraudFlag[];
}): string {
  const sanitizedModel = signals.modelName
    .replace(/\b\d{10,16}\b/g, '[NUM_REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]');

  return [
    'You are an internal fraud & stolen-device screening advisor for GetSetMobiles (India).',
    'IMPORTANT: You provide advisory risk analysis only. The human Admin always decides.',
    'Do NOT request full IMEI numbers, Aadhaar/PAN documents, or personal addresses.',
    '',
    'ANONYMIZED SUBMISSION SIGNALS:',
    `- Device: ${signals.brand} ${sanitizedModel} (${signals.storageGb} GB, ${signals.ageMonths} months old, grade: ${signals.condition}, Dual-SIM IMEI 2 declared: ${signals.hasDualSim ? 'YES' : 'NO'})`,
    `- Asking price: ₹${signals.askingPriceInr.toLocaleString('en-IN')}`,
    `- Reference valuation: ${signals.estimatedRecommendedInr ? `₹${signals.estimatedRecommendedInr.toLocaleString('en-IN')}` : 'Unavailable'}${signals.priceRatioPct !== null ? ` (${signals.priceRatioPct}% of reference)` : ''}`,
    `- Repeated IMEI hash detected in registry: ${signals.isDuplicateImei ? 'YES' : 'NO'}`,
    `- Blacklisted IMEI hash detected: ${signals.isBlacklisted ? 'YES' : 'NO'}`,
    `- Reused/copied photo fingerprint matches: ${signals.copiedPhotoCount}`,
    `- Purchase bill attached: ${signals.billProvided ? 'YES' : 'NO'}`,
    `- Bill/detail mismatch indicator: ${signals.billMismatchClue || 'None detected automatically'}`,
    `- Automated risk flags: ${signals.flags.map((f) => `${f.code}: ${f.message}`).join(' | ') || 'None'}`,
    '',
    'Return strict JSON:',
    '{ "unsure": boolean, "riskLevel": "low" | "medium" | "high" | "blocked", "summary": string, "recommendedChecks": string[] }',
    '- Set "riskLevel": "blocked" ONLY if repeated/blacklisted IMEI or clear stolen/mismatch indicators appear.',
    '- Keep "summary" to 1-2 factual sentences and "recommendedChecks" to 2-4 practical admin/technician checks.',
  ].join('\n');
}

/**
 * Builds a strict public-only Google Search prompt for verifying public model launch specs,
 * storage variants, Dual-SIM support, or typical refurbished market pricing in India.
 * NEVER includes IMEIs, seller IDs, purchase bill summaries, or any private user data.
 */
export function buildPublicModelReferencePrompt(params: {
  brand: string;
  modelName: string;
  storageGb: number;
  askingPriceInr: number;
}): string {
  const safeQuery = sanitizePublicMarketQuery(
    params.brand,
    params.modelName,
    Number.isFinite(params.storageGb) ? Math.round(params.storageGb) : 128,
    12,
    'Good',
  );
  return [
    'Use Google Search strictly for public smartphone specifications (including Dual-SIM support) and public India resale market context.',
    'Do NOT perform IMEI verification or comment on device ownership/stolen status.',
    `Public query: "${safeQuery}"`,
    `Context: Seller asking price is ₹${Math.round(params.askingPriceInr).toLocaleString('en-IN')}.`,
    'In 2 short sentences, confirm public storage variant / dual-SIM availability and typical India used-market range if available.',
  ].join('\n');
}

export function createFraudCheckEngine(options: FraudEngineOptions = {}) {
  const nowFn = options.nowFn ?? Date.now;
  const fetchFn = options.fetchImpl ?? fetch;
  const configuredImeiSecret = (options.imeiHashSecret ?? process.env.IMEI_HASH_SECRET ?? '').trim();
  const hashSecret =
    configuredImeiSecret || crypto.randomBytes(32).toString('hex');
  if (!configuredImeiSecret && process.env.NODE_ENV !== 'test') {
    console.warn(
      '[GetSetMobiles] IMEI_HASH_SECRET is not set. Using an ephemeral per-process random HMAC secret; IMEI duplicate/blacklist hashes will not persist across restarts. Set IMEI_HASH_SECRET in server secrets.',
    );
  } else if (
    configuredImeiSecret &&
    configuredImeiSecret.length < 32 &&
    process.env.NODE_ENV !== 'test'
  ) {
    console.warn(
      '[GetSetMobiles] IMEI_HASH_SECRET is shorter than 32 characters. Use a stronger random secret in server secrets.',
    );
  }

  const ceirEndpoint = (options.ceirApiEndpoint ?? process.env.CEIR_API_ENDPOINT ?? '').trim();
  const ceirApiKey = (options.ceirApiKey ?? process.env.CEIR_API_KEY ?? '').trim();

  const ai: FraudAiClient | null =
    options && 'aiClient' in options
      ? (options.aiClient ?? null)
      : (getGeminiClient() as unknown as FraudAiClient | null);

  // Server registries (keyed by HMAC-SHA256 IMEI hash — full IMEI never retained)
  const blacklist = new Map<string, BlacklistEntry>();
  const submissions = new Map<string, StoredSellVerificationState>();
  const imeiHashOwners = new Map<string, string[]>(); // imeiHash -> submissionId labels
  const photoHashIndex = new Map<string, string[]>(); // sha256 -> submissionIds
  const photoNameIndex = new Map<string, string[]>(); // normalized name -> submissionIds
  const catalogImeiHashes = new Map<number, string[]>(); // phoneId -> [imei1Hash, optional imei2Hash]
  const publicRefCache = new Map<
    string,
    { expiresAt: number; result: PublicMarketReferenceResult }
  >();

  function hashImei(rawOrDigits: string): string {
    const digits = String(rawOrDigits ?? '').replace(/\D/g, '');
    if (!digits) return '';
    return crypto.createHmac('sha256', hashSecret).update(digits).digest('hex');
  }

  function addToBlacklist(params: {
    imeiRaw?: string;
    imeiHash?: string;
    imeiMasked?: string;
    reason: string;
    source: BlacklistEntry['source'];
    addedBy: string;
  }): BlacklistEntry {
    let resolvedHash = params.imeiHash?.trim() || '';
    let resolvedMasked = params.imeiMasked?.trim() || '';

    if (params.imeiRaw && params.imeiRaw.trim().length > 0) {
      const check = validateAndMaskImei(params.imeiRaw);
      if (!check.valid) {
        throw new FraudCheckError(400, 'invalid_imei', check.reason || 'Valid 15-digit IMEI required.');
      }
      resolvedHash = hashImei(params.imeiRaw);
      resolvedMasked = check.imeiMasked;
    }

    if (!resolvedHash) {
      throw new FraudCheckError(400, 'imei_required', 'Provide an IMEI or IMEI hash to blacklist.');
    }

    const entry: BlacklistEntry = {
      imeiHash: resolvedHash,
      imeiMasked: resolvedMasked || '***************',
      reason: (params.reason || 'Flagged as stolen / blacklisted').trim().slice(0, 300),
      source: params.source,
      addedBy: params.addedBy || 'admin',
      addedAt: nowFn(),
    };
    blacklist.set(resolvedHash, entry);

    // Immediately mark any existing matching submission (IMEI 1 or IMEI 2) as blacklisted & blocked
    for (const sub of submissions.values()) {
      const matchesPrimary = sub.imeiHash === resolvedHash;
      const matchesSecondary = Boolean(sub.imei2Hash && sub.imei2Hash === resolvedHash);
      if (matchesPrimary || matchesSecondary) {
        if (matchesPrimary) sub.ceirStatus = 'blacklisted';
        if (matchesSecondary) sub.ceir2Status = 'blacklisted';
        sub.blockedFromApproval = true;
        if (!sub.blockReasons.includes('IMEI is on the blacklist / stolen-phone registry.')) {
          sub.blockReasons.push('IMEI is on the blacklist / stolen-phone registry.');
        }
        sub.riskLevel = 'blocked';
        sub.updatedAt = nowFn();
      }
    }

    return entry;
  }

  function registerCatalogImei(
    phoneId: number,
    rawImei: string,
    rawImei2?: string,
  ): { imeiHash: string; imeiMasked: string; imei2Hash?: string; imei2Masked?: string } {
    const check = validateAndMaskImei(rawImei);
    if (!check.valid) {
      throw new FraudCheckError(400, 'invalid_imei', check.reason || 'Invalid 15-digit IMEI.');
    }
    const imeiHash = hashImei(rawImei);
    if (blacklist.has(imeiHash)) {
      throw new FraudCheckError(
        409,
        'blacklisted_imei',
        'Blocked: This IMEI matches a blacklisted / stolen phone record.',
      );
    }

    const hashesToRegister = [imeiHash];
    let imei2Hash: string | undefined;
    let imei2Masked: string | undefined;

    if (rawImei2 && rawImei2.trim().length > 0) {
      const check2 = validateAndMaskImei(rawImei2);
      if (!check2.valid) {
        throw new FraudCheckError(400, 'invalid_imei', check2.reason || 'Invalid 15-digit IMEI 2.');
      }
      imei2Hash = hashImei(rawImei2);
      imei2Masked = check2.imeiMasked;
      if (imei2Hash === imeiHash) {
        throw new FraudCheckError(
          400,
          'duplicate_imei',
          'Mismatched IMEIs: IMEI 1 and IMEI 2 on the same dual-SIM phone cannot be identical.',
        );
      }
      if (blacklist.has(imei2Hash)) {
        throw new FraudCheckError(
          409,
          'blacklisted_imei',
          'Blocked: IMEI 2 matches a blacklisted / stolen phone record.',
        );
      }
      hashesToRegister.push(imei2Hash);
    }

    for (const [existingPhoneId, existingHashes] of catalogImeiHashes.entries()) {
      if (existingPhoneId === phoneId) continue;
      for (const h of hashesToRegister) {
        if (existingHashes.includes(h)) {
          throw new FraudCheckError(
            409,
            'duplicate_imei',
            `Blocked: This IMEI is already registered to catalog phone #${existingPhoneId}.`,
          );
        }
      }
    }
    catalogImeiHashes.set(phoneId, hashesToRegister);
    return { imeiHash, imeiMasked: check.imeiMasked, imei2Hash, imei2Masked };
  }

  function registerCatalogImeiHashes(
    phoneId: number,
    imeiHash: string,
    imei2Hash?: string,
  ): void {
    const hashesToRegister = [imeiHash, ...(imei2Hash ? [imei2Hash] : [])].filter(Boolean);
    if (hashesToRegister.length === 0) {
      throw new FraudCheckError(
        409,
        'imei_required',
        'Blocked: Server-hashed IMEI is required before listing.',
      );
    }
    if (imei2Hash && imei2Hash === imeiHash) {
      throw new FraudCheckError(
        400,
        'duplicate_imei',
        'Mismatched IMEIs: IMEI 1 and IMEI 2 on the same dual-SIM phone cannot be identical.',
      );
    }
    for (const h of hashesToRegister) {
      if (blacklist.has(h)) {
        throw new FraudCheckError(
          409,
          'blacklisted_imei',
          'Blocked: This IMEI matches a blacklisted / stolen phone record.',
        );
      }
    }
    for (const [existingPhoneId, existingHashes] of catalogImeiHashes.entries()) {
      if (existingPhoneId === phoneId) continue;
      for (const h of hashesToRegister) {
        if (existingHashes.includes(h)) {
          throw new FraudCheckError(
            409,
            'duplicate_imei',
            `Blocked: This IMEI is already registered to catalog phone #${existingPhoneId}.`,
          );
        }
      }
    }
    catalogImeiHashes.set(phoneId, hashesToRegister);
  }

  function assertListingAllowed(input: {
    phoneId: number;
    imei?: string;
    imei2?: string;
    submissionId?: string;
    ownershipStatus?: string;
    status?: string;
    isNewPhone?: boolean;
    existingStatus?: string;
  }): void {
    const effectiveStatus = input.status ?? input.existingStatus ?? 'Available';
    const isListingAsAvailable =
      effectiveStatus === 'Available' &&
      (input.isNewPhone === true ||
        (input.status === 'Available' && input.existingStatus !== 'Available') ||
        Boolean(input.submissionId));

    if (
      effectiveStatus === 'Available' &&
      (input.ownershipStatus === 'Not verified' ||
        (input.ownershipStatus === 'Pending check' && isListingAsAvailable))
    ) {
      throw new FraudCheckError(
        409,
        'fraud_blocked',
        `Blocked: Phones with "${input.ownershipStatus}" ownership status cannot be listed as Available until all checks pass.`,
      );
    }

    let verifiedSub: StoredSellVerificationState | undefined;
    if (isListingAsAvailable || Boolean(input.submissionId && input.submissionId.trim())) {
      const subId = input.submissionId?.trim() || '';
      if (!subId) {
        throw new FraudCheckError(
          409,
          'submission_required',
          'Blocked: A verified server submission record (submissionId) is required before listing a phone as Available.',
        );
      }
      verifiedSub = submissions.get(subId);
      if (!verifiedSub) {
        throw new FraudCheckError(
          409,
          'submission_not_found',
          'Blocked: No verified server submission record found for this submissionId. Re-verify the submission on the server before listing.',
        );
      }
      if (
        verifiedSub.blockedFromApproval ||
        !verifiedSub.imeiHash ||
        !verifiedSub.imeiMasked ||
        (verifiedSub.hasDualSim && (!verifiedSub.imei2Hash || !verifiedSub.imei2Masked)) ||
        verifiedSub.ceirStatus !== 'clear' ||
        (verifiedSub.hasDualSim && verifiedSub.ceir2Status !== 'clear') ||
        verifiedSub.billStatus !== 'verified' ||
        verifiedSub.sellerIdStatus !== 'verified' ||
        verifiedSub.physicalInspectionStatus !== 'passed' ||
        (verifiedSub.decisionStatus !== 'Approved' && verifiedSub.decisionStatus !== 'Paid')
      ) {
        throw new FraudCheckError(
          409,
          'fraud_blocked',
          'Blocked: Submission cannot be listed until IMEI(s), CEIR, purchase bill, seller ID, physical inspection, and admin approval all pass on the server.',
        );
      }
    }

    if (input.imei && input.imei.trim().length > 0) {
      registerCatalogImei(input.phoneId, input.imei, input.imei2);
    } else if (verifiedSub) {
      registerCatalogImeiHashes(input.phoneId, verifiedSub.imeiHash, verifiedSub.imei2Hash);
    }
  }

  /**
   * Public-only Google Search context for admin reference (specs, Dual-SIM support, typical market range).
   * STRICTLY forbidden from sending IMEIs, identity documents, purchase bills, or user PII.
   * Never performs IMEI verification.
   */
  async function fetchPublicListingContext(params: {
    brand: string;
    modelName: string;
    storageGb: number;
    askingPriceInr: number;
  }): Promise<PublicMarketReferenceResult> {
    const stripPrivateSegment = (value: string) =>
      String(value ?? '')
        .replace(/\b\d{10,16}\b/g, '')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
        .replace(/\b(imei|aadhaar|pan|gstin|invoice|bill\s*no)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    const cleanBrand = stripPrivateSegment(params.brand).slice(0, 40);
    const cleanModel = stripPrivateSegment(params.modelName).slice(0, 60);
    const storageGb = Number.isFinite(params.storageGb) ? Math.round(params.storageGb) : 128;
    const cacheKey = `${cleanBrand.toLowerCase()}|${cleanModel.toLowerCase()}|${storageGb}`;
    const cached = publicRefCache.get(cacheKey);
    if (cached && cached.expiresAt > nowFn()) {
      return cached.result;
    }

    if (options.forceAiFailure) {
      return {
        status: 'unavailable_fallback',
        summary: 'Public web search is unavailable — rely on manual review and internal pricing rules.',
        sources: [],
        note: 'Not IMEI verification. Gemini Google Search market reference unavailable — use manual admin inspection.',
      };
    }

    if (!ai || (!options.runAiInTest && process.env.NODE_ENV === 'test')) {
      return {
        status: 'not_needed',
        summary: 'Public Google Search reference skipped when AI service is inactive.',
        sources: [],
        note: 'Not IMEI verification. Use manual admin model check and internal pricing rules.',
      };
    }

    try {
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('SEARCH_TIMEOUT')), 10000),
      );
      const res = (await Promise.race([
        withGeminiRetry(() =>
          ai.interactions.create({
            model: FRAUD_MODEL,
            input: buildPublicModelReferencePrompt({
              brand: cleanBrand,
              modelName: cleanModel,
              storageGb,
              askingPriceInr: params.askingPriceInr,
            }),
            tools: [{ type: 'google_search' }],
            generation_config: { thinking_level: 'low' },
            store: false,
          }),
        ),
        timeoutPromise,
      ])) as { output_text?: string; steps?: unknown[] } | null;

      const text = typeof res?.output_text === 'string' ? res.output_text.trim() : '';
      const rawSources = [
        ...extractGeminiUrlCitations(res?.steps ?? []),
        ...extractUrlCitations(res?.steps ?? []),
      ];
      const seenUrls = new Set<string>();
      const sources: PublicReferenceSource[] = [];
      for (const s of rawSources) {
        if (!seenUrls.has(s.url)) {
          seenUrls.add(s.url);
          sources.push({
            url: s.url,
            title: s.title || `Public Source ${sources.length + 1}`,
          });
        }
      }

      if (!text) {
        return {
          status: 'unavailable_fallback',
          summary: 'Public Gemini Google Search returned no model context — use manual review.',
          sources: [],
          note: 'Not IMEI verification. Public search returned empty details — use manual admin verification.',
        };
      }
      const result: PublicMarketReferenceResult = {
        status: 'used',
        summary: text.slice(0, 400),
        sources: sources.slice(0, 5),
        note: 'Not IMEI verification — public model context via Gemini Google Search only (never checks IMEI or ownership).',
      };
      publicRefCache.set(cacheKey, { expiresAt: nowFn() + 15 * 60_000, result });
      return result;
    } catch (err) {
      const errCat = classifyGeminiError(err);
      const msg =
        errCat === 'billing_required' || errCat === 'auth_invalid'
          ? 'Google Search Grounding requires an enabled billing tier or Search permission on GEMINI_API_KEY.'
          : 'Public Gemini Google Search market lookup failed or timed out — use manual review.';
      return {
        status: 'unavailable_fallback',
        summary: msg,
        sources: [],
        note: 'Not IMEI verification. Internet search unavailable — admin must rely on manual review and internal rules.',
      };
    }
  }

  /**
   * Checks CEIR / Sanchar Saathi status strictly via official configured business endpoint.
   * NEVER calls web search / Google Search to verify an IMEI.
   */
  async function verifyCeirStatus(rawImei: string): Promise<CeirCheckResult> {
    const check = validateAndMaskImei(rawImei);
    if (!check.valid) {
      throw new FraudCheckError(400, 'invalid_imei', check.reason || 'Invalid 15-digit IMEI.');
    }
    const imeiHash = hashImei(rawImei);
    const now = nowFn();

    if (blacklist.has(imeiHash)) {
      const entry = blacklist.get(imeiHash)!;
      return {
        mode: ceirEndpoint && ceirApiKey ? 'official_ceir_api' : 'manual_admin_ceir',
        imeiMasked: check.imeiMasked,
        imeiHash,
        ceirStatus: 'blacklisted',
        verifiedByOfficialApi: false,
        portalUrl: CEIR_PORTAL_URL,
        checkedAt: now,
        message: `Blocked: IMEI matches internal blacklist (${entry.reason}).`,
      };
    }

    if (ceirEndpoint && ceirApiKey) {
      try {
        const res = await fetchFn(ceirEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ceirApiKey}`,
          },
          body: JSON.stringify({ imei: rawImei.replace(/\D/g, '') }),
        });

        if (res.ok) {
          const payload = (await res.json()) as {
            status?: string;
            blacklisted?: boolean;
            referenceId?: string;
            message?: string;
          };
          const blacklisted =
            payload.blacklisted === true || payload.status?.toLowerCase() === 'blacklisted';
          const status: CeirStatus = blacklisted
            ? 'blacklisted'
            : payload.status?.toLowerCase() === 'clear'
              ? 'clear'
              : 'manual_check_required';

          if (blacklisted) {
            addToBlacklist({
              imeiHash,
              imeiMasked: check.imeiMasked,
              reason: payload.message || 'Blacklisted by official CEIR / Sanchar Saathi API',
              source: 'ceir',
              addedBy: 'official_ceir_api',
            });
          }

          return {
            mode: 'official_ceir_api',
            imeiMasked: check.imeiMasked,
            imeiHash,
            ceirStatus: status,
            verifiedByOfficialApi: true,
            referenceId: payload.referenceId,
            portalUrl: CEIR_PORTAL_URL,
            checkedAt: now,
            message:
              payload.message ||
              (blacklisted
                ? 'CEIR / Sanchar Saathi reported this IMEI as blacklisted/lost.'
                : 'Official CEIR check returned clear.'),
          };
        }
      } catch {
        // Fall through cleanly to manual CEIR admin verification notice
      }
    }

    return {
      mode: 'manual_admin_ceir',
      imeiMasked: check.imeiMasked,
      imeiHash,
      ceirStatus: 'manual_check_required',
      verifiedByOfficialApi: false,
      portalUrl: CEIR_PORTAL_URL,
      checkedAt: now,
      message:
        'Official CEIR / Sanchar Saathi business API access is not configured. Admin must check this IMEI manually on Sanchar Saathi / CEIR and record the outcome below (web search is never used for IMEI checks).',
    };
  }

  async function screenSellSubmission(input: FraudScreenInput): Promise<FraudScreenResult> {
    if (!input.consentGiven) {
      throw new FraudCheckError(
        400,
        'consent_required',
        'DPDP Act 2023 consent is required before running device and fraud screening.',
      );
    }

    const now = nowFn();
    const submissionId =
      input.submissionId?.trim() ||
      `SUB-${now.toString(36).toUpperCase()}-${Math.floor(Math.random() * 899 + 100)}`;

    const existingSubmission = submissions.get(submissionId);
    if (existingSubmission) {
      if (input.userId && (!existingSubmission.userId || existingSubmission.userId !== input.userId)) {
        throw new FraudCheckError(
          403,
          'forbidden',
          'You do not have permission to modify this submission.',
        );
      }
      const editableStatuses = new Set(['New', 'Submitted', 'Changes Requested']);
      if (!editableStatuses.has(existingSubmission.decisionStatus)) {
        throw new FraudCheckError(
          409,
          'already_reviewed',
          'Reviewed submissions cannot be re-screened.',
        );
      }
    }

    const flags: FraudFlag[] = [];
    const blockReasons: string[] = [];

    // 1. Validate & hash IMEI 1 (and optional Dual-SIM IMEI 2 — never retain plaintext IMEIs)
    // Reject/ignore pre-masked client IMEI strings on user-scoped submissions.
    let imeiValid = false;
    let imeiMasked = input.userId ? '' : input.imeiMasked?.trim() || '';
    let imeiHash = '';
    const hasDualSim = Boolean(
      input.hasDualSim ||
        (input.imei2Raw && input.imei2Raw.trim().length > 0) ||
        (!input.userId && input.imei2Masked && input.imei2Masked.trim().length > 0),
    );
    let imei2Valid = !hasDualSim;
    let imei2Masked = input.userId ? '' : input.imei2Masked?.trim() || '';
    let imei2Hash = '';

    let ceirCheck: CeirCheckResult = {
      mode: ceirEndpoint && ceirApiKey ? 'official_ceir_api' : 'manual_admin_ceir',
      imeiMasked: imeiMasked || '',
      imeiHash: '',
      ceirStatus: 'pending',
      verifiedByOfficialApi: false,
      portalUrl: CEIR_PORTAL_URL,
      checkedAt: now,
      message: '15-digit IMEI required before approval or listing.',
    };
    let ceir2Check: CeirCheckResult | null = null;

    if (input.imeiRaw && input.imeiRaw.trim().length > 0) {
      const check = validateAndMaskImei(input.imeiRaw);
      if (!check.valid) {
        flags.push({
          code: 'MISSING_PREREQUISITE',
          severity: 'critical',
          message: check.reason || 'Provided IMEI 1 failed 15-digit Luhn validation.',
        });
        blockReasons.push(check.reason || 'Invalid 15-digit IMEI.');
      } else {
        imeiValid = true;
        imeiMasked = check.imeiMasked;
        imeiHash = hashImei(input.imeiRaw);
        ceirCheck = await verifyCeirStatus(input.imeiRaw);
      }
    } else if (!imeiMasked) {
      flags.push({
        code: 'MISSING_PREREQUISITE',
        severity: 'warning',
        message: '15-digit IMEI is required before admin approval or listing.',
      });
    }

    if (hasDualSim) {
      if (input.imei2Raw && input.imei2Raw.trim().length > 0) {
        const check2 = validateAndMaskImei(input.imei2Raw);
        if (!check2.valid) {
          imei2Valid = false;
          flags.push({
            code: 'MISSING_PREREQUISITE',
            severity: 'critical',
            message: check2.reason || 'Provided IMEI 2 failed 15-digit Luhn validation.',
          });
          blockReasons.push(check2.reason || 'Invalid 15-digit IMEI 2.');
        } else {
          imei2Hash = hashImei(input.imei2Raw);
          imei2Masked = check2.imeiMasked;
          if (imeiHash && imei2Hash === imeiHash) {
            imei2Valid = false;
            flags.push({
              code: 'MISMATCHED_DETAILS',
              severity: 'critical',
              message: 'IMEI 1 and IMEI 2 cannot be the same number on a dual-SIM phone.',
            });
            blockReasons.push('Mismatched dual-SIM IMEIs: IMEI 1 and IMEI 2 are identical.');
          } else {
            imei2Valid = true;
            ceir2Check = await verifyCeirStatus(input.imei2Raw);
          }
        }
      } else if (imei2Masked) {
        imei2Valid = true;
      } else {
        imei2Valid = false;
        flags.push({
          code: 'MISSING_PREREQUISITE',
          severity: 'warning',
          message: 'Dual-SIM phone requires a valid 15-digit IMEI 2 before approval or listing.',
        });
      }
    }

    // Check duplicate & blacklist across registry + catalog for BOTH IMEI 1 and IMEI 2
    let isDuplicateImei = false;
    let isBlacklisted =
      ceirCheck.ceirStatus === 'blacklisted' || ceir2Check?.ceirStatus === 'blacklisted';

    const hashesToCheck: { slot: 'IMEI 1' | 'IMEI 2'; hash: string }[] = [];
    if (imeiHash) hashesToCheck.push({ slot: 'IMEI 1', hash: imeiHash });
    if (imei2Hash) hashesToCheck.push({ slot: 'IMEI 2', hash: imei2Hash });

    for (const item of hashesToCheck) {
      if (blacklist.has(item.hash)) {
        isBlacklisted = true;
        if (item.slot === 'IMEI 2' && ceir2Check) {
          ceir2Check.ceirStatus = 'blacklisted';
        }
      }

      const priorOwners = (imeiHashOwners.get(item.hash) ?? []).filter((id) => id !== submissionId);
      const matchingCatalogIds = Array.from(catalogImeiHashes.entries())
        .filter(([, hashes]) => hashes.includes(item.hash))
        .map(([id]) => `catalog:${id}`);

      if (priorOwners.length > 0 || matchingCatalogIds.length > 0) {
        isDuplicateImei = true;
        flags.push({
          code: 'REPEATED_IMEI',
          severity: 'critical',
          message: `Repeated ${item.slot} detected: matches ${priorOwners.length + matchingCatalogIds.length} existing record(s).`,
        });
        if (!blockReasons.includes('Duplicate / repeated IMEI detected across submissions or catalog.')) {
          blockReasons.push('Duplicate / repeated IMEI detected across submissions or catalog.');
        }
        if (item.slot === 'IMEI 1' && ceirCheck.ceirStatus !== 'blacklisted') {
          ceirCheck.ceirStatus = 'duplicate';
        }
        if (item.slot === 'IMEI 2' && ceir2Check && ceir2Check.ceirStatus !== 'blacklisted') {
          ceir2Check.ceirStatus = 'duplicate';
        }
      }

      // Record current submission's IMEI hash ownership reference only if it does not conflict with an existing owner
      if (priorOwners.length === 0 && matchingCatalogIds.length === 0) {
        const nextOwners = Array.from(new Set([...(imeiHashOwners.get(item.hash) ?? []), submissionId]));
        imeiHashOwners.set(item.hash, nextOwners);
      }
    }

    if (isBlacklisted) {
      flags.push({
        code: 'BLACKLISTED_IMEI',
        severity: 'critical',
        message: 'Blacklisted / stolen phone alert: IMEI appears in blacklist registry.',
      });
      blockReasons.push('Blacklisted / stolen IMEI detected.');
    }

    // 2. Copied / reused photo detection (by SHA-256 hash + non-generic filenames)
    const cleanPhotoNames = Array.isArray(input.photoNames)
      ? input.photoNames
          .filter((n): n is string => typeof n === 'string')
          .map((n) => n.trim().slice(0, 160))
          .filter(Boolean)
          .slice(0, 10)
      : [];
    const cleanPhotoHashes = Array.isArray(input.photoHashes)
      ? input.photoHashes
          .filter((h): h is string => typeof h === 'string')
          .map((h) => h.trim().toLowerCase().slice(0, 128))
          .filter(Boolean)
          .slice(0, 10)
      : [];
    let copiedPhotoCount = 0;

    for (const pHash of cleanPhotoHashes) {
      const owners = (photoHashIndex.get(pHash) ?? []).filter((id) => id !== submissionId);
      if (owners.length > 0) {
        copiedPhotoCount += 1;
      }
      photoHashIndex.set(pHash, Array.from(new Set([...(photoHashIndex.get(pHash) ?? []), submissionId])));
    }

    for (const pName of cleanPhotoNames) {
      const norm = pName.toLowerCase();
      if (GENERIC_PHOTO_NAMES.has(norm) || norm.length < 6) continue;
      const owners = (photoNameIndex.get(norm) ?? []).filter((id) => id !== submissionId);
      if (owners.length > 0) {
        copiedPhotoCount += 1;
      }
      photoNameIndex.set(norm, Array.from(new Set([...(photoNameIndex.get(norm) ?? []), submissionId])));
    }

    const hasCopiedPhotos = copiedPhotoCount > 0;
    if (hasCopiedPhotos) {
      flags.push({
        code: 'COPIED_PHOTOS',
        severity: 'warning',
        message: `Possible copied/reused photos: ${copiedPhotoCount} uploaded photo(s) match another submission.`,
      });
    }

    // 3. Unusual price check against Smart Price Estimator benchmark
    let hasUnusualPrice = false;
    let priceRatioPct: number | null = null;
    if (
      input.estimatedRecommendedInr &&
      Number.isFinite(input.estimatedRecommendedInr) &&
      input.estimatedRecommendedInr > 0 &&
      input.askingPriceInr > 0
    ) {
      priceRatioPct = Math.round((input.askingPriceInr / input.estimatedRecommendedInr) * 100);
      if (priceRatioPct < 55) {
        hasUnusualPrice = true;
        flags.push({
          code: 'UNUSUAL_PRICE_LOW',
          severity: 'warning',
          message: `Unusually low asking price (₹${input.askingPriceInr.toLocaleString('en-IN')}, ${priceRatioPct}% of reference ₹${input.estimatedRecommendedInr.toLocaleString('en-IN')}) — verify ownership and bill carefully.`,
        });
      } else if (priceRatioPct > 185) {
        hasUnusualPrice = true;
        flags.push({
          code: 'UNUSUAL_PRICE_HIGH',
          severity: 'info',
          message: `Asking price is unusually high (${priceRatioPct}% of reference ₹${input.estimatedRecommendedInr.toLocaleString('en-IN')}).`,
        });
      }
    }

    // 4. Suspicious bill / mismatched detail checks
    let hasSuspiciousBill = false;
    let hasMismatch = blockReasons.some((r) => r.startsWith('Mismatched dual-SIM'));
    let billMismatchClue: string | null = hasMismatch
      ? 'IMEI 1 and IMEI 2 values are identical.'
      : null;
    const cleanBillSummary = (input.billRefSummary ?? '').trim();

    if (!input.billProvided) {
      hasSuspiciousBill = true;
      flags.push({
        code: 'SUSPICIOUS_BILL',
        severity: 'warning',
        message: 'Purchase bill not provided — purchase bill verification is required before approval or listing.',
      });
    } else if (cleanBillSummary.length < 4) {
      hasSuspiciousBill = true;
      flags.push({
        code: 'SUSPICIOUS_BILL',
        severity: 'warning',
        message: 'Purchase bill summary is too brief to verify store/date details.',
      });
    }

    // Check if bill summary mentions a clearly conflicting brand
    const knownBrands = ['apple', 'iphone', 'samsung', 'galaxy', 'oneplus', 'google', 'pixel', 'xiaomi', 'redmi', 'vivo', 'oppo', 'realme', 'motorola'];
    const declaredText = `${input.brand} ${input.modelName}`.toLowerCase();
    const billLower = cleanBillSummary.toLowerCase();
    for (const kb of knownBrands) {
      if (billLower.includes(kb) && !declaredText.includes(kb)) {
        const appleAlias = (kb === 'iphone' && declaredText.includes('apple')) || (kb === 'apple' && declaredText.includes('iphone'));
        const samsungAlias = (kb === 'galaxy' && declaredText.includes('samsung')) || (kb === 'samsung' && declaredText.includes('galaxy'));
        const googleAlias = (kb === 'pixel' && declaredText.includes('google')) || (kb === 'google' && declaredText.includes('pixel'));
        if (!appleAlias && !samsungAlias && !googleAlias) {
          hasSuspiciousBill = true;
          hasMismatch = true;
          billMismatchClue = `Bill summary references "${kb}" which does not match declared ${input.brand} ${input.modelName}.`;
          flags.push({
            code: 'MISMATCHED_DETAILS',
            severity: 'critical',
            message: billMismatchClue,
          });
          blockReasons.push(billMismatchClue);
          break;
        }
      }
    }

    // Check seller ID readiness (masked last-4 only)
    const sellerIdMasked = sanitizeSellerIdLast4(input.sellerIdLast4);
    const sellerIdType = (input.sellerIdType ?? '').trim();
    const sellerIdReady = Boolean(sellerIdType && sellerIdMasked);
    if (!sellerIdReady) {
      flags.push({
        code: 'MISSING_PREREQUISITE',
        severity: 'warning',
        message: 'Seller identity proof type & masked reference are required before approval or listing.',
      });
    }

    // Deterministic baseline score & risk
    let riskScore = 10;
    if (isBlacklisted) riskScore += 90;
    if (isDuplicateImei) riskScore += 80;
    if (hasMismatch) riskScore += 75;
    if (hasCopiedPhotos) riskScore += 30;
    if (hasUnusualPrice) riskScore += 25;
    if (hasSuspiciousBill) riskScore += 20;
    if (!imeiValid || (hasDualSim && !imei2Valid)) riskScore += 15;
    riskScore = Math.min(100, riskScore);

    let riskLevel: FraudRiskLevel =
      isBlacklisted || isDuplicateImei || hasMismatch
        ? 'blocked'
        : riskScore >= 60
          ? 'high'
          : riskScore >= 30
            ? 'medium'
            : 'low';

    let aiSummary =
      blockReasons.length > 0
        ? `Blocked pending resolution: ${blockReasons[0]}`
        : flags.length > 0
          ? `Automated screening flagged ${flags.length} item(s) for admin review before approval.`
          : 'No automated fraud flags found; proceed with CEIR check, bill, seller ID verification, and physical inspection.';

    let aiRecommendedChecks: string[] = [
      hasDualSim
        ? 'Verify BOTH 15-digit IMEIs (*#06#) on Sanchar Saathi / CEIR and record date & reference.'
        : 'Verify 15-digit IMEI matches Settings (*#06#) and check manually on Sanchar Saathi / CEIR.',
      'Confirm seller identity document and original purchase invoice match.',
      'Complete full physical & hardware inspection before setting final price.',
    ];
    let aiStatus: FraudAiStatus = 'not_needed';
    let needsManualReview =
      flags.length > 0 ||
      !ceirCheck.verifiedByOfficialApi ||
      (hasDualSim && ceir2Check !== null && !ceir2Check.verifiedByOfficialApi);

    // Gemini advisory fraud analysis (NO google_search, anonymized signals only!)
    if (options.forceAiFailure) {
      aiStatus = 'unavailable_fallback';
      needsManualReview = true;
      aiSummary = `${aiSummary} (Gemini advisor unavailable — using deterministic fraud rules for manual review.)`;
    } else if (options.forceAiUnsure) {
      aiStatus = 'unsure_manual_review';
      needsManualReview = true;
      aiSummary = `${aiSummary} (Gemini advisor flagged uncertainty — human admin review required.)`;
    } else if (ai && (options.runAiInTest || process.env.NODE_ENV !== 'test')) {
      try {
        const timeoutPromise = new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('AI_TIMEOUT')), 10000),
        );
        const promptInput = buildPrivacySafeFraudPrompt({
          brand: input.brand,
          modelName: input.modelName,
          storageGb: input.storageGb,
          ageMonths: input.ageMonths,
          condition: input.condition,
          askingPriceInr: input.askingPriceInr,
          estimatedRecommendedInr: input.estimatedRecommendedInr,
          hasDualSim,
          isDuplicateImei,
          isBlacklisted,
          copiedPhotoCount,
          billProvided: input.billProvided,
          billMismatchClue,
          priceRatioPct,
          flags,
        });

        const aiPromise = withGeminiRetry(() =>
          ai.interactions.create({
            model: FRAUD_MODEL,
            input: promptInput,
            generation_config: { thinking_level: 'low' },
            store: false, // Privacy & no web search!
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  unsure: { type: 'boolean' },
                  riskLevel: { type: 'string', enum: ['low', 'medium', 'high', 'blocked'] },
                  summary: { type: 'string' },
                  recommendedChecks: { type: 'array', items: { type: 'string' } },
                },
                required: ['unsure', 'riskLevel', 'summary', 'recommendedChecks'],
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
              riskLevel?: FraudRiskLevel;
              summary?: string;
              recommendedChecks?: unknown[];
            }>(res.output_text)
          : null;
        if (parsed) {
          aiStatus = parsed.unsure ? 'unsure_manual_review' : 'used';
          if (parsed.unsure) needsManualReview = true;
          if (typeof parsed.summary === 'string' && parsed.summary.trim().length > 0) {
            aiSummary = parsed.summary.trim().slice(0, 400);
          }
          if (Array.isArray(parsed.recommendedChecks)) {
            const checks = parsed.recommendedChecks
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .slice(0, 4);
            if (checks.length > 0) aiRecommendedChecks = checks;
          }
          // Advisory AI can escalate non-blocked low->medium/high, never override hard block
          if (riskLevel !== 'blocked' && (parsed.riskLevel === 'high' || parsed.riskLevel === 'medium')) {
            if (riskLevel === 'low' || parsed.riskLevel === 'high') {
              riskLevel = parsed.riskLevel;
            }
          }
        } else {
          aiStatus = 'unavailable_fallback';
          needsManualReview = true;
        }
      } catch {
        aiStatus = 'unavailable_fallback';
        needsManualReview = true;
      }
    }

    // Separate public-only Google Search model context (if explicitly requested — never touches IMEI/PII)
    let publicReference: PublicMarketReferenceResult | undefined;
    if (input.includePublicReference) {
      publicReference = await fetchPublicListingContext({
        brand: input.brand,
        modelName: input.modelName,
        storageGb: input.storageGb,
        askingPriceInr: input.askingPriceInr,
      });
      if (publicReference.status === 'unavailable_fallback') {
        needsManualReview = true;
      }
    }

    const blockedFromApproval = isBlacklisted || isDuplicateImei || hasMismatch;

    const storedState: StoredSellVerificationState = {
      submissionId,
      ...(existingSubmission?.userId || input.userId
        ? { userId: existingSubmission?.userId ?? input.userId }
        : {}),
      imeiMasked,
      imeiHash,
      hasDualSim,
      ...(imei2Masked ? { imei2Masked } : {}),
      ...(imei2Hash ? { imei2Hash } : {}),
      brand: input.brand.trim().slice(0, 60),
      modelName: input.modelName.trim().slice(0, 120),
      askingPriceInr: Math.round(input.askingPriceInr),
      photoNames: cleanPhotoNames,
      photoHashes: cleanPhotoHashes,
      billProvided: Boolean(input.billProvided),
      billRefSummary: cleanBillSummary.slice(0, 120),
      billStatus: input.billProvided ? (hasMismatch ? 'mismatched' : 'pending') : 'missing',
      sellerIdType: sellerIdType.slice(0, 50),
      sellerIdMasked,
      sellerIdStatus: sellerIdReady ? 'pending' : 'missing',
      ceirStatus: ceirCheck.ceirStatus,
      ...(ceir2Check ? { ceir2Status: ceir2Check.ceirStatus } : {}),
      ceirReferenceId: ceirCheck.referenceId,
      ceirCheckedAt: ceirCheck.verifiedByOfficialApi ? now : undefined,
      physicalInspectionStatus: hasMismatch ? 'mismatched' : 'pending',
      riskLevel,
      flags,
      blockedFromApproval,
      blockReasons,
      ...(publicReference?.status === 'used'
        ? {
            publicReferenceSummary: publicReference.summary,
            publicReferenceSources: publicReference.sources,
          }
        : {}),
      decisionStatus: 'Submitted',
      updatedAt: now,
    };
    submissions.set(submissionId, storedState);

    return {
      auditId: `AUD-${now.toString(36).toUpperCase()}-${Math.floor(Math.random() * 899 + 100)}`,
      imeiValid,
      imeiMasked,
      imeiHash,
      hasDualSim,
      imei2Valid,
      imei2Masked,
      imei2Hash,
      isDuplicateImei,
      isBlacklisted,
      hasCopiedPhotos,
      hasUnusualPrice,
      hasSuspiciousBill,
      hasMismatch,
      blockedFromApproval,
      blockReasons,
      riskLevel,
      riskScore,
      flags,
      aiSummary,
      aiRecommendedChecks,
      aiStatus,
      needsManualReview,
      ceirCheck,
      ceir2Check,
      ...(publicReference ? { publicReference } : {}),
      prerequisitesSummary: {
        imeiReady: imeiValid && !isBlacklisted && !isDuplicateImei,
        imei2Ready: !hasDualSim || (imei2Valid && !isBlacklisted && !isDuplicateImei),
        billReady: Boolean(input.billProvided && !hasMismatch),
        sellerIdReady,
        physicalInspectionReady: Boolean(input.sellerInspectionReady),
      },
      createdAt: now,
    };
  }

  /**
   * Admin records CEIR check (for IMEI 1 and optional IMEI 2, plus check date & reference),
   * purchase bill check, seller ID check, physical inspection outcome, and optional Approval/Listing decision.
   * Strictly enforces all prerequisites + hard blocks on blacklisted/duplicate/mismatched phones.
   */
  function verifyAndDecideSubmission(params: {
    submissionId: string;
    adminEmail: string;
    ceirStatus?: CeirStatus;
    ceir2Status?: CeirStatus;
    ceirCheckedAt?: number;
    ceirReferenceId?: string;
    billStatus?: VerificationDocStatus;
    sellerIdStatus?: VerificationDocStatus;
    physicalInspectionStatus?: PhysicalInspectionStatus;
    decision:
      | 'New'
      | 'Submitted'
      | 'IMEI Check'
      | 'Inspection'
      | 'Changes Requested'
      | 'Under Review'
      | 'Approved'
      | 'Rejected'
      | 'Paid';
    note?: string;
    hasDualSim?: boolean;
    imeiRaw?: string;
    imeiMasked?: string;
    imei2Raw?: string;
    imei2Masked?: string;
    finalPriceInr?: number;
    brand?: string;
    modelName?: string;
    askingPriceInr?: number;
    billProvided?: boolean;
    sellerIdType?: string;
    sellerIdMasked?: string;
  }): StoredSellVerificationState {
    const now = nowFn();
    const existing = submissions.get(params.submissionId);

    let resolvedHash = existing?.imeiHash || '';
    let resolvedMasked = params.imeiMasked?.trim() || existing?.imeiMasked || '';
    if (params.imeiRaw && params.imeiRaw.trim().length > 0) {
      const check = validateAndMaskImei(params.imeiRaw);
      if (!check.valid) {
        throw new FraudCheckError(400, 'invalid_imei', check.reason || 'Invalid 15-digit IMEI.');
      }
      resolvedHash = hashImei(params.imeiRaw);
      resolvedMasked = check.imeiMasked;
    }

    let resolvedHash2 = existing?.imei2Hash || '';
    let resolvedMasked2 = params.imei2Masked?.trim() || existing?.imei2Masked || '';
    if (params.imei2Raw && params.imei2Raw.trim().length > 0) {
      const check2 = validateAndMaskImei(params.imei2Raw);
      if (!check2.valid) {
        throw new FraudCheckError(400, 'invalid_imei', check2.reason || 'Invalid 15-digit IMEI 2.');
      }
      resolvedHash2 = hashImei(params.imei2Raw);
      resolvedMasked2 = check2.imeiMasked;
      if (resolvedHash && resolvedHash2 === resolvedHash) {
        throw new FraudCheckError(
          400,
          'duplicate_imei',
          'Mismatched IMEIs: IMEI 1 and IMEI 2 cannot be identical.',
        );
      }
    }

    const hasDualSim = Boolean(
      params.hasDualSim ?? existing?.hasDualSim ?? Boolean(resolvedMasked2),
    );

    if (params.ceirCheckedAt !== undefined) {
      if (
        !Number.isFinite(params.ceirCheckedAt) ||
        params.ceirCheckedAt <= 0 ||
        params.ceirCheckedAt > now + 24 * 60 * 60 * 1000
      ) {
        throw new FraudCheckError(400, 'invalid_ceir_date', 'CEIR check date must be valid and not in the future.');
      }
    }

    const state: StoredSellVerificationState = existing
      ? { ...existing, flags: [...existing.flags], blockReasons: [...existing.blockReasons] }
      : {
          submissionId: params.submissionId,
          imeiMasked: resolvedMasked,
          imeiHash: resolvedHash,
          hasDualSim,
          ...(resolvedMasked2 ? { imei2Masked: resolvedMasked2 } : {}),
          ...(resolvedHash2 ? { imei2Hash: resolvedHash2 } : {}),
          brand: params.brand || 'Unknown',
          modelName: params.modelName || 'Submitted Phone',
          askingPriceInr: params.askingPriceInr ?? 0,
          photoNames: [],
          photoHashes: [],
          billProvided: params.billProvided ?? false,
          billRefSummary: '',
          billStatus: params.billStatus ?? 'pending',
          sellerIdType: params.sellerIdType ?? '',
          sellerIdMasked: params.sellerIdMasked ?? '',
          sellerIdStatus: params.sellerIdStatus ?? 'pending',
          ceirStatus: params.ceirStatus ?? 'manual_check_required',
          ...(hasDualSim ? { ceir2Status: params.ceir2Status ?? 'manual_check_required' } : {}),
          physicalInspectionStatus: params.physicalInspectionStatus ?? 'pending',
          riskLevel: 'medium',
          flags: [],
          blockedFromApproval: false,
          blockReasons: [],
          decisionStatus: 'Submitted',
          updatedAt: now,
        };

    if (resolvedHash) state.imeiHash = resolvedHash;
    if (resolvedMasked) state.imeiMasked = resolvedMasked;
    state.hasDualSim = hasDualSim;
    if (resolvedHash2) state.imei2Hash = resolvedHash2;
    if (resolvedMasked2) state.imei2Masked = resolvedMasked2;

    if (params.ceirStatus) {
      state.ceirStatus = params.ceirStatus;
      state.ceirCheckedBy = params.adminEmail;
      state.ceirCheckedAt = params.ceirCheckedAt ?? now;
    } else if (params.ceirCheckedAt !== undefined) {
      state.ceirCheckedAt = params.ceirCheckedAt;
      state.ceirCheckedBy = params.adminEmail;
    }
    if (params.ceir2Status) {
      state.ceir2Status = params.ceir2Status;
      state.ceirCheckedBy = params.adminEmail;
      state.ceirCheckedAt = params.ceirCheckedAt ?? state.ceirCheckedAt ?? now;
    }
    if (params.ceirReferenceId !== undefined) {
      state.ceirReferenceId = params.ceirReferenceId.trim().slice(0, 80);
    }
    if (params.billStatus) state.billStatus = params.billStatus;
    if (params.sellerIdStatus) state.sellerIdStatus = params.sellerIdStatus;
    if (params.physicalInspectionStatus) {
      state.physicalInspectionStatus = params.physicalInspectionStatus;
      state.inspectedBy = params.adminEmail;
      state.inspectedAt = now;
    }
    if (params.note) state.inspectionNote = params.note.trim().slice(0, 400);

    // If admin marks CEIR 1 or CEIR 2 as blacklisted, immediately register hash in blacklist
    if (state.ceirStatus === 'blacklisted' && state.imeiHash) {
      addToBlacklist({
        imeiHash: state.imeiHash,
        imeiMasked: state.imeiMasked,
        reason: params.note || 'Marked blacklisted by admin after CEIR / Sanchar Saathi check',
        source: 'admin',
        addedBy: params.adminEmail,
      });
    }
    if (state.ceir2Status === 'blacklisted' && state.imei2Hash) {
      addToBlacklist({
        imeiHash: state.imei2Hash,
        imeiMasked: state.imei2Masked,
        reason: params.note || 'IMEI 2 marked blacklisted by admin after CEIR / Sanchar Saathi check',
        source: 'admin',
        addedBy: params.adminEmail,
      });
    }

    const sameImeiConflict = Boolean(
      state.imeiHash && state.imei2Hash && state.imeiHash === state.imei2Hash,
    );
    const isBlacklisted =
      state.ceirStatus === 'blacklisted' ||
      state.ceir2Status === 'blacklisted' ||
      (state.imeiHash ? blacklist.has(state.imeiHash) : false) ||
      (state.imei2Hash ? blacklist.has(state.imei2Hash) : false);

    const priorOwners1 = state.imeiHash
      ? (imeiHashOwners.get(state.imeiHash) ?? []).filter((id) => id !== state.submissionId)
      : [];
    const priorOwners2 = state.imei2Hash
      ? (imeiHashOwners.get(state.imei2Hash) ?? []).filter((id) => id !== state.submissionId)
      : [];
    const catalogDuplicate =
      (state.imeiHash
        ? Array.from(catalogImeiHashes.values()).some((hs) => hs.includes(state.imeiHash))
        : false) ||
      (state.imei2Hash
        ? Array.from(catalogImeiHashes.values()).some((hs) => hs.includes(state.imei2Hash!))
        : false);
    const isDuplicate =
      state.ceirStatus === 'duplicate' ||
      state.ceir2Status === 'duplicate' ||
      priorOwners1.length > 0 ||
      priorOwners2.length > 0 ||
      catalogDuplicate;
    const isMismatched =
      sameImeiConflict ||
      state.ceirStatus === 'mismatched' ||
      state.ceir2Status === 'mismatched' ||
      state.billStatus === 'mismatched' ||
      state.sellerIdStatus === 'mismatched' ||
      state.physicalInspectionStatus === 'mismatched';

    const reasons: string[] = [];
    if (isBlacklisted) reasons.push('Blacklisted / stolen IMEI cannot be approved or listed.');
    if (isDuplicate) reasons.push('Duplicate IMEI already exists in system — blocked.');
    if (isMismatched) reasons.push('Device, dual IMEI, bill, or identity details are mismatched — blocked.');

    state.blockReasons = reasons;
    state.blockedFromApproval = reasons.length > 0;
    if (state.blockedFromApproval) {
      state.riskLevel = 'blocked';
    }

    // Hard gate before Approved or Paid!
    if (params.decision === 'Approved' || params.decision === 'Paid') {
      if (state.blockedFromApproval) {
        submissions.set(state.submissionId, state);
        throw new FraudCheckError(409, 'fraud_blocked', reasons[0]);
      }
      if (!state.imeiHash || !state.imeiMasked) {
        throw new FraudCheckError(
          400,
          'imei_required',
          'Validated 15-digit IMEI 1 (server-hashed) is required before approval or listing.',
        );
      }
      if (state.hasDualSim && (!state.imei2Hash || !state.imei2Masked)) {
        throw new FraudCheckError(
          400,
          'imei2_required',
          'Validated 15-digit IMEI 2 (server-hashed) is required for Dual-SIM phones before approval or listing.',
        );
      }
      if (state.ceirStatus !== 'clear') {
        throw new FraudCheckError(
          400,
          'ceir_check_required',
          'Admin must complete official/manual CEIR (Sanchar Saathi) verification with status "clear" before approval.',
        );
      }
      if (state.hasDualSim && state.ceir2Status !== 'clear') {
        throw new FraudCheckError(
          400,
          'ceir2_check_required',
          'Admin must verify Dual-SIM IMEI 2 on CEIR (Sanchar Saathi) with status "clear" before approval.',
        );
      }
      if (state.billStatus !== 'verified') {
        throw new FraudCheckError(
          400,
          'bill_verification_required',
          'Original purchase bill must be verified before approval or listing.',
        );
      }
      if (state.sellerIdStatus !== 'verified') {
        throw new FraudCheckError(
          400,
          'seller_id_required',
          'Seller identity proof must be verified before approval or listing.',
        );
      }
      if (state.physicalInspectionStatus !== 'passed') {
        throw new FraudCheckError(
          400,
          'physical_inspection_required',
          'Physical & diagnostic inspection must be marked "passed" before approval or listing.',
        );
      }
    }

    state.decisionStatus = params.decision;
    state.updatedAt = now;
    submissions.set(state.submissionId, state);
    return state;
  }

  return {
    hashImei,
    verifyCeirStatus,
    fetchPublicListingContext,
    screenSellSubmission,
    verifyAndDecideSubmission,
    addToBlacklist,
    registerCatalogImei,
    registerCatalogImeiHashes,
    assertListingAllowed,
    isHashBlacklisted: (hash: string) => blacklist.has(hash),
    isImeiBlacklisted: (rawImei: string) => {
      const h = hashImei(rawImei);
      return Boolean(h && blacklist.has(h));
    },
    getBlacklist: () => Array.from(blacklist.values()).sort((a, b) => b.addedAt - a.addedAt),
    getSubmissionState: (id: string) => submissions.get(id),
    listSubmissionStates: () =>
      Array.from(submissions.values()).sort((a, b) => b.updatedAt - a.updatedAt),
  };
}
