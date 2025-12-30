// Backend/controllers/subadmin/subAdminClientController.js
const User = require('../../models/User');
const Profile = require('../../models/client/Profile');
const bcrypt = require('bcryptjs');
const Account = require('../../models/client/Account');
const IBClientConfiguration = require('../../models/client/IBClientConfiguration');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// @desc    Get all managed clients for sub-admin
// @route   GET /api/subadmin/clients
// @access  Private (subadmin)
exports.getAllManagedClients = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Get only clients managed by this sub-admin
        const users = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('-passwordResetToken -passwordResetExpires -emailVerificationToken -emailVerificationExpires')
            .sort({ createdAt: -1 });

        // Get all profiles
        const profiles = await Profile.find();

        // Get all IB configurations
        const ibConfigurations = await IBClientConfiguration.find();

        // Map profiles to users
        const clients = users.map(user => {
            const profile = profiles.find(profile => profile.user.toString() === user._id.toString());

            return {
                id: user._id,
                name: `${user.firstname} ${user.lastname}`,
                email: user.email,
                firstname: user.firstname,
                lastname: user.lastname,
                country: user.country,
                phone: user.phone,
                dateofbirth: user.dateofbirth,
                isEmailVerified: user.isEmailVerified,
                createdAt: user.createdAt,
                status: user.status || 'activated',
                kycVerified: profile ? profile.kycVerified : false,
                kycStatus: profile ? profile.kycStatus : 'unverified',
                kycRejectReason: profile ? profile.kycRejectReason : null,
                ibPartner: (() => {
                    const ibConfig = ibConfigurations.find(config => config.userId.toString() === user._id.toString());
                    if (ibConfig && ibConfig.referralCode) {
                        return 'active';
                    } else if (ibConfig) {
                        return 'inactive';
                    }
                    return 'None';
                })(),
                accountNumber: profile ? (profile.walletDetails?.accountNumber || '') : '',
                educationLevel: profile ? profile.educationLevel : '',
                otherEducation: profile ? profile.otherEducation : '',
                idDocument: profile ? profile.idDocument : '',
                address1Document: profile ? profile.address1Document : '',
                address2Document: profile ? profile.address2Document : '',
                bankDetails: profile ? profile.bankDetails : {},
                walletDetails: profile ? profile.walletDetails : {}
            };
        });

        res.status(200).json({
            success: true,
            count: clients.length,
            data: clients
        });
    } catch (error) {
        console.error('Get managed clients error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching managed clients'
        });
    }
};

// @desc    Get managed client details
// @route   GET /api/subadmin/clients/:id
// @access  Private (subadmin)
exports.getManagedClientDetails = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        console.log(`Sub-admin ${subAdminId} is fetching details for client ${req.params.id}`);

        const user = await User.findOne({
            _id: req.params.id,
            managedBy: subAdminId
        }).select('-passwordResetToken -passwordResetExpires -emailVerificationToken -emailVerificationExpires');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Client not found or not managed by you'
            });
        }

        // Get client profile
        const profile = await Profile.findOne({ user: req.params.id });

        // Get IB configuration
        const ibConfig = await IBClientConfiguration.findOne({ userId: req.params.id });

        const client = {
            id: user._id,
            firstname: user.firstname,
            lastname: user.lastname,
            email: user.email,
            country: user.country,
            phone: user.phone,
            dateofbirth: user.dateofbirth,
            isEmailVerified: user.isEmailVerified,
            status: user.status || 'activated',
            kycVerified: profile ? profile.kycVerified : false,
            kycStatus: profile ? profile.kycStatus : 'unverified',
            kycRejectReason: profile ? profile.kycRejectReason : null,
            ibPartner: (() => {
                if (ibConfig && ibConfig.referralCode) {
                    return 'active';
                } else if (ibConfig) {
                    return 'inactive';
                }
                return 'None';
            })(),
            educationLevel: profile ? profile.educationLevel : '',
            otherEducation: profile ? profile.otherEducation : '',
            idDocument: profile ? profile.idDocument : '',
            address1Document: profile ? profile.address1Document : '',
            address2Document: profile ? profile.address2Document : '',
            bankDetails: profile ? profile.bankDetails : {},
            walletDetails: profile ? profile.walletDetails : {}
        };

        res.status(200).json({
            success: true,
            data: client
        });
    } catch (error) {
        console.error('Get managed client details error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching client details'
        });
    }
};

