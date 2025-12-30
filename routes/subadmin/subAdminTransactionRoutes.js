// Backend/routes/subadmin/subAdminTransactionRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllManagedTransactions,
    getTransactionStats,
    getRecentTransactions
} = require('../../controllers/subadmin/subAdminTransactionController');

// All routes require authentication and subadmin role
router.use(protect);
router.use(authorize('subadmin'));

// Get all transactions for managed clients
router.get('/', getAllManagedTransactions);

// Get transaction statistics
router.get('/stats', getTransactionStats);

// Get recent transactions
router.get('/recent', getRecentTransactions);

module.exports = router;