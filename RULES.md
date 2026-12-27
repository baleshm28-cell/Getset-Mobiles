# GetSetMobiles — Shared Rules (`RULES.md`)

These rules apply to every stage (Stages 1–12) of the GetSetMobiles build. Do not violate them even when moving quickly.

## 1. Workflow & Stage Discipline
- **Finish each stage without follow-up questions**, and record every choice or assumption made in the stage summary (and in `OPEN_QUESTIONS.md` if it needs team confirmation).
- **End each stage with**:
  1. What was done
  2. Files changed
  3. Known issues
  4. What we should check
  Then **stop** and wait for the next stage prompt.
- **Do not break features that already work.** Verify previously completed flows whenever shared components, routes, or rules change.
- **No silent stack switches.** If a requested technology cannot be set up in this environment, report it explicitly and propose options before changing direction.

## 2. Business Rules & Source of Truth
- **Never invent policies, fees, addresses, delivery zones, refund rules, pricing formulas, or business rules.** Mark them `TBD` everywhere (UI copy, comments, docs, and `OPEN_QUESTIONS.md`).
- **Our documents decide the features:** `index.md`, `01_PRD.md`, `02_Technical_Requirement.md`, `03_Workflow_Diagram.md`, `04_Frontend_Document.md`, `05_Database_Document.md`, and `06_Architecture_Diagram.md`.
- **The design rules in the stage prompts decide the look.** Where `04_Frontend_Document.md` and `GetSetMobiles_Prototype_v14.html` differ visually, flag the difference and follow the active stage prompt's design instructions.
- **Post-document features explicitly included in scope:**
  1. **Cart** (add/remove phones, item count, subtotal, pay per phone separately)
  2. **Order tracking** (timeline steps and status view on Home/Orders)
  3. **Reservation bill with shop visit** (bill number, ₹500 paid record, remaining balance, customer details, shop-visit steps, copy/download/print; actual shop address `TBD`)
  4. **Mobii assistant** (guided helper for buying, selling, returns, delivery, reservations, budget queries, and escalation to 24x7 support)

## 3. Security & Privacy (OWASP MASVS, PCI DSS, DPDP Act 2023)
- **Keep secret keys on the server only.** Never embed Razorpay secrets, Firebase Admin credentials, or API keys in client code, commits, or `.env.example` values.
- **Never store card numbers or CVV.** Card and UPI credentials are handled strictly by the payment gateway (Razorpay).
- **The server checks the user's role for every protected action** (admin and developer endpoints, payment verification, order/reservation state transitions, returns, reports, maintenance mode). Never trust a client-side role toggle for real authorization.
- **Never confirm a payment or mutate phone/order status from the client.** Only verified server logic writes payment and status fields (`available`, `reserved`, `sold`, `pending`, `confirmed`, `delivered`, `returned`).
- **One phone can never be sold or reserved twice.** Use atomic server-side transactions/locks.
- **HTTPS only** in production. Validate and sanitize all inputs on both client and server.
- **DPDP Act 2023:** Show clear consent notice before collecting personal data, record `consent_at`, and provide a path to view, correct, and request deletion of user data.

## 4. UI, UX & Accessibility (WCAG 2.2 Level AA)
- **No dead buttons.** Every visible button, link, tab, card action, and icon must have a real working handler.
- **Every screen has loading, empty, and error states.**
- **Accessibility baselines:**
  - Contrast ≥ 4.5:1 for normal text (≥ 3:1 for large text).
  - Touch targets ≥ 48×48 dp (mobile ≥ 44px on web).
  - Descriptive labels (`aria-label` / content descriptions) for all icons, inputs, and images.
  - Works with enlarged text sizes and responsive viewports (small phone, large phone, tablet, desktop).
  - Status is never conveyed by color alone (always include text/icon).
  - Respect `prefers-reduced-motion`.
  - Form errors are explained clearly in plain words.

## 5. Testing & Honesty
- **Never say a test passed unless it was actually run** in this environment, with real command/tool output backing the claim.
- Distinguish clearly between:
  - Verified (ran and passed)
  - Failed (ran and failed)
  - Not run / Manual check needed (e.g., real Razorpay checkout, native Android device tests, unprovisioned services)

## 6. Environment Constraint Notice (Tracked from Stage 1)
- This Google AI Studio workspace runs **React 19 + Vite + TypeScript + Tailwind CSS + Express (`server.ts`)**, **not** Android Studio / Kotlin / Jetpack Compose / Gradle.
- See `PLAN.md` Section 2 for the exact compatibility matrix and options before building platform-specific code in Stage 2+.
