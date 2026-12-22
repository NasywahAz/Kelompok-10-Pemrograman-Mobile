const path = require("path");

// Load environment variables dari file .env jika tersedia (Node.js 20.6+)
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Lewati jika file .env belum dibuat
  }
}

const PORT = process.env.PORT || 3000;
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Require an explicitly configured secret so tokens cannot be forged with a known fallback.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || Buffer.byteLength(JWT_SECRET, "utf8") < 32) {
  throw new Error(
    "JWT_SECRET must be configured with a cryptographically random value of at least 32 bytes.",
  );
}

// Path berkas data lokal server. Push token runtime disimpan terpisah dari file legacy yang tracked.
const DATA_DIR = path.join(__dirname, "..", "data");
const USERS_FILE_PATH = path.join(DATA_DIR, "users.json");
const REVOKED_TOKENS_FILE_PATH = path.join(DATA_DIR, "revoked_tokens.json");
const PUSH_TOKENS_LEGACY_FILE_PATH = path.join(DATA_DIR, "push_tokens.json");
const DEFAULT_PUSH_TOKENS_FILE_PATH = path.join(
  DATA_DIR,
  "private",
  "push_tokens.json",
);
// Override this with a persistent private volume when the server filesystem is ephemeral.
const PUSH_TOKENS_FILE_PATH = path.resolve(
  process.env.PUSH_TOKENS_FILE_PATH || DEFAULT_PUSH_TOKENS_FILE_PATH,
);
const REPOSITORY_ROOT = path.resolve(DATA_DIR, "..", "..");
const relativePushTokenPath = path.relative(
  REPOSITORY_ROOT,
  PUSH_TOKENS_FILE_PATH,
);
const isPushTokenPathInsideRepository =
  relativePushTokenPath === "" ||
  (relativePushTokenPath !== ".." &&
    !relativePushTokenPath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relativePushTokenPath));
if (
  process.env.PUSH_TOKENS_FILE_PATH &&
  isPushTokenPathInsideRepository &&
  PUSH_TOKENS_FILE_PATH !== path.resolve(DEFAULT_PUSH_TOKENS_FILE_PATH)
) {
  throw new Error(
    "PUSH_TOKENS_FILE_PATH must use the ignored private default or a path outside the repository.",
  );
}

module.exports = {
  PORT,
  JWT_SECRET,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  DATA_DIR,
  USERS_FILE_PATH,
  REVOKED_TOKENS_FILE_PATH,
  PUSH_TOKENS_LEGACY_FILE_PATH,
  PUSH_TOKENS_FILE_PATH,
};
