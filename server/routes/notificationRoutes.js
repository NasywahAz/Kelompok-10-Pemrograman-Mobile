const express = require('express');
const {
  registerDeviceToken,
  removeDeviceToken,
  notifyMessageRecipient,
} = require('../controllers/notificationController');
const {
  authenticateSupabaseToken,
} = require('../middleware/authMiddleware');

const router = express.Router();

// Push-token endpoints use the validated Supabase access token as the identity source.
router.post('/register-token', authenticateSupabaseToken, registerDeviceToken);
router.delete('/register-token', authenticateSupabaseToken, removeDeviceToken);
router.post('/message', authenticateSupabaseToken, notifyMessageRecipient);

module.exports = router;
