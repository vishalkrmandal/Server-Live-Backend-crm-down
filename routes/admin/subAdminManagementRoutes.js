const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllSubAdminRequests,
    approveSubAdminRequest,
    rejectSubAdminRequest,
    getAllSubAdmins,
    createSubAdmin,
    updateSubAdminStatus,
    deleteSubAdmin
} = require('../../controllers/admin/subAdminManagementController');

router.use(protect);
router.use(authorize('admin', 'superadmin'));

// subadmin request management
router.get('/requests', getAllSubAdminRequests);
router.patch('/requests/:id/approve', approveSubAdminRequest);
router.patch('/requests/:id/reject', rejectSubAdminRequest);

// subadmin management
router.get('/', getAllSubAdmins);
router.post('/create', createSubAdmin);
router.patch('/:id/status', updateSubAdminStatus);
router.delete('/:id', deleteSubAdmin);

module.exports = router;