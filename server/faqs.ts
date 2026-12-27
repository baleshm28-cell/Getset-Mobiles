import { randomUUID } from 'node:crypto';
import type { Pinecone } from '@pinecone-database/pinecone';
import {
  createGeminiEmbedding,
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_DIMENSION,
} from './geminiService.ts';
import {
  DEFAULT_PINECONE_INDEX_NAME,
  ensurePineconeIndex,
  getPineconeClient,
  waitForPineconeIndexReady,
} from './pineconeService.ts';

export const FAQ_PINECONE_NAMESPACE = 'faqs';
export const FAQ_VECTOR_PREFIX = 'faq-';
export const FAQ_MAX_QUESTION_LEN = 240;
export const FAQ_MAX_ANSWER_LEN = 1200;
export const FAQ_MAX_CATEGORY_LEN = 60;

export interface ApprovedFaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  approved: true;
  updatedAt: number;
  pineconeSynced: boolean;
  lastSyncedAt: number | null;
  lastSyncError: string | null;
}

export interface FaqSeedItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

/**
 * Approved FAQs provided by the GetSetMobiles team.
 * Do NOT add undecided policy items here.
 */
export const INITIAL_APPROVED_FAQS: ReadonlyArray<FaqSeedItem> = [
  {
    id: 'what-is-gsm',
    category: 'General',
    question: 'What is GetSetMobiles?',
    answer: 'An app to buy and sell second-hand phones in India.',
  },
  {
    id: 'how-to-buy',
    category: 'Buying',
    question: 'How do I buy a phone?',
    answer: 'Search or filter phones, open the details, choose Buy now and pay by UPI or card.',
  },
  {
    id: 'how-to-reserve',
    category: 'Reservations',
    question: 'How do I reserve a phone?',
    answer: 'Pay Rs 500 and enter your name, mobile number and address. You get a bill with the shop details.',
  },
  {
    id: 'reservation-validity',
    category: 'Reservations',
    question: 'How long is a reservation valid?',
    answer: '24 hours from successful payment. A countdown timer shows the time left. The phone is locked for you during this time.',
  },
  {
    id: 'cancel-reservation',
    category: 'Reservations',
    question: 'Can I cancel my reservation?',
    answer: 'Yes, within 24 hours. 30% (Rs 150) is deducted and Rs 350 is refunded.',
  },
  {
    id: 'track-reservation',
    category: 'Reservations',
    question: 'Can I track my reservation?',
    answer: 'No delivery tracking for reservations. Tracking is only for fully ordered phones.',
  },
  {
    id: 'track-order',
    category: 'Orders & Delivery',
    question: 'How do I track my order?',
    answer: 'Open My orders. The stages are Confirmed, Shipped, Out for delivery and Delivered.',
  },
  {
    id: 'delivery-time',
    category: 'Orders & Delivery',
    question: 'How long does delivery take?',
    answer: '2 to 3 days in applicable areas.',
  },
  {
    id: 'return-phone',
    category: 'Returns',
    question: 'Can I return a phone?',
    answer: 'You can request a return within 24 hours.',
  },
  {
    id: 'how-to-sell',
    category: 'Selling',
    question: 'How do I sell my phone?',
    answer: 'Open Sell, add details and photos, see the estimated price and submit. The price is negotiable.',
  },
  {
    id: 'sell-requirements',
    category: 'Selling',
    question: 'What is needed to sell a phone?',
    answer: 'IMEI number, original purchase bill, identity proof and physical inspection. The phone is listed only after it passes the checks.',
  },
  {
    id: 'get-support',
    category: 'Support',
    question: 'How can I get support?',
    answer: 'Use Support in the app, available 24x7.',
  },
];

/**
 * Explicitly undecided business policies.
 * Never indexed into Pinecone and never guessed by Mobii.
 */
export const NOT_DECIDED_FAQ_TOPICS: ReadonlyArray<string> = [
  'Refund when a reservation expires',
  'Refund processing time',
  'Return conditions',
  'Shop address',
  'How and when sellers are paid',
];

export class FaqServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function sanitizeFaqId(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned;
}

/**
 * Guards against indexing customer data, personal identifiers, secrets, or internal documents.
 * Throws FaqServiceError(400) if sensitive or private content is detected.
 */
