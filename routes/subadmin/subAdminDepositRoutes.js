// Backend/routes/subadmin/subAdminDepositRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getDeposits,
    approveDeposit,
    rejectDeposit,
    exportDeposits
} = require('../../controllers/subadmin/subAdminDepositController');

router.use(protect);
router.use(authorize('subadmin'));

router.get('/', getDeposits);
router.post('/:id/approve', approveDeposit);
router.post('/:id/reject', rejectDeposit);
router.get('/export', exportDeposits);

module.exports = router;