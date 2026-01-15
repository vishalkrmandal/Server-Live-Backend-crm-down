// backend/controllers/authController.js - Updated with TempUser support
const crypto = require('crypto');
// const User = require('../../models/User');
const TempUser = require('../../models/TempUser');
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../../services/emailService');
const jwt = require('jsonwebtoken');
const config = require('../../config/config');

// Generate JWT token
const generateToken = (id) => {
    return jwt.sign({ id }, config.JWT_SECRET, {
        expiresIn: config.JWT_EXPIRE
    });
};

// @desc    Register a new admin user (superadmin only)
// @route   POST /api/auth/admin/signup
// @access  Private (superadmin)
// exports.adminSignup = async (req, res, next) => {
//     try {
//         const { firstname, lastname, email, password, country, phone, dateofbirth } = req.body;

//         // Ensure role is set to admin
//         const role = 'admin';

//         // Check if user already exists
//         const existingUser = await User.findOne({ email });
//         if (existingUser) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'User with this email already exists'
//             });
//         }

//         // Create new admin user
//         const user = new User({
//             firstname,
//             lastname,
//             email,
//             password,
//             country: {
//                 name: country[0],
//                 state: country[1] || ''
//             },
//             phone,
//             dateofbirth: new Date(dateofbirth),
//             role
//         });

//         // Generate verification token
//         const verificationToken = user.generateEmailVerificationToken();

//         // Send verification email
//         await sendVerificationEmail(user, verificationToken);
//         await user.save();

//         res.status(201).json({
//             success: true,
//             message: 'Admin registration successful! Please check your email to verify your account.'
//         });
//     } catch (error) {
//         console.error('Admin signup error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during admin registration.'
//         });
//     }
// };

// @desc    Register a new agent user (admin, superadmin)
// @route   POST /api/auth/agent/signup
// @access  Private (admin, superadmin)
// exports.agentSignup = async (req, res, next) => {
//     try {
//         const { firstname, lastname, email, password, country, phone, dateofbirth } = req.body;

//         // Ensure role is set to agent
//         const role = 'agent';

//         // Check if user already exists
//         const existingUser = await User.findOne({ email });
//         if (existingUser) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'User with this email already exists'
//             });
//         }

//         // Create new agent user
//         const user = await User.create({
//             firstname,
//             lastname,
//             email,
//             password,
//             country: {
//                 name: country[0],
//                 state: country[1] || ''
//             },
//             phone,
//             dateofbirth: new Date(dateofbirth),
//             role
//         });

//         // Generate verification token
//         const verificationToken = user.generateEmailVerificationToken();
//         await user.save();

//         // Send verification email
//         await sendVerificationEmail(user, verificationToken);

//         res.status(201).json({
//             success: true,
//             message: 'Agent registration successful! Please check your email to verify your account.'
//         });
//     } catch (error) {
//         console.error('Agent signup error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during agent registration.'
//         });
//     }
// };

