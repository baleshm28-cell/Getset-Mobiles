import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from './firebase';
import type { PhoneCondition, PhoneItem, PhoneStatus } from '../types/navigation';

function isOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  return code === 'unavailable' || msg.includes('client is offline');
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function timestampToMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as Timestamp).toMillis === 'function'
  ) {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export type SavedPhoneCollection = 'wishlist' | 'cart';

/**
 * Loads signed-in user's saved phone IDs from /users/{uid}/wishlist or /users/{uid}/cart.
 * Query explicitly scopes `where('userId', '==', uid)` to satisfy Firestore security rules.
 */
export async function loadUserSavedPhoneIdsFromFirestore(
  uid: string,
  kind: SavedPhoneCollection,
): Promise<number[] | null> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return null;
  const path = `users/${uid}/${kind}`;
  try {
    const q = query(
      collection(db, 'users', uid, kind),
      where('userId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    const ids: number[] = [];
    snap.forEach((docSnap) => {
      const n = Number(docSnap.id);
      if (Number.isInteger(n) && n > 0) {
        ids.push(n);
      }
    });
    return ids;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn(`Firestore offline; using local ${kind} for this session.`);
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setUserSavedPhoneInFirestore(
  uid: string,
  kind: SavedPhoneCollection,
  phoneId: number,
  present: boolean,
): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  if (!Number.isInteger(phoneId) || phoneId <= 0) return;
  const docId = String(phoneId);
  const path = `users/${uid}/${kind}/${docId}`;
  const ref = doc(db, 'users', uid, kind, docId);

  try {
    if (!present) {
      await deleteDoc(ref);
      return;
    }
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: uid,
        phoneId: docId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn(`Firestore offline; ${kind} change kept locally for this session.`);
      return;
    }
    handleFirestoreError(error, present ? OperationType.CREATE : OperationType.DELETE, path);
  }
}

/**
 * Loads public homepage announcement from /announcements/home.
 */
export async function loadAnnouncementFromFirestore(): Promise<string | null> {
  const path = 'announcements/home';
  try {
    const snap = await getDoc(doc(db, 'announcements', 'home'));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.active !== true || typeof data.message !== 'string') {
      return '';
    }
    return data.message.slice(0, 300);
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using cached homepage announcement.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAnnouncementToFirestore(message: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = 'announcements/home';
  const ref = doc(db, 'announcements', 'home');
  const cleanMessage = String(message ?? '').trim().slice(0, 300);
  const payload = {
    message: cleanMessage,
    active: cleanMessage.length > 0,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; announcement saved locally for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Builds a strictly schema-compliant /phones/{phoneId} payload matching `isValidPhone` in firestore.rules.
 * Never includes IMEIs or ownership fields in public catalog documents.
 */
export function buildFirestorePhonePayload(phone: PhoneItem): Record<string, unknown> {
  const validConditions = new Set<PhoneCondition>(['Excellent', 'Very good', 'Good', 'Fair']);
  const validStatuses = new Set<PhoneStatus>(['Available', 'Reserved', 'Sold']);

  const nameRaw = String(phone.name ?? '').trim().slice(0, 120);
  const brandRaw = String(phone.brand ?? '').trim().slice(0, 60);

  const payload: Record<string, unknown> = {
    name: nameRaw.length >= 2 ? nameRaw : 'Smartphone',
    brand: brandRaw.length >= 2 ? brandRaw : 'Other',
    ramGb: clampFinite(phone.ramGb, 1, 64, 8),
    storageGb: clampFinite(phone.storageGb, 8, 4096, 128),
    ageMonths: clampFinite(phone.ageMonths, 0, 180, 12),
    condition: validConditions.has(phone.condition) ? phone.condition : 'Good',
    priceInr: clampFinite(phone.priceInr, 100, 500000, 10000),
    status: validStatuses.has(phone.status) ? phone.status : 'Available',
    updatedAt: serverTimestamp(),
  };

  if (phone.displayInches !== undefined && Number.isFinite(Number(phone.displayInches))) {
    payload.displayInches = clampFinite(phone.displayInches, 3, 12, 6.1);
  }
  if (phone.cameraMp !== undefined && Number.isFinite(Number(phone.cameraMp))) {
    payload.cameraMp = clampFinite(phone.cameraMp, 1, 500, 48);
  }
  if (phone.batteryMah !== undefined && Number.isFinite(Number(phone.batteryMah))) {
    payload.batteryMah = clampFinite(phone.batteryMah, 500, 20000, 4500);
  }
  if (typeof phone.photoSourceNote === 'string' && phone.photoSourceNote.trim().length > 0) {
    payload.photoSourceNote = phone.photoSourceNote.trim().slice(0, 200);
  }

  return payload;
}

export async function loadCatalogPhonesFromFirestore(): Promise<PhoneItem[] | null> {
  const path = 'phones';
  try {
    const q = query(collection(db, 'phones'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return [];
    const items: PhoneItem[] = [];
    snap.forEach((docSnap) => {
      const id = Number(docSnap.id);
      if (!Number.isInteger(id) || id <= 0) return;
      const d = docSnap.data();
      items.push({
        id,
        name: String(d.name ?? 'Smartphone'),
        brand: String(d.brand ?? 'Other'),
        ramGb: Number(d.ramGb ?? 8),
        storageGb: Number(d.storageGb ?? 128),
        ageMonths: Number(d.ageMonths ?? 12),
        condition: (d.condition as PhoneCondition) ?? 'Good',
        priceInr: Number(d.priceInr ?? 10000),
        status: (d.status as PhoneStatus) ?? 'Available',
        displayInches: typeof d.displayInches === 'number' ? d.displayInches : undefined,
        cameraMp: typeof d.cameraMp === 'number' ? d.cameraMp : undefined,
        batteryMah: typeof d.batteryMah === 'number' ? d.batteryMah : undefined,
        photoSourceNote: typeof d.photoSourceNote === 'string' ? d.photoSourceNote : '',
        accentHex: '#2563EB',
      });
    });
    return items;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using bundled and local catalog.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCatalogPhoneToFirestore(phone: PhoneItem): Promise<void> {
  if (!auth.currentUser || !Number.isInteger(phone.id) || phone.id <= 0) return;
  const docId = String(phone.id);
  const path = `phones/${docId}`;
  const ref = doc(db, 'phones', docId);
  const payload = buildFirestorePhonePayload(phone);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; catalog update kept locally for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogPhoneFromFirestore(phoneId: number): Promise<void> {
  if (!auth.currentUser || !Number.isInteger(phoneId) || phoneId <= 0) return;
  const docId = String(phoneId);
  const path = `phones/${docId}`;
  try {
    await deleteDoc(doc(db, 'phones', docId));
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; catalog deletion kept locally for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Loads the persisted public maintenance banner note from /maintenance/current.
 * Key verification & developer unlock enforcement remain strictly server-side.
 */
export async function loadMaintenanceBannerFromFirestore(): Promise<{
  active: boolean;
  lastUpdateNote: string;
  updatedAt: number;
} | null> {
  const path = 'maintenance/current';
  try {
    const snap = await getDoc(doc(db, 'maintenance', 'current'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      active: Boolean(d.active),
      lastUpdateNote: typeof d.lastUpdateNote === 'string' ? d.lastUpdateNote.slice(0, 300) : '',
      updatedAt: timestampToMs(d.updatedAt),
    };
  } catch (error) {
    if (isOfflineError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveMaintenanceBannerToFirestore(
  active: boolean,
  lastUpdateNote: string,
): Promise<void> {
  if (!auth.currentUser) return;
  const path = 'maintenance/current';
  const ref = doc(db, 'maintenance', 'current');
  const payload = {
    active: Boolean(active),
    lastUpdateNote: String(lastUpdateNote ?? '').trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    if (isOfflineError(error)) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
