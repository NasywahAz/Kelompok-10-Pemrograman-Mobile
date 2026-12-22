const { createClient } = require("@supabase/supabase-js");
const {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
} = require("../config/config");
const {
  getPushTokensByUser,
  removePushToken,
} = require("./storageService");

const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const EXPO_TOKEN_PATTERN = /^(?:ExponentPushToken|ExpoPushToken)\[[^\]\r\n]+\]$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SEND_BATCH_SIZE = 100;
const MAX_RECEIPT_BATCH_SIZE = 1000;
const MAX_EXPO_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 10000;
const RECEIPT_CHECK_DELAY_MS = 15 * 60 * 1000;
const RECEIPT_RETRY_DELAY_MS = 5 * 60 * 1000;
const RECEIPT_RETENTION_MS = 24 * 60 * 60 * 1000;

function isExpoPushToken(token) {
  return typeof token === "string" && EXPO_TOKEN_PATTERN.test(token);
}

function buildMessagePayload(token, conversationId, senderProfileId) {
  if (
    !isExpoPushToken(token) ||
    !UUID_PATTERN.test(conversationId) ||
    !UUID_PATTERN.test(senderProfileId)
  ) {
    throw new Error("Invalid message notification payload.");
  }

  return {
    to: token,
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
  };
}

function createUserSupabaseClient(accessToken) {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase server configuration is unavailable.");
  }

  const fetchWithTimeout = async (input, init = {}) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(input, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  };

  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      fetch: fetchWithTimeout,
    },
  });
}

async function selectSingleRow(client, table, columns, filters) {
  let query = client.from(table).select(columns);
  for (const [column, value] of Object.entries(filters)) {
    query = query.eq(column, value);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    throw new Error("Unable to verify message conversation membership.");
  }
  return data;
}

async function resolveMessageRecipient({
  accessToken,
  senderAuthUserId,
  conversationId,
  messageId,
  supabaseClientFactory,
}) {
  const client = supabaseClientFactory(accessToken);
  const [senderProfile, conversation, message] = await Promise.all([
    selectSingleRow(client, "profiles", "id", {
      auth_user_id: senderAuthUserId,
    }),
    selectSingleRow(
      client,
      "conversations",
      "id, user_one_id, user_two_id",
      { id: conversationId },
    ),
    selectSingleRow(
      client,
      "messages",
      "id, conversation_id, sender_id",
      { id: messageId, conversation_id: conversationId },
    ),
  ]);

  if (
    !senderProfile ||
    !conversation ||
    !message ||
    message.id !== messageId ||
    message.conversation_id !== conversationId ||
    message.sender_id !== senderProfile.id
  ) {
    return null;
  }

  const conversationMembers = [
    conversation.user_one_id,
    conversation.user_two_id,
  ];
  if (
    !conversationMembers.includes(senderProfile.id) ||
    conversationMembers[0] === conversationMembers[1]
  ) {
    return null;
  }

  const recipientProfileId = conversationMembers.find(
    (profileId) => profileId !== senderProfile.id,
  );
  if (!recipientProfileId) {
    return null;
  }

  const recipientProfile = await selectSingleRow(
    client,
    "profiles",
    "id, auth_user_id",
    { id: recipientProfileId },
  );
  const recipientAuthUserId = recipientProfile?.auth_user_id;
  if (
    !recipientProfile ||
    typeof recipientAuthUserId !== "string" ||
    !recipientAuthUserId ||
    recipientAuthUserId === senderAuthUserId
  ) {
    return null;
  }

  return {
    recipientAuthUserId,
    senderProfileId: senderProfile.id,
  };
}