// @desc    Register a new temporary user (client signup)
// @route   POST /api/auth/signup
// @access  Public
exports.newSignup = async (req, res, next) => {
    try {
        const {
            firstname,
            lastname,
            email,
            uplineEmail,
            mt5Accounts,
            password,
            country,
            phone,
            dateofbirth,
            referralCode
        } = req.body;

        console.log('Signup request:', { ...req.body, password: '[HIDDEN]' });

        // Validate required fields
        if (!uplineEmail) {
            return res.status(400).json({
                success: false,
                message: 'Upline email is required'
            });
        }

        if (!mt5Accounts || !Array.isArray(mt5Accounts) || mt5Accounts.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'At least one MT5 account is required'
            });
        }

        // Check if user already exists in User collection
        const existingUser = await TempUser.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'User with this email already exists'
            });
        }

        // Check if temp user already exists
        const existingTempUser = await TempUser.findOne({ email });
        if (existingTempUser) {
            // If temp user exists but not verified, allow resending verification
            if (!existingTempUser.isEmailVerified) {
                // Generate new verification token
                // const verificationToken = existingTempUser.generateEmailVerificationToken();
                await existingTempUser.save();

                // Send verification email
                // await sendVerificationEmail(existingTempUser, verificationToken);

                return res.status(200).json({
                    success: true,
                    message: 'A verification email has been resent to your email address.'
                });
            } else {
                return res.status(400).json({
                    success: false,
                    message: 'User with this email is already registered and awaiting approval'
                });
            }
        }

        // Validate upline email exists in User collection
        // const uplineUser = await User.findOne({ email: uplineEmail });
        // if (!uplineUser) {
        //     return res.status(400).json({
        //         success: false,
        //         message: 'Upline email does not exist in our system'
        //     });
        // }

        // Validate referral code if provided
        let validReferral = null;
        let referringIBConfig = null;

        if (referralCode) {
            const ibConfiguration = await IBClientConfiguration.findOne({
                referralCode,
                status: 'active'
            });

            if (!ibConfiguration) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid or inactive referral code'
                });
            }

            validReferral = referralCode;
            referringIBConfig = ibConfiguration;
        }

        // Filter and validate MT5 accounts
        const validMt5Accounts = mt5Accounts.filter(acc => {
            return acc && acc.trim() !== '' && /^[0-9]+$/.test(acc.trim());
        });

        if (validMt5Accounts.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please provide valid MT5 account numbers'
            });
        }

        // Check for duplicates within the provided accounts
        const uniqueMt5Accounts = [...new Set(validMt5Accounts)];
        if (uniqueMt5Accounts.length !== validMt5Accounts.length) {
            return res.status(400).json({
                success: false,
                message: 'Duplicate MT5 account numbers are not allowed'
            });
        }

        // Check if any MT5 account already exists in TempUser collection
        const existingTempUserWithMT5 = await TempUser.findOne({
            mt5Accounts: { $in: uniqueMt5Accounts }
        });

        if (existingTempUserWithMT5) {
            const duplicateAccount = uniqueMt5Accounts.find(acc =>
                existingTempUserWithMT5.mt5Accounts.includes(acc)
            );
            return res.status(400).json({
                success: false,
                message: `MT5 account ${duplicateAccount} is already registered. Please use a different account number.`
            });
        }

        // Create new temporary user
        const tempUser = new TempUser({
            firstname,
            lastname,
            email,
            uplineEmail,
            mt5Accounts: uniqueMt5Accounts,
            password,
            country: {
                name: country[0],
                state: country[1] || ''
            },
            phone,
            dateofbirth: new Date(dateofbirth),
            role: 'client',
            referredBy: validReferral,
            status: 'pending'
        });

        // Generate verification token
        // const verificationToken = tempUser.generateEmailVerificationToken();

        // Send verification email
        // await sendVerificationEmail(tempUser, verificationToken);
        await tempUser.save();

        console.log("TempUser created:", {
            id: tempUser._id,
            email: tempUser.email,
            uplineEmail: tempUser.uplineEmail,
            mt5Accounts: tempUser.mt5Accounts,
            referral: validReferral
        });

        res.status(201).json({
            success: true,
            message: 'Registration successful!',
            data: {
                hasReferral: !!validReferral,
                referralCode: validReferral,
                tempUserId: tempUser._id
            }
        });
    } catch (error) {
        console.error('Signup error:', error);

        // Handle duplicate key error
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: 'User with this email already exists'
            });
        }

        res.status(500).json({
            success: false,
            message: 'An error occurred during registration.'
        });
    }
};

// @desc    Verify email for TempUser
// @route   GET /api/auth/verify-email/:token
// @access  Public
// exports.verifyEmail = async (req, res, next) => {
//     try {
//         // Get hashed token
//         const hashedToken = crypto
//             .createHash('sha256')
//             .update(req.params.token)
//             .digest('hex');

//         // Try to find in TempUser first
//         let tempUser = await TempUser.findOne({
//             emailVerificationToken: hashedToken,
//             emailVerificationExpires: { $gt: Date.now() }
//         });

//         if (tempUser) {
//             // Mark email as verified
//             tempUser.isEmailVerified = true;
//             tempUser.status = 'verified';
//             tempUser.emailVerificationToken = undefined;
//             tempUser.emailVerificationExpires = undefined;
//             await tempUser.save();

