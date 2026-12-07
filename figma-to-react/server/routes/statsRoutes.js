const express = require('express');
const { getDashboardStats, getPublicStats, exportTickets, getSystemOverview } = require('../controllers/statsController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/public', getPublicStats); // login page headline numbers

router.use(protect);

router.get('/dashboard', getDashboardStats);
router.get('/export', authorize('admin'), exportTickets);
router.get('/system', authorize('admin'), getSystemOverview);

module.exports = router;
