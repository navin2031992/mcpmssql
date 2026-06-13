import sql from 'mssql';
export declare function getPool(): Promise<sql.ConnectionPool>;
export declare function closePool(): Promise<void>;
export { sql };
