import { Pinecone } from '@pinecone-database/pinecone';
import { createGeminiEmbedding, EMBEDDING_DIMENSION } from './geminiService.ts';

const FALLBACK_PINECONE_INDEX_NAME = 'getsetmobiles-gemini';
const PINECONE_INDEX_NAME_RE = /^[a-z0-9][a-z0-9-]{0,44}$/;
const PINECONE_REGION_RE = /^[a-z0-9-]{2,32}$/;
const SECRET_LIKE_INDEX_PREFIX_RE = /^(pcsk_|sk-|aq\.|aiza|ghp_)/i;
const ALLOWED_PINECONE_CLOUDS = new Set<'aws' | 'gcp' | 'azure'>(['aws', 'gcp', 'azure']);

export function isValidPineconeIndexName(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    !SECRET_LIKE_INDEX_PREFIX_RE.test(trimmed) &&
    PINECONE_INDEX_NAME_RE.test(trimmed)
  );
}

export function resolveSafePineconeIndexName(raw?: string, warn = true): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return FALLBACK_PINECONE_INDEX_NAME;
  if (isValidPineconeIndexName(trimmed)) return trimmed;
  if (warn) {
    console.warn(
      `PINECONE_INDEX_NAME contains an invalid index name; falling back to "${FALLBACK_PINECONE_INDEX_NAME}".`,
    );
  }
  return FALLBACK_PINECONE_INDEX_NAME;
}

function resolveSafePineconeCloud(raw?: string): 'aws' | 'gcp' | 'azure' {
  const trimmed = (raw ?? '').trim().toLowerCase() as 'aws' | 'gcp' | 'azure';
  return ALLOWED_PINECONE_CLOUDS.has(trimmed) ? trimmed : 'aws';
}

function resolveSafePineconeRegion(raw?: string): string {
  const trimmed = (raw ?? '').trim().toLowerCase();
  return PINECONE_REGION_RE.test(trimmed) ? trimmed : 'us-east-1';
}

/** Returns ONLY names of misconfigured Pinecone config env vars — never their values. */
export function getPineconeConfigWarnings(env: NodeJS.ProcessEnv = process.env): string[] {
  const warnings: string[] = [];
  const rawIndex = env.PINECONE_INDEX_NAME?.trim();
  if (rawIndex && !isValidPineconeIndexName(rawIndex)) {
    warnings.push('PINECONE_INDEX_NAME');
  }
  const rawCloud = env.PINECONE_CLOUD?.trim().toLowerCase() as 'aws' | 'gcp' | 'azure' | undefined;
  if (rawCloud && !ALLOWED_PINECONE_CLOUDS.has(rawCloud)) {
    warnings.push('PINECONE_CLOUD');
  }
  const rawRegion = env.PINECONE_REGION?.trim().toLowerCase();
  if (rawRegion && !PINECONE_REGION_RE.test(rawRegion)) {
    warnings.push('PINECONE_REGION');
  }
  return warnings;
}

// Brand-new Pinecone index name matching 768-dim Gemini embeddings so OpenAI (1536) and Gemini (768) vectors never mix
export const DEFAULT_PINECONE_INDEX_NAME = resolveSafePineconeIndexName(
  process.env.PINECONE_INDEX_NAME,
);
export const PINECONE_DIMENSION = EMBEDDING_DIMENSION; // 768 dimensions matching gemini-embedding-2
export const PINECONE_METRIC = 'cosine' as const;
export const PINECONE_CLOUD = resolveSafePineconeCloud(process.env.PINECONE_CLOUD);
export const PINECONE_REGION = resolveSafePineconeRegion(process.env.PINECONE_REGION);

export interface PineconeConnectionStatus {
  ok: boolean;
  configured: boolean;
  indexName: string;
  dimension: number;
  actualDimension?: number;
  metric: string;
  indexCreated?: boolean;
  indexReady: boolean;
  vectorCount?: number;
  error: string | null;
  latencyMs?: number;
}

export function getPineconeClient(apiKey?: string): Pinecone | null {
  const key = (apiKey ?? process.env.PINECONE_API_KEY ?? '').trim();
  if (!key) return null;
  return new Pinecone({ apiKey: key });
}

/**
 * Ensures the Pinecone index exists with exact dimension matching Gemini embeddings (768).
 * Throws a clear error if an existing index has a different dimension (e.g. an old 1536-dim OpenAI index).
 */
