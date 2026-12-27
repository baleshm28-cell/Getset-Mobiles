import { GoogleGenAI } from '@google/genai';

const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_EMBEDDING_MODEL = 'gemini-embedding-2';

const GEMINI_MODEL_NAME_RE = /^(models\/)?gemini-[a-z0-9._-]+$/i;
const GEMINI_EMBEDDING_MODEL_NAME_RE = /^(models\/)?(gemini-embedding|text-embedding)-[a-z0-9._-]+$/i;
const SECRET_LIKE_PREFIX_RE = /^(AIza|AQ\.|sk-|pcsk_|ghp_|xoxb-)/i;

export function isValidGeminiModelName(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 64 &&
    !SECRET_LIKE_PREFIX_RE.test(trimmed) &&
    GEMINI_MODEL_NAME_RE.test(trimmed)
  );
}

export function isValidGeminiEmbeddingModelName(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 64 &&
    !SECRET_LIKE_PREFIX_RE.test(trimmed) &&
    GEMINI_EMBEDDING_MODEL_NAME_RE.test(trimmed)
  );
}

export function resolveSafeGeminiModel(raw?: string, warn = true): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return FALLBACK_GEMINI_MODEL;
  if (isValidGeminiModelName(trimmed)) return trimmed;
  if (warn) {
    console.warn(
      `GEMINI_MODEL contains an invalid model name; falling back to "${FALLBACK_GEMINI_MODEL}".`,
    );
  }
  return FALLBACK_GEMINI_MODEL;
}

export function resolveSafeEmbeddingModel(raw?: string, warn = true): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return FALLBACK_EMBEDDING_MODEL;
  if (isValidGeminiEmbeddingModelName(trimmed)) return trimmed;
  if (warn) {
    console.warn(
      `GEMINI_EMBEDDING_MODEL contains an invalid embedding model name; falling back to "${FALLBACK_EMBEDDING_MODEL}".`,
    );
  }
  return FALLBACK_EMBEDDING_MODEL;
}

/** Returns ONLY names of misconfigured Gemini config env vars — never their values. */
export function getGeminiConfigWarnings(env: NodeJS.ProcessEnv = process.env): string[] {
  const warnings: string[] = [];
  const rawModel = env.GEMINI_MODEL?.trim();
  if (rawModel && !isValidGeminiModelName(rawModel)) {
    warnings.push('GEMINI_MODEL');
  }
  const rawEmbed = env.GEMINI_EMBEDDING_MODEL?.trim();
  if (rawEmbed && !isValidGeminiEmbeddingModelName(rawEmbed)) {
    warnings.push('GEMINI_EMBEDDING_MODEL');
  }
  return warnings;
}

// Current low-cost / free-tier Gemini Flash Lite model from official @google/genai skill guidance
export const DEFAULT_GEMINI_MODEL = resolveSafeGeminiModel(process.env.GEMINI_MODEL);

// Current Gemini embedding model (uses explicit 768-dim output matching the new Pinecone index)
export const DEFAULT_EMBEDDING_MODEL = resolveSafeEmbeddingModel(process.env.GEMINI_EMBEDDING_MODEL);

export const EMBEDDING_DIMENSION = 768;

export interface GeminiInteractionsLike {
  interactions: {
    create: (params: Record<string, unknown>) => Promise<{
      output_text?: string;
      steps?: unknown[];
    }>;
  };
  models?: {
    embedContent: (params: Record<string, unknown>) => Promise<{
      embeddings?: Array<{ values?: number[] }>;
    }>;
  };
}

export interface GeminiConnectionStatus {
  ok: boolean;
  configured: boolean;
  model: string;
  embeddingModel: string;
  embeddingDimension: number;
  interactionsOk: boolean;
  embeddingsOk: boolean;
  error: string | null;
  latencyMs?: number;
}

export interface GeminiUrlCitation {
  url: string;
  title?: string;
}

let geminiKeyRotationIndex = 0;

