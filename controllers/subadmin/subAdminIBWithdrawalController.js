// Backend/controllers/subadmin/subAdminIBWithdrawalController.js
const IBWithdrawal = require('../../models/IBWithdrawal');
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');
const User = require('../../models/User');
const mongoose = require('mongoose');

// @desc    Get all withdrawal requests for managed clients
// @route   GET /api/subadmin/ib-withdrawals
// @access  Private (SubAdmin)
exports.getAllWithdrawals = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { status, page = 1, limit = 10 } = req.query;

        console.log(`Sub-admin ${subAdminId} fetching IB withdrawals`);

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.status(200).json({
                success: true,
                withdrawals: [],
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total: 0,
                    pages: 0
                }
            });
        }

        // Build query - filter by managed clients
        const query = {
            userId: { $in: managedClientIds }
        };

        if (status && status !== 'all') {
            query.status = status;
        }

        const withdrawals = await IBWithdrawal.find(query)
            .populate('userId', 'firstname lastname email country')
            .populate('ibConfigurationId', 'IBbalance referralCode level')
            .sort({ createdAt: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .lean();

        const total = await IBWithdrawal.countDocuments(query);

        console.log(`Sub-admin ${subAdminId} fetched ${withdrawals.length} IB withdrawals from ${managedClientIds.length} managed clients`);

        res.status(200).json({
            success: true,
            withdrawals,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });

    } catch (error) {
        console.error('Sub-admin Get All Withdrawals error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawal requests.'
        });
    }
};

// @desc    Get withdrawal details by ID (only managed clients)
// @route   GET /api/subadmin/ib-withdrawals/:withdrawalId
// @access  Private (SubAdmin)
exports.getWithdrawalDetails = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { withdrawalId } = req.params;

        const withdrawal = await IBWithdrawal.findById(withdrawalId)
            .populate('userId', 'firstname lastname email country phone')
            .populate('ibConfigurationId', 'IBbalance referralCode level')
            .populate('approvedBy', 'firstname lastname email')
            .lean();

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found.'
            });
        }

        // Verify that this withdrawal belongs to a managed client
        const client = await User.findOne({
            _id: withdrawal.userId._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only view withdrawals from clients you manage.'
            });
        }

        res.status(200).json({
            success: true,
            withdrawal
        });

    } catch (error) {
        console.error('Sub-admin Get Withdrawal Details error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawal details.'
        });
    }
};

// @desc    Approve withdrawal request (only managed clients)
// @route   PUT /api/subadmin/ib-withdrawals/:withdrawalId/approve
// @access  Private (SubAdmin)
exports.approveWithdrawal = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { withdrawalId } = req.params;
        const { adminNotes, transactionId } = req.body;

        // Validate ObjectId format
        if (!mongoose.Types.ObjectId.isValid(withdrawalId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid withdrawal ID format.'
            });
        }

        const withdrawal = await IBWithdrawal.findById(withdrawalId)
            .populate('ibConfigurationId')
            .populate('userId');

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found.'
            });
        }

        // Verify that this withdrawal belongs to a managed client
        const client = await User.findOne({
            _id: withdrawal.userId._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only approve withdrawals from clients you manage.'
            });
        }

        if (withdrawal.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending withdrawals can be approved.'
            });
        }

        // Check if IB has sufficient balance
        const ibConfig = withdrawal.ibConfigurationId;
        if (!ibConfig) {
            return res.status(400).json({
                success: false,
                message: 'IB configuration not found.'
            });
        }

        if (withdrawal.amount > ibConfig.IBbalance) {
            return res.status(400).json({
                success: false,
                message: `Insufficient IB balance. Available: ${ibConfig.IBbalance.toFixed(2)}, Requested: ${withdrawal.amount.toFixed(2)}`
            });
        }

        // Update withdrawal status first (this locks the record)
        const updatedWithdrawal = await IBWithdrawal.findByIdAndUpdate(
            withdrawalId,
            {
                status: 'approved',
                approvedBy: subAdminId,
                approvedAt: new Date(),
                adminNotes: adminNotes || '',
                transactionId: transactionId || '',
                processedAt: new Date()
            },
            { new: true }
        );

        if (!updatedWithdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Failed to update withdrawal status.'
            });
        }

        // Now deduct the amount from IB balance
        const updatedIBConfig = await IBClientConfiguration.findByIdAndUpdate(
            ibConfig._id,
            { $inc: { IBbalance: -withdrawal.amount } },
            { new: true }
        );

        if (!updatedIBConfig) {
            // Rollback withdrawal status if balance update fails
            await IBWithdrawal.findByIdAndUpdate(
                withdrawalId,
                { status: 'pending' }
            );

            return res.status(500).json({
                success: false,
                message: 'Failed to update IB balance. Withdrawal reverted to pending.'
            });
        }

        // Populate the response data
        const finalWithdrawal = await IBWithdrawal.findById(withdrawalId)
            .populate('userId', 'firstname lastname email')
            .populate('approvedBy', 'firstname lastname');

        console.log(`Sub-admin ${subAdminId} approved IB withdrawal ${withdrawalId}`);

        res.status(200).json({
            success: true,
            message: 'Withdrawal approved successfully',
            withdrawal: finalWithdrawal,
            updatedBalance: updatedIBConfig.IBbalance
        });

    } catch (error) {
        console.error('Sub-admin Approve Withdrawal error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while approving the withdrawal.'
        });
    }
};

