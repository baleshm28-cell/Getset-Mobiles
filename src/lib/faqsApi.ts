import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface ApprovedFaqPayload {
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

export interface FaqListResponse {
  faqs: ApprovedFaqPayload[];
  notDecidedTopics: string[];
}

export interface FaqMutationResponse {
  faq: ApprovedFaqPayload;
  pineconeSynced: boolean;
  pineconeError: string | null;
}

export interface FaqDeleteResponse {
  deletedId: string;
  pineconeDeleted: boolean;
  pineconeError: string | null;
}

export interface FaqSyncAllResponse {
  ok: boolean;
  count: number;
  indexName: string;
  namespace: string;
  created: boolean;
  syncedAt: number;
}

function timestampToMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function isOfflineError(error: unknown): boolean {
  return error instanceof Error && error.message.toLowerCase().includes('client is offline');
}

async function getAdminHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in as admin to manage FAQs.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchApprovedFaqs(): Promise<FaqListResponse> {
  const res = await fetch('/api/faqs');
  const data = (await res.json().catch(() => ({}))) as Partial<FaqListResponse> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Failed to load FAQs (${res.status}).`);
  }
  return {
    faqs: Array.isArray(data.faqs) ? data.faqs : [],
    notDecidedTopics: Array.isArray(data.notDecidedTopics) ? data.notDecidedTopics : [],
  };
}

export async function createAdminFaq(input: {
  question: string;
  answer: string;
  category: string;
}): Promise<FaqMutationResponse> {
  const headers = await getAdminHeaders();
  const res = await fetch('/api/admin/faqs', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FaqMutationResponse> & { error?: string };
  if (!res.ok || !data.faq) {
    throw new Error(data.error || `Could not add FAQ (${res.status}).`);
  }
  return {
    faq: data.faq,
    pineconeSynced: Boolean(data.pineconeSynced),
    pineconeError: data.pineconeError ?? null,
  };
}

export async function updateAdminFaq(
  id: string,
  input: { question: string; answer: string; category: string },
): Promise<FaqMutationResponse> {
  const headers = await getAdminHeaders();
  const res = await fetch(`/api/admin/faqs/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FaqMutationResponse> & { error?: string };
  if (!res.ok || !data.faq) {
    throw new Error(data.error || `Could not update FAQ (${res.status}).`);
  }
  return {
    faq: data.faq,
    pineconeSynced: Boolean(data.pineconeSynced),
    pineconeError: data.pineconeError ?? null,
  };
}

export async function deleteAdminFaq(id: string): Promise<FaqDeleteResponse> {
  const headers = await getAdminHeaders();
  const res = await fetch(`/api/admin/faqs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FaqDeleteResponse> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Could not delete FAQ (${res.status}).`);
  }
  return {
    deletedId: String(data.deletedId ?? id),
    pineconeDeleted: Boolean(data.pineconeDeleted),
    pineconeError: data.pineconeError ?? null,
  };
}

export async function syncAllAdminFaqsToPinecone(): Promise<FaqSyncAllResponse> {
  const headers = await getAdminHeaders();
  const res = await fetch('/api/admin/faqs/sync-pinecone', {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FaqSyncAllResponse> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Failed to sync FAQs to Pinecone (${res.status}).`);
  }
  return {
    ok: Boolean(data.ok),
    count: Number(data.count ?? 0),
    indexName: String(data.indexName ?? 'getsetmobiles-gemini'),
    namespace: String(data.namespace ?? 'faqs'),
    created: Boolean(data.created),
    syncedAt: Number(data.syncedAt ?? Date.now()),
  };
}

export async function hydrateServerFaqsFromSnapshot(
  faqs: Array<{ id: string; question: string; answer: string; category: string; updatedAt?: number }>,
): Promise<FaqListResponse> {
  const headers = await getAdminHeaders();
  const res = await fetch('/api/admin/faqs/hydrate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ faqs }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FaqListResponse> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Could not hydrate FAQs (${res.status}).`);
  }
  return {
    faqs: Array.isArray(data.faqs) ? data.faqs : [],
    notDecidedTopics: Array.isArray(data.notDecidedTopics) ? data.notDecidedTopics : [],
  };
}

// ---- Firestore persistence (mobii_faqs — public read, admin write only) ----

export async function loadFaqsFromFirestore(): Promise<
  Array<{ id: string; question: string; answer: string; category: string; updatedAt: number }> | null
> {
  const path = 'mobii_faqs';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) return [];
    const rows: Array<{ id: string; question: string; answer: string; category: string; updatedAt: number }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.question === 'string' && typeof d.answer === 'string' && d.approved === true) {
        rows.push({
          id: docSnap.id,
          question: d.question,
          answer: d.answer,
          category: typeof d.category === 'string' ? d.category : 'General',
          updatedAt: timestampToMs(d.updatedAt),
        });
      }
    });
    return rows;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using server approved FAQ list.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFaqToFirestore(
  faq: { id: string; question: string; answer: string; category: string },
  updatedBy = 'admin',
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `mobii_faqs/${faq.id}`;
  try {
    await setDoc(doc(db, 'mobii_faqs', faq.id), {
      id: faq.id,
      question: faq.question.slice(0, 240),
      answer: faq.answer.slice(0, 1200),
      category: (faq.category || 'General').slice(0, 60),
      approved: true,
      updatedBy: (updatedBy || 'admin').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; FAQ saved on server memory only for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFaqFromFirestore(id: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `mobii_faqs/${id}`;
  try {
    await deleteDoc(doc(db, 'mobii_faqs', id));
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; FAQ removed from server only for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
