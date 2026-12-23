import assert from "node:assert/strict";
import test from "node:test";
import { assertDifferentChatParticipants } from "./participantValidation.ts";

test("rejects starting a conversation with the current profile", () => {
  assert.throws(
    () => assertDifferentChatParticipants("profile-a", "profile-a"),
    /Anda tidak dapat memulai percakapan dengan akun sendiri/,
  );
});

test("allows starting a conversation with another profile", () => {
  assert.doesNotThrow(() =>
    assertDifferentChatParticipants("profile-a", "profile-b"),
  );
});
