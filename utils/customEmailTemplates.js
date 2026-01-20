const config = require('../config/config');
require('dotenv').config();

// Get site configuration
const getSiteConfig = () => ({
    siteName: process.env.SITE_NAME || 'Hjglobalfx',
    website: process.env.CLIENT_URL || 'https://Hjglobalfx.com',
    supportEmail: process.env.EMAIL_FROM || 'support@Hjglobalfx.com',
    year: new Date().getFullYear()
});

// Base email template wrapper
const emailWrapper = (content, subject) => {
    const siteConfig = getSiteConfig();

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${subject}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            background-color: #f4f4f4;
        }
        .email-container {
            max-width: 600px;
            margin: 20px auto;
            background-color: #ffffff;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        .email-header {
            background: linear-gradient(135deg, #5b6fd8 0%, #8b5fb8 100%);
            color: #ffffff;
            padding: 40px 30px;
            text-align: center;
        }
        .email-header h1 {
            font-size: 28px;
            font-weight: 600;
            margin: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
        }
        .email-header h1::before {
            content: "🔔";
            font-size: 32px;
        }
        .email-subtitle {
            font-size: 16px;
            font-weight: 400;
            margin-top: 10px;
            opacity: 0.95;
        }
        .email-body {
            padding: 40px 30px;
            color: #333;
        }
        .email-body p {
            margin-bottom: 15px;
            font-size: 15px;
            line-height: 1.6;
        }
        .email-body strong {
            color: #5b6fd8;
            font-weight: 600;
        }
        .greeting {
            font-size: 16px;
            margin-bottom: 20px;
            color: #333;
        }
        .signature {
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #e0e0e0;
        }
        .signature p {
            margin-bottom: 5px;
        }
        .warning-box {
            background-color: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            margin: 20px 0;
            border-radius: 4px;
        }
        .risk-warning {
            color: #dc3545;
            font-weight: 600;
            margin-bottom: 10px;
            font-size: 14px;
        }
        .disclaimer {
            color: #666;
            font-size: 13px;
            line-height: 1.5;
        }
        .email-footer {
            background: linear-gradient(135deg, #5b6fd8 0%, #8b5fb8 100%);
            color: #ffffff;
            padding: 25px 30px;
            text-align: center;
        }
        .footer-links {
            margin-bottom: 15px;
            font-size: 14px;
        }
        .footer-links a {
            color: #ffffff;
            text-decoration: none;
            margin: 0 5px;
        }
        .footer-links span {
            color: #ffffff;
            margin: 0 5px;
        }
        .copyright {
            font-size: 13px;
            color: #e8e9ff;
            margin-top: 10px;
        }
        .divider {
            height: 1px;
            background-color: #e0e0e0;
            margin: 20px 0;
        }
    </style>
</head>
<body>
    <div class="email-container">
        <!-- Header -->
        <div class="email-header">
            <h1>${subject}</h1>
        </div>
        
        <!-- Body -->
        <div class="email-body">
            ${content}
            
            <!-- Risk Warning Box -->
            <div class="warning-box">
                <p class="risk-warning">Risk Warning:</p>
                <p class="disclaimer">
                    Trading CFDs carries high risk and may result in losses beyond your initial investment. 
                    Trade only with money you can afford to lose and understand the risks.
                </p>
                <div class="divider"></div>
                <p class="disclaimer">
                    Our services are not for U.S. citizens or in jurisdictions where they violate local laws.
                </p>
            </div>
        </div>
        
        <!-- Footer -->
        <div class="email-footer">
            <div class="footer-links">
                <span><strong>Website:</strong> <a href="${siteConfig.website}">${siteConfig.website.replace('https://', '')}</a></span>
                <span>|</span>
                <span><strong>E-mail:</strong> <a href="mailto:${siteConfig.supportEmail}">${siteConfig.supportEmail}</a></span>
            </div>
            <div class="copyright">
                © ${siteConfig.year} ${siteConfig.siteName}. All Rights Reserved
            </div>
        </div>
    </div>
</body>
</html>
  `;
};

// Custom email template - allows admin to write content with recipient name
const customEmailTemplate = (recipientName, content, subject) => {
    const greeting = recipientName ? `Dear ${recipientName},` : 'Dear Valued Customer,';

    const emailContent = `
    <p class="greeting">${greeting}</p>
    ${content}
    <div class="signature">
        <p>Best regards,</p>
        <p>The ${process.env.SITE_NAME || 'Hjglobalfx'} Team</p>
    </div>
  `;

    return emailWrapper(emailContent, subject);
};

module.exports = {
    emailWrapper,
    customEmailTemplate
};