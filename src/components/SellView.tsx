import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  RotateCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import {
  fetchSmartEstimate,
  type EstimateRequestPayload,
} from '../lib/estimatorApi';
import { computePhotoHashes } from '../lib/fraudApi';
import { validateServerImei } from '../lib/paymentsApi';
import type {
  AccessoryType,
  OwnershipCheckStatus,
  PhoneCondition,
  RepairType,
  ScreenState,
  SellRequestRecord,
  SmartEstimateResult,
} from '../types/navigation';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

export type SellSubmissionDraft = Omit<SellRequestRecord, 'id' | 'status' | 'submittedDate'> & {
  imeiRawForScreen?: string;
  imei2RawForScreen?: string;
  hasDualSim?: boolean;
  sellerIdLast4ForScreen?: string;
  photoHashesForScreen?: string[];
};

interface SellViewProps {
  submissions: SellRequestRecord[];
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onSubmitSellRequest: (request: SellSubmissionDraft) => Promise<string | null> | void;
  onBackHome: () => void;
}

const CONDITIONS: { grade: PhoneCondition; label: string; desc: string }[] = [
  { grade: 'Excellent', label: 'Excellent (Flawless)', desc: 'Zero scratches, 90%+ battery, looks and works like new.' },
  { grade: 'Very good', label: 'Very good (Light use)', desc: 'Screen pristine, barely visible hairline marks on frame.' },
  { grade: 'Good', label: 'Good (Normal use)', desc: 'Minor micro-scratches from daily use, 100% functional.' },
  { grade: 'Fair', label: 'Fair (Heavy use)', desc: 'Visible scratches or small dents, all hardware fully working.' },
];

const POPULAR_BRANDS = [
  'Apple',
  'Samsung',
  'OnePlus',
  'Google',
  'Xiaomi',
  'Vivo',
  'Oppo',
  'Realme',
  'Motorola',
  'Other',
];

const REPAIR_OPTIONS: { id: RepairType; label: string; impact: string }[] = [
  { id: 'none', label: 'None (All original parts)', impact: 'Full value' },
  { id: 'screen_authorized', label: 'Screen replaced (Authorized service center)', impact: '-8%' },
  { id: 'screen_third_party', label: 'Screen replaced (Third-party shop)', impact: '-18%' },
  { id: 'battery_replaced', label: 'Battery replaced', impact: '-6%' },
  { id: 'camera_repaired', label: 'Camera repaired', impact: '-12%' },
  { id: 'motherboard_repaired', label: 'Motherboard or water damage repair', impact: '-25%' },
  { id: 'other', label: 'Other component repair', impact: '-10%' },
];

const ACCESSORY_OPTIONS: { id: AccessoryType; label: string; bonus: string }[] = [
  { id: 'box', label: 'Original Box', bonus: '+3%' },
  { id: 'bill', label: 'Original Purchase Bill', bonus: '+4%' },
  { id: 'charger', label: 'Original Fast Charger', bonus: '+3%' },
  { id: 'cable', label: 'Original Charging Cable', bonus: '+1%' },
];

const STEPS = [
  { id: 1 as const, label: 'Phone details' },
  { id: 2 as const, label: 'Condition & repairs' },
  { id: 3 as const, label: 'Photos & video' },
];

