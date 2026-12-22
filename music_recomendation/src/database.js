import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const poolOptions = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME || 'music_db',
        user: process.env.DB_USER || 'music_user',
        password: process.env.DB_PASSWORD
    };

export const database = new Pool({
    ...poolOptions,
    max: Number(process.env.DB_POOL_SIZE || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
});

export async function closeDatabase() {
    await database.end();
}