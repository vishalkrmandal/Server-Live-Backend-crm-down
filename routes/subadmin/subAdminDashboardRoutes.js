const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getSubAdminDashboardStats,
    getSubAdminRevenueChartData,
    getSubAdminClientDistribution,
    getSubAdminRecentTransactions,
    getSubAdminDailyStats,
    getSubAdminTopClients
} = require('../../controllers/subadmin/subAdminDashboardController');

router.use(protect);
router.use(authorize('subadmin'));

router.get('/stats', getSubAdminDashboardStats);
router.get('/revenue-chart', getSubAdminRevenueChartData);
router.get('/client-distribution', getSubAdminClientDistribution);
router.get('/recent-transactions', getSubAdminRecentTransactions);
router.get('/daily-stats', getSubAdminDailyStats);
router.get('/top-clients', getSubAdminTopClients);

module.exports = router;