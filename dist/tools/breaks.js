import { getPool, sql } from '../database.js';
import { tables, MAX_ROWS } from '../config.js';
import { sanitizeDate, sanitizePosInt, optionalStr, optionalInt, requiredStr } from '../guard.js';
export const breakTools = [
    {
        name: 'im_get_breaks',
        description: 'Retrieve open break/exception items with optional filters. Key morning-check tool. Returns break reference, amounts, currency, age, and status.',
        inputSchema: {
            type: 'object',
            properties: {
                value_date: {
                    type: 'string',
                    description: 'Filter by value date (YYYY-MM-DD). Omit for all dates.',
                },
                entity: {
                    type: 'string',
                    description: 'Filter by entity/book name (partial match)',
                },
                currency: {
                    type: 'string',
                    description: 'Filter by currency code e.g. USD, GBP, EUR',
                },
                status: {
                    type: 'string',
                    description: 'Break status filter: OPEN, PENDING, RESOLVED, WAIVED (default: OPEN)',
                },
                recon_group: {
                    type: 'string',
                    description: 'Filter by recon group name (partial match)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows to return (default 100, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_aged_breaks',
        description: 'Find break/exception items older than a specified number of days. Critical for break ageing reviews and escalations.',
        inputSchema: {
            type: 'object',
            properties: {
                age_days: {
                    type: 'number',
                    description: 'Minimum age in days (e.g. 5 returns breaks open for 5+ days)',
                },
                entity: {
                    type: 'string',
                    description: 'Filter by entity/book (partial match)',
                },
                currency: {
                    type: 'string',
                    description: 'Filter by currency code',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 100, max ${MAX_ROWS})`,
                },
            },
            required: ['age_days'],
        },
    },
    {
        name: 'im_get_break_details',
        description: 'Get full details of a specific break/exception by its exception ID. Shows both sides of the break, amounts, differences, and history.',
        inputSchema: {
            type: 'object',
            properties: {
                exception_id: {
                    type: 'string',
                    description: 'The exception/break ID',
                },
            },
            required: ['exception_id'],
        },
    },
    {
        name: 'im_break_aging_report',
        description: 'Summarise open breaks by age buckets (0-2, 3-5, 6-10, 11-30, 30+ days) grouped by currency and entity. Essential for daily ageing review.',
        inputSchema: {
            type: 'object',
            properties: {
                entity: {
                    type: 'string',
                    description: 'Filter by entity (optional)',
                },
                currency: {
                    type: 'string',
                    description: 'Filter by currency (optional)',
                },
                recon_group: {
                    type: 'string',
                    description: 'Filter by recon group name (optional)',
                },
            },
            required: [],
        },
    },
];
export async function handleBreakTool(name, args) {
    switch (name) {
        case 'im_get_breaks': return getBreaks(args);
        case 'im_get_aged_breaks': return getAgedBreaks(args);
        case 'im_get_break_details': return getBreakDetails(args);
        case 'im_break_aging_report': return breakAgingReport(args);
        default: throw new Error(`Unknown break tool: ${name}`);
    }
}
async function getBreaks(args) {
    const valueDate = optionalStr(args, 'value_date');
    if (valueDate)
        sanitizeDate(valueDate);
    const entity = optionalStr(args, 'entity');
    const currency = optionalStr(args, 'currency');
    const status = optionalStr(args, 'status') ?? 'OPEN';
    const reconGroup = optionalStr(args, 'recon_group');
    const limit = optionalInt(args, 'limit', 100);
    const pool = await getPool();
    const req = pool.request()
        .input('status', sql.NVarChar(20), status)
        .input('limit', sql.Int, limit);
    if (valueDate)
        req.input('valueDate', sql.Date, valueDate);
    if (entity)
        req.input('entity', sql.NVarChar(200), `%${entity}%`);
    if (currency)
        req.input('currency', sql.NVarChar(10), currency.toUpperCase());
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    const res = await req.query(`
    SELECT TOP (@limit)
      e.EXCEPTION_ID,
      rg.RECON_GROUP_NAME                   AS recon_group,
      e.VALUE_DATE,
      e.ENTITY,
      e.CURRENCY,
      e.AMOUNT_A,
      e.AMOUNT_B,
      e.AMOUNT_A - ISNULL(e.AMOUNT_B, 0)   AS difference,
      e.BREAK_TYPE,
      e.BREAK_REASON,
      e.AGE_DAYS,
      e.STATUS,
      e.ASSIGNED_TO,
      e.CREATED_DATE
    FROM ${tables.exception} e
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = e.RECON_GROUP_ID
    WHERE e.STATUS = @status
      ${valueDate ? 'AND e.VALUE_DATE       = @valueDate' : ''}
      ${entity ? 'AND e.ENTITY           LIKE @entity' : ''}
      ${currency ? 'AND e.CURRENCY         = @currency' : ''}
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME LIKE @reconGroup' : ''}
    ORDER BY e.AGE_DAYS DESC, ABS(e.AMOUNT_A - ISNULL(e.AMOUNT_B, 0)) DESC
  `);
    return fmt(res.recordset, `Open breaks (status=${status}): ${res.recordset.length} found`);
}
async function getAgedBreaks(args) {
    const ageDays = sanitizePosInt(args['age_days'], 'age_days', 9999);
    const entity = optionalStr(args, 'entity');
    const currency = optionalStr(args, 'currency');
    const limit = optionalInt(args, 'limit', 100);
    const pool = await getPool();
    const req = pool.request()
        .input('ageDays', sql.Int, ageDays)
        .input('limit', sql.Int, limit);
    if (entity)
        req.input('entity', sql.NVarChar(200), `%${entity}%`);
    if (currency)
        req.input('currency', sql.NVarChar(10), currency.toUpperCase());
    const res = await req.query(`
    SELECT TOP (@limit)
      e.EXCEPTION_ID,
      rg.RECON_GROUP_NAME   AS recon_group,
      e.VALUE_DATE,
      e.ENTITY,
      e.CURRENCY,
      e.AMOUNT_A,
      e.AMOUNT_B,
      e.AMOUNT_A - ISNULL(e.AMOUNT_B, 0) AS difference,
      e.BREAK_TYPE,
      e.BREAK_REASON,
      e.AGE_DAYS,
      e.STATUS,
      e.ASSIGNED_TO,
      e.CREATED_DATE
    FROM ${tables.exception} e
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = e.RECON_GROUP_ID
    WHERE e.STATUS IN ('OPEN', 'PENDING')
      AND e.AGE_DAYS >= @ageDays
      ${entity ? 'AND e.ENTITY   LIKE @entity' : ''}
      ${currency ? 'AND e.CURRENCY = @currency' : ''}
    ORDER BY e.AGE_DAYS DESC, ABS(e.AMOUNT_A - ISNULL(e.AMOUNT_B, 0)) DESC
  `);
    return fmt(res.recordset, `Aged breaks (≥${ageDays} days): ${res.recordset.length} found`);
}
async function getBreakDetails(args) {
    const exceptionId = requiredStr(args, 'exception_id');
    const pool = await getPool();
    const res = await pool.request()
        .input('exceptionId', sql.NVarChar(100), exceptionId)
        .query(`
      SELECT
        e.*,
        rg.RECON_GROUP_NAME
      FROM ${tables.exception} e
      JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = e.RECON_GROUP_ID
      WHERE e.EXCEPTION_ID = @exceptionId
    `);
    if (res.recordset.length === 0) {
        return { content: [{ type: 'text', text: `No break found with ID: ${exceptionId}` }] };
    }
    return fmt(res.recordset, `Break details for ${exceptionId}`);
}
async function breakAgingReport(args) {
    const entity = optionalStr(args, 'entity');
    const currency = optionalStr(args, 'currency');
    const reconGroup = optionalStr(args, 'recon_group');
    const pool = await getPool();
    const req = pool.request();
    if (entity)
        req.input('entity', sql.NVarChar(200), `%${entity}%`);
    if (currency)
        req.input('currency', sql.NVarChar(10), currency.toUpperCase());
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    const res = await req.query(`
    SELECT
      rg.RECON_GROUP_NAME                                             AS recon_group,
      e.CURRENCY,
      SUM(CASE WHEN e.AGE_DAYS BETWEEN 0  AND 2  THEN 1 ELSE 0 END) AS [0_2_days],
      SUM(CASE WHEN e.AGE_DAYS BETWEEN 3  AND 5  THEN 1 ELSE 0 END) AS [3_5_days],
      SUM(CASE WHEN e.AGE_DAYS BETWEEN 6  AND 10 THEN 1 ELSE 0 END) AS [6_10_days],
      SUM(CASE WHEN e.AGE_DAYS BETWEEN 11 AND 30 THEN 1 ELSE 0 END) AS [11_30_days],
      SUM(CASE WHEN e.AGE_DAYS > 30               THEN 1 ELSE 0 END) AS [over_30_days],
      COUNT(*)                                                        AS total_breaks,
      SUM(ABS(e.AMOUNT_A - ISNULL(e.AMOUNT_B, 0)))                   AS total_break_amount
    FROM ${tables.exception} e
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = e.RECON_GROUP_ID
    WHERE e.STATUS IN ('OPEN', 'PENDING')
      ${entity ? 'AND e.ENTITY            LIKE @entity' : ''}
      ${currency ? 'AND e.CURRENCY           = @currency' : ''}
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME  LIKE @reconGroup' : ''}
    GROUP BY rg.RECON_GROUP_NAME, e.CURRENCY
    ORDER BY total_break_amount DESC
  `);
    return fmt(res.recordset, `Break aging report: ${res.recordset.length} group(s)`);
}
function fmt(rows, header) {
    const text = rows.length === 0
        ? `${header}\n\nNo records found.`
        : `${header}\n\n${JSON.stringify(rows, null, 2)}`;
    return { content: [{ type: 'text', text }] };
}
//# sourceMappingURL=breaks.js.map