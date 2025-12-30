// Backend/controllers/subadmin/subAdminIBController.js
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');
const User = require('../../models/User');
const crypto = require('crypto');

// @desc    Get all IB requests from managed clients
// @route   GET /api/subadmin/ib-requests
// @access  Private (subadmin)
exports.getAllManagedIBRequests = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;
        const status = req.query.status || 'pending_approval';

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.status(200).json({
                success: true,
                data: [],
                pagination: {
                    total: 0,
                    page,
                    pages: 0,
                    limit
                }
            });
        }

        // Build query for IB requests from managed clients only
        const query = {
            userId: { $in: managedClientIds },
            status
        };

        const totalRequests = await IBClientConfiguration.countDocuments(query);

        const requests = await IBClientConfiguration.find(query)
            .populate('userId', 'firstname lastname email')
            .populate('parent')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        console.log(`Sub-admin ${subAdminId} fetched ${requests.length} IB requests from ${managedClientIds.length} managed clients`);

        res.status(200).json({
            success: true,
            data: requests,
            pagination: {
                total: totalRequests,
                page,
                pages: Math.ceil(totalRequests / limit),
                limit
            }
        });
    } catch (error) {
        console.error('Get Managed IB Requests error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch IB requests'
        });
    }
};

// @desc    Approve IB request from managed client and generate referral code
// @route   PATCH /api/subadmin/ib-requests/:id/approve
// @access  Private (subadmin)
exports.approveManagedIBRequest = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { id } = req.params;

        const ibConfig = await IBClientConfiguration.findById(id)
            .populate('userId', 'firstname lastname email');

        if (!ibConfig) {
            return res.status(404).json({
                success: false,
                message: 'IB request not found'
            });
        }

        // Verify that this IB request is from a managed client
        const client = await User.findOne({
            _id: ibConfig.userId._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only approve IB requests from clients you manage.'
            });
        }

        if (ibConfig.status !== 'pending_approval') {
            return res.status(400).json({
                success: false,
                message: 'This request has already been processed'
            });
        }

        // Generate unique referral code upon approval
        let referralCode;
        let isUnique = false;
        let attempts = 0;
        const maxAttempts = 10;

        while (!isUnique && attempts < maxAttempts) {
            referralCode = crypto.randomBytes(3).toString('hex').toUpperCase();
            console.log('Generated referral code:', referralCode);

            const existingCode = await IBClientConfiguration.findOne({ referralCode });

            if (!existingCode) {
                isUnique = true;
            }
            attempts++;
        }

        if (!isUnique) {
            return res.status(500).json({
                success: false,
                message: 'Failed to generate unique referral code'
            });
        }

        // Update IB configuration with referral code and activate
        ibConfig.referralCode = referralCode;
        ibConfig.status = 'active';
        ibConfig.approvedBy = req.user._id;
        ibConfig.approvedAt = new Date();
        await ibConfig.save();

        console.log(`Sub-admin ${subAdminId} approved IB request with referral code: ${referralCode}`);

        res.status(200).json({
            success: true,
            message: 'IB request approved successfully',
            data: ibConfig
        });
    } catch (error) {
        console.error('Approve Managed IB Request error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to approve IB request'
        });
    }
};

// @desc    Reject IB request from managed client
// @route   PATCH /api/subadmin/ib-requests/:id/reject
// @access  Private (subadmin)
exports.rejectManagedIBRequest = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { id } = req.params;
        const { reason } = req.body;

        const ibConfig = await IBClientConfiguration.findById(id)
            .populate('userId', 'firstname lastname email');

        if (!ibConfig) {
            return res.status(404).json({
                success: false,
                message: 'IB request not found'
            });
        }

        // Verify that this IB request is from a managed client
        const client = await User.findOne({
            _id: ibConfig.userId._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only reject IB requests from clients you manage.'
            });
        }

        if (ibConfig.status !== 'pending_approval') {
            return res.status(400).json({
                success: false,
                message: 'This request has already been processed'
            });
        }

        ibConfig.status = 'rejected';
        ibConfig.rejectionReason = reason || 'No reason provided';
        ibConfig.approvedBy = req.user._id;
        ibConfig.approvedAt = new Date();
        await ibConfig.save();

        console.log(`Sub-admin ${subAdminId} rejected IB request: ${id}`);

        res.status(200).json({
            success: true,
            message: 'IB request rejected successfully',
            data: ibConfig
        });
    } catch (error) {
        console.error('Reject Managed IB Request error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to reject IB request'
        });
    }
};