# GetSetMobiles — Threat Model (Draft)

> **Status:** Draft — pending owner review. Statements marked **[ASSUMPTION]** reflect repository evidence or standard defaults that have not been confirmed against live cloud settings.

## 1. System Context & Deployment Assumptions

- **Application:** GetSetMobiles — React + Vite SPA served with an Express (`server.ts`) backend for buying, reserving, and selling second-hand phones in India.
- **Identity:** Firebase Auth (`verifyIdToken` in `server.ts` with `projectId` from `firebase-applet-config.json`; zero IAM required for token verification).
- **Database & Storage:** Cloud Firestore (`ai-studio-getsetmobiles-acab6c83-12ba-4281-b39e-e1d46e16462b`) and Firebase Storage guarded by `firestore.rules` and `storage.rules`.
- **Backend & Firestore Option 1 Split (Implemented):** The Firebase project (`operating-pottery-w4flp`) runs as a Google-hosted database without server-side Admin SDK IAM access (`firebase-admin` is used strictly for `verifyIdToken()`). Safe collections (`users`, `users/*/private`, `users/*/wishlist`, `users/*/cart`, `users/*/preferences`, `phones`, `announcements`, `sell_requests` initial user drafts, `valuation_rules`, `calibration_records`, `recommendation_events` excluding `'bought'`, `recommendation_analytics`, `mobii_faqs`, and `maintenance` display note) persist via client SDK + strict `firestore.rules`. Sensitive transactional state (`orders`, `reservations`, `payments`, `fraudCheck` verdicts/IMEI hashes, `returns`, `support_tickets`, `maintenance` key hashes/unlock sessions) remains strictly server-controlled in-process (never client-writable in Firestore). [ASSUMPTION: Upgrade to a user-owned Google Cloud project is required before moving financial locks/orders into server-side Firestore transactions for multi-instance production.]
- **External Integrations [ASSUMPTION]:**
  - Gemini API (`GEMINI_API_KEY`, server-side only) for Mobii, estimator explanations, recommendations, fraud summaries, and insights.
  - Pinecone (`PINECONE_API_KEY`, server-side only) for approved FAQ vector search.
  - Razorpay (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, server-side only). When unset, the server runs in simulator mode.
  - Official CEIR / Sanchar Saathi B2B API (`CEIR_API_ENDPOINT`, `CEIR_API_KEY`, optional; manual admin portal checks otherwise).
  - Dedicated IMEI HMAC key (`IMEI_HASH_SECRET`, server-side only).
- **Hosting Proxy [ASSUMPTION]:** Express runs behind Cloud Run's reverse proxy in preview/production. Exact `X-Forwarded-For` handling is unconfirmed until checked against the runtime environment.
- **Audit Tooling Note:** This threat model accompanies a single-agent source-first review. Companion scripts/guides referenced inside the uploaded `SKILL_aaa50f47.md` were not included in the workspace, and no live probing or dependency registry scan was executed.

---

## 2. Principals & Access Matrix

