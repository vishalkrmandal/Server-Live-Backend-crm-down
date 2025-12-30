const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getSubAdminClients,
    createSubAdminRequest,
    getSubAdminConfig,
    getDashboardSummary
} = require('../../controllers/subadmin/subAdminController');

router.use(protect);

// subadmin routes
router.get('/clients', authorize('subadmin'), getSubAdminClients);
router.get('/dashboard-summary', authorize('subadmin'), getDashboardSummary);
router.post('/request', createSubAdminRequest);
router.get('/config', authorize('subadmin'), getSubAdminConfig);

module.exports = router;