// ============================================================
// controllers/guideController.js — Local Guide Booking
// ============================================================
const Guide        = require('../models/Guide');
const GuideBooking = require('../models/GuideBooking');
const User         = require('../models/user');
const { trackEvent } = require('../middleware/analyticsTracker');

// ── GET /guides — browse guides ──
exports.browseGuides = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const { city, specialty, sort: sortBy } = req.query;

    let query = { status: 'approved' };
    if (city) query.cities = { $regex: new RegExp(city, 'i') };
    if (specialty) query.specialties = specialty;

    let sortOpt = { rating: -1, totalBookings: -1 };
    if (sortBy === 'price-low') sortOpt = { 'pricing.hourly': 1 };
    if (sortBy === 'price-high') sortOpt = { 'pricing.hourly': -1 };
    if (sortBy === 'experience') sortOpt = { experienceYears: -1 };

    const guides = await Guide.find(query).sort(sortOpt).lean();

    res.render('guides/explore', {
      user, currentUser: req.session.userId, userRole: req.session.userRole,
      guides, filters: { city, specialty, sort: sortBy },
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

// ── GET /guides/register — registration form ──
exports.renderRegister = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const existingGuide = await Guide.findOne({ userId: req.session.userId });
    res.render('guides/register', {
      user, currentUser: req.session.userId, userRole: req.session.userRole,
      existingGuide,
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

// ── POST /guides/register — submit registration ──
exports.submitRegistration = async (req, res) => {
  try {
    const userId = req.session.userId;
    const user = await User.findById(userId);
    const existing = await Guide.findOne({ userId });
    if (existing) return res.status(400).json({ error: 'Already registered.' });

    const { bio, phone, specialties, languages, experienceYears, cities, states, pricingHourly, pricingHalfDay, pricingFullDay } = req.body;

    const guide = await Guide.create({
      userId, name: user.name, email: user.email, phone: phone || '',
      profileImage: user.profileImage,
      bio, specialties: Array.isArray(specialties) ? specialties : [specialties].filter(Boolean),
      languages: languages ? languages.split(',').map(l => l.trim()).filter(Boolean) : ['English'],
      experienceYears: parseInt(experienceYears) || 0,
      cities: cities ? cities.split(',').map(c => c.trim()).filter(Boolean) : [],
      states: states ? states.split(',').map(s => s.trim()).filter(Boolean) : [],
      pricing: {
        hourly: parseInt(pricingHourly) || 500,
        halfDay: parseInt(pricingHalfDay) || 1500,
        fullDay: parseInt(pricingFullDay) || 2500,
      },
    });

    res.json({ success: true, guideId: guide._id });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Registration failed.' }); }
};

// ── GET /guides/:id — guide profile ──
exports.viewProfile = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const guide = await Guide.findById(req.params.id).lean();
    if (!guide || guide.status !== 'approved') return res.redirect('/guides');

    const bookings = await GuideBooking.find({ guideId: guide._id, status: 'completed', rating: { $ne: null } })
      .sort({ reviewedAt: -1 }).limit(10).lean();

    res.render('guides/profile', {
      user, currentUser: req.session.userId, userRole: req.session.userRole,
      guide, reviews: bookings,
    });
  } catch (err) { console.error(err); res.redirect('/guides'); }
};

// ── POST /guides/:id/book — create booking ──
exports.createBooking = async (req, res) => {
  try {
    const userId = req.session.userId;
    const user = await User.findById(userId);
    const guide = await Guide.findById(req.params.id);
    if (!guide || guide.status !== 'approved') return res.status(404).json({ error: 'Guide not found.' });

    const { date, timeSlot, duration, groupSize, city, state, specialRequests } = req.body;
    const priceMap = { hourly: guide.pricing.hourly, 'half-day': guide.pricing.halfDay, 'full-day': guide.pricing.fullDay };
    const totalPrice = priceMap[duration] || guide.pricing.hourly;

    const booking = await GuideBooking.create({
      guideId: guide._id, guideName: guide.name,
      userId, userName: user.name, userEmail: user.email,
      date: new Date(date), timeSlot, duration,
      groupSize: parseInt(groupSize) || 1,
      city, state: state || '', totalPrice, specialRequests: specialRequests || '',
    });

    guide.totalBookings = (guide.totalBookings || 0) + 1;
    await guide.save();

    trackEvent('guide_booking', userId, { city, metadata: { guideId: guide._id, bookingId: booking._id } });
    res.json({ success: true, bookingId: booking._id });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Booking failed.' }); }
};

// ── GET /guides/dashboard — guide's own dashboard ──
exports.guideDashboard = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const guide = await Guide.findOne({ userId: req.session.userId });
    if (!guide) return res.redirect('/guides/register');

    const bookings = await GuideBooking.find({ guideId: guide._id }).sort({ createdAt: -1 }).lean();
    const pendingCount = bookings.filter(b => b.status === 'pending').length;
    const confirmedCount = bookings.filter(b => b.status === 'confirmed').length;
    const completedCount = bookings.filter(b => b.status === 'completed').length;
    const totalEarnings = bookings.filter(b => b.status === 'completed').reduce((s, b) => s + b.totalPrice, 0);

    res.render('guides/dashboard', {
      user, currentUser: req.session.userId, userRole: req.session.userRole,
      guide, bookings, stats: { pendingCount, confirmedCount, completedCount, totalEarnings },
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

// ── PUT /guides/booking/:id/status — update booking status ──
exports.updateBookingStatus = async (req, res) => {
  try {
    const { status, cancellationReason } = req.body;
    const booking = await GuideBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ error: 'Not found.' });

    // Verify guide owns this booking
    const guide = await Guide.findOne({ userId: req.session.userId });
    if (!guide || booking.guideId.toString() !== guide._id.toString()) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    booking.status = status;
    if (cancellationReason) booking.cancellationReason = cancellationReason;
    await booking.save();

    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── POST /guides/booking/:id/review — traveler reviews guide ──
exports.reviewGuide = async (req, res) => {
  try {
    const { rating, review } = req.body;
    const booking = await GuideBooking.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!booking || booking.status !== 'completed') return res.status(400).json({ error: 'Cannot review.' });

    booking.rating = parseInt(rating);
    booking.review = review || '';
    booking.reviewedAt = new Date();
    await booking.save();

    // Update guide average rating
    const guide = await Guide.findById(booking.guideId);
    const allReviews = await GuideBooking.find({ guideId: guide._id, rating: { $ne: null } });
    const avg = allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length;
    guide.rating = Math.round(avg * 10) / 10;
    guide.reviewsCount = allReviews.length;
    await guide.save();

    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

// ── GET /guides/my-bookings — traveler's bookings ──
exports.myBookings = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const bookings = await GuideBooking.find({ userId: req.session.userId }).sort({ createdAt: -1 }).lean();
    res.render('guides/my-bookings', {
      user, currentUser: req.session.userId, userRole: req.session.userRole, bookings,
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

// ── Admin: GET /admin/guides — manage guides ──
exports.adminManageGuides = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const guides = await Guide.find().sort({ createdAt: -1 }).lean();
    res.render('admin/guides', {
      user, currentUser: req.session.userId, userRole: req.session.userRole, guides,
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

// ── Admin: PUT /admin/guides/:id/status ──
exports.adminUpdateGuideStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    const guide = await Guide.findById(req.params.id);
    if (!guide) return res.status(404).json({ error: 'Not found.' });

    guide.status = status;
    if (status === 'approved') {
      guide.isVerified = true;
      const u = await User.findById(guide.userId);
      if (u) { u.role = 'guide'; await u.save(); }
    }
    if (rejectionReason) guide.rejectionReason = rejectionReason;
    await guide.save();

    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};
