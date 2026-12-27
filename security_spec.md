# GetSetMobiles — Security Spec & Red Team Payloads (`security_spec.md`)

## 1. Data Invariants
1. **Default-Deny Baseline:** Every collection path not explicitly allowed is denied.
2. **No Self-Assigned Roles:** A newly registered user can only create `/users/{uid}` with `role == 'user'`. Users can never write to `/admins/{uid}` or `/developers/{uid}`, nor change their own `role` field.
3. **Email Spoofing Guard:** Bootstrapped admin email (`baleshm28@gmail.com`) is trusted **only** when `request.auth.token.email_verified == true`.
4. **PII Isolation:** Personal data (`email`, `phone`, `address`) lives in `/users/{uid}/private/info`, strictly restricted to `owner` or `admin`.
5. **No Cross-User Reads or Scraping:** `reservations`, `orders`, `payments`, `sell_requests`, `returns`, and `support_tickets` enforce `resource.data.userId == request.auth.uid || isAdmin()` on both `get` and `list`.
6. **Server-Only Financial State:** Clients cannot create/update/delete `reservations`, `orders`, `payments`, or `sales_reports`. Card numbers and CVV are never stored.
7. **Input Integrity:** Every string field enforces `.size()` bounds; every document ID enforces `^[a-zA-Z0-9_\-]+$` (≤ 128 chars); `photoNames` arrays are strictly capped (≤ 10 items) and type-checked.
8. **Temporal Integrity:** `createdAt`, `updatedAt`, and `consentAt` must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Self-Admin Escalation on Register:** `POST /users/{uid}` with `{ role: "admin", ... }` → Denied (`role == 'user'` check).
2. **Self-Developer Escalation on Update:** `PATCH /users/{uid}` with `{ role: "developer" }` → Denied (`affectedKeys().hasOnly(['name', 'updatedAt'])`).
3. **Forged Admin Role Marker:** `POST /admins/{uid}` by regular user → Denied (`allow write: if false`).
4. **Spoofed Unverified Admin Email:** Request with `email: "baleshm28@gmail.com"`, `email_verified: false` reading `/sales_reports/weekly` → Denied (`email_verified == true` required).
5. **Shadow Ghost Field:** `POST /support_tickets/t1` with `{ userId, message, reply: "", status: "Open", isVerified: true, createdAt, updatedAt }` → Denied (`hasOnly(...)`).
6. **Cross-User PII Read:** User A reading `/users/USER_B/private/info` → Denied (`isOwner(uid) || isAdmin()`).
7. **Cross-User Orders List Scraping:** User A querying `/orders` without matching `userId == USER_A` → Denied (`resource.data.userId == request.auth.uid || isAdmin()`).
8. **Fake Paid Reservation:** User A writing `/reservations/r1` with `{ status: "reserved", paidAmountInr: 500 }` → Denied (`allow create, update, delete: if false`).
9. **Identity Spoofing on Sell Request:** User A writing `/sell_requests/s1` with `{ userId: "USER_B", status: "Approved", ... }` → Denied (`userId == request.auth.uid && status == 'Submitted'`).
10. **Return Against Another User's Order:** User A writing `/returns/ret1` referencing `orderId` owned by User B → Denied (`get(.../orders/orderId).data.userId == request.auth.uid`).
11. **ID Poisoning:** Creating `/support_tickets/bad$id;drop` or a 1,500-char doc ID → Denied (`isValidId(ticketId)`).
12. **Developer Turning Off Maintenance:** Developer updating `/maintenance/status` with `{ active: false }` → Denied (`affectedKeys().hasOnly(['lastUpdateNote', 'updatedAt'])`).

## 3. Verification Note
Local Firebase Firestore Emulator (`@firebase/rules-unit-testing`) is not installed/running in this container. Static rules linting runs via `@firebase/eslint-plugin-security-rules`, and production deployment runs via AI Studio's `DeployRules` RPC. Manual emulator/client negative testing steps are recorded in `TESTING.md`.