//             // Redirect to login page with success message
//             return res.redirect(`${config.CLIENT_URL}/?verified=true&temp=true`);
//         }

//         // If not found in TempUser, try User collection (for admin/agent)
//         const user = await User.findOne({
//             emailVerificationToken: hashedToken,
//             emailVerificationExpires: { $gt: Date.now() }
//         });

//         if (!user) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Invalid or expired verification token'
//             });
//         }

//         // Activate account
//         user.isEmailVerified = true;
//         user.emailVerificationToken = undefined;
//         user.emailVerificationExpires = undefined;
//         await user.save();

//         // Redirect to login page with success message
//         res.redirect(`${config.CLIENT_URL}/?verified=true`);
//     } catch (error) {
//         console.error('Email verification error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during email verification.'
//         });
//     }
// };

// @desc    Login user with role-based validation
// @route   POST /api/auth/login
// @access  Public
// exports.login = async (req, res, next) => {
//     try {
//         const { email, password, loginType } = req.body;

//         // Validate email & password
//         if (!email || !password) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Please provide email and password'
//             });
//         }

//         // Check for user in TempUser collection first
//         const tempUser = await TempUser.findOne({ email }).select('+password');
//         if (tempUser) {
//             if (!tempUser.isEmailVerified) {
//                 return res.status(401).json({
//                     success: false,
//                     message: 'Please verify your email before logging in'
//                 });
//             }

//             return res.status(403).json({
//                 success: false,
//                 message: 'Your account is pending approval. Please wait for admin verification.',
//                 status: tempUser.status
//             });
//         }

//         // Check for user in User collection
//         const user = await User.findOne({ email }).select('+password');
//         if (!user) {
//             return res.status(401).json({
//                 success: false,
//                 message: 'Invalid credentials'
//             });
//         }

//         // Check if email is verified
//         if (!user.isEmailVerified) {
//             return res.status(401).json({
//                 success: false,
//                 message: 'Please verify your email before logging in'
//             });
//         }

//         // Check if password matches
//         const isMatch = await user.isPasswordCorrect(password);
//         if (!isMatch) {
//             return res.status(401).json({
//                 success: false,
//                 message: 'Invalid credentials'
//             });
//         }

//         // Role-based login validation
//         if (loginType) {
//             if (user.role !== loginType) {
//                 const suggestedPath = user.role === 'client' ? '/login' : `/login/${user.role}`;
//                 return res.status(403).json({
//                     success: false,
//                     message: `Access denied. This login interface is for ${loginType}s only. Your account role is ${user.role}.`,
//                     userRole: user.role,
//                     expectedRole: loginType,
//                     suggestedLoginPath: suggestedPath
//                 });
//             }
//         } else {
//             // If no loginType provided, default to client validation
//             if (user.role !== 'client') {
//                 const suggestedPath = `/login/${user.role}`;
//                 return res.status(403).json({
//                     success: false,
//                     message: `This is the client login interface. Your account role is ${user.role}. Please use the correct login interface.`,
//                     userRole: user.role,
//                     expectedRole: 'client',
//                     suggestedLoginPath: suggestedPath
//                 });
//             }
//         }

//         // Create token
//         const token = generateToken(user._id);

//         // Log successful login attempt
//         console.log(`Successful login - User: ${user.email}, Role: ${user.role}, LoginType: ${loginType || 'client'}, IP: ${req.ip}`);

//         res.status(200).json({
//             success: true,
//             token,
//             user: {
//                 id: user._id,
//                 firstname: user.firstname,
//                 lastname: user.lastname,
//                 email: user.email,
//                 role: user.role,
//                 isEmailVerified: user.isEmailVerified
//             }
//         });
//     } catch (error) {
//         console.error('Login error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during login.'
//         });
//     }
// };

// @desc    Forgot password
// @route   POST /api/auth/forgot-password
// @access  Public
// exports.forgotPassword = async (req, res, next) => {
//     try {
//         const { email } = req.body;

