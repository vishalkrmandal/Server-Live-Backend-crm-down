// Backend/controllers/subadmin/subAdminTransactionController.js
const User = require('../../models/User');
const Deposit = require('../../models/Deposit');
const Withdrawal = require('../../models/Withdrawal');
const Transfer = require('../../models/client/Transfer');

// @desc    Get all transactions for managed clients only
// @route   GET /api/subadmin/transactions
// @access  Private (subadmin)
exports.getAllManagedTransactions = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();

        console.log(`Sub-admin ${subAdminId} is fetching managed transactions`);

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.json({
                success: true,
                count: 0,
                data: []
            });
        }

        // Build query to filter by managed clients
        const clientQuery = { user: { $in: managedClientIds } };

        // Fetch deposits, withdrawals, and transfers in parallel
        const [deposits, withdrawals, transfers] = await Promise.all([
            Deposit.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('account', 'mt5Account accountType')
                .sort({ transactionDate: -1, createdAt: -1 }),

            Withdrawal.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('account', 'mt5Account accountType')
                .sort({ requestedDate: -1, createdAt: -1 }),

            Transfer.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('fromAccount', 'mt5Account accountType')
                .populate('toAccount', 'mt5Account accountType')
                .sort({ createdAt: -1 })
        ]);

        console.log(`Fetched: ${deposits.length} deposits, ${withdrawals.length} withdrawals, ${transfers.length} transfers`);

        // Format deposits
        const formattedDeposits = deposits.map(deposit => ({
            id: deposit._id,
            user: {
                name: deposit.user
                    ? `${deposit.user.firstname || ''} ${deposit.user.lastname || ''}`.trim()
                    : 'Unknown User',
                email: deposit.user?.email || 'No email',
            },
            accountNumber: deposit.account?.mt5Account || 'N/A',
            amount: deposit.amount || 0,
            paymentMethod: deposit.paymentType || 'Unknown',
            type: 'Deposit',
            planType: deposit.account?.accountType || 'Unknown',
            requestedOn: deposit.transactionDate || deposit.createdAt,
            completedOn: deposit.approvedDate || deposit.rejectedDate,
            status: deposit.status || 'Pending',
            remarks: deposit.remarks || deposit.notes || '',
            bonus: deposit.bonus || 0
        }));

        // Format withdrawals
        const formattedWithdrawals = withdrawals.map(withdrawal => ({
            id: withdrawal._id,
            user: {
                name: withdrawal.user
                    ? `${withdrawal.user.firstname || ''} ${withdrawal.user.lastname || ''}`.trim()
                    : 'Unknown User',
                email: withdrawal.user?.email || 'No email',
            },
            accountNumber: withdrawal.account?.mt5Account || 'N/A',
            amount: withdrawal.amount || 0,
            paymentMethod: withdrawal.paymentMethod || 'Unknown',
            type: 'Withdrawal',
            planType: withdrawal.account?.accountType || 'Unknown',
            requestedOn: withdrawal.requestedDate || withdrawal.createdAt,
            completedOn: withdrawal.approvedDate || withdrawal.rejectedDate,
            status: withdrawal.status || 'Pending',
            remarks: withdrawal.remarks || '',
            bankDetails: withdrawal.bankDetails || {}
        }));

        // Format transfers
        const formattedTransfers = transfers.map(transfer => {
            let userName = '';
            if (transfer.user) {
                if (transfer.user.firstname || transfer.user.lastname) {
                    userName = `${transfer.user.firstname || ''} ${transfer.user.lastname || ''}`.trim();
                }
            }

            const fromAccountNumber = transfer.fromAccount?.mt5Account || 'N/A';
            const toAccountNumber = transfer.toAccount?.mt5Account || 'N/A';
            const fromAccountType = transfer.fromAccount?.accountType || 'Unknown';
            const toAccountType = transfer.toAccount?.accountType || 'Unknown';

            return {
                id: transfer._id,
                user: {
                    name: userName || 'Unknown User',
                    email: transfer.user?.email || 'No email',
                },
                fromAccount: {
                    accountNumber: fromAccountNumber,
                    planType: fromAccountType
                },
                toAccount: {
                    accountNumber: toAccountNumber,
                    planType: toAccountType
                },
                accountNumber: `${fromAccountNumber} → ${toAccountNumber}`,
                amount: transfer.amount || 0,
                paymentMethod: 'Internal Transfer',
                type: 'Transfer',
                planType: `${fromAccountType} → ${toAccountType}`,
                requestedOn: transfer.createdAt,
                completedOn: transfer.updatedAt,
                status: transfer.status || 'Completed'
            };
        });

        // Combine all transactions
        const allTransactions = [
            ...formattedDeposits,
            ...formattedWithdrawals,
            ...formattedTransfers
        ].sort((a, b) => new Date(b.requestedOn) - new Date(a.requestedOn));

        console.log(`Sub-admin ${subAdminId} fetched ${allTransactions.length} total transactions from ${managedClientIds.length} managed clients`);

        res.json({
            success: true,
            count: allTransactions.length,
            data: allTransactions
        });
    } catch (error) {
        console.error('Error fetching managed transactions:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch transactions',
            error: error.message
        });
    }
};

