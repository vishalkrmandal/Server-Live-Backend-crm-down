const Account = require('../../models/client/Account');
const User = require('../../models/User');
const Group = require('../../models/Group');
const axios = require('axios');
require('dotenv').config();

// Helper function to generate a random MT5 account with format YYMMDD + 3 random digits
// const generateRandomMT5Account = () => {
//     const today = new Date();
//     const formattedDate = today.getFullYear().toString().slice(-2) +  // Last 2 digits of year
//         String(today.getMonth() + 1).padStart(2, '0') + // Month (01-12)
//         String(today.getDate()).padStart(2, '0'); // Date (01-31)

//     // Generate random 3-digit number (100-999)
//     const randomDigits = String(Math.floor(Math.random() * 900) + 100);

//     return formattedDate + randomDigits;
// };

const generateRandomMT5Account = () => {
    return Math.floor(Math.random() * 900000) + 100000; // Generates a random 6-digit number
};

// @desc    Create a new trading account
// @route   POST /api/accounts/create
// @access  Private
exports.createAccount = async (req, res) => {
    try {
        const {
            leverage,
            accountType,
            platform,
            customMT5Account,
            mt5Account,
            customPasswords,
            investorPassword,
            masterPassword
        } = req.body;

        console.log("Req.body:", req.body);

        // Get user details
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        // Create account name from user first and last name
        const name = `${user.firstname} ${user.lastname}`;

        // Get Group details
        const group = await Group.findOne({ value: accountType });
        if (!group) {
            return res.status(404).json({
                success: false,
                message: 'Account Type not found'
            });
        }

        const accountName = group.name;
        console.log("accountName:", accountName);

        // Generate or use custom MT5 account based on checkbox
        let finalMT5Account;
        if (customMT5Account && mt5Account) {
            finalMT5Account = mt5Account;

            // Check if custom account already exists in our database
            const existingAccount = await Account.findOne({ mt5Account: finalMT5Account });
            if (existingAccount) {
                return res.status(409).json({
                    success: false,
                    message: 'This MT5 account number already exists. Please use a different number.'
                });
            }
        } else {
            // Generate a random MT5 account number
            finalMT5Account = generateRandomMT5Account();

            console.log("Generated MT5 Account:", finalMT5Account);

            // Check if generated account already exists in our database (rare but possible)
            const existingAccount = await Account.findOne({ mt5Account: finalMT5Account });
            if (existingAccount) {
                return res.status(409).json({
                    success: false,
                    message: 'Generated account number already exists. Please try again.'
                });
            }
        }

        // Create payload for external API
        const externalAPIPayload = {
            Manager_Index: process.env.Manager_Index || "3",
            MT5Account: finalMT5Account,
            Name: name,
            Leverage: leverage,
            Group_Name: accountType
        };

        console.log("External API Payload:", externalAPIPayload);

        // Call external API to create account
        let externalAPIResponse;
        try {
            externalAPIResponse = await axios.post(
                `${process.env.MT5_API_URL}/Adduser`,
                externalAPIPayload
            );
            console.log(externalAPIResponse.data);
            console.log(externalAPIResponse.data.status);

            if (externalAPIResponse.data.status !== 'success') {
                return res.status(400).json({
                    success: false,
                    message: 'Failed to create account in external system. Please try again.',
                    details: externalAPIResponse.data
                });
            }
        } catch (apiError) {
            console.error(`⚠️ Error in external API call: ${apiError.message}`);
            console.error(`Status: ${apiError.response?.status}, Data:`, apiError.response?.data);

            // Check if error is about duplicate account
            const errorMessage = apiError.response?.data?.ERR_Message || '';
            if (errorMessage.includes('User with the same login already exists')) {
                return res.status(409).json({
                    success: false,
                    message: 'Account number already exists in external system. Please try again.'
                });
            }

            // For other types of errors, return the error response
            return res.status(500).json({
                success: false,
                message: 'Error contacting external API',
                error: apiError.message,
                details: apiError.response?.data || 'No additional details'
            });
        }

        // Get initial passwords from external API response
        const externalAPIResult = {
            investor_pwd: externalAPIResponse.data.Investor_Pwd,
            master_pwd: externalAPIResponse.data.Master_Pwd
        };

        console.log("final mt5account:", finalMT5Account);

        console.log("External API Result:", externalAPIResult);
        // Handle custom passwords if provided
        if (customPasswords && investorPassword && masterPassword) {
            console.log("Setting custom passwords...");

            try {
                // Update investor password
                const investorResponse = await axios.get(
                    `${process.env.MT5_API_URL}/ChangeInvesterPassword`,
                    {
                        params: {
                            Manager_Index: process.env.Manager_Index || "3",
                            Account: finalMT5Account,
                            password: investorPassword
                        }
                    }
                );

                if (investorResponse.data.status === 'success') {
                    externalAPIResult.investor_pwd = investorPassword;
                    console.log("Investor password updated successfully");
                } else {
                    console.error('Failed to set custom investor password:', investorResponse.data);
                    // Continue with default password from account creation
                }

                // Update master password
                const masterResponse = await axios.get(
                    `${process.env.MT5_API_URL}/ChangeMasterPassword`,
                    {
                        params: {
                            Manager_Index: process.env.Manager_Index || "3",
                            Account: finalMT5Account,
                            password: masterPassword
                        }
                    }
                );

                if (masterResponse.data.status === 'success') {
                    externalAPIResult.master_pwd = masterPassword;
                    console.log("Master password updated successfully");
                } else {
                    console.error('Failed to set custom master password:', masterResponse.data);
                    // Continue with default password from account creation
                }
            } catch (passwordError) {
                console.error('Error setting custom passwords:', passwordError);
                // Continue with account creation using default passwords from external API
                console.log("Continuing with default passwords due to password update error");
            }
        }

        // Create account in the database
        const account = await Account.create({
            user: req.user.id,
            mt5Account: finalMT5Account,
            name,
            leverage,
            groupName: accountType,
            accountType: accountName,
            investor_pwd: externalAPIResult.investor_pwd,
            master_pwd: externalAPIResult.master_pwd,
            platform,
            balance: 0,
            equity: 0,
            status: true,
            managerIndex: process.env.Manager_Index || "14"
        });
        console.log("Account created:", account);
        // Populate user data for notifications
        await account.populate('user', 'firstname lastname email');

        // Trigger notifications for new account creation
        if (req.notificationTriggers) {
            await req.notificationTriggers.handleAccountCreated({
                ...account.toObject(),
                user: req.user.id
            });
        }

        res.status(201).json({
            success: true,
            data: account
        });
    } catch (error) {
        console.error('Error creating account:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get all user accounts
// @route   GET /api/accounts
// @access  Private
exports.getAccounts = async (req, res) => {
    try {
        const accounts = await Account.find({ user: req.user.id })
            .sort({ createdAt: -1 }); // Sort by creation date, newest first

        res.status(200).json({
            success: true,
            count: accounts.length,
            data: accounts
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get single account
// @route   GET /api/accounts/:id
// @access  Private
exports.getAccount = async (req, res) => {
    try {
        console.log("Fetching account with ID:", req.params.accountId);
        const account = await Account.findOne({
            _id: req.params.accountId,
            user: req.user.id
        });

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Account not found'
            });
        }

        res.status(200).json({
            success: true,
            data: account
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// Add this new function after your existing functions
// @desc    Update account passwords
// @route   PUT /api/accounts/:accountId/passwords
// @access  Private
exports.updateAccountPasswords = async (req, res) => {
    try {
        const { accountId } = req.params;
        const { investor_pwd, master_pwd } = req.body;

        // Find the account
        const account = await Account.findOne({
            _id: accountId,
            user: req.user.id
        });

        if (!account) {
            return res.status(404).json({
                success: false,
                message: 'Account not found'
            });
        }

        const updateData = {};
        let hasUpdates = false;

        // Update investor password if provided
        if (investor_pwd) {
            try {
                const investorResponse = await axios.get(
                    `${process.env.MT5_API_URL}/ChangeInvesterPassword`,
                    {
                        params: {
                            Manager_Index: process.env.Manager_Index || "3",
                            Account: account.mt5Account,
                            password: investor_pwd
                        }
                    }
                );

                if (investorResponse.data.status === 'success') {
                    updateData.investor_pwd = investor_pwd;
                    hasUpdates = true;
                } else {
                    return res.status(400).json({
                        success: false,
                        message: `Failed to update investor password: ${investorResponse.data.message || 'Unknown error'}`
                    });
                }
            } catch (apiError) {
                console.error('Error updating investor password:', apiError);
                return res.status(500).json({
                    success: false,
                    message: 'Error updating investor password in external system',
                    error: apiError.response?.data?.message || apiError.message
                });
            }
        }

        // Update master password if provided
        if (master_pwd) {
            try {
                const masterResponse = await axios.get(
                    `${process.env.MT5_API_URL}/ChangeMasterPassword`,
                    {
                        params: {
                            Manager_Index: process.env.Manager_Index || "3",
                            Account: account.mt5Account,
                            password: master_pwd
                        }
                    }
                );

                if (masterResponse.data.status === 'success') {
                    updateData.master_pwd = master_pwd;
                    hasUpdates = true;
                } else {
                    return res.status(400).json({
                        success: false,
                        message: `Failed to update master password: ${masterResponse.data.message || 'Unknown error'}`
                    });
                }
            } catch (apiError) {
                console.error('Error updating master password:', apiError);
                return res.status(500).json({
                    success: false,
                    message: 'Error updating master password in external system',
                    error: apiError.response?.data?.message || apiError.message
                });
            }
        }

        // Update database if any passwords were successfully changed
        if (hasUpdates) {
            const updatedAccount = await Account.findByIdAndUpdate(
                accountId,
                updateData,
                { new: true }
            );

            // Populate user data for notifications
            await updatedAccount.populate('user', 'firstname lastname email');

            // Trigger notifications for password change
            if (req.notificationTriggers) {
                await req.notificationTriggers.handlePasswordChanged({
                    ...updatedAccount.toObject(),
                    user: req.user.id,
                    changedPasswords: Object.keys(updateData)
                });
            }

            res.status(200).json({
                success: true,
                data: updatedAccount,
                message: 'Password(s) updated successfully'
            });
        } else {
            res.status(400).json({
                success: false,
                message: 'No passwords were updated'
            });
        }
    } catch (error) {
        console.error('Error updating account passwords:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
};

// @desc    Get user accounts for copy request
// @route   GET /api/accounts/copy-accounts
// @access  Private (Client)
exports.getUserAccountsForCopy = async (req, res) => {
    try {
        const userId = req.user._id;

        // Get user accounts sorted by updatedAt descending
        const accounts = await Account.find({ user: userId })
            .select('mt5Account accountType updatedAt')
            .sort({ updatedAt: -1 });

        res.status(200).json({
            success: true,
            count: accounts.length,
            data: accounts
        });

    } catch (error) {
        console.error('Get user accounts for copy error:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};