// @desc    Update managed client
// @route   PUT /api/subadmin/clients/:id
// @access  Private (subadmin)
exports.updateManagedClient = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Verify client is managed by this sub-admin
        const clientCheck = await User.findOne({
            _id: req.params.id,
            managedBy: subAdminId
        });

        if (!clientCheck) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only update clients you manage.'
            });
        }

        // Validate KYC rejection reason
        if (req.body.kycStatus === 'rejected' && !req.body.kycRejectReason) {
            return res.status(400).json({
                success: false,
                message: 'Rejection reason is required when KYC status is rejected'
            });
        }

        // Update user details
        const userUpdateData = {
            firstname: req.body.firstname,
            lastname: req.body.lastname,
            email: req.body.email,
            isEmailVerified: req.body.isEmailVerified,
            country: req.body.country,
            phone: req.body.phone,
            dateofbirth: req.body.dateofbirth,
            updatedAt: Date.now()
        };

        const user = await User.findByIdAndUpdate(req.params.id, userUpdateData, {
            new: true,
            runValidators: true
        });

        // Update profile
        let profile = await Profile.findOne({ user: req.params.id });

        const profileUpdateData = {
            kycVerified: req.body.kycVerified,
            kycStatus: req.body.kycStatus || 'unverified',
            kycRejectReason: req.body.kycStatus === 'rejected' ? req.body.kycRejectReason : null,
            ibPartner: req.body.ibPartner,
            updatedAt: Date.now()
        };

        if (req.body.educationLevel && req.body.educationLevel.trim() !== '') {
            profileUpdateData.educationLevel = req.body.educationLevel;
            if (req.body.educationLevel === 'other') {
                profileUpdateData.otherEducation = req.body.otherEducation;
            }
        }

        if (req.body.bankDetails) {
            profileUpdateData.bankDetails = req.body.bankDetails;
        }

        if (req.body.walletDetails) {
            profileUpdateData.walletDetails = req.body.walletDetails;
        }

        if (profile) {
            profile = await Profile.findOneAndUpdate({ user: req.params.id }, profileUpdateData, {
                new: true,
                runValidators: true
            });
        } else {
            profileUpdateData.user = req.params.id;
            profile = await Profile.create(profileUpdateData);
        }

        console.log(`Sub-admin ${subAdminId} updated client ${req.params.id}`);

        res.status(200).json({
            success: true,
            message: 'Client updated successfully',
            data: { user, profile }
        });
    } catch (error) {
        console.error('Update managed client error:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating client'
        });
    }
};

// @desc    Update managed client password
// @route   PUT /api/subadmin/clients/:id/update-password
// @access  Private (subadmin)
exports.updateManagedClientPassword = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const { password } = req.body;

        // Verify client is managed by this sub-admin
        const clientCheck = await User.findOne({
            _id: req.params.id,
            managedBy: subAdminId
        });

        if (!clientCheck) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only update clients you manage.'
            });
        }

        // Hash password
        const salt = await bcrypt.genSalt(12);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Update user password
        await User.findByIdAndUpdate(req.params.id, {
            password: hashedPassword,
            updatedAt: Date.now()
        });

        // Update profile with encrypted password
        let profile = await Profile.findOne({ user: req.params.id });
        const encryptedPassword = Buffer.from(password).toString('base64');

        if (profile) {
            await Profile.findOneAndUpdate({ user: req.params.id }, {
                password: encryptedPassword,
                updatedAt: Date.now()
            });
        } else {
            await Profile.create({
                user: req.params.id,
                password: encryptedPassword
            });
        }

        console.log(`Sub-admin ${subAdminId} updated password for client ${req.params.id}`);

        res.status(200).json({
            success: true,
            message: 'Password updated successfully'
        });
    } catch (error) {
        console.error('Update managed client password error:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating password'
        });
    }
};

