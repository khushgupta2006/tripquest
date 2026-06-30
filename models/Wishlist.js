const mongoose = require('mongoose');

const wishlistItemSchema = new mongoose.Schema({
  itemType: {
    type: String,
    enum: ['city', 'attraction', 'hidden-gem', 'experience', 'place'],
    required: true,
  },
  itemId: {
    type: String,
    required: true,
  },
  itemName: {
    type: String,
    required: true,
    trim: true,
  },
  image: {
    type: String,
    default: '',
  },
  state: {
    type: String,
    trim: true,
    default: '',
  },
  stateId: {
    type: String,
    trim: true,
    default: '',
  },
  city: {
    type: String,
    trim: true,
    default: '',
  },
  cityId: {
    type: String,
    trim: true,
    default: '',
  },
  description: {
    type: String,
    trim: true,
    default: '',
  },
  notes: {
    type: String,
    trim: true,
    default: '',
  },
  addedAt: {
    type: Date,
    default: Date.now,
  },
}, { _id: true });

const wishlistSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: 500,
  },
  coverImage: {
    type: String,
    default: '',
  },
  items: [wishlistItemSchema],
  isPublic: {
    type: Boolean,
    default: false,
  },
  shareToken: {
    type: String,
    default: null,
  },
  tags: [{ type: String, trim: true }],
}, { timestamps: true });

wishlistSchema.index({ userId: 1, createdAt: -1 });
wishlistSchema.index({ shareToken: 1 }, { sparse: true });
wishlistSchema.index({ isPublic: 1, updatedAt: -1 });

module.exports = mongoose.model('Wishlist', wishlistSchema);
