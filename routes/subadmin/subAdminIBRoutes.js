// Backend/routes/subadmin/subAdminIBRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllManagedIBRequests,
    approveManagedIBRequest,
    rejectManagedIBRequest
} = require('../../controllers/subadmin/subAdminIBController');

// Protected routes - subadmin only
router.use(protect);
router.use(authorize('subadmin'));

// Get all IB requests from managed clients
router.get('/', getAllManagedIBRequests);

// Approve IB request
router.patch('/:id/approve', approveManagedIBRequest);

// Reject IB request
router.patch('/:id/reject', rejectManagedIBRequest);

module.exports = router;