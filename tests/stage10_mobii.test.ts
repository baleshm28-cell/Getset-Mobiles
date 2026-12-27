import assert from 'node:assert/strict';
import {
  buildMobiiSystemInstruction,
  createMobiiEngine,
  detectSensitiveDataShare,
  MAX_REPLY_LENGTH,
  MOBII_MODEL,
  MobiiServiceError,
  type MobiiListingItem,
  type MobiiUserOrderSummary,
} from '../server/mobii.ts';
import type { GeminiInteractionsLike } from '../server/geminiService.ts';
import { INITIAL_APPROVED_FAQS } from '../server/faqs.ts';

const SAMPLE_LISTINGS: MobiiListingItem[] = [
  {
    id: 1,
    name: 'Nova Slate X1',
    brand: 'Nova',
    ramGb: 8,
    storageGb: 128,
    ageMonths: 6,
    condition: 'Excellent',
    priceInr: 18500,
    status: 'Available',
  },
  {
    id: 2,
    name: 'Arc Pulse Pro',
    brand: 'Arc',
    ramGb: 12,
    storageGb: 256,
    ageMonths: 10,
    condition: 'Very good',
    priceInr: 32000,
    status: 'Reserved',
  },
];

const SAMPLE_USER_ORDERS: MobiiUserOrderSummary[] = [
  {
    internalOrderId: 'GSM-2001',
    phoneName: 'Nova Slate X1',
    mode: 'buy',
    status: 'paid',
    amountInr: 18500,
    serverPriceInr: 18500,
    trackingStage: 'Shipped',
  },
  {
    internalOrderId: 'GSM-2002',
    phoneName: 'Arc Pulse Pro',
    mode: 'reserve',
    status: 'paid',
    amountInr: 500,
    serverPriceInr: 32000,
    balanceInr: 31500,
    reservationStatus: 'Reserved',
    expiresAtLabel: '26 Dec 2026, 6:00 pm',
  },
];

async function expectMobiiError(
  fn: () => Promise<unknown>,
  statusCode: number,
  code: string,
  label: string,
) {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof MobiiServiceError, `${label}: expected MobiiServiceError`);
  assert.equal(caught.statusCode, statusCode, `${label}: expected HTTP ${statusCode}, got ${caught.statusCode}`);
  assert.equal(caught.code, code, `${label}: expected code ${code}, got ${caught.code}`);
}

