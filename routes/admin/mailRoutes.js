const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { protect, authorize } = require('../../middlewares/auth');
const {
    sendMailToSelected,
    sendMailToAll,
    getAllUserEmails
} = require('../../controllers/admin/mailController');

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/mail-attachments/');
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: function (req, file, cb) {
        // Allow common file types
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|xls|xlsx|txt/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Invalid file type'));
        }
    }
});

// All routes are protected and require admin/superadmin role
router.use(protect);
router.use(authorize('admin', 'superadmin'));

// Get all user emails
router.get('/users', getAllUserEmails);

// Send mail to selected users
router.post('/send-selected', upload.array('attachments', 5), sendMailToSelected);

// Send mail to all users
router.post('/send-all', upload.array('attachments', 5), sendMailToAll);

module.exports = router;