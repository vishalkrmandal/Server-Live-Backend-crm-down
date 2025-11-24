// backend/models/client/IBClientConfiguration.js
const mongoose = require('mongoose');

const IBClientConfigurationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true
    },
    referralCode: {
        type: String,
        default: null,
        // unique: true,
        // sparse: true // Allows null values while maintaining uniqueness for non-null values
    },
    referredBy: {
        type: String,
        default: null
    },
    IBbalance: {
        type: Number,
        default: 0
    },
    status: {
        type: String,
        enum: ['inactive', 'pending_approval', 'active', 'rejected'],
        default: 'inactive' // Default for users who haven't requested IB status yet
    },
    rejectionReason: { // Add this field
        type: String,
        default: null
    },
    approvedBy: { // Add this field
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    approvedAt: { // Add this field
        type: Date,
        default: null
    },
    level: {
        type: Number,
        default: 0
    },
    parent: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'IBClientConfiguration',
        default: null
    }
}, {
    timestamps: true // Automatically adds createdAt and updatedAt
});

// Add indexes for better performance
IBClientConfigurationSchema.index({ parent: 1 });
IBClientConfigurationSchema.index({ status: 1 });
IBClientConfigurationSchema.index({ level: 1 });

const IBClientConfiguration = mongoose.model('IBClientConfiguration', IBClientConfigurationSchema);

module.exports = IBClientConfiguration;