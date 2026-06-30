const mongoose = require('mongoose');

const availabilitySchema = new mongoose.Schema({
  date: { type: Date, required: true },
  slots: [{
    type: String,
    enum: ['morning', 'afternoon', 'evening', 'full-day'],
  }],
}, { _id: false });

const guideSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    trim: true,
  },
  phone: {
    type: String,
    trim: true,
    default: '',
  },
  profileImage: {
    type: String,
    default: '/images/default-host.jpg',
  },
  bio: {
    type: String,
    required: true,
    maxlength: 2000,
  },
  specialties: [{
    type: String,
    enum: [
      'Heritage & History', 'Food & Culinary', 'Adventure & Trekking',
      'Photography Tours', 'Spiritual & Temples', 'Wildlife & Nature',
      'Art & Culture', 'Shopping & Markets', 'Nightlife & Entertainment',
      'Off-beat & Hidden Gems', 'Architecture', 'Local Living',
    ],
  }],
  languages: [{
    type: String,
    trim: true,
  }],
  experienceYears: {
    type: Number,
    default: 0,
    min: 0,
  },
  pricing: {
    hourly: { type: Number, default: 0 },
    halfDay: { type: Number, default: 0 },
    fullDay: { type: Number, default: 0 },
  },
  cities: [{
    type: String,
    trim: true,
  }],
  states: [{
    type: String,
    trim: true,
  }],
  certifications: [{
    name: { type: String },
    issuer: { type: String },
    year: { type: Number },
  }],
  availability: [availabilitySchema],
  // ── Stats ──
  rating: {
    type: Number,
    default: 0,
    min: 0,
    max: 5,
  },
  reviewsCount: {
    type: Number,
    default: 0,
  },
  totalBookings: {
    type: Number,
    default: 0,
  },
  // ── Moderation ──
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  },
  rejectionReason: {
    type: String,
    default: '',
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  isFeatured: {
    type: Boolean,
    default: false,
  },
}, { timestamps: true });

guideSchema.index({ status: 1, rating: -1 });
guideSchema.index({ cities: 1 });
guideSchema.index({ states: 1 });
guideSchema.index({ specialties: 1 });

module.exports = mongoose.model('Guide', guideSchema);