export async function ensurePineconeIndex(
  pc?: Pinecone | null,
  indexName = DEFAULT_PINECONE_INDEX_NAME,
): Promise<{ created: boolean; ready: boolean; indexName: string; dimension: number }> {
  const client = pc ?? getPineconeClient();
  if (!client) {
    throw new Error('PINECONE_API_KEY is not configured in server secrets.');
  }

  const indexList = await client.listIndexes();
  const existing = indexList.indexes?.find((idx) => idx.name === indexName);

  if (existing) {
    const existingDim =
      typeof existing.dimension === 'number'
        ? existing.dimension
        : (await client.describeIndex(indexName)).dimension;

    if (typeof existingDim === 'number' && existingDim !== PINECONE_DIMENSION) {
      throw new Error(
        `Pinecone index "${indexName}" has dimension ${existingDim}, which does not match Gemini embedding size (${PINECONE_DIMENSION}). Never mix OpenAI and Gemini embeddings — use a new index name (default: getsetmobiles-gemini).`,
      );
    }

    return {
      created: false,
      ready: existing.status?.ready ?? true,
      indexName,
      dimension: existingDim ?? PINECONE_DIMENSION,
    };
  }

  // Create serverless index with exact dimension matching gemini-embedding-2 (768)
  await client.createIndex({
    name: indexName,
    dimension: PINECONE_DIMENSION,
    metric: PINECONE_METRIC,
    spec: {
      serverless: {
        cloud: PINECONE_CLOUD,
        region: PINECONE_REGION,
      },
    },
  });

  return {
    created: true,
    ready: false, // Serverless index finishes initializing within ~10-30s
    indexName,
    dimension: PINECONE_DIMENSION,
  };
}

/**
 * Polls Pinecone briefly until a newly created serverless index reports ready.
 */
export async function waitForPineconeIndexReady(
  pc: Pinecone,
  indexName: string,
  options?: { maxWaitMs?: number; pollMs?: number },
): Promise<boolean> {
  const maxWaitMs = options?.maxWaitMs ?? 45_000;
  const pollMs = options?.pollMs ?? 3_000;
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    try {
      const desc = await pc.describeIndex(indexName);
      if (desc.status?.ready) return true;
    } catch {
      // Keep polling briefly while control plane finishes provisioning
    }
  }
  return false;
}

/**
 * Tests Pinecone connection, ensures the 768-dim Gemini index exists (creating it if missing),
 * checks dimension match, and reads record count when ready. Never exposes API keys.
 */
