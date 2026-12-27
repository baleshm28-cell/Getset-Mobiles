# GetSetMobiles — Testing Plan & Results (`TESTING.md`)

> **Honesty Rule:** Never mark a test **Passed** unless it was actually executed in this environment with observed output. Use `Not Run`, `Blocked`, `Manual Needed`, `Passed`, or `Failed`.

---

## 1. Stage 1 Verification Log

| Check | Method | Result | Notes |
|---|---|---|---|
| Four foundation docs exist (`RULES.md`, `PLAN.md`, `OPEN_QUESTIONS.md`, `TESTING.md`) | File creation & workspace check | **Passed** | All four files written in repository root. |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| Browser render & interactive state toggle (`Overview` / `Loading` / `Empty` / `Error`) | Manual check in preview | **Manual Needed** | User should confirm preview loads and segmented state tabs work. |
| Native Android Gradle build / emulator run | Android Studio | **Blocked (Not available here)** | No Android SDK/Kotlin/Compose toolchain in this container. |
| Firebase Auth / Firestore / Storage / Cloud Functions | Firebase | **Not Run** | Deferred until Stage 2 platform confirmation & setup. |
| Razorpay test-mode payment flow | Razorpay | **Not Run** | Deferred until Stage 7 (requires test API keys in Secrets). |

### Stage 2 Verification Log (Design and Navigation)

| Check | Method | Result | Notes |
|---|---|---|---|
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| Welcome animation, logo zoom-across & tap-to-skip | Manual check in preview | **Manual Needed** | Confirm welcome appears, logo zooms across & exits, and tap/Escape skips immediately. |
| Dark (black→burgundy), Light (lavender→green) & Admin violet contrast | Manual check in preview | **Manual Needed** | Check readability on buttons, cards, header, side menu, and footer in both modes. |
| Responsive layout (small phone 360px, large phone 412px, tablet 768px) | Manual check in preview | **Manual Needed** | Confirm header + bottom nav fit without overflow and touch targets are easy to tap. |
| Reduced motion (`prefers-reduced-motion: reduce`) | Manual check in preview | **Manual Needed** | Confirm animations and press transforms disable when OS reduced motion is enabled. |

### Stage 3 Verification Log (Browsing Screens)

| Check | Method | Result | Notes |
|---|---|---|---|
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| Original studio phone renders generated (6 files, front/back pairs) | `generate_image` tool | **Passed** | Saved under `/src/assets/images/`; remaining phones use inline SVG angles. |
| Welcome → centered Login → Home flow | Manual check in preview | **Manual Needed** | Confirm welcome finishes/skips into centered Login, then enters Home. |
| Hero carousel auto-slide, swipe, arrows & dots | Manual check in preview | **Manual Needed** | Confirm latest + sold phones slide, swipe, pause on hover, and open details. |
| Search, filters (age, price, brand, RAM, storage, condition, newest first) | Manual check in preview | **Manual Needed** | Confirm matching results, clear-all recovery, and mobile filter toggle. |
| Phone details swipeable viewer, spec tiles & more phones | Manual check in preview | **Manual Needed** | Confirm swipe & angle thumbnails switch Front/Back/Side/Bottom views. |
| Wishlist & Cart add/remove + live counts + Order tracking box placement | Manual check in preview | **Manual Needed** | Confirm tracking box sits top on phones and left sidebar on wide screens. |

### Stage 4 Verification Log (Cart, Reservation, Orders)

| Check | Method | Result | Notes |
|---|---|---|---|
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| Cart → Checkout (UPI/Card, no card numbers/CVV) | Manual check in preview | **Manual Needed** | Confirm full purchase marks phone Sold and updates orders/tracking. |
| Reserve for ₹500 validation (name, 10-digit mobile, address) | Manual check in preview | **Manual Needed** | Confirm plain-language errors block empty/invalid submissions. |
| Reserved phone locking across Home, Details, Cart & Wishlist | Manual check in preview | **Manual Needed** | Confirm reserved phone shows lock + "Reserved" and leaves Cart. |
| Interactive Reservation Bill (stamp, 4 steps, TBD address, copy/download/print) | Manual check in preview | **Manual Needed** | Confirm `.txt` download and print layout work cleanly. |
| My Orders (tracking steps, View bill, Pay balance, Return request, Reset demo) | Manual check in preview | **Manual Needed** | Confirm Pay balance charges `price - 500`, updates bill to `PAID IN FULL`, and marks phone Sold. |

