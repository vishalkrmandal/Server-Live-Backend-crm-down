const SubAdminConfiguration = require('../../models/subadmin/SubAdminConfiguration');
const User = require('../../models/User');
const crypto = require('crypto');

// @desc    Get all subadmins
// @route   GET /api/admin/subadmin
// @access  Private (Admin/SuperAdmin)
exports.getAllSubAdmins = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        const query = { role: 'subadmin' };
        const total = await User.countDocuments(query);

        const subAdmins = await User.find(query)
            .select('-password')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        // Get configuration details for each subadmin
        const subAdminsWithConfig = await Promise.all(
            subAdmins.map(async (subAdmin) => {
                const config = await SubAdminConfiguration.findOne({ userId: subAdmin._id });

                // Get managed clients count
                const managedClientsCount = await User.countDocuments({
                    managedBy: subAdmin._id,
                    role: 'client'
                });

                return {
                    ...subAdmin.toObject(),
                    config: config || null,
                    managedClientsCount
                };
            })
        );

        res.status(200).json({
            success: true,
            data: subAdminsWithConfig,
            pagination: {
                total,
                page,
                pages: Math.ceil(total / limit),
                limit
            }
        });
    } catch (error) {
        console.error('Get subadmins error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch subadmins'
        });
    }
};

// @desc    Create new subadmin by admin
// @route   POST /api/admin/subadmin/create
// @access  Private (Admin/SuperAdmin)
exports.createSubAdmin = async (req, res) => {
    try {
        const { firstname, lastname, email, password, country, phone, dateofbirth } = req.body;

        // Validation
        if (!firstname || !lastname || !email || !password || !country || !phone || !dateofbirth) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email: email.toLowerCase() });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'User with this email already exists'
            });
        }

        // Create subadmin user
        const subAdminUser = await User.create({
            firstname,
            lastname,
            email: email.toLowerCase(),
            password,
            country: {
                name: country[0] || country,
                state: country[1] || ''
            },
            phone,
            dateofbirth,
            role: 'subadmin',
            isEmailVerified: true,
            status: 'activated'
        });

        // Generate unique referral code
        let referralCode;
        let isUnique = false;
        let attempts = 0;

        while (!isUnique && attempts < 10) {
            referralCode = 'SA' + crypto.randomBytes(3).toString('hex').toUpperCase();
            const existing = await SubAdminConfiguration.findOne({ referralCode });
            if (!existing) isUnique = true;
            attempts++;
        }

        if (!isUnique) {
            await User.findByIdAndDelete(subAdminUser._id);
            return res.status(500).json({
                success: false,
                message: 'Failed to generate unique referral code'
            });
        }

        // Create subadmin configuration
        const subAdminConfig = await SubAdminConfiguration.create({
            userId: subAdminUser._id,
            referralCode,
            status: 'active',
            approvedBy: req.user.id,
            approvedAt: new Date()
        });

        res.status(201).json({
            success: true,
            message: 'subadmin created successfully',
            data: {
                user: {
                    ...subAdminUser.toObject(),
                    password: undefined
                },
                config: subAdminConfig
            }
        });
    } catch (error) {
        console.error('Create subadmin error:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Failed to create subadmin'
        });
    }
};

// @desc    Update subadmin status
// @route   PATCH /api/admin/subadmin/:id/status
// @access  Private (Admin/SuperAdmin)
exports.updateSubAdminStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!['activated', 'suspended'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid status'
            });
        }

        const subAdmin = await User.findById(id);

        if (!subAdmin || subAdmin.role !== 'subadmin') {
            return res.status(404).json({
                success: false,
                message: 'subadmin not found'
            });
        }

        subAdmin.status = status;
        await subAdmin.save();

        res.status(200).json({
            success: true,
            message: `subadmin ${status} successfully`,
            data: {
                ...subAdmin.toObject(),
                password: undefined
            }
        });
    } catch (error) {
        console.error('Update subadmin Status error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update status'
        });
    }
};

