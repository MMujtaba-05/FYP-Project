const express = require('express');
const w = require('../controllers/workerController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/approvals', w.getApplicants);
router.put('/approvals/:id/approve', w.approveApplicant);
router.put('/approvals/:id/reject', w.rejectApplicant);

router.route('/').get(w.getWorkers).post(w.createWorker);
router.put('/:id', w.updateWorker);

module.exports = router;
