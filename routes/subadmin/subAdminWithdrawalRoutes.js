// Backend/routes/subadmin/subAdminWithdrawalRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllWithdrawals,
    approveWithdrawal,
    rejectWithdrawal
} = require('../../controllers/subadmin/subAdminWithdrawalController');

router.use(protect);
router.use(authorize('subadmin'));

router.get('/', getAllWithdrawals);
router.patch('/:id/approve', approveWithdrawal);
router.patch('/:id/reject', rejectWithdrawal);

module.exports = router;