// @desc    Delete subadmin
// @route   DELETE /api/admin/subadmin/:id
// @access  Private (Admin/SuperAdmin)
exports.deleteSubAdmin = async (req, res) => {
    try {
        const { id } = req.params;

        const subAdmin = await User.findById(id);

        if (!subAdmin || subAdmin.role !== 'subadmin') {
            return res.status(404).json({
                success: false,
                message: 'subadmin not found'
            });
        }

        const managedClientsCount = await User.countDocuments({
            managedBy: id,
            role: 'client'
        });

        if (managedClientsCount > 0) {
            return res.status(400).json({
                success: false,
                message: `Cannot delete subadmin with ${managedClientsCount} managed clients`
            });
        }

        await SubAdminConfiguration.findOneAndDelete({ userId: id });
        await User.findByIdAndDelete(id);

        res.status(200).json({
            success: true,
            message: 'subadmin deleted successfully'
        });
    } catch (error) {
        console.error('Delete subadmin error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to delete subadmin'
        });
    }
};

// @desc    Get all subadmin requests
// @route   GET /api/admin/subadmin/requests
// @access  Private (Admin/SuperAdmin)
exports.getAllSubAdminRequests = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;
        const status = req.query.status || 'pending_approval';

        const query = { status };
        const total = await SubAdminConfiguration.countDocuments(query);

        const requests = await SubAdminConfiguration.find(query)
            .populate('userId', 'firstname lastname email')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        res.status(200).json({
            success: true,
            data: requests,
            pagination: {
                total,
                page,
                pages: Math.ceil(total / limit),
                limit
            }
        });
    } catch (error) {
        console.error('Get subadmin Requests error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch requests'
        });
    }
};

// @desc    Approve subadmin request
// @route   PATCH /api/admin/subadmin/requests/:id/approve
// @access  Private (Admin/SuperAdmin)
exports.approveSubAdminRequest = async (req, res) => {
    try {
        const { id } = req.params;

        const config = await SubAdminConfiguration.findById(id)
            .populate('userId', 'firstname lastname email');

        if (!config) {
            return res.status(404).json({
                success: false,
                message: 'Request not found'
            });
        }

        if (config.status !== 'pending_approval') {
            return res.status(400).json({
                success: false,
                message: 'Request already processed'
            });
        }

        // Generate referral code
        let referralCode;
        let isUnique = false;
        let attempts = 0;

        while (!isUnique && attempts < 10) {
            referralCode = 'SA' + crypto.randomBytes(3).toString('hex').toUpperCase();
            const existing = await SubAdminConfiguration.findOne({ referralCode });
            if (!existing) isUnique = true;
            attempts++;
        }

        if (!isUnique) {
            return res.status(500).json({
                success: false,
                message: 'Failed to generate referral code'
            });
        }

        // Update user role
        await User.findByIdAndUpdate(config.userId._id, { role: 'subadmin' });

        // Activate configuration
        config.referralCode = referralCode;
        config.status = 'active';
        config.approvedBy = req.user.id;
        config.approvedAt = new Date();
        await config.save();

        res.status(200).json({
            success: true,
            message: 'Request approved successfully',
            data: config
        });
    } catch (error) {
        console.error('Approve Request error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to approve request'
        });
    }
};

// @desc    Reject subadmin request
// @route   PATCH /api/admin/subadmin/requests/:id/reject
// @access  Private (Admin/SuperAdmin)
exports.rejectSubAdminRequest = async (req, res) => {
    try {
        const { id } = req.params;
        const { reason } = req.body;

        const config = await SubAdminConfiguration.findById(id);

        if (!config) {
            return res.status(404).json({
                success: false,
                message: 'Request not found'
            });
        }

        if (config.status !== 'pending_approval') {
            return res.status(400).json({
                success: false,
                message: 'Request already processed'
            });
        }

        config.status = 'rejected';
        config.rejectionReason = reason || 'No reason provided';
        config.approvedBy = req.user.id;
        config.approvedAt = new Date();
        await config.save();

        res.status(200).json({
            success: true,
            message: 'Request rejected successfully',
            data: config
        });
    } catch (error) {
        console.error('Reject Request error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to reject request'
        });
    }
};