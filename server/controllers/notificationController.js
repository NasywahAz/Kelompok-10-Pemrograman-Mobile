const {
  registerPushToken,
  removePushToken,
} = require('../services/storageService');

/**
 * Controller untuk mendaftarkan atau memperbarui Expo Push Token perangkat pengguna.
 * Endpoint: POST /api/notifications/register-token
 *
 * Middleware: authenticateToken
 * Identitas pengguna (userId) diambil secara aman dari payload decoded JWT (req.user.id).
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
    if (
      !trimmedToken.startsWith('ExponentPushToken[') &&
      !trimmedToken.startsWith('ExpoPushToken[')
    ) {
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

    // 4. Daftarkan / perbarui token di push_tokens.json (mencegah duplikasi token)
    const savedToken = registerPushToken(userId, trimmedToken);

    return res.status(200).json({
      status: 'success',
      message: 'Token perangkat berhasil didaftarkan.',
      data: savedToken,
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
      data: { removed, token: token.trim() },
    });
  } catch (error) {
    console.error('[Notification Controller] Gagal menghapus token perangkat');
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server saat menghapus token perangkat.',
    });
  }
}

module.exports = {
  registerDeviceToken,
  removeDeviceToken,
};
