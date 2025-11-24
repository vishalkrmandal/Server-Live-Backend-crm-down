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

    // ---------------------------------------
    // EMAIL VALIDATION + AUTO GENERATION LOGIC
    // ---------------------------------------

    let emailFromApiCount = 0;
    let emailGeneratedCount = 0;

    function cleanForEmail(str) {
        return (str || "")
            .toLowerCase()
            .normalize("NFD")                          // remove unicode accents
            .replace(/[\u0300-\u036f]/g, "")          // remove combining marks
            .replace(/[^a-z0-9]/g, "")                // keep ONLY a–z and 0–9
            .trim();
    }

    function generateEmail(firstname, lastname) {
        const cleanFirst = cleanForEmail(firstname);
        const cleanLast = cleanForEmail(lastname);

        // Both firstname and lastname empty? → fallback
        const finalFirst = cleanFirst || "user";
        const finalLast = cleanLast || Math.floor(Math.random() * 99999);

        return `${finalFirst}${finalLast}@gmail.com`;  // always valid for your regex
    }

    function getValidEmail(email, firstname, lastname) {
        email = (email || "").trim().toLowerCase();
        const strictRegex = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/;

        if (email && strictRegex.test(email)) {
            emailFromApiCount++;
            return email;
        }

        emailGeneratedCount++;
        return generateEmail(firstname, lastname);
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
                let firstname = '';
                let lastname = '';

                const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                const nameIsEmail = isValidEmail.test(fullName);

                // --- CASE 1: If First is an email → extract name from email ---
                if (nameIsEmail) {
                    firstname = fullName.split("@")[0];   // before @
                    lastname = "blank";
                }

                // --- CASE 2: Normal name using YOUR ORIGINAL SPLIT LOGIC ---
                else {
                    const lastSpaceIndex = fullName.lastIndexOf(" ");

                    if (lastSpaceIndex !== -1) {
                        firstname = fullName.substring(0, lastSpaceIndex).trim();
                        lastname = fullName.substring(lastSpaceIndex + 1).trim();
                    } else {
                        firstname = fullName;
                        lastname = "blank";
                    }
                }

                // -----------------------------
                // EMAIL VALIDATION + GENERATION
                // -----------------------------
                let email = getValidEmail(item.EmailID, firstname, lastname);

                // Extract & clean phone
                let phone = (item.Phone || "")
                    .toString()
                    .replace(/[\s\-\(\)]/g, "")   // remove space, dash, brackets
                    .replace(/^00/, "+")          // handle 00 prefix
                    .trim();

                // Add + if missing but looks like country code
                if (phone && !phone.startsWith("+") && phone.length > 10) {
                    phone = "+" + phone;
                }

                // Fallback
                if (!phone || phone.length < 10) {
                    phone = "9876543210";
                }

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
                            password: 'Fxtradehube@123',
                            country: { name: 'india', state: 'delhi' },
                            phone: phone,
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
                const accountType = groupParts.pop()?.trim() || 'STANDARD';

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
                    platform: 'Auro Markets Ltd.',
                    balance: item.Balance || 0,
                    equity: item.Equity || 0,
                    status: false,
                    managerIndex: `${process.env.Manager_Index}`,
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

        console.log('\n📧 Email Report:');
        console.log(`   ✔ Valid emails from API: ${emailFromApiCount}`);
        console.log(`   ✔ Generated emails (missing/invalid): ${emailGeneratedCount}`);

    } catch (err) {
        console.error('❌ API request or processing failed:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('🔌 MongoDB disconnected');
        console.log('MongoDB connection closed.');
    }
})();
