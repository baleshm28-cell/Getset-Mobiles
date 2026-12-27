import crypto from 'node:crypto';

export class MaintenanceServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface PublicMaintenanceStatus {
  active: boolean;
  lastDevNote: string;
}

export interface AdminMaintenanceStatus {
  active: boolean;
  keyVersion: number;
  enabledAt: number | null;
  disabledAt: number | null;
  activeDeveloperCount: number;
  lastDevNote: string;
  policyNote: string;
}

export interface MaintenanceEngineOptions {
  nowFn?: () => number;
  maxFailedAttempts?: number;
  lockoutMs?: number;
  unlockTtlMs?: number;
}

const DEFAULT_UNLOCK_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_FAILED_BUCKETS = 2000;

function normalizeKey(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function hashKey(normalized: string, saltHex: string): string {
  return crypto
    .createHash('sha256')
    .update(`${saltHex}:${normalized}`)
    .digest('hex');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) {
    return false;
  }
  const bufA = Buffer.from(a.toLowerCase(), 'hex');
  const bufB = Buffer.from(b.toLowerCase(), 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a cryptographically strong, readable access key (GSM-XXXX-XXXX-XXXX).
 * The raw key is NEVER persisted on the server — only its salted SHA-256 hash is kept.
 */
function generateSecureAccessKey(): string {
  const raw = crypto.randomBytes(6).toString('hex').toUpperCase(); // 48 bits CSPRNG entropy
  return `GSM-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function createMaintenanceEngine(options: MaintenanceEngineOptions = {}) {
  const nowFn = options.nowFn ?? Date.now;
  const maxFailedAttempts = options.maxFailedAttempts ?? 5;
  const lockoutMs = options.lockoutMs ?? 10 * 60 * 1000;
  const unlockTtlMs = options.unlockTtlMs ?? DEFAULT_UNLOCK_TTL_MS;

  let active = false;
  let keyVersion = 0;
  let keySalt: string | null = null;
  let keyHash: string | null = null;
  let enabledAt: number | null = null;
  let disabledAt: number | null = null;
  let lastDevNote = '';

  const unlockedDeveloperSessions = new Map<string, number>();
  const failedAttempts = new Map<string, number[]>();

  function pruneExpiredUnlocks(now = nowFn()): void {
    for (const [uid, expiresAt] of unlockedDeveloperSessions.entries()) {
      if (now >= expiresAt) {
        unlockedDeveloperSessions.delete(uid);
      }
    }
  }

  function pruneFailedAttempts(now = nowFn()): void {
    for (const [uid, timestamps] of failedAttempts.entries()) {
      const recent = timestamps.filter((ts) => now - ts < lockoutMs);
      if (recent.length === 0) {
        failedAttempts.delete(uid);
      } else {
        failedAttempts.set(uid, recent);
      }
    }
    if (failedAttempts.size > MAX_FAILED_BUCKETS) {
      const overflow = failedAttempts.size - MAX_FAILED_BUCKETS;
      let removed = 0;
      for (const oldest of failedAttempts.keys()) {
        failedAttempts.delete(oldest);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  function getPublicStatus(): PublicMaintenanceStatus {
    return {
      active,
      lastDevNote,
    };
  }

  function getAdminStatus(): AdminMaintenanceStatus {
    pruneExpiredUnlocks();
    return {
      active,
      keyVersion,
      enabledAt,
      disabledAt,
      activeDeveloperCount: unlockedDeveloperSessions.size,
      lastDevNote,
      policyNote:
        `Only the salted hash of the active key is held on the server. Developer unlock sessions automatically expire after ${Math.round(unlockTtlMs / 60_000)} minutes. Turning off or rotating maintenance immediately revokes the key and all unlocked sessions.`,
    };
  }

  /**
   * Turns on maintenance mode and issues a brand-new random access key (once).
   * If already active, rotates to a new key and immediately invalidates the old key and sessions.
   */
  function enableMaintenance(): {
    status: AdminMaintenanceStatus;
    accessKey: string;
  } {
    const accessKey = generateSecureAccessKey();
    const salt = crypto.randomBytes(16).toString('hex');
    const normalized = normalizeKey(accessKey);

    active = true;
    keyVersion += 1;
    keySalt = salt;
    keyHash = hashKey(normalized, salt);
    enabledAt = nowFn();
    disabledAt = null;
    unlockedDeveloperSessions.clear();
    failedAttempts.clear();

    return {
      status: getAdminStatus(),
      accessKey,
    };
  }

  /**
   * Turns off maintenance mode and destroys the active key hash and developer sessions immediately.
   */
  function disableMaintenance(): AdminMaintenanceStatus {
    active = false;
    keySalt = null;
    keyHash = null;
    disabledAt = nowFn();
    unlockedDeveloperSessions.clear();
    failedAttempts.clear();

    return getAdminStatus();
  }

  function checkAndRecordFailure(uid: string): void {
    const now = nowFn();
    pruneFailedAttempts(now);
    const recent = (failedAttempts.get(uid) ?? []).filter((ts) => now - ts < lockoutMs);
    recent.push(now);
    failedAttempts.delete(uid);
    failedAttempts.set(uid, recent);
  }

  function isLockedOut(uid: string): boolean {
    const now = nowFn();
    const recent = (failedAttempts.get(uid) ?? []).filter((ts) => now - ts < lockoutMs);
    if (recent.length === 0) {
      failedAttempts.delete(uid);
      return false;
    }
    failedAttempts.set(uid, recent);
    return recent.length >= maxFailedAttempts;
  }

  function verifyDeveloperKey(params: {
    uid: string;
    isDeveloper: boolean;
    enteredKey: string;
  }): { unlocked: true; keyVersion: number; expiresAt: number; message: string } {
    if (!params.isDeveloper) {
      throw new MaintenanceServiceError(
        403,
        'not_developer',
        'Only a server-verified developer account can unlock maintenance mode.',
      );
    }

    if (!active || !keySalt || !keyHash) {
      throw new MaintenanceServiceError(
        403,
        'maintenance_inactive',
        'Maintenance mode is currently OFF. No developer access key is active.',
      );
    }

    if (isLockedOut(params.uid)) {
      throw new MaintenanceServiceError(
        429,
        'too_many_attempts',
        'Too many wrong key attempts. Please wait 10 minutes or ask the admin to issue a new key.',
      );
    }

    const normalized = normalizeKey(params.enteredKey);
    if (!normalized) {
      throw new MaintenanceServiceError(
        400,
        'invalid_key_format',
        'Enter the maintenance access key provided by the admin.',
      );
    }

    const candidateHash = hashKey(normalized, keySalt);
    if (!constantTimeHexEqual(candidateHash, keyHash)) {
      checkAndRecordFailure(params.uid);
      throw new MaintenanceServiceError(
        403,
        'invalid_key',
        'Wrong or expired maintenance access key. Ask the admin for the current active key.',
      );
    }

    const now = nowFn();
    pruneExpiredUnlocks(now);
    const expiresAt = now + unlockTtlMs;
    failedAttempts.delete(params.uid);
    unlockedDeveloperSessions.set(params.uid, expiresAt);

    return {
      unlocked: true,
      keyVersion,
      expiresAt,
      message: 'Developer access verified on the server.',
    };
  }

  function recordDeveloperUpdate(params: {
    uid: string;
    isDeveloper: boolean;
    note: string;
  }): PublicMaintenanceStatus {
    if (!params.isDeveloper) {
      throw new MaintenanceServiceError(
        403,
        'not_developer',
        'Only a server-verified developer account can post maintenance updates.',
      );
    }
    if (!active) {
      throw new MaintenanceServiceError(
        403,
        'maintenance_inactive',
        'Maintenance mode is OFF. Your developer access has been revoked.',
      );
    }
    const now = nowFn();
    const expiresAt = unlockedDeveloperSessions.get(params.uid);
    if (expiresAt === undefined) {
      throw new MaintenanceServiceError(
        403,
        'developer_not_unlocked',
        'Unlock the developer panel with the current active access key first.',
      );
    }
    if (now >= expiresAt) {
      unlockedDeveloperSessions.delete(params.uid);
      throw new MaintenanceServiceError(
        403,
        'unlock_expired',
        'Your developer unlock session has expired. Re-enter the active access key.',
      );
    }

    const cleanNote = String(params.note ?? '').trim().slice(0, 300);
    lastDevNote = cleanNote || 'Update marked complete by developer.';
    return getPublicStatus();
  }

  return {
    getPublicStatus,
    getAdminStatus,
    enableMaintenance,
    disableMaintenance,
    verifyDeveloperKey,
    recordDeveloperUpdate,
  };
}
