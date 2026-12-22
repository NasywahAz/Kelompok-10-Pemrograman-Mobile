const {
  registerPushToken,
  removePushToken,
} = require('../services/storageService');
const { notifyMessageRecipient } = require('../services/notificationService');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Controller untuk mendaftarkan atau memperbarui Expo Push Token perangkat pengguna.
 * Endpoint: POST /api/notifications/register-token
 *
 * Middleware: authenticateSupabaseToken
 * Identitas pengguna berasal dari sesi Supabase yang sudah diverifikasi.
 */
async function registerDeviceToken(req, res) {
  try {
    const { token } = req.body || {};

    // 1. Validasi keberadaan dan tipe data token
    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        status: 'error',
        message: 'Expo Push Token wajib disertakan.',
      });
    }

    const trimmedToken = token.trim();

    // 2. Validasi format token Expo (ExponentPushToken[...] atau ExpoPushToken[...])
    if (!/^(?:ExponentPushToken|ExpoPushToken)\[[^\]\r\n]+\]$/.test(trimmedToken)) {
      return res.status(400).json({
        status: 'error',
        message: 'Format Expo Push Token tidak valid.',
      });
    }

    // 3. Ambil ID pengguna hanya dari identitas Supabase yang sudah divalidasi.
    const userId = req.supabaseUser && req.supabaseUser.id;
    if (!userId) {
      return res.status(401).json({
        status: 'error',
        message: 'Akses ditolak. Sesi pengguna tidak valid.',
      });
    }

    // 4. Daftarkan token pada penyimpanan runtime server (mencegah duplikasi token)
    registerPushToken(userId, trimmedToken);

    return res.status(200).json({
      status: 'success',
      message: 'Token perangkat berhasil didaftarkan.',
    });
  } catch (error) {
    console.error('[Notification Controller] Gagal mendaftarkan token perangkat:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat mendaftarkan token perangkat.',
    });
  }
}

async function removeDeviceToken(req, res) {
  try {
    const { token } = req.body || {};
    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        status: 'error',
        message: 'Expo Push Token wajib disertakan.',
      });
    }

    const userId = req.supabaseUser && req.supabaseUser.id;
    if (!userId) {
      return res.status(401).json({
        status: 'error',
        message: 'Akses ditolak. Sesi pengguna tidak valid.',
      });
    }

    const removed = removePushToken(userId, token.trim());
    return res.status(200).json({
      status: 'success',
      message: removed
        ? 'Token perangkat berhasil dihapus.'
        : 'Token perangkat sudah tidak terdaftar.',
      data: { removed },
    });
  } catch (error) {
    console.error('[Notification Controller] Gagal menghapus token perangkat');
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menghapus token perangkat.',
    });
  }
}

async function notifyMessageRecipientController(req, res) {
  const { conversationId, messageId } = req.body || {};
  if (
    typeof conversationId !== 'string' ||
    !UUID_PATTERN.test(conversationId) ||
    typeof messageId !== 'string' ||
    !UUID_PATTERN.test(messageId)
  ) {
    return res.status(400).json({
      status: 'error',
      message: 'Informasi pesan tidak valid.',
    });
  }

  const senderAuthUserId = req.supabaseUser && req.supabaseUser.id;
  const accessToken = req.supabaseAccessToken;
  if (!senderAuthUserId || !accessToken) {
    return res.status(401).json({
      status: 'error',
      message: 'Sesi pengguna tidak valid.',
    });
  }

  try {
    const result = await notifyMessageRecipient({
      accessToken,
      senderAuthUserId,
      conversationId,
      messageId,
    });
    if (!result.authorized) {
      return res.status(404).json({
        status: 'error',
        message: 'Pesan tidak dapat diproses.',
      });
    }
    if (result.deliveryFailed) {
      return res.status(502).json({
        status: 'error',
        message: 'Layanan notifikasi sementara tidak dapat menerima pesan.',
      });
    }

    return res.status(202).json({
      status: 'accepted',
      message: 'Permintaan notifikasi diproses.',
    });
  } catch {
    console.warn(
      '[Notification Controller] Message notification processing failed.',
    );
    return res.status(503).json({
      status: 'error',
      message: 'Notifikasi sementara tidak dapat dikirim.',
    });
  }
}

module.exports = {
  registerDeviceToken,
  removeDeviceToken,
  notifyMessageRecipient: notifyMessageRecipientController,
};
