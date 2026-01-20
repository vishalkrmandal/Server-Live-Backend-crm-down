const User = require('../../models/User');
const nodemailer = require('nodemailer');
const config = require('../../config/config');
const { customEmailTemplate } = require('../../utils/customEmailTemplates');
require('dotenv').config();

// Create transporter
const createTransporter = () => {
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: process.env.SMTP_PORT,
        secure: false,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    });
};

// Send mail to selected users
exports.sendMailToSelected = async (req, res) => {
    try {
        const { recipients, subject, content } = req.body;
        const files = req.files;

        if (!recipients || recipients.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'At least one recipient email is required'
            });
        }

        if (!subject || !content) {
            return res.status(400).json({
                success: false,
                message: 'Subject and content are required'
            });
        }

        const transporter = createTransporter();
        const attachments = files ? files.map(file => ({
            filename: file.originalname,
            path: file.path
        })) : [];

        // Send email to each recipient with personalized template
        const emailPromises = recipients.map(async (email) => {
            // Try to find user to get their name
            const user = await User.findOne({ email: email.toLowerCase() });
            const recipientName = user
                ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || email.split('@')[0]
                : email.split('@')[0];

            // Generate HTML email with template
            const htmlContent = customEmailTemplate(recipientName, content, subject);

            return transporter.sendMail({
                from: process.env.EMAIL_FROM,
                to: email,
                subject: subject,
                html: htmlContent,
                attachments: attachments
            });
        });

        await Promise.all(emailPromises);

        // Clean up uploaded files if any
        if (files) {
            const fs = require('fs');
            files.forEach(file => {
                fs.unlinkSync(file.path);
            });
        }

        res.status(200).json({
            success: true,
            message: `Email sent successfully to ${recipients.length} recipient(s)`
        });

    } catch (error) {
        console.error('Send mail error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send email',
            error: error.message
        });
    }
};

// Send mail to all users
exports.sendMailToAll = async (req, res) => {
    try {
        const { subject, content } = req.body;
        const files = req.files;

        if (!subject || !content) {
            return res.status(400).json({
                success: false,
                message: 'Subject and content are required'
            });
        }

        // Get all users with their names
        const users = await User.find({ role: 'client' }, 'email firstName lastName');

        if (users.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No users found in database'
            });
        }

        const transporter = createTransporter();
        const attachments = files ? files.map(file => ({
            filename: file.originalname,
            path: file.path
        })) : [];

        // Send email to all users with personalized template
        const emailPromises = users.map(user => {
            const recipientName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email.split('@')[0];

            // Generate HTML email with template
            const htmlContent = customEmailTemplate(recipientName, content, subject);

            return transporter.sendMail({
                from: process.env.EMAIL_FROM,
                to: user.email,
                subject: subject,
                html: htmlContent,
                attachments: attachments
            });
        });

        await Promise.all(emailPromises);

        // Clean up uploaded files if any
        if (files) {
            const fs = require('fs');
            files.forEach(file => {
                fs.unlinkSync(file.path);
            });
        }

        res.status(200).json({
            success: true,
            message: `Email sent successfully to ${users.length} users`
        });

    } catch (error) {
        console.error('Send mail to all error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send email',
            error: error.message
        });
    }
};

// Get all user emails for dropdown
exports.getAllUserEmails = async (req, res) => {
    try {
        console.log('Fetching all user emails...');

        // Include only fields that exist in User model
        const users = await User.find({ role: 'client' })
            .select('email firstname lastname')
            .sort({ firstname: 1, lastname: 1, email: 1 });

        // Format users to ensure we always have a display name
        const formattedUsers = users.map(user => {
            let displayName = '';
            // Build full name from firstname and lastname
            if (user.firstname || user.lastname) {
                displayName = `${user.firstname || ''} ${user.lastname || ''}`.trim();
            }
            // Fallback to email username if no name fields
            else {
                displayName = user.email.split('@')[0];
            }

            return {
                _id: user._id,
                email: user.email,
                name: displayName
            };
        });

        console.log(`Found ${formattedUsers.length} users`);

        res.status(200).json({
            success: true,
            count: formattedUsers.length,
            data: formattedUsers
        });

    } catch (error) {
        console.error('Get user emails error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch user emails',
            error: error.message
        });
    }
};