import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeNetworkTransition,
  createForegroundNetworkRechecker,
} from './networkLifecycle.ts';

test('computes offline modal reset and reconnect transitions without repeating unchanged states', () => {
  // online -> offline resets modalDismissed
  assert.deepEqual(
    computeNetworkTransition(
      { isConnected: false, isInternetReachable: false },
      false,
    ),
    {
      nextConnected: false,
      nextReachable: false,
      nextOffline: true,
      shouldResetModalDismissed: true,
      shouldIncrementReconnect: false,
    },
  );

  // offline -> offline does NOT re-open dismissed modal
  assert.deepEqual(
    computeNetworkTransition(
      { isConnected: false, isInternetReachable: false },
      true,
    ),
    {
      nextConnected: false,
      nextReachable: false,
      nextOffline: true,
      shouldResetModalDismissed: false,
      shouldIncrementReconnect: false,
    },
  );

  // offline -> online increments reconnectVersion once
  assert.deepEqual(
    computeNetworkTransition(
      { isConnected: true, isInternetReachable: true },
      true,
    ),
    {
      nextConnected: true,
      nextReachable: true,
      nextOffline: false,
      shouldResetModalDismissed: false,
      shouldIncrementReconnect: true,
    },
  );

  // online -> online keeps state steady
  assert.deepEqual(
    computeNetworkTransition(
      { isConnected: true, isInternetReachable: null },
      false,
    ),
    {
      nextConnected: true,
      nextReachable: null,
      nextOffline: false,
      shouldResetModalDismissed: false,
      shouldIncrementReconnect: false,
    },
  );
});

test('rechecks network state on active without overlapping requests or post-dispose callbacks', async () => {
  let fetches = 0;
  let resolveFetch;
  const received = [];

  const rechecker = createForegroundNetworkRechecker({
    fetchState: () => {
      fetches += 1;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    },
    onState: (state) => received.push(state),
  });

  const first = rechecker.trigger();
  const duplicate = rechecker.trigger();
  assert.equal(fetches, 1);

  resolveFetch({ isConnected: true, isInternetReachable: true });
  await Promise.all([first, duplicate]);
  assert.equal(received.length, 1);

  // Disposing ignores late results and prevents further fetches
  const late = rechecker.trigger();
  assert.equal(fetches, 2);
  rechecker.dispose();
  resolveFetch({ isConnected: false, isInternetReachable: false });
  await late;
  assert.equal(received.length, 1);

  await rechecker.trigger();
  assert.equal(fetches, 2);
});
