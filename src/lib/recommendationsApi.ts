import { auth } from './firebase';

export type RecommendationPlacement = 'recommended_for_you' | 'similar_phones';
export type RecommendationEventType = 'view' | 'add_to_cart' | 'bought';

export type RecommendationAiStatus =
  | 'used'
  | 'unavailable_fallback'
  | 'unsure_manual_review'
  | 'not_needed';

export interface RecommendedPhoneEntry {
  phoneId: number;
  reason: string;
  score: number;
  matchTags: string[];
  isSampleBaseline?: boolean;
}

export interface RecommendationResponseData {
  mode: 'personalized' | 'newest_and_popular';
  items: RecommendedPhoneEntry[];
  aiStatus: RecommendationAiStatus;
  needsManualReview: boolean;
  statusMessage?: string;
  sampleNotice?: string;
}

export interface SimilarPhonesResponseData {
  anchorPhoneId: number;
  items: RecommendedPhoneEntry[];
  aiStatus: RecommendationAiStatus;
  needsManualReview: boolean;
  statusMessage?: string;
}

export interface PhoneRecommendationMetricItem {
  phoneId: number;
  phoneName: string;
  viewed: number;
  addedToCart: number;
  bought: number;
}

export interface RecommendationAdminAnalyticsData {
  viewedCount: number;
  addedToCartCount: number;
  boughtCount: number;
  viewToCartRatePct: number;
  cartToBuyRatePct: number;
  viewToBuyRatePct: number;
  byPlacement: Record<
    RecommendationPlacement,
    { viewed: number; addedToCart: number; bought: number }
  >;
  topPhones: PhoneRecommendationMetricItem[];
  hasRecordedEvents: boolean;
  dataNotice: string;
  updatedAt: number;
}

export interface FetchRecommendationsInput {
  personalizationEnabled: boolean;
  consentGiven: boolean;
  budgetMaxInr?: number;
  searches?: string[];
  viewedIds?: number[];
  wishlistIds?: number[];
  purchasedPhoneIds?: number[];
  cartIds?: number[];
  limit?: number;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

export async function fetchPersonalizedRecommendations(
  payload: FetchRecommendationsInput,
): Promise<RecommendationResponseData> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };
  const res = await fetch('/api/recommendations/for-you', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to load recommendations (HTTP ${res.status})`);
  }
  return (await res.json()) as RecommendationResponseData;
}

export async function fetchSimilarPhones(
  phoneId: number,
  limit = 6,
): Promise<SimilarPhonesResponseData> {
  const res = await fetch(`/api/recommendations/similar/${encodeURIComponent(phoneId)}?limit=${limit}`);
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to load similar phones (HTTP ${res.status})`);
  }
  return (await res.json()) as SimilarPhonesResponseData;
}

export async function trackRecommendationEvent(input: {
  eventType: RecommendationEventType;
  phoneId: number;
  placement: RecommendationPlacement;
  orderId?: string;
}): Promise<RecommendationAdminAnalyticsData | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(await getAuthHeader()),
    };
    const res = await fetch('/api/recommendations/track', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { analytics?: RecommendationAdminAnalyticsData };
    return json.analytics ?? null;
  } catch {
    return null;
  }
}

export async function fetchAdminRecommendationAnalytics(): Promise<RecommendationAdminAnalyticsData> {
  const headers: Record<string, string> = {
    ...(await getAuthHeader()),
  };
  const res = await fetch('/api/admin/recommendations/analytics', { headers });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to load recommendation analytics (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { analytics: RecommendationAdminAnalyticsData };
  return json.analytics;
}

export async function hydrateAdminRecommendationAnalytics(
  analytics: Partial<RecommendationAdminAnalyticsData>,
): Promise<RecommendationAdminAnalyticsData | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(await getAuthHeader()),
    };
    const res = await fetch('/api/admin/recommendations/analytics/hydrate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ analytics }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { analytics?: RecommendationAdminAnalyticsData };
    return json.analytics ?? null;
  } catch {
    return null;
  }
}