async function runTests() {
  // ---- Test 1: System instruction grounding & safety rules ----
  const sys = buildMobiiSystemInstruction(SAMPLE_LISTINGS);
  assert.match(sys, /AI assistant/i);
  assert.match(sys, /Nova Slate X1/);
  assert.match(sys, /18,500/);
  assert.match(sys, /Reserved/);
  assert.match(sys, /I don't know/);
  assert.match(sys, /NEVER ask the user for OTP, password, ATM\/UPI\/account PIN, card number, CVV/i);
  assert.match(sys, /IMEI numbers, purchase bills, seller\/buyer IDs/i);
  assert.match(sys, /ACTION CONFIRMATION RULE/i);
  assert.match(sys, /TBD/);
  console.log('PASS 1: System instruction includes live catalog, AI identity, action confirmation, TBD rules, refusal rule, and secret safety rule');

  // ---- Test 2: Sensitive data detector (blocks secrets & ID numbers, allows delivery PINs & policy questions) ----
  assert.equal(detectSensitiveDataShare('Do you deliver to PIN 560001?'), null);
  assert.equal(detectSensitiveDataShare('Phones under 20000 please'), null);
  assert.equal(detectSensitiveDataShare('Do I need Aadhaar to sell a phone?'), null);
  assert.ok(detectSensitiveDataShare('My OTP is 482910'));
  assert.ok(detectSensitiveDataShare('Card number 4111 1111 1111 1111'));
  assert.ok(detectSensitiveDataShare('My CVV is 123'));
  assert.ok(detectSensitiveDataShare('My password is secret123'));
  assert.ok(detectSensitiveDataShare('My UPI PIN is 1234'));
  assert.ok(detectSensitiveDataShare('My Aadhaar number is 1234 5678 9012'));
  assert.ok(detectSensitiveDataShare('My PAN is ABCDE1234F'));
  console.log('PASS 2: Sensitive secret detector blocks OTP/CVV/card/password/UPI PIN/Aadhaar/PAN while allowing delivery PINs & policy questions');

  // ---- Test 3: Sensitive message intercepted before hitting Gemini ----
  let geminiCalls = 0;
  let lastRequest: Record<string, unknown> | null = null;
  const mockClient: GeminiInteractionsLike = {
    interactions: {
      create: async (params) => {
        geminiCalls += 1;
        lastRequest = params;
        const lastText = String(params.input ?? '');
        if (/weather|cricket/i.test(lastText)) {
          return {
            output_text: JSON.stringify({
              reply: 'I can only help with GetSetMobiles questions.',
              unknown: true,
              suggestSupport: false,
              requiresConfirmation: false,
              suggestedAction: 'support',
            }),
          };
        }
        if (/long-reply-test/i.test(lastText)) {
          return {
            output_text: JSON.stringify({
              reply: 'x'.repeat(MAX_REPLY_LENGTH + 250),
              unknown: false,
              suggestSupport: false,
              requiresConfirmation: false,
              suggestedAction: 'none',
            }),
          };
        }
        if (/cancel my reservation/i.test(lastText)) {
          return {
            output_text: JSON.stringify({
              reply: 'Please confirm if you want to open My reservations to cancel it.',
              unknown: false,
              suggestSupport: false,
              requiresConfirmation: true,
              suggestedAction: 'reservations',
            }),
          };
        }
        return {
          output_text: JSON.stringify({
            reply: 'Nova Slate X1 is available for ₹18,500.',
            unknown: false,
            suggestSupport: false,
            requiresConfirmation: false,
            suggestedAction: 'none',
          }),
        };
      },
    },
  };

  let ordersLookupCalls = 0;
  const mobii = createMobiiEngine({
    client: mockClient,
    getListings: () => SAMPLE_LISTINGS,
    getUserOrders: (uid) => {
      ordersLookupCalls += 1;
      return uid === 'uid-verified' ? SAMPLE_USER_ORDERS : [];
    },
    getFallbackFaqs: () => [...INITIAL_APPROVED_FAQS],
    searchFaqs: async (q) => {
      if (/no-match/i.test(q)) return [];
      if (/low-score/i.test(q)) {
        return [
          { id: 'weak', question: 'Unrelated', answer: 'Should be filtered out', score: 0.1 },
        ];
      }
      if (/pinecone-down/i.test(q)) {
        throw new Error('Pinecone unavailable');
      }
      return [
        {
          id: 'cancel-reservation',
          question: 'Can I cancel my reservation?',
          answer: 'Yes, within 24 hours. 30% (Rs 150) is deducted and Rs 350 is refunded.',
          score: 0.91,
        },
      ];
    },
  });

  const blocked = await mobii.ask({
    callerKey: 'user-safe',
    message: 'My OTP is 987654 please check my order',
  });
  assert.equal(geminiCalls, 0);
  assert.equal(blocked.suggestSupport, true);
  assert.equal(blocked.requiresConfirmation, true);
  assert.equal(blocked.suggestedAction, 'support');
  assert.match(blocked.reply, /do not share/i);
  console.log('PASS 3: Sensitive credential message blocked before calling Gemini and offers confirmed 24x7 support');

  // ---- Test 4: Valid grounded call uses Gemini Interactions API, store: false, JSON schema ----
  const answered = await mobii.ask({
    callerKey: 'user-1',
    message: 'Phones under 20000',
    userId: null,
  });
  assert.equal(geminiCalls, 1);
  assert.equal(ordersLookupCalls, 0);
  assert.equal(answered.authenticated, false);
  assert.equal(answered.searchStatus, 'matched');
  assert.equal(answered.faqMatchesCount, 1);
  assert.equal(lastRequest?.['model'], MOBII_MODEL);
  assert.equal(lastRequest?.['store'], false);
  assert.match(String(lastRequest?.['system_instruction'] ?? ''), /USER AUTH STATUS: NOT SIGNED IN/);
  const respFmt = lastRequest?.['response_format'] as { type?: string; mime_type?: string } | undefined;
  assert.equal(respFmt?.type, 'text');
  assert.equal(respFmt?.mime_type, 'application/json');
  assert.equal(answered.unknown, false);
  assert.match(answered.reply, /Nova Slate X1/);
  console.log('PASS 4: Unauthenticated query never reads user orders and uses Gemini Interactions API with store:false');

  // ---- Test 5: Verified signed-in user gets ONLY their orders/reservations (no tracking for reservation) ----
  const signedInAns = await mobii.ask({
    callerKey: 'uid-verified',
    userId: 'uid-verified',
    message: 'Please cancel my reservation',
  });
  assert.equal(ordersLookupCalls, 1);
  assert.equal(signedInAns.authenticated, true);
  assert.equal(signedInAns.requiresConfirmation, true);
  assert.equal(signedInAns.suggestedAction, 'reservations');
  const signedInInstr = String(lastRequest?.['system_instruction'] ?? '');
  assert.match(signedInInstr, /USER AUTH STATUS: SIGNED IN/);
  assert.match(signedInInstr, /GSM-2001/);
  assert.match(signedInInstr, /Delivery stage: Shipped/);
  assert.match(signedInInstr, /GSM-2002/);
  assert.match(signedInInstr, /Delivery tracking: NONE/);
  console.log('PASS 5: Signed-in user receives verified DB orders/reservations without reservation tracking and action asks for confirmation');

  // ---- Test 6: Empty / low-score / unavailable Pinecone search omits unretrieved FAQs ----
  const noMatch = await mobii.ask({ callerKey: 'user-rag', message: 'no-match policy question' });
  assert.equal(noMatch.searchStatus, 'no_match');
  assert.equal(noMatch.faqMatchesCount, 0);
  const noMatchInstr = String(lastRequest?.['system_instruction'] ?? '');
  assert.match(noMatchInstr, /NO MATCHING APPROVED FAQs FOUND/);
  assert.doesNotMatch(noMatchInstr, /Rs 150/);

  const lowScore = await mobii.ask({ callerKey: 'user-rag', message: 'low-score question' });
  assert.equal(lowScore.searchStatus, 'no_match');
  assert.equal(lowScore.faqMatchesCount, 0);
  assert.doesNotMatch(String(lastRequest?.['system_instruction'] ?? ''), /Should be filtered out/);

  const unavailable = await mobii.ask({ callerKey: 'user-rag', message: 'pinecone-down cancel reservation' });
  assert.equal(unavailable.searchStatus, 'unavailable');
  assert.equal(unavailable.faqMatchesCount, 0);
  const unavailableInstr = String(lastRequest?.['system_instruction'] ?? '');
  assert.match(unavailableInstr, /UNAVAILABLE/i);
  assert.doesNotMatch(unavailableInstr, /Rs 150/);
  console.log('PASS 6: Empty/low-score/unavailable Pinecone searches never leak unretrieved FAQs and still allow live catalog answers');

  // ---- Test 7: Unknown query always starts with "I don't know", suggests support, and replies are length-clamped ----
  const unknown = await mobii.ask({
    callerKey: 'user-1',
    message: 'What is the weather in Bengaluru today?',
  });
  assert.equal(unknown.unknown, true);
  assert.equal(unknown.suggestSupport, true);
  assert.match(unknown.reply, /^I don't know\b/);

  const clamped = await mobii.ask({
    callerKey: 'user-len',
    message: 'long-reply-test',
  });
  assert.ok(clamped.reply.length <= MAX_REPLY_LENGTH, `Reply exceeded ${MAX_REPLY_LENGTH}: ${clamped.reply.length}`);
  console.log('PASS 7: Unknown response starts with "I don\'t know" and long replies are clamped to MAX_REPLY_LENGTH');

  // ---- Test 8: Empty / oversized message validation, strict missing key 503, and Gemini-unavailable FAQ fallback ----
  await expectMobiiError(
    () => mobii.ask({ callerKey: 'user-1', message: '   ' }),
    400,
    'invalid_message',
    'empty message rejected',
  );
  await expectMobiiError(
    () => mobii.ask({ callerKey: 'user-1', message: 'a'.repeat(501) }),
    400,
    'invalid_message',
    'oversized message rejected',
  );

  const strictMissingKey = createMobiiEngine({
    apiKey: '',
    strictMissingKeyError: true,
    getListings: () => SAMPLE_LISTINGS,
  });
  await expectMobiiError(
    () => strictMissingKey.ask({ callerKey: 'user-nokey', message: 'Hello' }),
    503,
    'gemini_key_missing',
    'strict missing key fails honestly with 503',
  );

  const fallbackEngine = createMobiiEngine({
    apiKey: '',
    getListings: () => SAMPLE_LISTINGS,
    getFallbackFaqs: () => [...INITIAL_APPROVED_FAQS],
  });
  const fb = await fallbackEngine.ask({
    callerKey: 'user-fb',
    message: 'Can I cancel my reservation?',
  });
  assert.equal(fb.geminiUnavailable, true);
  assert.equal(fb.suggestSupport, true);
  assert.equal(fb.suggestedAction, 'support');
  assert.equal(fb.model, 'faq-fallback');
  assert.ok(Array.isArray(fb.fallbackFaqs) && fb.fallbackFaqs.length >= 1);
  assert.equal(fb.fallbackFaqs[0].id, 'cancel-reservation');
  console.log('PASS 8: Invalid input -> 400, strict missing key -> 503, and unavailable Gemini falls back to matching approved FAQs + support button');

  // ---- Test 9: Duplicate-message loop guard returns 429 duplicate_request ----
  await expectMobiiError(
    () => fallbackEngine.ask({ callerKey: 'user-fb', message: 'Can I cancel my reservation?' }),
    429,
    'duplicate_request',
    'duplicate message within 5s rejected',
  );
  console.log('PASS 9: Duplicate/looping message within 5 seconds blocked with 429 duplicate_request');

  // ---- Test 10: Temporary 429 rate-limit retried at most 2 times with increasing delay ----
  const retryDelays: number[] = [];
  let retryAttempts = 0;
  const flakyClient: GeminiInteractionsLike = {
    interactions: {
      create: async () => {
        retryAttempts += 1;
        if (retryAttempts < 3) {
          const err = new Error('429 RESOURCE_EXHAUSTED') as Error & { status?: number };
          err.status = 429;
          throw err;
        }
        return {
          output_text: JSON.stringify({
            reply: 'Recovered on attempt 3.',
            unknown: false,
            suggestSupport: false,
            requiresConfirmation: false,
            suggestedAction: 'none',
          }),
        };
      },
    },
  };
  const retryEngine = createMobiiEngine({
    client: flakyClient,
    sleepFn: async (ms) => {
      retryDelays.push(ms);
    },
    getListings: () => SAMPLE_LISTINGS,
  });
  const retryRes = await retryEngine.ask({ callerKey: 'user-retry', message: 'Check recovery' });
  assert.equal(retryAttempts, 3);
  assert.deepEqual(retryDelays, [500, 1500]);
  assert.match(retryRes.reply, /Recovered/);
  console.log('PASS 10: Temporary 429 rate limit retried at most 2 times with increasing delay (500ms, 1500ms)');

  // ---- Test 11: Per-caller rate limiting returns 429 ----
  const rlEngine = createMobiiEngine({
    client: mockClient,
    getListings: () => SAMPLE_LISTINGS,
  });
  for (let i = 0; i < 20; i++) {
    await rlEngine.ask({ callerKey: 'burst-user', message: `Question number ${i + 1}` });
  }
  await expectMobiiError(
    () => rlEngine.ask({ callerKey: 'burst-user', message: 'One more question' }),
    429,
    'rate_limited',
    '21st request in 1 minute rate limited',
  );
  console.log('PASS 11: Per-caller rate limit blocks excessive requests with 429');

  console.log('\nALL 11 STAGE 10 MOBII GEMINI TESTS PASSED.');
}

void runTests().catch((err) => {
  console.error('Stage 10 test failed:', err);
  process.exit(1);
});