export async function testPineconeConnection(options?: {
  apiKey?: string;
  client?: Pinecone | null;
  indexName?: string;
}): Promise<PineconeConnectionStatus> {
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const key = (options?.apiKey ?? process.env.PINECONE_API_KEY ?? '').trim();
  const client = options?.client !== undefined ? options.client : getPineconeClient(key);

  if (!client) {
    return {
      ok: false,
      configured: false,
      indexName,
      dimension: PINECONE_DIMENSION,
      metric: PINECONE_METRIC,
      indexReady: false,
      error:
        'PINECONE_API_KEY is not configured in server secrets. Add PINECONE_API_KEY in Settings → Secrets to enable Pinecone.',
    };
  }

  const start = Date.now();
  try {
    const ensured = await ensurePineconeIndex(client, indexName);
    let vectorCount: number | undefined;

    if (ensured.ready) {
      try {
        const stats = await client.index(indexName).describeIndexStats();
        vectorCount = typeof stats.totalRecordCount === 'number' ? stats.totalRecordCount : undefined;
      } catch {
        // Non-fatal if stats endpoint lags right after creation
      }
    }

    return {
      ok: true,
      configured: true,
      indexName,
      dimension: PINECONE_DIMENSION,
      actualDimension: ensured.dimension,
      metric: PINECONE_METRIC,
      indexCreated: ensured.created,
      indexReady: ensured.ready,
      ...(vectorCount !== undefined ? { vectorCount } : {}),
      error: null,
      latencyMs: Date.now() - start,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    let friendlyError = `Pinecone connection failed: ${message}`;
    if (/unauthorized|invalid api key|401|forbidden|403/i.test(message)) {
      friendlyError =
        'Pinecone rejected PINECONE_API_KEY (unauthorized). Check the key stored in server secrets.';
    } else if (/dimension/i.test(message)) {
      friendlyError = message;
    } else if (/quota|exceeded|limit|429/i.test(message)) {
      friendlyError =
        'Pinecone index quota or rate limit exceeded. Check your Pinecone project plan and limits.';
    }

    return {
      ok: false,
      configured: true,
      indexName,
      dimension: PINECONE_DIMENSION,
      metric: PINECONE_METRIC,
      indexReady: false,
      error: friendlyError,
      latencyMs: Date.now() - start,
    };
  }
}

export interface CatalogVectorRecord {
  id: number;
  name: string;
  brand: string;
  priceInr: number;
  condition: string;
  status: string;
  storageGb?: number | null;
  ramGb?: number | null;
  ageMonths?: number | null;
  description?: string;
}

/**
 * Upserts phone catalog listings into Pinecone using 768-dim Gemini embeddings
 * (uses @pinecone-database/pinecone v10 `{ records }` payload format).
 */
export async function syncCatalogToPinecone(
  phones: CatalogVectorRecord[],
  options?: {
    pc?: Pinecone | null;
    embedFn?: (texts: string[]) => Promise<number[][]>;
    indexName?: string;
  },
): Promise<{ count: number; indexName: string; created: boolean }> {
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const client = options?.pc !== undefined ? options.pc : getPineconeClient();
  if (!client) {
    throw new Error('PINECONE_API_KEY is not configured in server secrets.');
  }
  if (phones.length === 0) {
    return { count: 0, indexName, created: false };
  }

  const ensured = await ensurePineconeIndex(client, indexName);
  const index = client.index(indexName);

  const texts = phones.map((p) => {
    return [
      `${p.brand} ${p.name}`,
      `Second-hand smartphone in India`,
      `Price: INR ${p.priceInr}`,
      `Condition: ${p.condition}`,
      `Status: ${p.status}`,
      `Storage: ${p.storageGb ?? 'Not provided'} GB`,
      `RAM: ${p.ramGb ?? 'Not provided'} GB`,
      `Age: ${p.ageMonths ?? 'unknown'} months`,
      p.description || '',
    ]
      .filter(Boolean)
      .join('. ');
  });

  const embeddings = options?.embedFn
    ? await options.embedFn(texts)
    : await createGeminiEmbedding(texts);

  const records = phones.map((p, i) => ({
    id: `phone-${p.id}`,
    values: embeddings[i],
    metadata: {
      phoneId: p.id,
      name: p.name,
      brand: p.brand,
      priceInr: p.priceInr,
      condition: p.condition,
      status: p.status,
      storageGb: p.storageGb ?? 0,
      ramGb: p.ramGb ?? 0,
      embeddingProvider: 'gemini',
    },
  }));

  for (let i = 0; i < records.length; i += 50) {
    const chunk = records.slice(i, i + 50);
    await index.upsert({ records: chunk });
  }

  return { count: records.length, indexName, created: ensured.created };
}

/**
 * Vector similarity search in Pinecone using a natural-language query embedded with Gemini.
 */
export async function querySimilarPhones(
  query: string,
  topK = 6,
  options?: {
    pc?: Pinecone | null;
    embedFn?: (texts: string[]) => Promise<number[][]>;
    indexName?: string;
    availableOnly?: boolean;
  },
): Promise<Array<{ phoneId: number; score: number; name: string; brand: string; priceInr: number; status: string }>> {
  const indexName = options?.indexName || DEFAULT_PINECONE_INDEX_NAME;
  const client = options?.pc !== undefined ? options.pc : getPineconeClient();
  if (!client || !query.trim()) return [];

  const [vector] = options?.embedFn
    ? await options.embedFn([query.trim()])
    : await createGeminiEmbedding(query.trim());
  if (!vector || vector.length !== PINECONE_DIMENSION) return [];

  const index = client.index(indexName);
  const queryResponse = await index.query({
    vector,
    topK,
    includeMetadata: true,
    ...(options?.availableOnly ? { filter: { status: { $eq: 'Available' } } } : {}),
  });

  return (queryResponse.matches || [])
    .filter((m) => m.metadata && typeof m.metadata['phoneId'] === 'number')
    .map((m) => ({
      phoneId: Number(m.metadata!['phoneId']),
      score: m.score ?? 0,
      name: String(m.metadata!['name'] ?? ''),
      brand: String(m.metadata!['brand'] ?? ''),
      priceInr: Number(m.metadata!['priceInr'] ?? 0),
      status: String(m.metadata!['status'] ?? ''),
    }));
}
