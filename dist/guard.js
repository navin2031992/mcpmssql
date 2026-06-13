const WRITE_KEYWORDS = /\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|EXEC|EXECUTE|MERGE|GRANT|REVOKE|DENY|BULK\s+INSERT|OPENROWSET|OPENDATASOURCE|INTO\s+OUTFILE|LOAD\s+DATA)\b/i;
const COMMENT_RE = /--|\/\*|\*\//;
export function assertSelectOnly(rawSql) {
    if (COMMENT_RE.test(rawSql)) {
        throw new Error('SQL comments (-- or /* */) are not permitted.');
    }
    // Strip single-quoted string literals before keyword scan
    const stripped = rawSql.replace(/'(?:[^']|'')*'/g, "''");
    if (WRITE_KEYWORDS.test(stripped)) {
        throw new Error('Only SELECT (and CTEs starting with WITH) are allowed. ' +
            'Write operations are blocked for safety.');
    }
    const trimmed = stripped.trimStart().toUpperCase();
    if (!trimmed.startsWith('SELECT') && !trimmed.startsWith('WITH')) {
        throw new Error('Query must begin with SELECT or WITH.');
    }
}
export function sanitizeDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error(`Invalid date "${value}". Use YYYY-MM-DD format.`);
    }
    return value;
}
export function sanitizePosInt(value, name, max = 2_000) {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n < 1 || n > max) {
        throw new Error(`"${name}" must be an integer between 1 and ${max}.`);
    }
    return n;
}
export function sanitizeAlphaNum(value, name) {
    if (!/^[\w\s\-./]+$/.test(value)) {
        throw new Error(`"${name}" contains invalid characters.`);
    }
    return value;
}
export function optionalStr(args, key) {
    const v = args[key];
    if (v === undefined || v === null || v === '')
        return undefined;
    if (typeof v !== 'string')
        throw new Error(`"${key}" must be a string.`);
    return v;
}
export function requiredStr(args, key) {
    const v = args[key];
    if (typeof v !== 'string' || !v.trim()) {
        throw new Error(`"${key}" is required and must be a non-empty string.`);
    }
    return v;
}
export function optionalInt(args, key, defaultVal, max = 2_000) {
    const v = args[key];
    if (v === undefined || v === null)
        return defaultVal;
    return sanitizePosInt(v, key, max);
}
//# sourceMappingURL=guard.js.map