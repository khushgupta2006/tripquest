// ============================================================
// controllers/budgetController.js — AI Budget Planner
// ============================================================
const BudgetPlan = require('../models/BudgetPlan');
const User       = require('../models/user');
const crypto     = require('crypto');
const { trackEvent } = require('../middleware/analyticsTracker');

const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

// ── GET /budget — render planner page ──
exports.renderPlanner = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const savedPlans = await BudgetPlan.find({ userId: req.session.userId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    res.render('budget/planner', {
      user,
      currentUser: req.session.userId,
      userRole: req.session.userRole,
      savedPlans,
      chatbotUrl: process.env.CHATBOT_URL || 'http://localhost:5000',
    });
  } catch (err) {
    console.error('Budget planner render error:', err);
    res.redirect('/home');
  }
};

// ── POST /budget/generate — AI generates budget plan ──
exports.generateBudget = async (req, res) => {
  try {
    const { destination, state, days, budget, travelStyle, groupType } = req.body;

    if (!destination || !days || !budget) {
      return res.status(400).json({ error: 'Destination, days, and budget are required.' });
    }

    const prompt = `You are a professional travel budget planner for India. Generate a detailed budget plan in valid JSON format (no markdown, no code blocks, just raw JSON).

Input:
- Destination: ${destination}${state ? ', ' + state : ''}, India
- Duration: ${days} days
- Total Budget: ₹${budget}
- Travel Style: ${travelStyle || 'mid-range'}
- Group Type: ${groupType || 'solo'}

Return this exact JSON structure:
{
  "breakdown": {
    "accommodation": <number>,
    "food": <number>,
    "transport": <number>,
    "activities": <number>,
    "misc": <number>,
    "total": <number>
  },
  "dailyPlan": [
    {
      "day": 1,
      "title": "Arrival & City Exploration",
      "accommodation": <number>,
      "food": <number>,
      "transport": <number>,
      "activities": <number>,
      "misc": <number>,
      "total": <number>,
      "tips": ["tip1", "tip2"],
      "attractions": [
        { "name": "Place Name", "cost": <number>, "category": "Heritage", "duration": "2 hours" }
      ]
    }
  ],
  "optimizationTips": ["tip1", "tip2", "tip3", "tip4", "tip5"],
  "recommendedAttractions": [
    { "name": "Attraction", "description": "Brief description", "estimatedCost": <number>, "category": "Category" }
  ]
}

Make sure the total breakdown equals ₹${budget}. Include at least 3 attractions per day and 5 optimization tips. Be specific to ${destination}.`;

    const CHATBOT_URL = process.env.CHATBOT_URL || 'http://127.0.0.1:5000';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    const flaskRes = await fetch(CHATBOT_URL + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: prompt,
        history: [],
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!flaskRes.ok) {
      return res.status(502).json({ error: 'AI service unavailable.' });
    }

    const aiData = await flaskRes.json();
    const rawResponse = aiData.response || aiData.reply || '';

    // Parse JSON from AI response (handle markdown wrapping)
    let planData;
    try {
      const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        planData = JSON.parse(jsonMatch[0]);
        // Sanitize numbers inside the plan structure
        planData = sanitizePlan(planData);
      } else {
        throw new Error('No JSON found');
      }
    } catch (parseErr) {
      // Fallback: generate a basic plan algorithmically
      planData = generateFallbackPlan(destination, parseInt(days), parseInt(budget), travelStyle, groupType);
    }

    // Track analytics
    trackEvent('budget_plan_create', req.session.userId, {
      city: destination,
      state: state || '',
      metadata: { days, budget, travelStyle, groupType },
    });

    return res.json({
      success: true,
      plan: planData,
      rawResponse,
    });
  } catch (err) {
    console.error('Budget generate error:', err);
    return res.status(500).json({ error: 'Failed to generate budget plan.' });
  }
};

// ── POST /budget/save — save plan to DB ──
exports.savePlan = async (req, res) => {
  try {
    const userId = req.session.userId;
    const { destination, state, days, budget, travelStyle, groupType, plan, rawResponse } = req.body;

    const sanitizedPlan = sanitizePlan(plan);

    const budgetPlan = await BudgetPlan.create({
      userId,
      destination,
      state: state || '',
      days: parseInt(days),
      budget: parseInt(budget),
      travelStyle: travelStyle || 'mid-range',
      groupType: groupType || 'solo',
      breakdown: sanitizedPlan.breakdown || {},
      dailyPlan: sanitizedPlan.dailyPlan || [],
      optimizationTips: sanitizedPlan.optimizationTips || [],
      recommendedAttractions: sanitizedPlan.recommendedAttractions || [],
      aiRawResponse: rawResponse || '',
      status: 'saved',
    });

    res.json({ success: true, planId: budgetPlan._id });
  } catch (err) {
    console.error('Budget save error:', err);
    res.status(500).json({ error: 'Failed to save budget plan.' });
  }
};

// ── GET /budget/plans — list saved plans ──
exports.getPlans = async (req, res) => {
  try {
    const plans = await BudgetPlan.find({ userId: req.session.userId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, plans });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch plans.' });
  }
};

// ── GET /budget/plan/:id — view single plan ──
exports.viewPlan = async (req, res) => {
  try {
    const plan = await BudgetPlan.findOne({
      _id: req.params.id,
      userId: req.session.userId,
    }).lean();

    if (!plan) {
      return res.status(404).json({ error: 'Plan not found.' });
    }
    res.json({ success: true, plan });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch plan.' });
  }
};

