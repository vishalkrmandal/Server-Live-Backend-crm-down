// backend/models/TempUser.js
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const TempUserSchema = new mongoose.Schema({
    firstname: {
        type: String,
        required: [true, 'First name is required']
    },
    lastname: {
        type: String,
        required: [true, 'Last name is required']
    },
    email: {
        type: String,
        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
        trim: true,
        match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please provide a valid email']
    },
    uplineEmail: {
        type: String,
        required: [true, 'Upline email is required'],
        lowercase: true,
        trim: true,
        match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please provide a valid upline email']
    },
    mt5Accounts: [{
        type: String,
        required: true,
        validate: {
            validator: function (v) {
                return /^[0-9]+$/.test(v);
            },
            message: 'MT5 account must contain only numbers'
        }
    }],
    role: {
        type: String,
        enum: ['client', 'admin', 'superadmin', 'agent'],
        default: 'client'
    },
    password: {
        type: String,
        required: [true, 'Password is required'],
        minlength: 8,
        select: false
    },
    country: {
        name: {
            type: String,
            required: [true, 'Country is required']
        },
        state: {
            type: String
        }
    },
    phone: {
        type: String,
        required: [true, 'Phone number is required']
    },
    dateofbirth: {
        type: Date,
        required: [true, 'Date of birth is required']
    },
    isEmailVerified: {
        type: Boolean,
        default: false
    },
    status: {
        type: String,
        enum: ['pending', 'verified', 'rejected'],
        default: 'pending'
    },
    referredBy: {
        type: String,
        default: null
    },
    emailVerificationToken: String,
    emailVerificationExpires: Date,
    passwordResetToken: String,
    passwordResetExpires: Date,
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    },
    // Expiry for temporary users (auto-delete after 30 days if not verified)
    expiresAt: {
        type: Date,
        default: () => new Date(+new Date() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
        index: { expires: 0 } // TTL index for automatic deletion
    }
});

// Pre-save middleware to hash password
TempUserSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();

    try {
        const salt = await bcrypt.genSalt(12);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// Update the updatedAt timestamp before saving
TempUserSchema.pre('save', function (next) {
    this.updatedAt = Date.now();
    next();
});

// Validate MT5 accounts are unique within the user's account list
TempUserSchema.pre('save', function (next) {
    if (this.mt5Accounts && this.mt5Accounts.length > 0) {
        const uniqueAccounts = [...new Set(this.mt5Accounts)];
        if (uniqueAccounts.length !== this.mt5Accounts.length) {
            const error = new Error('Duplicate MT5 accounts are not allowed');
            error.name = 'ValidationError';
            return next(error);
        }
    }
    next();
});

// Validate MT5 accounts are globally unique across all temp users
TempUserSchema.pre('save', async function (next) {
    if (this.mt5Accounts && this.mt5Accounts.length > 0) {
        try {
            // Check in TempUser collection only
            const tempUserWithAccount = await this.constructor.findOne({
                _id: { $ne: this._id },
                mt5Accounts: { $in: this.mt5Accounts }
            });

            if (tempUserWithAccount) {
                const duplicateAccount = this.mt5Accounts.find(acc =>
                    tempUserWithAccount.mt5Accounts.includes(acc)
                );
                const error = new Error(`MT5 account ${duplicateAccount} is already registered by another user`);
                error.name = 'ValidationError';
                return next(error);
            }

            next();
        } catch (error) {
            next(error);
        }
    } else {
        next();
    }
});

// Method to check if password is correct
TempUserSchema.methods.isPasswordCorrect = async function (candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

// Method to generate email verification token
TempUserSchema.methods.generateEmailVerificationToken = function () {
    const verificationToken = crypto.randomBytes(32).toString('hex');

    this.emailVerificationToken = crypto
        .createHash('sha256')
        .update(verificationToken)
        .digest('hex');

    this.emailVerificationExpires = Date.now() + 24 * 60 * 60 * 1000; // 24 hours

    return verificationToken;
};

// Method to generate password reset token
TempUserSchema.methods.generatePasswordResetToken = function () {
    const resetToken = crypto.randomBytes(32).toString('hex');

    this.passwordResetToken = crypto
        .createHash('sha256')
        .update(resetToken)
        .digest('hex');
    this.passwordResetExpires = Date.now() + 10 * 60 * 1000; // 10 minutes

    return resetToken;
};

const TempUser = mongoose.model('TempUser', TempUserSchema);

module.exports = TempUser;