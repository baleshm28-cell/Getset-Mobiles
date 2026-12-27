import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Home,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  Smartphone,
  Store,
  Truck,
  Briefcase,
} from 'lucide-react';
import { formatInr, formatPhoneAge } from '../data/samplePhones';
import { checkDeliveryPin, type DeliveryCheckPayload } from '../lib/operationsApi';
import {
  createServerPaymentOrder,
  fetchPaymentConfig,
  loadRazorpayCheckoutScript,
  markServerPaymentFailed,
  markServerPaymentPending,
  requestSimulatedSignature,
  verifyServerPayment,
  type PaymentConfigResponse,
  type ServerOrderPayload,
} from '../lib/paymentsApi';
import type {
  PaymentMethod,
  PhoneItem,
  ScreenState,
  ShopProfile,
} from '../types/navigation';
import { PhoneDuo } from './PhoneVisual';
import { EmptyState, ErrorState, LoadingState } from './StatePanel';

export type CheckoutMode = 'buy' | 'reserve' | 'balance';

export const CHECKOUT_STEPS = [
  { id: 1 as const, label: 'Review' },
  { id: 2 as const, label: 'Details' },
  { id: 3 as const, label: 'Payment' },
  { id: 4 as const, label: 'Confirmed' },
];

export function CheckoutProgressBar({
  currentStep,
  onSelectStep,
}: {
  currentStep: 1 | 2 | 3 | 4;
  onSelectStep?: (step: 1 | 2 | 3) => void;
}) {
  return (
    <nav aria-label="Checkout progress" className="w-full">
      <ol className="grid grid-cols-4 gap-2 sm:gap-3">
        {CHECKOUT_STEPS.map((st) => {
          const isCompleted = st.id < currentStep;
          const isCurrent = st.id === currentStep;
          const canClick = Boolean(onSelectStep && st.id < currentStep && st.id <= 3);
          return (
            <li key={st.id}>
              <button
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onSelectStep?.(st.id as 1 | 2 | 3)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex w-full flex-col items-start gap-1.5 rounded-lg border px-2.5 py-2 text-left transition-colors sm:px-3.5 sm:py-2.5 ${
                  isCurrent
                    ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)]'
                    : isCompleted
                      ? 'border-[var(--gsm-success-ink)]/40 bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface)] text-[var(--gsm-ink-muted)] opacity-75'
                } ${canClick ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span className="font-mono text-[11px] font-semibold tabular-nums">
                  {isCompleted ? `✓ Step ${st.id}` : `Step ${st.id}`}
                </span>
                <span className="truncate font-display text-sm font-bold tracking-wide sm:text-base">
                  {st.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

interface CheckoutViewProps {
  phone: PhoneItem | undefined;
  mode: CheckoutMode;
  isOwnReservation: boolean;
  shopProfile?: ShopProfile | null;
  screenState: ScreenState;
  onChangeState: (state: ScreenState) => void;
  onBack: () => void;
  onPaymentVerified: (serverOrder: ServerOrderPayload) => void;
  onPaymentOutcome: (status: 'failed' | 'pending', message: string) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => {
  open: () => void;
  on: (event: string, cb: (resp: Record<string, unknown>) => void) => void;
};

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Other State / UT',
];

type FulfillmentType = 'delivery' | 'pickup';
type AddressLabelType = 'Home' | 'Work';

export function CheckoutView({
  phone,
  mode,
  isOwnReservation,
  shopProfile,
  screenState,
  onChangeState,
  onBack,
  onPaymentVerified,
  onPaymentOutcome,
}: CheckoutViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [streetLine, setStreetLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [fulfillment, setFulfillment] = useState<FulfillmentType>('delivery');
  const [addressType, setAddressType] = useState<AddressLabelType>('Home');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [pinCheckBusy, setPinCheckBusy] = useState(false);
  const [pinCheckError, setPinCheckError] = useState('');
  const [pinCheckResult, setPinCheckResult] = useState<DeliveryCheckPayload | null>(null);
  const [reservationTermsAccepted, setReservationTermsAccepted] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const cleanNameVal = customerName.trim();
  const cleanMobileVal = mobile.replace(/\D/g, '');
  const cleanReserveAddrVal = address.trim();
  const cleanStreetVal = streetLine.trim();
  const cleanCityVal = city.trim();
  const cleanPinVal = pinCode.trim();

  const fieldErrors = {
    name: cleanNameVal.length < 2 ? 'Enter your full name (at least 2 characters).' : '',
    mobile: !/^\d{10}$/.test(cleanMobileVal) ? 'Enter a valid 10-digit Indian mobile number.' : '',
    reserveAddress:
      cleanReserveAddrVal.length < 5 ? 'Enter your house/street, city and state.' : '',
    street:
      cleanStreetVal.length < 5 ? 'Enter flat/house number, building, street or area.' : '',
    city: cleanCityVal.length < 2 ? 'Enter your city or town.' : '',
    state: !stateName ? 'Select your state or UT.' : '',
    pin: !/^\d{6}$/.test(cleanPinVal) ? 'Enter a valid 6-digit delivery PIN code.' : '',
  };

  const pickupAddressLabel = shopProfile?.fullAddress
    ? `Shop pickup: ${shopProfile.shopName}, ${shopProfile.fullAddress}`
    : 'Shop pickup (exact shop address & timings TBD)';

  const formattedDeliveryAddress =
    fulfillment === 'pickup'
      ? pickupAddressLabel
      : [
          `${addressType}: ${cleanStreetVal}`,
          landmark.trim() ? `Near ${landmark.trim()}` : '',
          [cleanCityVal, stateName].filter(Boolean).join(', '),
          cleanPinVal ? `PIN ${cleanPinVal}` : '',
        ]
          .filter(Boolean)
          .join(' · ');

  useEffect(() => {
    let active = true;
    fetchPaymentConfig()
      .then((res) => {
        if (active) setConfig(res);
      })
      .catch(() => {
        if (active) setConfig(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (screenState === 'loading') {
    return <LoadingState label="Preparing checkout..." />;
  }

  if (screenState === 'error') {
    return (
      <ErrorState
        description="Could not load checkout right now. Use Try again to continue."
        onRetry={() => onChangeState('ready')}
      />
    );
  }

  if (!phone || screenState === 'empty') {
    return (
      <EmptyState
        title="No phone selected for checkout"
        description="Pick an available phone from Home or Cart to buy or reserve."
        actionLabel="Browse phones"
        onAction={onBack}
      />
    );
  }

  const canProceed =
    (mode === 'balance' && phone.status === 'Reserved' && isOwnReservation) ||
    (mode !== 'balance' && phone.status === 'Available');

  const estimatedDue =
    mode === 'reserve'
      ? 500
      : mode === 'balance'
        ? Math.max(0, phone.priceInr - 500)
        : phone.priceInr;

  const heading =
    mode === 'reserve'
      ? 'Reserve for ₹500'
      : mode === 'balance'
        ? 'Pay remaining balance'
        : 'Checkout';

  function validateForm(): {
    cleanPin: string;
    customerInfo?: { customerName: string; mobile: string; address: string };
  } | null {
    if (!canProceed) {
      setError('This phone is not available for this action.');
      return null;
    }

    if (mode === 'reserve') {
      setTouched({ name: true, mobile: true, reserveAddress: true });
      if (fieldErrors.name) {
        setError(fieldErrors.name);
        return null;
      }
      if (fieldErrors.mobile) {
        setError(fieldErrors.mobile);
        return null;
      }
      if (fieldErrors.reserveAddress) {
        setError(fieldErrors.reserveAddress);
        return null;
      }
      if (!reservationTermsAccepted) {
        setError('Please read and agree to the 24-hour reservation and cancellation rules before paying ₹500.');
        return null;
      }
      return {
        cleanPin: '',
        customerInfo: {
          customerName: cleanNameVal,
          mobile: cleanMobileVal,
          address: cleanReserveAddrVal,
        },
      };
    }

    // Buying & balance payment: require interactive buyer details (and full address for Home delivery)
    setTouched({
      name: true,
      mobile: true,
      ...(fulfillment === 'delivery'
        ? { street: true, city: true, state: true, pin: true }
        : {}),
    });

    if (fieldErrors.name) {
      setError(fieldErrors.name);
      return null;
    }
    if (fieldErrors.mobile) {
      setError(fieldErrors.mobile);
      return null;
    }

    if (fulfillment === 'delivery') {
      if (fieldErrors.street) {
        setError(fieldErrors.street);
        return null;
      }
      if (fieldErrors.city) {
        setError(fieldErrors.city);
        return null;
      }
      if (fieldErrors.state) {
        setError(fieldErrors.state);
        return null;
      }
      if (fieldErrors.pin) {
        setError(fieldErrors.pin);
        return null;
      }
      return {
        cleanPin: cleanPinVal,
        customerInfo: {
          customerName: cleanNameVal,
          mobile: cleanMobileVal,
          address: formattedDeliveryAddress.slice(0, 400),
        },
      };
    }

    return {
      cleanPin: '',
      customerInfo: {
        customerName: cleanNameVal,
        mobile: cleanMobileVal,
        address: pickupAddressLabel.slice(0, 400),
      },
    };
  }

  async function handleCheckDeliveryPin() {
    setPinCheckError('');
    setPinCheckResult(null);
    const clean = pinCode.trim();
    if (!/^\d{6}$/.test(clean)) {
      setPinCheckError('Enter a valid 6-digit PIN code first.');
      return;
    }
    setPinCheckBusy(true);
    try {
      const result = await checkDeliveryPin(clean);
      setPinCheckResult(result);
    } catch (err) {
      setPinCheckError(
        err instanceof Error ? err.message : 'Could not check delivery PIN right now.',
      );
    } finally {
      setPinCheckBusy(false);
    }
  }

  async function runRazorpayFlow(
    order: ServerOrderPayload,
    keyId: string,
    customer?: { customerName: string; mobile: string },
  ) {
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !('Razorpay' in window)) {
      await markServerPaymentFailed(
        order.internalOrderId,
        'Razorpay Checkout script failed to load. Lock released.',
      );
      onPaymentOutcome(
        'failed',
        'Could not load Razorpay Checkout. Your order was NOT confirmed and the phone lock was released.',
      );
      return;
    }

    const Razorpay = (window as unknown as { Razorpay: RazorpayConstructor }).Razorpay;
    const rzp = new Razorpay({
      key: keyId,
      amount: order.amountPaise,
      currency: order.currency,
      name: 'GetSetMobiles',
      description: `${order.phoneName} (${order.mode})`,
      order_id: order.providerOrderId,
      prefill: customer ? { name: customer.customerName, contact: customer.mobile } : undefined,
      modal: {
        ondismiss: async () => {
          try {
            await markServerPaymentFailed(
              order.internalOrderId,
              'Payment cancelled before completion. Phone lock released.',
            );
          } catch {
            // Ignore secondary error
          }
          onPaymentOutcome(
            'failed',
            'Payment window closed before completion. No order was confirmed and the phone lock was released.',
          );
        },
      },
      handler: async (resp: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          const verified = await verifyServerPayment({
            internalOrderId: order.internalOrderId,
            razorpayOrderId: resp.razorpay_order_id,
            razorpayPaymentId: resp.razorpay_payment_id,
            razorpaySignature: resp.razorpay_signature,
          });
          onPaymentVerified(verified.order);
        } catch (err) {
          onPaymentOutcome(
            'failed',
            err instanceof Error
              ? err.message
              : 'Server verification rejected the payment signature. Lock released.',
          );
        }
      },
    });

    rzp.on('payment.failed', async () => {
      try {
        await markServerPaymentFailed(
          order.internalOrderId,
          'Razorpay reported payment failure. Lock released.',
        );
      } catch {
        // Ignore
      }
      onPaymentOutcome(
        'failed',
        'Payment failed at the gateway. Order was NOT confirmed and the phone lock was released.',
      );
    });

    rzp.open();
  }

  async function executePaymentAction(
    outcome: 'verify' | 'fail' | 'pending' | 'tampered_sig',
  ) {
    if (!phone) return;
    setError('');
    const valid = validateForm();
    if (!valid) return;

    setBusy(true);
    try {
      const created = await createServerPaymentOrder({
        phoneId: phone.id,
        mode,
        paymentMethod,
        pinCode: valid.cleanPin || undefined,
        customerInfo: valid.customerInfo,
        reservationTermsAccepted: mode === 'reserve' ? reservationTermsAccepted : undefined,
      });

      if (outcome === 'verify' && created.order.engineMode === 'razorpay_test' && created.keyId) {
        await runRazorpayFlow(created.order, created.keyId, valid.customerInfo);
        return;
      }

      if (outcome === 'fail') {
        const failed = await markServerPaymentFailed(
          created.order.internalOrderId,
          'Simulated payment failure — order NOT confirmed and phone lock released.',
        );
        onPaymentOutcome('failed', failed.order.note);
        return;
      }

      if (outcome === 'pending') {
        const pending = await markServerPaymentPending(created.order.internalOrderId);
        onPaymentOutcome('pending', pending.order.note);
        return;
      }

      // Server Test Simulator verification path (same HMAC verification check)
      const signed = await requestSimulatedSignature(created.order.internalOrderId);
      const sigToSend =
        outcome === 'tampered_sig' ? '0'.repeat(64) : signed.razorpaySignature;

      const verified = await verifyServerPayment({
        internalOrderId: created.order.internalOrderId,
        razorpayOrderId: signed.razorpayOrderId,
        razorpayPaymentId: signed.razorpayPaymentId,
        razorpaySignature: sigToSend,
      });

      onPaymentVerified(verified.order);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment action failed.';
      if (outcome === 'tampered_sig') {
        onPaymentOutcome('failed', msg);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      if (!canProceed) {
        setError('This phone is not available for this action.');
        return;
      }
      setError('');
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (step === 2) {
      setError('');
      const valid = validateForm();
      if (!valid) return;
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    void executePaymentAction('verify');
  };

  const isSimulator = config?.mode !== 'razorpay_test';

  return (
    <div className="gsm-page-enter space-y-6">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--gsm-accent-text)]">
            {mode === 'reserve'
              ? 'Reservation checkout'
              : mode === 'balance'
                ? 'Balance settlement'
                : 'Express order checkout'}
          </p>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-[var(--gsm-ink)] sm:text-5xl">
            {heading}
          </h1>
        </div>
        <CheckoutProgressBar currentStep={step} onSelectStep={(target) => { setError(''); setStep(target); }} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.9fr] lg:items-start">
        <form onSubmit={handleSubmit} className="gsm-card space-y-5 p-5 sm:p-6">
          {!canProceed && (
            <div
              role="alert"
              className="gsm-card-muted flex items-start gap-2.5 p-4 text-sm font-medium text-[var(--gsm-ink)]"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent)]" aria-hidden="true" />
              <span>
                This phone is currently <strong>{phone.status}</strong> and locked. Pick an
                available phone to continue.
              </span>
            </div>
          )}

          {/* STEP 1: Review Item & Order Mode */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="border-b border-[var(--gsm-border)] pb-3">
                <h2 className="font-display text-2xl font-bold text-[var(--gsm-ink)]">
                  1. Review your phone
                </h2>
                <p className="mt-0.5 text-sm text-[var(--gsm-ink-muted)]">
                  Confirm device specs, condition grade, and server-verified pricing before adding
                  delivery details.
                </p>
              </div>

              <div className="flex flex-col gap-4 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-4 sm:flex-row sm:items-center">
                <div className="flex justify-center rounded-xl bg-[var(--gsm-surface-photo)] p-3 sm:w-36 sm:shrink-0">
                  <PhoneDuo phone={phone} size="sm" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-medium text-[var(--gsm-accent-text)]">
                    {phone.brand} · {phone.condition} condition · {formatPhoneAge(phone.ageMonths)}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[var(--gsm-ink)]">
                    {phone.name}
                  </h3>
                  <p className="text-sm text-[var(--gsm-ink-muted)]">
                    {phone.colour ? `${phone.colour} · ` : ''}
                    {phone.ramGb !== undefined ? `${phone.ramGb} GB RAM` : 'RAM N/A'} ·{' '}
                    {phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Storage N/A'}
                  </p>
                  <p className="font-mono pt-1 text-xl font-semibold tabular-nums text-[var(--gsm-ink)]">
                    {formatInr(estimatedDue)}
                    <span className="ml-2 font-body text-xs font-normal text-[var(--gsm-ink-muted)]">
                      {mode === 'reserve'
                        ? 'token deposit to hold for 24 hours'
                        : mode === 'balance'
                          ? 'remaining balance after ₹500 deposit'
                          : 'full unit price (test mode)'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                <p>• Ownership &amp; CEIR check status: <strong>{phone.ownershipStatus || 'Pending check'}</strong>.</p>
                <p>• Each unit is individually locked during checkout so two buyers cannot purchase the same phone.</p>
                {mode === 'reserve' && (
                  <p>• Reservation holds this unit for 24 hours (30% / ₹150 cancellation fee, ₹350 refund within 24h).</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--gsm-border)] pt-4">
                <button
                  type="button"
                  onClick={onBack}
                  className="gsm-btn gsm-btn-view px-5 text-sm"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={!canProceed}
                  className="gsm-btn gsm-btn-cta px-6 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Continue to details
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Delivery Details, Address & Terms */}
          <div className={step === 2 ? 'space-y-5' : 'hidden'}>

          {mode === 'reserve' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                  Your details for the reservation bill
                </h2>
                <span className="text-xs font-medium text-[var(--gsm-ink-muted)]">
                  All fields required
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="res-name" className="block text-sm font-medium text-[var(--gsm-ink)]">
                    Full name <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="res-name"
                      type="text"
                      autoComplete="name"
                      value={customerName}
                      onBlur={() => markTouched('name')}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setError('');
                      }}
                      aria-invalid={Boolean(touched.name && fieldErrors.name)}
                      aria-describedby={touched.name && fieldErrors.name ? 'res-name-err' : undefined}
                      placeholder="Enter your full name"
                      maxLength={100}
                      className={`gsm-input min-h-[46px] w-full px-3.5 pr-9 text-sm ${
                        touched.name && fieldErrors.name ? 'border-rose-500/80' : ''
                      }`}
                    />
                    {!fieldErrors.name && (
                      <CheckCircle2
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {touched.name && fieldErrors.name && (
                    <p id="res-name-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="res-mobile" className="block text-sm font-medium text-[var(--gsm-ink)]">
                    Mobile number <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="res-mobile"
                      type="tel"
                      autoComplete="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={mobile}
                      onBlur={() => markTouched('mobile')}
                      onChange={(e) => {
                        setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                        setError('');
                      }}
                      aria-invalid={Boolean(touched.mobile && fieldErrors.mobile)}
                      aria-describedby={touched.mobile && fieldErrors.mobile ? 'res-mobile-err' : undefined}
                      placeholder="10-digit mobile number"
                      className={`gsm-input font-mono min-h-[46px] w-full px-3.5 pr-9 text-sm ${
                        touched.mobile && fieldErrors.mobile ? 'border-rose-500/80' : ''
                      }`}
                    />
                    {!fieldErrors.mobile && (
                      <CheckCircle2
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {touched.mobile && fieldErrors.mobile && (
                    <p id="res-mobile-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {fieldErrors.mobile}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="res-address" className="block text-sm font-medium text-[var(--gsm-ink)]">
                  Your address <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                </label>
                <textarea
                  id="res-address"
                  rows={3}
                  autoComplete="street-address"
                  value={address}
                  onBlur={() => markTouched('reserveAddress')}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setError('');
                  }}
                  aria-invalid={Boolean(touched.reserveAddress && fieldErrors.reserveAddress)}
                  aria-describedby={
                    touched.reserveAddress && fieldErrors.reserveAddress ? 'res-addr-err' : undefined
                  }
                  placeholder="House/flat, street, area, city, state"
                  maxLength={400}
                  className={`gsm-input mt-1.5 w-full px-3.5 py-2.5 text-sm ${
                    touched.reserveAddress && fieldErrors.reserveAddress ? 'border-rose-500/80' : ''
                  }`}
                />
                {touched.reserveAddress && fieldErrors.reserveAddress && (
                  <p id="res-addr-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {fieldErrors.reserveAddress}
                  </p>
                )}
              </div>

              {/* Mandatory pre-payment reservation & cancellation rules */}
              <div className="gsm-info-box space-y-3 border-[var(--gsm-accent)]/40 bg-[var(--gsm-accent-soft)] p-4 text-xs leading-relaxed text-[var(--gsm-ink)]">
                <p className="text-sm font-bold text-[var(--gsm-ink)]">
                  Reservation &amp; cancellation rules (read before paying ₹500)
                </p>
                <ul className="space-y-1 text-[var(--gsm-ink)]">
                  <li>• Reserving for <strong>₹500</strong> locks this phone so no one else can buy or reserve it.</li>
                  <li>• The reservation lasts <strong>24 hours</strong> from successful payment (calculated from the server clock).</li>
                  <li>• A live countdown appears on your bill, My reservations, and the phone page. You get a reminder 2 hours before expiry.</li>
                  <li>• If you <strong>cancel within 24 hours</strong>, <strong>30% (₹150)</strong> is deducted and <strong>₹350</strong> is refunded.</li>
                  <li>• If the 24-hour timer reaches zero, the reservation becomes <strong>Expired</strong>, the phone unlocks, and balance payment stops. What happens to the ₹500 on expiry is <strong>TBD (Open Question)</strong>.</li>
                  <li>• Shop collection address: <strong>{shopProfile?.fullAddress || 'Published on Shop Profile (TBD before live launch)'}</strong>{shopProfile?.hours ? ` (${shopProfile.hours})` : ''}.</li>
                </ul>
                <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs font-semibold text-[var(--gsm-ink)]">
                  <input
                    type="checkbox"
                    checked={reservationTermsAccepted}
                    onChange={(e) => {
                      setReservationTermsAccepted(e.target.checked);
                      if (e.target.checked) setError('');
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--gsm-accent)]"
                  />
                  <span>
                    I understand and agree to the 24-hour hold, ₹150 (30%) cancellation deduction,
                    ₹350 refund rule, and TBD expiry rule.
                  </span>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                  Delivery &amp; buyer details
                </h2>
                <span className="text-xs font-medium text-[var(--gsm-ink-muted)]">
                  Required for invoice &amp; dispatch
                </span>
              </div>

              {/* Interactive Fulfillment Toggle */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Fulfillment method">
                {([
                  {
                    id: 'delivery' as const,
                    label: 'Home delivery',
                    desc: '2 to 3 days in serviceable PINs',
                    icon: Truck,
                  },
                  {
                    id: 'pickup' as const,
                    label: 'Shop pickup',
                    desc: shopProfile?.fullAddress
                      ? `${shopProfile.shopName} (${shopProfile.hours})`
                      : 'Collect after verification',
                    icon: Store,
                  },
                ]).map((opt) => {
                  const Icon = opt.icon;
                  const active = fulfillment === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setFulfillment(opt.id);
                        setError('');
                      }}
                      className={`flex min-h-[60px] items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                        active
                          ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)] shadow-sm'
                          : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink-muted)] hover:border-[var(--gsm-accent)] hover:text-[var(--gsm-ink)]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0 text-[var(--gsm-accent)]" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-bold text-[var(--gsm-ink)]">
                          {opt.label}
                        </span>
                        <span className="block text-xs text-[var(--gsm-ink-muted)]">
                          {opt.desc}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Buyer Name + Mobile (Always required) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="buy-name" className="block text-sm font-medium text-[var(--gsm-ink)]">
                    Full name <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="buy-name"
                      type="text"
                      autoComplete="name"
                      value={customerName}
                      onBlur={() => markTouched('name')}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setError('');
                      }}
                      aria-invalid={Boolean(touched.name && fieldErrors.name)}
                      aria-describedby={touched.name && fieldErrors.name ? 'buy-name-err' : undefined}
                      placeholder="Receiver's full name"
                      maxLength={100}
                      className={`gsm-input min-h-[46px] w-full px-3.5 pr-9 text-sm ${
                        touched.name && fieldErrors.name ? 'border-rose-500/80' : ''
                      }`}
                    />
                    {!fieldErrors.name && (
                      <CheckCircle2
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {touched.name && fieldErrors.name && (
                    <p id="buy-name-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="buy-mobile" className="block text-sm font-medium text-[var(--gsm-ink)]">
                    Mobile number <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="buy-mobile"
                      type="tel"
                      autoComplete="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={mobile}
                      onBlur={() => markTouched('mobile')}
                      onChange={(e) => {
                        setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                        setError('');
                      }}
                      aria-invalid={Boolean(touched.mobile && fieldErrors.mobile)}
                      aria-describedby={touched.mobile && fieldErrors.mobile ? 'buy-mobile-err' : undefined}
                      placeholder="10-digit mobile number"
                      className={`gsm-input font-mono min-h-[46px] w-full px-3.5 pr-9 text-sm ${
                        touched.mobile && fieldErrors.mobile ? 'border-rose-500/80' : ''
                      }`}
                    />
                    {!fieldErrors.mobile && (
                      <CheckCircle2
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {touched.mobile && fieldErrors.mobile && (
                    <p id="buy-mobile-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {fieldErrors.mobile}
                    </p>
                  )}
                </div>
              </div>

              {fulfillment === 'delivery' ? (
                <div className="space-y-4 border-t border-[var(--gsm-border)] pt-4">
                  {/* Address label selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--gsm-ink)]">
                      Shipping address
                    </span>
                    <div className="flex items-center gap-2" role="radiogroup" aria-label="Address type">
                      {([
                        { id: 'Home' as const, icon: Home },
                        { id: 'Work' as const, icon: Briefcase },
                      ]).map((tag) => {
                        const TagIcon = tag.icon;
                        const active = addressType === tag.id;
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setAddressType(tag.id)}
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)]'
                                : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink-muted)] hover:border-[var(--gsm-accent)]'
                            }`}
                          >
                            <TagIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            {tag.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* House / Street / Area */}
                  <div>
                    <label htmlFor="buy-street" className="block text-sm font-medium text-[var(--gsm-ink)]">
                      House / Flat / Building, Street &amp; Area{' '}
                      <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                    </label>
                    <input
                      id="buy-street"
                      type="text"
                      autoComplete="street-address"
                      value={streetLine}
                      onBlur={() => markTouched('street')}
                      onChange={(e) => {
                        setStreetLine(e.target.value);
                        setError('');
                      }}
                      aria-invalid={Boolean(touched.street && fieldErrors.street)}
                      aria-describedby={touched.street && fieldErrors.street ? 'buy-street-err' : undefined}
                      placeholder="e.g. Flat 302, Green Park Apartments, MG Road"
                      maxLength={220}
                      className={`gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-sm ${
                        touched.street && fieldErrors.street ? 'border-rose-500/80' : ''
                      }`}
                    />
                    {touched.street && fieldErrors.street && (
                      <p id="buy-street-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {fieldErrors.street}
                      </p>
                    )}
                  </div>

                  {/* Landmark (optional) */}
                  <div>
                    <label htmlFor="buy-landmark" className="block text-sm font-medium text-[var(--gsm-ink)]">
                      Landmark <span className="text-xs font-normal text-[var(--gsm-ink-muted)]">(optional)</span>
                    </label>
                    <input
                      id="buy-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="e.g. Near Metro Station / City Hospital"
                      maxLength={100}
                      className="gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-sm"
                    />
                  </div>

                  {/* City & State responsive grid */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="buy-city" className="block text-sm font-medium text-[var(--gsm-ink)]">
                        City / Town <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                      </label>
                      <input
                        id="buy-city"
                        type="text"
                        autoComplete="address-level2"
                        value={city}
                        onBlur={() => markTouched('city')}
                        onChange={(e) => {
                          setCity(e.target.value);
                          setError('');
                        }}
                        aria-invalid={Boolean(touched.city && fieldErrors.city)}
                        aria-describedby={touched.city && fieldErrors.city ? 'buy-city-err' : undefined}
                        placeholder="e.g. Bengaluru"
                        maxLength={80}
                        className={`gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-sm ${
                          touched.city && fieldErrors.city ? 'border-rose-500/80' : ''
                        }`}
                      />
                      {touched.city && fieldErrors.city && (
                        <p id="buy-city-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {fieldErrors.city}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="buy-state" className="block text-sm font-medium text-[var(--gsm-ink)]">
                        State / UT <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                      </label>
                      <select
                        id="buy-state"
                        autoComplete="address-level1"
                        value={stateName}
                        onBlur={() => markTouched('state')}
                        onChange={(e) => {
                          setStateName(e.target.value);
                          setError('');
                        }}
                        aria-invalid={Boolean(touched.state && fieldErrors.state)}
                        aria-describedby={touched.state && fieldErrors.state ? 'buy-state-err' : undefined}
                        className={`gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-sm ${
                          touched.state && fieldErrors.state ? 'border-rose-500/80' : ''
                        }`}
                      >
                        <option value="">Select state</option>
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      {touched.state && fieldErrors.state && (
                        <p id="buy-state-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {fieldErrors.state}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Delivery PIN code + serviceability check */}
                  <div>
                    <label htmlFor="chk-pin" className="block text-sm font-medium text-[var(--gsm-ink)]">
                      6-digit PIN code <span className="text-[#b91c1c] dark:text-[#fca5a5]">*</span>
                    </label>
                    <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="chk-pin"
                        type="text"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        maxLength={6}
                        value={pinCode}
                        onBlur={() => markTouched('pin')}
                        onChange={(e) => {
                          setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setPinCheckError('');
                          setPinCheckResult(null);
                          setError('');
                        }}
                        aria-invalid={Boolean(touched.pin && fieldErrors.pin)}
                        aria-describedby={touched.pin && fieldErrors.pin ? 'chk-pin-err' : undefined}
                        placeholder="e.g. 560001"
                        className={`gsm-input font-mono min-h-[46px] flex-1 px-3.5 text-sm ${
                          touched.pin && fieldErrors.pin ? 'border-rose-500/80' : ''
                        }`}
                      />
                      <button
                        type="button"
                        disabled={pinCheckBusy}
                        onClick={() => void handleCheckDeliveryPin()}
                        className="gsm-btn gsm-btn-outline min-h-[46px] shrink-0 whitespace-nowrap text-sm"
                      >
                        {pinCheckBusy ? 'Checking...' : 'Check delivery'}
                      </button>
                    </div>
                    {touched.pin && fieldErrors.pin && (
                      <p id="chk-pin-err" role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-[#b91c1c] dark:text-[#fca5a5]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {fieldErrors.pin}
                      </p>
                    )}
                    {pinCheckError && (
                      <p role="alert" className="mt-2 text-xs font-semibold text-[#b91c1c] dark:text-[#fca5a5]">
                        {pinCheckError}
                      </p>
                    )}
                    {pinCheckResult && (
                      <div
                        role="status"
                        aria-live="polite"
                        className={`mt-2.5 rounded-xl border p-3 text-xs leading-relaxed ${
                          pinCheckResult.serviceable
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-200'
                        }`}
                      >
                        <p className="font-semibold">{pinCheckResult.message}</p>
                        <p className="mt-1 opacity-85">{pinCheckResult.policyNote}</p>
                      </div>
                    )}
                    <p className="mt-1.5 text-xs text-[var(--gsm-ink-muted)]">
                      Sample test PINs: 560001, 560038, 400001, 110001, 500001, 600001. Final
                      serviceable PIN list and delivery fees are TBD.
                    </p>
                  </div>

                  {/* Live address preview */}
                  {(cleanStreetVal || cleanCityVal || cleanPinVal) && (
                    <div className="gsm-info-box flex items-start gap-2.5 p-3 text-xs text-[var(--gsm-ink-muted)]">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-[var(--gsm-ink)]">Delivering to:</p>
                        <p className="mt-0.5 leading-relaxed">{formattedDeliveryAddress}</p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="gsm-info-box flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                  <span>
                    <strong className="text-[var(--gsm-ink)]">Shop pickup selected:</strong>{' '}
                    {shopProfile
                      ? `${shopProfile.shopName}, ${shopProfile.fullAddress} · ${shopProfile.hours} (${shopProfile.phone})${shopProfile.isSample ? ' [Sample profile]' : ''}. `
                      : 'Exact shop address and opening hours will be shown on your bill. '}
                    Carry your order invoice and ID when collecting.
                  </span>
                </div>
              )}
            </div>
          )}

          </div>

          {/* Step 2 footer controls */}
          {step === 2 && (
            <div className="space-y-3 border-t border-[var(--gsm-border)] pt-4">
              {error && (
                <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-semibold text-[var(--gsm-danger-ink)]">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep(1);
                  }}
                  className="gsm-btn gsm-btn-view px-5 text-sm"
                >
                  Back to review
                </button>
                <button
                  type="submit"
                  disabled={!canProceed}
                  className="gsm-btn gsm-btn-cta px-6 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Continue to payment
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Payment Simulation / Test Mode Verification */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="border-b border-[var(--gsm-border)] pb-3">
                <h2 className="font-display text-2xl font-bold text-[var(--gsm-ink)]">
                  3. Payment (test mode)
                </h2>
                <p className="mt-0.5 text-sm text-[var(--gsm-ink-muted)]">
                  Choose UPI or Card simulation. No real money is charged and no card details are
                  stored.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] p-3.5 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                <p className="font-semibold text-[var(--gsm-ink)]">
                  {mode === 'reserve'
                    ? 'Reservation contact'
                    : fulfillment === 'pickup'
                      ? 'Shop pickup'
                      : `Delivering to (${addressType})`}
                </p>
                <p className="mt-0.5">
                  {cleanNameVal} · {cleanMobileVal}
                </p>
                <p className="mt-0.5">
                  {mode === 'reserve' ? cleanReserveAddrVal : formattedDeliveryAddress}
                </p>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-base font-bold text-[var(--gsm-ink)]">Payment method</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {([
                    { id: 'UPI' as const, label: 'UPI', desc: 'Verified server-side', icon: Smartphone },
                    { id: 'Card' as const, label: 'Card', desc: 'No card numbers stored here', icon: CreditCard },
                  ]).map((option) => {
                    const Icon = option.icon;
                    const active = paymentMethod === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPaymentMethod(option.id)}
                        className={`flex min-h-[64px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)] text-[var(--gsm-ink)]'
                            : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] text-[var(--gsm-ink)] hover:border-[var(--gsm-accent)]'
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                        <div>
                          <span className="block text-sm font-bold">{option.label}</span>
                          <span className="block text-xs text-[var(--gsm-ink-muted)]">{option.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="gsm-info-box flex items-start gap-2.5 p-3.5 text-xs leading-relaxed text-[var(--gsm-ink-muted)]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                <span>
                  <strong>
                    {config?.mode === 'razorpay_test'
                      ? 'Razorpay test mode active:'
                      : 'Server test simulator active:'}
                  </strong>{' '}
                  prices and payment signatures are always verified on the server, and two buyers can
                  never lock the same phone. No card numbers or CVV are ever collected here.
                  {isSimulator &&
                    ' Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets to switch to live Razorpay test checkout.'}
                </span>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-semibold text-[var(--gsm-danger-ink)]">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--gsm-border)] pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setStep(2);
                  }}
                  className="gsm-btn gsm-btn-view px-5 text-sm"
                >
                  Back to details
                </button>
                <button
                  type="submit"
                  disabled={!canProceed || busy}
                  className="gsm-btn gsm-btn-cta flex-1 sm:flex-none sm:px-8 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying with server...</span>
                    </>
                  ) : mode === 'reserve' ? (
                    `Pay ₹500 (${paymentMethod}, test) & reserve`
                  ) : (
                    `Confirm & pay ${formatInr(estimatedDue)} (${paymentMethod})`
                  )}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Order summary */}
        <aside className="gsm-card space-y-4 p-5 sm:p-6">
          <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Summary</h2>
          <div className="flex justify-center rounded-xl bg-[var(--gsm-surface-photo)] p-4">
            <PhoneDuo phone={phone} size="sm" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--gsm-ink)]">{phone.name}</h3>
            <p className="mt-0.5 text-xs text-[var(--gsm-ink-muted)]">
              {phone.colour ? `${phone.colour} · ` : ''}
              {phone.ramGb} GB RAM · {phone.storageGb} GB · {phone.condition} ·{' '}
              {formatPhoneAge(phone.ageMonths)}
            </p>
          </div>
          {mode !== 'reserve' && (
            <div className="gsm-card-muted space-y-1 p-3 text-xs">
              <p className="font-semibold text-[var(--gsm-ink)]">
                {fulfillment === 'pickup' ? 'Shop pickup' : `Home delivery (${addressType})`}
              </p>
              <p className="text-[var(--gsm-ink-muted)]">
                {cleanNameVal || 'Buyer name pending'}
                {cleanMobileVal ? ` · ${cleanMobileVal}` : ''}
              </p>
              {fulfillment === 'delivery' && (cleanStreetVal || cleanCityVal || cleanPinVal) && (
                <p className="leading-relaxed text-[var(--gsm-ink-muted)]">
                  {formattedDeliveryAddress}
                </p>
              )}
            </div>
          )}
          <dl className="space-y-2 border-t border-[var(--gsm-border)] pt-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--gsm-ink-muted)]">Server-verified price</dt>
              <dd className="font-mono font-semibold tabular-nums text-[var(--gsm-ink)]">
                {formatInr(phone.priceInr)}
              </dd>
            </div>
            {mode === 'balance' && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--gsm-ink-muted)]">Reservation paid earlier</dt>
                <dd className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                  − {formatInr(500)}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--gsm-ink-muted)]">Taxes &amp; delivery fees</dt>
              <dd className="text-xs font-medium text-[var(--gsm-ink-muted)]">TBD</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[var(--gsm-border)] pt-2.5 text-base font-bold">
              <dt className="text-[var(--gsm-ink)]">
                {mode === 'reserve' ? 'Pay now to reserve' : 'Amount due now'}
              </dt>
              <dd className="font-mono tabular-nums text-[var(--gsm-accent-text)]">
                {formatInr(estimatedDue)}
              </dd>
            </div>
            {mode === 'reserve' && (
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--gsm-ink-muted)]">
                <dt>Remaining balance (shop visit / TBD rule)</dt>
                <dd className="font-mono tabular-nums">
                  {formatInr(Math.max(0, phone.priceInr - 500))}
                </dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </div>
  );
}