// ── DELETE /budget/plan/:id — delete plan ──
exports.deletePlan = async (req, res) => {
  try {
    await BudgetPlan.findOneAndDelete({
      _id: req.params.id,
      userId: req.session.userId,
    });
    res.json({ success: true, message: 'Plan deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete plan.' });
  }
};

// ── POST /budget/share/:id — generate share link ──
exports.sharePlan = async (req, res) => {
  try {
    const plan = await BudgetPlan.findOne({
      _id: req.params.id,
      userId: req.session.userId,
    });
    if (!plan) return res.status(404).json({ error: 'Plan not found.' });

    plan.shareToken = crypto.randomBytes(16).toString('hex');
    plan.status = 'shared';
    await plan.save();

    res.json({ success: true, shareToken: plan.shareToken });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to share plan.' });
  }
};

// ── GET /budget/shared/:token — view shared plan (public) ──
exports.viewSharedPlan = async (req, res) => {
  try {
    const plan = await BudgetPlan.findOne({ shareToken: req.params.token }).lean();
    if (!plan) return res.status(404).send('Plan not found.');

    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    res.render('budget/shared', {
      user,
      currentUser: req.session.userId || null,
      userRole: req.session.userRole || null,
      plan,
    });
  } catch (err) {
    console.error(err);
    res.redirect('/home');
  }
};

// ── Fallback plan generator (when AI fails) ──
function generateFallbackPlan(destination, days, budget, style, group) {
  const styleMultipliers = { budget: 0.6, backpacker: 0.5, 'mid-range': 1, luxury: 1.8 };
  const mult = styleMultipliers[style] || 1;

  const accommodation = Math.round(budget * 0.35);
  const food = Math.round(budget * 0.25);
  const transport = Math.round(budget * 0.15);
  const activities = Math.round(budget * 0.18);
  const misc = budget - accommodation - food - transport - activities;

  const dailyPlan = [];
  for (let i = 1; i <= days; i++) {
    dailyPlan.push({
      day: i,
      title: i === 1 ? 'Arrival & Exploration' : i === days ? 'Departure Day' : `Day ${i} — Explore ${destination}`,
      accommodation: Math.round(accommodation / days),
      food: Math.round(food / days),
      transport: Math.round(transport / days),
      activities: Math.round(activities / days),
      misc: Math.round(misc / days),
      total: Math.round(budget / days),
      tips: [`Book hotels early for better rates in ${destination}`, 'Try local street food for authentic & affordable meals'],
      attractions: [
        { name: `${destination} Heritage Walk`, cost: Math.round(activities / days * 0.3), category: 'Heritage', duration: '2 hours' },
        { name: `Local Market Visit`, cost: Math.round(activities / days * 0.2), category: 'Shopping', duration: '1.5 hours' },
        { name: `Sunset Point`, cost: 0, category: 'Nature', duration: '1 hour' },
      ],
    });
  }

  return {
    breakdown: { accommodation, food, transport, activities, misc, total: budget },
    dailyPlan,
    optimizationTips: [
      'Book accommodation through local apps for up to 30% savings',
      'Use shared autos/public transport instead of private cabs',
      'Eat at local dhabas for authentic food at half the price',
      'Visit monuments early morning for free/reduced entry',
      'Carry a reusable water bottle to save on packaged water',
    ],
    recommendedAttractions: [
      { name: `${destination} Old Town`, description: 'Historic area with colonial architecture', estimatedCost: 100, category: 'Heritage' },
      { name: `${destination} Food Street`, description: 'Famous local food lane', estimatedCost: 300, category: 'Food' },
      { name: `${destination} Temple`, description: 'Ancient temple with beautiful architecture', estimatedCost: 0, category: 'Spiritual' },
    ],
  };
}

// ── Clean and sanitize budget numbers from AI response ──
function cleanNumber(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const clean = v.replace(/[^0-9.]/g, '');
    return Math.round(parseFloat(clean)) || 0;
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    if (keys.length === 1) return cleanNumber(v[keys[0]]);
    return 0;
  }
  return 0;
}

function sanitizePlan(plan) {
  if (!plan) return plan;

  // 1. Sanitize breakdown
  if (plan.breakdown) {
    plan.breakdown.accommodation = cleanNumber(plan.breakdown.accommodation);
    plan.breakdown.food = cleanNumber(plan.breakdown.food);
    plan.breakdown.transport = cleanNumber(plan.breakdown.transport);
    plan.breakdown.activities = cleanNumber(plan.breakdown.activities);
    plan.breakdown.misc = cleanNumber(plan.breakdown.misc);
    plan.breakdown.total = cleanNumber(plan.breakdown.total);
  }

  // 2. Sanitize dailyPlan
  if (Array.isArray(plan.dailyPlan)) {
    plan.dailyPlan = plan.dailyPlan.map(day => {
      if (day) {
        day.day = cleanNumber(day.day);
        day.accommodation = cleanNumber(day.accommodation);
        day.food = cleanNumber(day.food);
        day.transport = cleanNumber(day.transport);
        day.activities = cleanNumber(day.activities);
        day.misc = cleanNumber(day.misc);
        day.total = cleanNumber(day.total);

        if (Array.isArray(day.attractions)) {
          day.attractions = day.attractions.map(attr => {
            if (attr) {
              attr.cost = cleanNumber(attr.cost);
            }
            return attr;
          });
        }
      }
      return day;
    });
  }

  // 3. Sanitize recommendedAttractions
  if (Array.isArray(plan.recommendedAttractions)) {
    plan.recommendedAttractions = plan.recommendedAttractions.map(attr => {
      if (attr) {
        attr.estimatedCost = cleanNumber(attr.estimatedCost);
      }
      return attr;
    });
  }

  return plan;
}
