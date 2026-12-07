const express = require('express');
const a = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

router.route('/').get(a.getAdmins).post(a.createAdmin);

module.exports = router;