// @desc    Get managed client password
// @route   GET /api/subadmin/clients/:id/password
// @access  Private (subadmin)
exports.getManagedClientPassword = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Verify client is managed by this sub-admin
        const clientCheck = await User.findOne({
            _id: req.params.id,
            managedBy: subAdminId
        });

        if (!clientCheck) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only view clients you manage.'
            });
        }

        const profile = await Profile.findOne({ user: req.params.id });

        if (!profile || !profile.password) {
            return res.status(404).json({
                success: false,
                message: 'Password not found'
            });
        }

        // Decrypt password
        const decryptedPassword = Buffer.from(profile.password, 'base64').toString('utf-8');

        res.status(200).json({
            success: true,
            password: decryptedPassword
        });
    } catch (error) {
        console.error('Get managed client password error:', error);
        res.status(500).json({
            success: false,
            message: 'Error getting password'
        });
    }
};

// @desc    Suspend managed client
// @route   PUT /api/subadmin/clients/:id/suspend
// @access  Private (subadmin)
exports.suspendManagedClient = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Verify and update
        const user = await User.findOneAndUpdate(
            { _id: req.params.id, managedBy: subAdminId },
            { status: 'suspended', updatedAt: Date.now() },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Client not found or not managed by you'
            });
        }

        console.log(`Sub-admin ${subAdminId} suspended client ${req.params.id}`);

        res.status(200).json({
            success: true,
            message: 'Client suspended successfully'
        });
    } catch (error) {
        console.error('Suspend managed client error:', error);
        res.status(500).json({
            success: false,
            message: 'Error suspending client'
        });
    }
};

// @desc    Activate managed client
// @route   PUT /api/subadmin/clients/:id/activate
// @access  Private (subadmin)
exports.activateManagedClient = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Verify and update
        const user = await User.findOneAndUpdate(
            { _id: req.params.id, managedBy: subAdminId },
            { status: 'activated', updatedAt: Date.now() },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Client not found or not managed by you'
            });
        }

        console.log(`Sub-admin ${subAdminId} activated client ${req.params.id}`);

        res.status(200).json({
            success: true,
            message: 'Client activated successfully'
        });
    } catch (error) {
        console.error('Activate managed client error:', error);
        res.status(500).json({
            success: false,
            message: 'Error activating client'
        });
    }
};

