import { auth } from './firebase';

export interface MobiiHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export type MobiiSuggestedAction =
  | 'support'
  | 'orders'
  | 'reservations'
  | 'sell'
  | 'home'
  | 'login'
  | null;

export type MobiiFaqSearchStatus = 'matched' | 'no_match' | 'unavailable' | 'not_configured';

export interface MobiiFaqItem {
  id: string;
  question: string;
  answer: string;
  category?: string;
}

export interface MobiiChatResponse {
  reply: string;
  unknown: boolean;
  suggestSupport: boolean;
  requiresConfirmation?: boolean;
  suggestedAction?: MobiiSuggestedAction;
  searchStatus?: MobiiFaqSearchStatus;
  faqMatchesCount?: number;
  authenticated?: boolean;
  geminiUnavailable?: boolean;
  fallbackFaqs?: MobiiFaqItem[];
  model: string;
}

const VALID_ACTIONS = new Set<Exclude<MobiiSuggestedAction, null>>([
  'support',
  'orders',
  'reservations',
  'sell',
  'home',
  'login',
]);

export async function sendMobiiMessage(params: {
  message: string;
  history: MobiiHistoryTurn[];
}): Promise<MobiiChatResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // Guest/expired token still allowed for public catalog Q&A
    }
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch('/api/mobii/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Mobii took too long to reply on this connection. Please retry or contact 24x7 support.',
      );
    }
    throw new Error(
      'Could not reach Mobii right now. Please check your connection, retry, or contact 24x7 support.',
    );
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  const data = (await res.json().catch(() => ({}))) as Partial<MobiiChatResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Mobii is unavailable right now (${res.status}).`);
  }
  const rawAction = data.suggestedAction ?? null;
  const suggestedAction: MobiiSuggestedAction =
    rawAction && VALID_ACTIONS.has(rawAction) ? rawAction : null;
  return {
    reply: String(data.reply ?? ''),
    unknown: Boolean(data.unknown),
    suggestSupport: Boolean(data.suggestSupport),
    requiresConfirmation: Boolean(data.requiresConfirmation),
    suggestedAction,
    searchStatus: data.searchStatus,
    faqMatchesCount: typeof data.faqMatchesCount === 'number' ? data.faqMatchesCount : 0,
    authenticated: Boolean(data.authenticated),
    geminiUnavailable: Boolean(data.geminiUnavailable),
    fallbackFaqs: Array.isArray(data.fallbackFaqs)
      ? data.fallbackFaqs
          .filter(
            (f): f is MobiiFaqItem =>
              Boolean(f) && typeof f.question === 'string' && typeof f.answer === 'string',
          )
          .slice(0, 5)
      : undefined,
    model: String(data.model ?? 'gemini-3.5-flash-lite'),
  };
}
