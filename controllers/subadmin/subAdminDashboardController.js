const User = require('../../models/User');
const Account = require('../../models/client/Account');
const Deposit = require('../../models/Deposit');
const Withdrawal = require('../../models/Withdrawal');
const Transfer = require('../../models/client/Transfer');
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');

// Get sub-admin dashboard overview stats (only for managed clients)
exports.getSubAdminDashboardStats = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        const today = new Date();
        const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const startOfWeek = new Date(today.setDate(today.getDate() - today.getDay()));
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const last30Days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

        // Get managed client IDs
        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        // Total managed clients stats
        const totalClients = managedClientIds.length;
        const clientsToday = await User.countDocuments({
            managedBy: subAdminId,
            role: 'client',
            createdAt: { $gte: startOfDay }
        });
        const clientsThisWeek = await User.countDocuments({
            managedBy: subAdminId,
            role: 'client',
            createdAt: { $gte: startOfWeek }
        });
        const clientsThisMonth = await User.countDocuments({
            managedBy: subAdminId,
            role: 'client',
            createdAt: { $gte: startOfMonth }
        });

        // Calculate client growth
        const clientsLast30Days = await User.countDocuments({
            managedBy: subAdminId,
            role: 'client',
            createdAt: { $gte: last30Days }
        });
        const clientsPrevious30Days = await User.countDocuments({
            managedBy: subAdminId,
            role: 'client',
            createdAt: {
                $gte: new Date(last30Days.getTime() - 30 * 24 * 60 * 60 * 1000),
                $lt: last30Days
            }
        });
        const clientGrowthPercentage = clientsPrevious30Days > 0
            ? ((clientsLast30Days - clientsPrevious30Days) / clientsPrevious30Days * 100).toFixed(1)
            : 100;

        // Deposit stats (only for managed clients)
        const totalDepositsResult = await Deposit.aggregate([
            { $match: { status: 'Approved', user: { $in: managedClientIds } } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
        ]);
        const totalDeposits = totalDepositsResult[0] || { total: 0, count: 0 };

        const depositsToday = await Deposit.aggregate([
            {
                $match: {
                    status: 'Approved',
                    user: { $in: managedClientIds },
                    approvedDate: { $gte: startOfDay }
                }
            },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
        ]);
        const todayDeposits = depositsToday[0] || { total: 0, count: 0 };

        const pendingDeposits = await Deposit.countDocuments({
            status: 'Pending',
            user: { $in: managedClientIds }
        });

        // Withdrawal stats (only for managed clients)
        const totalWithdrawalsResult = await Withdrawal.aggregate([
            { $match: { status: 'Approved', user: { $in: managedClientIds } } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
        ]);
        const totalWithdrawals = totalWithdrawalsResult[0] || { total: 0, count: 0 };

        const pendingWithdrawals = await Withdrawal.countDocuments({
            status: 'Pending',
            user: { $in: managedClientIds }
        });

        // Transaction stats
        const totalTransfers = await Transfer.countDocuments({
            user: { $in: managedClientIds }
        });
        const totalTransactions = totalDeposits.count + totalWithdrawals.count + totalTransfers;

        // IB Partners stats (only managed clients who are IBs)
        const totalIBPartners = await IBClientConfiguration.countDocuments({
            status: 'active',
            userId: { $in: managedClientIds }
        });
        const pendingIBPartners = await IBClientConfiguration.countDocuments({
            status: 'pending',
            userId: { $in: managedClientIds }
        });

        // Accounts stats (only for managed clients)
        const totalAccounts = await Account.countDocuments({
            status: true,
            user: { $in: managedClientIds }
        });
        const accountsToday = await Account.countDocuments({
            status: true,
            user: { $in: managedClientIds },
            createdAt: { $gte: startOfDay }
        });

        res.status(200).json({
            success: true,
            data: {
                clients: {
                    total: totalClients,
                    today: clientsToday,
                    thisWeek: clientsThisWeek,
                    thisMonth: clientsThisMonth,
                    growth: parseFloat(clientGrowthPercentage),
                    pending: pendingDeposits
                },
                deposits: {
                    total: totalDeposits.total,
                    count: totalDeposits.count,
                    today: todayDeposits.total,
                    pending: pendingDeposits,
                    growth: 0 // Calculate if needed
                },
                withdrawals: {
                    total: totalWithdrawals.total,
                    count: totalWithdrawals.count,
                    pending: pendingWithdrawals,
                    growth: 0 // Calculate if needed
                },
                transactions: {
                    total: totalTransactions,
                    growth: 0 // Calculate if needed
                },
                ibPartners: {
                    total: totalIBPartners,
                    pending: pendingIBPartners,
                    growth: 0 // Calculate if needed
                },
                accounts: {
                    total: totalAccounts,
                    today: accountsToday,
                    growth: 0 // Calculate if needed
                }
            }
        });

    } catch (error) {
        console.error('Error fetching sub-admin dashboard stats:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch dashboard statistics',
            error: error.message
        });
    }
};