// @desc    Get accounts for managed client
// @route   GET /api/subadmin/clients/users/:userId/accounts
// @access  Private (subadmin)
exports.getManagedClientAccounts = async (req, res) => {
    try {
        const subAdminId = req.user.id;
        const { userId } = req.params;

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'User ID is required'
            });
        }

        // Verify client is managed by this sub-admin
        const client = await User.findOne({
            _id: userId,
            managedBy: subAdminId
        });

        if (!client) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. You can only view accounts of clients you manage.'
            });
        }

        const accounts = await Account.find({ user: userId })
            .select('mt5Account name accountType leverage balance equity profit managerIndex')
            .sort({ createdAt: -1 });

        if (accounts.length === 0) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        try {
            // Group accounts by manager index
            const accountsByManager = {};
            accounts.forEach(account => {
                const managerIndex = account.managerIndex || '3';
                if (!accountsByManager[managerIndex]) {
                    accountsByManager[managerIndex] = [];
                }
                accountsByManager[managerIndex].push({
                    mt5Account: parseInt(account.mt5Account),
                    accountId: account._id
                });
            });

            // Fetch updated info from MT5 API
            const axios = require('axios');
            for (const [managerIndex, managerAccounts] of Object.entries(accountsByManager)) {
                const mt5AccountNumbers = managerAccounts.map(acc => acc.mt5Account);
                const apiUrl = `${process.env.MT5_API_URL}/GetUserInfoByAccounts`;
                const requestData = {
                    Manager_Index: parseInt(managerIndex),
                    MT5Accounts: mt5AccountNumbers
                };

                try {
                    const response = await axios.post(apiUrl, requestData, {
                        headers: { 'Content-Type': 'application/json' }
                    });

                    if (response.data && Array.isArray(response.data)) {
                        await Promise.all(response.data.map(async (userInfo) => {
                            const mt5Account = userInfo.MT5Account || userInfo.Login || userInfo.login;
                            const balance = userInfo.Balance || userInfo.balance || 0;
                            const equity = userInfo.Equity || userInfo.equity || 0;

                            if (mt5Account) {
                                const accountMapping = managerAccounts.find(acc => acc.mt5Account === mt5Account);
                                if (accountMapping) {
                                    await Account.findByIdAndUpdate(
                                        accountMapping.accountId,
                                        { balance, equity },
                                        { new: true }
                                    );
                                }
                            }
                        }));
                    }
                } catch (apiError) {
                    console.error(`API Error for Manager ${managerIndex}:`, apiError.message);
                }
            }

            // Fetch updated accounts
            const updatedAccounts = await Account.find({ user: userId })
                .select('mt5Account name accountType leverage balance equity profit')
                .sort({ createdAt: -1 });

            res.status(200).json({
                success: true,
                count: updatedAccounts.length,
                data: updatedAccounts
            });

        } catch (apiError) {
            console.error('MT5 API Error:', apiError.message);
            res.status(200).json({
                success: true,
                count: accounts.length,
                data: accounts,
                warning: 'Account balances may not be up to date due to API error'
            });
        }

    } catch (error) {
        console.error('Error fetching managed client accounts:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch client accounts'
        });
    }
};

// @desc    Export managed clients to Excel
// @route   GET /api/subadmin/clients/export/excel
// @access  Private (subadmin)
exports.exportManagedClientsToExcel = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Get managed clients only
        const users = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('-password -passwordResetToken -passwordResetExpires -emailVerificationToken -emailVerificationExpires');

        const profiles = await Profile.find();

        const clientsData = users.map(user => {
            const profile = profiles.find(profile => profile.user.toString() === user._id.toString());
            return {
                'Name': `${user.firstname} ${user.lastname}`,
                'Email': user.email,
                'Account Number': profile?.walletDetails?.accountNumber || '',
                'Email Verified': user.isEmailVerified ? 'Yes' : 'No',
                'KYC Verified': profile?.kycVerified ? 'Yes' : 'No',
                'Country': user.country.name,
                'State': user.country.state,
                'IB Partner': profile?.ibPartner || 'None',
                'Status': user.status || 'activated'
            };
        });

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Managed Clients');

        const headers = Object.keys(clientsData[0] || {});
        worksheet.columns = headers.map(header => ({ header, key: header, width: 20 }));
        worksheet.addRows(clientsData);

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
        };

        const tempFilePath = path.join(__dirname, '../../temp', `managed-clients-${subAdminId}.xlsx`);
        const tempDir = path.dirname(tempFilePath);

        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        await workbook.xlsx.writeFile(tempFilePath);

        res.download(tempFilePath, 'managed-clients.xlsx', (err) => {
            fs.unlink(tempFilePath, (unlinkErr) => {
                if (unlinkErr) console.error('Error deleting temp file:', unlinkErr);
            });
            if (err) {
                console.error('Error sending file:', err);
                res.status(500).json({
                    success: false,
                    message: 'Error generating Excel file'
                });
            }
        });
    } catch (error) {
        console.error('Export to Excel error:', error);
        res.status(500).json({
            success: false,
            message: 'Error exporting to Excel'
        });
    }
};

