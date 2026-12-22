import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldTriggerForegroundRefresh } from './foregroundRefresh.ts';

test('triggers foreground refresh once per new tick when eligible and past cooldown', () => {
  assert.equal(
    shouldTriggerForegroundRefresh({
      foregroundTick: 0,
      lastHandledTick: 0,
      isEligible: true,
      lastFetchTime: 0,
      now: 10000,
      cooldownMs: 3000,
    }),
    false,
  );

  // Duplicate tick ignored
  assert.equal(
    shouldTriggerForegroundRefresh({
      foregroundTick: 2,
      lastHandledTick: 2,
      isEligible: true,
      lastFetchTime: 1000,
      now: 10000,
      cooldownMs: 3000,
    }),
    false,
  );

  // Within cooldown ignored
  assert.equal(
    shouldTriggerForegroundRefresh({
      foregroundTick: 3,
      lastHandledTick: 2,
      isEligible: true,
      lastFetchTime: 9000,
      now: 10000,
      cooldownMs: 3000,
    }),
    false,
  );

  // Ineligible (offline/unfocused/in-flight) ignored
  assert.equal(
    shouldTriggerForegroundRefresh({
      foregroundTick: 3,
      lastHandledTick: 2,
      isEligible: false,
      lastFetchTime: 1000,
      now: 10000,
      cooldownMs: 3000,
    }),
    false,
  );

  // Valid new tick past cooldown triggers once
  assert.equal(
    shouldTriggerForegroundRefresh({
      foregroundTick: 3,
      lastHandledTick: 2,
      isEligible: true,
      lastFetchTime: 5000,
      now: 8000,
      cooldownMs: 3000,
    }),
    true,
  );
});