export function resolveConfiguredGeminiKeys(apiKey?: string): string[] {
  const envRaw =
    process.env.GEMINI_API_KEYS?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    '';
  const raw = apiKey !== undefined ? apiKey : envRaw;
  return raw
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

export function resolveConfiguredGeminiKey(apiKey?: string): string {
  const keys = resolveConfiguredGeminiKeys(apiKey);
  if (keys.length === 0) return '';
  if (keys.length === 1) return keys[0];
  const selected = keys[geminiKeyRotationIndex % keys.length];
  geminiKeyRotationIndex = (geminiKeyRotationIndex + 1) % keys.length;
  return selected;
}

export function getGeminiClient(apiKey?: string): GoogleGenAI | null {
  const key = resolveConfiguredGeminiKey(apiKey);
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const rec = err as { status?: unknown; statusCode?: unknown; code?: unknown };
  const candidate = rec.status ?? rec.statusCode ?? rec.code;
  if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  const msg = err instanceof Error ? err.message : String(err);
  const m = msg.match(/\b(429|500|502|503|504|401|403|404|400)\b/);
  return m ? Number(m[1]) : null;
}

/**
 * Identifies temporary rate-limit or transient server errors safe to retry.
 * Never retries auth failures (401/403), invalid requests (400), or missing models (404).
 */
export function isRetryableRateLimitError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 429 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /RESOURCE_EXHAUSTED|rate[_\s-]?limit|too many requests|temporarily unavailable|overloaded/i.test(
    msg,
  );
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Retries temporary Gemini rate-limit errors AT MOST `maxRetries` times (default 2)
 * with increasing exponential delay (default: 500ms, then 1500ms).
 */
export async function withGeminiRetry<T>(
  operation: () => Promise<T>,
  options?: {
    maxRetries?: number;
    baseDelayMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
  },
): Promise<T> {
  const maxRetries = Math.min(Math.max(options?.maxRetries ?? 2, 0), 2);
  const baseDelayMs = options?.baseDelayMs ?? 500;
  const sleep = options?.sleepFn ?? defaultSleep;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableRateLimitError(err)) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(3, attempt); // 500ms -> 1500ms
      attempt += 1;
      await sleep(delay);
    }
  }
}

/**
 * Extracts clickable public URL citations from Gemini Interactions API `steps`
 * (`model_output` -> `content[]` text blocks -> `annotations[]` with `type: 'url_citation'`).
 */
export function extractGeminiUrlCitations(steps: unknown): GeminiUrlCitation[] {
  const results: GeminiUrlCitation[] = [];
  const seen = new Set<string>();

  if (!Array.isArray(steps)) return results;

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
        const a = ann as { type?: unknown; url?: unknown; title?: unknown };
        if (a.type === 'url_citation' && typeof a.url === 'string') {
          const url = a.url.trim();
          if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
          seen.add(url);
          const title = typeof a.title === 'string' && a.title.trim() ? a.title.trim() : undefined;
          results.push({ url, ...(title ? { title } : {}) });
        }
      }
    }
  }

  return results;
}

export type GeminiErrorCategory =
  | 'billing_required'
  | 'quota_exceeded'
  | 'auth_invalid'
  | 'timeout'
  | 'not_found'
  | 'unavailable';

/**
 * Classifies Gemini / Google Search grounding failures so the server can give
 * clear, non-technical status notices (especially when billing is required for Grounding).
 */
export function classifyGeminiError(err: unknown): GeminiErrorCategory {
  const status = getErrorStatus(err);
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (
    /BILLING_DISABLED|FAILED_PRECONDITION.*billing|enable billing|billing account|grounding.*billing|paid tier|payment required/i.test(
      msg,
    ) ||
    status === 402
  ) {
    return 'billing_required';
  }
  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate[_\s-]?limit|too many requests/i.test(msg)
  ) {
    return 'quota_exceeded';
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return 'auth_invalid';
  }
  if (/TIMEOUT|timed out|abort/i.test(msg) || status === 504) {
    return 'timeout';
  }
  if (status === 404 || /NOT_FOUND|does not exist/i.test(msg)) {
    return 'not_found';
  }
  return 'unavailable';
}

/**
 * Strips optional Markdown code fences (```json ... ```) and extracts the first
 * valid JSON object from Gemini output_text.
 */
export function extractGeminiJsonObject<T extends Record<string, unknown>>(
  rawText: string,
): T | null {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return null;

  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const direct = JSON.parse(withoutFence) as unknown;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as T;
    }
  } catch {
    // Fall through to outermost brace slice
  }

  const firstBrace = withoutFence.indexOf('{');
  const lastBrace = withoutFence.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const sliced = JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1)) as unknown;
      if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
        return sliced as T;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Generates 768-dimensional embeddings using Gemini `gemini-embedding-2`
 * via `ai.models.embedContent` with retry on transient rate limits (max 2 retries).
 */
