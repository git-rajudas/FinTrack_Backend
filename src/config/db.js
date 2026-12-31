const dns = require('dns');
const { Pool } = require('pg');
const env = require('./env');

// Force IPv4 resolution first (fixes ENETUNREACH on IPv4-only hosts like Render)
dns.setDefaultResultOrder('ipv4first');

const pool = new Pool({
    connectionString: env.databaseUrl,
    ssl: env.databaseUrl && !env.databaseUrl.includes('localhost') && !env.databaseUrl.includes('127.0.0.1')
        ? { rejectUnauthorized: false }
        : false
});

const DEFAULT_CATEGORIES = [
    { name: 'Food', type: 'expense', icon: '🍔', color_hex: '#F97316' },
    { name: 'Rent/Bills', type: 'expense', icon: '🏠', color_hex: '#6366F1' },
    { name: 'Transport', type: 'expense', icon: '🚕', color_hex: '#0EA5E9' },
    { name: 'Shopping', type: 'expense', icon: '🛍️', color_hex: '#EC4899' },
    { name: 'Fun', type: 'expense', icon: '🎬', color_hex: '#8B5CF6' },
    { name: 'Health', type: 'expense', icon: '💊', color_hex: '#EF4444' },
    { name: 'Subs', type: 'expense', icon: '📱', color_hex: '#14B8A6' },
    { name: 'Other', type: 'expense', icon: '📦', color_hex: '#64748B' },
    { name: 'Bonus', type: 'income', icon: '🎉', color_hex: '#10B981' },
    { name: 'Freelance', type: 'income', icon: '💻', color_hex: '#059669' },
    { name: 'Refund', type: 'income', icon: '↩️', color_hex: '#34D399' },
    { name: 'Other Income', type: 'income', icon: '💰', color_hex: '#10B981' }
];

async function initDatabase() {
    const schemaSQL = `
        CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

        CREATE TABLE IF NOT EXISTS users (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            full_name VARCHAR(100) NOT NULL,
            email VARCHAR(255) UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            default_monthly_salary NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
            currency_code VARCHAR(5) NOT NULL DEFAULT '₹',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS categories (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name VARCHAR(50) NOT NULL,
            type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
            icon VARCHAR(30) DEFAULT '💸',
            color_hex VARCHAR(7) DEFAULT '#10B981',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (user_id, name, type)
        );

        CREATE TABLE IF NOT EXISTS transactions (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
            amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
            type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
            note VARCHAR(255),
            transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_transactions_user_date
            ON transactions (user_id, transaction_date DESC);

        CREATE TABLE IF NOT EXISTS monthly_budgets (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
            budget_month DATE NOT NULL,
            limit_amount NUMERIC(12, 2) NOT NULL CHECK (limit_amount >= 0),
            monthly_salary NUMERIC(12, 2),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_overall_budget
            ON monthly_budgets (user_id, budget_month)
            WHERE category_id IS NULL;

        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_category_budget
            ON monthly_budgets (user_id, category_id, budget_month)
            WHERE category_id IS NOT NULL;

        -- Enable Row Level Security (blocks public PostgREST/anon access on Supabase
        -- while your Node.js backend continues working via the database owner role)
        ALTER TABLE users ENABLE ROW LEVEL SECURITY;
        ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
        ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
        ALTER TABLE monthly_budgets ENABLE ROW LEVEL SECURITY;
    `;

    await pool.query(schemaSQL);
    console.log('✅ PostgreSQL tables verified and ready.');
}

module.exports = { pool, initDatabase, DEFAULT_CATEGORIES };