//         // Find user by email in User collection
//         const user = await User.findOne({ email });
//         if (!user) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'User with this email does not exist'
//             });
//         }

//         // Generate reset token
//         const resetToken = user.generatePasswordResetToken();
//         await user.save({ validateBeforeSave: false });

//         // Create reset URL
//         const resetUrl = `${config.CLIENT_URL}/reset-password/${resetToken}`;

//         try {
//             // Send email with reset link
//             await sendPasswordResetEmail(user, resetToken);

//             res.status(200).json({
//                 success: true,
//                 message: 'Password reset email sent'
//             });
//         } catch (error) {
//             // If email fails, remove reset token from user
//             user.passwordResetToken = undefined;
//             user.passwordResetExpires = undefined;
//             await user.save({ validateBeforeSave: false });

//             return res.status(500).json({
//                 success: false,
//                 message: 'Email could not be sent'
//             });
//         }
//     } catch (error) {
//         console.error('Forgot password error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred. Please try again later.'
//         });
//     }
// };

// @desc    Reset password
// @route   POST /api/auth/reset-password
// @access  Public
// exports.resetPassword = async (req, res, next) => {
//     try {
//         // Get hashed token
//         const hashedToken = crypto
//             .createHash('sha256')
//             .update(req.body.token)
//             .digest('hex');

//         // Find user with matching token and not expired
//         const user = await User.findOne({
//             passwordResetToken: hashedToken,
//             passwordResetExpires: { $gt: Date.now() }
//         });

//         if (!user) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Invalid or expired reset token'
//             });
//         }

//         // Set new password
//         user.password = req.body.password;
//         user.passwordResetToken = undefined;
//         user.passwordResetExpires = undefined;
//         await user.save();

//         res.status(200).json({
//             success: true,
//             message: 'Password reset successful'
//         });
//     } catch (error) {
//         console.error('Reset password error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during password reset'
//         });
//     }
// };

// @desc    Generate token for client impersonation by admin
// @route   POST /api/auth/admin/impersonate/:clientId
// @access  Private (admin and superadmin only)
// exports.impersonateClient = async (req, res, next) => {
//     try {
//         const { clientId } = req.params;

//         // Find the client user to impersonate
//         const clientUser = await User.findById(clientId);

//         if (!clientUser) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'Client not found'
//             });
//         }

//         // Ensure the user being impersonated is a client or agent
//         if (clientUser.role !== 'client' && clientUser.role !== 'agent') {
//             return res.status(400).json({
//                 success: false,
//                 message: 'You can only impersonate client or agent accounts'
//             });
//         }

//         // Generate token for the client
//         const clientToken = generateToken(clientUser._id);

//         // Log impersonation activity
//         const adminId = req.user.id;
//         console.log(`Admin impersonation - Admin: ${adminId}, Client: ${clientId}`);

//         res.status(200).json({
//             success: true,
//             clientToken,
//             user: {
//                 id: clientUser._id,
//                 firstname: clientUser.firstname,
//                 lastname: clientUser.lastname,
//                 email: clientUser.email,
//                 role: clientUser.role,
//                 isEmailVerified: clientUser.isEmailVerified
//             }
//         });
//     } catch (error) {
//         console.error('Client impersonation error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during client impersonation.'
//         });
//     }
// };

// @desc    Check email verification status
// @route   POST /api/auth/check-verification-status
// @access  Public
// exports.checkVerificationStatus = async (req, res, next) => {
//     try {
//         const { email } = req.body;

//         if (!email) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Email is required'
//             });
//         }

//         // Check TempUser first
//         const tempUser = await TempUser.findOne({ email });
//         if (tempUser) {
//             return res.status(200).json({
//                 success: true,
//                 isVerified: tempUser.isEmailVerified,
//                 isTemp: true,
//                 status: tempUser.status
//             });
//         }

//         // Check User collection
//         const user = await User.findOne({ email });
//         if (!user) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'User not found'
//             });
//         }

//         res.status(200).json({
//             success: true,
//             isVerified: user.isEmailVerified,
//             isTemp: false
//         });
//     } catch (error) {
//         console.error('Check verification status error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while checking verification status.'
//         });
//     }
// };

