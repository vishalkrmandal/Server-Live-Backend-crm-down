// Backend/routes/subadmin/subAdminClientRoutes.js
const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middlewares/auth');
const {
    getAllManagedClients,
    getManagedClientDetails,
    updateManagedClient,
    updateManagedClientPassword,
    getManagedClientPassword,
    suspendManagedClient,
    activateManagedClient,
    getManagedClientAccounts,
    exportManagedClientsToExcel,
    exportManagedClientsToPdf
} = require('../../controllers/subadmin/subAdminClientController');

// Protected routes - subadmin only
router.use(protect);
router.use(authorize('subadmin'));

// Get all managed clients
router.get('/', getAllManagedClients);

// Export routes
router.get('/export/excel', exportManagedClientsToExcel);
router.get('/export/pdf', exportManagedClientsToPdf);

// Get single client
router.get('/:id', getManagedClientDetails);

// Update client
router.put('/:id', updateManagedClient);

// Password management
router.put('/:id/update-password', updateManagedClientPassword);
router.get('/:id/password', getManagedClientPassword);

// Status management
router.put('/:id/suspend', suspendManagedClient);
router.put('/:id/activate', activateManagedClient);

// Get accounts for a specific managed client
router.get('/users/:userId/accounts', getManagedClientAccounts);

module.exports = router;