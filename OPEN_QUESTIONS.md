# GetSetMobiles — Open Questions (`OPEN_QUESTIONS.md`)

> Do **not** invent answers to anything listed here. Every unresolved policy, fee, address, formula, or architecture choice remains marked **`TBD`** until the team confirms it.

---

## 1. Platform & Infrastructure Decisions (From Stage 1)

| ID | Area | Question | Options / Notes | Status |
|---|---|---|---|---|
| T01 | App platform | Should we build the working app in **React + Vite + TypeScript + Express** here (this container cannot run Kotlin/Jetpack Compose/Gradle), or treat this repo as specs/reference for an external Android Studio project? | Option A: Web/PWA here. Option B: Export specs to native Android Studio. | **TBD** |
| T02 | Auth providers | Should we use Firebase **Google Sign-In** only (auto-configured here), or also enable **Email/Password** and/or **Phone OTP** manually in Firebase Console? | `05_Database_Document.md` lists unique `email` and `phone_no`. | **TBD** |
| T03 | Media storage | Cloud Storage for Firebase is not auto-provisioned here. Should we enable Cloud Storage manually in Firebase Console, or configure another object store (e.g., S3/Cloudinary) for photos & videos? | Applies to `phone_media` and `sell_requests` uploads. | **TBD** |
| T04 | Server logic | Cloud Functions cannot be deployed from this container. Should we build protected backend logic in `server.ts` (Express) with portable service modules for later migration to Cloud Functions? | Also confirm whether the Firebase project is Starter Tier or Blaze/owned (affects `firebase-admin` IAM). | **TBD** |
| T05 | Razorpay keys | When will test-mode `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` be added to AI Studio Secrets? | Required before Stage 7 live test-mode checkout. | **TBD** |
| T06 | Minimum Android version | If building native Android (`02_Technical_Requirement.md` §2.5), what is `minSdk`? | Listed as "to be decided" in `02_Technical_Requirement.md`. | **TBD** |

---

## 2. Business Rules & Policies (From `index.md` + Prototype Review)

| ID | Feature | Question | Why It Matters | Status |
|---|---|---|---|---|
| F05-1 | Reservation | Customer cancels within 24 hours: **30% (₹150) deducted, ₹350 refunded** and phone unlocked. | Confirmed by product owner. Test-mode refund reference generated on server. | **Decided** |
| F05-2 | Reservation | The **₹500** reservation fee is adjusted into the final purchase price (`price - 500`). | Confirmed in checkout/balance flow. | **Decided** |
| F05-3 | Reservation | Reservation holds a phone for **24 hours** from successful payment (calculated from the server clock). | Reminder shown at 2 hours left; timer highlighted below 1 hour. Auto-expires at zero and unlocks the phone. | **Decided** |
| F05-4 | Reservation bill | What is the real **shop name, physical address, city/PIN, and opening hours** for shop-visit collection? | Bill currently shows `TBD`. **Do not use placeholder address in production.** | **TBD** |
| F05-5 | Reservation expiry | **What happens to the ₹500 when a reservation expires** (without cancellation or balance payment within 24 hours)? | Options: forfeit ₹500, partial refund (e.g., 30% deduction / ₹350 refund), full refund, or store credit. Server marks `refundStatus: 'tbd'` until decided. | **TBD** |
| F06-1 | Pricing & fees | Are there any delivery charges, GST/tax invoice requirements, convenience fees, or discounts? | Reservation bill currently states "not a tax invoice." | **TBD** |
| F08-1 | Sell phone | How is a submitted phone inspected for condition and ownership (e.g., **IMEI** check, bill/ID proof, stolen-device check)? | Avoids counterfeit or stolen devices (`index.md`). | **TBD** |
| F08-2 | Sell phone | Who decides the final purchase price, and **how and when is the seller paid** (UPI/bank transfer, before/after pickup)? | Selling workflow is incomplete without payout rules (`index.md`). | **TBD** |
| F08-3 | Smart price estimator | What is the approved **resale estimate formula**? | Implemented smart estimator with admin-editable rules and past sales grounding (default: 22% annual depreciation, 75% max cap, condition & repair deductions, box/bill bonuses). Remains editable by admin. | **Partial (Configurable)** |
| F08-4 | Smart price estimator | What is the **minimum verified sales threshold** before transitioning completely from rough admin rules to market statistical pricing? | Default set to 3 verified completed sales per model/tier. Needs business signoff. | **TBD** |
| F08-5 | Smart price estimator | What are the standard **repair deduction penalties** for third-party screens vs authorized parts? | Default: -8% authorized screen, -18% third-party screen, -6% battery, -25% motherboard. Needs technician guidelines. | **TBD** |
| F08-6 | Sell phone inspection | How and when is the **final price paid to the seller** after physical inspection (instant UPI at drop-off vs next-day IMPS)? | Workflow allows admin to enter final inspected price and payout ref. Final SLA is TBD. | **TBD** |
| F09-1 | Delivery | Which **PIN codes / cities** qualify for 2 to 3 day delivery, and which courier/delivery partner fulfills orders? | Prototype v14 checks prefixes `56`, `11`, `40` for demo only. Need real `delivery_areas` list. | **TBD** |
| F09-2 | Delivery | Is delivery available outside the 2–3 day zones (with a longer ETA), or blocked entirely? | Determines Checkout validation behavior. | **TBD** |
| F10-1 | Return | Do the **24 hours** start at the exact `delivered_at` timestamp? | Needed to enable/disable the Return button (`index.md`). | **TBD** |
| F10-2 | Return | What **conditions** apply for a valid return (packaging, seal, accessories, damage check), and what is the **refund method & timeline**? | Referenced as "To be decided" in `02_Technical_Requirement.md` §2.3 & `index.md`. | **TBD** |
| F11-1 | Support | Is 24x7 support by **in-app chat/ticket, phone call, WhatsApp, or email**, and who staffs it at night? | Shapes `U09` UI, SLAs, and contact info (`index.md`). | **TBD** |
| F11-2 | Support | What are the official support **email address / phone number** (if shown)? | Must not invent placeholders. | **TBD** |
| F14-1 | Maintenance | Are users **fully blocked** during maintenance, or can existing orders/payments still finish? | Affects active checkout & webhook handling (`index.md`). | **TBD** |
| F14-2 | Maintenance | How should the **developer access key** be issued, rotated, and expired (one-time, TTL, linked to developer UID)? | Prototype v14 generates a random `GSM-XXXXXXXX` key while maintenance is on. | **TBD** |