// @desc    Resend verification email
// @route   POST /api/auth/resend-verification
// @access  Public
// exports.resendVerificationEmail = async (req, res, next) => {
//     try {
//         const { email } = req.body;

//         if (!email) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Email is required'
//             });
//         }

//         // Check TempUser first
//         let tempUser = await TempUser.findOne({ email });
//         if (tempUser) {
//             if (tempUser.isEmailVerified) {
//                 return res.status(400).json({
//                     success: false,
//                     message: 'Email is already verified. Your account is pending approval.'
//                 });
//             }

//             // Generate new verification token
//             const verificationToken = tempUser.generateEmailVerificationToken();
//             await tempUser.save();

//             // Send verification email
//             await sendVerificationEmail(tempUser, verificationToken);

//             return res.status(200).json({
//                 success: true,
//                 message: 'Verification email sent successfully'
//             });
//         }

//         // Check User collection
//         const user = await User.findOne({ email });
//         if (!user) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'User not found'
//             });
//         }

//         if (user.isEmailVerified) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Email is already verified'
//             });
//         }

//         // Generate new verification token
//         const verificationToken = user.generateEmailVerificationToken();
//         await user.save();

//         // Send verification email
//         await sendVerificationEmail(user, verificationToken);

//         res.status(200).json({
//             success: true,
//             message: 'Verification email sent successfully'
//         });
//     } catch (error) {
//         console.error('Resend verification email error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while sending verification email.'
//         });
//     }
// };

// @desc    Get user role and suggested login path
// @route   POST /api/auth/check-role
// @access  Public
// exports.checkUserRole = async (req, res, next) => {
//     try {
//         const { email } = req.body;

//         if (!email) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'Email is required'
//             });
//         }

//         // Check TempUser first
//         const tempUser = await TempUser.findOne({ email });
//         if (tempUser) {
//             return res.status(200).json({
//                 success: true,
//                 role: 'temp',
//                 isTemp: true,
//                 status: tempUser.status,
//                 isVerified: tempUser.isEmailVerified,
//                 loginPath: null,
//                 message: 'Your account is pending approval'
//             });
//         }

//         // Check User collection
//         const user = await User.findOne({ email });
//         if (!user) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'User not found'
//             });
//         }

//         // Determine the correct login page
//         let loginPath = '/login'; // default for client
//         if (user.role === 'admin') {
//             loginPath = '/login/admin';
//         } else if (user.role === 'superadmin') {
//             loginPath = '/login/superadmin';
//         } else if (user.role === 'agent') {
//             loginPath = '/login/agent';
//         }

//         res.status(200).json({
//             success: true,
//             role: user.role,
//             isTemp: false,
//             loginPath: loginPath,
//             isVerified: user.isEmailVerified
//         });
//     } catch (error) {
//         console.error('Check user role error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while checking user role.'
//         });
//     }
// };

// @desc    Logout user (clear specific role token)
// @route   POST /api/auth/logout
// @access  Private
// exports.logout = async (req, res, next) => {
//     try {
//         const { role } = req.body;
//         const userId = req.user.id;

//         // Log logout activity
//         console.log(`User logout - ID: ${userId}, Role: ${role}, IP: ${req.ip}`);

//         res.status(200).json({
//             success: true,
//             message: 'Logged out successfully',
//             role: role
//         });
//     } catch (error) {
//         console.error('Logout error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred during logout.'
//         });
//     }
// };

// @desc    Get all temp users (for admin)
// @route   GET /api/auth/admin/temp-users
// @access  Private (admin, superadmin)
// exports.getTempUsers = async (req, res, next) => {
//     try {
//         const { status, page = 1, limit = 10 } = req.query;

//         const query = {};
//         if (status) {
//             query.status = status;
//         }

//         const tempUsers = await TempUser.find(query)
//             .select('-password')
//             .sort({ createdAt: -1 })
//             .limit(limit * 1)
//             .skip((page - 1) * limit);

//         const count = await TempUser.countDocuments(query);

