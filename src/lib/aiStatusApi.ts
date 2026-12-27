import { auth } from './firebase';

export interface PublicAiStatus {
  provider: string;
  geminiConfigured: boolean;
  pineconeConfigured: boolean;
  model: string;
  embeddingModel: string;
  embeddingDimension: number;
  pineconeIndexName: string;
  pineconeDimension: number;
}

export interface GeminiConnectionCheck {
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

export interface PineconeConnectionCheck {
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

export interface AdminAiConnectionTestResult {
  ok: boolean;
  gemini: GeminiConnectionCheck;
  pinecone: PineconeConnectionCheck;
  testedAt: number;
}

export interface AdminPineconeSyncResult {
  ok: boolean;
  count: number;
  indexName: string;
  created: boolean;
  syncedAt: number;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in as admin to run AI connection checks.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchPublicAiStatus(): Promise<PublicAiStatus> {
  const res = await fetch('/api/ai/status');
  const data = (await res.json().catch(() => ({}))) as Partial<PublicAiStatus> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Could not read AI status (${res.status}).`);
  }
  return {
    provider: String(data.provider ?? 'gemini'),
    geminiConfigured: Boolean(data.geminiConfigured),
    pineconeConfigured: Boolean(data.pineconeConfigured),
    model: String(data.model ?? 'gemini-3.5-flash-lite'),
    embeddingModel: String(data.embeddingModel ?? 'gemini-embedding-2'),
    embeddingDimension: Number(data.embeddingDimension ?? 768),
    pineconeIndexName: String(data.pineconeIndexName ?? 'getsetmobiles-gemini'),
    pineconeDimension: Number(data.pineconeDimension ?? 768),
  };
}

export async function testAdminAiConnections(): Promise<AdminAiConnectionTestResult> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin/ai/test-connections', {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AdminAiConnectionTestResult> & {
    error?: string;
  };
  if (!res.ok || !data.gemini || !data.pinecone) {
    throw new Error(data.error || `Connection test failed (${res.status}).`);
  }
  return {
    ok: Boolean(data.ok),
    gemini: data.gemini,
    pinecone: data.pinecone,
    testedAt: Number(data.testedAt ?? Date.now()),
  };
}

export async function syncAdminCatalogToPinecone(): Promise<AdminPineconeSyncResult> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin/ai/sync-catalog', {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AdminPineconeSyncResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Catalog sync failed (${res.status}).`);
  }
  return {
    ok: Boolean(data.ok),
    count: Number(data.count ?? 0),
    indexName: String(data.indexName ?? 'getsetmobiles-gemini'),
    created: Boolean(data.created),
    syncedAt: Number(data.syncedAt ?? Date.now()),
  };
}