---

## 3. Design Direction & Post-Document Feature Clarifications

| ID | Area | Question | Details | Status |
|---|---|---|---|---|
| D01 | Visual theme conflict | Resolved by Stage 2 prompt | Stage 2 locked in orange/cream/rose burgundy brand mark, dark black→burgundy gradient, light lavender→green gradient, and violet Admin accents. | **Resolved (Stage 2)** |
| D02 | Light/Dark toggle | Resolved by Stage 2 prompt | Both Light and Dark modes implemented with persisted toggle. | **Resolved (Stage 2)** |
| D03 | Mobii assistant | Should **Mobii** remain a deterministic rule/catalog helper (as in Prototype v14), or use a **server-side AI model**? | Using an LLM requires explicit user confirmation and must still refuse to invent `TBD` policies. | **TBD** |
| D04 | Cart persistence | Should **Cart** sync in Firestore per user (new collection `cart_items`), or stay local when signed out and merge on login? | Post-doc feature not yet in `05_Database_Document.md`. | **TBD** |
| D05 | Order tracking | Fully ordered phones use 4-step tracking: **Confirmed → Shipped → Out for delivery → Delivered**. Reservations never show delivery tracking (`Reserved / Cancelled / Expired / Completed`). | Confirmed by product owner. Balance payment converts a reservation into a separate full Order. | **Decided** |
| D06 | Reservation bill | Should reservation bills have a sequential server-generated ID (e.g., `GSM-R1001`) and a dedicated `reservation_bills` collection, or derive from `reservations` + `users` + `payments`? | Post-doc feature. Also confirm whether legal GST fields are needed later. | **TBD** |
| D07 | Extra catalog fields | Should `phones` explicitly store `age_months`, `display_inches`, `camera_mp`, `battery_mah`, and `condition` enum (`Excellent`, `Very good`, `Good`, `Fair`) as typed fields instead of `other_specs`? | Used by Prototype v14 filters, detail tiles, and Mobii. | **TBD** |
| D08 | Announcements | Should Admin announcements (seen in Prototype v14) be stored in a new `announcements` or `app_config` collection? | Not in original `05_Database_Document.md`. | **TBD** |
| D09 | DPDP Act details | Provide the final **Privacy Policy text, Terms of Service, Grievance Officer contact**, and account-deletion workflow timeline. | Required before production launch under India's DPDP Act, 2023. | **TBD** |
| F15-1 | Personalised recommendations | What **ranking weights** should balance budget ceiling, search keywords, recent views, wishlist, and past purchases? | Current server scoring prioritizes wishlist, active searches, and budget match; final business weights need signoff. | **TBD** |
| F15-2 | Recommendation attribution | How long is the **attribution window** (current session vs 7/30 days) for crediting an order as "Bought from recommendation"? | Server currently credits verified purchases attributed during the active server session; multi-day cookie/DB attribution is pending decision. | **TBD** |
| F15-3 | Behavioral data retention | How long should user search queries and view history used for personalisation be retained under DPDP Act 2023? | Currently kept in local browser storage / consented preference toggles with opt-out anytime; formal retention period is pending legal review. | **TBD** |
| F15-4 | Cold-start & manual review escalation | For new users or when Gemini is unsure, should **"Newest & popular"** favor newest arrivals, highest stock availability, or curated merchandiser picks? | Currently sorts available stock by recorded clicks/orders + age recency + condition (labelled Sample until traffic accumulates). | **TBD** |
| F08-7 | CEIR / Sanchar Saathi B2B API | When will business onboarding with DoT **CEIR / Sanchar Saathi** (`CEIR_API_ENDPOINT`, `CEIR_API_KEY`) be completed? | Server calls official endpoint when configured; until then admin verifies on `https://ceir.sancharsaathi.gov.in` manually and records the result. Web search is never used for IMEI checks. | **TBD** |
| F08-8 | Seller KYC & bill verification | Should seller identity proof (Aadhaar last-4 / PAN / DL) and original GST purchase bill be verified offline during pickup or via automated DigiLocker / UIDAI partner API? | Currently collects only masked last-4 ID + bill summary under DPDP consent; physical visual check happens before approval. | **TBD** |
| F06-2 | Post-sale buyer bill & GST | Do post-sale buyer bills require registered **GSTIN, HSN 8517, margin-scheme vs standard tax breakdown, and buyer-visible IMEI** fields? | App currently issues downloadable/printable buyer bills with invoice ID, CEIR/ownership clearance summary, and 24h return notice while keeping IMEI, seller ID, and seller purchase bills admin-only. Legal/tax requirements pending CA review. | **TBD** |
| T07 | Sell photo & bill document retention | Currently sell uploads compute **SHA-256 photo hashes** for copied-photo detection without uploading raw binary scans to external servers. When Cloud Storage is enabled (`T03`), what lifecycle retention period applies to photos & bills? | Keeps raw identity docs out of unapproved storage until retention policy and Cloud Storage bucket permissions are finalized. | **TBD** |
| F08-9 | Dual-SIM IMEI 2 & eSIM proof | For Dual-SIM phones where the original retail invoice only prints **IMEI 1**, what proof is acceptable at physical inspection for **IMEI 2 / eSIM** before clearing both CEIR checks? | App supports collecting & checking both IMEI 1 and IMEI 2 when Dual-SIM is toggled and blocks approval unless both pass; technician SOP for second slot proof is pending confirmation. | **TBD** |
| F16-1 | Sales & demand forecast threshold | What is the **minimum number of verified paid orders** (`minOrdersForForecast`) in a weekly or monthly window required before switching from **"Not enough data"** to a demand forecast? | Server currently defaults to `5` paid orders in the selected window; anything below shows `"Not enough data"`. Final seasonal & volume criteria are pending owner signoff. | **TBD** |
| F16-2 | Slow-stock aging threshold | How many **days unsold** (`daysListed`) or **device age** (`ageMonths`) should classify an available phone as slow stock requiring price markdown or promotion? | Dashboard currently ranks `Available` units with 0 orders in the selected window by listing age and device age (labelling `Sample catalog` items explicitly). Business markdown SLA is pending. | **TBD** |
| F16-3 | Zero-result search retention & alerts | How long should aggregated **anonymized zero-result search counts** be retained, and at what search count should sourcing alerts fire? | Currently logged only when user DPDP consent is active, stripped of digits/emails/IMEIs/user IDs, and kept in anonymized aggregates. Retention TTL is pending DPDP policy (`D09`). | **TBD** |
| F16-4 | External market trends billing & quota | Are Google **Gemini API + Search Grounding** calls approved on a paid billing tier for production traffic beyond free-tier/preview quotas? | Server uses `gemini-helium` (`store: false`) with 15-minute caching and manual fallback when quota or connectivity fails. Production billing budget needs owner approval. | **TBD** |


