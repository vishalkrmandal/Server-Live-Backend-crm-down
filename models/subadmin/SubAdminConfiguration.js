const mongoose = require('mongoose');

const SubAdminConfigurationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true
    },
    referralCode: {
        type: String,
        unique: true,
        sparse: true
    },
    status: {
        type: String,
        enum: ['inactive', 'pending_approval', 'active', 'rejected'],
        default: 'inactive'
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    approvedAt: {
        type: Date,
        default: null
    },
    rejectionReason: {
        type: String,
        default: null
    },
    totalManagedClients: {
        type: Number,
        default: 0
    },
    lastActiveAt: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true
});

// Indexes for better performance
SubAdminConfigurationSchema.index({ status: 1 });


// Virtual for checking if active
SubAdminConfigurationSchema.virtual('isActive').get(function () {
    return this.status === 'active';
});

// Method to activate subadmin
SubAdminConfigurationSchema.methods.activate = async function (adminId, referralCode) {
    this.status = 'active';
    this.referralCode = referralCode;
    this.approvedBy = adminId;
    this.approvedAt = new Date();
    this.rejectionReason = null;
    return await this.save();
};

// Method to reject subadmin
SubAdminConfigurationSchema.methods.reject = async function (adminId, reason) {
    this.status = 'rejected';
    this.rejectionReason = reason;
    this.approvedBy = adminId;
    this.approvedAt = new Date();
    return await this.save();
};

// Static method to find active by referral code
SubAdminConfigurationSchema.statics.findActiveByReferralCode = function (referralCode) {
    return this.findOne({
        referralCode,
        status: 'active'
    }).populate('userId');
};

SubAdminConfigurationSchema.set('toJSON', { virtuals: true });
SubAdminConfigurationSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('SubAdminConfiguration', SubAdminConfigurationSchema);