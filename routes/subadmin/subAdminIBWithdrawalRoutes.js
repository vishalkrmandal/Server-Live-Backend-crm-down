// Backend/routes/subadmin/subAdminIBWithdrawalRoutes.js
const express = require('express');
const router = express.Router();
const {
    getAllWithdrawals,
    getWithdrawalDetails,
    approveWithdrawal,
    rejectWithdrawal,
    getWithdrawalStats
} = require('../../controllers/subadmin/subAdminIBWithdrawalController');
const { protect, authorize } = require('../../middlewares/auth');

// Apply authentication middleware to all routes
router.use(protect);
router.use(authorize('subadmin'));

// @route   GET /api/subadmin/ib-withdrawals
// @desc    Get all withdrawal requests for managed clients
// @access  Private (SubAdmin)
router.get('/', getAllWithdrawals);

// @route   GET /api/subadmin/ib-withdrawals/stats
// @desc    Get withdrawal statistics for managed clients
// @access  Private (SubAdmin)
router.get('/stats', getWithdrawalStats);

// @route   GET /api/subadmin/ib-withdrawals/:withdrawalId
// @desc    Get withdrawal details by ID (managed clients only)
// @access  Private (SubAdmin)
router.get('/:withdrawalId', getWithdrawalDetails);

// @route   PUT /api/subadmin/ib-withdrawals/:withdrawalId/approve
// @desc    Approve withdrawal request (managed clients only)
// @access  Private (SubAdmin)
router.put('/:withdrawalId/approve', approveWithdrawal);

// @route   PUT /api/subadmin/ib-withdrawals/:withdrawalId/reject
// @desc    Reject withdrawal request (managed clients only)
// @access  Private (SubAdmin)
router.put('/:withdrawalId/reject', rejectWithdrawal);

module.exports = router;