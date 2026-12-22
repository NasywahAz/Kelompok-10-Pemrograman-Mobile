import assert from "node:assert/strict";
import test from "node:test";
import {
  createNotificationNavigationCoordinator,
  parseNotificationTarget,
} from "./notificationNavigation.ts";

const conversationId = "55555555-5555-4555-8555-555555555555";
const productId = "66666666-6666-4666-8666-666666666666";

test("parses a new-message payload", () => {
  assert.deepEqual(
    parseNotificationTarget({
      type: "new_message",
      conversationId,
      senderId: "ignored",
    }),
    { type: "new_message", id: conversationId },
  );
});

test("parses a product-update payload", () => {
  assert.deepEqual(
    parseNotificationTarget({ type: "product_update", productId }),
    { type: "product_update", id: productId },
  );
});

test("ignores unknown and malformed notification payloads", () => {
  assert.equal(parseNotificationTarget(null), null);
  assert.equal(parseNotificationTarget({ type: "unknown" }), null);
  assert.equal(parseNotificationTarget({ type: "new_message" }), null);
});

test("rejects invalid UUIDs", () => {
  assert.equal(
    parseNotificationTarget({
      type: "new_message",
      conversationId: "not-a-uuid",
    }),
    null,
  );
  assert.equal(
    parseNotificationTarget({
      type: "product_update",
      productId: "00000000-0000-0000-0000-000000000000",
    }),
    null,
  );
});

test("ignores a duplicate response within the deduplication window", () => {
  const navigations = [];
  const coordinator = createNotificationNavigationCoordinator(
    (target) => navigations.push(target),
  );
  coordinator.setRouterReady(true);

  assert.equal(
    coordinator.handleResponse(
      { type: "new_message", conversationId },
      "notification-1",
    ),
    true,
  );
  assert.equal(
    coordinator.handleResponse(
      { type: "new_message", conversationId },
      "notification-1",
    ),
    false,
  );
  assert.equal(navigations.length, 1);
});

test("waits until the router is ready before navigating", () => {
  const navigations = [];
  const coordinator = createNotificationNavigationCoordinator(
    (target) => navigations.push(target),
  );

  coordinator.handleResponse(
    { type: "product_update", productId },
    "notification-2",
  );
  assert.equal(navigations.length, 0);

  coordinator.setRouterReady(true);
  assert.deepEqual(navigations, [{ type: "product_update", id: productId }]);
  coordinator.setRouterReady(true);
  assert.equal(navigations.length, 1);
});