### Stage 5 Verification Log (Sell, Admin, Developer)

| Check | Method | Result | Notes |
|---|---|---|---|
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| 3-step Sell form (Phone, Condition, Photos & video) & negotiable estimate | Manual check in preview | **Manual Needed** | Confirm step validation, live demo estimate (formula marked TBD), and submission into My submissions. |
| Admin CRUD (add, edit, inline price update, delete) & announcement banner | Manual check in preview | **Manual Needed** | Confirm edits, deletions, and published announcements reflect immediately on User Home. |
| Admin Requests (sell approve→Home/reject+reason, return accept/reject, support reply) | Manual check in preview | **Manual Needed** | Confirm approving a sell request lists the phone on Home, return decision updates My Orders, and replies show in Support. |
| Weekly & Monthly sales reports (admin only) | Manual check in preview | **Manual Needed** | Confirm toggle switches chart between Weekly/Monthly sample data plus live session demo orders. |
| Maintenance mode, patience quote & Developer panel key unlock/revoke | Manual check in preview | **Manual Needed** | Confirm enabling blocks regular user nav with patience quote, generates key, unlocks Developer panel, and turning off revokes access. |

### Stage 6 Verification Log (Login, Roles & Security)

| Check | Method | Result | Notes |
|---|---|---|---|
| Firebase provisioning (`GetFirebaseTos` + `ProvisionFirebase`) | RPC tool | **Passed** | Project `operating-pottery-w4flp`, DB `ai-studio-getsetmobiles-acab6c83-12ba-4281-b39e-e1d46e16462b`. |
| Firestore & Storage rules ESLint check (`npx eslint firestore.rules storage.rules`) | ESLint security plugin | **Passed** | `0 errors, 0 warnings` (hardened `maintenance_access` `get` ID guard and split Storage `create`/`update`/`delete` + path-segment validation). |
| Firestore rules deployment (`DeployRules`) | RPC tool | **Passed** | Deployed `firestore.rules` cleanly (`{}`). |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`, no errors). |
| Storage rules deployment (`storage.rules`) | Firebase Console | **Manual Needed** | Cloud Storage is not auto-provisioned/deployed by AI Studio; paste/deploy `storage.rules` in Firebase Console. |
| Email/Password sign-in, registration, verification & password reset | Manual check in preview | **Manual Needed** | Toggle Email/Password ON in Firebase Console (Authentication → Sign-in method) if disabled; Google Sign-In is ready immediately. |
| Cross-user / role negative tests (`security_spec.md` Dirty Dozen) | Manual / Emulator | **Not Run** | No local Firestore Emulator in container; verify manually with two test accounts and server-assigned `admins`/`developers` docs. |

### Stage 8 Verification Log (Payments & Atomic Lock)

| Check | Method | Result | Notes |
|---|---|---|---|
| Server payment & lock unit/concurrency suite (`npx tsx tests/payments_lock.test.ts`) | Automated test script | **Passed** | All 7 tests passed: server pricing, simultaneous double-booking (`409 Conflict`), failed payment lock release, pending payment stays unconfirmed, invalid HMAC signature rejection, cross-buyer balance isolation (`403`), and Razorpay HMAC-SHA256 spec match. |
| Dependency security audit (`bun audit`) | Audit tool | **Passed** | `No vulnerabilities found (checked 491 packages)`. |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Verified after TypeScript narrowing fix in `CheckoutView.tsx`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Verified after TypeScript narrowing fix in `CheckoutView.tsx`. |
| Live Razorpay Test Mode Checkout popup | Browser / Razorpay keys | **Not Run (Keys Not Set)** | Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test mode) in Settings → Secrets to test live Razorpay Checkout; preview runs the clearly labelled Server Test Simulator until keys are added. |
| Multi-instance persistent payment ledger | Cloud Functions / DB | **Not Run (Single-process memory)** | Locks and orders run atomically inside the running Express process (`server.ts`); persistent multi-instance cloud transactions require Cloud Functions (Blaze) or a user-owned backend DB. |

### Stage 9 Verification Log (Returns, Delivery, Support & Reports)

| Check | Method | Result | Notes |
|---|---|---|---|
| Stage 8 payment/lock regression suite (`npx tsx tests/payments_lock.test.ts`) | Automated test script | **Passed** | All 7 payment & atomic lock tests still pass after adding `nowFn` and read-only order accessors. |
| Stage 9 ops unit & transition suite (`npx tsx tests/stage9_ops.test.ts`) | Automated test script | **Passed** | All 7 tests passed: empty real-order reports (`0` orders, `₹0`, refunds `TBD`), PIN check (`2 to 3 days` for sample supported PINs, outside-zone message, `400` malformed), return ownership/paid/duplicate/isolation guards, `requested` → `accepted`/`rejected` lock (`409` on double decision), 24h expiry (`409`), support ticket isolation + `Open` → `Replied` lock, and exact weekly/monthly real-order revenue excluding failed/pending orders. |
| Live Express HTTP auth & validation smoke check (`curl` on port 3000) | Live server check | **Passed** | `POST /api/delivery/check` returned `200` (valid PIN) and `400` (malformed); unauthenticated requests returned `401` on `/api/returns`, `/api/returns/:id/decision`, `/api/support/tickets`, `/api/support/tickets/:id/reply`, and `/api/reports/sales`. |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`). |
| Live browser end-to-end check with two signed-in accounts (user + admin) | Manual check in preview | **Manual Needed** | Verify PIN check UI in Checkout, 24h return reason submission in My Orders, support ticket + admin reply, and weekly/monthly report totals after completing a verified test purchase. |
| Real 403 non-admin token check against live Express routes | Manual / Two-account test | **Not Run** | Verified `401` unauthenticated via `curl` and service-layer owner isolation via `stage9_ops.test.ts`; test live `403` using a regular Firebase user ID token on `/api/reports/sales`, `/api/returns/:id/decision`, and `/api/support/tickets/:id/reply`. |

