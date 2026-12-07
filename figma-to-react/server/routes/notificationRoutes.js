const express = require('express');
const n = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/', n.getNotifications);
router.put('/read-all', n.markAllRead);
router.put('/ticket/:ticketId/read', n.markTicketRead);
router.put('/:id/read', n.markRead);

module.exports = router;
