import { auth } from './firebase';
import type {
  AccessoryType,
  CeirStatus,
  FraudFlagPayload,
  FraudRiskLevel,
  GroundingSource,
  PhoneCondition,
  PhysicalInspectionStatus,
  RepairType,
  VerificationDocStatus,
} from '../types/navigation';

export interface PublicMarketReferencePayload {
  status: 'used' | 'unavailable_fallback' | 'not_needed';
  summary: string;
  sources: GroundingSource[];
  note: string;
}

export interface CeirCheckResponse {
  status: CeirStatus;
  mode: 'official_ceir_api' | 'manual_admin_portal';
  verifiedByOfficialApi: boolean;
  portalUrl: string;
  referenceId?: string;
  checkedAt?: number;
  message: string;
}

export interface FraudScreeningPayload {
  submissionId: string;
  imeiMasked: string;
  hasDualSim?: boolean;
  imei2Masked?: string;
  ceirCheck: CeirCheckResponse;
  ceir2Check?: CeirCheckResponse;
  publicReference?: PublicMarketReferencePayload;
  billStatus: VerificationDocStatus;
  sellerIdType: string;
  sellerIdMasked: string;
  sellerIdStatus: VerificationDocStatus;
  physicalInspectionStatus: PhysicalInspectionStatus;
  riskLevel: FraudRiskLevel;
  riskScore: number;
  blockedFromApproval: boolean;
  blockReasons: string[];
  flags: FraudFlagPayload[];
  aiStatus: 'used' | 'unavailable_fallback' | 'unsure_manual_review' | 'not_needed';
  aiSummary: string;
  aiRecommendedChecks: string[];
  needsManualReview: boolean;
  screenedAt: number;
}

export interface BlacklistEntryPayload {
  imeiHash: string;
  imeiMasked: string;
  reason: string;
  source: 'ceir' | 'admin' | 'duplicate_fraud';
  addedBy: string;
  addedAt: number;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required to run fraud & IMEI verification checks.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

export async function computePhotoHashes(files: File[]): Promise<string[]> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return [];
  }
  const out: string[] = [];
  for (const file of files.slice(0, 8)) {
    try {
      const buf = await file.arrayBuffer();
      const digest = await window.crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      out.push(hex);
    } catch {
      // Ignore individual file read failures
    }
  }
  return out;
}

export async function screenSellSubmission(params: {
  submissionId: string;
  brand: string;
  modelName: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  askingPriceInr: number;
  estimatedRecommendedInr?: number;
  repairs?: RepairType[];
  accessories?: AccessoryType[];
  hasDualSim?: boolean;
  imei: string;
  imei2?: string;
  billProvided: boolean;
  billRefSummary?: string;
  sellerIdType?: string;
  sellerIdLast4?: string;
  photoHashes?: string[];
  photoFilenames?: string[];
  includePublicReference?: boolean;
}): Promise<FraudScreeningPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/fraud/screen', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ screening: FraudScreeningPayload }>(res);
  return data.screening;
}

export async function runAdminCeirCheck(imei: string): Promise<CeirCheckResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/fraud/ceir-check', {
    method: 'POST',
    headers,
    body: JSON.stringify({ imei }),
  });
  const data = await parseJsonOrThrow<{ ceirCheck: CeirCheckResponse }>(res);
  return data.ceirCheck;
}

export async function fetchAdminPublicReference(params: {
  brand: string;
  modelName: string;
  storageGb: number;
  askingPriceInr: number;
}): Promise<PublicMarketReferencePayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/fraud/public-reference', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ reference: PublicMarketReferencePayload }>(res);
  return data.reference;
}

export async function fetchFraudBlacklist(): Promise<BlacklistEntryPayload[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/fraud/blacklist', { headers });
  const data = await parseJsonOrThrow<{ entries: BlacklistEntryPayload[] }>(res);
  return data.entries;
}

export async function addFraudBlacklistEntry(
  imei: string,
  reason: string,
): Promise<BlacklistEntryPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/fraud/blacklist', {
    method: 'POST',
    headers,
    body: JSON.stringify({ imei, reason }),
  });
  const data = await parseJsonOrThrow<{ entry: BlacklistEntryPayload }>(res);
  return data.entry;
}

export async function verifyAdminSellRequest(params: {
  submissionId: string;
  decision:
    | 'New'
    | 'IMEI Check'
    | 'Inspection'
    | 'Changes Requested'
    | 'Pending review'
    | 'Under Review'
    | 'Approved'
    | 'Rejected'
    | 'Paid';
  ceirStatus?: CeirStatus;
  ceir2Status?: CeirStatus;
  ceirCheckedAt?: number;
  ceirCheckedDate?: string;
  ceirReferenceId?: string;
  billStatus?: VerificationDocStatus;
  sellerIdStatus?: VerificationDocStatus;
  physicalInspectionStatus?: PhysicalInspectionStatus;
  hasDualSim?: boolean;
  imeiMasked?: string;
  imei2Masked?: string;
  finalPriceInr?: number;
  adminNote?: string;
}): Promise<FraudScreeningPayload> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/admin/sell-requests/${encodeURIComponent(params.submissionId)}/verify`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    },
  );
  const data = await parseJsonOrThrow<{ verification: FraudScreeningPayload }>(res);
  return data.verification;
}
