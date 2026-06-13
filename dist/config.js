export function buildDbConfig() {
    const server = process.env.MSSQL_SERVER;
    if (!server)
        throw new Error('MSSQL_SERVER environment variable is required');
    const database = process.env.MSSQL_DATABASE;
    if (!database)
        throw new Error('MSSQL_DATABASE environment variable is required');
    return {
        server,
        database,
        user: process.env.MSSQL_USER,
        password: process.env.MSSQL_PASSWORD,
        port: Number(process.env.MSSQL_PORT ?? '1433'),
        options: {
            encrypt: process.env.MSSQL_ENCRYPT !== 'false',
            trustServerCertificate: process.env.MSSQL_TRUST_CERT === 'true',
            enableArithAbort: true,
            connectTimeout: 30_000,
            requestTimeout: 60_000,
        },
        pool: {
            max: 10,
            min: 2,
            idleTimeoutMillis: 30_000,
        },
    };
}
export const tables = {
    item: process.env.IM_TBL_ITEM ?? 'dbo.ITEM',
    match: process.env.IM_TBL_MATCH ?? 'dbo.MATCH_RESULT',
    exception: process.env.IM_TBL_EXCEPTION ?? 'dbo.EXCEPTION',
    reconGroup: process.env.IM_TBL_RECON_GROUP ?? 'dbo.RECON_GROUP',
    jobLog: process.env.IM_TBL_JOB_LOG ?? 'dbo.JOB_LOG',
    errorLog: process.env.IM_TBL_ERROR_LOG ?? 'dbo.ERROR_LOG',
    dataLoad: process.env.IM_TBL_DATA_LOAD ?? 'dbo.DATA_LOAD_LOG',
    auditLog: process.env.IM_TBL_AUDIT_LOG ?? 'dbo.AUDIT_LOG',
};
export const MAX_ROWS = Math.min(Number(process.env.MAX_ROWS ?? '500'), 2_000);
export function configSummary() {
    return {
        server: process.env.MSSQL_SERVER ?? '(not set)',
        database: process.env.MSSQL_DATABASE ?? '(not set)',
        user: process.env.MSSQL_USER ?? '(not set)',
        port: process.env.MSSQL_PORT ?? '1433',
        encrypt: process.env.MSSQL_ENCRYPT !== 'false',
        trustServerCertificate: process.env.MSSQL_TRUST_CERT === 'true',
        maxRows: MAX_ROWS,
        tables,
    };
}
//# sourceMappingURL=config.js.map