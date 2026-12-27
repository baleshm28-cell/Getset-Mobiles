# GetSetMobiles — Implementation Plan (`PLAN.md`)

> Stage 1 Deliverable. Based on `index.md`, `01_PRD.md`–`06_Architecture_Diagram.md`, and `GetSetMobiles_Prototype_v14.html`.

---

## 1. Project Understanding

**GetSetMobiles** is a second-hand phone marketplace for India with the tagline **"Buy. Sell. Trust."**

- **Core goals:** Make buying and selling second-hand phones easy, affordable, and trustworthy across India.
- **Roles:**
  - **User (Buyer & Seller share one account):** Browse/search phones, save to wishlist, add to cart, reserve for ₹500 (with shop-visit reservation bill), pay in full via UPI/card, track orders, check PIN delivery availability (2–3 days in applicable areas — PIN list `TBD`), request returns within 24 hours (exact conditions & refund rules `TBD`), submit old phones for sale, chat with Mobii, and raise 24x7 support tickets.
  - **Admin:** Manage listings/photos/videos/specs/prices/announcements, review sell requests & return requests, reply to support tickets, view weekly/monthly sales reports, and turn maintenance mode on/off (granting/revoking developer access).
  - **Developer:** Locked out unless admin enables maintenance mode and grants access. Views maintenance status and marks updates complete.
- **Documented features (F01–F15):**
  - High priority: F01 Registration & login, F02 Browse phones, F03 Search & filters, F05 Reservation (₹500), F06 Full purchase, F07 Payment gateway, F08 Sell phone, F09 Delivery, F10 Return, F12 Listing management, F15 Design & responsiveness.
  - Medium priority: F04 Wishlist, F11 Customer support, F13 Sales reports, F14 Maintenance mode.
- **Post-document features (explicitly added to scope):**
  1. **Cart** — add/remove phones, live count, subtotal, pay each phone separately.
  2. **Order tracking** — step timeline (`Confirmed` → `Shipped` → `Delivered`) on Home and My Orders.
  3. **Reservation bill with shop visit** — bill ID, ₹500 paid stamp, remaining balance, customer details, 4-step shop-visit flow (`Reserved` → `Visit shop` → `Pay balance` → `Collect`), copy bill number, download bill, print/PDF. (Actual shop address/hours `TBD`.)
  4. **Mobii assistant** — floating chat helper answering questions on buying, selling, returns, delivery, reservations, budget queries (`under 20000`), phone lookups, and routing unknown queries to 24x7 support.
- **Screens mapped:** User `U01–U10` + post-doc (`Cart`, `Reservation Bill`), Admin `A01–A05`, Maintenance `M01–M02`.
- **Database collections (`05_Database_Document.md`):** `users`, `delivery_areas`, `phones`, `phone_media`, `wishlist`, `reservations`, `orders`, `payments`, `sell_requests`, `returns`, `support_tickets`, `maintenance_access`. (Post-doc additions such as `cart_items`, `announcements`, `reservation_bills` or embedded fields will be finalized in Stage 2 — see `OPEN_QUESTIONS.md`.)
- **Standards used as guides (not certification):** ISO/IEC/IEEE 29148, ISO/IEC 25010, ISO/IEC/IEEE 42010, UML, WCAG 2.2 AA, OWASP MASVS, PCI DSS, DPDP Act 2023.

---

## 2. Requested Tech Stack vs. Workspace Capabilities

> **No silent switch:** This section explicitly flags what can and cannot be set up inside Google AI Studio's web applet container so the team can choose how to proceed before Stage 2.

