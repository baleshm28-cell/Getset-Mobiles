import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pinecone } from '@pinecone-database/pinecone';
import {
  createFaqEngine,
  detectForbiddenFaqContent,
  FAQ_PINECONE_NAMESPACE,
  FaqServiceError,
  findKeywordMatchingFaqs,
  INITIAL_APPROVED_FAQS,
  NOT_DECIDED_FAQ_TOPICS,
} from '../server/faqs.ts';
import {
  APPROVED_HELP_TEXT,
  buildMobiiSystemInstruction,
  createMobiiEngine,
} from '../server/mobii.ts';

function createMockPinecone() {
  const upserts: Array<{ namespace: string; records: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }> }> = [];
  const deletes: Array<{ namespace: string; id: string }> = [];
  const queries: Array<{ namespace: string; topK: number; filter: unknown }> = [];

  const pc = {
    listIndexes: async () => ({
      indexes: [{ name: 'getsetmobiles-gemini', dimension: 768, status: { ready: true } }],
    }),
    index: () => ({
      namespace: (ns: string) => ({
        upsert: async (payload: { records: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }> }) => {
          upserts.push({ namespace: ns, records: payload.records });
        },
        deleteOne: async (opts: { id: string }) => {
          deletes.push({ namespace: ns, id: opts.id });
        },
        query: async (opts: { topK: number; filter?: unknown }) => {
          queries.push({ namespace: ns, topK: opts.topK, filter: opts.filter });
          return {
            matches: [
              {
                id: 'faq-cancel-reservation',
                score: 0.91,
                metadata: {
                  faqId: 'cancel-reservation',
                  question: 'Can I cancel my reservation?',
                  answer: 'Yes, within 24 hours. 30% (Rs 150) is deducted and Rs 350 is refunded.',
                  category: 'Reservations',
                  approved: true,
                  docType: 'approved_faq',
                },
              },
            ],
          };
        },
      }),
    }),
  } as unknown as Pinecone;

  return { pc, upserts, deletes, queries };
}

test('Mobii approved FAQs: seeds exactly 12 approved FAQs and excludes 5 not-decided items', () => {
  assert.equal(INITIAL_APPROVED_FAQS.length, 12);
  assert.equal(NOT_DECIDED_FAQ_TOPICS.length, 5);

  const questions = INITIAL_APPROVED_FAQS.map((f) => f.question);
  assert.ok(questions.includes('What is GetSetMobiles?'));
  assert.ok(questions.includes('How do I cancel my reservation?') === false);
  assert.ok(questions.includes('Can I cancel my reservation?'));
  assert.ok(questions.includes('How can I get support?'));

  // Approved help text contains all 12 approved Q&A pairs and lists all 5 NOT DECIDED topics clearly
  for (const faq of INITIAL_APPROVED_FAQS) {
    assert.ok(APPROVED_HELP_TEXT.includes(faq.question), `Missing approved question: ${faq.question}`);
    assert.ok(APPROVED_HELP_TEXT.includes(faq.answer), `Missing approved answer: ${faq.answer}`);
  }
  for (const topic of NOT_DECIDED_FAQ_TOPICS) {
    assert.ok(APPROVED_HELP_TEXT.includes(topic), `Missing NOT DECIDED guard: ${topic}`);
  }
});

test('FAQ privacy guard blocks customer data, IMEIs, emails, mobile numbers, IDs, secrets, and internal notes', () => {
  assert.equal(detectForbiddenFaqContent('Pay Rs 500 to reserve a phone for 24 hours.'), null);
  assert.ok(detectForbiddenFaqContent('Contact customer@example.com for help'));
  assert.ok(detectForbiddenFaqContent('Check IMEI 490154203237518 before listing'));
  assert.ok(detectForbiddenFaqContent('Call Rahul at 9876543210'));
  assert.ok(detectForbiddenFaqContent('Seller Aadhaar 123456789012'));
  assert.ok(detectForbiddenFaqContent('Seller PAN ABCDE1234F'));
  assert.ok(detectForbiddenFaqContent('Share your OTP to confirm'));
  assert.ok(detectForbiddenFaqContent('This is an internal only document'));
  assert.ok(detectForbiddenFaqContent('Use API key sk-1234567890abcdef1234'));
});

