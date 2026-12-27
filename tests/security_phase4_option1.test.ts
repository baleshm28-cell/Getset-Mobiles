import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('Phase 4 (Option 1): server never uses firebase-admin Firestore/Auth-management IAM calls', () => {
  const serverFiles = ['server.ts', ...fs.readdirSync('server').map((f) => path.join('server', f))];
  for (const file of serverFiles) {
    if (!file.endsWith('.ts')) continue;
    const content = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    assert.equal(
      /firebase-admin\/firestore|getFirestore\s*\(|runTransaction\s*\(|setCustomUserClaims\s*\(|verifyIdToken\([^,)]+,\s*true\s*\)/.test(
        content,
      ),
      false,
      `${file} must not call Admin SDK Firestore/IAM-requiring APIs under Option 1`,
    );
  }
});

test('Phase 4 (Option 1): firestore.rules keeps financial, role, and bought-event protections strict', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // Orders, reservations, payments, admins, developers, sales_reports must never be client-writable
  for (const col of ['admins', 'developers', 'reservations', 'orders', 'payments', 'sales_reports']) {
    const idx = rules.indexOf(`match /${col}/`);
    assert.ok(idx !== -1, `Expected rule block for /${col}/`);
    const slice = rules.slice(idx, idx + 350);
    assert.ok(
      slice.includes('allow create, update, delete: if false;'),
      `/${col}/ must deny client writes`,
    );
  }

  // Client wishlist/cart list rules enforce resource ownership and create disallows updates
  assert.ok(rules.includes('allow list: if isOwner(uid) && resource.data.userId == request.auth.uid;'));
  assert.ok(rules.includes("data.eventType in ['view', 'add_to_cart']"));
});

test('Phase 4 (Option 1): storefrontFirestore public /phones payload excludes IMEIs and non-schema fields', () => {
  const content = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/storefrontFirestore.ts'),
    'utf8',
  );

  // Extract buildFirestorePhonePayload body and confirm no IMEI/ownership fields are included
  const start = content.indexOf('export function buildFirestorePhonePayload');
  const end = content.indexOf('export async function loadCatalogPhonesFromFirestore');
  assert.ok(start !== -1 && end > start);
  const fnBody = content.slice(start, end);

  for (const forbidden of ['imeiMasked', 'imei2Masked', 'imeiHash', 'ownershipStatus', 'accentHex']) {
    assert.equal(
      fnBody.includes(forbidden),
      false,
      `buildFirestorePhonePayload must not write ${forbidden} to public /phones docs`,
    );
  }

  // Wishlist/cart queries must scope by userId and limit results
  assert.ok(content.includes("where('userId', '==', uid)"));
  assert.ok(content.includes('limit(50)'));
});
