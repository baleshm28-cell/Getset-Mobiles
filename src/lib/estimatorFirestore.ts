import {
  collection,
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
import type { CalibrationHistoryItem, ValuationRulesData } from './estimatorApi';
import { OperationType, auth, db, handleFirestoreError } from './firebase';
import type { SellRequestRecord } from '../types/navigation';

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

export async function loadValuationRulesFromFirestore(): Promise<ValuationRulesData | null> {
  if (!auth.currentUser) return null;
  const path = 'valuation_rules/default';
  try {
    const snap = await getDoc(doc(db, 'valuation_rules', 'default'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      annualDepreciationPct: Number(data.annualDepreciationPct),
      maxDepreciationPct: Number(data.maxDepreciationPct),
      minSalesThreshold: Number(data.minSalesThreshold),
      minValuationFloorInr: Number(data.minValuationFloorInr),
      conditionMultipliers: data.conditionMultipliers,
      repairDeductions: data.repairDeductions,
      accessoriesBonuses: data.accessoriesBonuses,
      brandTierMultipliers: data.brandTierMultipliers ?? {},
      updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : 'admin',
      updatedAt: timestampToMs(data.updatedAt),
    };
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using server default valuation rules.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveValuationRulesToFirestore(
  rules: ValuationRulesData,
  updatedByLabel = 'admin',
): Promise<void> {
  if (!auth.currentUser) return;
  const path = 'valuation_rules/default';
  const ref = doc(db, 'valuation_rules', 'default');
  const safeUpdatedBy = (updatedByLabel || 'admin').slice(0, 120);

  try {
    const existing = await getDoc(ref);
    const mutablePayload = {
      annualDepreciationPct: Number(rules.annualDepreciationPct),
      maxDepreciationPct: Number(rules.maxDepreciationPct),
      minSalesThreshold: Number(rules.minSalesThreshold),
      minValuationFloorInr: Number(rules.minValuationFloorInr),
      conditionMultipliers: rules.conditionMultipliers,
      repairDeductions: rules.repairDeductions,
      accessoriesBonuses: rules.accessoriesBonuses,
      brandTierMultipliers: rules.brandTierMultipliers ?? {},
      updatedBy: safeUpdatedBy,
      updatedAt: serverTimestamp(),
    };

    if (existing.exists()) {
      await updateDoc(ref, mutablePayload);
    } else {
      await setDoc(ref, {
        ruleId: 'default',
        ...mutablePayload,
      });
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; valuation rules updated on server only for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeMinText(val: unknown, minLen: number, maxLen: number, fallback: string): string {
  const text = String(val ?? '').trim().slice(0, maxLen);
  return text.length >= minLen ? text : fallback;
}

function mapStatusForFirestore(
  status: SellRequestRecord['status'] | undefined,
): 'Submitted' | 'Under Review' | 'Approved' | 'Rejected' | 'Paid' {
  if (status === 'Approved' || status === 'Rejected' || status === 'Paid') return status;
  if (
    status === 'Under Review' ||
    status === 'IMEI Check' ||
    status === 'Inspection' ||
    status === 'Changes Requested'
  ) {
    return 'Under Review';
  }
  return 'Submitted';
}

export async function saveSellRequestToFirestore(record: SellRequestRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return;

  const sellPath = `sell_requests/${record.id}`;
  try {
    const cleanModel = safeMinText(record.modelName, 2, 120, 'Smartphone');
    const cleanBrand = safeMinText(record.brand, 2, 60, 'Other');
    const validConditions = new Set(['Excellent', 'Very good', 'Good', 'Fair']);
    const cleanCondition = validConditions.has(record.condition) ? record.condition : 'Good';

    const sellPayload: Record<string, unknown> = {
      userId: uid,
      modelName: cleanModel,
      brand: cleanBrand,
      ramGb: clampFinite(record.ramGb, 1, 64, 8),
      storageGb: clampFinite(record.storageGb, 8, 4096, 128),
      boughtPriceInr: clampFinite(record.boughtPriceInr ?? 0, 0, 500000, 0),
      ageMonths: clampFinite(record.ageMonths, 0, 180, 12),
      condition: cleanCondition,
      hasBoxAndBill: Boolean(record.hasBoxAndBill),
      description: (record.description || '').slice(0, 600),
      askingPriceInr: clampFinite(record.askingPriceInr, 100, 500000, 1000),
      estimatedPriceInr: clampFinite(record.estimatedPriceInr ?? 0, 0, 500000, 0),
      photoNames: (record.photoNames ?? []).slice(0, 10).map((n) => String(n).slice(0, 160)),
      hasVideo: Boolean(record.hasVideo),
      status: record.status === 'Rejected' && record.blockedFromApproval ? 'Rejected' : 'Submitted',
      consentGiven: Boolean(record.consentGiven),
      submittedDate: (record.submittedDate || '').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (record.valuationId) sellPayload.valuationId = record.valuationId.slice(0, 80);
    if (record.estimateMinInr !== undefined && Number.isFinite(Number(record.estimateMinInr))) {
      sellPayload.estimateMinInr = clampFinite(record.estimateMinInr, 0, 500000, 0);
    }
    if (record.estimateMaxInr !== undefined && Number.isFinite(Number(record.estimateMaxInr))) {
      sellPayload.estimateMaxInr = clampFinite(record.estimateMaxInr, 0, 500000, 0);
    }
    if (record.recommendedInr !== undefined && Number.isFinite(Number(record.recommendedInr))) {
      sellPayload.recommendedInr = clampFinite(record.recommendedInr, 0, 500000, 0);
    }
    if (record.estimateBasis) sellPayload.estimateBasis = record.estimateBasis.slice(0, 40);
    if (record.estimateReasons?.length) {
      sellPayload.estimateReasons = record.estimateReasons.slice(0, 8).map((r) => String(r).slice(0, 250));
    }
    if (record.inspectionChecklist?.length) {
      sellPayload.inspectionChecklist = record.inspectionChecklist.slice(0, 8).map((c) => String(c).slice(0, 250));
    }
    if (record.noteRiskFlags?.length) {
      sellPayload.noteRiskFlags = record.noteRiskFlags.slice(0, 6).map((f) => String(f).slice(0, 200));
    }
    if (record.needsManualReview !== undefined) {
      sellPayload.needsManualReview = Boolean(record.needsManualReview);
    }
    if (record.estimateStatusMessage) {
      sellPayload.estimateStatusMessage = record.estimateStatusMessage.slice(0, 400);
    }
    if (record.repairsList?.length) {
      sellPayload.repairsList = record.repairsList.slice(0, 7).map((r) => String(r).slice(0, 40));
    }
    if (record.accessoriesList?.length) {
      sellPayload.accessoriesList = record.accessoriesList.slice(0, 4).map((a) => String(a).slice(0, 24));
    }
    if (record.hasDualSim !== undefined) sellPayload.hasDualSim = Boolean(record.hasDualSim);
    if (record.imeiMasked) sellPayload.imeiMasked = record.imeiMasked.slice(0, 32);
    if (record.imei2Masked) sellPayload.imei2Masked = record.imei2Masked.slice(0, 32);
    const isBlockedCreate = record.status === 'Rejected' && Boolean(record.blockedFromApproval);
    sellPayload.ownershipStatus = 'Pending check';
    sellPayload.payoutStatus = 'TBD';
    if (record.billProvided !== undefined) sellPayload.billProvided = Boolean(record.billProvided);
    if (record.billRefSummary) sellPayload.billRefSummary = record.billRefSummary.slice(0, 120);
    if (record.billStatus === 'missing' || record.billStatus === 'pending') {
      sellPayload.billStatus = record.billStatus;
    } else if (isBlockedCreate && record.billStatus === 'mismatched') {
      sellPayload.billStatus = 'mismatched';
    } else {
      sellPayload.billStatus = record.billProvided ? 'pending' : 'missing';
    }
    if (record.sellerIdType) sellPayload.sellerIdType = record.sellerIdType.slice(0, 40);
    if (record.sellerIdMasked) sellPayload.sellerIdMasked = record.sellerIdMasked.slice(0, 20);
    if (record.sellerIdStatus === 'missing' || record.sellerIdStatus === 'pending') {
      sellPayload.sellerIdStatus = record.sellerIdStatus;
    } else if (isBlockedCreate && record.sellerIdStatus === 'mismatched') {
      sellPayload.sellerIdStatus = 'mismatched';
    } else {
      sellPayload.sellerIdStatus = 'pending';
    }
    if (
      record.ceirStatus === 'not_checked' ||
      record.ceirStatus === 'manual_check_required'
    ) {
      sellPayload.ceirStatus = record.ceirStatus;
    } else if (
      isBlockedCreate &&
      (record.ceirStatus === 'blacklisted' ||
        record.ceirStatus === 'duplicate' ||
        record.ceirStatus === 'mismatched')
    ) {
      sellPayload.ceirStatus = record.ceirStatus;
    } else {
      sellPayload.ceirStatus = 'manual_check_required';
    }
    if (record.ceir2Status) {
      if (
        record.ceir2Status === 'not_checked' ||
        record.ceir2Status === 'manual_check_required'
      ) {
        sellPayload.ceir2Status = record.ceir2Status;
      } else if (
        isBlockedCreate &&
        (record.ceir2Status === 'blacklisted' ||
          record.ceir2Status === 'duplicate' ||
          record.ceir2Status === 'mismatched')
      ) {
        sellPayload.ceir2Status = record.ceir2Status;
      } else {
        sellPayload.ceir2Status = 'manual_check_required';
      }
    }
    if (isBlockedCreate && record.physicalInspectionStatus === 'mismatched') {
      sellPayload.physicalInspectionStatus = 'mismatched';
    } else {
      sellPayload.physicalInspectionStatus = 'pending';
    }
    if (
      record.fraudRiskLevel === 'medium' ||
      record.fraudRiskLevel === 'high' ||
      record.fraudRiskLevel === 'blocked'
    ) {
      sellPayload.fraudRiskLevel = record.fraudRiskLevel;
    }
    if (record.fraudFlags?.length) {
      sellPayload.fraudFlagSummaries = record.fraudFlags
        .slice(0, 8)
        .map((f) => `${f.severity.toUpperCase()}: ${f.message}`.slice(0, 220));
    }
    if (record.fraudAiSummary) sellPayload.fraudAiSummary = record.fraudAiSummary.slice(0, 400);
    if (isBlockedCreate) {
      sellPayload.blockedFromApproval = true;
    }
    if (record.blockReasons?.length) {
      sellPayload.blockReasons = record.blockReasons.slice(0, 6).map((b) => b.slice(0, 220));
    }
    if (record.publicReferenceSummary) {
      sellPayload.publicReferenceSummary = record.publicReferenceSummary.slice(0, 400);
    }
    if (record.publicReferenceSources?.length) {
      sellPayload.publicReferenceSourceUrls = record.publicReferenceSources
        .slice(0, 5)
        .map((s) => s.url.slice(0, 250));
    }
    if (record.groundingSummary) sellPayload.groundingSummary = record.groundingSummary.slice(0, 400);
    if (record.groundingSourceUrls?.length) {
      sellPayload.groundingSourceUrls = record.groundingSourceUrls.slice(0, 5).map((u) => u.slice(0, 250));
    }
    if (record.statusNote) sellPayload.statusNote = record.statusNote.slice(0, 400);
    if (record.rejectReason) sellPayload.rejectReason = record.rejectReason.slice(0, 400);

    await setDoc(doc(db, 'sell_requests', record.id), sellPayload);
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; sell request kept locally for this session.');
      return;
    }
    handleFirestoreError(error, OperationType.CREATE, sellPath);
  }

  const recValue = record.recommendedInr ?? record.estimatedPriceInr;
  if (recValue > 0) {
    const calPath = `calibration_records/${record.id}`;
    try {
      await setDoc(doc(db, 'calibration_records', record.id), {
        id: record.id,
        sellRequestId: record.id,
        userId: uid,
        brand: record.brand.slice(0, 60),
        model: record.modelName.slice(0, 120),
        storageGb: Number(record.storageGb),
        ramGb: Number(record.ramGb),
        ageMonths: Number(record.ageMonths),
        condition: record.condition,
        repairs: (record.repairsList ?? ['none']).slice(0, 7),
        accessories: (record.accessoriesList ?? []).slice(0, 4),
        estimatedMinInr: Number(record.estimateMinInr ?? recValue),
        estimatedMaxInr: Number(record.estimateMaxInr ?? recValue),
        recommendedInr: Number(recValue),
        basis: (record.estimateBasis ?? 'admin_rules').slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isOfflineError(error)) {
        console.warn('Firestore offline; calibration record queued locally.');
        return;
      }
      handleFirestoreError(error, OperationType.CREATE, calPath);
    }
  }
}

export async function loadSellRequestsFromFirestore(
  isAdminUser: boolean,
): Promise<SellRequestRecord[] | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = 'sell_requests';
  try {
    const q = isAdminUser
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items: SellRequestRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      items.push({
        id: docSnap.id,
        userId: typeof d.userId === 'string' ? d.userId : undefined,
        valuationId: typeof d.valuationId === 'string' ? d.valuationId : undefined,
        modelName: String(d.modelName ?? ''),
        brand: String(d.brand ?? ''),
        ramGb: Number(d.ramGb ?? 8),
        storageGb: Number(d.storageGb ?? 128),
        boughtPriceInr: Number(d.boughtPriceInr ?? 0),
        ageMonths: Number(d.ageMonths ?? 0),
        condition: d.condition,
        hasBoxAndBill: Boolean(d.hasBoxAndBill),
        description: String(d.description ?? ''),
        photoNames: Array.isArray(d.photoNames) ? d.photoNames : [],
        hasVideo: Boolean(d.hasVideo),
        estimatedPriceInr: Number(d.estimatedPriceInr ?? d.recommendedInr ?? d.askingPriceInr ?? 0),
        estimateMinInr: typeof d.estimateMinInr === 'number' ? d.estimateMinInr : undefined,
        estimateMaxInr: typeof d.estimateMaxInr === 'number' ? d.estimateMaxInr : undefined,
        recommendedInr: typeof d.recommendedInr === 'number' ? d.recommendedInr : undefined,
        estimateBasis: typeof d.estimateBasis === 'string' ? d.estimateBasis : undefined,
        estimateReasons: Array.isArray(d.estimateReasons) ? d.estimateReasons : undefined,
        inspectionChecklist: Array.isArray(d.inspectionChecklist) ? d.inspectionChecklist : undefined,
        noteRiskFlags: Array.isArray(d.noteRiskFlags) ? d.noteRiskFlags : undefined,
        needsManualReview: typeof d.needsManualReview === 'boolean' ? d.needsManualReview : undefined,
        estimateStatusMessage:
          typeof d.estimateStatusMessage === 'string' ? d.estimateStatusMessage : undefined,
        repairsList: Array.isArray(d.repairsList) ? d.repairsList : undefined,
        accessoriesList: Array.isArray(d.accessoriesList) ? d.accessoriesList : undefined,
        askingPriceInr: Number(d.askingPriceInr ?? 0),
        finalPriceInr: typeof d.finalPriceInr === 'number' ? d.finalPriceInr : undefined,
        inspectedAt: typeof d.inspectedAt === 'number' ? d.inspectedAt : undefined,
        inspectionNote: typeof d.inspectionNote === 'string' ? d.inspectionNote : undefined,
        consentGiven: typeof d.consentGiven === 'boolean' ? d.consentGiven : undefined,
        status: d.status ?? 'Submitted',
        statusNote: typeof d.statusNote === 'string' ? d.statusNote : undefined,
        rejectReason: typeof d.rejectReason === 'string' ? d.rejectReason : undefined,
        submittedDate:
          typeof d.submittedDate === 'string' && d.submittedDate
            ? d.submittedDate
            : new Date(timestampToMs(d.createdAt)).toLocaleDateString('en-IN'),
        hasDualSim: typeof d.hasDualSim === 'boolean' ? d.hasDualSim : undefined,
        imeiMasked: typeof d.imeiMasked === 'string' ? d.imeiMasked : undefined,
        imei2Masked: typeof d.imei2Masked === 'string' ? d.imei2Masked : undefined,
        ownershipStatus: d.ownershipStatus,
        billProvided: typeof d.billProvided === 'boolean' ? d.billProvided : undefined,
        billRefSummary: typeof d.billRefSummary === 'string' ? d.billRefSummary : undefined,
        billStatus: d.billStatus,
        sellerIdType: typeof d.sellerIdType === 'string' ? d.sellerIdType : undefined,
        sellerIdMasked: typeof d.sellerIdMasked === 'string' ? d.sellerIdMasked : undefined,
        sellerIdStatus: d.sellerIdStatus,
        ceirStatus: d.ceirStatus,
        ceir2Status: d.ceir2Status,
        ceirCheckedAt: typeof d.ceirCheckedAt === 'number' ? d.ceirCheckedAt : undefined,
        ceirReferenceId: typeof d.ceirReferenceId === 'string' ? d.ceirReferenceId : undefined,
        physicalInspectionStatus: d.physicalInspectionStatus,
        fraudRiskLevel: d.fraudRiskLevel,
        fraudRiskScore: typeof d.fraudRiskScore === 'number' ? d.fraudRiskScore : undefined,
        fraudFlags: Array.isArray(d.fraudFlagSummaries)
          ? (d.fraudFlagSummaries as string[]).map((msg, i) => ({
              code: `saved_${i}`,
              severity: msg.startsWith('BLOCKER')
                ? ('blocker' as const)
                : msg.startsWith('CRITICAL')
                  ? ('critical' as const)
                  : ('warning' as const),
              message: msg.replace(/^(BLOCKER|CRITICAL|WARNING|INFO):\s*/i, ''),
            }))
          : undefined,
        fraudAiSummary: typeof d.fraudAiSummary === 'string' ? d.fraudAiSummary : undefined,
        blockedFromApproval:
          typeof d.blockedFromApproval === 'boolean' ? d.blockedFromApproval : undefined,
        blockReasons: Array.isArray(d.blockReasons) ? d.blockReasons : undefined,
        publicReferenceSummary:
          typeof d.publicReferenceSummary === 'string' ? d.publicReferenceSummary : undefined,
        publicReferenceSources: Array.isArray(d.publicReferenceSourceUrls)
          ? (d.publicReferenceSourceUrls as string[]).map((url) => ({ url }))
          : undefined,
        groundingSummary: typeof d.groundingSummary === 'string' ? d.groundingSummary : undefined,
        groundingSourceUrls: Array.isArray(d.groundingSourceUrls)
          ? d.groundingSourceUrls
          : undefined,
        payoutAmountInr: typeof d.payoutAmountInr === 'number' ? d.payoutAmountInr : undefined,
        payoutRef: typeof d.payoutRef === 'string' ? d.payoutRef : undefined,
        payoutStatus: d.payoutStatus,
        payoutDate: typeof d.payoutDate === 'string' ? d.payoutDate : undefined,
      });
    });
    return items;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using local sell request list.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateSellRequestInFirestore(
  requestId: string,
  patch: Partial<{
    status: SellRequestRecord['status'];
    statusNote: string;
    rejectReason: string;
    finalPriceInr: number;
    inspectedAt: number;
    inspectionNote: string;
    payoutAmountInr: number;
    payoutRef: string;
    payoutStatus: SellRequestRecord['payoutStatus'];
    payoutDate: string;
    ownershipStatus: SellRequestRecord['ownershipStatus'];
    ceirStatus: SellRequestRecord['ceirStatus'];
    ceir2Status: SellRequestRecord['ceir2Status'];
    ceirCheckedAt: number;
    ceirReferenceId: string;
    billStatus: SellRequestRecord['billStatus'];
    sellerIdStatus: SellRequestRecord['sellerIdStatus'];
    physicalInspectionStatus: SellRequestRecord['physicalInspectionStatus'];
    fraudRiskLevel: SellRequestRecord['fraudRiskLevel'];
    blockedFromApproval: boolean;
    blockReasons: string[];
  }>,
  fallbackRecord?: SellRequestRecord,
): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  if (fallbackRecord?.isSample) return;
  const path = `sell_requests/${requestId}`;
  const ref = doc(db, 'sell_requests', requestId);
  try {
    const cleanPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.status !== undefined) cleanPatch.status = mapStatusForFirestore(patch.status);
    if (patch.statusNote !== undefined) cleanPatch.statusNote = patch.statusNote.slice(0, 400);
    if (patch.rejectReason !== undefined) cleanPatch.rejectReason = patch.rejectReason.slice(0, 400);
    if (patch.finalPriceInr !== undefined && Number.isFinite(Number(patch.finalPriceInr))) {
      cleanPatch.finalPriceInr = clampFinite(patch.finalPriceInr, 1, 500000, 1);
    }
    if (patch.inspectedAt !== undefined && Number.isFinite(Number(patch.inspectedAt))) {
      cleanPatch.inspectedAt = Number(patch.inspectedAt);
    }
    if (patch.inspectionNote !== undefined) {
      cleanPatch.inspectionNote = patch.inspectionNote.slice(0, 400);
    }
    if (patch.payoutAmountInr !== undefined && Number.isFinite(Number(patch.payoutAmountInr))) {
      cleanPatch.payoutAmountInr = clampFinite(patch.payoutAmountInr, 0, 500000, 0);
    }
    if (patch.payoutRef !== undefined) cleanPatch.payoutRef = patch.payoutRef.slice(0, 80);
    if (patch.payoutStatus !== undefined) cleanPatch.payoutStatus = patch.payoutStatus;
    if (patch.payoutDate !== undefined) cleanPatch.payoutDate = patch.payoutDate.slice(0, 40);
    if (patch.ownershipStatus !== undefined) cleanPatch.ownershipStatus = patch.ownershipStatus;
    if (patch.ceirStatus !== undefined) cleanPatch.ceirStatus = patch.ceirStatus;
    if (patch.ceir2Status !== undefined) cleanPatch.ceir2Status = patch.ceir2Status;
    if (patch.ceirCheckedAt !== undefined && Number.isFinite(Number(patch.ceirCheckedAt))) {
      cleanPatch.ceirCheckedAt = Number(patch.ceirCheckedAt);
    }
    if (patch.ceirReferenceId !== undefined) {
      cleanPatch.ceirReferenceId = patch.ceirReferenceId.slice(0, 80);
    }
    if (patch.billStatus !== undefined) cleanPatch.billStatus = patch.billStatus;
    if (patch.sellerIdStatus !== undefined) cleanPatch.sellerIdStatus = patch.sellerIdStatus;
    if (patch.physicalInspectionStatus !== undefined) {
      cleanPatch.physicalInspectionStatus = patch.physicalInspectionStatus;
    }
    if (patch.fraudRiskLevel !== undefined) cleanPatch.fraudRiskLevel = patch.fraudRiskLevel;
    if (patch.blockedFromApproval !== undefined) {
      cleanPatch.blockedFromApproval = Boolean(patch.blockedFromApproval);
    }
    if (patch.blockReasons !== undefined) {
      cleanPatch.blockReasons = patch.blockReasons.slice(0, 6).map((b) => String(b).slice(0, 220));
    }

    let snapExists = false;
    try {
      const existingSnap = await getDoc(ref);
      snapExists = existingSnap.exists();
    } catch (getErr) {
      if (isOfflineError(getErr)) {
        console.warn('Firestore offline; sell request update applied locally.');
        return;
      }
      // If document does not exist in Firestore yet, getDoc throws permission-denied when
      // allow get inspects existing().userId with resource == null; treat as non-existent.
      snapExists = false;
    }

    if (!snapExists) {
      // Heal missing document cleanly ONLY if owned by the current signed-in user;
      // otherwise skip local-only/sample records cleanly instead of crashing updateDoc.
      if (
        fallbackRecord &&
        !fallbackRecord.isSample &&
        (!fallbackRecord.userId || fallbackRecord.userId === auth.currentUser.uid)
      ) {
        await saveSellRequestToFirestore({
          ...fallbackRecord,
          userId: auth.currentUser.uid,
          status: fallbackRecord.blockedFromApproval ? 'Rejected' : 'Submitted',
          finalPriceInr: undefined,
          inspectedAt: undefined,
          inspectionNote: undefined,
          payoutAmountInr: undefined,
          payoutRef: undefined,
          payoutDate: undefined,
        });
      } else {
        return;
      }
    }

    await updateDoc(ref, cleanPatch);
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; sell request update applied locally.');
      return;
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'not-found'
    ) {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCalibrationRecordToFirestore(
  record: CalibrationHistoryItem,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docId = record.sellRequestId || record.id;
  const path = `calibration_records/${docId}`;
  const ref = doc(db, 'calibration_records', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (record.finalPriceInr !== undefined) {
        updatePayload.finalPriceInr = Number(record.finalPriceInr);
      }
      if (record.inspectedAt !== undefined) {
        updatePayload.inspectedAt = Number(record.inspectedAt);
      }
      if (record.adminNote !== undefined) {
        updatePayload.adminNote = record.adminNote.slice(0, 400);
      }
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        id: docId,
        sellRequestId: (record.sellRequestId || docId).slice(0, 128),
        userId: (record.userId || uid).slice(0, 128),
        brand: (record.brand || 'Unknown').slice(0, 60),
        model: (record.model || 'Submitted Phone').slice(0, 120),
        storageGb: Number(record.storageGb ?? 128),
        ramGb: Number(record.ramGb ?? 8),
        ageMonths: Number(record.ageMonths ?? 12),
        condition: record.condition ?? 'Good',
        repairs: (record.repairs ?? ['none']).slice(0, 7),
        accessories: (record.accessories ?? []).slice(0, 4),
        estimatedMinInr: Number(record.estimatedMinInr ?? record.recommendedInr),
        estimatedMaxInr: Number(record.estimatedMaxInr ?? record.recommendedInr),
        recommendedInr: Number(record.recommendedInr),
        basis: (record.basis || 'admin_rules').slice(0, 40),
        ...(record.finalPriceInr !== undefined ? { finalPriceInr: Number(record.finalPriceInr) } : {}),
        ...(record.inspectedAt !== undefined ? { inspectedAt: Number(record.inspectedAt) } : {}),
        ...(record.adminNote ? { adminNote: record.adminNote.slice(0, 400) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; calibration record kept on server memory only.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCalibrationHistoryFromFirestore(): Promise<CalibrationHistoryItem[] | null> {
  if (!auth.currentUser) return null;
  const path = 'calibration_records';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    const items: CalibrationHistoryItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      items.push({
        id: docSnap.id,
        sellRequestId: typeof d.sellRequestId === 'string' ? d.sellRequestId : undefined,
        userId: typeof d.userId === 'string' ? d.userId : undefined,
        brand: String(d.brand ?? 'Unknown'),
        model: String(d.model ?? 'Unknown'),
        storageGb: Number(d.storageGb ?? 128),
        ramGb: Number(d.ramGb ?? 8),
        ageMonths: Number(d.ageMonths ?? 12),
        condition: d.condition ?? 'Good',
        repairs: Array.isArray(d.repairs) ? d.repairs : ['none'],
        accessories: Array.isArray(d.accessories) ? d.accessories : [],
        estimatedMinInr: Number(d.estimatedMinInr ?? 0),
        estimatedMaxInr: Number(d.estimatedMaxInr ?? 0),
        recommendedInr: Number(d.recommendedInr ?? 0),
        basis: String(d.basis ?? 'admin_rules'),
        finalPriceInr: typeof d.finalPriceInr === 'number' ? d.finalPriceInr : undefined,
        inspectedAt: typeof d.inspectedAt === 'number' ? d.inspectedAt : undefined,
        adminNote: typeof d.adminNote === 'string' ? d.adminNote : undefined,
        createdAt: timestampToMs(d.createdAt),
      });
    });
    items.sort((a, b) => b.createdAt - a.createdAt);
    return items;
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Firestore offline; using server memory calibration history.');
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
