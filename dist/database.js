import sql from 'mssql';
import { buildDbConfig } from './config.js';
let pool = null;
export async function getPool() {
    if (pool?.connected)
        return pool;
    const cfg = buildDbConfig();
    pool = new sql.ConnectionPool(cfg);
    pool.on('error', (err) => {
        process.stderr.write(`Connection pool error: ${err.message}\n`);
        pool = null;
    });
    await pool.connect();
    return pool;
}
export async function closePool() {
    if (pool) {
        await pool.close();
        pool = null;
    }
}
export { sql };
//# sourceMappingURL=database.js.map