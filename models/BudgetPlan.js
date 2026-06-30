const mongoose = require('mongoose');

const dailyPlanSchema = new mongoose.Schema({
  day: { type: Number, required: true },
  title: { type: String, default: '' },
  accommodation: { type: Number, default: 0 },
  food: { type: Number, default: 0 },
  transport: { type: Number, default: 0 },
  activities: { type: Number, default: 0 },
  misc: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  tips: [{ type: String }],
  attractions: [{
    name: { type: String },
    cost: { type: Number, default: 0 },
    category: { type: String },
    duration: { type: String },
  }],
}, { _id: false });

const budgetPlanSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  destination: {
    type: String,
    required: true,
    trim: true,
  },
  state: {
    type: String,
    trim: true,
    default: '',
  },
  days: {
    type: Number,
    required: true,
    min: 1,
    max: 30,
  },
  budget: {
    type: Number,
    required: true,
    min: 500,
  },
  travelStyle: {
    type: String,
    enum: ['budget', 'mid-range', 'luxury', 'backpacker'],
    default: 'mid-range',
  },
  groupType: {
    type: String,
    enum: ['solo', 'couple', 'family', 'friends', 'group'],
    default: 'solo',
  },
  // ── AI-Generated Breakdown ──
  breakdown: {
    accommodation: { type: Number, default: 0 },
    food: { type: Number, default: 0 },
    transport: { type: Number, default: 0 },
    activities: { type: Number, default: 0 },
    misc: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
  },
  dailyPlan: [dailyPlanSchema],
  optimizationTips: [{ type: String }],
  recommendedAttractions: [{
    name: { type: String },
    description: { type: String },
    estimatedCost: { type: Number },
    category: { type: String },
  }],
  aiRawResponse: {
    type: String,
    default: '',
  },
  status: {
    type: String,
    enum: ['draft', 'saved', 'shared'],
    default: 'draft',
  },
  shareToken: {
    type: String,
    default: null,
  },
}, { timestamps: true });

budgetPlanSchema.index({ userId: 1, createdAt: -1 });
budgetPlanSchema.index({ shareToken: 1 }, { sparse: true });

module.exports = mongoose.model('BudgetPlan', budgetPlanSchema);
