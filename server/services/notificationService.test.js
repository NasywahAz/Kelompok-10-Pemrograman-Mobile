if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "test-only-placeholder-not-a-credential";
}

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildMessagePayload,
  createNotificationService,
  isExpoPushToken,
} = require("./notificationService");

const senderAuthUserId = "11111111-1111-4111-8111-111111111111";
const senderProfileId = "22222222-2222-4222-8222-222222222222";
const recipientAuthUserId = "33333333-3333-4333-8333-333333333333";
const recipientProfileId = "44444444-4444-4444-8444-444444444444";
const conversationId = "55555555-5555-4555-8555-555555555555";
const messageId = "66666666-6666-4666-8666-666666666666";
const firstToken = "ExponentPushToken[test-device-one]";
const secondToken = "ExpoPushToken[test-device-two]";

function createSupabaseClient(rows) {
  return {
    from(table) {
      let filters = {};
      const query = {
        select() {
          return query;
        },
        eq(column, value) {
          filters = { ...filters, [column]: value };
          return query;
        },
        async maybeSingle() {
          const matches = (rows[table] ?? []).filter((row) =>
            Object.entries(filters).every(
              ([column, value]) => row[column] === value,
            ),
          );
          return {
            data: matches.length === 1 ? matches[0] : null,
            error:
              matches.length > 1
                ? { message: "multiple rows" }
                : null,
          };
        },
      };
      return query;
    },
  };
}

function createRows(overrides = {}) {
  return {
    profiles: [
      { id: senderProfileId, auth_user_id: senderAuthUserId },
      { id: recipientProfileId, auth_user_id: recipientAuthUserId },
    ],
    conversations: [
      {
        id: conversationId,
        user_one_id: senderProfileId,
        user_two_id: recipientProfileId,
      },
    ],
    messages: [
      {
        id: messageId,
        conversation_id: conversationId,
        sender_id: senderProfileId,
      },
    ],
    ...overrides,
  };
}

function createHarness({
  rows = createRows(),
  registrations = [
    { userId: recipientAuthUserId, token: firstToken },
    { userId: recipientAuthUserId, token: secondToken },
  ],
  fetchImpl,
} = {}) {
  const removedTokens = [];
  const requestedUsers = [];
  const scheduledDelays = [];
  const expoRequests = [];
  const tokenStore = {
    async getPushTokensByUser(userId) {
      requestedUsers.push(userId);
      return registrations.filter((registration) => registration.userId === userId);
    },
    async removePushToken(userId, token) {
      removedTokens.push({ userId, token });
      return true;
    },
  };
  const defaultFetch = async (url, options) => {
    expoRequests.push({ url, options, payload: JSON.parse(options.body) });
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          data: expoRequests.at(-1).payload.map((_, index) => ({
            status: "ok",
            id: `ticket-${index + 1}`,
          })),
        };
      },
    };
  };
  const service = createNotificationService({
    fetchImpl: fetchImpl ?? defaultFetch,
    supabaseClientFactory: () => createSupabaseClient(rows),
    tokenStore,
    logger: { warn() {} },
    retryBaseDelayMs: 0,
    scheduleReceiptCheck(delayMs) {
      scheduledDelays.push(delayMs);
    },
  });

  return {
    service,
    tokenStore,
    removedTokens,
    requestedUsers,
    scheduledDelays,
    expoRequests,
  };
}

function notify(service, overrides = {}) {
  return service.notifyMessageRecipient({
    accessToken: "verified-test-session",
    senderAuthUserId,
    conversationId,
    messageId,
    ...overrides,
  });
}

test("builds a minimal Expo message payload and validates Expo token formats", () => {
  assert.equal(isExpoPushToken(firstToken), true);
  assert.equal(isExpoPushToken("not-a-push-token"), false);
  assert.deepEqual(buildMessagePayload(firstToken, conversationId, senderProfileId), {
    to: firstToken,
    title: "Pesan baru",
    body: "Anda menerima pesan baru di PrelovedGo.",
    sound: "default",
    priority: "high",
    channelId: "default",
    data: {
      type: "new_message",
      conversationId,
      senderId: senderProfileId,
    },
  });
});

test("validates persisted sender and conversation membership before sending", async () => {
  const harness = createHarness({
    rows: createRows({
      messages: [
        {
          id: messageId,
          conversation_id: conversationId,
          sender_id: recipientProfileId,
        },
      ],
    }),
  });

  const result = await notify(harness.service);
  assert.equal(result.authorized, false);
  assert.equal(harness.expoRequests.length, 0);
});

test("does not notify when the authenticated sender is not a conversation member", async () => {
  const otherProfileId = "77777777-7777-4777-8777-777777777777";
  const harness = createHarness({
    rows: createRows({
      conversations: [
        {
          id: conversationId,
          user_one_id: recipientProfileId,
          user_two_id: otherProfileId,
        },
      ],
    }),
  });

  const result = await notify(harness.service);
  assert.equal(result.authorized, false);
  assert.equal(harness.expoRequests.length, 0);
});

