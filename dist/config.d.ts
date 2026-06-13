import type { config as MssqlConfig } from 'mssql';
export declare function buildDbConfig(): MssqlConfig;
export declare const tables: {
    readonly item: string;
    readonly match: string;
    readonly exception: string;
    readonly reconGroup: string;
    readonly jobLog: string;
    readonly errorLog: string;
    readonly dataLoad: string;
    readonly auditLog: string;
};
export declare const MAX_ROWS: number;
export declare function configSummary(): Record<string, unknown>;
