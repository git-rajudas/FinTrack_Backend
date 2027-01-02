const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

async function getProfile(req, res, next) {
    try {
        const [userRes, catRes] = await Promise.all([
            pool.query(
                `SELECT id, full_name, email, default_monthly_salary, currency_code, created_at
                 FROM users WHERE id = $1`,
                [req.userId]
            ),
            pool.query(
                `SELECT id, name, type, icon, color_hex
                 FROM categories WHERE user_id = $1 ORDER BY name ASC`,
                [req.userId]
            )
        ]);
        res.json({ user: userRes.rows[0], categories: catRes.rows });
    } catch (err) {
        next(err);
    }
}

async function updateProfile(req, res, next) {
    try {
        const { fullName, email, defaultMonthlySalary, currencyCode, newPassword } = req.body;

        let passwordHash = null;
        if (newPassword && newPassword.length >= 4) {
            passwordHash = await bcrypt.hash(newPassword, 10);
        }

        const result = await pool.query(
            `UPDATE users
             SET full_name = COALESCE($1, full_name),
                 email = COALESCE($2, email),
                 default_monthly_salary = COALESCE($3, default_monthly_salary),
                 currency_code = COALESCE($4, currency_code),
                 password_hash = COALESCE($5, password_hash),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $6
             RETURNING id, full_name, email, default_monthly_salary, currency_code, created_at`,
            [
                fullName ? fullName.trim() : null,
                email ? email.trim().toLowerCase() : null,
                defaultMonthlySalary !== undefined ? Number(defaultMonthlySalary) : null,
                currencyCode || null,
                passwordHash,
                req.userId
            ]
        );

        res.json({ user: result.rows[0] });
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'That email is already in use.' });
        }
        next(err);
    }
}

async function clearUserData(req, res, next) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`DELETE FROM transactions WHERE user_id = $1`, [req.userId]);
        await client.query(`DELETE FROM monthly_budgets WHERE user_id = $1`, [req.userId]);
        await client.query('COMMIT');
        res.json({ message: 'All transactions and budgets cleared.' });
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
}

module.exports = { getProfile, updateProfile, clearUserData };