test("sends to every recipient device, never the sender, and deduplicates messages", async () => {
  const harness = createHarness({
    registrations: [
      { userId: senderAuthUserId, token: "ExpoPushToken[sender-device]" },
      { userId: recipientAuthUserId, token: firstToken },
      { userId: recipientAuthUserId, token: secondToken },
    ],
  });

  const result = await notify(harness.service);
  const payloads = harness.expoRequests[0].payload;
  assert.equal(result.acceptedTickets, 2);
  assert.deepEqual(harness.requestedUsers, [recipientAuthUserId]);
  assert.deepEqual(payloads.map((payload) => payload.to), [
    firstToken,
    secondToken,
  ]);
  assert.equal(payloads[0].body.includes("private"), false);
  assert.equal(payloads[0].data.senderId, senderProfileId);
  assert.equal(harness.scheduledDelays[0], 15 * 60 * 1000);

  const duplicate = await notify(harness.service);
  assert.equal(duplicate.duplicate, true);
  assert.equal(harness.expoRequests.length, 1);
});

test("does not send when the resolved recipient is the sender", async () => {
  const rows = createRows({
    conversations: [
      {
        id: conversationId,
        user_one_id: senderProfileId,
        user_two_id: senderProfileId,
      },
    ],
  });
  const harness = createHarness({ rows });

  const result = await notify(harness.service);
  assert.equal(result.authorized, false);
  assert.equal(harness.expoRequests.length, 0);
});

test("removes DeviceNotRegistered ticket tokens without exposing them", async () => {
  const harness = createHarness({
    fetchImpl: async (url, options) => {
      harnesslessRequests.push({ url, payload: JSON.parse(options.body) });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: [
              { status: "ok", id: "ticket-valid" },
              {
                status: "error",
                details: { error: "DeviceNotRegistered" },
              },
            ],
          };
        },
      };
    },
  });
  const harnesslessRequests = [];

  const result = await notify(harness.service);
  assert.equal(result.acceptedTickets, 1);
  assert.deepEqual(harness.removedTokens, [
    { userId: recipientAuthUserId, token: secondToken },
  ]);
  assert.equal(
    JSON.stringify(harnesslessRequests[0].payload).includes(secondToken),
    true,
  );
});

test("reports delivery failure when every ticket is rejected", async () => {
  const harness = createHarness({
    registrations: [{ userId: recipientAuthUserId, token: firstToken }],
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          data: [
            {
              status: "error",
              details: { error: "DeviceNotRegistered" },
            },
          ],
        };
      },
    }),
  });

  const result = await notify(harness.service);
  assert.equal(result.acceptedTickets, 0);
  assert.equal(result.deliveryFailed, true);
  assert.deepEqual(harness.removedTokens, [
    { userId: recipientAuthUserId, token: firstToken },
  ]);
});

test("checks receipts asynchronously and removes invalid device registrations", async () => {
  const requests = [];
  const removedTokens = [];
  let sendCount = 0;
  const tokenStore = {
    async getPushTokensByUser() {
      return [{ userId: recipientAuthUserId, token: firstToken }];
    },
    async removePushToken(userId, token) {
      removedTokens.push({ userId, token });
      return true;
    },
  };
  const service = createNotificationService({
    fetchImpl: async (url, options) => {
      requests.push({ url, payload: JSON.parse(options.body) });
      if (url.endsWith("/push/send")) {
        sendCount += 1;
        return {
          ok: true,
          status: 200,
          async json() {
            return { data: [{ status: "ok", id: "receipt-ticket" }] };
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: {
              "receipt-ticket": {
                status: "error",
                details: { error: "DeviceNotRegistered" },
              },
            },
          };
        },
      };
    },
    supabaseClientFactory: () => createSupabaseClient(createRows()),
    tokenStore,
    logger: { warn() {} },
    retryBaseDelayMs: 0,
    scheduleReceiptCheck() {},
  });

  const sent = await notify(service);
  assert.equal(sent.acceptedTickets, 1);
  await service.checkPendingReceipts();
  assert.equal(sendCount, 1);
  assert.equal(requests[1].url.endsWith("/push/getReceipts"), true);
  assert.deepEqual(requests[1].payload, { ids: ["receipt-ticket"] });
  assert.deepEqual(removedTokens, [
    { userId: recipientAuthUserId, token: firstToken },
  ]);
});

test("retries transient Expo HTTP errors and does not throw on final failure", async () => {
  let attempts = 0;
  const harness = createHarness({
    fetchImpl: async () => {
      attempts += 1;
      return {
        ok: false,
        status: 503,
        async json() {
          return {};
        },
      };
    },
  });

  const result = await notify(harness.service);
  assert.equal(attempts, 3);
  assert.equal(result.authorized, true);
  assert.equal(result.acceptedTickets, 0);
  assert.equal(result.deliveryFailed, true);
});
