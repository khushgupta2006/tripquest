const express = require('express');
const router  = express.Router();
const { isLoggedIn, isAdmin } = require('../middleware/auth');
const analytics = require('../controllers/analyticsController');

router.get('/',                    isLoggedIn, isAdmin, analytics.renderDashboard);
router.get('/api/user-growth',     isLoggedIn, isAdmin, analytics.getUserGrowth);
router.get('/api/page-views',      isLoggedIn, isAdmin, analytics.getPageViews);
router.get('/api/top-pages',       isLoggedIn, isAdmin, analytics.getTopPages);
router.get('/api/chatbot-usage',   isLoggedIn, isAdmin, analytics.getChatbotUsage);
router.get('/api/city-popularity', isLoggedIn, isAdmin, analytics.getCityPopularity);
router.get('/api/event-breakdown', isLoggedIn, isAdmin, analytics.getEventBreakdown);
router.get('/api/realtime',        isLoggedIn, isAdmin, analytics.getRealtime);

module.exports = router;
