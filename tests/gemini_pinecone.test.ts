import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pinecone } from '@pinecone-database/pinecone';
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_GEMINI_MODEL,
  EMBEDDING_DIMENSION,
  extractGeminiUrlCitations,
  getGeminiConfigWarnings,
  resolveConfiguredGeminiKey,
  resolveConfiguredGeminiKeys,
  resolveSafeEmbeddingModel,
  resolveSafeGeminiModel,
  testGeminiConnection,
  withGeminiRetry,
  type GeminiInteractionsLike,
} from '../server/geminiService.ts';
import {
  DEFAULT_PINECONE_INDEX_NAME,
  getPineconeConfigWarnings,
  PINECONE_DIMENSION,
  resolveSafePineconeIndexName,
  syncCatalogToPinecone,
  testPineconeConnection,
} from '../server/pineconeService.ts';

test('geminiService: retry max 2 times with increasing delay, URL citations, and connection checks', async () => {
  // 1. Retry temporary 429 rate limits at most 2 times with increasing delay (500 -> 1500)
  const delays: number[] = [];
  let attempts = 0;
  const retriedResult = await withGeminiRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        const err = new Error('429 RESOURCE_EXHAUSTED') as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      return 'recovered';
    },
    { maxRetries: 2, baseDelayMs: 500, sleepFn: async (ms) => { delays.push(ms); } },
  );
  assert.equal(retriedResult, 'recovered');
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [500, 1500]);

  // 2. Stops after 2 retries when 429 persists (3 total attempts)
  let persistentAttempts = 0;
  await assert.rejects(
    () =>
      withGeminiRetry(
        async () => {
          persistentAttempts += 1;
          const err = new Error('429 rate limit exceeded') as Error & { status?: number };
          err.status = 429;
          throw err;
        },
        { maxRetries: 2, baseDelayMs: 100, sleepFn: async () => {} },
      ),
    /429/,
  );
  assert.equal(persistentAttempts, 3);

  // 3. Does NOT retry 401 auth errors
  let authAttempts = 0;
  await assert.rejects(
    () =>
      withGeminiRetry(
        async () => {
          authAttempts += 1;
          const err = new Error('401 API_KEY_INVALID') as Error & { status?: number };
          err.status = 401;
          throw err;
        },
        { maxRetries: 2, baseDelayMs: 100, sleepFn: async () => {} },
      ),
    /401/,
  );
  assert.equal(authAttempts, 1);

  // 4. Extract URL citations from Gemini Interactions API `steps`
  const citations = extractGeminiUrlCitations([
    {
      type: 'model_output',
      content: [
        {
          type: 'text',
          annotations: [
            { type: 'url_citation', url: 'https://www.gsmarena.com/samsung_galaxy_s23.php', title: 'GSMArena' },
            { type: 'url_citation', url: 'javascript:alert(1)', title: 'Unsafe' },
            { type: 'url_citation', url: 'https://www.cashify.in/test', title: 'Cashify' },
            { type: 'url_citation', url: 'https://www.cashify.in/test', title: 'Duplicate' },
          ],
        },
      ],
    },
  ]);
  assert.equal(citations.length, 2);
  assert.equal(citations[0].url, 'https://www.gsmarena.com/samsung_galaxy_s23.php');
  assert.equal(citations[1].url, 'https://www.cashify.in/test');

  // 5. Missing API key returns clear message without throwing
  const missing = await testGeminiConnection({ apiKey: '', client: null });
  assert.equal(missing.ok, false);
  assert.equal(missing.configured, false);
  assert.match(missing.error ?? '', /GEMINI_API_KEY/i);

  // 6. Wrong embedding dimension fails loudly (e.g. 1536 instead of 768)
  const badDimClient: GeminiInteractionsLike = {
    models: {
      embedContent: async () => ({ embeddings: [{ values: new Array(1536).fill(0) }] }),
    },
    interactions: {
      create: async () => ({ output_text: 'READY' }),
    },
  };
  const badDim = await testGeminiConnection({ apiKey: 'test-key', client: badDimClient });
  assert.equal(badDim.ok, false);
  assert.match(badDim.error ?? '', /expected 768, got 1536/i);

  // 7. 401 unauthorized maps to clear error message
  const unauthClient: GeminiInteractionsLike = {
    models: {
      embedContent: async () => {
        const err = new Error('API key not valid') as Error & { status?: number };
        err.status = 401;
        throw err;
      },
    },
    interactions: { create: async () => ({ output_text: 'READY' }) },
  };
  const unauth = await testGeminiConnection({ apiKey: 'bad-key', client: unauthClient });
  assert.equal(unauth.ok, false);
  assert.match(unauth.error ?? '', /401|rejected|GEMINI_API_KEY/i);

  // 8. Valid embeddings (768) + Interactions API passes
  const goodClient: GeminiInteractionsLike = {
    models: {
      embedContent: async (params) => {
        assert.equal(params.model, DEFAULT_EMBEDDING_MODEL);
        assert.equal((params.config as { outputDimensionality?: number })?.outputDimensionality, EMBEDDING_DIMENSION);
        return { embeddings: [{ values: new Array(EMBEDDING_DIMENSION).fill(0.01) }] };
      },
    },
    interactions: {
      create: async (params) => {
        assert.equal(params.model, DEFAULT_GEMINI_MODEL);
        assert.equal(params.store, false);
        return { output_text: 'READY' };
      },
    },
  };
  const ok = await testGeminiConnection({ apiKey: 'valid-key', client: goodClient });
  assert.equal(ok.ok, true);
  assert.equal(ok.embeddingsOk, true);
  assert.equal(ok.interactionsOk, true);
  assert.equal(ok.error, null);
});