// @desc    Reject withdrawal request (only managed clients)
// @route   PUT /api/subadmin/ib-withdrawals/:withdrawalId/reject
// @access  Private (SubAdmin)
exports.rejectWithdrawal = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { withdrawalId } = req.params;
        const { rejectedReason, adminNotes } = req.body;

        if (!rejectedReason) {
            return res.status(400).json({
                success: false,
                message: 'Rejection reason is required.'
            });
        }

        const withdrawal = await IBWithdrawal.findById(withdrawalId)
            .populate('userId');

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found.'
            });
        }

        // Verify that this withdrawal belongs to a managed client
        const client = await User.findOne({
            _id: withdrawal.userId._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only reject withdrawals from clients you manage.'
            });
        }

        if (withdrawal.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: 'Only pending withdrawals can be rejected.'
            });
        }

        // Update withdrawal status
        const updatedWithdrawal = await IBWithdrawal.findByIdAndUpdate(
            withdrawalId,
            {
                status: 'rejected',
                rejectedReason,
                adminNotes: adminNotes || '',
                approvedBy: subAdminId,
                processedAt: new Date()
            },
            { new: true }
        ).populate('userId', 'firstname lastname email')
            .populate('approvedBy', 'firstname lastname');

        console.log(`Sub-admin ${subAdminId} rejected IB withdrawal ${withdrawalId}`);

        res.status(200).json({
            success: true,
            message: 'Withdrawal rejected successfully',
            withdrawal: updatedWithdrawal
        });

    } catch (error) {
        console.error('Sub-admin Reject Withdrawal error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while rejecting the withdrawal.'
        });
    }
};

// @desc    Get withdrawal statistics for managed clients
// @route   GET /api/subadmin/ib-withdrawals/stats
// @access  Private (SubAdmin)
exports.getWithdrawalStats = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.status(200).json({
                success: true,
                stats: {
                    totalRequests: 0,
                    totalAmount: 0,
                    byStatus: {}
                }
            });
        }

        // Get stats for managed clients only
        const stats = await IBWithdrawal.aggregate([
            {
                $match: {
                    userId: { $in: managedClientIds }
                }
            },
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 },
                    totalAmount: { $sum: '$amount' }
                }
            }
        ]);

        const totalRequests = await IBWithdrawal.countDocuments({
            userId: { $in: managedClientIds }
        });

        const totalAmount = await IBWithdrawal.aggregate([
            {
                $match: {
                    userId: { $in: managedClientIds }
                }
            },
            {
                $group: {
                    _id: null,
                    total: { $sum: '$amount' }
                }
            }
        ]);

        const formattedStats = {
            totalRequests,
            totalAmount: totalAmount.length > 0 ? totalAmount[0].total : 0,
            byStatus: {}
        };

        stats.forEach(stat => {
            formattedStats.byStatus[stat._id] = {
                count: stat.count,
                amount: stat.totalAmount
            };
        });

        console.log(`Sub-admin ${subAdminId} fetched IB withdrawal stats`);

        res.status(200).json({
            success: true,
            stats: formattedStats
        });

    } catch (error) {
        console.error('Sub-admin Get Withdrawal Stats error:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while fetching withdrawal statistics.'
        });
    }
};