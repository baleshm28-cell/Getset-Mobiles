import assert from 'node:assert/strict';
import {
  createMaintenanceEngine,
  MaintenanceServiceError,
} from '../server/maintenance.ts';

function expectMaintError(
  fn: () => unknown,
  statusCode: number,
  code: string,
  label: string,
) {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof MaintenanceServiceError, `${label}: expected MaintenanceServiceError`);
  assert.equal(caught.statusCode, statusCode, `${label}: expected HTTP ${statusCode}, got ${caught.statusCode}`);
  assert.equal(caught.code, code, `${label}: expected code ${code}, got ${caught.code}`);
}

function runTests() {
  let now = Date.UTC(2026, 11, 23, 12, 0, 0);
  const maint = createMaintenanceEngine({ nowFn: () => now, maxFailedAttempts: 5 });

  // ---- Test 1: Starts OFF; public status leaks nothing; unlock refused ----
  const pub0 = maint.getPublicStatus();
  assert.equal(pub0.active, false);
  assert.equal('accessKey' in pub0, false);
  assert.equal('keyHash' in pub0, false);
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-1',
        isDeveloper: true,
        enteredKey: 'GSM-0000-0000-0000',
      }),
    403,
    'maintenance_inactive',
    'unlock while maintenance OFF refused',
  );
  console.log('PASS 1: Maintenance starts OFF, leaks no key data, and refuses unlock attempts');

  // ---- Test 2: Admin enables maintenance -> CSPRNG key issued once ----
  const enabled1 = maint.enableMaintenance();
  const key1 = enabled1.accessKey;
  assert.match(key1, /^GSM-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
  assert.equal(enabled1.status.active, true);
  assert.equal(enabled1.status.keyVersion, 1);

  const adminStatus1 = maint.getAdminStatus();
  assert.equal('accessKey' in adminStatus1, false);
  assert.equal('keyHash' in adminStatus1, false);
  console.log('PASS 2: Enabling maintenance generates a new random key (version #1) and hides plaintext from status API');

  // ---- Test 3: Non-developer attempts refused even with the CORRECT key ----
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'regular-user',
        isDeveloper: false,
        enteredKey: key1,
      }),
    403,
    'not_developer',
    'regular user refused even with valid key',
  );
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'admin-user',
        isDeveloper: false,
        enteredKey: key1,
      }),
    403,
    'not_developer',
    'non-developer admin refused even with valid key',
  );
  expectMaintError(
    () =>
      maint.recordDeveloperUpdate({
        uid: 'regular-user',
        isDeveloper: false,
        note: 'Spoofed note',
      }),
    403,
    'not_developer',
    'non-developer note blocked',
  );
  console.log('PASS 3: Non-developer accounts refused even when presenting the valid access key');

  // ---- Test 4: Wrong key refused for developer ----
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-1',
        isDeveloper: true,
        enteredKey: 'GSM-FFFF-EEEE-DDDD',
      }),
    403,
    'invalid_key',
    'wrong key refused',
  );
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-1',
        isDeveloper: true,
        enteredKey: '   ',
      }),
    400,
    'invalid_key_format',
    'blank key refused',
  );
  console.log('PASS 4: Wrong and blank keys refused for developer account');

  // ---- Test 5: Correct key unlocks developer (normalized match) & allows note ----
  const unlocked1 = maint.verifyDeveloperKey({
    uid: 'dev-1',
    isDeveloper: true,
    enteredKey: `  ${key1.toLowerCase()}  `,
  });
  assert.equal(unlocked1.unlocked, true);
  assert.equal(unlocked1.keyVersion, 1);
  assert.equal(maint.getAdminStatus().activeDeveloperCount, 1);

  const noted = maint.recordDeveloperUpdate({
    uid: 'dev-1',
    isDeveloper: true,
    note: 'Database migration complete',
  });
  assert.equal(noted.lastDevNote, 'Database migration complete');
  console.log('PASS 5: Verified developer unlocks with active key and records update note');

  // ---- Test 6: Rotating key invalidates OLD key and revokes active developer session ----
  const enabled2 = maint.enableMaintenance();
  const key2 = enabled2.accessKey;
  assert.notEqual(key2, key1);
  assert.equal(enabled2.status.keyVersion, 2);
  assert.equal(maint.getAdminStatus().activeDeveloperCount, 0);

  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-1',
        isDeveloper: true,
        enteredKey: key1,
      }),
    403,
    'invalid_key',
    'old key #1 refused after rotation',
  );
  expectMaintError(
    () =>
      maint.recordDeveloperUpdate({
        uid: 'dev-1',
        isDeveloper: true,
        note: 'Should fail after rotation',
      }),
    403,
    'developer_not_unlocked',
    'rotated session cannot post note',
  );
  console.log('PASS 6: Key rotation invalidates old key #1 and revokes prior unlocked session');

  // ---- Test 7: Unlock with key #2, then turn OFF maintenance -> immediate revocation ----
  maint.verifyDeveloperKey({
    uid: 'dev-1',
    isDeveloper: true,
    enteredKey: key2,
  });
  const disabled = maint.disableMaintenance();
  assert.equal(disabled.active, false);
  assert.equal(disabled.activeDeveloperCount, 0);

  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-1',
        isDeveloper: true,
        enteredKey: key2,
      }),
    403,
    'maintenance_inactive',
    'key #2 stopped working after disable',
  );
  expectMaintError(
    () =>
      maint.recordDeveloperUpdate({
        uid: 'dev-1',
        isDeveloper: true,
        note: 'Should fail after disable',
      }),
    403,
    'maintenance_inactive',
    'unlocked dev blocked immediately after disable',
  );
  console.log('PASS 7: Turning maintenance OFF stops active key and unlocked sessions immediately');

  // ---- Test 8: Re-enabling issues fresh key #3; old keys #1 and #2 both fail ----
  const enabled3 = maint.enableMaintenance();
  const key3 = enabled3.accessKey;
  assert.notEqual(key3, key1);
  assert.notEqual(key3, key2);
  expectMaintError(
    () => maint.verifyDeveloperKey({ uid: 'dev-1', isDeveloper: true, enteredKey: key1 }),
    403,
    'invalid_key',
    'old key #1 refused on cycle #3',
  );
  expectMaintError(
    () => maint.verifyDeveloperKey({ uid: 'dev-1', isDeveloper: true, enteredKey: key2 }),
    403,
    'invalid_key',
    'old key #2 refused on cycle #3',
  );
  console.log('PASS 8: Re-enabling generates a fresh key #3 and rejects old keys #1 and #2');

  // ---- Test 9: Repeated wrong attempts hit rate limit (429) ----
  for (let i = 0; i < 5; i++) {
    expectMaintError(
      () =>
        maint.verifyDeveloperKey({
          uid: 'dev-guess',
          isDeveloper: true,
          enteredKey: `GSM-0000-0000-000${i}`,
        }),
      403,
      'invalid_key',
      `wrong guess #${i + 1}`,
    );
  }
  expectMaintError(
    () =>
      maint.verifyDeveloperKey({
        uid: 'dev-guess',
        isDeveloper: true,
        enteredKey: key3,
      }),
    429,
    'too_many_attempts',
    'rate limited after 5 wrong guesses',
  );
  // After 11 minutes, lockout clears
  now += 11 * 60 * 1000;
  const recovered = maint.verifyDeveloperKey({
    uid: 'dev-guess',
    isDeveloper: true,
    enteredKey: key3,
  });
  assert.equal(recovered.unlocked, true);
  console.log('PASS 9: Rate limit blocks brute-force guessing after 5 wrong attempts (429)');

  console.log('\nALL 9 STAGE 11 MAINTENANCE TESTS PASSED.');
}

runTests();