| Requested Component | Available Here? | Details & Gap | Suggested Option |
|---|---|---|---|
| **Kotlin & Jetpack Compose (Android)** | **No** | This container provides Node.js, Vite, React 19, TypeScript, Tailwind CSS, and Express. There is no Android SDK, Gradle, Kotlin compiler, or emulator here. | **Option A (Recommended in AI Studio):** Build the full responsive web app / PWA here as a working reference & live app (using React + TypeScript + Express + Firebase). **Option B:** Export specs/code architecture from this repo into Android Studio for the native Kotlin/Compose client. |
| **Firebase Authentication** | **Partial** | Google Sign-In is configured automatically via AI Studio Firebase provisioning. Email/password & Phone OTP are **not** auto-enabled. | Use Firebase Google Sign-In immediately once Firebase is provisioned; manually enable Email/Password (or Phone OTP) in Firebase Console if required. |
| **Cloud Firestore** | **Yes** | Supported via AI Studio Firebase provisioning (Enterprise Edition free tier) with deployed `firestore.rules`. | Provision via the AI Studio Firebase setup UI starting in Stage 2 (when auth & schema are wired). |
| **Cloud Storage for Firebase** | **No (manual)** | Not provisioned automatically by AI Studio's Firebase setup RPC. | Enable manually in Firebase Console and configure Storage rules, **or** use an Express upload/presigned storage option for local/web testing until configured. |
| **Cloud Functions for Firebase** | **No (manual deploy)** | Cannot deploy Cloud Functions from this container (`firebase-tools` deploy credentials are not present). Also, Starter Tier hosted projects restrict `firebase-admin` IAM writes. | **Option A:** Implement protected server routes inside `server.ts` (Express) with strict ID token + role verification, structured as portable service modules that map 1:1 to Cloud Functions (`createReservation`, `createOrder`, `verifyPayment`, `checkDelivery`, `requestReturn`, `getSalesReport`, `setMaintenance`). **Option B:** Deploy Cloud Functions separately via local Firebase CLI to a Blaze-plan project. |
| **Razorpay (Test Mode)** | **Yes (with keys)** | Supported via server-side Express routes (`/api/payments/*`) and Razorpay Checkout script. | User provides `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test mode only) via AI Studio **Secrets** panel; secrets stay strictly on the server. |

---

## 3. Target Folder Structure

Below is the planned structure for the **web workspace** (and the 1:1 module mapping if ported to native Android / Kotlin later).

```text
/
├── RULES.md                  # Shared rules across all 12 stages
├── PLAN.md                   # This file: understanding, gaps, structure, 12-stage plan
├── OPEN_QUESTIONS.md         # Unresolved business rules, policies, fees & stack decisions (TBD)
├── TESTING.md                # Test matrix, honesty rules, manual & automated checklists
├── firebase-blueprint.json   # (Stage 2+) Firestore schema & validation blueprint
├── firestore.rules           # (Stage 2+) Hardened Firestore security rules
├── server.ts                 # (Stage 2+) Express server replacing Cloud Functions locally
├── index.html                # Entry HTML, meta tags, fonts
├── metadata.json             # App name, description, capabilities
├── public/
│   └── assets/aistudio/      # Attached specs & prototype v14 (read-only reference)
└── src/
    ├── main.tsx              # App bootstrap
    ├── index.css             # Tailwind v4 theme tokens, dark/light variant, motion & a11y rules
    ├── App.tsx               # App shell, navigation, role-gated routing, error boundary
    ├── types/                # Shared TS models matching 05_Database_Document.md + post-doc features
    ├── lib/
    │   ├── firebase.ts       # (Stage 2+) Firebase client SDK init + error wrapper
    │   ├── api.ts            # (Stage 2+) Typed client calls to server routes
    │   └── validation.ts     # Shared payload validation matching blueprint rules
    ├── components/           # Reusable UI primitives (Header, BottomNav, PhoneCard, States, Modal, Toast)
    ├── features/
    │   ├── auth/             # U01 Login, Register, Consent notice, Profile/DPDP controls
    │   ├── catalog/          # U02 Home, hero carousel, search, filters, chips, recently viewed
    │   ├── product/          # U03 Phone details, multi-angle viewer, specs, Reserve/Buy/Save/Cart
    │   ├── wishlist/         # U04 Wishlist
    │   ├── cart/             # Post-doc Cart
    │   ├── checkout/         # U05 Checkout, PIN delivery check, U06 Payment result
    │   ├── reservations/     # Post-doc Reservation bill, shop-visit steps, print/copy/download
    │   ├── orders/           # U07 My Orders, tracking timeline, U08 Return request
    │   ├── sell/             # U10 Sell phone wizard, estimate notice (TBD formula), media upload
    │   ├── support/          # U09 24x7 support tickets, FAQs
    │   ├── mobii/            # Post-doc Mobii assistant panel
    │   ├── admin/            # A01 Dashboard, A02 Manage phones, A03 Requests/support, A04 Reports, A05 Maintenance
    │   └── maintenance/      # M01 Maintenance notice, M02 Developer panel
    └── server/               # (Stage 2+) Portable business logic mirroring Cloud Functions
        ├── authMiddleware.ts # Token & server-side RBAC checks
        ├── payments.ts       # Razorpay test-mode createReservation, createOrder, verifyPayment
        ├── orders.ts         # Atomic lock/release, returns, delivery check
        ├── reports.ts        # Weekly/monthly sales aggregation
        └── maintenance.ts    # Admin maintenance toggle & developer access key lifecycle
