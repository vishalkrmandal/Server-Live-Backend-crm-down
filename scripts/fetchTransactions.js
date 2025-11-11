// backend/scripts/fetchTransactions.js
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const path = require('path');
const axios = require('axios');
const mongoose = require('mongoose');
const connectDB = require('../config/db');

const Account = require('../models/client/Account');
const User = require('../models/User');
const Deposit = require('../models/Deposit');
const Withdrawal = require('../models/withdrawal');

const BASE_URL = process.env.MT5_API_URL;                           // e.g. https://api.infoapi.biz/api/mt5
const MANAGER_INDEX = process.env.Manager_Index || 4;

// Default window: from 2023-08-20 to end-of-today
function pad(n) { return String(n).padStart(2, '0'); }
function formatDateTime(d) {
    const yyyy = d.getFullYear();
    const MM = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mm = pad(d.getMinutes());
    const ss = pad(d.getSeconds());
    return `${yyyy}-${MM}-${dd} ${hh}:${mm}:${ss}`;
}

const START_TIME = '2023-08-20 00:00:00';
const END_TIME = (() => {
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    return formatDateTime(now);
})();

// CONSTANT defaults (as requested)
const DEFAULT_DEPOSIT = {
    paymentMethodId: '68a01d2f2f076527a6e6d441',
    paymentType: 'E-Wallet',
    proofOfPayment: '/uploads/deposits/deposit-proof-1761579306664-594669684.jpg',
    bonus: 0,
    status: 'Approved',
    transactionId: '316571857044',
    remarks: 'Congratulations',
};

const DEFAULT_WITHDRAWAL = {
    paymentMethod: 'bitcoin',
    eWalletDetails: { walletId: '46tggg', type: 'bitcoin' },
    status: 'Approved',
    remarks: 'Congratulations',
};

(async () => {
    console.log('🔄 Connecting to MongoDB...');
    try {
        await connectDB();
        console.log('✅ MongoDB connected');
    } catch (err) {
        console.error('❌ MongoDB connection failed:', err.message);
        process.exit(1);
    }

    if (!BASE_URL) {
        console.error('❌ MT5_API_URL missing in .env');
        process.exit(1);
    }

    let totalAccounts = 0;
    let apiCalls = 0;
    let depositsCreated = 0;
    let withdrawalsCreated = 0;
    let skippedZero = 0;
    let apiErrors = 0;
    let saveErrors = 0;

    try {
        // Load all accounts with their user field (ObjectId)
        const accounts = await Account.find({}).select('_id user mt5Account accountType');
        totalAccounts = accounts.length;
        console.log(`📦 Found ${totalAccounts} account(s) to process.`);

        for (const acc of accounts) {
            const mt5 = acc.mt5Account;
            const url = `${BASE_URL}/TransactionHistory?Manager_Index=${encodeURIComponent(
                MANAGER_INDEX
            )}&MT5Accont=${encodeURIComponent(
                mt5
            )}&StartTime=${encodeURIComponent(
                START_TIME
            )}&EndTime=${encodeURIComponent(END_TIME)}`;

            console.log(`\n🌐 [${++apiCalls}] Fetching transactions for MT5 ${mt5}`);
            try {
                const { data } = await axios.get(url);
                if (!Array.isArray(data)) {
                    console.error(`⚠️ Unexpected API response for MT5 ${mt5}:`, data);
                    apiErrors++;
                    continue;
                }

                if (!acc.user) {
                    console.warn(`⚠️ Account ${mt5} has no linked user ObjectId. Skipping inserts.`);
                    continue;
                }

                // Ensure the user exists (defensive)
                const userExists = await User.exists({ _id: acc.user });
                if (!userExists) {
                    console.warn(`⚠️ Linked user ${acc.user} not found for account ${mt5}. Skipping.`);
                    continue;
                }

                for (const t of data) {
                    try {
                        const profit = Number(t?.Profit ?? 0);
                        if (!profit) {
                            skippedZero++;
                            continue; // ignore zero movements
                        }

                        const absAmount = Math.abs(profit);
                        const now = new Date();

                        if (profit > 0) {
                            // ➕ Deposit
                            const depDoc = new Deposit({
                                user: acc.user,                              // from account.user
                                account: acc._id,                            // account _id
                                amount: absAmount,                           // absolute value
                                planType: undefined,                         // not provided
                                paymentMethod: new mongoose.Types.ObjectId(DEFAULT_DEPOSIT.paymentMethodId),
                                paymentType: DEFAULT_DEPOSIT.paymentType,
                                proofOfPayment: DEFAULT_DEPOSIT.proofOfPayment,
                                accountNumber: String(mt5),                  // mt5 account number
                                bonus: DEFAULT_DEPOSIT.bonus,
                                status: DEFAULT_DEPOSIT.status,
                                transactionId: DEFAULT_DEPOSIT.transactionId,
                                remarks: DEFAULT_DEPOSIT.remarks,
                                requestedDate: now,
                                approvedDate: now,
                            });

                            await depDoc.save();
                            depositsCreated++;
                            console.log(`✅ Deposit +${absAmount} saved for MT5 ${mt5} (Deal: ${t?.Deal ?? 'N/A'})`);
                        } else {
                            // ➖ Withdrawal
                            const withDoc = new Withdrawal({
                                user: acc.user,                               // from account.user
                                account: acc._id,                             // account _id
                                accountNumber: String(t?.Login ?? mt5),       // from API login
                                accountType: String(acc.accountType || '').toUpperCase(), // ALL CAPS
                                amount: absAmount,
                                paymentMethod: DEFAULT_WITHDRAWAL.paymentMethod,
                                eWalletDetails: DEFAULT_WITHDRAWAL.eWalletDetails,
                                status: DEFAULT_WITHDRAWAL.status,
                                requestedDate: now,
                                approvedDate: now,
                                remarks: DEFAULT_WITHDRAWAL.remarks,
                            });

                            await withDoc.save();
                            withdrawalsCreated++;
                            console.log(`✅ Withdrawal -${absAmount} saved for MT5 ${mt5} (Deal: ${t?.Deal ?? 'N/A'})`);
                        }
                    } catch (saveErr) {
                        saveErrors++;
                        console.error(`❌ Save error for MT5 ${mt5} (Deal: ${t?.Deal ?? 'N/A'}):
  Error: ${saveErr.message}
  Stack: ${saveErr.stack}`);
                    }
                }
            } catch (apiErr) {
                apiErrors++;
                console.error(`❌ API error for MT5 ${mt5}:
  URL: ${url}
  Error: ${apiErr.message}
  Stack: ${apiErr.stack}`);
            }
        }

        console.log('\n📊 Summary');
        console.log(`• Accounts processed: ${totalAccounts}`);
        console.log(`• API calls made: ${apiCalls}`);
        console.log(`• Deposits created: ${depositsCreated}`);
        console.log(`• Withdrawals created: ${withdrawalsCreated}`);
        console.log(`• Skipped zero-profit rows: ${skippedZero}`);
        console.log(`• API errors: ${apiErrors}`);
        console.log(`• Save errors: ${saveErrors}`);
    } catch (err) {
        console.error('❌ Fatal error:', err.message, '\n', err.stack);
    } finally {
        await mongoose.disconnect();
        console.log('🔌 MongoDB disconnected');
    }
})();
