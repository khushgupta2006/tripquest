const mongoose = require('mongoose');

const guideBookingSchema = new mongoose.Schema({
  guideId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Guide',
    required: true,
  },
  guideName: {
    type: String,
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  userName: {
    type: String,
    required: true,
  },
  userEmail: {
    type: String,
    required: true,
  },
  // ── Booking Details ──
  date: {
    type: Date,
    required: true,
  },
  timeSlot: {
    type: String,
    enum: ['morning', 'afternoon', 'evening', 'full-day'],
    required: true,
  },
  duration: {
    type: String,
    enum: ['hourly', 'half-day', 'full-day'],
    required: true,
  },
  groupSize: {
    type: Number,
    required: true,
    min: 1,
    max: 20,
  },
  city: {
    type: String,
    required: true,
    trim: true,
  },
  state: {
    type: String,
    trim: true,
    default: '',
  },
  totalPrice: {
    type: Number,
    required: true,
    min: 0,
  },
  specialRequests: {
    type: String,
    maxlength: 1000,
    default: '',
  },
  // ── Status Flow ──
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'completed', 'cancelled', 'rejected'],
    default: 'pending',
  },
  cancellationReason: {
    type: String,
    default: '',
  },
  // ── Post-Booking Review ──
  rating: {
    type: Number,
    min: 1,
    max: 5,
    default: null,
  },
  review: {
    type: String,
    maxlength: 1000,
    default: '',
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
}, { timestamps: true });

guideBookingSchema.index({ guideId: 1, date: 1 });
guideBookingSchema.index({ userId: 1, createdAt: -1 });
guideBookingSchema.index({ status: 1 });

module.exports = mongoose.model('GuideBooking', guideBookingSchema);
