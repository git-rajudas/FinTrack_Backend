const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, DEFAULT_CATEGORIES } = require('../config/db');
const env = require('../config/env');

async function signup(req, res, next) {
    const client = await pool.connect();
    try {
        const { fullName, email, password, defaultMonthlySalary = 0, currencyCode = '₹' } = req.body;

        if (!fullName || !email || !password || password.length < 4) {
            return res.status(400).json({ error: 'Full name, valid email, and password (min 4 chars) are required.' });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const passwordHash = await bcrypt.hash(password, 10);

        await client.query('BEGIN');

        const userResult = await client.query(
            `INSERT INTO users (full_name, email, password_hash, default_monthly_salary, currency_code)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, full_name, email, default_monthly_salary, currency_code, created_at`,
            [fullName.trim(), normalizedEmail, passwordHash, Number(defaultMonthlySalary) || 0, currencyCode]
        );
        const user = userResult.rows[0];

        for (const cat of DEFAULT_CATEGORIES) {
            await client.query(
                `INSERT INTO categories (user_id, name, type, icon, color_hex)
                 VALUES ($1, $2, $3, $4, $5)`,
                [user.id, cat.name, cat.type, cat.icon, cat.color_hex]
            );
        }

        await client.query('COMMIT');

        const token = jwt.sign({ userId: user.id }, env.jwtSecret, { expiresIn: '30d' });
        res.status(201).json({ token, user });
    } catch (err) {
        await client.query('ROLLBACK');
        if (err.code === '23505') {
            return res.status(409).json({ error: 'An account with this email already exists.' });
        }
        next(err);
    } finally {
        client.release();
    }
}

async function login(req, res, next) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }

        const result = await pool.query(
            `SELECT id, full_name, email, password_hash, default_monthly_salary, currency_code, created_at
             FROM users WHERE email = $1`,
            [email.trim().toLowerCase()]
        );

        const user = result.rows[0];
        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        const token = jwt.sign({ userId: user.id }, env.jwtSecret, { expiresIn: '30d' });
        delete user.password_hash;

        res.json({ token, user });
    } catch (err) {
        next(err);
    }
}

module.exports = { signup, login };