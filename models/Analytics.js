const mongoose = require('mongoose');

const analyticsSchema = new mongoose.Schema({
  eventType: {
    type: String,
    enum: [
      'page_view', 'login', 'register', 'search',
      'chatbot_message', 'review_submit', 'experience_view',
      'city_view', 'state_view', 'place_save', 'place_unsave',
      'budget_plan_create', 'wishlist_create', 'guide_booking',
      'pdf_download', 'marketplace_view', 'marketplace_purchase',
    ],
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  page: {
    type: String,
    trim: true,
    default: '',
  },
  city: {
    type: String,
    trim: true,
    default: '',
  },
  state: {
    type: String,
    trim: true,
    default: '',
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  sessionId: {
    type: String,
    default: '',
  },
  userAgent: {
    type: String,
    default: '',
  },
  ip: {
    type: String,
    default: '',
  },
}, { timestamps: true });

// Indexes for fast aggregation queries
analyticsSchema.index({ eventType: 1, createdAt: -1 });
analyticsSchema.index({ createdAt: -1 });
analyticsSchema.index({ userId: 1, createdAt: -1 });
analyticsSchema.index({ city: 1 }, { sparse: true });
analyticsSchema.index({ state: 1 }, { sparse: true });

module.exports = mongoose.model('Analytics', analyticsSchema);
