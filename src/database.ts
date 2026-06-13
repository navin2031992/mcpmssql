import sql from 'mssql';
import { buildDbConfig } from './config.js';

let pool: sql.ConnectionPool | null = null;

export async function getPool(): Promise<sql.ConnectionPool> {
  if (pool?.connected) return pool;

  const cfg = buildDbConfig();
  pool = new sql.ConnectionPool(cfg);

  pool.on('error', (err: Error) => {
    process.stderr.write(`Connection pool error: ${err.message}\n`);
    pool = null;
  });

  await pool.connect();
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.close();
    pool = null;
  }
}

export { sql };
