import { auth } from './firebase';
import type {
  AccessoryType,
  PhoneCondition,
  RepairType,
  SmartEstimateResult,
} from '../types/navigation';

export interface EstimateRequestPayload {
  brand: string;
  model: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  repairs: RepairType[];
  accessories: AccessoryType[];
  originalPriceInr?: number;
  notes?: string;
}

export interface ValuationRulesData {
  brandTierMultipliers: Record<string, number>;
  annualDepreciationPct: number;
  maxDepreciationPct: number;
  conditionMultipliers: Record<PhoneCondition, number>;
  repairDeductions: Record<RepairType, number>;
  accessoriesBonuses: Record<AccessoryType, number>;
  minSalesThreshold: number;
  minValuationFloorInr: number;
  updatedAt: number;
  updatedBy: string;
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

export async function fetchSmartEstimate(payload: EstimateRequestPayload): Promise<SmartEstimateResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/estimate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Estimation failed with HTTP ${res.status}`);
  }

  const json = (await res.json()) as { estimate: SmartEstimateResult };
  return json.estimate;
}

export async function fetchValuationRules(): Promise<ValuationRulesData> {
  const res = await fetch('/api/estimator/rules');
  if (!res.ok) {
    throw new Error(`Failed to load valuation rules (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { rules: ValuationRulesData };
  return json.rules;
}

export async function updateServerValuationRules(
  rules: Partial<ValuationRulesData>,
): Promise<ValuationRulesData> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/rules', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ rules }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to update rules (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { rules: ValuationRulesData };
  return json.rules;
}

export interface CalibrationHistoryItem {
  id: string;
  sellRequestId?: string;
  userId?: string;
  brand: string;
  model: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  repairs: RepairType[];
  accessories: AccessoryType[];
  estimatedMinInr: number;
  estimatedMaxInr: number;
  recommendedInr: number;
  basis: string;
  finalPriceInr?: number;
  inspectedAt?: number;
  adminNote?: string;
  createdAt: number;
}

export interface CalibrationInsightsData {
  inspectedCount: number;
  totalRecords: number;
  avgDeltaInr: number;
  avgDeltaPct: number;
  aiUsed: boolean;
  summary: string;
  suggestions: string[];
  statusMessage?: string;
}

export async function saveSubmittedEstimateRecord(params: {
  sellRequestId: string;
  brand: string;
  model: string;
  storageGb: number;
  ramGb: number;
  ageMonths: number;
  condition: PhoneCondition;
  repairs: RepairType[];
  accessories: AccessoryType[];
  estimatedMinInr: number;
  estimatedMaxInr: number;
  recommendedInr: number;
  basis: string;
}): Promise<CalibrationHistoryItem> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/record', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to save estimate record (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { record: CalibrationHistoryItem };
  return json.record;
}

export async function recordFinalInspectedPrice(params: {
  estimateId: string;
  sellRequestId?: string;
  finalPriceInr: number;
  adminNote?: string;
  fallbackContext?: Partial<Omit<CalibrationHistoryItem, 'id' | 'createdAt'>>;
}): Promise<CalibrationHistoryItem> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/calibration', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to record final price (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { record: CalibrationHistoryItem };
  return json.record;
}

export async function fetchCalibrationHistory(): Promise<CalibrationHistoryItem[]> {
  const headers: Record<string, string> = {
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/history', { headers });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to fetch calibration history (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { history: CalibrationHistoryItem[] };
  return json.history;
}

export async function fetchCalibrationInsights(
  records?: CalibrationHistoryItem[],
): Promise<CalibrationInsightsData> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };

  const res = await fetch('/api/estimator/insights', {
    method: 'POST',
    headers,
    body: JSON.stringify({ records }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to analyze calibration insights (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { insights: CalibrationInsightsData };
  return json.insights;
}