function chunk(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function createNotificationService({
  fetchImpl = globalThis.fetch,
  supabaseClientFactory = createUserSupabaseClient,
  tokenStore = { getPushTokensByUser, removePushToken },
  logger = console,
  now = Date.now,
  retryBaseDelayMs = 500,
  scheduleReceiptCheck,
} = {}) {
  // Keep ticket-to-device ownership until Expo publishes a receipt.
  const pendingReceipts = new Map();
  const completedMessageIds = new Map();
  const processingMessageIds = new Set();
  let receiptTimer = null;
  let isCheckingReceipts = false;

  function logWarning(message) {
    logger.warn(`[Notification] ${message}`);
  }

  function scheduleReceiptPolling(waitMs = RECEIPT_CHECK_DELAY_MS) {
    if (pendingReceipts.size === 0) {
      return;
    }
    if (scheduleReceiptCheck) {
      scheduleReceiptCheck(waitMs);
      return;
    }
    if (receiptTimer) {
      return;
    }

    receiptTimer = setTimeout(() => {
      receiptTimer = null;
      void checkPendingReceipts();
    }, waitMs);
    if (typeof receiptTimer.unref === "function") {
      receiptTimer.unref();
    }
  }

  async function postToExpo(url, payload, requestName) {
    for (let attempt = 0; attempt <= MAX_EXPO_RETRIES; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS,
      );
      let response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch {
        if (attempt < MAX_EXPO_RETRIES) {
          await delay(retryBaseDelayMs * 2 ** attempt);
          continue;
        }
        logWarning(`Expo ${requestName} request failed after retries.`);
        return null;
      } finally {
        clearTimeout(timeout);
      }

      if (response.status === 429 || response.status >= 500) {
        try {
          await response.body?.cancel();
        } catch {
          logWarning(`Expo ${requestName} error response could not be closed.`);
        }
        if (attempt < MAX_EXPO_RETRIES) {
          await delay(retryBaseDelayMs * 2 ** attempt);
          continue;
        }
        logWarning(
          `Expo ${requestName} request returned HTTP ${response.status}.`,
        );
        return null;
      }
      if (!response.ok) {
        try {
          await response.body?.cancel();
        } catch {
          logWarning(`Expo ${requestName} error response could not be closed.`);
        }
        logWarning(
          `Expo ${requestName} request returned HTTP ${response.status}.`,
        );
        return null;
      }

      try {
        return await response.json();
      } catch {
        logWarning(`Expo ${requestName} response was not valid JSON.`);
        return null;
      }
    }
    return null;
  }

  async function removeInvalidToken(userId, token) {
    try {
      await tokenStore.removePushToken(userId, token);
    } catch {
      logWarning("An invalid device token could not be removed.");
    }
  }

  function rememberCompletedMessage(messageId) {
    const timestamp = now();
    completedMessageIds.set(messageId, timestamp);
    for (const [completedId, completedAt] of completedMessageIds) {
      if (timestamp - completedAt >= RECEIPT_RETENTION_MS) {
        completedMessageIds.delete(completedId);
      }
    }
  }

  async function notifyMessageRecipient({
    accessToken,
    senderAuthUserId,
    conversationId,
    messageId,
  }) {
    if (
      typeof accessToken !== "string" ||
      !accessToken ||
      typeof senderAuthUserId !== "string" ||
      !UUID_PATTERN.test(senderAuthUserId) ||
      !UUID_PATTERN.test(conversationId) ||
      !UUID_PATTERN.test(messageId)
    ) {
      return { authorized: false, acceptedTickets: 0 };
    }

    const context = await resolveMessageRecipient({
      accessToken,
      senderAuthUserId,
      conversationId,
      messageId,
      supabaseClientFactory,
    });
    if (!context || context.recipientAuthUserId === senderAuthUserId) {
      return { authorized: false, acceptedTickets: 0 };
    }

    if (
      completedMessageIds.has(messageId) ||
      processingMessageIds.has(messageId)
    ) {
      return { authorized: true, acceptedTickets: 0, duplicate: true };
    }
    processingMessageIds.add(messageId);

    try {
      const registrations = await tokenStore.getPushTokensByUser(
        context.recipientAuthUserId,
      );
      const uniqueTokens = new Map();
      for (const registration of registrations) {
        if (isExpoPushToken(registration.token)) {
          uniqueTokens.set(registration.token, registration);
        } else if (typeof registration.token === "string") {
          await removeInvalidToken(
            context.recipientAuthUserId,
            registration.token,
          );
        }
      }

      const recipientTokens = [...uniqueTokens.values()];
      let acceptedTickets = 0;
      let failedRequests = 0;
      let rejectedTickets = 0;
      for (const tokenBatch of chunk(
        recipientTokens,
        MAX_SEND_BATCH_SIZE,
      )) {
        const payloads = tokenBatch.map((registration) =>
          buildMessagePayload(
            registration.token,
            conversationId,
            context.senderProfileId,
          ),
        );
        const result = await postToExpo(
          EXPO_PUSH_SEND_URL,
          payloads,
          "send",
        );
        if (!result) {
          failedRequests += 1;
          continue;
        }

        const tickets = Array.isArray(result.data)
          ? result.data
          : result.data && typeof result.data === "object"
            ? [result.data]
            : [];
        if (tickets.length === 0) {
          logWarning("Expo returned no push tickets.");
          failedRequests += 1;
        }
        for (let index = 0; index < tokenBatch.length; index += 1) {
          const ticket = tickets[index];
          const registration = tokenBatch[index];
          if (
            ticket?.status === "ok" &&
            typeof ticket.id === "string" &&
            ticket.id
          ) {
            pendingReceipts.set(ticket.id, {
              userId: context.recipientAuthUserId,
              token: registration.token,
              createdAt: now(),
            });
            acceptedTickets += 1;
            continue;
          }

          if (ticket?.details?.error === "DeviceNotRegistered") {
            await removeInvalidToken(
              context.recipientAuthUserId,
              registration.token,
            );
            rejectedTickets += 1;
          } else {
            rejectedTickets += 1;
            logWarning("Expo rejected a push ticket.");
          }
        }
      }

      if (acceptedTickets > 0) {
        rememberCompletedMessage(messageId);
        scheduleReceiptPolling();
      }
      return {
        authorized: true,
        acceptedTickets,
        deliveryFailed:
          recipientTokens.length > 0 &&
          acceptedTickets === 0 &&
          (failedRequests > 0 || rejectedTickets > 0),
      };
    } finally {
      processingMessageIds.delete(messageId);
    }
  }

  async function checkPendingReceipts() {
    if (isCheckingReceipts) {
      return;
    }
    isCheckingReceipts = true;
    try {
      const currentTime = now();
      for (const [ticketId, ticket] of pendingReceipts) {
        if (currentTime - ticket.createdAt >= RECEIPT_RETENTION_MS) {
          pendingReceipts.delete(ticketId);
          logWarning("A push receipt expired before it could be checked.");
        }
      }

      const ticketEntries = [...pendingReceipts.entries()];
      for (const receiptBatch of chunk(
        ticketEntries,
        MAX_RECEIPT_BATCH_SIZE,
      )) {
        const receiptResponse = await postToExpo(
          EXPO_PUSH_RECEIPTS_URL,
          { ids: receiptBatch.map(([ticketId]) => ticketId) },
          "receipt",
        );
        const receiptData = receiptResponse?.data;
        if (!receiptData || typeof receiptData !== "object") {
          continue;
        }

        for (const [ticketId, ticket] of receiptBatch) {
          const receipt = receiptData[ticketId];
          if (receipt?.status !== "ok" && receipt?.status !== "error") {
            continue;
          }

          if (
            receipt.status === "error" &&
            receipt.details?.error === "DeviceNotRegistered"
          ) {
            try {
              await tokenStore.removePushToken(ticket.userId, ticket.token);
            } catch {
              logWarning("An unregistered device token could not be removed.");
              continue;
            }
          } else if (receipt.status === "error") {
            logWarning("Expo returned an error push receipt.");
          }

          pendingReceipts.delete(ticketId);
        }
      }
    } finally {
      isCheckingReceipts = false;
      if (pendingReceipts.size > 0) {
        scheduleReceiptPolling(RECEIPT_RETRY_DELAY_MS);
      }
    }
  }

  function clearScheduledReceiptCheck() {
    if (receiptTimer) {
      clearTimeout(receiptTimer);
      receiptTimer = null;
    }
  }

  return {
    notifyMessageRecipient,
    checkPendingReceipts,
    clearScheduledReceiptCheck,
  };
}

const notificationService = createNotificationService();

module.exports = {
  buildMessagePayload,
  createNotificationService,
  isExpoPushToken,
  ...notificationService,
};