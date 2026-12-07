const express = require('express');
const s = require('../controllers/supportController');
const { protect, authorize } = require('../middleware/authMiddleware');

const { supportLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.post('/', supportLimiter, s.createRequest); // public (links the user automatically when logged in)
router.get('/mine', protect, s.getMyRequests);
router.get('/', protect, authorize('admin'), s.getRequests);
router.put('/:id', protect, authorize('admin'), s.updateRequest);

module.exports = router;
