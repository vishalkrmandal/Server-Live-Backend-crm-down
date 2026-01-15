// backend/routes/authRoutes.js - Updated with TempUser routes
const express = require('express');
const router = express.Router();
const {
    newSignup,
    // adminSignup,
    // agentSignup,
    // login,
    // verifyEmail,
    // forgotPassword,
    // resetPassword,
    // impersonateClient,
    // checkVerificationStatus,
    // resendVerificationEmail,
    // checkUserRole,
    // logout,
    // getTempUsers,
    // approveTempUser,
    // rejectTempUser
} = require('../controllers/temp/tempAuthController');

// const { protect, authorize } = require('../middlewares/authMiddleware');

// Public routes
router.post('/new-signup', newSignup);
// router.post('/login', login);
// router.get('/verify-email/:token', verifyEmail);
// router.post('/forgot-password', forgotPassword);
// router.post('/reset-password', resetPassword);
// router.post('/check-verification-status', checkVerificationStatus);
// router.post('/resend-verification', resendVerificationEmail);
// router.post('/check-role', checkUserRole);

// Protected routes
// router.post('/logout', protect, logout);

// Admin routes for creating admin/agent users
// router.post('/admin/signup', protect, authorize('superadmin'), adminSignup);
// router.post('/agent/signup', protect, authorize('admin', 'superadmin'), agentSignup);

// Admin impersonation
// router.post('/admin/impersonate/:clientId', protect, authorize('admin', 'superadmin'), impersonateClient);

// Temp user management routes (admin only)
// router.get('/admin/temp-users', protect, authorize('admin', 'superadmin'), getTempUsers);
// router.post('/admin/approve-temp-user/:tempUserId', protect, authorize('admin', 'superadmin'), approveTempUser);
// router.post('/admin/reject-temp-user/:tempUserId', protect, authorize('admin', 'superadmin'), rejectTempUser);

module.exports = router;