### Stage 10 Verification Log (Mobii AI Assistant)

| Check | Method | Result | Notes |
|---|---|---|---|
| Stage 8 & 9 regression suites (`payments_lock.test.ts`, `stage9_ops.test.ts`) | Automated test script | **Passed** | All 7 payment/lock tests and all 7 Stage 9 tests passed after adding read-only `getCatalogSnapshot()`. |
| Stage 10 Mobii unit & safety suite (`npx tsx tests/stage10_mobii.test.ts`) | Automated test script | **Passed** | All 7 tests passed: system grounding prompt (live catalog, AI identity, TBD rules, refusal, secret safety), sensitive secret detector (blocks OTP/CVV/card/password/UPI PIN while allowing 6-digit delivery PINs), pre-Gemini secret interception, `gemini-helium` + `store: false` structured JSON contract, `"I don't know"` + `suggestSupport: true` enforcement, `400`/`503` error honesty, and `429` rate limit. |
| Live Express HTTP validation & safety check (`POST /api/mobii/chat`) | Live `curl` check | **Passed** | Empty message returned `400`; `"My OTP is 123456"` returned `200` from `safety-guard` with `suggestSupport: true` without calling Gemini. |
| Live outbound Gemini API call from container | Live `curl` + SDK probe | **Failed (Container Timeout)** | `GEMINI_API_KEY` is present (non-placeholder), but outbound request to Gemini timed out (`APIConnectionTimeoutError`). Added explicit 20s timeout returning honest HTTP `504` with **Open 24x7 support** button. Re-test from a live network environment. |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`). |
| Floating bottom-right Mobii UI, Escape close, focus restore & reduced motion | Manual check in preview | **Manual Needed** | Confirm Mobii button sits cleanly above mobile bottom nav, chat window clearly says AI assistant, quick prompts send, and **Open 24x7 support** navigates properly. |

### Stage 11 Verification Log (Maintenance Access)

| Check | Method | Result | Notes |
|---|---|---|---|
| Stage 11 maintenance security suite (`npx tsx tests/stage11_maintenance.test.ts`) | Automated test script | **Passed** | All 9 tests passed: OFF default & no secret leak, CSPRNG random key generation (`GSM-XXXX-XXXX-XXXX`), non-developer refusal even with valid key (`403`), wrong/blank key refusal (`403`/`400`), verified developer unlock & update note, key rotation revoking old key & session (`403`), turning OFF stopping key & unlocked sessions immediately (`403`), fresh key on re-enable rejecting all old keys, and 5-attempt rate limit (`429`). |
| Live Express HTTP auth & leak smoke check (`/api/maintenance/*`) | Live `curl` check | **Passed** | `GET /api/maintenance/status` returned `200` with `{ active: false, lastDevNote: "" }` (no key/hash/hints); unauthenticated calls returned `401` on `admin/status`, `admin/enable`, `admin/disable`, `developer/verify`, and `developer/note`. |
| Production build (`compile_applet` / `npm run build`) | Build tool | **Passed** | Output: `Build succeeded - the applet is compiled`. |
| Static lint (`lint_applet` / `npm run lint`) | Lint tool | **Passed** | Output: `Linting completed successfully` (`tsc --noEmit`). |
| End-to-end browser check with Admin + Developer Firebase accounts | Manual check in preview | **Manual Needed** | Sign in as admin to enable maintenance & copy the one-time key; configure a developer account (Firebase custom claim `role: "developer"` or server-side `DEVELOPER_EMAILS`) and verify wrong key, valid key, rotation, and turn-off revocation in the browser. |

---

## Stage 12 Release Readiness Audit (Final Pre-Release Check)

> **VERDICT: NOT READY FOR PUBLIC PRODUCTION LAUNCH**
> *(Ready for preview/staging testing only. Payments remain strictly in **test mode** — never switched to live.)*

### 1. Standards & Compliance Audit

| Standard / Document | Check Result | Observed Evidence | Launch Gaps / Blockers |
|---|---|---|---|
| **Project Docs (`RULES.md` / `PLAN.md`)** | **Partial (Passed in preview)** | All 12 stages built; `TBD` policies kept explicit; no silent stack switch flagged. | Target docs requested Kotlin/Compose + Cloud Functions + Cloud Storage; workspace runs React/Vite/Express with in-memory server modules until migrated. |
| **ISO/IEC 25010 (Quality, Reliability, Performance)** | **Partial** | `compile_applet` & `tsc --noEmit` pass; `30/30` automated tests pass (Stages 8–11); local TTFB `8.6ms` (`/`), `1.9ms` (`/api/payments/config`), `2.6ms` (`/api/maintenance/status`); `dist/` CSS `76 KB` (`11.5 KB` gzip), JS `2.2 MB` (`459.9 KB` gzip). | Single unsplit JS bundle (`459.9 KB` gzip) should be lazy-split before launch; server state (payments, locks, returns, tickets, maintenance) is in-memory and resets on restart (not durable across instances). |
| **WCAG 2.2 AA (Accessibility & Responsiveness)** | **Partial (Manual Needed)** | `86` a11y/aria/focus/reduced-motion markers across `src/`; `prefers-reduced-motion` honored in `src/index.css`, `WelcomeSplash`, and `HeroCarousel`; `44px–52px` touch targets; keyboard `Escape` + focus restore on drawer and Mobii. | Real screen-reader audit (VoiceOver/NVDA), contrast meter verification across all themes/gradients, 200% zoom, and physical viewport testing (360px, 412px, 768px, 1440px) are **Manual Needed**. |
| **OWASP MASVS / Web Security** | **Passed (static/unit) / Partial (live)** | `bun audit`: `0` vulnerabilities (491 packages). `npx eslint firestore.rules storage.rules`: `0` errors, `0` warnings. Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.alert`, or `window.open`. Zero server secrets in `dist/assets/`. Protected endpoints return `401` unauthenticated (`curl`). Constant-time HMAC & SHA-256 verification, atomic double-booking lock, rate limits on Mobii & maintenance keys. | Live `403` verification with a regular signed-in Firebase token against Express routes is **Not Run**. `storage.rules` must be deployed manually in Firebase Console. Firestore Emulator Dirty-Dozen negative test is **Not Run**. |
| **PCI DSS (Payments Safety)** | **Passed (Test Mode Only)** | Zero card numbers, CVV, or UPI PINs collected, stored, or logged in client/server. Payment mode verified as `testModeOnly: true` (`server_test_simulator`). Server computes every price (`reserve = ₹500`, `buy = serverPrice`, `balance = price - 500`). Failed/pending payments never confirm orders. | Real Razorpay test keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) not yet provided. Live mode is **intentionally disabled** and requires KYC/gateway approval before switching. |
| **India DPDP Act 2023 (Privacy & Consent)** | **Partial (Blocked for launch)** | Explicit registration consent checkbox required in `LoginScreen.tsx`; `consentAt: serverTimestamp()` recorded in Firestore (`src/lib/firebase.ts`); sensitive credential detector blocks OTP/CVV/card/password shares before Gemini. | **Missing legal deliverables:** final Privacy Policy text, Terms of Service, Grievance Officer contact details, and self-service user data export/correction/deletion workflow (`TBD`). |

### 2. Automated & Live Verification Summary (Stage 12)

| Suite / Check | Result | Output / Notes |
|---|---|---|
| `tests/payments_lock.test.ts` | **Passed** | `7/7` passed (server pricing, double booking `409`, failed/pending guards, invalid HMAC rejected, cross-buyer balance `403`, Razorpay spec match). |
| `tests/stage9_ops.test.ts` | **Passed** | `7/7` passed (empty real-order reports, PIN check `2 to 3 days`, return ownership/24h/duplicate guards, `requested`→`accepted`/`rejected` lock, ticket isolation/reply lock, exact revenue excluding failed/pending). |
| `tests/stage10_mobii.test.ts` | **Passed** | `7/7` passed (grounding prompt, secret blocking vs delivery PIN allowance, pre-Gemini interception, `gemini-helium` + `store: false`, `"I don't know"` + support escalation, `400`/`503` honesty, `429` rate limit). |
| `tests/stage11_maintenance.test.ts` | **Passed** | `9/9` passed (OFF leak-free status, CSPRNG key gen, non-developer `403`, wrong/blank key refusal, verified dev unlock, rotation revoking old key, disable revoking key & session, fresh key on re-enable, `429` brute-force lock). |
| `npx eslint firestore.rules storage.rules` | **Passed** | `0 errors, 0 warnings`. |
| `bun audit` | **Passed** | `No vulnerabilities found (checked 491 packages)`. |
| `compile_applet` (`npm run build`) | **Passed** | `Build succeeded - the applet is compiled` (`index-CZ7Y6TWI.js`: `2.2 MB` raw / `459.9 KB` gzip; `index-DElOZ2DO.css`: `76 KB` raw / `11.5 KB` gzip). |
| `lint_applet` (`tsc --noEmit`) | **Passed** | `Linting completed successfully` (`0` errors). |
| Live Express smoke check (`curl` port 3000) | **Passed** | `/`, `/api/payments/config`, `/api/maintenance/status` return `200` (<9ms); 7 protected endpoints return `401` unauthenticated; payments confirmed `testModeOnly: true`. |
| Live outbound Gemini API call (from Stage 10) | **Failed (Container Timeout)** | `GEMINI_API_KEY` present, but outbound call timed out (`APIConnectionTimeoutError`); fails cleanly after 20s with HTTP `504` and offers 24x7 support. Re-verify in live deployment. |
| Firestore Emulator / Live two-account `403` tests | **Not Run** | Emulator unavailable in container; run manually with two real test accounts before release. |
| Physical device screen-reader & viewport audit | **Not Run (Manual Needed)** | Test on 360px, 412px, 768px, 1440px, 200% zoom, and VoiceOver/TalkBack/NVDA. |

### 3. Simulated Services, TBDs & Launch Blockers

**Simulated / In-Memory Services (Must Replace Before Public Launch)**
1. **Razorpay Checkout (`server_test_simulator`):** Running in simulator mode until `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test mode first) are supplied in **Settings → Secrets**.
2. **In-memory server state (`server/payments.ts`, `server/operations.ts`, `server/maintenance.ts`):** Catalog locks, orders, returns, support tickets, sales reports, and maintenance key hashes reset on server restart and are not shared across multiple server instances. Must move to persistent database transactions / Cloud Functions (Blaze) before real buyers use the app.
3. **Sample delivery PIN registry:** `560001`, `560038`, `400001`, `110001`, `500001`, `600001` are sample test PINs only.
4. **Demo catalog & photos:** Listings, sell request local entries, and sample images are demo content — real inventory photos/videos require Cloud Storage (`storage.rules` manual deploy).
5. **Local-only Cart / Wishlist / Sell Submissions:** Still stored in `localStorage` on the browser rather than synced to Firestore.

**Open `TBD` Business Rules Blocking Launch**
- Real **shop name, physical address, city/PIN, and opening hours** (`F05-4`)
- **₹500 reservation** refund, cancellation, adjustment, and auto-expiry window (`F05-1`–`F05-3`)
- **Delivery charges, taxes/GST invoices**, and final serviceable **PIN list & courier** (`F06-1`, `F09-1`, `F09-2`)
- **24-hour return** exact start trigger, eligibility conditions, and **refund method/timeline** (`F10-1`, `F10-2`)
- **Sell phone** inspection/IMEI verification, final pricing authority, payout method/timing, and resale formula (`F08-1`–`F08-3`)
- **24x7 support** channels, phone/email, staffing, and SLA (`F11-1`, `F11-2`)
- **Maintenance** in-flight order rule & automatic developer key TTL/expiry (`F14-1`, `F14-2`)
- **DPDP Act 2023** final Privacy Policy, Terms of Service, Grievance Officer contact, and data deletion timeline (`D09`)

**Technical & Platform Risks**
- **Native Android gap:** Workspace is React/Vite/Express (web/PWA), not native Kotlin/Jetpack Compose (`T01`).
- **Gemini outbound timeout in container:** Mobii must be re-tested in a network-enabled deployment before launch.
- **Bundle size (`2.2 MB` raw / `459.9 KB` gzip):** Slow initial load on 3G/4G connections unless code-split.
- **Developer role provisioning:** Requires either Firebase custom claim `role: "developer"` or setting server-only `DEVELOPER_EMAILS`.
- **Cloud Storage rules:** `storage.rules` is linted cleanly but must be pasted/deployed manually in Firebase Console.

---

## 2. Planned Test Matrix (Stages 2–12)

### A. Authentication, Roles & Security (OWASP MASVS / DPDP / PCI DSS)
- [ ] `U01` Register/Sign in succeeds and routes to correct dashboard by server-verified role (`user` → Home, `admin` → Admin Home, `developer` → Developer Panel).
- [ ] Client-side UI cannot escalate role to `admin` or `developer`.
- [ ] Every protected server endpoint returns `401` when unauthenticated and `403` for wrong role.
- [ ] Firestore security rules deny reading/writing other users' `wishlist`, `reservations`, `orders`, `payments`, `returns`, `sell_requests`, and `support_tickets`.
- [ ] Firestore rules deny direct client writes to payment status, order status, reservation status, and phone availability status.
- [ ] No secret keys, card numbers, or CVV appear in client bundle, Firestore documents, logs, or `.env.example`.
- [ ] DPDP consent notice is displayed before collecting personal data; `consent_at` is stored.

### B. Catalog, Search, Filters & Details (`F02`, `F03`, `F04`, `Cart`)
- [ ] `U02` Home displays loading state, populated listings, empty search state, and error-with-retry state.
- [ ] Brand chips, search input, sort, RAM, storage, age, condition, and max-price filters return exact matching results.
- [ ] `U03` Phone Details displays photos, video (when present), specs, price, availability lock state (for reserved/sold), and related phones.
- [ ] `U04` Wishlist saves/removes phones and persists across reloads.
- [ ] **Cart** adds/removes only available phones, updates badge count and subtotal, handles sold/reserved transitions gracefully, and pays each phone separately.

### C. Checkout, Delivery, Reservation Bill & Payments (`F05`, `F06`, `F07`, `F09`)
- [ ] PIN code validation rejects invalid formats and checks `delivery_areas` (with clear messaging when outside 2–3 day zone).
- [ ] `createReservation` atomically locks an `available` phone; concurrent second attempt fails cleanly (one phone can never be reserved/sold twice).
- [ ] `createOrder` rejects already-sold phones and phones reserved by a different user.
- [ ] `verifyPayment` rejects invalid Razorpay signatures and never confirms an order without server verification.
- [ ] Failed/cancelled payment releases the phone back to `available` (workflow 3.8).
- [ ] Pending payment holds state cleanly without double-charging or prematurely marking sold.
- [ ] **Reservation Bill** shows bill ID, customer details, ₹500 paid record, balance remaining, shop-visit steps, copy bill number, download bill, and print view — with real shop address marked `TBD` until confirmed.

### D. Orders, Tracking, Returns, Sell & Support (`F08`, `F09`, `F10`, `F11`)
- [ ] `U07` My Orders lists reservations and orders with **Order Tracking** timeline and Home tracking summary.
- [ ] `U08` Return request works within the 24-hour window (exact start rule `TBD`) and closes after 24 hours with a link to support.
- [ ] `U10` Sell Phone validates required fields, shows negotiable/TBD estimate clearly, uploads media, creates `submitted` request, and shows live status.
- [ ] `U09` Support submits tickets, shows replies when admin responds, and renders FAQs without inventing `TBD` policies.

### E. Mobii Assistant (Post-doc)
- [ ] Opens/closes cleanly via keyboard and pointer, traps/restores focus properly, and announces replies via `aria-live="polite"`.
- [ ] Budget query (e.g., `under 20000`) returns only `available` phones within budget.
- [ ] Phone model query returns accurate specs/status from live catalog.
- [ ] Policy questions return documented answers and mark `TBD` rules honestly — never inventing refund/address/payout rules.
- [ ] Unknown questions escalate cleanly to 24x7 support.

### F. Admin & Maintenance Mode (`F12`, `F13`, `F14`)
- [ ] `A01` Admin Dashboard counts match real database records.
- [ ] `A02` Admin can add, edit, delete phones, update price, upload media, and publish announcements; changes reflect on User Home.
- [ ] `A03` Admin can approve/reject sell requests (approval creates listing draft/listing as specified), review returns, and reply to support tickets.
- [ ] `A04` `getSalesReport` computes accurate weekly and monthly totals from verified orders/payments/returns and shows empty state when there are no sales.
- [ ] `A05` / `M01` / `M02` Enabling maintenance mode blocks regular user navigation per `F14` policy, generates developer access only when enabled, rejects invalid keys server-side, and revokes access immediately when disabled.

### G. Accessibility & Responsiveness (`F15`, WCAG 2.2 AA)
- [ ] Small phone (360px), large phone (412px), tablet (768px), and desktop (1440px) have zero horizontal overflow, clipping, or broken grids.
- [ ] Normal text contrast ≥ 4.5:1; large text ≥ 3:1 (in every enabled theme).
- [ ] Touch targets ≥ 44px web / 48dp Android.
- [ ] Full keyboard navigation with visible focus indicators.
- [ ] Screen reader labels on all icon buttons, inputs, images, and status updates.
- [ ] Enlarged text (125%–200% browser zoom) does not break layout.
- [ ] `prefers-reduced-motion: reduce` disables non-essential animations.
- [ ] Every screen verified for loading, empty, and error states.