export function detectForbiddenFaqContent(text: string): string | null {
  const normalized = String(text ?? '');
  if (!normalized) return null;

  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(normalized)) {
    return 'email address (customer data cannot be indexed)';
  }
  if (/\b\d{15}\b/.test(normalized)) {
    return '15-digit IMEI number (device identifiers cannot be indexed)';
  }
  if (/\b\d{12}\b/.test(normalized)) {
    return '12-digit number resembling an Aadhaar ID (personal IDs cannot be indexed)';
  }
  if (/\b[A-Z]{5}\d{4}[A-Z]\b/.test(normalized)) {
    return 'PAN-like identifier (personal IDs cannot be indexed)';
  }
  if (/\b[6-9]\d{9}\b/.test(normalized)) {
    return '10-digit mobile number (customer contact data cannot be indexed)';
  }
  const digitsOnly = normalized.replace(/[\s-]/g, '');
  if (/(?<!\d)\d{13,19}(?!\d)/.test(digitsOnly)) {
    return 'card-like number (payment data cannot be indexed)';
  }
  if (/\b(?:otp|cvv|cvc|api[_ -]?key|secret[_ -]?key|password|internal\s+only|confidential|customer\s+record)\b/i.test(normalized)) {
    return 'secret, credential, or internal-only reference (cannot be indexed)';
  }
  if (/^\s*(?:sk-|pcsk_)/i.test(normalized) || /\b(?:sk-[A-Za-z0-9_-]{16,}|pcsk_[A-Za-z0-9_-]{16,})\b/.test(normalized)) {
    return 'API key token (secrets cannot be indexed)';
  }
  return null;
}

export function validateFaqInput(input: {
  question?: unknown;
  answer?: unknown;
  category?: unknown;
}): { question: string; answer: string; category: string } {
  const question = String(input.question ?? '').replace(/\s+/g, ' ').trim();
  const answer = String(input.answer ?? '').trim();
  const category = String(input.category ?? 'General').replace(/\s+/g, ' ').trim() || 'General';

  if (question.length < 5 || question.length > FAQ_MAX_QUESTION_LEN) {
    throw new FaqServiceError(
      400,
      'invalid_question',
      `Question must be between 5 and ${FAQ_MAX_QUESTION_LEN} characters.`,
    );
  }
  if (answer.length < 5 || answer.length > FAQ_MAX_ANSWER_LEN) {
    throw new FaqServiceError(
      400,
      'invalid_answer',
      `Answer must be between 5 and ${FAQ_MAX_ANSWER_LEN} characters.`,
    );
  }
  if (category.length > FAQ_MAX_CATEGORY_LEN) {
    throw new FaqServiceError(
      400,
      'invalid_category',
      `Category must be ${FAQ_MAX_CATEGORY_LEN} characters or fewer.`,
    );
  }

  const forbiddenQ = detectForbiddenFaqContent(question);
  if (forbiddenQ) {
    throw new FaqServiceError(
      400,
      'forbidden_content',
      `Blocked from saving/indexing FAQ: question appears to contain a ${forbiddenQ}.`,
    );
  }
  const forbiddenA = detectForbiddenFaqContent(answer);
  if (forbiddenA) {
    throw new FaqServiceError(
      400,
      'forbidden_content',
      `Blocked from saving/indexing FAQ: answer appears to contain a ${forbiddenA}.`,
    );
  }
  const forbiddenC = detectForbiddenFaqContent(category);
  if (forbiddenC) {
    throw new FaqServiceError(
      400,
      'forbidden_content',
      `Blocked from saving/indexing FAQ: category appears to contain a ${forbiddenC}.`,
    );
  }

  return { question, answer, category };
}

export function formatFaqForEmbedding(faq: { question: string; answer: string; category?: string }): string {
  const parts = [
    'GetSetMobiles Approved Help FAQ',
    faq.category ? `Category: ${faq.category}` : '',
    `Question: ${faq.question}`,
    `Answer: ${faq.answer}`,
  ];
  return parts.filter(Boolean).join('\n');
}

export interface FaqVectorOptions {
  pc?: Pinecone | null;
  embedFn?: (texts: string[]) => Promise<number[][]>;
  indexName?: string;
}

export interface FaqMatch {
  id: string;
  question: string;
  answer: string;
  category: string;
  score: number;
}