test('pineconeService: missing key, new 768-dim index creation, OpenAI 1536 mismatch rejection, and v10 { records } upsert', async () => {
  assert.equal(PINECONE_DIMENSION, 768);
  assert.equal(PINECONE_DIMENSION, EMBEDDING_DIMENSION);
  assert.equal(DEFAULT_PINECONE_INDEX_NAME, 'getsetmobiles-gemini');

  // 1. Missing key returns clear message
  const missing = await testPineconeConnection({ apiKey: '', client: null });
  assert.equal(missing.ok, false);
  assert.equal(missing.configured, false);
  assert.match(missing.error ?? '', /PINECONE_API_KEY/i);

  // 2. Creates missing serverless index matching 768 cosine dims
  let createdSpec: Record<string, unknown> | null = null;
  const createClient = {
    listIndexes: async () => ({ indexes: [] }),
    createIndex: async (params: Record<string, unknown>) => {
      createdSpec = params;
    },
  } as unknown as Pinecone;
  const createdRes = await testPineconeConnection({
    apiKey: 'pc-key',
    client: createClient,
    indexName: 'getsetmobiles-gemini',
  });
  assert.equal(createdRes.ok, true);
  assert.equal(createdRes.indexCreated, true);
  assert.equal(createdSpec?.['dimension'], 768);
  assert.equal(createdSpec?.['metric'], 'cosine');

  // 3. Rejects existing 1536-dim OpenAI index so embeddings are never mixed
  const mismatchClient = {
    listIndexes: async () => ({
      indexes: [{ name: 'old-openai-index', dimension: 1536, status: { ready: true } }],
    }),
  } as unknown as Pinecone;
  const mismatchRes = await testPineconeConnection({
    apiKey: 'pc-key',
    client: mismatchClient,
    indexName: 'old-openai-index',
  });
  assert.equal(mismatchRes.ok, false);
  assert.match(mismatchRes.error ?? '', /1536.*768|Never mix OpenAI and Gemini/i);

  // 4. Sync catalog uses Pinecone v10 `{ records }` upsert payload & tags Gemini provider
  let upsertPayload: unknown = null;
  const readyClient = {
    listIndexes: async () => ({
      indexes: [{ name: 'getsetmobiles-gemini', dimension: 768, status: { ready: true } }],
    }),
    index: () => ({
      describeIndexStats: async () => ({ totalRecordCount: 1 }),
      upsert: async (payload: unknown) => {
        upsertPayload = payload;
      },
    }),
  } as unknown as Pinecone;

  const readyRes = await testPineconeConnection({
    apiKey: 'pc-key',
    client: readyClient,
    indexName: 'getsetmobiles-gemini',
  });
  assert.equal(readyRes.ok, true);
  assert.equal(readyRes.indexReady, true);
  assert.equal(readyRes.vectorCount, 1);

  const syncRes = await syncCatalogToPinecone(
    [
      {
        id: 7,
        name: 'Galaxy S23',
        brand: 'Samsung',
        priceInr: 34000,
        condition: 'Very good',
        status: 'Available',
        storageGb: 128,
        ramGb: 8,
      },
    ],
    {
      pc: readyClient,
      indexName: 'getsetmobiles-gemini',
      embedFn: async () => [new Array(768).fill(0.02)],
    },
  );
  assert.equal(syncRes.count, 1);
  assert.ok(upsertPayload && typeof upsertPayload === 'object' && 'records' in upsertPayload);
  const recs = (upsertPayload as { records: Array<{ id: string; values: number[]; metadata: Record<string, unknown> }> }).records;
  assert.equal(recs.length, 1);
  assert.equal(recs[0].id, 'phone-7');
  assert.equal(recs[0].values.length, 768);
  assert.equal(recs[0].metadata.embeddingProvider, 'gemini');
});

