require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');
const Account = require('../models/client/Account');

(async () => {
    console.log('🔄 Connecting to MongoDB...');
    try {
        await connectDB();
        console.log('✅ MongoDB connected successfully!');
    } catch (err) {
        console.error('❌ MongoDB connection failed:', err.message);
        process.exit(1);
    }

    const BASE_URL = process.env.MT5_API_URL;
    const MANAGER_INDEX = process.env.Manager_Index || 4;

    if (!BASE_URL) {
        console.error('❌ Missing MT5_API_URL in .env');
        process.exit(1);
    }

    try {
        console.log(`🌐 Fetching data from external API: ${BASE_URL}/GetUserList?Manager_Index=${MANAGER_INDEX}`);
        const { data } = await axios.get(`${BASE_URL}/GetUserList?Manager_Index=${MANAGER_INDEX}`);

        if (!data || !data.lstUsers) {
            console.error('❌ No user list found in API response:', data);
            process.exit(1);
        }

        const userCache = new Map();
        let createdUsers = 0;
        let createdAccounts = 0;
        let skippedAccounts = 0;
        let failedRecords = 0;

        for (const item of data.lstUsers) {
            try {
                const fullName = (item.First || '').trim();
                if (!fullName) {
                    console.log('⚠️ Skipping record with empty "First" field:', item);
                    continue;
                }

                // ✅ Split name logic
                const lastSpaceIndex = fullName.lastIndexOf(' ');
                let firstname = '';
                let lastname = '';

                if (lastSpaceIndex !== -1) {
                    firstname = fullName.substring(0, lastSpaceIndex).trim();
                    lastname = fullName.substring(lastSpaceIndex + 1).trim();
                } else {
                    firstname = fullName;
                    lastname = 'blank';
                }

                const email = `${firstname.replace(/\s+/g, '').toLowerCase()}${lastname ? lastname.toLowerCase() : ''}@gmail.com`;

                // Check cache or create user
                let userId;
                if (userCache.has(fullName)) {
                    userId = userCache.get(fullName);
                } else {
                    let user = await User.findOne({ email });
                    if (!user) {
                        user = new User({
                            firstname,
                            lastname,
                            email,
                            role: 'client',
                            password: 'Tradeviewex@123',
                            country: { name: 'india', state: 'delhi' },
                            phone: '9876543210',
                            dateofbirth: new Date(),
                            isEmailVerified: true,
                            status: 'activated',
                            referredBy: null,
                        });
                        await user.save();
                        createdUsers++;
                        console.log(`✅ Created user: ${firstname} ${lastname} (${email})`);
                    } else {
                        console.log(`ℹ️ User already exists: ${email}`);
                    }

                    userId = user._id;
                    userCache.set(fullName, userId);
                }

                // Avoid duplicate accounts
                const existingAccount = await Account.findOne({ mt5Account: item.MT5Account });
                if (existingAccount) {
                    console.log(`⚠️ Skipping existing MT5Account: ${item.MT5Account}`);
                    skippedAccounts++;
                    continue;
                }

                // Extract account type from Group_Name
                const groupParts = (item.Group_Name || '').split('\\');
                const accountType = groupParts.pop()?.trim() || 'Standard';

                // Create account
                const account = new Account({
                    user: userId,
                    mt5Account: item.MT5Account,
                    investor_pwd: 'Investor@123',
                    master_pwd: 'Master@123',
                    name: fullName,
                    leverage: item.Leverage || 100,
                    accountType: accountType.toUpperCase(),
                    groupName: item.Group_Name || '',
                    platform: 'FXC',
                    balance: item.Balance || 0,
                    equity: item.Equity || 0,
                    status: false,
                    managerIndex: '12',
                });

                await account.save();
                createdAccounts++;
                console.log(`✅ Created account for ${fullName} (MT5: ${item.MT5Account})`);

            } catch (err) {
                failedRecords++;
                console.error(`❌ Error processing record:
  Name: ${item.First || 'Unknown'}
  MT5Account: ${item.MT5Account || 'N/A'}
  Error: ${err.message}
  Stack: ${err.stack}
`);
            }
        }

        const totalApiUsers = data.lstUsers.length;
        const processed = createdAccounts + skippedAccounts;
        const possiblyFailed = totalApiUsers - processed;

        console.log('\n🎯 Seeding Summary:');
        console.log(`📊 API total users: ${totalApiUsers}`);
        console.log(`👤 Users created: ${createdUsers}`);
        console.log(`💼 Accounts created: ${createdAccounts}`);
        console.log(`⏭️ Skipped duplicates: ${skippedAccounts}`);
        console.log(`🚫 Failed records caught: ${failedRecords}`);
        console.log(`⚠️ Possibly unprocessed: ${possiblyFailed}`);

    } catch (err) {
        console.error('❌ API request or processing failed:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('🔌 MongoDB disconnected');
        console.log('MongoDB connection closed.');
    }
})();
