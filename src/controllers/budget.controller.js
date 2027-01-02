const { pool } = require('../config/db');

function parseMonthToDate(monthStr) {
    if (!monthStr || !/^\d{4}-\d{2}$/.test(monthStr)) {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}-01`;
    }
    return `${monthStr}-01`;
}

async function getDashboard(req, res, next) {
    try {
        const budgetMonth = parseMonthToDate(req.query.month);

        // Run all 3 dashboard queries in parallel (3x faster than sequential)
        const [userRes, summaryRes, catRes] = await Promise.all([
            pool.query(
                `SELECT default_monthly_salary, currency_code FROM users WHERE id = $1`,
                [req.userId]
            ),
            pool.query(
                `WITH monthly_totals AS (
                    SELECT
                        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS extra_income,
                        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS total_spent
                    FROM transactions
                    WHERE user_id = $1
                      AND DATE_TRUNC('month', transaction_date) = DATE_TRUNC('month', $2::DATE)
                ),
                overall_budget AS (
                    SELECT limit_amount, monthly_salary
                    FROM monthly_budgets
                    WHERE user_id = $1
                      AND category_id IS NULL
                      AND budget_month = DATE_TRUNC('month', $2::DATE)
                )
                SELECT
                    t.extra_income,
                    t.total_spent,
                    COALESCE(b.limit_amount, 0) AS overall_budget,
                    b.monthly_salary
                FROM monthly_totals t
                LEFT JOIN overall_budget b ON TRUE`,
                [req.userId, budgetMonth]
            ),
            pool.query(
                `SELECT
                    c.id, c.name, c.icon, c.color_hex,
                    COALESCE(b.limit_amount, 0) AS category_budget,
                    COALESCE(SUM(t.amount), 0) AS spent,
                    GREATEST(COALESCE(SUM(t.amount), 0) - COALESCE(b.limit_amount, 0), 0) AS overspend
                 FROM categories c
                 LEFT JOIN monthly_budgets b
                    ON b.category_id = c.id
                    AND b.user_id = c.user_id
                    AND b.budget_month = DATE_TRUNC('month', $2::DATE)
                 LEFT JOIN transactions t
                    ON t.category_id = c.id
                    AND t.user_id = c.user_id
                    AND t.type = 'expense'
                    AND DATE_TRUNC('month', t.transaction_date) = DATE_TRUNC('month', $2::DATE)
                 WHERE c.user_id = $1 AND c.type = 'expense'
                 GROUP BY c.id, c.name, c.icon, c.color_hex, b.limit_amount
                 ORDER BY overspend DESC, spent DESC`,
                [req.userId, budgetMonth]
            )
        ]);

        const defaultSalary = Number(userRes.rows[0]?.default_monthly_salary || 0);
        const row = summaryRes.rows[0];
        const monthlySalary = row.monthly_salary !== null ? Number(row.monthly_salary) : defaultSalary;
        const extraIncome = Number(row.extra_income);
        const totalIncome = monthlySalary + extraIncome;
        const totalSpent = Number(row.total_spent);
        const overallBudget = Number(row.overall_budget);
        const overspendAmount = overallBudget > 0 ? Math.max(totalSpent - overallBudget, 0) : 0;

        res.json({
            month: budgetMonth.slice(0, 7),
            currency: userRes.rows[0]?.currency_code || '₹',
            monthlySalary,
            extraIncome,
            totalIncome,
            totalSpent,
            remainingBalance: totalIncome - totalSpent,
            overallBudget,
            overspendAmount,
            isOverBudget: overallBudget > 0 && totalSpent > overallBudget,
            categories: catRes.rows.map(c => ({
                id: c.id,
                name: c.name,
                icon: c.icon,
                colorHex: c.color_hex,
                limit: Number(c.category_budget),
                spent: Number(c.spent),
                overspend: Number(c.category_budget) > 0 ? Number(c.overspend) : 0
            }))
        });
    } catch (err) {
        next(err);
    }
}

async function updateBudgets(req, res, next) {
    const client = await pool.connect();
    try {
        const { month, overallBudget, monthlySalary, categoryLimits } = req.body;
        const budgetMonth = parseMonthToDate(month);

        await client.query('BEGIN');

        if (overallBudget !== undefined || monthlySalary !== undefined) {
            const parsedBudget = overallBudget !== undefined && overallBudget !== null
                ? Math.max(0, Number(overallBudget))
                : null;
            const parsedSalary = monthlySalary !== undefined && monthlySalary !== null
                ? Math.max(0, Number(monthlySalary))
                : null;

            await client.query(
                `INSERT INTO monthly_budgets (user_id, category_id, budget_month, limit_amount, monthly_salary)
                 VALUES ($1, NULL, DATE_TRUNC('month', $2::DATE), COALESCE($3, 0), $4)
                 ON CONFLICT (user_id, budget_month) WHERE category_id IS NULL
                 DO UPDATE SET
                    limit_amount = COALESCE($3, monthly_budgets.limit_amount),
                    monthly_salary = COALESCE($4, monthly_budgets.monthly_salary)`,
                [req.userId, budgetMonth, parsedBudget, parsedSalary]
            );
        }

        // Single bulk upsert using UNNEST + ownership JOIN (replaces slow per-category loop)
        if (Array.isArray(categoryLimits) && categoryLimits.length > 0) {
            const catIds = [];
            const limits = [];
            for (const item of categoryLimits) {
                if (!item.categoryId) continue;
                catIds.push(item.categoryId);
                limits.push(Math.max(0, Number(item.limitAmount) || 0));
            }

            if (catIds.length > 0) {
                await client.query(
                    `INSERT INTO monthly_budgets (user_id, category_id, budget_month, limit_amount)
                     SELECT $1, c.id, DATE_TRUNC('month', $2::DATE), v.limit_amount
                     FROM UNNEST($3::uuid[], $4::numeric[]) AS v(category_id, limit_amount)
                     JOIN categories c ON c.id = v.category_id AND c.user_id = $1
                     ON CONFLICT (user_id, category_id, budget_month) WHERE category_id IS NOT NULL
                     DO UPDATE SET limit_amount = EXCLUDED.limit_amount`,
                    [req.userId, budgetMonth, catIds, limits]
                );
            }
        }

        await client.query('COMMIT');
        res.json({ message: 'Monthly budgets updated successfully.' });
    } catch (err) {
        await client.query('ROLLBACK');
        next(err);
    } finally {
        client.release();
    }
}

module.exports = { parseMonthToDate, getDashboard, updateBudgets };