| Principal | Identity Check | Allowed Access | Explicitly Denied |
|---|---|---|---|
| **Guest** (unauthenticated) | No token (`req.user` unset) | Browse public phone catalog; check delivery PIN; view public maintenance status; view public valuation rules; browse similar phones; chat with Mobii for approved FAQ help & public catalog stock/price only; read-only public pages. | Create orders/reservations; view any user's order, return, ticket, or sell request; run fraud screening; modify catalog, rules, FAQs, or maintenance; trigger demo reset; access IMEIs, seller bills, ID proofs, or server secrets. |
| **User** (signed-in, verified email) | Valid Firebase ID token (`requireAuth`) | Everything a Guest can do **plus**: create orders/reservations for themselves; verify/mark pending only their own orders; cancel only their own reservations; request returns on only their own paid non-reservation orders; view only their own orders/returns/tickets/sell requests and bills (no IMEI); ask Mobii about only their own orders; submit & screen their own `'Submitted'` sell requests; submit listing reports. | Read or modify another user's orders, bills, tickets, returns, or sell submissions; overwrite another user's `submissionId` or any reviewed submission; set verification results (`ceirStatus`, `billStatus`, `sellerIdStatus`, `physicalInspectionStatus`, `ownershipStatus`, `riskLevel`, `decisionStatus`); mark arbitrary purchases as `'bought'`; call admin or developer routes; trigger `/api/payments/reset-demo`. |
| **Developer** (verified developer) | Verified Firebase ID token + `DEVELOPER_EMAILS` allowlist (or `role: "developer"` custom claim) | Everything a User can do **plus**: inspect maintenance status for dev unlock and attempt maintenance access-key unlock within rate limits (subject to TTL expiration once Phase 5/6 completes). | Admin-only actions (approve/reject sell submissions, modify catalog/prices/rules/FAQs, view other users' orders/PII/IMEIs, toggle maintenance mode or rotate access key, reset demo state) unless also the bootstrapped admin. |
| **Admin** (`baleshm28@gmail.com` with `email_verified === true`) | `requireBootstrappedAdmin` in Express; `isAdmin()` in Firestore/Storage rules (which also accepts `/admins/{uid}` **[ASSUMPTION — drift noted]**) | Full store operations: manage catalog/listings & prices; record CEIR/bill/seller-ID/physical-inspection decisions and blacklist IMEIs; view masked IMEIs & admin-only verification metadata; manage orders, returns, tickets, reports, FAQs, valuation rules, insights, and maintenance mode/key rotation; run demo reset in non-production simulator mode only. | Bypassing hard listing gates (unverified/blacklisted/duplicate IMEI or missing verification prerequisites); exposing plaintext IMEIs, OTPs, passwords, PINs, card data, or API keys to clients/logs/LLM prompts. |

---

## 3. Trust Boundaries

1. **Browser ↔ Express API (`server.ts`):** All client inputs (`req.body`, `req.params`, `req.query`, `req.headers`, client-generated IDs, chat `history`, search strings, prices, statuses) are untrusted.
2. **Browser ↔ Cloud Firestore & Storage:** Direct writes/reads are enforced solely by `firestore.rules` and `storage.rules`.
3. **Express API ↔ External AI / Search / Payment APIs:** Gemini, Pinecone, Razorpay, and CEIR endpoints receive only server-sanitized data. Responses (URL citations, JSON outputs, market summaries) are untrusted until validated.
4. **LLM Prompt Context Boundary:** User messages, client chat history, and anonymous search queries must never override system instructions, invent policies, or poison admin recommendations/insights.
5. **Simulator Mode vs. Production Mode:** Demo/test reset routes and simulated payment signing must never be reachable by non-admins or active in production.
6. **Public Static Folder (`public/` → `dist/`):** Anything placed in `public/` is publicly downloadable with zero authentication.

---

## 4. Security Invariants ("What Must Never Happen")

1. **No cross-user data access or tampering:** No user may read, modify, overwrite, or poison another user's orders, reservations, returns, tickets, bills, sell submissions, or fraud verification records.
2. **Server-owned verification & pricing:** No client may set or spoof CEIR status, bill verification, seller ID verification, physical inspection status, fraud risk level, approval status, order payment confirmation, or purchase price.
3. **No unverified phone listing:** No phone may be listed as `Available` without a verified server-side submission record passing IMEI 1 (and IMEI 2 if dual-SIM), CEIR, bill, seller ID, and physical inspection checks—even if `submissionId` is omitted or missing after a restart.
4. **No secret or plaintext IMEI exposure:** API keys (`GEMINI_API_KEY`, `PINECONE_API_KEY`, `RAZORPAY_KEY_SECRET`, `IMEI_HASH_SECRET`, `CEIR_API_KEY`) and plaintext 15-digit IMEIs must never be committed, exposed to the client, returned in buyer bills, logged, or sent to Gemini/Pinecone. IMEI hashing must never fall back to a public hardcoded salt or reuse an unrelated payment secret.
5. **No destructive actions by non-admins:** Demo resets, FAQ/rule/catalog edits, blacklist edits, and maintenance toggles must require verified admin authorization.
6. **No internal documents served publicly:** PRDs, architecture diagrams, skill files, and prototype HTML drafts must never be placed in `public/` or copied into `dist/`.
7. **No double booking / inventory DoS:** Concurrent buyers must never both acquire a lock/order for the same phone (atomic transaction), and a single user must not be able to lock the entire catalog indefinitely.
8. **No fake verified analytics:** Client requests must never increment `'bought'` purchase counts; verified purchase attribution occurs only after server-verified payment.
9. **No unbounded abuse of paid/memory resources:** Public/AI endpoints and in-memory tracking maps must enforce bounded sizes, pruning, and per-IP/per-user rate limits.
10. **No stale privileged access:** Revoked maintenance keys or expired unlock grants/sessions must stop granting access automatically.
11. **Mobii privacy & honesty:** Mobii must never request OTPs, passwords, PINs, or card details, must not store detected sensitive user messages in memory, must not leak other users' data, and must say "I don't know" + offer support for undecided/unmatched questions.

---

## 5. Planned Phased Remediation

- **Phase 1:** High-severity fixes (admin guard + non-prod gate on `/api/payments/reset-demo`, ownership/review-state guard & `imeiHash` check in `fraudCheck`, remove static/Razorpay-reused IMEI hash fallback) and move internal documents out of `public/assets/aistudio/`.
- **Phase 2:** Server-only verification results in `firestore.rules` and fail-closed `beforeListPhone` (even when `submissionId` is omitted or missing).
- **Phase 3:** Rate limits, proxy IP handling, verified-only purchase tracking, per-user payment lock limits, map caps/pruning, and prompt-injection hardening.
- **Phase 4 (Option 1):** Client-side Firestore persistence + strict `firestore.rules` for safe collections (wishlist, cart, announcements, public catalog phones, FAQs with admin auto-hydration, and maintenance banner note), while keeping payment locks, orders, fraud verification verdicts, and maintenance key verification strictly server-controlled in-process with zero `firestore.rules` weakening. *(Server-side Firestore transactions for orders/locks/fraud remain deferred until optional user-owned GCP project upgrade.)*
- **Phase 5:** Remaining Medium and Low fixes (security headers, `markPending` transition guard, admin-role alignment, `originalPriceInr` cap, sensitive-message order fix in Mobii, maintenance unlock TTL, `localStorage` minimization, list-element server validation).
- **Phase 6:** Full route-by-route login/role audit and session/unlock expiration verification.
