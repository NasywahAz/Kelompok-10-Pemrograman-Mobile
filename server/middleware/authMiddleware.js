const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');
const { JWT_SECRET } = require('../config/config');
const {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
} = require('../config/config');
const { isTokenRevoked } = require('../services/storageService');

let supabaseAuthClient = null;

function getSupabaseAuthClient() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured on the server.',
    );
  }

  if (!supabaseAuthClient) {
    supabaseAuthClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async (input, init = {}) => {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10000);
          try {
            return await fetch(input, {
              ...init,
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timeout);
          }
        },
      },
    });
  }
  return supabaseAuthClient;
}

function getBearerToken(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader) {
    return null;
  }
  const parts = String(authHeader).trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {
    return null;
  }
  return parts[1];
}

async function authenticateSupabaseToken(req, res, next) {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({
      status: 'error',
      message: 'Akses ditolak. Sesi Supabase tidak valid.',
    });
  }

  try {
    const { data, error } = await getSupabaseAuthClient().auth.getUser(token);
    if (error || !data?.user?.id) {
      return res.status(401).json({
        status: 'error',
        message: 'Token tidak valid atau telah kedaluwarsa.',
      });
    }

    req.supabaseUser = data.user;
    req.supabaseAccessToken = token;
    req.user = data.user;
    return next();
  } catch (error) {
    if (error?.name === 'AbortError') {
      return res.status(504).json({
        status: 'error',
        message: 'Validasi sesi ke Supabase timeout.',
      });
    }

    console.error('[Auth Middleware] Gagal memvalidasi token Supabase.');
    return res.status(503).json({
      status: 'error',
      message: 'Layanan autentikasi sementara tidak dapat dijangkau.',
    });
  }
}

// Middleware Autentikasi JWT (Week 5 - Tahap 3 & 4)
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];

  // 1. Tolak jika header Authorization tidak disediakan
  if (!authHeader) {
    return res.status(401).json({
      status: 'error',
      message: 'Akses ditolak. Header Authorization tidak ditemukan.',
    });
  }

  // 2. Validasi format Bearer <token>
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({
      status: 'error',
      message: 'Format token tidak valid. Gunakan format: Bearer <token>.',
    });
  }

  const token = parts[1];
  if (!token) {
    return res.status(401).json({
      status: 'error',
      message: 'Akses ditolak. Token tidak boleh kosong.',
    });
  }

  // 3. Verifikasi token menggunakan secret dan konfigurasi yang sama dengan endpoint login
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          status: 'error',
          message: 'Token telah kedaluwarsa. Silakan login kembali.',
        });
      }
      return res.status(401).json({
        status: 'error',
        message: 'Token tidak valid atau tanda tangan digital tidak cocok.',
      });
    }

    // 4. Periksa apakah token telah dicabut (revoked / logout)
    if (isTokenRevoked(token)) {
      return res.status(401).json({
        status: 'error',
        message: 'Akses ditolak. Token telah dicabut (logout). Silakan login kembali.',
      });
    }

    // 5. Simpan token dan data pengguna yang terverifikasi ke dalam request (bukan dari request body)
    req.token = token;
    req.user = decoded;
    next();
  });
}

module.exports = {
  authenticateToken,
  authenticateSupabaseToken,
};
