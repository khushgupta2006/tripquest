const express = require('express');
const router  = express.Router();
const { isLoggedIn } = require('../middleware/auth');
const pdf = require('../controllers/pdfController');

router.get('/itinerary/:id',    isLoggedIn, pdf.generateItineraryPdf);
router.post('/itinerary/custom', isLoggedIn, pdf.generateItineraryPdf);
router.post('/chat',             isLoggedIn, pdf.generateChatPdf);

module.exports = router;
