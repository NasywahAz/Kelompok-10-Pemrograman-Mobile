const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const {
  DATA_DIR,
  USERS_FILE_PATH,
  REVOKED_TOKENS_FILE_PATH,
  PUSH_TOKENS_LEGACY_FILE_PATH,
  PUSH_TOKENS_FILE_PATH,
} = require("../config/config");

// Memastikan direktori dan semua file data tersedia
function initStorage() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(USERS_FILE_PATH)) {
    fs.writeFileSync(USERS_FILE_PATH, JSON.stringify([], null, 2), "utf8");
  }

  if (!fs.existsSync(REVOKED_TOKENS_FILE_PATH)) {
    fs.writeFileSync(
      REVOKED_TOKENS_FILE_PATH,
      JSON.stringify([], null, 2),
      "utf8",
    );
  }
}

// Alias untuk kompatibilitas kode sebelumnya
function initUsersStorage() {
  initStorage();
}

// Membaca daftar pengguna
function readUsers() {
  initStorage();

  try {
    const rawData = fs.readFileSync(USERS_FILE_PATH, "utf8");
    return JSON.parse(rawData);
  } catch (error) {
    console.error("[Storage Error] Gagal membaca users.json:", error);
    return [];
  }
}

// Menyimpan daftar pengguna
function writeUsers(users) {
  initStorage();

  try {
    fs.writeFileSync(USERS_FILE_PATH, JSON.stringify(users, null, 2), "utf8");
  } catch (error) {
    console.error("[Storage Error] Gagal menulis users.json:", error);
    throw error;
  }
}

// Membaca daftar token yang telah dicabut
function readRevokedTokens() {
  initStorage();

  try {
    const rawData = fs.readFileSync(REVOKED_TOKENS_FILE_PATH, "utf8");

    return JSON.parse(rawData);
  } catch (error) {
    console.error("[Storage Error] Gagal membaca revoked_tokens.json:", error);

    return [];
  }
}

// Menyimpan daftar token yang telah dicabut
function writeRevokedTokens(tokens) {
  initStorage();

  try {
    fs.writeFileSync(
      REVOKED_TOKENS_FILE_PATH,
      JSON.stringify(tokens, null, 2),
      "utf8",
    );
  } catch (error) {
    console.error("[Storage Error] Gagal menulis revoked_tokens.json:", error);

    throw error;
  }
}

// Memeriksa apakah token sudah dicabut
function isTokenRevoked(token) {
  const revokedList = readRevokedTokens();

  return revokedList.some((item) =>
    typeof item === "string" ? item === token : item.token === token,
  );
}

// Mencabut token pengguna
function revokeToken(token, user) {
  const revokedList = readRevokedTokens();

  const alreadyRevoked = revokedList.some((item) =>
    typeof item === "string" ? item === token : item.token === token,
  );

  if (!alreadyRevoked) {
    revokedList.push({
      token,
      userId: user ? user.id : null,
      email: user ? user.email : null,
      expiresAt:
        user && user.exp ? new Date(user.exp * 1000).toISOString() : null,
      revokedAt: new Date().toISOString(),
    });

    writeRevokedTokens(revokedList);
  }
}

function validatePushTokenRecords(records) {
  if (!Array.isArray(records)) {
    throw new Error("Push token storage must contain a JSON array.");
  }

  for (const record of records) {
    if (
      !record ||
      typeof record.userId !== "string" ||
      typeof record.token !== "string"
    ) {
      throw new Error("Push token storage contains an invalid record.");
    }
  }

  return records;
}

function ensurePrivatePushTokenDirectory() {
  const directory = path.dirname(PUSH_TOKENS_FILE_PATH);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
}

function writePushTokenFile(tokens) {
  validatePushTokenRecords(tokens);
  ensurePrivatePushTokenDirectory();
  const temporaryPath = `${PUSH_TOKENS_FILE_PATH}.${process.pid}.${randomUUID()}.tmp`;
  let fileDescriptor;
  try {
    fileDescriptor = fs.openSync(temporaryPath, "wx", 0o600);
    fs.writeFileSync(
      fileDescriptor,
      JSON.stringify(tokens, null, 2),
      "utf8",
    );
    fs.fsyncSync(fileDescriptor);
    fs.closeSync(fileDescriptor);
    fileDescriptor = undefined;
    fs.renameSync(temporaryPath, PUSH_TOKENS_FILE_PATH);
    if (process.platform !== "win32") {
      fs.chmodSync(PUSH_TOKENS_FILE_PATH, 0o600);
    }
  } catch (error) {
    if (fileDescriptor !== undefined) {
      fs.closeSync(fileDescriptor);
    }
    if (fs.existsSync(temporaryPath)) {
      fs.unlinkSync(temporaryPath);
    }
    throw error;
  }
}

function readPushTokenFile(filePath) {
  let records;
  try {
    records = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    throw new Error("Unable to read or parse push token storage.");
  }

  return validatePushTokenRecords(records);
}

function initPushTokenStorage() {
  if (
    path.resolve(PUSH_TOKENS_FILE_PATH) ===
    path.resolve(PUSH_TOKENS_LEGACY_FILE_PATH)
  ) {
    throw new Error(
      "PUSH_TOKENS_FILE_PATH must not point to the tracked legacy token file.",
    );
  }

  ensurePrivatePushTokenDirectory();
  if (fs.existsSync(PUSH_TOKENS_FILE_PATH)) {
    if (process.platform !== "win32") {
      fs.chmodSync(PUSH_TOKENS_FILE_PATH, 0o600);
    }
    return;
  }

  const legacyRecords = fs.existsSync(PUSH_TOKENS_LEGACY_FILE_PATH)
    ? readPushTokenFile(PUSH_TOKENS_LEGACY_FILE_PATH)
    : [];
  writePushTokenFile(legacyRecords);
}

// Membaca daftar Expo Push Token dari file runtime yang tidak dilacak Git.
function readPushTokens() {
  initPushTokenStorage();
  return readPushTokenFile(PUSH_TOKENS_FILE_PATH);
}

// Menulis secara atomik agar kegagalan tidak mengosongkan file token.
function writePushTokens(tokens) {
  initPushTokenStorage();
  writePushTokenFile(tokens);
}

// Mendaftarkan Expo Push Token milik pengguna
function registerPushToken(userId, token) {
  const tokens = readPushTokens();

  let tokenRecord = tokens.find((item) => item.token === token);

  if (tokenRecord) {
    tokenRecord.userId = userId;
    tokenRecord.updatedAt = new Date().toISOString();
  } else {
    tokenRecord = {
      userId,
      token,
      createdAt: new Date().toISOString(),
    };
    tokens.push(tokenRecord);
  }

  writePushTokens(tokens);
  return tokenRecord;
}

// Mengambil semua Expo Push Token milik pengguna tertentu
function getPushTokensByUser(userId) {
  return readPushTokens().filter(
    (item) => String(item.userId) === String(userId),
  );
}

function removePushToken(userId, token) {
  const tokens = readPushTokens();
  const nextTokens = tokens.filter(
    (item) =>
      !(
        String(item.userId) === String(userId) &&
        item.token === token
      ),
  );
  if (nextTokens.length === tokens.length) {
    return false;
  }
  writePushTokens(nextTokens);
  return true;
}

module.exports = {
  initStorage,
  initUsersStorage,
  readUsers,
  writeUsers,
  readRevokedTokens,
  writeRevokedTokens,
  isTokenRevoked,
  revokeToken,
  readPushTokens,
  writePushTokens,
  registerPushToken,
  getPushTokensByUser,
  removePushToken,
};
