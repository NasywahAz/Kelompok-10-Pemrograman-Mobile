const express = require('express');
const { registerDeviceToken } = require('../controllers/notificationController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

// Endpoint POST /api/notifications/register-token untuk mendaftarkan token push perangkat (dilindungi dengan JWT)
router.post('/register-token', authenticateToken, registerDeviceToken);

module.exports = router;
