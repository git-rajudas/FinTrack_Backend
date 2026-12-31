const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authRateLimiter } = require('../middleware/auth');

router.post('/signup', authRateLimiter, authController.signup);
router.post('/login', authRateLimiter, authController.login);

module.exports = router;