const Ticket = require('../models/Ticket');
const User = require('../models/User');
const { ticketToClient } = require('../utils/serializers');

// GET /api/stats/dashboard
exports.getDashboardStats = async (req, res) => {
  const [byStatus, byCategory, ratingAgg, workerCount, citizenCount] = await Promise.all([
    Ticket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Ticket.aggregate([
      {
        $group: {
          _id: '$category',
          total: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $eq: ['$status', 'RESOLVED'] }, 1, 0] } },
          upvotes: { $sum: '$upvotes' },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Ticket.aggregate([
      { $match: { status: 'RESOLVED', rating: { $gt: 0 } } },
      { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]),
    User.countDocuments({ role: 'worker', 'workerDetails.approvalStatus': 'approved' }),
    User.countDocuments({ role: 'citizen' }),
  ]);

  const statusStats = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const total = byStatus.reduce((sum, s) => sum + s.count, 0);
  const resolvedCount = statusStats.RESOLVED || 0;

  res.json({
    success: true,
    totalCount: total,
    activeCount: total - resolvedCount,
    resolvedCount,
    avgRating: ratingAgg[0] ? ratingAgg[0].avg.toFixed(1) : '0.0',
    ratedCount: ratingAgg[0]?.count || 0,
    resolutionRate: total ? Math.round((resolvedCount / total) * 100) : 0,
    statusStats,
    categoryStats: byCategory.map((c) => ({
      category: c._id,
      total: c.total,
      resolved: c.resolved,
      upvotes: c.upvotes,
    })),
    workerCount,
    citizenCount,
  });
};

// GET /api/stats/public  (no auth) — headline numbers for the login page
exports.getPublicStats = async (req, res) => {
  const [citizenCount, total, resolved, dispatched] = await Promise.all([
    User.countDocuments({ role: 'citizen' }),
    Ticket.countDocuments(),
    Ticket.countDocuments({ status: 'RESOLVED' }),
    // Filing -> first assignment lag, from each ticket's audit trail
    Ticket.aggregate([
      { $unwind: '$updates' },
      { $match: { 'updates.title': { $regex: '^Assigned to ' } } },
      { $group: { _id: '$_id', createdAt: { $first: '$createdAt' }, assignedAt: { $min: '$updates.time' } } },
      { $project: { lagHours: { $divide: [{ $subtract: ['$assignedAt', '$createdAt'] }, 3600000] } } },
      { $match: { lagHours: { $gte: 0 } } },
      { $group: { _id: null, avg: { $avg: '$lagHours' } } },
    ]),
  ]);
  res.json({
    success: true,
    citizenCount,
    totalCount: total,
    resolutionRate: total ? Math.round((resolved / total) * 100) : 0,
    avgResponseHours: dispatched[0] ? Number(dispatched[0].avg.toFixed(1)) : null,
  });
};

// GET /api/stats/system  (admin) — live system overview for System Settings
exports.getSystemOverview = async (req, res) => {
  const mongoose = require('mongoose');
  const SupportRequest = require('../models/SupportRequest');
  const Notification = require('../models/Notification');
  const { CITY_BOUNDS, DEPOT } = require('../utils/geo');

  const [roles, pendingWorkers, tickets, openTickets, openSupport, openEscalations, notifications] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    User.countDocuments({ role: 'worker', 'workerDetails.approvalStatus': 'pending' }),
    Ticket.countDocuments(),
    Ticket.countDocuments({ status: { $ne: 'RESOLVED' } }),
    SupportRequest.countDocuments({ status: 'open' }),
    Ticket.countDocuments({ 'escalations.status': { $in: ['open', 'acknowledged'] } }),
    Notification.countDocuments(),
  ]);
  const users = Object.fromEntries(roles.map((r) => [r._id, r.count]));

  res.json({
    success: true,
    server: {
      environment: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      time: new Date().toISOString(),
      database: mongoose.connection.name,
      dbState: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
    },
    serviceArea: { name: 'Mirpur City, Azad Jammu & Kashmir', bounds: CITY_BOUNDS, depot: DEPOT },
    counts: {
      citizens: users.citizen || 0,
      workers: Math.max(0, (users.worker || 0) - pendingWorkers - (await User.countDocuments({ role: 'worker', 'workerDetails.approvalStatus': 'rejected' }))),
      admins: users.admin || 0,
      pendingWorkers,
      tickets,
      openTickets,
      openSupport,
      openEscalations,
      notifications,
    },
  });
};

// GET /api/stats/export  -> downloadable JSON audit file
exports.exportTickets = async (req, res) => {
  const tickets = await Ticket.find().sort({ createdAt: -1 });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="mcms-audit-${stamp}.json"`);
  res.send(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        exportedBy: req.user.email,
        count: tickets.length,
        tickets: tickets.map((t) => {
          const { hasUpvoted, ...rest } = ticketToClient(t);
          return rest;
        }),
      },
      null,
      2
    )
  );
};
