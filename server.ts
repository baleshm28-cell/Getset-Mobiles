import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import {
  createMaintenanceEngine,
  MaintenanceServiceError,
} from './server/maintenance.ts';
import {
  createPriceEstimatorEngine,
  EstimatorServiceError,
  type EstimateInput,
  type ValuationRules,
} from './server/estimator.ts';
import {
  createMobiiEngine,
  MobiiServiceError,
  type MobiiHistoryTurn,
} from './server/mobii.ts';
import {
  createRecommendationEngine,
  RecommendationServiceError,
} from './server/recommendations.ts';
import {
  createOperationsEngine,
  OperationServiceError,
} from './server/operations.ts';
import {
  createPaymentEngine,
  PaymentServiceError,
  validateAndMaskImei,
  type PaymentMode,
} from './server/payments.ts';
import {
  createFraudCheckEngine,
  FraudCheckError,
  type CeirStatus,
  type PhysicalInspectionStatus,
  type VerificationDocStatus,
} from './server/fraudCheck.ts';
import {
  createInsightsEngine,
  InsightsServiceError,
} from './server/insights.ts';
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_GEMINI_MODEL,
  EMBEDDING_DIMENSION,
  getGeminiConfigWarnings,
  resolveConfiguredGeminiKey,
  testGeminiConnection,
} from './server/geminiService.ts';
import {
  DEFAULT_PINECONE_INDEX_NAME,
  getPineconeConfigWarnings,
  PINECONE_DIMENSION,
  querySimilarPhones,
  syncCatalogToPinecone,
  testPineconeConnection,
} from './server/pineconeService.ts';
import {
  createFaqEngine,
  FaqServiceError,
} from './server/faqs.ts';
import {
  createRateLimiter,
  createRateLimitMiddleware,
} from './server/rateLimit.ts';
import {
  ORDER_TRACKING_STEPS,
  type OwnershipCheckStatus,
  type PaymentMethod,
  type PhoneStatus,
} from './src/types/navigation.ts';

const PORT = Number(process.env.PORT ?? 3000);
const BOOTSTRAPPED_ADMIN_EMAIL = 'baleshm28@gmail.com';

// Read only projectId from firebase-applet-config.json (verifyIdToken requires zero IAM)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
};

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const fraudCheck = createFraudCheckEngine();
let operations: ReturnType<typeof createOperationsEngine>;
const payments = createPaymentEngine({
  beforeListPhone: (input) => {
    fraudCheck.assertListingAllowed(input);
  },
  getShopProfile: () => operations.getShopProfile(),
});
operations = createOperationsEngine({
  getOrderById: payments.getOrderById,
  getPaidOrders: payments.getPaidOrders,
});
const faqs = createFaqEngine();
const mobii = createMobiiEngine({
  getListings: payments.getCatalogSnapshot,
  getUserOrders: (uid) =>
    payments.listOrdersByUser(uid).map((o) => {
      const isReserve = o.mode === 'reserve';
      const trackingStage =
        !isReserve && o.status === 'paid'
          ? ORDER_TRACKING_STEPS[o.trackingStep] ?? 'Confirmed'
          : undefined;
      return {
        internalOrderId: o.internalOrderId,
        phoneName: o.phoneName,
        mode: o.mode,
        status: o.status,
        amountInr: o.amountInr,
        serverPriceInr: o.serverPriceInr,
        ...(isReserve
          ? {
              balanceInr: Math.max(0, o.serverPriceInr - o.amountInr),
              reservationStatus: o.reservationStatus,
              expiresAtLabel:
                typeof o.expiresAt === 'number'
                  ? new Date(o.expiresAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : undefined,
            }
          : {}),
        ...(trackingStage ? { trackingStage } : {}),
      };
    }),
  searchFaqs: faqs.searchFaqs,
  getFallbackFaqs: faqs.listFaqs,
  getShopProfile: () => operations.getShopProfile(),
});
const maintenance = createMaintenanceEngine();
const estimator = createPriceEstimatorEngine({
  getPaidOrders: payments.getPaidOrders,
});
const recommendations = createRecommendationEngine({
  getListings: payments.getCatalogSnapshot,
  getPaidOrders: payments.getPaidOrders,
  semanticSearch: async (query, limit) => {
    if (!resolveConfiguredGeminiKey() || !process.env.PINECONE_API_KEY?.trim()) {
      return [];
    }
    try {
      return await querySimilarPhones(query, limit, { availableOnly: true });
    } catch {
      return [];
    }
  },
});
const insights = createInsightsEngine({
  getSalesReport: operations.getSalesReport,
  getAllOrders: payments.getAllOrders,
  getAllReturns: () => operations.listReturns('admin-system', true),
  getCatalogSnapshot: payments.getCatalogSnapshot,
});

function isBootstrappedAdmin(user?: DecodedIdToken): boolean {
  return (
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    user?.email_verified === true
  );
}

function getConfiguredDeveloperEmails(): string[] {
  return (process.env.DEVELOPER_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isVerifiedDeveloper(user?: DecodedIdToken): boolean {
  if (!user) return false;
  if (user.role === 'developer') return true;
  const email = user.email?.toLowerCase();
  return Boolean(
    email && user.email_verified === true && getConfiguredDeveloperEmails().includes(email),
  );
}

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sign in required to perform payment actions.' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Your session token is invalid or expired. Please sign in again.' });
  }
}

async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
  } catch {
    req.user = undefined;
  }
  next();
}

// Server routes enforce the single bootstrapped owner email (matching Firestore's
// owner check). Client-side /admins/{uid} docs are read-only and never client-writable.
function requireBootstrappedAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!isBootstrappedAdmin(req.user)) {
    res.status(403).json({ error: 'Admin permission required.' });
    return;
  }
  next();
}

const MAX_INR_PRICE = 500_000;

function sanitizeStringList(raw: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    out.push(trimmed.slice(0, maxItemLen));
  }
  return out;
}

function sanitizeNumberList(raw: unknown, maxItems: number): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    const num = Number(item);
    if (!Number.isFinite(num) || num <= 0) continue;
    out.push(Math.floor(num));
  }
  return out;
}

function sendApiError(res: Response, err: unknown): void {
  if (
    err instanceof PaymentServiceError ||
    err instanceof OperationServiceError ||
    err instanceof MobiiServiceError ||
    err instanceof MaintenanceServiceError ||
    err instanceof EstimatorServiceError ||
    err instanceof RecommendationServiceError ||
    err instanceof FraudCheckError ||
    err instanceof InsightsServiceError ||
    err instanceof FaqServiceError
  ) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  console.error('Server route error:', err instanceof Error ? err.message : 'unknown');
  res.status(500).json({ error: 'Unexpected server error.' });
}

