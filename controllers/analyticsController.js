// ============================================================
// controllers/analyticsController.js — Admin Analytics Dashboard
// ============================================================
const Analytics  = require('../models/Analytics');
const User       = require('../models/user');
const Review     = require('../models/Review');
const Experience = require('../models/Experience');
const BudgetPlan = require('../models/BudgetPlan');
const Guide      = require('../models/Guide');
const GuideBooking = require('../models/GuideBooking');

// ── GET /admin/analytics — render dashboard ──
exports.renderDashboard = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);

    // Quick counts
    const totalUsers = await User.countDocuments();
    const totalReviews = await Review.countDocuments();
    const totalExperiences = await Experience.countDocuments({ status: 'approved' });
    const totalBudgetPlans = await BudgetPlan.countDocuments();
    const totalGuides = await Guide.countDocuments({ status: 'approved' });
    const totalBookings = await GuideBooking.countDocuments();

    // Page views today
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const pageViewsToday = await Analytics.countDocuments({
      eventType: 'page_view', createdAt: { $gte: todayStart },
    });

    // Chatbot messages today
    const chatbotToday = await Analytics.countDocuments({
      eventType: 'chatbot_message', createdAt: { $gte: todayStart },
    });

    res.render('admin/analytics', {
      user, currentUser: req.session.userId, userRole: req.session.userRole,
      stats: {
        totalUsers, totalReviews, totalExperiences, totalBudgetPlans,
        totalGuides, totalBookings, pageViewsToday, chatbotToday,
      },
    });
  } catch (err) {
    console.error('Analytics render error:', err);
    res.redirect('/home');
  }
};

// ── GET /admin/analytics/api/user-growth — user signups over time ──
exports.getUserGrowth = async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const data = await User.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/page-views — page views over time ──
exports.getPageViews = async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const data = await Analytics.aggregate([
      { $match: { eventType: 'page_view', createdAt: { $gte: startDate } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/top-pages — most visited pages ──
exports.getTopPages = async (req, res) => {
  try {
    const data = await Analytics.aggregate([
      { $match: { eventType: 'page_view' } },
      { $group: { _id: '$page', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/chatbot-usage — chatbot messages over time ──
exports.getChatbotUsage = async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const data = await Analytics.aggregate([
      { $match: { eventType: 'chatbot_message', createdAt: { $gte: startDate } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/city-popularity — most viewed cities ──
exports.getCityPopularity = async (req, res) => {
  try {
    const data = await Analytics.aggregate([
      { $match: { eventType: 'city_view', city: { $ne: '' } } },
      { $group: { _id: '$city', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/event-breakdown — event type breakdown ──
exports.getEventBreakdown = async (req, res) => {
  try {
    const data = await Analytics.aggregate([
      { $group: { _id: '$eventType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);
    res.json({ success: true, data });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /admin/analytics/api/realtime — stats for last 5 mins ──
exports.getRealtime = async (req, res) => {
  try {
    const since = new Date(Date.now() - 5 * 60 * 1000);
    const activeUsers = await Analytics.distinct('sessionId', {
      createdAt: { $gte: since },
    });
    const recentEvents = await Analytics.find({ createdAt: { $gte: since } })
      .sort({ createdAt: -1 }).limit(20).lean();

    res.json({
      success: true,
      activeUsers: activeUsers.length,
      recentEvents,
    });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};
