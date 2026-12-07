const express = require('express');
const {
  register,
  login,
  getMe,
  forgotPassword,
  resetPassword,
  updateProfile,
  updatePassword,
  updatePreferences,
  uploadAvatar,
  removeAvatar,
  exportMyData,
  deleteAccount,
  updateShift,
  updateLocation,
} = require('../controllers/authController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');
const { loginLimiter, registerLimiter, passwordResetLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/forgot-password', passwordResetLimiter, forgotPassword);
router.put('/reset-password/:token', passwordResetLimiter, resetPassword);

router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.put('/password', protect, updatePassword);
router.put('/preferences', protect, updatePreferences);
router.post('/avatar', protect, upload.single('avatar'), uploadAvatar);
router.delete('/avatar', protect, removeAvatar);
router.get('/export', protect, exportMyData);
router.delete('/me', protect, deleteAccount);
router.put('/shift', protect, authorize('worker'), updateShift);
router.put('/location', protect, authorize('worker'), updateLocation);

module.exports = router;