test('config validation: rejects key-like strings in model/index env vars and falls back safely', () => {
  // Valid names pass through
  assert.equal(resolveSafeGeminiModel('gemini-3.5-flash-lite', false), 'gemini-3.5-flash-lite');
  assert.equal(resolveSafeEmbeddingModel('gemini-embedding-2', false), 'gemini-embedding-2');
  assert.equal(resolveSafePineconeIndexName('getsetmobiles-gemini', false), 'getsetmobiles-gemini');

  // Key-like or malformed values safely fall back without echoing the input
  assert.equal(resolveSafeGeminiModel('AIzaSyFakeExampleKeyValue123456', false), 'gemini-3.5-flash-lite');
  assert.equal(resolveSafeEmbeddingModel('AQ.FakeExampleTokenValue123456', false), 'gemini-embedding-2');
  assert.equal(resolveSafePineconeIndexName('pcsk_FakeExamplePineconeKey123', false), 'getsetmobiles-gemini');
  assert.equal(resolveSafePineconeIndexName('INVALID_INDEX_NAME!', false), 'getsetmobiles-gemini');

  // Warning helpers report ONLY variable names, never values
  const geminiWarnings = getGeminiConfigWarnings({
    GEMINI_MODEL: 'AIzaSyFakeExampleKeyValue123456',
    GEMINI_EMBEDDING_MODEL: 'AQ.FakeExampleTokenValue123456',
  });
  assert.deepEqual(geminiWarnings, ['GEMINI_MODEL', 'GEMINI_EMBEDDING_MODEL']);

  const pineconeWarnings = getPineconeConfigWarnings({
    PINECONE_INDEX_NAME: 'pcsk_FakeExamplePineconeKey123',
    PINECONE_CLOUD: 'not-a-cloud',
    PINECONE_REGION: 'bad region!',
  });
  assert.deepEqual(pineconeWarnings, ['PINECONE_INDEX_NAME', 'PINECONE_CLOUD', 'PINECONE_REGION']);

  // Valid env produces zero warnings
  assert.deepEqual(
    getGeminiConfigWarnings({
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_EMBEDDING_MODEL: 'gemini-embedding-2',
    }),
    [],
  );
  assert.deepEqual(
    getPineconeConfigWarnings({
      PINECONE_INDEX_NAME: 'getsetmobiles-gemini',
      PINECONE_CLOUD: 'aws',
      PINECONE_REGION: 'us-east-1',
    }),
    [],
  );
});

test('geminiService: resolves GEMINI_API_KEYS (single or comma-separated) and falls back to GEMINI_API_KEY', () => {
  const prevKeys = process.env.GEMINI_API_KEYS;
  const prevKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEYS = 'key-alpha, key-beta';
    process.env.GEMINI_API_KEY = 'legacy-key';
    assert.deepEqual(resolveConfiguredGeminiKeys(), ['key-alpha', 'key-beta']);
    const first = resolveConfiguredGeminiKey();
    const second = resolveConfiguredGeminiKey();
    assert.equal(first !== second, true);

    process.env.GEMINI_API_KEYS = 'single-secret-key';
    assert.deepEqual(resolveConfiguredGeminiKeys(), ['single-secret-key']);
    assert.equal(resolveConfiguredGeminiKey(), 'single-secret-key');

    delete process.env.GEMINI_API_KEYS;
    process.env.GEMINI_API_KEY = 'fallback-single-key';
    assert.deepEqual(resolveConfiguredGeminiKeys(), ['fallback-single-key']);
    assert.equal(resolveConfiguredGeminiKey(), 'fallback-single-key');
  } finally {
    if (prevKeys === undefined) delete process.env.GEMINI_API_KEYS;
    else process.env.GEMINI_API_KEYS = prevKeys;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});
