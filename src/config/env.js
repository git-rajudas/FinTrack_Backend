require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
    console.error('❌ FATAL: JWT_SECRET must be set in production.');
    process.exit(1);
}

if (!process.env.DATABASE_URL) {
    console.warn('⚠️  WARNING: DATABASE_URL is not set in .env. Database queries will fail until configured.');
}

module.exports = {
    port: Number(process.env.PORT) || 4000,
    isProd,
    jwtSecret: process.env.JWT_SECRET || 'dev_only_change_me_in_env',
    databaseUrl: process.env.DATABASE_URL || '',
    corsOrigin: process.env.CORS_ORIGIN || '*'
};