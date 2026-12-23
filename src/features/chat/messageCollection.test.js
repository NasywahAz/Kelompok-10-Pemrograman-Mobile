import assert from "node:assert/strict";
import test from "node:test";
import { mergeMessages } from "./messageCollection.ts";

function message(id, createdAt, body = id) {
  return {
    id,
    conversationId: "conversation-1",
    senderId: "profile-1",
    conversationProductId: null,
    body,
    isRead: false,
    createdAt,
  };
}

test("merges realtime and inserted rows once, in chronological order", () => {
  const earlier = message("a", "2026-01-01T10:00:00.000Z");
  const later = message("b", "2026-01-01T10:01:00.000Z");
  const duplicateWithUpdatedReadState = { ...earlier, isRead: true };

  assert.deepEqual(
    mergeMessages([later], [earlier, duplicateWithUpdatedReadState]),
    [duplicateWithUpdatedReadState, later],
  );
});