// @desc    Export managed clients to PDF
// @route   GET /api/subadmin/clients/export/pdf
// @access  Private (subadmin)
exports.exportManagedClientsToPdf = async (req, res) => {
    try {
        const subAdminId = req.user.id;

        // Get managed clients only
        const users = await User.find({
            role: 'client',
            managedBy: subAdminId
        }).select('-password -passwordResetToken -passwordResetExpires -emailVerificationToken -emailVerificationExpires');

        const profiles = await Profile.find();

        const doc = new PDFDocument({
            margin: 20,
            bufferPages: true,
            size: 'A4',
            layout: 'landscape'
        });

        const tempFilePath = path.join(__dirname, '../../temp', `managed-clients-${subAdminId}.pdf`);
        const tempDir = path.dirname(tempFilePath);

        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const stream = fs.createWriteStream(tempFilePath);
        doc.pipe(stream);

        // Add title
        doc.font('Helvetica-Bold').fontSize(18).fillColor('#003366')
            .text('Managed Clients List', { align: 'center' });
        doc.fontSize(9).fillColor('#666666')
            .text(`Generated on: ${new Date().toLocaleDateString()}`, { align: 'center' });
        doc.moveDown(1);

        // Table configuration
        const tableTop = 80;
        const tableHeaders = ['Name', 'Email', 'Account No.', 'Email Verified', 'KYC Verified', 'Country', 'IB Partner', 'Status'];
        const availableWidth = doc.page.width - (2 * doc.page.margins.left);
        const colWidths = [
            Math.floor(availableWidth * 0.15),
            Math.floor(availableWidth * 0.20),
            Math.floor(availableWidth * 0.15),
            Math.floor(availableWidth * 0.10),
            Math.floor(availableWidth * 0.10),
            Math.floor(availableWidth * 0.10),
            Math.floor(availableWidth * 0.10),
            Math.floor(availableWidth * 0.10)
        ];

        const tableWidth = colWidths.reduce((sum, width) => sum + width, 0);
        const cellPadding = 5;
        const lineHeight = 20;
        const fontSize = 8;

        // Draw header
        doc.fillColor('#003366').rect(doc.page.margins.left, tableTop, tableWidth, lineHeight).fill();
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(fontSize);
        let xPos = doc.page.margins.left + cellPadding;

        tableHeaders.forEach((header, i) => {
            doc.text(header, xPos, tableTop + cellPadding, {
                width: colWidths[i] - (2 * cellPadding),
                align: 'left'
            });
            xPos += colWidths[i];
        });

        let currentY = tableTop + lineHeight;

        // Draw rows
        users.forEach((user, rowIndex) => {
            const profile = profiles.find(p => p.user.toString() === user._id.toString());
            const row = [
                `${user.firstname} ${user.lastname}`.substring(0, 25),
                user.email.substring(0, 30),
                profile?.walletDetails?.accountNumber?.substring(0, 15) || '',
                user.isEmailVerified ? 'Yes' : 'No',
                profile?.kycVerified ? 'Yes' : 'No',
                user.country.name.substring(0, 15),
                (profile?.ibPartner || 'None').substring(0, 15),
                user.status || 'activated'
            ];

            // Background
            doc.fillColor(rowIndex % 2 === 0 ? '#f2f2f2' : '#ffffff')
                .rect(doc.page.margins.left, currentY, tableWidth, lineHeight).fill();

            // Text
            doc.fillColor('#333333').font('Helvetica').fontSize(fontSize);
            xPos = doc.page.margins.left + cellPadding;

            row.forEach((cell, i) => {
                doc.text(cell, xPos, currentY + cellPadding, {
                    width: colWidths[i] - (2 * cellPadding),
                    align: 'left'
                });
                xPos += colWidths[i];
            });

            currentY += lineHeight;
        });

        doc.end();

        stream.on('finish', () => {
            res.download(tempFilePath, 'managed-clients.pdf', (err) => {
                fs.unlink(tempFilePath, (unlinkErr) => {
                    if (unlinkErr) console.error('Error deleting temp file:', unlinkErr);
                });
                if (err) {
                    console.error('Error sending file:', err);
                    res.status(500).json({
                        success: false,
                        message: 'Error generating PDF file'
                    });
                }
            });
        });
    } catch (error) {
        console.error('Export to PDF error:', error);
        res.status(500).json({
            success: false,
            message: 'Error exporting to PDF'
        });
    }
};
