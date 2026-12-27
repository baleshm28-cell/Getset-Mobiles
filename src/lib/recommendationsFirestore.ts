import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from './firebase';
import type {
  RecommendationAdminAnalyticsData,
  RecommendationEventType,
  RecommendationPlacement,
} from './recommendationsApi';

export interface UserRecommendationPreferences {
  personalizationEnabled: boolean;
  consentGiven: boolean;
}

function isOfflineError(error: unknown): boolean {
  return error instanceof Error && error.message.toLowerCase().includes('client is offline');
}

function timestampToMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export async function loadUserRecommendationPrefs(
  uid: string,
): Promise<UserRecommendationPreferences | null> {
  if (!uid || !auth.currentUser) return null;
  const path = `users/${uid}/preferences/recommendations`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'recommendations'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      personalizationEnabled: Boolean(data.personalizationEnabled),
      consentGiven: Boolean(data.consentGiven),
    };
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using local recommendation preferences.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserRecommendationPrefs(
  uid: string,
  prefs: UserRecommendationPreferences,
): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  const path = `users/${uid}/preferences/recommendations`;
  const ref = doc(db, 'users', uid, 'preferences', 'recommendations');

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        personalizationEnabled: Boolean(prefs.personalizationEnabled),
        consentGiven: Boolean(prefs.consentGiven),
        consentUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        personalizationEnabled: Boolean(prefs.personalizationEnabled),
        consentGiven: Boolean(prefs.consentGiven),
        consentUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; personalisation preference saved locally for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function logRecommendationEventToFirestore(input: {
  phoneId: number;
  phoneName?: string;
  eventType: RecommendationEventType;
  placement: RecommendationPlacement;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const eventId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `recommendation_events/${eventId}`;

  try {
    await setDoc(doc(db, 'recommendation_events', eventId), {
      userId: uid,
      phoneId: Number(input.phoneId),
      ...(input.phoneName ? { phoneName: input.phoneName.slice(0, 120) } : {}),
      eventType: input.eventType,
      placement: input.placement,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineError(error)) {
      return;
    }
    console.warn('Could not persist recommendation event to Firestore:', error instanceof Error ? error.message : error);
  }
}

export async function loadRecommendationAnalyticsFromFirestore(): Promise<
  Partial<RecommendationAdminAnalyticsData> | null
> {
  if (!auth.currentUser) return null;
  const path = 'recommendation_analytics/summary';
  try {
    const snap = await getDoc(doc(db, 'recommendation_analytics', 'summary'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      viewedCount: Number(data.viewedCount ?? 0),
      addedToCartCount: Number(data.addedToCartCount ?? 0),
      boughtCount: Number(data.boughtCount ?? 0),
      byPlacement: data.byPlacement,
      topPhones: Array.isArray(data.topPhones) ? data.topPhones : [],
      updatedAt: timestampToMs(data.updatedAt),
    };
  } catch (error) {
    if (isOfflineError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveRecommendationAnalyticsToFirestore(
  analytics: RecommendationAdminAnalyticsData,
): Promise<void> {
  if (!auth.currentUser) return;
  const path = 'recommendation_analytics/summary';
  const ref = doc(db, 'recommendation_analytics', 'summary');

  try {
    await setDoc(ref, {
      summaryId: 'summary',
      viewedCount: Math.max(0, Math.floor(analytics.viewedCount)),
      addedToCartCount: Math.max(0, Math.floor(analytics.addedToCartCount)),
      boughtCount: Math.max(0, Math.floor(analytics.boughtCount)),
      byPlacement: analytics.byPlacement,
      topPhones: (analytics.topPhones ?? []).slice(0, 12),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineError(error)) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
