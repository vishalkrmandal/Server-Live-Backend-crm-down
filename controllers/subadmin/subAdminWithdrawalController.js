// Backend/controllers/subadmin/subAdminWithdrawalController.js
const Withdrawal = require('../../models/Withdrawal');
const Account = require('../../models/client/Account');
const User = require('../../models/User');
const axios = require('axios');
require('dotenv').config();

const MT5_API_BASE_URL = process.env.MT5_API_URL;
const MANAGER_INDEX = process.env.Manager_Index || 3;

// @desc    Get all withdrawals for managed clients
// @route   GET /api/subadmin/withdrawals
// @access  Private (subadmin)
exports.getAllWithdrawals = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.status(200).json([]);
        }

        const query = {
            user: { $in: managedClientIds }
        };

        const withdrawals = await Withdrawal.find(query)
            .populate({
                path: 'user',
                select: 'firstname lastname email avatar'
            })
            .populate({
                path: 'account',
                select: 'mt5Account balance accountType'
            })
            .sort({ requestedDate: -1 });

        console.log(`Sub-admin ${subAdminId} fetched ${withdrawals.length} withdrawals from ${managedClientIds.length} managed clients`);

        res.status(200).json(withdrawals);
    } catch (error) {
        console.error('Sub-admin Get Withdrawals Error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching withdrawals',
            error: error.message
        });
    }
};

// @desc    Approve withdrawal (sub-admin can only approve managed clients' withdrawals)
// @route   PATCH /api/subadmin/withdrawals/:id/approve
// @access  Private (subadmin)
exports.approveWithdrawal = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { id } = req.params;
        const { remarks = 'Congratulations' } = req.body;

        const withdrawal = await Withdrawal.findById(id)
            .populate('account')
            .populate('user');

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal not found'
            });
        }

        // Verify that this withdrawal belongs to a managed client
        const client = await User.findOne({
            _id: withdrawal.user._id,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only approve withdrawals from clients you manage.'
            });
        }

        if (withdrawal.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: 'Withdrawal has already been processed'
            });
        }

        if (withdrawal.account.balance < withdrawal.amount) {
            return res.status(400).json({
                success: false,
                message: 'Insufficient balance in account'
            });
        }

        // Call MT5 API
        const mt5Response = await callMT5WithdrawAPI(
            withdrawal.account.mt5Account,
            withdrawal.amount,
            `Withdrawal approval by sub-admin for ${withdrawal.user.firstname} ${withdrawal.user.lastname}`
        );

        if (!mt5Response.success) {
            return res.status(400).json({
                success: false,
                message: 'MT5 withdrawal failed',
                error: mt5Response.error
            });
        }

        // Update account balance
        const updatedAccount = await Account.findByIdAndUpdate(
            withdrawal.account._id,
            {
                balance: mt5Response.data.Balance,
                equity: mt5Response.data.Equity,
                freeMargin: mt5Response.data.FreeMargin,
                margin: mt5Response.data.Margin,
                credit: mt5Response.data.Credit,
                lastUpdated: new Date()
            },
            { new: true }
        );

        // Update withdrawal status
        withdrawal.status = 'Approved';
        withdrawal.approvedDate = new Date();
        withdrawal.remarks = remarks;
        withdrawal.mt5Ticket = mt5Response.data.Ticket;
        withdrawal.mt5TransactionId = mt5Response.data.Ticket;
        withdrawal.processedAmount = mt5Response.data.Amount;
        await withdrawal.save();

        await withdrawal.populate('user', 'firstname lastname email');

        console.log(`Sub-admin ${subAdminId} approved withdrawal:`, withdrawal._id);

        res.status(200).json({
            success: true,
            message: 'Withdrawal approved and processed successfully',
            withdrawal: {
                ...withdrawal.toObject(),
                account: {
                    ...withdrawal.account.toObject(),
                    balance: updatedAccount.balance,
                    equity: updatedAccount.equity
                }
            },
            mt5Response: {
                ticket: mt5Response.data.Ticket,
                newBalance: mt5Response.data.Balance,
                message: mt5Response.data.Message
            }
        });

    } catch (error) {
        console.error('Sub-admin Approve Withdrawal Error:', error);

        if (error.response && error.response.data) {
            return res.status(500).json({
                success: false,
                message: 'MT5 API Error: ' + (error.response.data.message || 'Unknown error'),
                error: error.response.data
            });
        }

        res.status(500).json({
            success: false,
            message: 'Error approving withdrawal',
            error: error.message
        });
    }
};

// @desc    Reject withdrawal (sub-admin can only reject managed clients' withdrawals)
// @route   PATCH /api/subadmin/withdrawals/:id/reject
// @access  Private (subadmin)
exports.rejectWithdrawal = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const { id } = req.params;
        const { remarks } = req.body;

        if (!remarks) {
            return res.status(400).json({
                success: false,
                message: 'Rejection remarks are required'
            });
        }

        const withdrawal = await Withdrawal.findById(id);

        if (!withdrawal) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal not found'
            });
        }

        // Verify that this withdrawal belongs to a managed client
        const client = await User.findOne({
            _id: withdrawal.user,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only reject withdrawals from clients you manage.'
            });
        }

        if (withdrawal.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: 'Withdrawal has already been processed'
            });
        }

        withdrawal.status = 'Rejected';
        withdrawal.rejectedDate = new Date();
        withdrawal.remarks = remarks;
        await withdrawal.save();

        await withdrawal.populate('user', 'firstname lastname email');

        console.log(`Sub-admin ${subAdminId} rejected withdrawal:`, withdrawal._id);

        res.status(200).json({
            success: true,
            message: 'Withdrawal rejected successfully',
            withdrawal
        });
    } catch (error) {
        console.error('Sub-admin Reject Withdrawal Error:', error);
        res.status(500).json({
            success: false,
            message: 'Error rejecting withdrawal',
            error: error.message
        });
    }
};

// Helper function to call MT5 API
async function callMT5WithdrawAPI(mt5Account, amount, comment) {
    try {
        const url = `${MT5_API_BASE_URL}/MakeWithdrawBalance`;
        const params = {
            Manager_Index: MANAGER_INDEX,
            MT5Account: mt5Account,
            Amount: amount,
            Comment: comment
        };

        const response = await axios.get(url, { params });

        if (response.data && response.data.status === 'success' && response.data.Result === true) {
            return {
                success: true,
                data: response.data
            };
        } else {
            return {
                success: false,
                error: response.data?.message || response.data?.Message || 'Unknown MT5 API error',
                data: response.data
            };
        }

    } catch (error) {
        console.error('MT5 API Error:', error.response?.data || error.message);

        return {
            success: false,
            error: error.response?.data?.message || error.message || 'MT5 API connection failed',
            data: null
        };
    }
}