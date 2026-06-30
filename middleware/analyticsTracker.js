// ============================================================
// middleware/analyticsTracker.js — Logs page views & events
// ============================================================
const Analytics = require('../models/Analytics');

/**
 * Express middleware that silently logs page views.
 * Non-blocking — errors are swallowed so they never affect the request.
 */
function trackPageView(req, res, next) {
  // Skip static assets, API calls, and health checks
  if (
    req.path.startsWith('/public') ||
    req.path.startsWith('/api') ||
    req.path === '/healthz' ||
    req.path === '/favicon.ico' ||
    req.method !== 'GET'
  ) {
    return next();
  }

  // Fire-and-forget — do NOT await
  Analytics.create({
    eventType: 'page_view',
    userId: req.session?.userId || null,
    page: req.path,
    sessionId: req.sessionID || '',
    userAgent: req.headers['user-agent'] || '',
    ip: req.ip || '',
    metadata: { query: req.query },
  }).catch(() => {});  // swallow errors silently

  next();
}

/**
 * Helper function to log custom analytics events.
 * Call from controllers: trackEvent('chatbot_message', userId, { city });
 */
async function trackEvent(eventType, userId = null, data = {}) {
  try {
    await Analytics.create({
      eventType,
      userId,
      page: data.page || '',
      city: data.city || '',
      state: data.state || '',
      metadata: data.metadata || data,
      sessionId: data.sessionId || '',
      userAgent: data.userAgent || '',
      ip: data.ip || '',
    });
  } catch (err) {
    console.error('[Analytics] Event log failed:', err.message);
  }
}

module.exports = { trackPageView, trackEvent };
