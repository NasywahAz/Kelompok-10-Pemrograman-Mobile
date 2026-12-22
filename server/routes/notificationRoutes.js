const express = require('express');
const {
  registerDeviceToken,
  removeDeviceToken,
} = require('../controllers/notificationController');
const {
  authenticateSupabaseToken,
} = require('../middleware/authMiddleware');

const router = express.Router();

// Push-token endpoints use the validated Supabase access token as the identity source.
router.post('/register-token', authenticateSupabaseToken, registerDeviceToken);
router.delete('/register-token', authenticateSupabaseToken, removeDeviceToken);

module.exports = router;
