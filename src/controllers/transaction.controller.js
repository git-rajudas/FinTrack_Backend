const { pool } = require('../config/db');
const { parseMonthToDate } = require('./budget.controller');

async function getTransactions(req, res, next) {
    try {
        const budgetMonth = parseMonthToDate(req.query.month);
        const result = await pool.query(
            `SELECT t.id, t.type, t.amount, t.note,
                    TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date,
                    c.id AS category_id, c.name AS category_name, c.icon AS category_icon
             FROM transactions t
             LEFT JOIN categories c ON t.category_id = c.id
             WHERE t.user_id = $1
               AND DATE_TRUNC('month', t.transaction_date) = DATE_TRUNC('month', $2::DATE)
             ORDER BY t.transaction_date DESC, t.created_at DESC`,
            [req.userId, budgetMonth]
        );
        res.json({ transactions: result.rows });
    } catch (err) {
        next(err);
    }
}

async function createTransaction(req, res, next) {
    try {
        const { categoryId, amount, type, note = '', date } = req.body;
        if (!amount || Number(amount) <= 0 || !['income', 'expense'].includes(type)) {
            return res.status(400).json({ error: 'Valid positive amount and type (income/expense) are required.' });
        }

        if (categoryId) {
            const catCheck = await pool.query(
                `SELECT id FROM categories WHERE id = $1 AND user_id = $2`,
                [categoryId, req.userId]
            );
            if (catCheck.rowCount === 0) {
                return res.status(403).json({ error: 'Invalid category for this user.' });
            }
        }

        const result = await pool.query(
            `INSERT INTO transactions (user_id, category_id, amount, type, note, transaction_date)
             VALUES ($1, $2, $3, $4, $5, COALESCE($6::DATE, CURRENT_DATE))
             RETURNING id, category_id, amount, type, note, TO_CHAR(transaction_date, 'YYYY-MM-DD') AS date`,
            [req.userId, categoryId || null, Number(amount), type, note.trim(), date || null]
        );

        res.status(201).json({ transaction: result.rows[0] });
    } catch (err) {
        next(err);
    }
}

async function deleteTransaction(req, res, next) {
    try {
        const result = await pool.query(
            `DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id`,
            [req.params.id, req.userId]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Transaction not found.' });
        }
        res.json({ deletedId: req.params.id });
    } catch (err) {
        next(err);
    }
}

module.exports = { getTransactions, createTransaction, deleteTransaction };