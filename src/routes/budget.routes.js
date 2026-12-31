const express = require('express');
const router = express.Router();
const budgetController = require('../controllers/budget.controller');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/dashboard', budgetController.getDashboard);
router.put('/budgets', budgetController.updateBudgets);

module.exports = router;