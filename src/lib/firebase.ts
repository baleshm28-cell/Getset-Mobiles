import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  type User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  initializeFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { PreviewRole } from '../types/navigation';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'baleshm28@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    // Bypass stalled WebChannel streaming in preview iframes/proxies/VPNs
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 25,
    },
  },
  firebaseConfig.firestoreDatabaseId,
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isOfflineLikeError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  );
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    console.warn('Browser is offline; skipping startup Firestore connection check.');
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    // permission-denied means the backend responded and is enforcing firestore.rules
    if (code === 'permission-denied') {
      return;
    }
    if (isOfflineLikeError(error)) {
      try {
        const restProbeUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId,
        )}/databases/${encodeURIComponent(
          firebaseConfig.firestoreDatabaseId,
        )}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
        const probeRes = await fetch(restProbeUrl);
        if (probeRes.status === 200 || probeRes.status === 403 || probeRes.status === 404) {
          await enableNetwork(db).catch(() => {});
          return;
        }
      } catch {
        // Fall through to configuration warning if REST endpoint is also unreachable
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect. You can also reset your password below.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Try logging in or resetting your password.';
    case 'auth/weak-password':
      return 'Use a stronger password (at least 8 characters recommended).';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method). You can continue with Google right now.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing. Please try again.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Authentication failed. Please try again.';
  }
}

/**
 * Resolves the signed-in user's role strictly from trusted server-only registries
 * (never from mutable client profile fields or local storage).
 */
export async function resolveServerRole(user: User): Promise<PreviewRole> {
  if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return 'admin';
  }

  if (!user.emailVerified) {
    return 'user';
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return 'admin';
    }
  } catch {
    // Non-admins or restricted contexts stay 'user'
  }

  try {
    const devSnap = await getDoc(doc(db, 'developers', user.uid));
    if (devSnap.exists()) {
      return 'developer';
    }
  } catch {
    // Non-developers stay 'user'
  }

  return 'user';
}

/**
 * Ensures /users/{uid} and isolated /users/{uid}/private/info exist on sign-up/sign-in.
 * Always writes role: 'user' — admin and developer roles are assigned only server-side.
 */
export async function ensureUserProfile(
  user: User,
  nameOverride?: string,
): Promise<void> {
  const safeName = (nameOverride || user.displayName || user.email?.split('@')[0] || 'User')
    .trim()
    .slice(0, 100);
  const profileRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const existingSnap = await getDoc(profileRef);
    if (!existingSnap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        name: safeName,
        role: 'user',
        consentAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineLikeError(error)) {
      console.warn('Firestore is temporarily offline; user profile sync will retry on reconnection.');
    } else {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }

  if (user.email) {
    try {
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 254),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (isOfflineLikeError(error)) {
        console.warn('Firestore is temporarily offline; private info sync will retry on reconnection.');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/private/info`);
      }
    }
  }
}