```

### Android (Kotlin / Jetpack Compose) Reference Mapping
If the team exports this project to Android Studio:
- `features/*` → `app/src/main/java/com/getsetmobiles/ui/<feature>/`
- `types/*` & `lib/*` → `core/model/`, `core/data/`, `core/network/`
- `server/*` → `functions/src/` (Firebase Cloud Functions TypeScript)
- `src/index.css` tokens → `ui/theme/` (`Color.kt`, `Type.kt`, `Theme.kt`)

---

## 4. 12-Stage Roadmap

*(Exact stage breakdown — each stage ends with summary, changed files, known issues, and verification items, then stops.)*

| Stage | Name | Scope & Deliverables | Features / Screens |
|---|---|---|---|
| **1** | **Foundation and Plan** *(Done here)* | Read `index.md` and docs; flag stack gaps without silent switch; create `RULES.md`, `PLAN.md`, `OPEN_QUESTIONS.md`, `TESTING.md`; create minimal runnable app shell with loading/empty/error pattern. | Setup only |
| **2** | **Architecture, Data Model & Auth Setup** | Confirm target platform & Firebase provisioning; write `firebase-blueprint.json`, `firestore.rules`, server auth/RBAC skeleton; build `U01` Login/Register + DPDP consent + role routing (`user`, `admin`, `developer`). | F01, F14 (role gate) · U01 |
| **3** | **Design System & Navigation Shell** | Implement confirmed visual theme (light/dark if approved), typography, responsive layout (`small phone` / `large phone` / `tablet` / `desktop`), accessible nav header/drawer/bottom bar, shared loading/empty/error/toast components, splash (respecting reduced motion). | F15 · Global shell |
| **4** | **Browse Catalog, Search & Filters** | Build `U02` Home with featured carousel, horizontal discovery strips, brand chips, sidebar/sheet filters (brand, RAM, storage, age, condition, price range, sort), recently viewed, announcement slot, and real query states. | F02, F03 · U02 |
| **5** | **Phone Details & Media Viewer** | Build `U03` Phone Details with multi-angle/photo viewer, video playback slot, spec table/tiles, locked state for reserved/sold phones, related phones, Save/Cart/Reserve/Buy actions, and WCAG-accessible controls. | F02, F04 · U03 |
| **6** | **Wishlist & Cart (Post-doc)** | Build `U04` Wishlist and `Cart` screen with live badge counts, persistent storage, sold/reserved guards, subtotal display, remove actions, and per-phone checkout handoff. | F04, Cart · U04 |
| **7** | **Checkout, PIN Delivery & Razorpay Test Mode** | Build `U05` Checkout, `delivery_areas` PIN lookup (`F09`, real list `TBD`), server-side `createReservation` / `createOrder` / `verifyPayment` in test mode, `U06` Payment Result, atomic phone locking, and failed/pending payment handling (workflow 3.8). | F05, F06, F07, F09 · U05, U06 |
| **8** | **Reservation Bill, Orders, Tracking & Returns** | Build post-doc **Reservation Bill** (₹500 paid stamp, balance due, shop-visit steps, copy/download/print, address `TBD`), `U07` My Orders with **Order Tracking** timeline (Home widget + Orders screen), and `U08` 24-hour Return Request flow (`requestReturn`). | F05, F09, F10, Bill, Tracking · U07, U08 |
| **9** | **Sell Phone & 24x7 Support** | Build `U10` Sell Phone multi-section form with photo/video upload (Storage status dependent), estimate display clearly marked `TBD` / negotiable, submission tracking; build `U09` Support tickets & FAQs. | F08, F11 · U09, U10 |
| **10** | **Mobii Assistant (Post-doc)** | Build floating Mobii trigger & accessible chat panel with quick prompts, catalog price/model lookup, buying/selling/return/delivery/reservation answers (never inventing `TBD` policies), and handoff to 24x7 support. Optionally wire server-side AI only if explicitly requested later. | Mobii (post-doc) |
| **11** | **Admin Dashboard & Maintenance Mode** | Build `A01` Admin Home, `A02` Manage Phones (CRUD, media upload, quick price update, announcements), `A03` Requests & Support (sell approval/rejection, returns review, ticket replies), `A04` Sales Reports (`getSalesReport`, weekly/monthly), `A05` Maintenance Control + `M01` Maintenance Notice + `M02` Developer Panel (server-enforced access key). | F12, F13, F14 · A01–A05, M01, M02 |
| **12** | **Security Audit, Accessibility, Testing & Polish** | Run full `firestore.rules` lint & red-team review, verify server RBAC & payment signature checks, audit WCAG 2.2 AA & 48px touch targets, verify responsive layouts, run build/lint/end-to-end tests, record actual results in `TESTING.md`, and finalize handoff notes for unresolved `TBD` items. | F01–F15 + post-doc |

---

## 5. Choices Made in Stage 1
1. Did **not** modify `vite.config.ts`, `tsconfig.json`, or `package.json` — kept the runnable template clean.
2. Did **not** trigger Firebase provisioning UI yet so Stage 1 finishes without blocking on interactive prompts; documented all setup requirements clearly for Stage 2.
3. Built `src/App.tsx` as a minimal, zero-mock empty foundation shell with working **Overview / Loading / Empty / Error** state previews so the required state contract exists from Day 1 with zero dead buttons.
4. Selected `Plus Jakarta Sans` (display/headings), `DM Sans` (body), and `JetBrains Mono` (tabular numbers/IDs) provisionally for the Stage 1 shell, pending final design confirmation in Stage 3 (see `OPEN_QUESTIONS.md`).