export async function syncFaqsToPinecone(
  faqs: ApprovedFaqItem[],
  options?: FaqVectorOptions,
): Promise<{ count: number; indexName: string; namespace: string; created: boolean }> {
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const client = options?.pc !== undefined ? options.pc : getPineconeClient();
  if (!client) {
    throw new Error('PINECONE_API_KEY is not configured in server secrets.');
  }

  const approvedFaqs = faqs.filter((f) => f.approved === true);
  if (approvedFaqs.length === 0) {
    return { count: 0, indexName, namespace: FAQ_PINECONE_NAMESPACE, created: false };
  }

  for (const faq of approvedFaqs) {
    const issue =
      detectForbiddenFaqContent(faq.question) ||
      detectForbiddenFaqContent(faq.answer) ||
      detectForbiddenFaqContent(faq.category);
    if (issue) {
      throw new FaqServiceError(
        400,
        'forbidden_content',
        `Refused to index FAQ "${faq.id}": detected ${issue}.`,
      );
    }
  }

  const ensured = await ensurePineconeIndex(client, indexName);
  if (!ensured.ready && typeof (client as { describeIndex?: unknown }).describeIndex === 'function') {
    await waitForPineconeIndexReady(client, indexName);
  }
  const ns = client.index(indexName).namespace(FAQ_PINECONE_NAMESPACE);

  const texts = approvedFaqs.map((f) => formatFaqForEmbedding(f));
  const embeddings = options?.embedFn
    ? await options.embedFn(texts)
    : await createGeminiEmbedding(texts);

  const records = approvedFaqs.map((faq, idx) => {
    const vec = embeddings[idx];
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Unexpected embedding size for FAQ "${faq.id}": expected ${EMBEDDING_DIMENSION}, got ${vec?.length ?? 'none'}.`,
      );
    }
    return {
      id: `${FAQ_VECTOR_PREFIX}${faq.id}`,
      values: vec,
      metadata: {
        faqId: faq.id,
        question: faq.question,
        answer: faq.answer,
        category: faq.category,
        approved: true,
        docType: 'approved_faq',
        embeddingProvider: 'gemini',
        embeddingModel: DEFAULT_EMBEDDING_MODEL,
        embeddingDim: EMBEDDING_DIMENSION,
        updatedAt: faq.updatedAt,
      },
    };
  });

  for (let i = 0; i < records.length; i += 50) {
    await ns.upsert({ records: records.slice(i, i + 50) });
  }

  return {
    count: records.length,
    indexName,
    namespace: FAQ_PINECONE_NAMESPACE,
    created: ensured.created,
  };
}

export async function deleteFaqFromPinecone(
  faqId: string,
  options?: { pc?: Pinecone | null; indexName?: string },
): Promise<{ deleted: boolean; indexName: string; namespace: string }> {
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const client = options?.pc !== undefined ? options.pc : getPineconeClient();
  if (!client) {
    throw new Error('PINECONE_API_KEY is not configured in server secrets.');
  }

  const ns = client.index(indexName).namespace(FAQ_PINECONE_NAMESPACE);
  await ns.deleteOne({ id: `${FAQ_VECTOR_PREFIX}${faqId}` });
  return { deleted: true, indexName, namespace: FAQ_PINECONE_NAMESPACE };
}

export async function querySimilarFaqs(
  query: string,
  topK = 5,
  options?: FaqVectorOptions,
): Promise<FaqMatch[]> {
  const cleanQuery = String(query ?? '').trim();
  if (!cleanQuery) return [];
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const client = options?.pc !== undefined ? options.pc : getPineconeClient();
  if (!client) return [];

  const [vector] = options?.embedFn
    ? await options.embedFn([cleanQuery])
    : await createGeminiEmbedding(cleanQuery);
  if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSION) return [];

  const ns = client.index(indexName).namespace(FAQ_PINECONE_NAMESPACE);
  const res = await ns.query({
    vector,
    topK,
    includeMetadata: true,
    filter: {
      approved: { $eq: true },
      docType: { $eq: 'approved_faq' },
    },
  });

  return (res.matches ?? [])
    .filter((m) => m.metadata && typeof m.metadata['question'] === 'string' && typeof m.metadata['answer'] === 'string')
    .map((m) => ({
      id: String(m.metadata!['faqId'] ?? m.id.replace(FAQ_VECTOR_PREFIX, '')),
      question: String(m.metadata!['question']),
      answer: String(m.metadata!['answer']),
      category: String(m.metadata!['category'] ?? 'General'),
      score: typeof m.score === 'number' ? m.score : 0,
    }));
}

export interface FaqEngineOptions {
  initialFaqs?: FaqSeedItem[];
  pc?: Pinecone | null;
  embedFn?: (texts: string[]) => Promise<number[][]>;
  indexName?: string;
  nowFn?: () => number;
  disableAutoVectorSync?: boolean;
}

export function createFaqEngine(options?: FaqEngineOptions) {
  const nowFn = options?.nowFn ?? Date.now;
  const items = new Map<string, ApprovedFaqItem>();

  const seeds = options?.initialFaqs ?? INITIAL_APPROVED_FAQS;
  const seededAt = nowFn();
  for (const seed of seeds) {
    items.set(seed.id, {
      id: seed.id,
      question: seed.question,
      answer: seed.answer,
      category: seed.category,
      approved: true,
      updatedAt: seededAt,
      pineconeSynced: false,
      lastSyncedAt: null,
      lastSyncError: null,
    });
  }

  function listFaqs(): ApprovedFaqItem[] {
    return Array.from(items.values()).sort((a, b) => a.category.localeCompare(b.category) || a.question.localeCompare(b.question));
  }

  function getFaqById(id: string): ApprovedFaqItem | null {
    return items.get(id) ?? null;
  }

  function buildVectorOpts(): FaqVectorOptions {
    return {
      ...(options?.pc !== undefined ? { pc: options.pc } : {}),
      ...(options?.embedFn ? { embedFn: options.embedFn } : {}),
      ...(options?.indexName ? { indexName: options.indexName } : {}),
    };
  }

  async function syncSingleToPinecone(faq: ApprovedFaqItem): Promise<ApprovedFaqItem> {
    if (options?.disableAutoVectorSync) {
      return faq;
    }
    try {
      await syncFaqsToPinecone([faq], buildVectorOpts());
      const updated: ApprovedFaqItem = {
        ...faq,
        pineconeSynced: true,
        lastSyncedAt: nowFn(),
        lastSyncError: null,
      };
      items.set(updated.id, updated);
      return updated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync FAQ to Pinecone.';
      const updated: ApprovedFaqItem = {
        ...faq,
        pineconeSynced: false,
        lastSyncError: msg,
      };
      items.set(updated.id, updated);
      return updated;
    }
  }

  async function createFaq(input: {
    id?: unknown;
    question?: unknown;
    answer?: unknown;
    category?: unknown;
  }): Promise<{ faq: ApprovedFaqItem; pineconeSynced: boolean; pineconeError: string | null }> {
    const validated = validateFaqInput(input);
    const requestedId = typeof input.id === 'string' && input.id.trim() ? sanitizeFaqId(input.id) : '';
    const baseId = requestedId || sanitizeFaqId(validated.question.slice(0, 32)) || `faq-${randomUUID().slice(0, 8)}`;
    let finalId = baseId;
    if (items.has(finalId)) {
      finalId = `${baseId.slice(0, 55)}-${randomUUID().slice(0, 6)}`;
    }

    const faq: ApprovedFaqItem = {
      id: finalId,
      question: validated.question,
      answer: validated.answer,
      category: validated.category,
      approved: true,
      updatedAt: nowFn(),
      pineconeSynced: false,
      lastSyncedAt: null,
      lastSyncError: null,
    };
    items.set(faq.id, faq);

    const synced = await syncSingleToPinecone(faq);
    return {
      faq: synced,
      pineconeSynced: synced.pineconeSynced,
      pineconeError: synced.lastSyncError,
    };
  }

  async function updateFaq(
    rawId: string,
    input: { question?: unknown; answer?: unknown; category?: unknown },
  ): Promise<{ faq: ApprovedFaqItem; pineconeSynced: boolean; pineconeError: string | null }> {
    const id = sanitizeFaqId(rawId);
    const existing = items.get(id);
    if (!existing) {
      throw new FaqServiceError(404, 'faq_not_found', `FAQ "${rawId}" was not found.`);
    }

    const validated = validateFaqInput({
      question: input.question ?? existing.question,
      answer: input.answer ?? existing.answer,
      category: input.category ?? existing.category,
    });

    const updated: ApprovedFaqItem = {
      ...existing,
      question: validated.question,
      answer: validated.answer,
      category: validated.category,
      updatedAt: nowFn(),
      pineconeSynced: false,
      lastSyncError: null,
    };
    items.set(id, updated);

    const synced = await syncSingleToPinecone(updated);
    return {
      faq: synced,
      pineconeSynced: synced.pineconeSynced,
      pineconeError: synced.lastSyncError,
    };
  }

  async function deleteFaq(
    rawId: string,
  ): Promise<{ deletedId: string; pineconeDeleted: boolean; pineconeError: string | null }> {
    const id = sanitizeFaqId(rawId);
    if (!items.has(id)) {
      throw new FaqServiceError(404, 'faq_not_found', `FAQ "${rawId}" was not found.`);
    }
    items.delete(id);

    if (options?.disableAutoVectorSync) {
      return { deletedId: id, pineconeDeleted: false, pineconeError: null };
    }

    try {
      await deleteFaqFromPinecone(id, {
        ...(options?.pc !== undefined ? { pc: options.pc } : {}),
        ...(options?.indexName ? { indexName: options.indexName } : {}),
      });
      return { deletedId: id, pineconeDeleted: true, pineconeError: null };
    } catch (err) {
      return {
        deletedId: id,
        pineconeDeleted: false,
        pineconeError: err instanceof Error ? err.message : 'Failed to remove FAQ vector from Pinecone.',
      };
    }
  }

  async function syncAllToPinecone(): Promise<{
    count: number;
    indexName: string;
    namespace: string;
    created: boolean;
    syncedAt: number;
  }> {
    const all = listFaqs();
    try {
      const res = await syncFaqsToPinecone(all, buildVectorOpts());
      const syncedAt = nowFn();
      for (const faq of all) {
        items.set(faq.id, {
          ...faq,
          pineconeSynced: true,
          lastSyncedAt: syncedAt,
          lastSyncError: null,
        });
      }
      return { ...res, syncedAt };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pinecone sync failed.';
      for (const faq of all) {
        items.set(faq.id, {
          ...faq,
          pineconeSynced: false,
          lastSyncError: msg,
        });
      }
      throw err;
    }
  }

  /**
   * Hydrates server FAQ store from a trusted admin snapshot (e.g., Firestore sync)
   * without introducing any unvalidated/PII data.
   */
  function replaceFromSnapshot(snapshot: Array<{ id: string; question: string; answer: string; category?: string; updatedAt?: number }>): ApprovedFaqItem[] {
    if (!Array.isArray(snapshot) || snapshot.length === 0) return listFaqs();
    const nextMap = new Map<string, ApprovedFaqItem>();
    for (const row of snapshot) {
      const id = sanitizeFaqId(row.id);
      if (!id) continue;
      const validated = validateFaqInput(row);
      const prev = items.get(id);
      nextMap.set(id, {
        id,
        question: validated.question,
        answer: validated.answer,
        category: validated.category,
        approved: true,
        updatedAt: typeof row.updatedAt === 'number' && Number.isFinite(row.updatedAt) ? row.updatedAt : nowFn(),
        pineconeSynced: prev ? prev.question === validated.question && prev.answer === validated.answer && prev.pineconeSynced : false,
        lastSyncedAt: prev?.lastSyncedAt ?? null,
        lastSyncError: prev?.lastSyncError ?? null,
      });
    }
    if (nextMap.size > 0) {
      items.clear();
      for (const [k, v] of nextMap) items.set(k, v);
    }
    return listFaqs();
  }

  async function searchFaqs(query: string, topK = 5): Promise<FaqMatch[]> {
    const matches = await querySimilarFaqs(query, topK, buildVectorOpts());
    return matches.length > 0 ? matches : [];
  }

  return {
    listFaqs,
    getFaqById,
    createFaq,
    updateFaq,
    deleteFaq,
    syncAllToPinecone,
    replaceFromSnapshot,
    searchFaqs,
    notDecidedTopics: NOT_DECIDED_FAQ_TOPICS,
  };
}

const FAQ_STOP_WORDS = new Set([
  'the', 'is', 'a', 'an', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from',
  'how', 'what', 'when', 'where', 'can', 'do', 'does', 'my', 'i', 'me', 'you', 'your',
  'are', 'be', 'it', 'this', 'that', 'and', 'or', 'if', 'about', 'please', 'tell',
]);

/**
 * Simple keyword matcher strictly over approved public FAQs.
 * Used ONLY as a fallback when Gemini is temporarily unavailable.
 */
export function findKeywordMatchingFaqs(
  query: string,
  approvedFaqs: ReadonlyArray<{ id: string; question: string; answer: string; category?: string }>,
  limit = 3,
): Array<{ id: string; question: string; answer: string; category?: string }> {
  const tokens = String(query ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s₹]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !FAQ_STOP_WORDS.has(t));
  if (tokens.length === 0) return [];

  const scored = approvedFaqs
    .map((faq) => {
      const qText = faq.question.toLowerCase();
      const aText = faq.answer.toLowerCase();
      const cText = (faq.category ?? '').toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (qText.includes(token)) score += 3;
        if (cText.includes(token)) score += 2;
        if (aText.includes(token)) score += 1;
      }
      return { faq, score };
    })
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((item) => ({
    id: item.faq.id,
    question: item.faq.question,
    answer: item.faq.answer,
    ...(item.faq.category ? { category: item.faq.category } : {}),
  }));
}
