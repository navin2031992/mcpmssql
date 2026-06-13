export declare function assertSelectOnly(rawSql: string): void;
export declare function sanitizeDate(value: string): string;
export declare function sanitizePosInt(value: unknown, name: string, max?: number): number;
export declare function sanitizeAlphaNum(value: string, name: string): string;
export declare function optionalStr(args: Record<string, unknown>, key: string): string | undefined;
export declare function requiredStr(args: Record<string, unknown>, key: string): string;
export declare function optionalInt(args: Record<string, unknown>, key: string, defaultVal: number, max?: number): number;