//         res.status(200).json({
//             success: true,
//             data: tempUsers,
//             totalPages: Math.ceil(count / limit),
//             currentPage: page,
//             total: count
//         });
//     } catch (error) {
//         console.error('Get temp users error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while fetching temp users.'
//         });
//     }
// };

// @desc    Approve temp user and move to User collection
// @route   POST /api/auth/admin/approve-temp-user/:tempUserId
// @access  Private (admin, superadmin)
// exports.approveTempUser = async (req, res, next) => {
//     try {
//         const { tempUserId } = req.params;

//         const tempUser = await TempUser.findById(tempUserId).select('+password');
//         if (!tempUser) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'Temp user not found'
//             });
//         }

//         if (!tempUser.isEmailVerified) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'User email is not verified'
//             });
//         }

//         // Check if user already exists
//         const existingUser = await User.findOne({ email: tempUser.email });
//         if (existingUser) {
//             return res.status(400).json({
//                 success: false,
//                 message: 'User with this email already exists in the system'
//             });
//         }

//         // Validate referral code if provided
//         let referringIBConfig = null;
//         if (tempUser.referredBy) {
//             referringIBConfig = await IBClientConfiguration.findOne({
//                 referralCode: tempUser.referredBy,
//                 status: 'active'
//             });
//         }

//         // Create new user from temp user
//         const newUser = new User({
//             firstname: tempUser.firstname,
//             lastname: tempUser.lastname,
//             email: tempUser.email,
//             password: tempUser.password, // Already hashed
//             country: tempUser.country,
//             phone: tempUser.phone,
//             dateofbirth: tempUser.dateofbirth,
//             role: tempUser.role,
//             referredBy: tempUser.referredBy,
//             isEmailVerified: true,
//             status: 'activated'
//         });

//         // Save without rehashing password
//         newUser.isModified = () => false;
//         await newUser.save();

//         // Auto-create IB configuration if user signed up through referral
//         if (tempUser.referredBy && referringIBConfig) {
//             try {
//                 await IBClientConfiguration.create({
//                     userId: newUser._id,
//                     referralCode: null,
//                     parent: referringIBConfig._id,
//                     level: referringIBConfig.level + 1,
//                     status: 'pending',
//                     referredBy: tempUser.referredBy
//                 });

//                 console.log(`Auto-created IB configuration for approved user ${newUser._id}`);
//             } catch (ibError) {
//                 console.error('Error creating IB configuration:', ibError);
//             }
//         }

//         // TODO: Store MT5 accounts and upline email in appropriate collections
//         console.log('Approved user data:', {
//             userId: newUser._id,
//             uplineEmail: tempUser.uplineEmail,
//             mt5Accounts: tempUser.mt5Accounts
//         });

//         // Delete temp user
//         await TempUser.findByIdAndDelete(tempUserId);

//         res.status(200).json({
//             success: true,
//             message: 'User approved successfully',
//             user: {
//                 id: newUser._id,
//                 email: newUser.email,
//                 uplineEmail: tempUser.uplineEmail,
//                 mt5Accounts: tempUser.mt5Accounts
//             }
//         });
//     } catch (error) {
//         console.error('Approve temp user error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while approving user.'
//         });
//     }
// };

// @desc    Reject temp user
// @route   POST /api/auth/admin/reject-temp-user/:tempUserId
// @access  Private (admin, superadmin)
// exports.rejectTempUser = async (req, res, next) => {
//     try {
//         const { tempUserId } = req.params;
//         const { reason } = req.body;

//         const tempUser = await TempUser.findById(tempUserId);
//         if (!tempUser) {
//             return res.status(404).json({
//                 success: false,
//                 message: 'Temp user not found'
//             });
//         }

//         // Update status to rejected
//         tempUser.status = 'rejected';
//         await tempUser.save();

//         // TODO: Send rejection email to user with reason

//         res.status(200).json({
//             success: true,
//             message: 'User rejected successfully'
//         });
//     } catch (error) {
//         console.error('Reject temp user error:', error);
//         res.status(500).json({
//             success: false,
//             message: 'An error occurred while rejecting user.'
//         });
//     }
// };

module.exports = exports;