// Get revenue chart data (only for managed clients)
exports.getSubAdminRevenueChartData = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        const now = new Date();
        const last12Months = [];

        for (let i = 11; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const nextMonth = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);

            const deposits = await Deposit.aggregate([
                {
                    $match: {
                        status: 'Approved',
                        user: { $in: managedClientIds },
                        approvedDate: { $gte: date, $lt: nextMonth }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);

            const withdrawals = await Withdrawal.aggregate([
                {
                    $match: {
                        status: 'Approved',
                        user: { $in: managedClientIds },
                        approvedDate: { $gte: date, $lt: nextMonth }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);

            last12Months.push({
                month: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
                deposits: deposits[0]?.total || 0,
                withdrawals: withdrawals[0]?.total || 0,
                net: (deposits[0]?.total || 0) - (withdrawals[0]?.total || 0)
            });
        }

        res.status(200).json({ success: true, data: last12Months });
    } catch (error) {
        console.error('Error fetching revenue chart:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch revenue data' });
    }
};

// Get client distribution (only for managed clients)
exports.getSubAdminClientDistribution = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        const accountTypes = await Account.aggregate([
            { $match: { status: true, user: { $in: managedClientIds } } },
            { $group: { _id: '$accountType', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);

        const total = accountTypes.reduce((sum, type) => sum + type.count, 0);
        const distribution = accountTypes.map(type => ({
            name: type._id,
            value: type.count,
            percentage: total > 0 ? ((type.count / total) * 100).toFixed(1) : 0
        }));

        res.status(200).json({ success: true, data: distribution });
    } catch (error) {
        console.error('Error fetching client distribution:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch distribution' });
    }
};

// Get recent transactions (only for managed clients)
exports.getSubAdminRecentTransactions = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const limit = parseInt(req.query.limit) || 10;

        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        const recentDeposits = await Deposit.find({ user: { $in: managedClientIds } })
            .populate('user', 'firstname lastname email')
            .populate('account', 'mt5Account name')
            .sort({ createdAt: -1 })
            .limit(limit / 3)
            .lean();

        const recentWithdrawals = await Withdrawal.find({ user: { $in: managedClientIds } })
            .populate('user', 'firstname lastname email')
            .populate('account', 'mt5Account name')
            .sort({ createdAt: -1 })
            .limit(limit / 3)
            .lean();

        const transactions = [];
        recentDeposits.forEach(deposit => {
            transactions.push({
                id: deposit._id,
                type: 'Deposit',
                amount: deposit.amount,
                user: { name: `${deposit.user.firstname} ${deposit.user.lastname}`, email: deposit.user.email },
                account: deposit.account?.mt5Account || 'N/A',
                status: deposit.status,
                date: deposit.createdAt,
                paymentMethod: deposit.paymentType
            });
        });

        recentWithdrawals.forEach(withdrawal => {
            transactions.push({
                id: withdrawal._id,
                type: 'Withdrawal',
                amount: withdrawal.amount,
                user: { name: `${withdrawal.user.firstname} ${withdrawal.user.lastname}`, email: withdrawal.user.email },
                account: withdrawal.accountNumber,
                status: withdrawal.status,
                date: withdrawal.createdAt,
                paymentMethod: withdrawal.paymentMethod
            });
        });

        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
        res.status(200).json({ success: true, data: transactions.slice(0, limit) });
    } catch (error) {
        console.error('Error fetching transactions:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch transactions' });
    }
};

// Get daily stats (only for managed clients)
exports.getSubAdminDailyStats = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        const last30Days = [];
        const now = new Date();

        for (let i = 29; i >= 0; i--) {
            const date = new Date(now);
            date.setDate(date.getDate() - i);
            const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

            const clientsCount = await User.countDocuments({
                managedBy: subAdminId,
                role: 'client',
                createdAt: { $gte: startOfDay, $lt: endOfDay }
            });

            const depositsResult = await Deposit.aggregate([
                {
                    $match: {
                        status: 'Approved',
                        user: { $in: managedClientIds },
                        approvedDate: { $gte: startOfDay, $lt: endOfDay }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
            ]);

            last30Days.push({
                date: date.toISOString().split('T')[0],
                clients: clientsCount,
                deposits: depositsResult[0]?.total || 0,
                withdrawals: 0,
                transactions: depositsResult[0]?.count || 0,
                ibPartners: 0
            });
        }

        res.status(200).json({ success: true, data: last30Days });
    } catch (error) {
        console.error('Error fetching daily stats:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch daily stats' });
    }
};

// Get top performing clients (only managed clients)
exports.getSubAdminTopClients = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const limit = parseInt(req.query.limit) || 10;

        const managedClients = await User.find({
            managedBy: subAdminId,
            role: 'client'
        }).select('_id');
        const managedClientIds = managedClients.map(c => c._id);

        const topClients = await Deposit.aggregate([
            { $match: { status: 'Approved', user: { $in: managedClientIds } } },
            { $group: { _id: '$user', totalDeposited: { $sum: '$amount' }, depositCount: { $sum: 1 } } },
            { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
            { $unwind: '$user' },
            { $lookup: { from: 'accounts', localField: '_id', foreignField: 'user', as: 'accounts' } },
            {
                $project: {
                    _id: 1,
                    totalDeposited: 1,
                    depositCount: 1,
                    user: { firstname: 1, lastname: 1, email: 1, createdAt: 1 },
                    accountsCount: { $size: '$accounts' }
                }
            },
            { $sort: { totalDeposited: -1 } },
            { $limit: limit }
        ]);

        res.status(200).json({ success: true, data: topClients });
    } catch (error) {
        console.error('Error fetching top clients:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch top clients' });
    }
};