const sendPaymentError = sendApiError;

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  // Trust the first proxy hop on Cloud Run (or when explicitly enabled via TRUST_PROXY=1)
  if (process.env.TRUST_PROXY === '1' || process.env.K_SERVICE) {
    app.set('trust proxy', 1);
  }
  // Safe baseline HTTP security headers (intentionally omits X-Frame-Options: DENY so embedded preview iframe works)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
    if (process.env.NODE_ENV === 'production' || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '256kb' }));

  const callerKeyFn = (req: Request): string =>
    (req as AuthenticatedRequest).user?.uid || req.ip || 'anon';
  const ipKeyFn = (req: Request): string => req.ip || 'anon';

  const estimatorRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 15 }),
    callerKeyFn,
    'Too many price estimate requests. Please wait a minute and try again.',
  );
  const recommendationsRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 20 }),
    callerKeyFn,
    'Too many recommendation requests. Please wait a minute and try again.',
  );
  const trackRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 40 }),
    callerKeyFn,
    'Too many tracking events sent. Please slow down.',
  );
  const zeroResultRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 20 }),
    ipKeyFn,
    'Too many search feedback requests. Please wait a minute.',
  );
  const deliveryRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 40 }),
    ipKeyFn,
    'Too many delivery PIN checks. Please wait a minute.',
  );
  const fraudScreenRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 10 * 60_000, maxRequests: 10 }),
    callerKeyFn,
    'Too many screening attempts. Please wait a few minutes before retrying.',
  );
  const paymentOrderRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 20 }),
    callerKeyFn,
    'Too many order attempts. Please wait a minute and try again.',
  );
  const paymentVerifyRateLimit = createRateLimitMiddleware(
    createRateLimiter({ windowMs: 60_000, maxRequests: 30 }),
    callerKeyFn,
    'Too many payment verification attempts. Please wait a minute and try again.',
  );

  // Public payment mode metadata (no secrets)
  app.get('/api/payments/config', (_req, res) => {
    res.json(payments.getConfig());
  });

  // Authoritative server lock, price & clock state (IMEI fields exposed ONLY to verified admin)
  app.get('/api/payments/catalog-state', optionalAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      serverNow: payments.getServerNow(),
      phones: payments.getCatalogState(req.user?.uid ?? null, isBootstrappedAdmin(req.user)),
    });
  });

  // Authoritative orders & reservations for the signed-in user (runs expiry sweep first)
  app.get('/api/orders/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      serverNow: payments.getServerNow(),
      orders: payments.listOrdersByUser(req.user!.uid),
    });
  });

  // Create order & acquire atomic per-phone lock (price calculated strictly on server)
  app.post('/api/payments/create-order', requireAuth, paymentOrderRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const phoneId = Number(body.phoneId);
      const mode = String(body.mode) as PaymentMode;
      const paymentMethod = String(body.paymentMethod) as PaymentMethod;
      const pinCode = typeof body.pinCode === 'string' ? body.pinCode : undefined;
      const reservationTermsAccepted = body.reservationTermsAccepted === true;
      const customerInfo =
        body.customerInfo && typeof body.customerInfo === 'object'
          ? {
              customerName: String((body.customerInfo as Record<string, unknown>).customerName ?? ''),
              mobile: String((body.customerInfo as Record<string, unknown>).mobile ?? ''),
              address: String((body.customerInfo as Record<string, unknown>).address ?? ''),
            }
          : undefined;

      // Client-supplied prices/amounts are intentionally ignored — server computes amount!
      const result = await payments.createOrder({
        userId: req.user!.uid,
        userEmail: req.user!.email ?? '',
        phoneId,
        mode,
        paymentMethod,
        pinCode,
        customerInfo,
        reservationTermsAccepted: mode === 'reserve' ? reservationTermsAccepted : undefined,
      });

      res.status(201).json(result);
    } catch (err) {
      sendPaymentError(res, err);
    }
  });

  // Simulator-only helper: signs a test payment server-side when Razorpay keys are unset
  app.post(
    '/api/payments/simulate-sign',
    requireAuth,
    paymentOrderRateLimit,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const internalOrderId = String(body.internalOrderId ?? '');
        const signed = payments.createSimulatedSignedPayment(req.user!.uid, internalOrderId);
        res.json(signed);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Verify HMAC-SHA256 payment signature on server before confirming order
  app.post('/api/payments/verify', requireAuth, paymentVerifyRateLimit, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const verified = payments.verifyPayment({
        userId: req.user!.uid,
        internalOrderId: String(body.internalOrderId ?? ''),
        razorpayOrderId: String(body.razorpayOrderId ?? ''),
        razorpayPaymentId: String(body.razorpayPaymentId ?? ''),
        razorpaySignature: String(body.razorpaySignature ?? ''),
      });
      if (verified.mode !== 'reserve') {
        recommendations.recordVerifiedPurchaseAttribution(
          req.user!.uid,
          verified.phoneId,
          verified.internalOrderId,
        );
      }
      res.json({ order: verified });
    } catch (err) {
      sendPaymentError(res, err);
    }
  });

  // Failed/cancelled payment: releases phone lock & never confirms order
  app.post('/api/payments/mark-failed', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const order = payments.markFailed(
        req.user!.uid,
        String(body.internalOrderId ?? ''),
        typeof body.reason === 'string' ? body.reason : undefined,
      );
      res.json({ order });
    } catch (err) {
      sendPaymentError(res, err);
    }
  });

  // Pending payment: keeps order unconfirmed
  app.post('/api/payments/mark-pending', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const order = payments.markPending(req.user!.uid, String(body.internalOrderId ?? ''));
      res.json({ order });
    } catch (err) {
      sendPaymentError(res, err);
    }
  });

  // Cancel active reservation within 24 hours (30%/Rs150 fee, Rs350 refund, unlock phone)
  app.post(
    '/api/reservations/:reservationId/cancel',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = payments.cancelReservation(
          req.user!.uid,
          String(req.params.reservationId ?? ''),
        );
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // User or Admin: cancel a full paid order strictly before shipping (step === 0)
  app.post('/api/orders/:orderId/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = payments.cancelOrder(req.user!.uid, String(req.params.orderId ?? ''), {
        isAdmin: isBootstrappedAdmin(req.user),
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json(result);
    } catch (err) {
      sendPaymentError(res, err);
    }
  });

  app.post(
    '/api/admin/orders/:orderId/cancel',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = payments.cancelOrder(req.user!.uid, String(req.params.orderId ?? ''), {
          isAdmin: true,
          reason: typeof body.reason === 'string' ? body.reason : undefined,
        });
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: list all paid reservations
  app.get(
    '/api/admin/reservations',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json({
        serverNow: payments.getServerNow(),
        reservations: payments.listAllReservations(),
      });
    },
  );

  // Admin: mark active reservation as collected at shop
  app.post(
    '/api/admin/reservations/:reservationId/collect',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = payments.markReservationCollected(String(req.params.reservationId ?? ''));
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: mark reserved buyer as arrived at shop
  app.post(
    '/api/admin/reservations/:reservationId/arrive',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = payments.markReservationArrived(String(req.params.reservationId ?? ''));
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: manually waive the ₹150 (30%) cancellation deduction with a recorded reason
  app.post(
    '/api/admin/reservations/:reservationId/waive-fee',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = payments.waiveReservationDeduction(
          String(req.params.reservationId ?? ''),
          String(body.reason ?? ''),
        );
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: record reservation refund by Online (test mode) or Cash (never refund twice!)
  app.post(
    '/api/admin/reservations/:reservationId/refund',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const method = String(body.method ?? '') as 'Online (test mode)' | 'Cash';
        const result = payments.recordReservationRefund(
          String(req.params.reservationId ?? ''),
          method,
        );
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: remove a reservation with mandatory reason, unlock phone, apply no deduction & emit notice
  app.post(
    '/api/admin/reservations/:reservationId/remove',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = payments.adminRemoveReservation(
          String(req.params.reservationId ?? ''),
          String(body.reason ?? ''),
        );
        res.json(result);
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Admin: list paid full orders & update tracking step (0..3)
  app.get(
    '/api/admin/orders',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json({
        serverNow: payments.getServerNow(),
        orders: payments.getPaidOrders().filter((o) => o.mode !== 'reserve'),
      });
    },
  );

  app.patch(
    '/api/admin/orders/:orderId/tracking',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const order = payments.updateOrderTrackingStep(
          String(req.params.orderId ?? ''),
          Number(body.step),
        );
        res.json({ order });
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Server-side IMEI 1 & optional Dual-SIM IMEI 2 format & Luhn check — returns ONLY masked IMEI(s)
  app.post('/api/imei/validate', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const raw1 = String(body.imei ?? '');
    const raw2 = typeof body.imei2 === 'string' ? body.imei2 : '';
    const result = validateAndMaskImei(raw1);
    if (!result.valid) {
      res.status(400).json({ valid: false, error: result.reason });
      return;
    }

    let imei2Masked: string | undefined;
    if (raw2.trim().length > 0) {
      const result2 = validateAndMaskImei(raw2);
      if (!result2.valid) {
        res.status(400).json({ valid: false, error: `IMEI 2: ${result2.reason || 'Invalid 15-digit IMEI.'}` });
        return;
      }
      if (raw1.replace(/\D/g, '') === raw2.replace(/\D/g, '')) {
        res.status(400).json({ valid: false, error: 'IMEI 1 and IMEI 2 cannot be identical.' });
        return;
      }
      imei2Masked = result2.imeiMasked;
    }

    res.json({
      valid: true,
      imeiMasked: result.imeiMasked,
      ...(imei2Masked ? { imei2Masked } : {}),
      ownershipStatus: 'Pending check' as OwnershipCheckStatus,
      note: 'Format check passed. Full IMEIs are never stored or shown to non-admin users.',
    });
  });

  // Admin-only sync for catalog price/status/IMEI updates
  app.post(
    '/api/payments/sync-admin-phone',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const phone = payments.syncAdminPhone({
          phoneId: Number(body.phoneId),
          name: typeof body.name === 'string' ? body.name : undefined,
          priceInr: Number(body.priceInr),
          status:
            body.status === 'Available' || body.status === 'Reserved' || body.status === 'Sold'
              ? (body.status as PhoneStatus)
              : undefined,
          imei: typeof body.imei === 'string' ? body.imei : undefined,
          imei2: typeof body.imei2 === 'string' ? body.imei2 : undefined,
          submissionId: typeof body.submissionId === 'string' ? body.submissionId : undefined,
          ownershipStatus:
            body.ownershipStatus === 'Pending check' ||
            body.ownershipStatus === 'Verified' ||
            body.ownershipStatus === 'Not verified'
              ? (body.ownershipStatus as OwnershipCheckStatus)
              : undefined,
          hidden: typeof body.hidden === 'boolean' ? body.hidden : undefined,
        });
        res.json({ phone });
      } catch (err) {
        sendPaymentError(res, err);
      }
    },
  );

  // Demo reset (admin-only, blocked in production and when real Razorpay keys are configured)
  app.post(
    '/api/payments/reset-demo',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        if (process.env.NODE_ENV === 'production') {
          res.status(403).json({
            error: 'Demo reset is disabled in production.',
            code: 'reset_disabled_prod',
          });
          return;
        }
        payments.resetDemoState();
        operations.resetDemoOperations();
        insights.resetZeroResultSearches();
        res.json({ ok: true });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Stage 9: Delivery PIN Check (public, sample registry until final PIN list TBD) ----
  app.post('/api/delivery/check', deliveryRateLimit, (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = operations.checkDeliveryPin(String(body.pinCode ?? ''));
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // ---- Stage 9: 24-hour Return Requests & Admin Decisions (refund rules TBD) ----
  app.get('/api/returns', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const admin = isBootstrappedAdmin(req.user);
      res.json({ returns: operations.listReturns(req.user!.uid, admin) });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/returns', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const record = operations.createReturnRequest({
        userId: req.user!.uid,
        userEmail: req.user!.email ?? '',
        orderId: String(body.orderId ?? ''),
        reason: String(body.reason ?? ''),
      });
      res.status(201).json({ returnRequest: record });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.patch(
    '/api/returns/:returnId/decision',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const updated = operations.decideReturn({
          returnId: String(req.params.returnId ?? ''),
          status: String(body.status ?? '') as 'accepted' | 'rejected',
          adminNote: typeof body.adminNote === 'string' ? body.adminNote : undefined,
          refundMethod:
            body.refundMethod === 'Online (test mode)' || body.refundMethod === 'Cash'
              ? body.refundMethod
              : undefined,
          refundStatus:
            body.refundStatus === 'pending' ||
            body.refundStatus === 'processing' ||
            body.refundStatus === 'refunded'
              ? body.refundStatus
              : undefined,
        });
        res.json({ returnRequest: updated });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Shop Profile (Public read for Storefront & Bills, Admin write) ----
  app.get('/api/shop-profile', (_req, res) => {
    res.json({ shopProfile: operations.getShopProfile() });
  });

  app.put(
    '/api/admin/shop-profile',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const shopProfile = operations.updateShopProfile({
          ownerName: typeof body.ownerName === 'string' ? body.ownerName : undefined,
          shopName: typeof body.shopName === 'string' ? body.shopName : undefined,
          fullAddress: typeof body.fullAddress === 'string' ? body.fullAddress : undefined,
          phone: typeof body.phone === 'string' ? body.phone : undefined,
          hours: typeof body.hours === 'string' ? body.hours : undefined,
          ownerPhotoUrl: typeof body.ownerPhotoUrl === 'string' ? body.ownerPhotoUrl : undefined,
          shopPhotoUrl: typeof body.shopPhotoUrl === 'string' ? body.shopPhotoUrl : undefined,
          lat: typeof body.lat === 'number' ? body.lat : undefined,
          lng: typeof body.lng === 'number' ? body.lng : undefined,
        });
        res.json({ shopProfile });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Verified-Buyer-Only Reviews & Admin Moderation ----
  app.get('/api/phones/:phoneId/reviews', (req, res) => {
    const phoneId = Number(req.params.phoneId);
    res.json({ reviews: operations.listPhoneReviews(phoneId, false) });
  });

  app.post('/api/phones/:phoneId/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const review = operations.createPhoneReview({
        userId: req.user!.uid,
        userName:
          typeof req.user?.name === 'string' && req.user.name.trim()
            ? req.user.name
            : (req.user?.email ?? 'Verified Buyer').split('@')[0],
        phoneId: Number(req.params.phoneId),
        rating: Number(body.rating),
        comment: String(body.comment ?? ''),
      });
      res.status(201).json({ review });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get(
    '/api/admin/reviews',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json({ reviews: operations.listAllReviewsForAdmin() });
    },
  );

  app.patch(
    '/api/admin/reviews/:reviewId/moderate',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const review = operations.moderatePhoneReview({
          reviewId: String(req.params.reviewId ?? ''),
          hidden: body.hidden === true,
          hideReason: typeof body.hideReason === 'string' ? body.hideReason : undefined,
        });
        res.json({ review });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Admin Privacy-Minimal Customers Overview ----
  app.get(
    '/api/admin/customers',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json({ customers: operations.getAdminCustomers(payments.getPaidOrders()) });
    },
  );

  // ---- Stage 9: 24x7 Support Tickets & Admin Replies ----
  app.get('/api/support/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const admin = isBootstrappedAdmin(req.user);
      res.json({ tickets: operations.listSupportTickets(req.user!.uid, admin) });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/support/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const ticket = operations.createSupportTicket({
        userId: req.user!.uid,
        userEmail: req.user!.email ?? '',
        message: String(body.message ?? ''),
      });
      res.status(201).json({ ticket });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post(
    '/api/support/tickets/:ticketId/reply',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const ticket = operations.replySupportTicket({
          ticketId: String(req.params.ticketId ?? ''),
          reply: String(body.reply ?? ''),
        });
        res.json({ ticket });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Stage 9: Admin-Only Sales Reports from Real Order Records ----
  app.get(
    '/api/reports/sales',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const period = String(req.query.period ?? 'weekly');
        res.json(operations.getSalesReport(period));
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Sales & Demand Insights (Admin-only, DB metrics + Gemini explanation + separate Search market trends) ----
  app.post('/api/search/zero-result', zeroResultRateLimit, (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = insights.recordZeroResultSearch({
        query: String(body.query ?? ''),
        consentGiven: body.consentGiven === true,
      });
      res.status(201).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get(
    '/api/admin/insights/sales-demand',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const period = String(req.query.period ?? 'weekly');
        const includeMarketTrends = req.query.includeMarketTrends !== '0';
        const result = await insights.generateSalesDemandInsights({
          period,
          includeMarketTrends,
        });
        res.json({ insights: result });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Listing Reports (User submit, Admin review) ----
  app.post('/api/reports/listing', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const report = operations.createListingReport({
        userId: req.user!.uid,
        userEmail: req.user!.email ?? '',
        phoneId: Number(body.phoneId),
        phoneName: String(body.phoneName ?? ''),
        reason: String(body.reason ?? ''),
        details: typeof body.details === 'string' ? body.details : undefined,
      });
      res.status(201).json({ report });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get(
    '/api/admin/listing-reports',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        res.json({ reports: operations.listListingReports(isBootstrappedAdmin(req.user)) });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.patch(
    '/api/admin/listing-reports/:reportId/review',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const report = operations.markListingReportReviewed(String(req.params.reportId ?? ''));
        res.json({ report });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Stage 10: Mobii AI Assistant (Gemini + Pinecone FAQ search + main DB listings & verified signed-in user orders) ----
  app.post('/api/mobii/chat', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const userId = req.user?.uid ?? null;
      const callerKey = userId ?? (req.ip || 'anon');
      const message = String(body.message ?? '');
      const history = Array.isArray(body.history)
        ? (body.history as MobiiHistoryTurn[])
        : undefined;
      const answer = await mobii.ask({ callerKey, message, history, userId });
      res.json(answer);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // ---- Stage 11: Maintenance Mode & Developer Access Key Verification ----
  // Public status (never exposes key hash, key length, or hints)
  app.get('/api/maintenance/status', (_req, res) => {
    res.json(maintenance.getPublicStatus());
  });

  app.get(
    '/api/maintenance/admin/status',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json(maintenance.getAdminStatus());
    },
  );

  // Admin turns on maintenance (or rotates to a new key, instantly revoking the old key)
  app.post(
    '/api/maintenance/admin/enable',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        const result = maintenance.enableMaintenance();
        res.json(result);
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin turns off maintenance (destroys key hash & revokes unlocked developer sessions immediately)
  app.post(
    '/api/maintenance/admin/disable',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        const status = maintenance.disableMaintenance();
        res.json(status);
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Developer-only key verification (wrong, old, off-mode, and non-developer attempts refused)
  app.post('/api/maintenance/developer/verify', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = maintenance.verifyDeveloperKey({
        uid: req.user!.uid,
        isDeveloper: isVerifiedDeveloper(req.user),
        enteredKey: String(body.enteredKey ?? ''),
      });
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // Developer update note (requires verified developer role, active maintenance, and unlocked session)
  app.post('/api/maintenance/developer/note', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const status = maintenance.recordDeveloperUpdate({
        uid: req.user!.uid,
        isDeveloper: isVerifiedDeveloper(req.user),
        note: String(body.note ?? ''),
      });
      res.json(status);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // ---- Smart Price Estimator (AI + Past Sales + Admin Rules) ----
  // Public or authenticated price range calculation
  app.post('/api/estimator/estimate', optionalAuth, estimatorRateLimit, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const input: EstimateInput = {
        brand: String(body.brand ?? ''),
        model: String(body.model ?? ''),
        storageGb: Number(body.storageGb),
        ramGb: Number(body.ramGb),
        ageMonths: Number(body.ageMonths),
        condition: String(body.condition ?? '') as any,
        repairs: sanitizeStringList(body.repairs, 7, 40) as any,
        accessories: sanitizeStringList(body.accessories, 4, 24) as any,
        originalPriceInr: body.originalPriceInr !== undefined && body.originalPriceInr !== '' ? Number(body.originalPriceInr) : undefined,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 600) : undefined,
      };
      const estimate = await estimator.calculateEstimate(input);
      res.json({ estimate });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // Get active valuation rules (public or admin)
  app.get('/api/estimator/rules', (_req, res) => {
    res.json({ rules: estimator.getValuationRules() });
  });

  // Admin updates valuation rules
  app.put(
    '/api/estimator/rules',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const updated = estimator.updateValuationRules(
          body.rules as Partial<ValuationRules>,
          req.user?.email || 'admin',
        );
        res.json({ rules: updated });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Save submitted sell-request estimate to server calibration records
  app.post('/api/estimator/record', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const brand = String(body.brand ?? '').trim();
      const model = String(body.model ?? '').trim();
      const recommendedInr = Number(body.recommendedInr);
      const estimatedMinInr = Number(body.estimatedMinInr ?? recommendedInr);
      const estimatedMaxInr = Number(body.estimatedMaxInr ?? recommendedInr);

      if (
        !brand ||
        !model ||
        !Number.isFinite(recommendedInr) ||
        recommendedInr <= 0 ||
        recommendedInr > MAX_INR_PRICE ||
        !Number.isFinite(estimatedMinInr) ||
        estimatedMinInr < 0 ||
        estimatedMinInr > MAX_INR_PRICE ||
        !Number.isFinite(estimatedMaxInr) ||
        estimatedMaxInr < 0 ||
        estimatedMaxInr > MAX_INR_PRICE
      ) {
        res.status(400).json({ error: `Valid brand, model, and estimate between ₹1 and ₹${MAX_INR_PRICE} are required.` });
        return;
      }

      const record = estimator.recordCalibration({
        sellRequestId: typeof body.sellRequestId === 'string' ? body.sellRequestId.slice(0, 128) : undefined,
        userId: req.user?.uid,
        brand: brand.slice(0, 60),
        model: model.slice(0, 120),
        storageGb: Number.isFinite(Number(body.storageGb)) ? Number(body.storageGb) : 128,
        ramGb: Number.isFinite(Number(body.ramGb)) ? Number(body.ramGb) : 8,
        ageMonths: Number.isFinite(Number(body.ageMonths)) ? Number(body.ageMonths) : 12,
        condition: (typeof body.condition === 'string' ? body.condition : 'Good') as any,
        repairs: (sanitizeStringList(body.repairs, 7, 40).length > 0 ? sanitizeStringList(body.repairs, 7, 40) : ['none']) as any,
        accessories: sanitizeStringList(body.accessories, 4, 24) as any,
        estimatedMinInr: Math.round(estimatedMinInr),
        estimatedMaxInr: Math.round(estimatedMaxInr),
        recommendedInr: Math.round(recommendedInr),
        basis: typeof body.basis === 'string' ? body.basis.slice(0, 40) : 'admin_rules',
      });
      res.status(201).json({ ok: true, record });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // Admin records final inspected price (closes the loop on estimate vs actual inspection)
  app.post(
    '/api/estimator/calibration',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const id = String(body.estimateId || body.sellRequestId || '');
        const finalPriceInr = Number(body.finalPriceInr);
        const adminNote = typeof body.adminNote === 'string' ? body.adminNote : undefined;
        if (!id || !Number.isFinite(finalPriceInr) || finalPriceInr <= 0 || finalPriceInr > MAX_INR_PRICE) {
          res.status(400).json({ error: `Valid estimate ID and final inspected price between ₹1 and ₹${MAX_INR_PRICE} required.` });
          return;
        }

        const rawCtx =
          body.fallbackContext && typeof body.fallbackContext === 'object'
            ? (body.fallbackContext as Record<string, unknown>)
            : null;
        const fallbackContext = rawCtx
          ? {
              sellRequestId:
                typeof body.sellRequestId === 'string'
                  ? body.sellRequestId
                  : typeof rawCtx.sellRequestId === 'string'
                    ? rawCtx.sellRequestId
                    : undefined,
              userId: typeof rawCtx.userId === 'string' ? rawCtx.userId : undefined,
              brand: typeof rawCtx.brand === 'string' ? rawCtx.brand : undefined,
              model: typeof rawCtx.model === 'string' ? rawCtx.model : undefined,
              storageGb: Number.isFinite(Number(rawCtx.storageGb)) ? Number(rawCtx.storageGb) : undefined,
              ramGb: Number.isFinite(Number(rawCtx.ramGb)) ? Number(rawCtx.ramGb) : undefined,
              ageMonths: Number.isFinite(Number(rawCtx.ageMonths)) ? Number(rawCtx.ageMonths) : undefined,
              condition: typeof rawCtx.condition === 'string' ? (rawCtx.condition as any) : undefined,
              repairs: Array.isArray(rawCtx.repairs) ? (rawCtx.repairs as any) : undefined,
              accessories: Array.isArray(rawCtx.accessories) ? (rawCtx.accessories as any) : undefined,
              estimatedMinInr: Number.isFinite(Number(rawCtx.estimatedMinInr))
                ? Number(rawCtx.estimatedMinInr)
                : undefined,
              estimatedMaxInr: Number.isFinite(Number(rawCtx.estimatedMaxInr))
                ? Number(rawCtx.estimatedMaxInr)
                : undefined,
              recommendedInr: Number.isFinite(Number(rawCtx.recommendedInr))
                ? Number(rawCtx.recommendedInr)
                : undefined,
              basis: typeof rawCtx.basis === 'string' ? rawCtx.basis : undefined,
            }
          : undefined;

        const record = estimator.updateCalibrationFinalPrice(
          id,
          finalPriceInr,
          adminNote,
          fallbackContext,
        );
        res.json({ ok: true, record });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin views calibration records (estimated vs final prices to improve pricing over time)
  app.get(
    '/api/estimator/history',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        res.json({ history: estimator.getCalibrationHistory() });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin generates AI + statistical calibration insights from saved estimate vs final inspected price records
  app.post(
    '/api/estimator/insights',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        if (Array.isArray(body.records)) {
          estimator.upsertCalibrationRecords(body.records as any);
        }
        const insights = await estimator.generateCalibrationInsights();
        res.json({ insights });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Personalised Phone Recommendations & Funnel Analytics ----
  app.post('/api/recommendations/for-you', optionalAuth, recommendationsRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = await recommendations.getRecommendations({
        userId: req.user?.uid ?? null,
        personalizationEnabled: body.personalizationEnabled !== false,
        consentGiven: body.consentGiven === true,
        budgetMaxInr: body.budgetMaxInr !== undefined ? Number(body.budgetMaxInr) : undefined,
        searches: sanitizeStringList(body.searches, 20, 80),
        viewedIds: sanitizeNumberList(body.viewedIds, 50),
        wishlistIds: sanitizeNumberList(body.wishlistIds, 50),
        purchasedPhoneIds: sanitizeNumberList(body.purchasedPhoneIds, 50),
        cartIds: sanitizeNumberList(body.cartIds, 50),
        limit: body.limit !== undefined ? Number(body.limit) : undefined,
      });
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get('/api/recommendations/similar/:phoneId', (req, res) => {
    try {
      const phoneId = Number(req.params.phoneId);
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : 6;
      const result = recommendations.getSimilarPhones(phoneId, limit);
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post('/api/recommendations/track', optionalAuth, trackRateLimit, (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = recommendations.trackEvent({
        eventType: String(body.eventType ?? '') as any,
        phoneId: Number(body.phoneId),
        placement: String(body.placement ?? '') as any,
        userId: req.user?.uid ?? null,
        orderId: typeof body.orderId === 'string' ? body.orderId : undefined,
        sessionKey: req.ip || 'anon',
      });
      res.status(201).json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.get(
    '/api/admin/recommendations/analytics',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        res.json({ analytics: recommendations.getAdminAnalytics() });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.post(
    '/api/admin/recommendations/analytics/hydrate',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const analytics = recommendations.hydrateAnalytics((body.analytics ?? {}) as any);
        res.json({ analytics });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // ---- Fraud & Stolen Phone Screening, CEIR Verification & Approval Gates ----
  app.post('/api/fraud/screen', requireAuth, fraudScreenRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const brand = String(body.brand ?? '');
      const modelName = String(body.modelName ?? '');
      const storageGb = Number(body.storageGb);
      const ramGb = Number(body.ramGb);
      const ageMonths = Number(body.ageMonths);
      const condition = String(body.condition ?? 'Good') as any;
      const askingPriceInr = Number(body.askingPriceInr);

      let estimatedRecommendedInr =
        body.estimatedRecommendedInr !== undefined && Number.isFinite(Number(body.estimatedRecommendedInr))
          ? Number(body.estimatedRecommendedInr)
          : undefined;
      if (!estimatedRecommendedInr && brand && modelName && Number.isFinite(storageGb) && Number.isFinite(ramGb)) {
        try {
          const est = await estimator.calculateEstimate({
            brand,
            model: modelName,
            storageGb,
            ramGb,
            ageMonths: Number.isFinite(ageMonths) ? ageMonths : 12,
            condition,
            repairs: Array.isArray(body.repairs) ? (body.repairs as any) : ['none'],
            accessories: Array.isArray(body.accessories) ? (body.accessories as any) : [],
          });
          estimatedRecommendedInr = est.recommendedInr;
        } catch {
          // Estimator optional during fraud check
        }
      }

      const submissionId = String(body.submissionId ?? '').trim() || `SUB-${Date.now().toString(36).toUpperCase()}`;
      const rawScreening = await fraudCheck.screenSellSubmission({
        submissionId,
        userId: req.user!.uid,
        brand,
        modelName,
        storageGb: Number.isFinite(storageGb) ? storageGb : 128,
        ageMonths: Number.isFinite(ageMonths) ? ageMonths : 12,
        condition: String(body.condition ?? 'Good'),
        askingPriceInr,
        estimatedRecommendedInr,
        hasDualSim: body.hasDualSim === true,
        imeiRaw: String(body.imei ?? ''),
        imei2Raw: typeof body.imei2 === 'string' ? body.imei2 : undefined,
        billProvided: body.billProvided === true,
        billRefSummary: typeof body.billRefSummary === 'string' ? body.billRefSummary : undefined,
        sellerIdType: typeof body.sellerIdType === 'string' ? body.sellerIdType : undefined,
        sellerIdLast4: typeof body.sellerIdLast4 === 'string' ? body.sellerIdLast4 : undefined,
        sellerInspectionReady: body.sellerInspectionReady !== false,
        photoHashes: sanitizeStringList(body.photoHashes, 10, 128),
        photoNames: sanitizeStringList(body.photoFilenames, 10, 160),
        consentGiven: body.consentGiven !== false,
        includePublicReference: body.includePublicReference === true,
      });

      const stored = fraudCheck.getSubmissionState(submissionId);
      const screening = {
        submissionId,
        imeiMasked: rawScreening.imeiMasked,
        hasDualSim: rawScreening.hasDualSim,
        ...(rawScreening.imei2Masked ? { imei2Masked: rawScreening.imei2Masked } : {}),
        ceirCheck: {
          status: rawScreening.ceirCheck.ceirStatus,
          mode:
            rawScreening.ceirCheck.mode === 'official_ceir_api'
              ? ('official_ceir_api' as const)
              : ('manual_admin_portal' as const),
          verifiedByOfficialApi: rawScreening.ceirCheck.verifiedByOfficialApi,
          portalUrl: rawScreening.ceirCheck.portalUrl,
          referenceId: rawScreening.ceirCheck.referenceId,
          checkedAt: rawScreening.ceirCheck.checkedAt,
          message: rawScreening.ceirCheck.message,
        },
        ...(rawScreening.ceir2Check
          ? {
              ceir2Check: {
                status: rawScreening.ceir2Check.ceirStatus,
                mode:
                  rawScreening.ceir2Check.mode === 'official_ceir_api'
                    ? ('official_ceir_api' as const)
                    : ('manual_admin_portal' as const),
                verifiedByOfficialApi: rawScreening.ceir2Check.verifiedByOfficialApi,
                portalUrl: rawScreening.ceir2Check.portalUrl,
                referenceId: rawScreening.ceir2Check.referenceId,
                checkedAt: rawScreening.ceir2Check.checkedAt,
                message: rawScreening.ceir2Check.message,
              },
            }
          : {}),
        ...(rawScreening.publicReference ? { publicReference: rawScreening.publicReference } : {}),
        billStatus: stored?.billStatus ?? (body.billProvided === true ? 'pending' : 'missing'),
        sellerIdType: stored?.sellerIdType ?? (typeof body.sellerIdType === 'string' ? body.sellerIdType : ''),
        sellerIdMasked: stored?.sellerIdMasked ?? '',
        sellerIdStatus: stored?.sellerIdStatus ?? 'pending',
        physicalInspectionStatus: stored?.physicalInspectionStatus ?? 'pending',
        riskLevel: rawScreening.riskLevel,
        riskScore: rawScreening.riskScore,
        blockedFromApproval: rawScreening.blockedFromApproval,
        blockReasons: rawScreening.blockReasons,
        flags: rawScreening.flags,
        aiStatus: rawScreening.aiStatus,
        aiSummary: rawScreening.aiSummary,
        aiRecommendedChecks: rawScreening.aiRecommendedChecks,
        needsManualReview: rawScreening.needsManualReview,
        screenedAt: rawScreening.createdAt,
      };

      res.json({ screening });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  app.post(
    '/api/admin/fraud/ceir-check',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const raw = await fraudCheck.verifyCeirStatus(String(body.imei ?? ''));
        res.json({
          ceirCheck: {
            status: raw.ceirStatus,
            mode: raw.mode === 'official_ceir_api' ? 'official_ceir_api' : 'manual_admin_portal',
            verifiedByOfficialApi: raw.verifiedByOfficialApi,
            portalUrl: raw.portalUrl,
            referenceId: raw.referenceId,
            checkedAt: raw.checkedAt,
            message: raw.message,
          },
        });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin-only public Google Search model spec / price context (strictly NO IMEIs, bills, or seller IDs)
  app.post(
    '/api/admin/fraud/public-reference',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const reference = await fraudCheck.fetchPublicListingContext({
          brand: String(body.brand ?? ''),
          modelName: String(body.modelName ?? ''),
          storageGb: Number(body.storageGb ?? 128),
          askingPriceInr: Number(body.askingPriceInr ?? 0),
        });
        res.json({ reference });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.get(
    '/api/admin/fraud/blacklist',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        res.json({ entries: fraudCheck.getBlacklist() });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.post(
    '/api/admin/fraud/blacklist',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const entry = fraudCheck.addToBlacklist({
          imeiRaw: String(body.imei ?? ''),
          reason: String(body.reason ?? ''),
          source: 'admin',
          addedBy: req.user?.email || 'admin',
        });
        res.status(201).json({ entry });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.get(
    '/api/admin/fraud/submissions',
    requireAuth,
    requireBootstrappedAdmin,
    (_req: AuthenticatedRequest, res) => {
      try {
        res.json({ submissions: fraudCheck.listSubmissionStates() });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.post(
    '/api/admin/sell-requests/:id/verify',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const submissionId = String(req.params.id ?? '');
        const rawDecision = String(body.decision ?? 'Under Review');
        const allowedDecisions = new Set([
          'New',
          'Submitted',
          'IMEI Check',
          'Inspection',
          'Changes Requested',
          'Under Review',
          'Approved',
          'Rejected',
          'Paid',
        ]);
        const decision = (
          allowedDecisions.has(rawDecision) ? rawDecision : 'Under Review'
        ) as
          | 'New'
          | 'Submitted'
          | 'IMEI Check'
          | 'Inspection'
          | 'Changes Requested'
          | 'Under Review'
          | 'Approved'
          | 'Rejected'
          | 'Paid';
        const finalPriceInr =
          body.finalPriceInr !== undefined && Number.isFinite(Number(body.finalPriceInr))
            ? Number(body.finalPriceInr)
            : undefined;
        const parsedCeirDate =
          typeof body.ceirCheckedAt === 'number' && Number.isFinite(body.ceirCheckedAt)
            ? body.ceirCheckedAt
            : typeof body.ceirCheckedDate === 'string' && body.ceirCheckedDate.trim()
              ? Date.parse(body.ceirCheckedDate.trim())
              : undefined;

        const state = fraudCheck.verifyAndDecideSubmission({
          submissionId,
          adminEmail: req.user?.email || 'admin',
          decision,
          ceirStatus: body.ceirStatus as CeirStatus | undefined,
          ceir2Status: body.ceir2Status as CeirStatus | undefined,
          ceirCheckedAt: Number.isFinite(parsedCeirDate) ? parsedCeirDate : undefined,
          ceirReferenceId: typeof body.ceirReferenceId === 'string' ? body.ceirReferenceId : undefined,
          billStatus: body.billStatus as VerificationDocStatus | undefined,
          sellerIdStatus: body.sellerIdStatus as VerificationDocStatus | undefined,
          physicalInspectionStatus: body.physicalInspectionStatus as PhysicalInspectionStatus | undefined,
          hasDualSim: typeof body.hasDualSim === 'boolean' ? body.hasDualSim : undefined,
          imeiMasked: typeof body.imeiMasked === 'string' ? body.imeiMasked : undefined,
          imei2Masked: typeof body.imei2Masked === 'string' ? body.imei2Masked : undefined,
          finalPriceInr,
          note: typeof body.adminNote === 'string' ? body.adminNote : undefined,
        });

        if (finalPriceInr && finalPriceInr > 0 && (decision === 'Approved' || decision === 'Paid')) {
          try {
            estimator.updateCalibrationFinalPrice(
              submissionId,
              finalPriceInr,
              typeof body.adminNote === 'string' ? body.adminNote : undefined,
            );
          } catch {
            // Optional if calibration record isn't hydrated in memory yet
          }
        }

        res.json({
          verification: {
            submissionId: state.submissionId,
            imeiMasked: state.imeiMasked,
            hasDualSim: state.hasDualSim,
            ...(state.imei2Masked ? { imei2Masked: state.imei2Masked } : {}),
            ceirCheck: {
              status: state.ceirStatus,
              mode: process.env.CEIR_API_ENDPOINT && process.env.CEIR_API_KEY
                ? ('official_ceir_api' as const)
                : ('manual_admin_portal' as const),
              verifiedByOfficialApi: Boolean(process.env.CEIR_API_ENDPOINT && process.env.CEIR_API_KEY),
              portalUrl: 'https://ceir.sancharsaathi.gov.in',
              referenceId: state.ceirReferenceId,
              checkedAt: state.ceirCheckedAt,
              message: state.inspectionNote || 'Admin verification updated.',
            },
            ...(state.hasDualSim || state.ceir2Status
              ? {
                  ceir2Check: {
                    status: state.ceir2Status ?? 'manual_check_required',
                    mode:
                      process.env.CEIR_API_ENDPOINT && process.env.CEIR_API_KEY
                        ? ('official_ceir_api' as const)
                        : ('manual_admin_portal' as const),
                    verifiedByOfficialApi: Boolean(process.env.CEIR_API_ENDPOINT && process.env.CEIR_API_KEY),
                    portalUrl: 'https://ceir.sancharsaathi.gov.in',
                    referenceId: state.ceirReferenceId,
                    checkedAt: state.ceirCheckedAt,
                    message: state.inspectionNote || 'Dual-SIM IMEI 2 check recorded.',
                  },
                }
              : {}),
            billStatus: state.billStatus,
            sellerIdType: state.sellerIdType,
            sellerIdMasked: state.sellerIdMasked,
            sellerIdStatus: state.sellerIdStatus,
            physicalInspectionStatus: state.physicalInspectionStatus,
            riskLevel: state.riskLevel,
            riskScore: state.blockedFromApproval ? 100 : 10,
            blockedFromApproval: state.blockedFromApproval,
            blockReasons: state.blockReasons,
            flags: state.flags,
            aiStatus: 'not_needed' as const,
            aiSummary: state.inspectionNote || 'Updated by admin.',
            aiRecommendedChecks: [],
            needsManualReview: false,
            screenedAt: state.updatedAt,
          },
        });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Public safe AI configuration metadata (booleans & validated model/index names only — never exposes keys or raw env values)
  app.get('/api/ai/status', (_req, res) => {
    const configWarnings = [
      ...getGeminiConfigWarnings(),
      ...getPineconeConfigWarnings(),
    ];
    res.json({
      provider: 'gemini',
      geminiConfigured: Boolean(resolveConfiguredGeminiKey()),
      pineconeConfigured: Boolean(process.env.PINECONE_API_KEY?.trim()),
      model: DEFAULT_GEMINI_MODEL,
      embeddingModel: DEFAULT_EMBEDDING_MODEL,
      embeddingDimension: EMBEDDING_DIMENSION,
      pineconeIndexName: DEFAULT_PINECONE_INDEX_NAME,
      pineconeDimension: PINECONE_DIMENSION,
      ...(configWarnings.length > 0 ? { configWarnings } : {}),
    });
  });

  // Admin-only live connection check for Gemini (Interactions + Embeddings) and Pinecone index
  app.post(
    '/api/admin/ai/test-connections',
    requireAuth,
    requireBootstrappedAdmin,
    async (_req: AuthenticatedRequest, res) => {
      try {
        const [gemini, pinecone] = await Promise.all([
          testGeminiConnection(),
          testPineconeConnection(),
        ]);
        res.json({
          ok: gemini.ok && pinecone.ok,
          gemini,
          pinecone,
          testedAt: Date.now(),
        });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin-only catalog embedding sync into Pinecone (matches 768-dim Gemini embeddings)
  app.post(
    '/api/admin/ai/sync-catalog',
    requireAuth,
    requireBootstrappedAdmin,
    async (_req: AuthenticatedRequest, res) => {
      try {
        const catalog = payments.getCatalogSnapshot().map((item) => ({
          id: item.id,
          name: item.name,
          brand: item.brand,
          priceInr: item.priceInr,
          condition: item.condition,
          status: item.status,
          storageGb: item.storageGb,
          ramGb: item.ramGb,
          ageMonths: item.ageMonths,
        }));
        const result = await syncCatalogToPinecone(catalog);
        res.json({
          ok: true,
          ...result,
          syncedAt: Date.now(),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to sync catalog to Pinecone.';
        res.status(503).json({ error: message, code: 'pinecone_sync_failed' });
      }
    },
  );

  // Public approved FAQs (used by Mobii & help; never contains customer data or internal docs)
  app.get('/api/faqs', (_req, res) => {
    res.json({
      faqs: faqs.listFaqs(),
      notDecidedTopics: faqs.notDecidedTopics,
    });
  });

  // Admin-only FAQ management (auto-embeds with Gemini & updates Pinecone `faqs` namespace)
  app.post(
    '/api/admin/faqs',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = await faqs.createFaq({
          id: body.id,
          question: body.question,
          answer: body.answer,
          category: body.category,
        });
        res.status(201).json(result);
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.put(
    '/api/admin/faqs/:id',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = await faqs.updateFaq(String(req.params.id ?? ''), {
          question: body.question,
          answer: body.answer,
          category: body.category,
        });
        res.json(result);
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  app.delete(
    '/api/admin/faqs/:id',
    requireAuth,
    requireBootstrappedAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await faqs.deleteFaq(String(req.params.id ?? ''));
        res.json(result);
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Admin-only full re-embed & sync of all approved FAQs to Pinecone `faqs` namespace
  app.post(
    '/api/admin/faqs/sync-pinecone',
    requireAuth,
    requireBootstrappedAdmin,
    async (_req: AuthenticatedRequest, res) => {
      try {
        const result = await faqs.syncAllToPinecone();
        res.json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof FaqServiceError) {
          sendApiError(res, err);
          return;
        }
        const message = err instanceof Error ? err.message : 'Failed to sync FAQs to Pinecone.';
        res.status(503).json({ error: message, code: 'faq_pinecone_sync_failed' });
      }
    },
  );

  // Admin-only hydrate server FAQ store from persisted Firestore approved snapshot
  app.post(
    '/api/admin/faqs/hydrate',
    requireAuth,
    requireBootstrappedAdmin,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const rows = Array.isArray(body.faqs) ? body.faqs : [];
        const updated = faqs.replaceFromSnapshot(
          rows as Array<{ id: string; question: string; answer: string; category?: string; updatedAt?: number }>,
        );
        res.json({ faqs: updated, notDecidedTopics: faqs.notDecidedTopics });
      } catch (err) {
        sendApiError(res, err);
      }
    },
  );

  // Vite dev middleware or static dist server
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `GetSetMobiles server running on http://0.0.0.0:${PORT} (payment mode: ${payments.getConfig().mode})`,
    );
    // Non-blocking initial sync of approved FAQs to Pinecone when both server secrets are configured
    if (resolveConfiguredGeminiKey() && process.env.PINECONE_API_KEY?.trim()) {
      void faqs
        .syncAllToPinecone()
        .then((res) => {
          console.log(
            `Mobii FAQs synced to Pinecone index "${res.indexName}" namespace "${res.namespace}" (${res.count} record(s)).`,
          );
        })
        .catch((err) => {
          console.warn(
            `Mobii FAQ initial Pinecone sync skipped: ${err instanceof Error ? err.message : 'unknown error'}`,
          );
        });
    }
  });
}

void startServer();