export async function createGeminiEmbedding(
  text: string | string[],
  client?: GoogleGenAI | GeminiInteractionsLike | null,
): Promise<number[][]> {
  const c = client ?? getGeminiClient();
  if (!c || !c.models?.embedContent) {
    throw new Error('GEMINI_API_KEYS / GEMINI_API_KEY is not configured in server secrets.');
  }

  const contents = Array.isArray(text) ? text : [text];
  if (contents.length === 0) return [];

  const embedOne = async (item: string, idx: number): Promise<number[]> => {
    const res = await withGeminiRetry(() =>
      c.models!.embedContent({
        model: DEFAULT_EMBEDDING_MODEL,
        contents: [item],
        config: {
          outputDimensionality: EMBEDDING_DIMENSION,
        },
      }),
    );

    const values = res.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Unexpected embedding dimension from ${DEFAULT_EMBEDDING_MODEL} for item ${idx}: expected ${EMBEDDING_DIMENSION}, got ${values?.length ?? 'none'}.`,
      );
    }
    return values;
  };

  const results: number[][] = [];
  const batchSize = 4;
  for (let i = 0; i < contents.length; i += batchSize) {
    const slice = contents.slice(i, i + batchSize);
    const batchVecs = await Promise.all(slice.map((item, offset) => embedOne(item, i + offset)));
    results.push(...batchVecs);
  }
  return results;
}

/**
 * Tests both Gemini Embeddings (`gemini-embedding-2`, 768 dims) and
 * Interactions API (`gemini-helium`, stateless `store: false`).
 * Never exposes or logs the API key.
 */
export async function testGeminiConnection(options?: {
  apiKey?: string;
  client?: GoogleGenAI | GeminiInteractionsLike | null;
}): Promise<GeminiConnectionStatus> {
  const key = resolveConfiguredGeminiKey(options?.apiKey);
  const client = options?.client !== undefined ? options.client : getGeminiClient(key);

  if (!client) {
    return {
      ok: false,
      configured: false,
      model: DEFAULT_GEMINI_MODEL,
      embeddingModel: DEFAULT_EMBEDDING_MODEL,
      embeddingDimension: EMBEDDING_DIMENSION,
      interactionsOk: false,
      embeddingsOk: false,
      error:
        'GEMINI_API_KEYS / GEMINI_API_KEY is not configured in server secrets. Set GEMINI_API_KEYS in Settings → Secrets to enable Gemini.',
    };
  }

  const start = Date.now();
  let embeddingsOk = false;
  let interactionsOk = false;

  try {
    // 1. Verify Gemini embedding model & exact vector size (768)
    const [vec] = await createGeminiEmbedding('GetSetMobiles connection probe', client);
    if (!vec || vec.length !== EMBEDDING_DIMENSION) {
      return {
        ok: false,
        configured: true,
        model: DEFAULT_GEMINI_MODEL,
        embeddingModel: DEFAULT_EMBEDDING_MODEL,
        embeddingDimension: vec?.length ?? 0,
        interactionsOk: false,
        embeddingsOk: false,
        error: `Unexpected embedding dimension from ${DEFAULT_EMBEDDING_MODEL}: expected ${EMBEDDING_DIMENSION}, got ${vec?.length ?? 'none'}.`,
        latencyMs: Date.now() - start,
      };
    }
    embeddingsOk = true;

    // 2. Verify Gemini Interactions API with low-cost/free-tier model (`store: false`)
    const interaction = await withGeminiRetry(() =>
      client.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        input: 'Reply with READY.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
    );

    if (!interaction.output_text && (!Array.isArray(interaction.steps) || interaction.steps.length === 0)) {
      return {
        ok: false,
        configured: true,
        model: DEFAULT_GEMINI_MODEL,
        embeddingModel: DEFAULT_EMBEDDING_MODEL,
        embeddingDimension: EMBEDDING_DIMENSION,
        interactionsOk: false,
        embeddingsOk: true,
        error: 'Gemini Interactions API returned an empty response.',
        latencyMs: Date.now() - start,
      };
    }
    interactionsOk = true;

    return {
      ok: true,
      configured: true,
      model: DEFAULT_GEMINI_MODEL,
      embeddingModel: DEFAULT_EMBEDDING_MODEL,
      embeddingDimension: EMBEDDING_DIMENSION,
      interactionsOk,
      embeddingsOk,
      error: null,
      latencyMs: Date.now() - start,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const status = getErrorStatus(err);

    let friendlyError = `Gemini connection failed: ${message}`;
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
      friendlyError =
        'Gemini rejected GEMINI_API_KEY (unauthorized/invalid). Check the key stored in Settings → Secrets.';
    } else if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate[_\s-]?limit/i.test(message)) {
      friendlyError =
        'Gemini rate limit or quota exceeded (429 RESOURCE_EXHAUSTED). Wait a moment or check your Gemini API tier in Settings → Secrets.';
    } else if (status === 404 || /NOT_FOUND|does not exist/i.test(message)) {
      friendlyError = `Gemini model "${DEFAULT_GEMINI_MODEL}" or "${DEFAULT_EMBEDDING_MODEL}" was not found for this account.`;
    } else if (/timeout/i.test(message)) {
      friendlyError = 'Gemini connection timed out. Please check outbound connectivity and retry.';
    }

    return {
      ok: false,
      configured: true,
      model: DEFAULT_GEMINI_MODEL,
      embeddingModel: DEFAULT_EMBEDDING_MODEL,
      embeddingDimension: EMBEDDING_DIMENSION,
      interactionsOk,
      embeddingsOk,
      error: friendlyError,
      latencyMs: Date.now() - start,
    };
  }
}