test('FAQ engine: syncs 12 FAQs to Pinecone faqs namespace, handles add/edit/delete, and blocks PII', async () => {
  const { pc, upserts, deletes, queries } = createMockPinecone();
  const embedFn = async (texts: string[]) => texts.map(() => new Array(768).fill(0.05));

  const engine = createFaqEngine({ pc, embedFn, indexName: 'getsetmobiles-gemini' });
  assert.equal(engine.listFaqs().length, 12);

  // 1. Sync all 12 approved FAQs
  const syncRes = await engine.syncAllToPinecone();
  assert.equal(syncRes.count, 12);
  assert.equal(syncRes.namespace, FAQ_PINECONE_NAMESPACE);
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].namespace, 'faqs');
  assert.equal(upserts[0].records.length, 12);
  assert.ok(upserts[0].records.every((r) => r.id.startsWith('faq-') && r.metadata['approved'] === true && r.metadata['docType'] === 'approved_faq' && r.metadata['embeddingProvider'] === 'gemini' && r.metadata['embeddingDim'] === 768));

  // 2. Reject FAQ containing customer email / PII before saving or calling Pinecone
  const upsertsBefore = upserts.length;
  await assert.rejects(
    () =>
      engine.createFaq({
        question: 'Where is customer john@example.com invoice?',
        answer: 'Internal customer record only.',
        category: 'General',
      }),
    (err: unknown) => err instanceof FaqServiceError && err.statusCode === 400 && err.code === 'forbidden_content',
  );
  assert.equal(upserts.length, upsertsBefore);

  // 3. Create valid approved FAQ -> upserts vector into `faqs` namespace
  const created = await engine.createFaq({
    question: 'Do you sell phones across India?',
    answer: 'Yes, delivery takes 2 to 3 days in applicable areas.',
    category: 'Orders & Delivery',
  });
  assert.equal(created.pineconeSynced, true);
  assert.equal(engine.listFaqs().length, 13);
  assert.equal(upserts[upserts.length - 1].records[0].id, `faq-${created.faq.id}`);

  // 4. Update FAQ -> re-embeds and upserts same vector ID
  const updated = await engine.updateFaq(created.faq.id, {
    question: 'Where does GetSetMobiles deliver?',
    answer: 'Delivery takes 2 to 3 days in applicable areas.',
    category: 'Orders & Delivery',
  });
  assert.equal(updated.pineconeSynced, true);
  assert.equal(upserts[upserts.length - 1].records[0].id, `faq-${created.faq.id}`);
  assert.equal(upserts[upserts.length - 1].records[0].metadata['question'], 'Where does GetSetMobiles deliver?');

  // 5. Semantic search queries `faqs` namespace with approved=true filter
  const matches = await engine.searchFaqs('cancel reservation refund', 3);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'cancel-reservation');
  assert.equal(queries[0].namespace, 'faqs');

  // 6. Delete FAQ -> deletes vector from Pinecone
  const deleted = await engine.deleteFaq(created.faq.id);
  assert.equal(deleted.pineconeDeleted, true);
  assert.equal(engine.listFaqs().length, 12);
  assert.deepEqual(deletes[0], { namespace: 'faqs', id: `faq-${created.faq.id}` });
});

test('Mobii uses only Pinecone-retrieved FAQ results when searchFaqs is configured', async () => {
  const sys = buildMobiiSystemInstruction(
    [],
    undefined,
    [{ id: 'cancel-reservation', question: 'Can I cancel my reservation?', answer: 'Yes, within 24 hours. 30% (Rs 150) is deducted and Rs 350 is refunded.' }],
    { faqSearchStatus: 'matched' },
  );
  assert.match(sys, /TOP MATCHING APPROVED FAQs/i);
  assert.match(sys, /Rs 150/);
  assert.doesNotMatch(sys, /2 to 3 days in applicable areas/);
  assert.match(sys, /Refund when a reservation expires/);
  assert.match(sys, /NOT DECIDED/i);

  let capturedInstructions = '';
  const mobii = createMobiiEngine({
    getListings: () => [],
    getApprovedFaqs: () => [...INITIAL_APPROVED_FAQS],
    searchFaqs: async () => [
      { id: 'delivery-time', question: 'How long does delivery take?', answer: '2 to 3 days in applicable areas.', score: 0.88 },
    ],
    client: {
      interactions: {
        create: async (params) => {
          capturedInstructions = String(params.system_instruction ?? '');
          return {
            output_text: JSON.stringify({
              reply: 'Delivery takes 2 to 3 days in applicable areas.',
              unknown: false,
              suggestSupport: false,
              requiresConfirmation: false,
              suggestedAction: 'none',
            }),
          };
        },
      },
    },
  });

  const res = await mobii.ask({ callerKey: 'faq-test-user', message: 'How long for delivery?' });
  assert.equal(res.unknown, false);
  assert.equal(res.searchStatus, 'matched');
  assert.equal(res.faqMatchesCount, 1);
  assert.match(capturedInstructions, /2 to 3 days in applicable areas/);
  assert.match(capturedInstructions, /TOP MATCHING APPROVED FAQs/);
  assert.doesNotMatch(capturedInstructions, /30% \(Rs 150\) is deducted/);

  // Keyword fallback matches approved FAQs cleanly when Gemini is unavailable
  const kwMatches = findKeywordMatchingFaqs('cancel reservation refund', INITIAL_APPROVED_FAQS, 3);
  assert.ok(kwMatches.length >= 1);
  assert.equal(kwMatches[0].id, 'cancel-reservation');
});