// @desc    Get transaction statistics for managed clients
// @route   GET /api/subadmin/transactions/stats
// @access  Private (subadmin)
exports.getTransactionStats = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.json({
                success: true,
                stats: {
                    totalDeposits: 0,
                    totalWithdrawals: 0,
                    totalTransfers: 0,
                    pendingDeposits: 0,
                    pendingWithdrawals: 0,
                    approvedDeposits: 0,
                    approvedWithdrawals: 0,
                    rejectedDeposits: 0,
                    rejectedWithdrawals: 0
                }
            });
        }

        const clientQuery = { user: { $in: managedClientIds } };

        // Get counts in parallel
        const [
            totalDeposits,
            totalWithdrawals,
            totalTransfers,
            pendingDeposits,
            pendingWithdrawals,
            approvedDeposits,
            approvedWithdrawals,
            rejectedDeposits,
            rejectedWithdrawals
        ] = await Promise.all([
            Deposit.countDocuments(clientQuery),
            Withdrawal.countDocuments(clientQuery),
            Transfer.countDocuments(clientQuery),
            Deposit.countDocuments({ ...clientQuery, status: 'Pending' }),
            Withdrawal.countDocuments({ ...clientQuery, status: 'Pending' }),
            Deposit.countDocuments({ ...clientQuery, status: 'Approved' }),
            Withdrawal.countDocuments({ ...clientQuery, status: 'Approved' }),
            Deposit.countDocuments({ ...clientQuery, status: 'Rejected' }),
            Withdrawal.countDocuments({ ...clientQuery, status: 'Rejected' })
        ]);

        res.json({
            success: true,
            stats: {
                totalDeposits,
                totalWithdrawals,
                totalTransfers,
                pendingDeposits,
                pendingWithdrawals,
                approvedDeposits,
                approvedWithdrawals,
                rejectedDeposits,
                rejectedWithdrawals,
                totalTransactions: totalDeposits + totalWithdrawals + totalTransfers
            }
        });
    } catch (error) {
        console.error('Error fetching transaction stats:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch transaction statistics',
            error: error.message
        });
    }
};

// @desc    Get recent transactions for managed clients
// @route   GET /api/subadmin/transactions/recent
// @access  Private (subadmin)
exports.getRecentTransactions = async (req, res) => {
    try {
        const subAdminId = req.user.id || req.user._id.toString();
        const limit = parseInt(req.query.limit) || 10;

        // Get all clients managed by this sub-admin
        const managedClients = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('_id');

        const managedClientIds = managedClients.map(client => client._id);

        if (managedClientIds.length === 0) {
            return res.json({
                success: true,
                count: 0,
                data: []
            });
        }

        const clientQuery = { user: { $in: managedClientIds } };

        // Fetch recent transactions
        const [deposits, withdrawals, transfers] = await Promise.all([
            Deposit.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('account', 'mt5Account accountType')
                .sort({ createdAt: -1 })
                .limit(limit),

            Withdrawal.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('account', 'mt5Account accountType')
                .sort({ createdAt: -1 })
                .limit(limit),

            Transfer.find(clientQuery)
                .populate('user', 'firstname lastname email')
                .populate('fromAccount', 'mt5Account accountType')
                .populate('toAccount', 'mt5Account accountType')
                .sort({ createdAt: -1 })
                .limit(limit)
        ]);

        // Format and combine
        const formattedDeposits = deposits.map(d => ({
            id: d._id,
            type: 'Deposit',
            amount: d.amount,
            status: d.status,
            user: {
                name: `${d.user?.firstname || ''} ${d.user?.lastname || ''}`.trim(),
                email: d.user?.email || ''
            },
            createdAt: d.createdAt
        }));

        const formattedWithdrawals = withdrawals.map(w => ({
            id: w._id,
            type: 'Withdrawal',
            amount: w.amount,
            status: w.status,
            user: {
                name: `${w.user?.firstname || ''} ${w.user?.lastname || ''}`.trim(),
                email: w.user?.email || ''
            },
            createdAt: w.createdAt
        }));

        const formattedTransfers = transfers.map(t => ({
            id: t._id,
            type: 'Transfer',
            amount: t.amount,
            status: t.status || 'Completed',
            user: {
                name: `${t.user?.firstname || ''} ${t.user?.lastname || ''}`.trim(),
                email: t.user?.email || ''
            },
            createdAt: t.createdAt
        }));

        const allTransactions = [
            ...formattedDeposits,
            ...formattedWithdrawals,
            ...formattedTransfers
        ]
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .slice(0, limit);

        res.json({
            success: true,
            count: allTransactions.length,
            data: allTransactions
        });
    } catch (error) {
        console.error('Error fetching recent transactions:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch recent transactions',
            error: error.message
        });
    }
};