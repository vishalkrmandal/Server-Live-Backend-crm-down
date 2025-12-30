const SubAdminConfiguration = require('../../models/subadmin/SubAdminConfiguration');
const User = require('../../models/User');
const Account = require('../../models/client/Account');
const crypto = require('crypto');

// @desc    Get all clients managed by this subadmin
// @route   GET /api/subadmin/clients
// @access  Private (SubAdmin)
exports.getSubAdminClients = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        // Get all clients managed by this subadmin
        const query = {
            managedBy: req.user.id,
            role: 'client'
        };

        const totalClients = await User.countDocuments(query);

        const clients = await User.find(query)
            .select('-password')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        // Get account details for each client
        const clientsWithAccounts = await Promise.all(
            clients.map(async (client) => {
                const accounts = await Account.find({ user: client._id });
                const totalBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
                const totalEquity = accounts.reduce((sum, acc) => sum + (acc.equity || 0), 0);

                return {
                    ...client.toObject(),
                    accountsCount: accounts.length,
                    totalBalance,
                    totalEquity
                };
            })
        );

        res.status(200).json({
            success: true,
            count: totalClients,
            data: clientsWithAccounts,
            pagination: {
                total: totalClients,
                page,
                pages: Math.ceil(totalClients / limit),
                limit
            }
        });
    } catch (error) {
        console.error('Get subadmin Clients error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch clients'
        });
    }
};

// @desc    Create subadmin request
// @route   POST /api/subadmin/request
// @access  Private (User)
exports.createSubAdminRequest = async (req, res) => {
    try {
        const existingConfig = await SubAdminConfiguration.findOne({
            userId: req.user.id
        });

        if (existingConfig) {
            if (existingConfig.status === 'active') {
                return res.status(400).json({
                    success: false,
                    message: 'You already have an active subadmin account'
                });
            }

            if (existingConfig.status === 'pending_approval') {
                return res.status(200).json({
                    success: true,
                    message: 'Your subadmin request is already pending approval',
                    data: existingConfig
                });
            }

            // Update inactive/rejected to pending
            existingConfig.status = 'pending_approval';
            existingConfig.rejectionReason = null;
            await existingConfig.save();

            return res.status(200).json({
                success: true,
                message: 'subadmin request resubmitted successfully',
                data: existingConfig
            });
        }

        // Create new request
        const subAdminConfig = await SubAdminConfiguration.create({
            userId: req.user.id,
            status: 'pending_approval'
        });

        res.status(201).json({
            success: true,
            message: 'subadmin request submitted successfully',
            data: subAdminConfig
        });
    } catch (error) {
        console.error('Create subadmin Request error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create subadmin request'
        });
    }
};

// @desc    Get subadmin configuration
// @route   GET /api/subadmin/config
// @access  Private (SubAdmin)
exports.getSubAdminConfig = async (req, res) => {
    try {
        const config = await SubAdminConfiguration.findOne({
            userId: req.user.id
        });

        if (!config) {
            return res.status(404).json({
                success: false,
                message: 'subadmin configuration not found'
            });
        }

        res.status(200).json({
            success: true,
            data: config
        });
    } catch (error) {
        console.error('Get subadmin Config error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch configuration'
        });
    }
};

// @desc    Get subadmin dashboard summary
// @route   GET /api/subadmin/dashboard-summary
// @access  Private (SubAdmin)
exports.getDashboardSummary = async (req, res) => {
    try {
        // Get total managed clients count
        const totalClients = await User.countDocuments({
            managedBy: req.user.id,
            role: 'client'
        });

        // Get all managed clients
        const managedClients = await User.find({
            managedBy: req.user.id,
            role: 'client'
        }).select('_id');

        const clientIds = managedClients.map(c => c._id);

        // Get total accounts
        const totalAccounts = await Account.countDocuments({
            user: { $in: clientIds }
        });

        // Get total balance and equity
        const accounts = await Account.find({
            user: { $in: clientIds }
        }).select('balance equity');

        const totalBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
        const totalEquity = accounts.reduce((sum, acc) => sum + (acc.equity || 0), 0);

        res.status(200).json({
            success: true,
            summary: {
                totalClients,
                totalAccounts,
                totalBalance,
                totalEquity
            }
        });
    } catch (error) {
        console.error('Get Dashboard Summary error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch dashboard summary'
        });
    }
};