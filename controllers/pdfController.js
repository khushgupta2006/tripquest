// ============================================================
// controllers/pdfController.js — PDF Itinerary Generation
// ============================================================
const BudgetPlan = require('../models/BudgetPlan');
const { trackEvent } = require('../middleware/analyticsTracker');

exports.generateItineraryPdf = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const planId = req.params.id;
    let plan;

    if (planId && planId !== 'custom') {
      plan = await BudgetPlan.findOne({ _id: planId, userId: req.session.userId }).lean();
      if (!plan) return res.status(404).json({ error: 'Plan not found.' });
    } else {
      plan = req.body.plan;
      if (!plan) return res.status(400).json({ error: 'Plan data required.' });
    }

    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="TripQuest_${cleanText(plan.destination || 'Trip').replace(/\s+/g, '_')}_Itinerary.pdf"`);
    doc.pipe(res);

    // ── Design Tokens (Dark Mode Theme) ──
    const teal = '#00AA6C';
    const bgDark = '#0d1117';
    const textWhite = '#ffffff';
    const textLight = '#c9d1d9';
    const textMuted = '#8b949e';
    const borderDark = '#21262d';

    // ── Helper to sanitize text ──
    function cleanText(str) {
      if (!str) return '';
      return str
        .replace(/₹/g, 'Rs. ')
        // Strip emojis and other symbols not supported by standard Helvetica fonts
        .replace(/[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDC00-\uDFFF]/g, '')
        .trim();
    }

    // ── Helper to draw a full page dark background ──
    function drawPageBackground() {
      doc.rect(0, 0, doc.page.width, doc.page.height).fill(bgDark);
    }

    // ── Helper to add a new dark page ──
    function addDarkPage() {
      doc.addPage();
      drawPageBackground();
      doc.y = 50; // Reset Y position to top margin
    }

    // ── Helper to ensure sufficient vertical space ──
    function ensureSpace(neededHeight) {
      if (doc.y + neededHeight > doc.page.height - 80) {
        addDarkPage();
      }
    }

    // ════════════════════════════════════════════════════════
    // PAGE 1: COVER PAGE
    // ════════════════════════════════════════════════════════
    drawPageBackground();
    doc.fill(teal).fontSize(42).font('Helvetica-Bold').text('TripQuest', 50, 200, { align: 'center' });
    doc.fill(textWhite).fontSize(14).font('Helvetica').text('— Explore India —', { align: 'center' });
    doc.moveDown(3);
    doc.fill(textWhite).fontSize(28).font('Helvetica-Bold').text(cleanText(plan.destination) || 'Your Trip', { align: 'center' });
    doc.moveDown(1.5);
    doc.fill(textMuted).fontSize(13).font('Helvetica');
    doc.text(`${plan.days || '?'} Days   |   Rs. ${(plan.budget || 0).toLocaleString('en-IN')}   |   ${cleanText(plan.travelStyle) || 'Mid-range'}`, { align: 'center' });
    doc.moveDown(1);
    doc.text(`Group: ${cleanText(plan.groupType) || 'Solo'}   |   Generated: ${new Date().toLocaleDateString('en-IN')}`, { align: 'center' });

    // ════════════════════════════════════════════════════════
    // PAGE 2: BUDGET OVERVIEW & ITINERARY
    // ════════════════════════════════════════════════════════
    addDarkPage();
    doc.fill(teal).fontSize(24).font('Helvetica-Bold').text('Budget Overview');
    doc.moveDown(0.5);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke(teal);
    doc.moveDown(1);

    const bd = plan.breakdown || {};
    const budgetItems = [
      ['Accommodation', bd.accommodation],
      ['Food & Dining', bd.food],
      ['Transport', bd.transport],
      ['Activities & Sightseeing', bd.activities],
      ['Miscellaneous', bd.misc],
    ];

    doc.font('Helvetica').fontSize(12);
    budgetItems.forEach(([label, amount]) => {
      doc.fill(textLight).text(label, 50, doc.y, { continued: true, width: 300 });
      doc.fill(teal).text(`Rs. ${(amount || 0).toLocaleString('en-IN')}`, { align: 'right' });
      doc.moveDown(0.35);
    });
    doc.moveDown(0.5);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke(borderDark);
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fill(textWhite).text('Total Budget', 50, doc.y, { continued: true, width: 300 });
    doc.fill(teal).text(`Rs. ${(bd.total || plan.budget || 0).toLocaleString('en-IN')}`, { align: 'right' });
    doc.moveDown(2);

    // ── Daily Itinerary Content ──
    const dailyPlan = plan.dailyPlan || [];
    if (dailyPlan.length > 0) {
      ensureSpace(120);
      doc.fill(textWhite).fontSize(20).font('Helvetica-Bold').text('Detailed Itinerary');
      doc.moveDown(0.4);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke(borderDark);
      doc.moveDown(1);

      dailyPlan.forEach((day) => {
        // Space needed for a day summary header (approx 90 pt)
        ensureSpace(100);
        doc.fill(teal).fontSize(15).font('Helvetica-Bold').text(`Day ${day.day}: ${cleanText(day.title)}`);
        doc.moveDown(0.4);

        // Day allocations details
        doc.font('Helvetica-Bold').fontSize(10).fill(textLight).text('Allocations: ', { continued: true });
        doc.font('Helvetica').fontSize(10).fill(textMuted).text(
          `Stay: Rs. ${(day.accommodation || 0).toLocaleString('en-IN')}  |  Food: Rs. ${(day.food || 0).toLocaleString('en-IN')}  |  Transport: Rs. ${(day.transport || 0).toLocaleString('en-IN')}  |  Activities: Rs. ${(day.activities || 0).toLocaleString('en-IN')}`
        );
        doc.moveDown(0.6);

        // Attractions
        if (day.attractions && day.attractions.length > 0) {
          ensureSpace(50);
          doc.font('Helvetica-Bold').fontSize(11).fill(textWhite).text('Attractions:');
          doc.moveDown(0.3);
          day.attractions.forEach((a, idx) => {
            ensureSpace(20);
            doc.font('Helvetica').fontSize(10).fill(textLight);
            doc.text(`${idx + 1}. ${cleanText(a.name)}  —  Rs. ${(a.cost || 0).toLocaleString('en-IN')} (${cleanText(a.category)}, ${cleanText(a.duration)})`);
            doc.moveDown(0.2);
          });
          doc.moveDown(0.4);
        }

        // Tips
        if (day.tips && day.tips.length > 0) {
          ensureSpace(40);
          doc.font('Helvetica-Bold').fontSize(11).fill(teal).text('Tips:');
          doc.moveDown(0.3);
          day.tips.forEach((tip) => {
            ensureSpace(20);
            doc.font('Helvetica').fontSize(10).fill(textMuted).text(`• ${cleanText(tip)}`);
            doc.moveDown(0.15);
          });
        }
        doc.moveDown(1.5);
      });
    }

    // ════════════════════════════════════════════════════════
    // BUDGET OPTIMIZATION TIPS
    // ════════════════════════════════════════════════════════
    if (plan.optimizationTips && plan.optimizationTips.length > 0) {
      ensureSpace(140);
      doc.fill(teal).fontSize(18).font('Helvetica-Bold').text('Budget Optimization Tips');
      doc.moveDown(0.5);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke(teal);
      doc.moveDown(0.8);

      plan.optimizationTips.forEach((tip, idx) => {
        ensureSpace(35);
        doc.font('Helvetica').fontSize(10).fill(textLight).text(`${idx + 1}. ${cleanText(tip)}`);
        doc.moveDown(0.4);
      });
    }

    // ════════════════════════════════════════════════════════
    // FOOTER (ALL PAGES)
    // ════════════════════════════════════════════════════════
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      
      // Temporarily clear bottom margins to prevent writing the footer from triggering an extra page
      const oldBottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      
      doc.fill(textMuted).fontSize(8).font('Helvetica');
      doc.text(`TripQuest - Explore India  |  Page ${i + 1} of ${pages.count}`, 50, doc.page.height - 30, { align: 'center', width: doc.page.width - 100 });
      
      // Restore margins
      doc.page.margins.bottom = oldBottomMargin;
    }

    doc.end();

    trackEvent('pdf_download', req.session.userId, {
      city: plan.destination, metadata: { planId },
    });
  } catch (err) {
    console.error('PDF generation error:', err);
    res.status(500).json({ error: 'PDF generation failed.' });
  }
};

exports.generateChatPdf = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const { title, content } = req.body;
    if (!content) {
      return res.status(400).json({ error: 'Content required.' });
    }

    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="TripQuest_${(title || 'Chat').replace(/\s+/g, '_')}.pdf"`);
    doc.pipe(res);

    // ── Design Tokens (Dark Mode Theme) ──
    const teal = '#00AA6C';
    const bgDark = '#0d1117';
    const textWhite = '#ffffff';
    const textLight = '#c9d1d9';
    const textMuted = '#8b949e';
    const borderDark = '#21262d';

    function cleanText(str) {
      if (!str) return '';
      return str
        .replace(/₹/g, 'Rs. ')
        // Strip emojis and other symbols not supported by standard Helvetica fonts
        .replace(/[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDC00-\uDFFF]/g, '')
        .trim();
    }

    function drawPageBackground() {
      doc.rect(0, 0, doc.page.width, doc.page.height).fill(bgDark);
    }

    function addDarkPage() {
      doc.addPage();
      drawPageBackground();
      doc.y = 50;
    }

    function ensureSpace(neededHeight) {
      if (doc.y + neededHeight > doc.page.height - 80) {
        addDarkPage();
      }
    }

    // Page 1
    drawPageBackground();

    // Title
    doc.fill(teal).fontSize(28).font('Helvetica-Bold').text(cleanText(title || 'TripQuest AI Chat'), 50, 80);
    doc.moveDown(0.5);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke(teal);
    doc.moveDown(1.5);

    // Content body
    doc.fill(textWhite).fontSize(11).font('Helvetica');
    
    const lines = content.split('\n');
    lines.forEach(line => {
      const cleaned = cleanText(line);
      if (!cleaned) {
        doc.moveDown(0.5);
        return;
      }
      
      if (cleaned.startsWith('**') && cleaned.endsWith('**')) {
        ensureSpace(20);
        doc.fill(teal).font('Helvetica-Bold').fontSize(12).text(cleaned.replace(/\*\*/g, ''));
        doc.moveDown(0.5);
      } else if (cleaned.startsWith('###')) {
        ensureSpace(25);
        doc.fill(teal).font('Helvetica-Bold').fontSize(14).text(cleaned.replace(/###/g, '').trim());
        doc.moveDown(0.5);
      } else if (cleaned.startsWith('##')) {
        ensureSpace(30);
        doc.fill(textWhite).font('Helvetica-Bold').fontSize(16).text(cleaned.replace(/##/g, '').trim());
        doc.moveDown(0.6);
      } else {
        ensureSpace(15);
        doc.fill(textLight).font('Helvetica').fontSize(11);
        
        let parts = cleaned.split('**');
        if (parts.length > 1) {
          parts.forEach((part, idx) => {
            const isBold = idx % 2 !== 0;
            doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fill(isBold ? textWhite : textLight);
            doc.text(part, { continued: idx < parts.length - 1 });
          });
          doc.moveDown(0.4);
        } else {
          doc.text(cleaned);
          doc.moveDown(0.4);
        }
      }
    });

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      const oldBottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.fill(textMuted).fontSize(8).font('Helvetica');
      doc.text(`TripQuest - TripBot AI  |  Page ${i + 1} of ${pages.count}`, 50, doc.page.height - 30, { align: 'center', width: doc.page.width - 100 });
      doc.page.margins.bottom = oldBottomMargin;
    }

    doc.end();
    trackEvent('pdf_chat_download', req.session.userId, {
      metadata: { titleLength: (title || '').length }
    });
  } catch (err) {
    console.error('Chat PDF generation error:', err);
    res.status(500).json({ error: 'PDF generation failed.' });
  }
};
