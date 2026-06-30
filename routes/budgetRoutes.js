const express = require('express');
const router  = express.Router();
const { isLoggedIn } = require('../middleware/auth');
const budget = require('../controllers/budgetController');

router.get('/',                 isLoggedIn, budget.renderPlanner);
router.post('/generate',        isLoggedIn, budget.generateBudget);
router.post('/save',            isLoggedIn, budget.savePlan);
router.get('/plans',            isLoggedIn, budget.getPlans);
router.get('/plan/:id',         isLoggedIn, budget.viewPlan);
router.delete('/plan/:id',      isLoggedIn, budget.deletePlan);
router.post('/share/:id',       isLoggedIn, budget.sharePlan);
router.get('/shared/:token',    budget.viewSharedPlan);

module.exports = router;
