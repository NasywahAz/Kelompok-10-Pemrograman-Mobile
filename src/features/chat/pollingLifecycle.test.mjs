import assert from 'node:assert/strict';
import test from 'node:test';
import { createManagedPollingController } from './pollingLifecycle.ts';

function createFakeScheduler() {
  let nextId = 1;
  const active = new Map();
  let createdCount = 0;
  let clearedCount = 0;

  return {
    active,
    get createdCount() {
      return createdCount;
    },
    get clearedCount() {
      return clearedCount;
    },
    setIntervalFn(callback, ms) {
      const id = nextId++;
      createdCount += 1;
      active.set(id, { callback, ms });
      return id;
    },
    clearIntervalFn(id) {
      if (active.delete(id)) {
        clearedCount += 1;
      }
    },
    tick() {
      for (const entry of [...active.values()]) {
        entry.callback();
      }
    },
  };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

test('stops polling on background/inactive and resumes with a single immediate refresh on active', async () => {
  const scheduler = createFakeScheduler();
  let calls = 0;

  const controller = createManagedPollingController({
    intervalMs: 15000,
    onPoll: () => {
      calls += 1;
    },
    setIntervalFn: scheduler.setIntervalFn,
    clearIntervalFn: scheduler.clearIntervalFn,
  });

  // Mount focused + active
  controller.update(true);
  await flushMicrotasks();
  assert.equal(calls, 1);
  assert.equal(scheduler.active.size, 1);
  assert.equal([...scheduler.active.values()][0].ms, 15000);

  // Calling update(true) again does not duplicate refresh or interval
  controller.update(true);
  await flushMicrotasks();
  assert.equal(calls, 1);
  assert.equal(scheduler.active.size, 1);

  // Interval fires normally while active
  scheduler.tick();
  await flushMicrotasks();
  assert.equal(calls, 2);

  // App enters inactive/background -> stop interval immediately
  controller.update(false);
  assert.equal(scheduler.active.size, 0);
  assert.equal(controller.isRunning(), false);
  scheduler.tick();
  await flushMicrotasks();
  assert.equal(calls, 2);

  // App returns active -> refresh immediately once, then schedule one interval
  controller.update(true);
  await flushMicrotasks();
  assert.equal(calls, 3);
  assert.equal(scheduler.active.size, 1);
});

test('never leaves duplicate intervals across repeated active/background transitions and unmount', async () => {
  const scheduler = createFakeScheduler();
  let calls = 0;

  const controller = createManagedPollingController({
    intervalMs: 8000,
    onPoll: () => {
      calls += 1;
    },
    setIntervalFn: scheduler.setIntervalFn,
    clearIntervalFn: scheduler.clearIntervalFn,
  });

  for (let i = 0; i < 5; i += 1) {
    controller.update(true);
    await flushMicrotasks();
    assert.equal(scheduler.active.size, 1);
    controller.update(false);
    assert.equal(scheduler.active.size, 0);
  }

  controller.update(true);
  await flushMicrotasks();
  assert.equal(scheduler.active.size, 1);
  assert.equal(scheduler.createdCount, 6);
  assert.equal(scheduler.clearedCount, 5);
  assert.equal(calls, 6);

  // Unmount cleanup
  controller.stop();
  assert.equal(scheduler.active.size, 0);
  assert.equal(scheduler.clearedCount, 6);

  // Synchronous start followed by immediate background cancels queued poll
  controller.update(true);
  controller.update(false);
  await flushMicrotasks();
  assert.equal(calls, 6);
  assert.equal(scheduler.active.size, 0);
});

test('prevents overlapping polls while an async refresh is still in flight', async () => {
  const scheduler = createFakeScheduler();
  let calls = 0;
  let resolvePoll;

  const controller = createManagedPollingController({
    intervalMs: 8000,
    onPoll: () => {
      calls += 1;
      return new Promise((resolve) => {
        resolvePoll = resolve;
      });
    },
    setIntervalFn: scheduler.setIntervalFn,
    clearIntervalFn: scheduler.clearIntervalFn,
  });

  controller.update(true);
  await flushMicrotasks();
  assert.equal(calls, 1);

  // Tick while previous refresh is still pending
  scheduler.tick();
  await flushMicrotasks();
  assert.equal(calls, 1);

  resolvePoll();
  await flushMicrotasks();

  // Next tick after completion proceeds
  scheduler.tick();
  await flushMicrotasks();
  assert.equal(calls, 2);
});
