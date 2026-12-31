const app = require('./app');
const env = require('./config/env');
const { pool, initDatabase } = require('./config/db');

async function startServer() {
    try {
        if (env.databaseUrl) {
            await initDatabase();
        }

        const server = app.listen(env.port, () => {
            console.log(`🚀 FinTrack API server running on http://localhost:${env.port}`);
        });

        // Graceful shutdown on Ctrl+C or cloud container restart
        const shutdown = async () => {
            console.log('\nShutting down gracefully...');
            server.close(async () => {
                await pool.end();
                process.exit(0);
            });
        };

        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
    } catch (err) {
        console.error('❌ Failed to start server:', err);
        process.exit(1);
    }
}

startServer();