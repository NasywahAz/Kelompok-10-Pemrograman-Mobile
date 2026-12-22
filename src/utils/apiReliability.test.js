import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiTimeoutError,
  classifyApiError,
  isRetryableApiError,
  retrySafeRead,
  withTimeout,
} from "./apiReliability.ts";

test("withTimeout rejects a slow operation", async () => {
  await assert.rejects(
    withTimeout(
      new Promise((resolve) => setTimeout(resolve, 30)),
      5,
      "Terlalu lama.",
    ),
    ApiTimeoutError,
  );
});

test("retrySafeRead retries network failures and succeeds", async () => {
  let attempts = 0;
  const result = await retrySafeRead(
    async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("Failed to fetch");
      return "ok";
    },
    { attempts: 2, delayMs: 1 },
  );
  assert.equal(result, "ok");
  assert.equal(attempts, 2);
});

test("retrySafeRead stops for unauthorized errors", async () => {
  let attempts = 0;
  await assert.rejects(
    retrySafeRead(
      async () => {
        attempts += 1;
        throw { status: 401, message: "jwt expired" };
      },
      { attempts: 3, delayMs: 1 },
    ),
  );
  assert.equal(attempts, 1);
});

test("timeout and server errors are retryable", () => {
  assert.equal(isRetryableApiError(new ApiTimeoutError()), true);
  assert.equal(isRetryableApiError({ status: 503 }), true);
  assert.equal(isRetryableApiError({ status: 401 }), false);
});

test("classifyApiError sanitizes unauthorized, forbidden, and server errors", () => {
  assert.match(classifyApiError({ status: 401 }, "Gagal."), /masuk kembali/);
  assert.match(
    classifyApiError({ status: 403, message: "SQL permission denied" }, "Gagal."),
    /Akses ditolak/,
  );
  assert.match(
    classifyApiError({ status: 503, message: "secret SQL detail" }, "Gagal."),
    /Server sedang tidak tersedia/,
  );
});

test("offline and malformed state have safe recovery messages", () => {
  assert.match(
    classifyApiError(
      { message: "Network request failed: DNS_INTERNAL_DETAIL" },
      "Gagal.",
    ),
    /koneksi internet/,
  );
  assert.equal(
    classifyApiError({ message: "Unexpected token" }, "Data tidak valid."),
    "Data tidak valid.",
  );
});
