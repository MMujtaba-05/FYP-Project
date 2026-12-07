const express = require('express');
const t = require('../controllers/ticketController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.use(protect);

// Static paths before /:id so they are not captured as ticket IDs
router.post('/auto-assign', authorize('admin'), t.autoAssignTickets);

router
  .route('/')
  .get(t.getTickets)
  .post(authorize('citizen', 'admin'), upload.single('beforePhoto'), t.createTicket);

router
  .route('/:id')
  .get(t.getTicket)
  .delete(authorize('citizen', 'admin'), t.deleteTicket);

// Upvotes count affected residents, so only citizens can add them
router.post('/:id/vote', authorize('citizen'), t.voteTicket);

// Workers request jobs from the live map; an admin approves or declines
router.post('/:id/claim', authorize('worker'), t.requestClaim);
router.delete('/:id/claim', authorize('worker'), t.withdrawClaim);
router.put('/:id/claim/:workerId/approve', authorize('admin'), t.approveClaim);
router.put('/:id/claim/:workerId/reject', authorize('admin'), t.rejectClaim);
router.put('/:id/assign', authorize('admin'), t.assignTicket);
router.put('/:id/start', authorize('worker', 'admin'), t.startTicket);
router.put('/:id/complete', authorize('worker', 'admin'), upload.single('afterPhoto'), t.completeTicket);
router.put('/:id/resolve', authorize('citizen', 'admin'), t.resolveTicket);
router.put('/:id/reopen', authorize('citizen', 'admin'), t.reopenTicket);
router.post('/:id/escalate', authorize('worker', 'admin'), t.escalateTicket);
router.put('/:id/escalations/:escalationId', authorize('admin'), t.respondEscalation);
router.put('/:id/gear', authorize('worker', 'admin'), t.updateGear);
router.post('/:id/remind', authorize('admin'), t.remindWorker);

module.exports = router;
