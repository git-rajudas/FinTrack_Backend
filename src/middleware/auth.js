const jwt = require('jsonwebtoken');
const env = require('../config/env');

const authAttempts = new Map();

/**
 * Protects login/signup endpoints against brute-force password guessing
 */
function authRateLimiter(req, res, next) {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const windowMs = 15 * 60 * 1000; // 15 minutes
    const maxAttempts = 20;

    const record = authAttempts.get(ip) || { count: 0, resetAt: now + windowMs };
    if (now > record.resetAt) {
        record.count = 0;
        record.resetAt = now + windowMs;
    }

    record.count += 1;
    authAttempts.set(ip, record);

    if (record.count > maxAttempts) {
        return res.status(429).json({ error: 'Too many attempts. Please try again in 15 minutes.' });
    }
    next();
}

/**
 * Verifies Bearer JWT token and attaches req.userId
 */
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    jwt.verify(token, env.jwtSecret, (err, payload) => {
        if (err) {
            return res.status(403).json({ error: 'Session expired or invalid token. Please log in again.' });
        }
        req.userId = payload.userId;
        next();
    });
}

module.exports = { authenticateToken, authRateLimiter };