function compressSellPhoto(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        resolve('');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

export function SellView({
  submissions,
  screenState,
  onChangeState,
  onSubmitSellRequest,
  onBackHome,
}: SellViewProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [brand, setBrand] = useState('Samsung');
  const [customBrand, setCustomBrand] = useState('');
  const [modelName, setModelName] = useState('');
  const [ramGb, setRamGb] = useState(8);
  const [storageGb, setStorageGb] = useState(128);
  const [boughtPrice, setBoughtPrice] = useState('');
  const [ageMonths, setAgeMonths] = useState('12');
  const [condition, setCondition] = useState<PhoneCondition>('Good');
  const [repairs, setRepairs] = useState<RepairType[]>(['none']);
  const [accessories, setAccessories] = useState<AccessoryType[]>(['box', 'bill']);
  const [description, setDescription] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [photoFiles, setPhotoFiles] = useState<string[]>([]);
  const [photoHashes, setPhotoHashes] = useState<string[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<{ name: string; url: string }[]>([]);
  const [unitPhotoUrls, setUnitPhotoUrls] = useState<string[]>([]);
  const [videoName, setVideoName] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [askingPrice, setAskingPrice] = useState('');

  const [imeiInput, setImeiInput] = useState('');
  const [validatedImeiRaw, setValidatedImeiRaw] = useState('');
  const [imeiMasked, setImeiMasked] = useState('');
  const [hasDualSim, setHasDualSim] = useState(false);
  const [imei2Input, setImei2Input] = useState('');
  const [validatedImei2Raw, setValidatedImei2Raw] = useState('');
  const [imei2Masked, setImei2Masked] = useState('');
  const [imeiCheckBusy, setImeiCheckBusy] = useState(false);
  const [imeiCheckMsg, setImeiCheckMsg] = useState('');
  const [ownershipStatus, setOwnershipStatus] = useState<OwnershipCheckStatus>('Pending check');

  // Required anti-fraud verification fields
  const [billProvided, setBillProvided] = useState(true);
  const [billRefSummary, setBillRefSummary] = useState('');
  const [sellerIdType, setSellerIdType] = useState('Aadhaar');
  const [sellerIdLast4, setSellerIdLast4] = useState('');
  const [inspectionReady, setInspectionReady] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);

  const [error, setError] = useState('');

  // Smart Estimator State
  const [smartEstimate, setSmartEstimate] = useState<SmartEstimateResult | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState('');
  const estimateTimerRef = useRef<number | null>(null);

  const effectiveBrand = brand === 'Other' && customBrand.trim() ? customBrand.trim() : brand;
  const parsedBought = Number(boughtPrice);
  const parsedAge = Number(ageMonths);

  // Debounced server-side smart estimation
  const requestEstimate = useCallback(() => {
    if (!modelName.trim()) {
      setSmartEstimate(null);
      return;
    }

    setEstimating(true);
    setEstimateError('');

    const payload: EstimateRequestPayload = {
      brand: effectiveBrand,
      model: modelName.trim(),
      storageGb,
      ramGb,
      ageMonths: Number.isFinite(parsedAge) && parsedAge >= 0 ? parsedAge : 12,
      condition,
      repairs,
      accessories,
      originalPriceInr: Number.isFinite(parsedBought) && parsedBought > 0 ? parsedBought : undefined,
      notes: description.trim() || undefined,
    };

    void fetchSmartEstimate(payload)
      .then((res) => {
        setSmartEstimate(res);
        setEstimateError('');
      })
      .catch((err) => {
        setSmartEstimate(null);
        setEstimateError(
          err instanceof Error
            ? `${err.message} Live valuation is unavailable right now — enter an asking price to submit for manual admin review.`
            : 'Live price estimator is unavailable right now — submit your phone for manual admin review.',
        );
      })
      .finally(() => {
        setEstimating(false);
      });
  }, [
    effectiveBrand,
    modelName,
    storageGb,
    ramGb,
    parsedAge,
    parsedBought,
    condition,
    repairs,
    accessories,
    description,
  ]);

  // Trigger estimate fetch on key parameter changes with 450ms debounce
  useEffect(() => {
    if (estimateTimerRef.current) window.clearTimeout(estimateTimerRef.current);
    if (!modelName.trim()) {
      setSmartEstimate(null);
      return;
    }
    estimateTimerRef.current = window.setTimeout(requestEstimate, 450);
    return () => {
      if (estimateTimerRef.current) window.clearTimeout(estimateTimerRef.current);
    };
  }, [requestEstimate, modelName]);

  const toggleRepair = (id: RepairType) => {
    if (id === 'none') {
      setRepairs(['none']);
      return;
    }
    setRepairs((prev) => {
      const filtered = prev.filter((r) => r !== 'none');
      if (filtered.includes(id)) {
        const next = filtered.filter((r) => r !== id);
        return next.length === 0 ? ['none'] : next;
      }
      return [...filtered, id];
    });
  };

  const toggleAccessory = (id: AccessoryType) => {
    setAccessories((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  if (screenState === 'loading') {
    return <LoadingState label="Loading sell form..." />;
  }

  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load the Sell screen right now. Try again to continue."
        onRetry={() => onChangeState('ready')}
      />
    );
  }

  if (screenState === 'empty') {
    return (
      <EmptyState
        title="Sell form paused in Empty preview"
        description="Switch back to Ready view to fill out the 3-step sell phone form."
        actionLabel="Return to ready view"
        onAction={() => onChangeState('ready')}
      />
    );
  }

  const validateStep1 = () => {
    if (!modelName.trim()) {
      setError('Enter your phone model name (e.g., Galaxy S22, iPhone 13).');
      return false;
    }
    setError('');
    return true;
  };

  const validateStep2 = () => {
    if (ageMonths.trim() === '' || !Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 180) {
      setError('Enter a valid phone age between 0 and 180 months.');
      return false;
    }
    if (!consentGiven) {
      setError('Please check the consent box under DPDP Act 2023 to proceed with verification.');
      return false;
    }
    const candidateImei = (validatedImeiRaw || imeiInput).replace(/\D/g, '');
    if (candidateImei.length !== 15 && !imeiMasked) {
      setError('A valid 15-digit IMEI 1 number (dial *#06#) is required before review or listing.');
      return false;
    }
    const candidateImei2 = (validatedImei2Raw || imei2Input).replace(/\D/g, '');
    if (hasDualSim) {
      if (candidateImei2.length !== 15 && !imei2Masked) {
        setError('Dual-SIM is checked: enter both 15-digit IMEI numbers (IMEI 1 and IMEI 2).');
        return false;
      }
      if (candidateImei.length === 15 && candidateImei2.length === 15 && candidateImei === candidateImei2) {
        setError('IMEI 1 and IMEI 2 cannot be identical on a Dual-SIM phone.');
        return false;
      }
    }
    if (!billProvided || billRefSummary.trim().length < 3) {
      setError('Confirm your original purchase bill and enter a brief non-PII bill summary (e.g., store & month/year).');
      return false;
    }
    const cleanIdLast4 = sellerIdLast4.replace(/[^a-zA-Z0-9]/g, '');
    if (cleanIdLast4.length !== 4) {
      setError('Enter the last 4 characters of your seller identity proof (never the full document number).');
      return false;
    }
    if (!inspectionReady) {
      setError('Confirm physical inspection readiness before approval or catalog listing.');
      return false;
    }
    setError('');
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) setStep(2);
    else if (step === 2 && validateStep2()) setStep(3);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }

    const fallbackEstimate = smartEstimate?.recommendedInr ?? (parsedBought > 0 ? Math.round(parsedBought * 0.5) : 0);
    const parsedAsking = askingPrice.trim() ? Number(askingPrice) : fallbackEstimate;

    if (!Number.isFinite(parsedAsking) || parsedAsking <= 0) {
      setError(
        smartEstimate
          ? 'Enter a valid asking price above ₹0 (or click "Use recommended").'
          : 'Live estimator could not run — enter your desired asking price in ₹ to submit for manual admin review.',
      );
      return;
    }

    const cleanModel = modelName.trim();
    const rawImeiToScreen = (validatedImeiRaw || imeiInput).replace(/\D/g, '');
    const rawImei2ToScreen = hasDualSim ? (validatedImei2Raw || imei2Input).replace(/\D/g, '') : '';
    const cleanLast4 = sellerIdLast4.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

    setSubmitBusy(true);
    setError('');
    try {
      const maybeError = await onSubmitSellRequest({
        valuationId: smartEstimate?.valuationId,
        modelName: `${effectiveBrand} ${cleanModel}`.trim(),
        brand: effectiveBrand,
        ramGb,
        storageGb,
        boughtPriceInr: Number.isFinite(parsedBought) && parsedBought > 0 ? Math.round(parsedBought) : 0,
        ageMonths: Math.round(parsedAge),
        condition,
        hasBoxAndBill: accessories.includes('box') && accessories.includes('bill'),
        description: description.trim(),
        photoNames: photoFiles,
        unitPhotoUrls: unitPhotoUrls.length > 0 ? unitPhotoUrls : undefined,
        hasVideo: Boolean(videoName),
        videoName: videoName || undefined,
        videoUrl: videoUrl || undefined,
        estimatedPriceInr: smartEstimate ? smartEstimate.recommendedInr : Math.round(parsedAsking),
        estimateMinInr: smartEstimate?.estimateMinInr,
        estimateMaxInr: smartEstimate?.estimateMaxInr,
        recommendedInr: smartEstimate?.recommendedInr,
        estimateBasis: smartEstimate?.basis ?? (estimateError ? 'manual_review' : 'admin_rules'),
        estimateReasons: smartEstimate?.reasons,
        inspectionChecklist: smartEstimate?.inspectionChecklist,
        noteRiskFlags: smartEstimate?.noteRiskFlags,
        needsManualReview: smartEstimate?.needsManualReview ?? Boolean(estimateError),
        estimateStatusMessage: smartEstimate?.statusMessage || estimateError || undefined,
        repairsList: repairs,
        accessoriesList: accessories,
        askingPriceInr: Math.round(parsedAsking),
        hasDualSim,
        imeiMasked: imeiMasked || (rawImeiToScreen.length === 15 ? `${rawImeiToScreen.slice(0, 6)}*****${rawImeiToScreen.slice(11)}` : undefined),
        imei2Masked:
          hasDualSim
            ? imei2Masked ||
              (rawImei2ToScreen.length === 15
                ? `${rawImei2ToScreen.slice(0, 6)}*****${rawImei2ToScreen.slice(11)}`
                : undefined)
            : undefined,
        ownershipStatus,
        billProvided,
        billRefSummary: billRefSummary.trim(),
        billStatus: 'pending',
        sellerIdType,
        sellerIdMasked: `****${cleanLast4}`,
        sellerIdStatus: 'pending',
        ceirStatus: 'manual_check_required',
        ceir2Status: hasDualSim ? 'manual_check_required' : undefined,
        physicalInspectionStatus: 'pending',
        groundingSummary: smartEstimate?.groundingSummary,
        groundingSourceUrls: smartEstimate?.groundingSources?.map((s) => s.url),
        consentGiven,
        payoutStatus: 'TBD',
        imeiRawForScreen: rawImeiToScreen.length === 15 ? rawImeiToScreen : undefined,
        imei2RawForScreen: hasDualSim && rawImei2ToScreen.length === 15 ? rawImei2ToScreen : undefined,
        sellerIdLast4ForScreen: cleanLast4,
        photoHashesForScreen: photoHashes,
      });

      if (typeof maybeError === 'string' && maybeError) {
        setError(maybeError);
        return;
      }

      setModelName('');
      setCustomBrand('');
      setBoughtPrice('');
      setAgeMonths('12');
      setCondition('Good');
      setRepairs(['none']);
      setAccessories(['box', 'bill']);
      setDescription('');
      setConsentGiven(false);
      photoPreviews.forEach((p) => URL.revokeObjectURL(p.url));
      setPhotoFiles([]);
      setPhotoHashes([]);
      setPhotoPreviews([]);
      setUnitPhotoUrls([]);
      setVideoName('');
      setVideoUrl('');
      setAskingPrice('');
      setImeiInput('');
      setValidatedImeiRaw('');
      setImeiMasked('');
      setHasDualSim(false);
      setImei2Input('');
      setValidatedImei2Raw('');
      setImei2Masked('');
      setImeiCheckMsg('');
      setBillProvided(true);
      setBillRefSummary('');
      setSellerIdType('Aadhaar');
      setSellerIdLast4('');
      setInspectionReady(false);
      setOwnershipStatus('Pending check');
      setSmartEstimate(null);
      setError('');
      setStep(1);
    } finally {
      setSubmitBusy(false);
    }
  };

  const filledChecks = [
    Boolean(modelName.trim()),
    ageMonths.trim() !== '' && Number.isFinite(parsedAge) && parsedAge >= 0,
    Boolean(imeiMasked || validatedImeiRaw.length === 15 || imeiInput.length === 15) &&
      (!hasDualSim || Boolean(imei2Masked || validatedImei2Raw.length === 15 || imei2Input.length === 15)) &&
      billProvided &&
      sellerIdLast4.replace(/[^a-zA-Z0-9]/g, '').length === 4 &&
      inspectionReady &&
      consentGiven,
    photoFiles.length > 0 || Boolean(askingPrice.trim()),
  ].filter(Boolean).length;

  return (
    <div className="gsm-page-enter space-y-6">
      <div>
        <p className="text-sm font-semibold text-[var(--gsm-accent)]">GetSetMobiles · Sell</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[var(--gsm-ink)] sm:text-4xl">
          Sell your phone
        </h1>
        <p className="mt-1 text-base italic text-[var(--gsm-accent)]">
          Old to you, new to someone.
        </p>
      </div>

      {/* Progress & 3-step tabs */}
      <div className="gsm-card space-y-3 p-4">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--gsm-ink-muted)]">
          <span>Step {step} of 3</span>
          <span className="tabular-nums">{filledChecks}/4 key details completed</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-400/25">
          <div
            className="h-full rounded-full bg-[var(--gsm-accent)] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>
        <div role="tablist" aria-label="Sell form steps" className="grid grid-cols-3 gap-2">
          {STEPS.map((s) => {
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setError('');
                  setStep(s.id);
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-[var(--gsm-accent-ink)]'
                    : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                }`}
              >
                {done ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <span className="font-mono text-xs">{s.id}.</span>
                )}
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main split: 3-step form + sticky smart estimate card */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-6 lg:grid-cols-[1.45fr_0.95fr] lg:items-start"
      >
        <section className="gsm-card space-y-5 p-5 sm:p-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[var(--gsm-ink)]">1. Phone details</h2>

              <div>
                <label className="block text-sm font-medium text-[var(--gsm-ink)]">
                  Brand
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {POPULAR_BRANDS.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBrand(b)}
                      className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        brand === b
                          ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-white'
                          : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
                {brand === 'Other' && (
                  <input
                    type="text"
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="Enter brand name"
                    className="mt-2 min-h-[44px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 text-sm text-[var(--gsm-ink)]"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="sell-model"
                  className="block text-sm font-medium text-[var(--gsm-ink)]"
                >
                  Model name
                </label>
                <input
                  id="sell-model"
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="e.g., Galaxy S22 Ultra, iPhone 13, OnePlus 11"
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="font-medium text-[var(--gsm-ink)]">Storage (GB)</span>
                  <select
                    value={storageGb}
                    onChange={(e) => setStorageGb(Number(e.target.value))}
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 text-sm text-[var(--gsm-ink)]"
                  >
                    {[64, 128, 256, 512, 1024].map((v) => (
                      <option key={v} value={v}>
                        {v >= 1024 ? `${v / 1024} TB` : `${v} GB`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[var(--gsm-ink)]">RAM (GB)</span>
                  <select
                    value={ramGb}
                    onChange={(e) => setRamGb(Number(e.target.value))}
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 text-sm text-[var(--gsm-ink)]"
                  >
                    {[4, 6, 8, 12, 16].map((v) => (
                      <option key={v} value={v}>
                        {v} GB
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <label
                  htmlFor="sell-bought"
                  className="block text-sm font-medium text-[var(--gsm-ink)]"
                >
                  Original purchase price in ₹ (optional, helps precision)
                </label>
                <input
                  id="sell-bought"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={boughtPrice}
                  onChange={(e) => setBoughtPrice(e.target.value)}
                  placeholder="e.g., 45000"
                  className="font-mono mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <h2 className="text-xl font-bold text-[var(--gsm-ink)]">2. Condition, repairs &amp; accessories</h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-[var(--gsm-ink)]">Age in months</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    inputMode="numeric"
                    value={ageMonths}
                    onChange={(e) => setAgeMonths(e.target.value)}
                    className="font-mono mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
                  />
                  <span className="mt-1 block text-xs text-[var(--gsm-ink-muted)]">
                    {formatPhoneAge(parsedAge || 0)}
                  </span>
                </label>

                <div>
                  <label className="block text-sm font-medium text-[var(--gsm-ink)]">
                    Overall condition grade
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as PhoneCondition)}
                    className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 text-sm text-[var(--gsm-ink)]"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c.grade} value={c.grade}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-[var(--gsm-ink-muted)]">
                    {CONDITIONS.find((c) => c.grade === condition)?.desc}
                  </p>
                </div>
              </div>

              {/* Repairs / Parts Replaced */}
              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--gsm-ink)]">
                  Repairs or replaced parts
                </span>
                <p className="text-xs text-[var(--gsm-ink-muted)]">
                  Disclose all repairs for an accurate estimate. Admin verifies hardware during physical inspection.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {REPAIR_OPTIONS.map((r) => {
                    const selected = repairs.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleRepair(r.id)}
                        className={`flex min-h-[44px] items-center justify-between rounded-xl border p-2.5 text-left text-xs transition-colors ${
                          selected
                            ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)]'
                            : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                        }`}
                      >
                        <span className="font-semibold">{r.label}</span>
                        <span className="font-mono text-[11px] font-bold text-[var(--gsm-accent)]">
                          {r.impact}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accessories Included */}
              <div className="space-y-2">
                <span className="block text-sm font-medium text-[var(--gsm-ink)]">
                  Original accessories included (adds bonus)
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {ACCESSORY_OPTIONS.map((a) => {
                    const selected = accessories.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleAccessory(a.id)}
                        className={`flex min-h-[44px] flex-col justify-center rounded-xl border p-2 text-center text-xs transition-colors ${
                          selected
                            ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent)] text-white'
                            : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                        }`}
                      >
                        <span className="font-semibold">{a.label}</span>
                        <span className="text-[10px] opacity-80">{a.bonus}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="sell-desc"
                  className="block text-sm font-medium text-[var(--gsm-ink)]"
                >
                  Notes or marks (optional)
                </label>
                <textarea
                  id="sell-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe screen condition, battery health, or accessories included"
                  className="mt-1.5 w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--gsm-ink)]"
                />
              </div>

              {/* Consent checkbox required under DPDP Act 2023 before using personal/device data */}
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3.5 text-xs text-[var(--gsm-ink)]">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--gsm-border)] accent-[var(--gsm-accent)]"
                />
                <span>
                  I consent to GetSetMobiles processing my personal contact details, device IMEI, and valuation details for fair market valuation and physical inspection review under India&apos;s DPDP Act 2023.
                </span>
              </label>

              {/* Required IMEI, purchase bill, seller ID & inspection readiness */}
              <div className="space-y-3 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--gsm-accent)]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[var(--gsm-ink)]">
                    Required Anti-Fraud &amp; Ownership Verification
                  </h3>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--gsm-ink-muted)]">
                  Every phone must pass IMEI (CEIR / Sanchar Saathi), original purchase bill, seller
                  identity proof, and physical inspection before Admin can approve or list it.
                  Full IMEI and seller IDs are NEVER sent to web search.
                </p>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="sell-imei"
                      className="block text-xs font-semibold text-[var(--gsm-ink)]"
                    >
                      15-digit IMEI 1 (required, dial *#06#)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--gsm-ink)]">
                      <input
                        type="checkbox"
                        checked={hasDualSim}
                        disabled={!consentGiven}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setHasDualSim(checked);
                          if (!checked) {
                            setImei2Input('');
                            setValidatedImei2Raw('');
                            setImei2Masked('');
                          }
                          setImeiCheckMsg('');
                        }}
                        className="h-3.5 w-3.5 rounded border-[var(--gsm-border)] accent-[var(--gsm-accent)]"
                      />
                      Dual-SIM / eSIM (IMEI 2 present)
                    </label>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="sell-imei"
                      type="text"
                      inputMode="numeric"
                      maxLength={15}
                      disabled={!consentGiven}
                      value={imeiInput}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '').slice(0, 15);
                        setImeiInput(clean);
                        setValidatedImeiRaw('');
                        setImeiMasked('');
                        setImeiCheckMsg('');
                      }}
                      placeholder="Enter 15-digit IMEI 1 (only authorised admin can view)"
                      className="font-mono min-h-[44px] flex-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-sm text-[var(--gsm-ink)] disabled:opacity-60"
                    />
                    {hasDualSim && (
                      <input
                        id="sell-imei-2"
                        type="text"
                        inputMode="numeric"
                        maxLength={15}
                        disabled={!consentGiven}
                        value={imei2Input}
                        aria-label="15-digit IMEI 2"
                        onChange={(e) => {
                          const clean = e.target.value.replace(/\D/g, '').slice(0, 15);
                          setImei2Input(clean);
                          setValidatedImei2Raw('');
                          setImei2Masked('');
                          setImeiCheckMsg('');
                        }}
                        placeholder="Enter 15-digit IMEI 2 (required for Dual-SIM)"
                        className="font-mono min-h-[44px] flex-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-sm text-[var(--gsm-ink)] disabled:opacity-60"
                      />
                    )}
                    <button
                      type="button"
                      disabled={
                        imeiCheckBusy ||
                        !consentGiven ||
                        (imeiInput.length !== 15 && !validatedImeiRaw) ||
                        (hasDualSim && imei2Input.length !== 15 && !validatedImei2Raw)
                      }
                      onClick={() => {
                        const raw1 = (imeiInput || validatedImeiRaw).replace(/\D/g, '');
                        const raw2 = hasDualSim ? (imei2Input || validatedImei2Raw).replace(/\D/g, '') : undefined;
                        setImeiCheckBusy(true);
                        setImeiCheckMsg('');
                        void validateServerImei(raw1, raw2)
                          .then((res) => {
                            setValidatedImeiRaw(raw1);
                            setImeiMasked(res.imeiMasked);
                            if (res.imei2Masked && raw2) {
                              setValidatedImei2Raw(raw2);
                              setImei2Masked(res.imei2Masked);
                            }
                            setOwnershipStatus(res.ownershipStatus);
                            setImeiInput('');
                            if (hasDualSim) setImei2Input('');
                            setImeiCheckMsg(
                              hasDualSim
                                ? 'Both IMEI 1 & IMEI 2 passed Luhn check (restricted to authorised admin; CEIR & duplicate checks run on submit).'
                                : 'IMEI passed Luhn check (restricted to authorised admin; CEIR & duplicate check runs on submit).',
                            );
                          })
                          .catch((err) => {
                            setImeiCheckMsg(
                              err instanceof Error ? err.message : 'IMEI format check failed.',
                            );
                          })
                          .finally(() => setImeiCheckBusy(false));
                      }}
                      className="gsm-btn gsm-btn-outline min-h-[44px] shrink-0 text-xs sm:text-sm disabled:opacity-50"
                    >
                      {imeiCheckBusy ? 'Checking...' : 'Validate IMEI'}
                    </button>
                  </div>
                  {imeiCheckMsg && (
                    <p role="status" className="mt-1 text-xs font-medium text-[var(--gsm-accent)]">
                      {imeiCheckMsg}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[var(--gsm-ink)]">
                      <input
                        type="checkbox"
                        checked={billProvided}
                        onChange={(e) => setBillProvided(e.target.checked)}
                        className="h-4 w-4 rounded border-[var(--gsm-border)] accent-[var(--gsm-accent)]"
                      />
                      Original purchase bill available (required)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={billRefSummary}
                      onChange={(e) => setBillRefSummary(e.target.value)}
                      placeholder="Store / retailer & month-year (e.g. Flipkart Aug 2024)"
                      aria-label="Purchase bill summary"
                      className="min-h-[42px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-xs text-[var(--gsm-ink)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="seller-id-last4"
                      className="block text-xs font-semibold text-[var(--gsm-ink)]"
                    >
                      Seller ID type &amp; last 4 chars only
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={sellerIdType}
                        onChange={(e) => setSellerIdType(e.target.value)}
                        aria-label="Seller identity document type"
                        className="min-h-[42px] rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-2.5 text-xs text-[var(--gsm-ink)]"
                      >
                        <option value="Aadhaar">Aadhaar</option>
                        <option value="PAN">PAN</option>
                        <option value="Driving Licence">Driving Licence</option>
                        <option value="Passport">Passport</option>
                        <option value="Voter ID">Voter ID</option>
                      </select>
                      <input
                        id="seller-id-last4"
                        type="text"
                        maxLength={4}
                        value={sellerIdLast4}
                        onChange={(e) =>
                          setSellerIdLast4(
                            e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4),
                          )
                        }
                        placeholder="Last 4 (e.g. 4821)"
                        className="font-mono min-h-[42px] flex-1 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] px-3 text-xs text-[var(--gsm-ink)]"
                      />
                    </div>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-3 text-xs text-[var(--gsm-ink)]">
                  <input
                    type="checkbox"
                    checked={inspectionReady}
                    onChange={(e) => setInspectionReady(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--gsm-border)] accent-[var(--gsm-accent)]"
                  />
                  <span>
                    I understand a technician must complete <strong>physical inspection</strong> and
                    verify my original bill, government ID, and CEIR status before approval or sale.
                  </span>
                </label>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[var(--gsm-ink)]">3. Photos and video</h2>

              <label className="block rounded-xl border border-dashed border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-4 text-sm">
                <span className="flex items-center gap-2 font-semibold text-[var(--gsm-ink)]">
                  <Upload className="h-4 w-4 text-[var(--gsm-accent)]" aria-hidden="true" />
                  Phone photos (front first, then back and edges)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    const selected = Array.from(e.target.files ?? []).slice(0, 6);
                    photoPreviews.forEach((p) => URL.revokeObjectURL(p.url));
                    setPhotoFiles(selected.map((f) => f.name));
                    setPhotoPreviews(
                      selected.map((f) => ({ name: f.name, url: URL.createObjectURL(f) })),
                    );
                    void computePhotoHashes(selected).then(setPhotoHashes);
                    void Promise.all(selected.map(compressSellPhoto)).then((urls) =>
                      setUnitPhotoUrls(urls.filter(Boolean)),
                    );
                  }}
                  className="mt-3 block w-full text-xs text-[var(--gsm-ink-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--gsm-accent)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
                />
                {photoPreviews.length > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {photoPreviews.map((preview, idx) => (
                      <div
                        key={`${preview.name}-${idx}`}
                        className="overflow-hidden rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-1"
                      >
                        <div className="flex h-20 w-full items-center justify-center rounded-lg bg-[var(--gsm-surface-photo)] p-1">
                          <img
                            src={preview.url}
                            alt={`Upload preview: ${preview.name}`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <p className="mt-1 truncate text-[10px] font-medium text-[var(--gsm-ink-muted)]">
                          {preview.name}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </label>

              <label className="block rounded-xl border border-dashed border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-4 text-sm">
                <span className="flex items-center gap-2 font-semibold text-[var(--gsm-ink)]">
                  <Upload className="h-4 w-4 text-[var(--gsm-accent)]" aria-hidden="true" />
                  Short phone video (optional)
                </span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    setVideoName(file?.name ?? '');
                    setVideoUrl(file ? URL.createObjectURL(file) : '');
                  }}
                  className="mt-3 block w-full text-xs text-[var(--gsm-ink-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--gsm-accent)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
                />
                {videoName && (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs text-[var(--gsm-ink)]">Selected: {videoName}</p>
                    {videoUrl && (
                      <video
                        src={videoUrl}
                        controls
                        className="max-h-40 w-full rounded-lg border border-[var(--gsm-border)] bg-black"
                      />
                    )}
                  </div>
                )}
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--gsm-border)] pt-4">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => {
                setError('');
                setStep((prev) => (prev === 3 ? 2 : 1));
              }}
              className="gsm-btn gsm-btn-outline disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>

            {step < 3 ? (
              <button type="button" onClick={handleNext} className="gsm-btn gsm-btn-primary">
                Next step
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button type="submit" disabled={submitBusy} className="gsm-btn gsm-btn-primary disabled:opacity-60">
                {submitBusy ? 'Screening & submitting...' : 'Submit for review'}
              </button>
            )}
          </div>
        </section>

        {/* Side Smart Price Estimator Card (Sticky & Real-Time) */}
        <aside className="gsm-card space-y-4 p-5 sm:p-6 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--gsm-accent)]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Smart Price Estimator</h2>
            </div>
            {estimating && (
              <RotateCw className="h-4 w-4 animate-spin text-[var(--gsm-accent)]" aria-hidden="true" />
            )}
          </div>

          <div className="gsm-card-muted space-y-3 p-4">
            <div>
              <p className="text-xs font-medium text-[var(--gsm-ink-muted)]">
                Estimated Price Range
              </p>
              {smartEstimate ? (
                <div className="mt-1">
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--gsm-accent)]">
                    {formatInr(smartEstimate.estimateMinInr)} – {formatInr(smartEstimate.estimateMaxInr)}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--gsm-ink-muted)]">
                    Recommended: <strong className="font-semibold text-[var(--gsm-ink)]">{formatInr(smartEstimate.recommendedInr)}</strong>
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-sm font-medium text-[var(--gsm-ink-muted)]">
                  Enter model &amp; condition to see live range
                </p>
              )}
            </div>

            {smartEstimate && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                    smartEstimate.isRoughEstimate
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                      : smartEstimate.basis === 'past_sales'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]'
                  }`}
                >
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  {smartEstimate.isRoughEstimate
                    ? 'Rough estimate'
                    : smartEstimate.basis === 'past_sales'
                      ? `Grounded in ${smartEstimate.sampleSalesCount} sales`
                      : 'Search & rule estimate'}
                </span>
                {smartEstimate.groundingDate && (
                  <span className="text-[11px] text-[var(--gsm-ink-muted)]">
                    Checked {new Date(smartEstimate.groundingDate).toLocaleDateString('en-IN')}
                  </span>
                )}
              </div>
            )}

            {smartEstimate?.groundingNotice && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-[var(--gsm-warning-ink)]">
                {smartEstimate.groundingNotice}
              </div>
            )}

            {/* Simple Bullet Reasons */}
            {smartEstimate?.reasons && smartEstimate.reasons.length > 0 && (
              <div className="space-y-1.5 border-t border-[var(--gsm-border)] pt-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gsm-ink)]">
                  Valuation reasons
                </p>
                <ul className="space-y-1 text-xs text-[var(--gsm-ink-muted)]">
                  {smartEstimate.reasons.map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="mt-1 block h-1 w-1 shrink-0 rounded-full bg-[var(--gsm-accent)]" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {smartEstimate?.noteRiskFlags && smartEstimate.noteRiskFlags.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-bold">Notes highlight items for technician check:</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  {smartEstimate.noteRiskFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}

            {smartEstimate?.inspectionChecklist && smartEstimate.inspectionChecklist.length > 0 && (
              <details className="rounded-lg border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-2 text-[11px]">
                <summary className="cursor-pointer font-semibold text-[var(--gsm-ink)]">
                  Technician inspection checklist ({smartEstimate.inspectionChecklist.length} checks)
                </summary>
                <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-[var(--gsm-ink-muted)]">
                  {smartEstimate.inspectionChecklist.map((check, i) => (
                    <li key={i}>{check}</li>
                  ))}
                </ul>
              </details>
            )}

            {(smartEstimate?.needsManualReview || smartEstimate?.statusMessage) && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <span>
                  <strong>Manual review flagged:</strong>{' '}
                  {smartEstimate.statusMessage ||
                    'This device requires physical technician verification before confirming the final price.'}
                </span>
              </div>
            )}

            {(smartEstimate?.groundingSummary || (smartEstimate?.groundingSources && smartEstimate.groundingSources.length > 0)) && (
              <div className="space-y-1.5 rounded-lg border border-[var(--gsm-border)] bg-[var(--gsm-surface)] p-2.5 text-[11px]">
                <p className="font-bold text-[var(--gsm-ink)]">
                  Live market price reference (Google Search)
                  {smartEstimate.groundingDate
                    ? ` · ${new Date(smartEstimate.groundingDate).toLocaleDateString('en-IN')}`
                    : ''}
                </p>
                {smartEstimate.groundingSummary && (
                  <p className="text-[var(--gsm-ink-muted)]">{smartEstimate.groundingSummary}</p>
                )}
                {smartEstimate.groundingSources && smartEstimate.groundingSources.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {smartEstimate.groundingSources.map((src, idx) => (
                      <li key={idx}>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[var(--gsm-accent-text)] underline hover:opacity-80"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[230px]">{src.title || src.url}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-start gap-1.5 rounded-lg bg-[var(--gsm-surface)] p-2 text-[11px] text-[var(--gsm-ink-muted)]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--gsm-accent)]" aria-hidden="true" />
              <span>
                <strong>Negotiable:</strong> Admin sets the final price after physical &amp; diagnostic inspection.
              </span>
            </div>

            {estimateError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                <span>{estimateError}</span>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="sell-asking"
                className="block text-sm font-medium text-[var(--gsm-ink)]"
              >
                Your asking price (₹)
              </label>
              {smartEstimate && (
                <button
                  type="button"
                  onClick={() => setAskingPrice(String(smartEstimate.recommendedInr))}
                  className="text-xs font-semibold text-[var(--gsm-accent)] underline hover:opacity-80"
                >
                  Use recommended ({formatInr(smartEstimate.recommendedInr)})
                </button>
              )}
            </div>
            <input
              id="sell-asking"
              type="number"
              min={1}
              inputMode="numeric"
              value={askingPrice}
              onChange={(e) => setAskingPrice(e.target.value)}
              placeholder={smartEstimate ? String(smartEstimate.recommendedInr) : 'Enter your desired price'}
              className="font-mono mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3.5 text-sm text-[var(--gsm-ink)]"
            />
          </div>

          {step === 3 ? (
            <button type="submit" disabled={submitBusy} className="gsm-btn gsm-btn-secondary w-full disabled:opacity-60">
              {submitBusy ? 'Screening & submitting...' : 'Submit phone for review'}
            </button>
          ) : (
            <button type="button" onClick={handleNext} className="gsm-btn gsm-btn-outline w-full">
              Continue to step {step + 1}
            </button>
          )}
        </aside>
      </form>

      {/* My submissions */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-[var(--gsm-ink)]">My submissions</h2>
          <button type="button" onClick={onBackHome} className="gsm-btn gsm-btn-outline text-sm">
            Back to browse
          </button>
        </div>
        {submissions.length === 0 ? (
          <EmptyState
            title="No sell requests yet"
            description="Submit your phone above and it will appear here and in the Admin Requests queue."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {submissions.map((item) => (
              <article key={item.id} className="gsm-card space-y-2 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[var(--gsm-ink)]">{item.modelName}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {(item.isSample || item.submittedDate === 'Sample entry') && (
                        <span className="rounded-md bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--gsm-ink-muted)]">
                          Sample data
                        </span>
                      )}
                      {item.needsManualReview && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                          Manual review
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-[var(--gsm-ink-muted)]">{item.id}</span>
                </div>
                <p className="text-xs text-[var(--gsm-ink-muted)]">
                  {item.ramGb} GB RAM · {item.storageGb} GB · {formatPhoneAge(item.ageMonths)} ·{' '}
                  {item.condition}
                </p>

                {item.estimateMinInr && item.estimateMaxInr ? (
                  <p className="font-mono text-xs text-[var(--gsm-accent)]">
                    Est. Range: {formatInr(item.estimateMinInr)} – {formatInr(item.estimateMaxInr)} (Rec: {formatInr(item.recommendedInr ?? item.estimatedPriceInr)})
                  </p>
                ) : (
                  <p className="font-mono text-xs text-[var(--gsm-accent)]">
                    Est. Value: {formatInr(item.estimatedPriceInr)}
                  </p>
                )}

                <p className="font-mono text-lg font-bold tabular-nums text-[var(--gsm-ink)]">
                  Asking: {formatInr(item.askingPriceInr)}
                </p>

                {item.finalPriceInr && (
                  <div className="rounded-lg bg-emerald-500/15 p-2 text-xs">
                    <p className="font-bold text-emerald-800 dark:text-emerald-200">
                      Final Inspected Price: {formatInr(item.finalPriceInr)}
                    </p>
                    {item.inspectionNote && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        {item.inspectionNote}
                      </p>
                    )}
                  </div>
                )}

                <p className="text-sm font-semibold text-[var(--gsm-accent)]">
                  Status: {item.status}
                </p>
                <p className="text-[11px] text-[var(--gsm-ink-muted)]">
                  Ownership: {item.ownershipStatus || 'Pending check'} · IMEI, bill &amp; ID docs restricted to authorised admin
                </p>
                {(item.ceirStatus || item.billStatus || item.sellerIdStatus || item.physicalInspectionStatus) && (
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                    {item.ceirStatus && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        CEIR 1: {item.ceirStatus.replace(/_/g, ' ')}
                      </span>
                    )}
                    {item.hasDualSim && item.ceir2Status && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        CEIR 2: {item.ceir2Status.replace(/_/g, ' ')}
                      </span>
                    )}
                    {item.ceirCheckedAt && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        CEIR date: {new Date(item.ceirCheckedAt).toLocaleDateString('en-IN')}
                      </span>
                    )}
                    {item.billStatus && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        Bill check: {item.billStatus}
                      </span>
                    )}
                    {item.sellerIdStatus && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        ID check: {item.sellerIdStatus}
                      </span>
                    )}
                    {item.physicalInspectionStatus && (
                      <span className="rounded-md bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[var(--gsm-ink)]">
                        Inspection: {item.physicalInspectionStatus}
                      </span>
                    )}
                  </div>
                )}
                {item.blockedFromApproval && item.blockReasons && item.blockReasons.length > 0 && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-900 dark:text-rose-200">
                    <p className="font-bold">Blocked from approval/listing:</p>
                    <ul className="mt-0.5 list-disc pl-4 text-[11px]">
                      {item.blockReasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {item.repairsList && item.repairsList.length > 0 && !item.repairsList.includes('none') && (
                  <p className="text-xs text-[var(--gsm-ink-muted)]">
                    Repairs: {item.repairsList.map((r) => r.replace(/_/g, ' ')).join(', ')}
                  </p>
                )}
                <p className="text-xs text-[var(--gsm-ink-muted)]">
                  Payment record: {item.payoutStatus || 'TBD'}
                  {item.payoutAmountInr ? ` · ${formatInr(item.payoutAmountInr)}` : ''}
                  {item.payoutRef ? ` · Ref ${item.payoutRef}` : ''}
                </p>
                {item.changesRequestedNote && (
                  <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-[var(--gsm-warning-ink)]">
                    <strong>Changes requested by admin:</strong> {item.changesRequestedNote}
                  </p>
                )}
                {item.statusNote && (
                  <p className="text-xs text-[var(--gsm-ink)]">{item.statusNote}</p>
                )}
                {item.rejectReason && (
                  <p className="text-xs text-[var(--gsm-ink-muted)]">
                    Reason: {item.rejectReason}
                  </p>
                )}
                <p className="text-xs text-[var(--gsm-ink-muted)]">
                  Submitted {item.submittedDate}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
