const express = require('express');
const router  = express.Router();
const { isLoggedIn, isAdmin } = require('../middleware/auth');
const guide = require('../controllers/guideController');

// Public / traveler routes
router.get('/',                          isLoggedIn, guide.browseGuides);
router.get('/register',                  isLoggedIn, guide.renderRegister);
router.post('/register',                 isLoggedIn, guide.submitRegistration);
router.get('/dashboard',                 isLoggedIn, guide.guideDashboard);
router.get('/my-bookings',               isLoggedIn, guide.myBookings);
router.get('/:id',                       isLoggedIn, guide.viewProfile);
router.post('/:id/book',                 isLoggedIn, guide.createBooking);
router.put('/booking/:id/status',        isLoggedIn, guide.updateBookingStatus);
router.post('/booking/:id/review',       isLoggedIn, guide.reviewGuide);

module.exports = router;
