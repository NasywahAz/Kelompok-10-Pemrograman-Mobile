import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createForegroundPermissionChecker,
  shouldRegisterOnForeground,
} from './pushPermissionLifecycle.ts';

test('only triggers registration on foreground when permission becomes granted or user is unregistered', () => {
  assert.equal(
    shouldRegisterOnForeground({
      permissionStatus: 'denied',
      previousPermissionStatus: 'denied',
      isRegisteredForCurrentUser: false,
    }),
    false,
  );
  assert.equal(
    shouldRegisterOnForeground({
      permissionStatus: 'granted',
      previousPermissionStatus: 'denied',
      isRegisteredForCurrentUser: false,
    }),
    true,
  );
  assert.equal(
    shouldRegisterOnForeground({
      permissionStatus: 'granted',
      previousPermissionStatus: 'granted',
      isRegisteredForCurrentUser: true,
    }),
    false,
  );
  assert.equal(
    shouldRegisterOnForeground({
      permissionStatus: 'granted',
      previousPermissionStatus: 'granted',
      isRegisteredForCurrentUser: false,
    }),
    true,
  );
});

test('rechecks permission on foreground, registers once enabled in OS Settings, and skips duplicate registration', async () => {
  let permissionStatus = 'denied';
  let isRegistered = false;
  let registrationCalls = 0;
  let permissionChecks = 0;

  const checker = createForegroundPermissionChecker({
    getPermissionStatus: async () => {
      permissionChecks += 1;
      return permissionStatus;
    },
    isRegisteredForCurrentUser: () => isRegistered,
    onShouldRegister: async () => {
      registrationCalls += 1;
      isRegistered = true;
    },
  });

  // Still denied -> no registration
  assert.equal(await checker.check(), false);
  assert.equal(registrationCalls, 0);

  // User enables notifications in OS Settings and returns Active -> registers once
  permissionStatus = 'granted';
  assert.equal(await checker.check(), true);
  assert.equal(registrationCalls, 1);

  // Returning Active again with same granted permission & registered user -> no duplicate call
  assert.equal(await checker.check(), false);
  assert.equal(registrationCalls, 1);
  assert.equal(permissionChecks, 3);

  // After account switch reset, if already granted on initial registration, markGranted avoids duplicate call
  checker.reset();
  isRegistered = true;
  checker.markGranted();
  assert.equal(await checker.check(), false);
  assert.equal(registrationCalls, 1);

  // After dispose, no further checks run
  checker.dispose();
  assert.equal(await checker.check(), false);
  assert.equal(permissionChecks, 4);
});

test('prevents overlapping permission checks and ignores results after dispose', async () => {
  let calls = 0;
  let resolvePermission;
  let registerCalls = 0;

  const checker = createForegroundPermissionChecker({
    getPermissionStatus: () => {
      calls += 1;
      return new Promise((resolve) => {
        resolvePermission = resolve;
      });
    },
    isRegisteredForCurrentUser: () => false,
    onShouldRegister: () => {
      registerCalls += 1;
    },
  });

  const first = checker.check();
  const second = checker.check();
  assert.equal(calls, 1);

  checker.dispose();
  resolvePermission('granted');
  await Promise.all([first, second]);
  assert.equal(registerCalls, 0);
});
