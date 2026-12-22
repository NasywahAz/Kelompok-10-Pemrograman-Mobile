const express = require('express');
const cors = require('cors');
const {
  PORT,
  NODE_ENV,
  CORS_ORIGINS,
} = require('./config/config');
const { initStorage } = require('./services/storageService');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

// Pastikan direktori dan file data awal tersedia
initStorage();

const app = express();

// Middleware global
const corsOptions =
  CORS_ORIGINS.length > 0
    ? {
        origin(origin, callback) {
          if (!origin || CORS_ORIGINS.includes(origin)) {
            callback(null, true);
          } else {
            callback(new Error("Origin tidak diizinkan."));
          }
        },
      }
    : {
        origin: false,
      };

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  if (NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(cors(corsOptions));
app.use(express.json({ limit: '64kb' }));

const rateWindows = new Map();
app.use((req, res, next) => {
  const key = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const limit = NODE_ENV === 'production' ? 120 : 300;
  const entry = rateWindows.get(key);
  if (!entry || entry.resetAt <= now) {
    rateWindows.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > limit) {
    res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
    return res.status(429).json({
      status: 'error',
      message: 'Terlalu banyak permintaan. Silakan tunggu sebentar.',
    });
  }
  next();
});

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Preloved REST API is active',
  });
});

// Daftarkan rute modular
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({
      status: 'error',
      message: 'Format request tidak valid.',
    });
  }
  if (error?.message === 'Origin tidak diizinkan.') {
    return res.status(403).json({
      status: 'error',
      message: 'Origin request tidak diizinkan.',
    });
  }
  return next(error);
});

// Jalankan server
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Preloved REST API server running on http://localhost:${PORT}`);
  console.log(`Endpoint Products: http://localhost:${PORT}/api/products (Protected with JWT)`);
  console.log(`Endpoint Register: http://localhost:${PORT}/api/auth/register`);
  console.log(`Endpoint Login: http://localhost:${PORT}/api/auth/login`);
  console.log(`Endpoint Logout: http://localhost:${PORT}/api/auth/logout (Protected with JWT)`);
  console.log(`Endpoint Notifications: http://localhost:${PORT}/api/notifications/register-token (Protected with JWT)`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[Server Error] Port ${PORT} sedang digunakan oleh proses lain.`);
  } else {
    console.error(`[Server Error] Server gagal dijalankan (kode ${String(err?.code || 'UNKNOWN')}).`);
  }
});

module.exports = app;
