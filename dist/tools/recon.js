import { getPool, sql } from '../database.js';
import { tables, MAX_ROWS } from '../config.js';
import { sanitizeDate, optionalStr } from '../guard.js';
export const reconTools = [
    {
        name: 'im_get_recon_groups',
        description: 'List all reconciliation groups/sets defined in IntelliMatch. Shows group name, type, and active status.',
        inputSchema: {
            type: 'object',
            properties: {
                active_only: {
                    type: 'boolean',
                    description: 'If true, return only active recon groups (default: true)',
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_recon_summary',
        description: 'Get a reconciliation summary for a specific value date. Shows matched, unmatched, and exception counts with match % per recon group.',
        inputSchema: {
            type: 'object',
            properties: {
                value_date: {
                    type: 'string',
                    description: 'Value date to summarise (YYYY-MM-DD). Defaults to today.',
                },
                recon_group: {
                    type: 'string',
                    description: 'Filter to a specific recon group name (optional)',
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_match_statistics',
        description: 'Get detailed match rate statistics for a date range: total items, matched, unmatched, exceptions, break amounts by currency.',
        inputSchema: {
            type: 'object',
            properties: {
                from_date: {
                    type: 'string',
                    description: 'Start date (YYYY-MM-DD). Defaults to today.',
                },
                to_date: {
                    type: 'string',
                    description: 'End date (YYYY-MM-DD). Defaults to from_date.',
                },
                recon_group: {
                    type: 'string',
                    description: 'Filter to a specific recon group (optional)',
                },
            },
            required: [],
        },
    },
];
export async function handleReconTool(name, args) {
    switch (name) {
        case 'im_get_recon_groups': return getReconGroups(args);
        case 'im_get_recon_summary': return getReconSummary(args);
        case 'im_get_match_statistics': return getMatchStatistics(args);
        default: throw new Error(`Unknown recon tool: ${name}`);
    }
}
async function getReconGroups(args) {
    const activeOnly = args['active_only'] !== false;
    const pool = await getPool();
    const res = await pool.request()
        .input('activeOnly', sql.Bit, activeOnly ? 1 : 0)
        .query(`
      SELECT TOP ${MAX_ROWS}
        RECON_GROUP_ID,
        RECON_GROUP_NAME,
        RECON_TYPE,
        IS_ACTIVE,
        DESCRIPTION,
        CREATED_DATE
      FROM ${tables.reconGroup}
      WHERE (@activeOnly = 0 OR IS_ACTIVE = 1)
      ORDER BY RECON_GROUP_NAME
    `);
    return formatTable(res.recordset, `Recon groups${activeOnly ? ' (active only)' : ''}: ${res.recordset.length} found`);
}
async function getReconSummary(args) {
    const today = new Date().toISOString().slice(0, 10);
    const valueDate = sanitizeDate(optionalStr(args, 'value_date') ?? today);
    const reconGroup = optionalStr(args, 'recon_group');
    const pool = await getPool();
    const req = pool.request()
        .input('valueDate', sql.Date, valueDate);
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), reconGroup);
    const res = await req.query(`
    SELECT
      rg.RECON_GROUP_NAME                                                AS recon_group,
      COUNT(*)                                                           AS total_items,
      SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED'   THEN 1 ELSE 0 END)    AS matched,
      SUM(CASE WHEN i.MATCH_STATUS = 'UNMATCHED' THEN 1 ELSE 0 END)    AS unmatched,
      SUM(CASE WHEN i.MATCH_STATUS = 'EXCEPTION' THEN 1 ELSE 0 END)    AS exceptions,
      SUM(CASE WHEN i.MATCH_STATUS = 'PARTIAL'   THEN 1 ELSE 0 END)    AS partial,
      CAST(
        SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED' THEN 1 ELSE 0 END) * 100.0
        / NULLIF(COUNT(*), 0)
      AS DECIMAL(6,2))                                                  AS match_pct
    FROM ${tables.item} i
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
    WHERE i.VALUE_DATE = @valueDate
      AND (${reconGroup ? 'rg.RECON_GROUP_NAME = @reconGroup' : '1=1'})
    GROUP BY rg.RECON_GROUP_NAME
    ORDER BY rg.RECON_GROUP_NAME
  `);
    return formatTable(res.recordset, `Recon summary for ${valueDate}: ${res.recordset.length} group(s)`);
}
async function getMatchStatistics(args) {
    const today = new Date().toISOString().slice(0, 10);
    const fromDate = sanitizeDate(optionalStr(args, 'from_date') ?? today);
    const toDate = sanitizeDate(optionalStr(args, 'to_date') ?? fromDate);
    const reconGroup = optionalStr(args, 'recon_group');
    const pool = await getPool();
    const req = pool.request()
        .input('fromDate', sql.Date, fromDate)
        .input('toDate', sql.Date, toDate);
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), reconGroup);
    const res = await req.query(`
    SELECT
      i.CURRENCY,
      COUNT(*)                                                           AS total_items,
      SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED'   THEN 1 ELSE 0 END)    AS matched,
      SUM(CASE WHEN i.MATCH_STATUS = 'UNMATCHED' THEN 1 ELSE 0 END)    AS unmatched,
      SUM(CASE WHEN i.MATCH_STATUS = 'EXCEPTION' THEN 1 ELSE 0 END)    AS exceptions,
      CAST(
        SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED' THEN 1 ELSE 0 END) * 100.0
        / NULLIF(COUNT(*), 0)
      AS DECIMAL(6,2))                                                  AS match_pct,
      SUM(CASE WHEN i.MATCH_STATUS <> 'MATCHED'  THEN i.AMOUNT ELSE 0 END) AS break_amount
    FROM ${tables.item} i
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
    WHERE i.VALUE_DATE BETWEEN @fromDate AND @toDate
      AND (${reconGroup ? 'rg.RECON_GROUP_NAME = @reconGroup' : '1=1'})
    GROUP BY i.CURRENCY
    ORDER BY break_amount DESC
  `);
    return formatTable(res.recordset, `Match statistics ${fromDate} → ${toDate}: ${res.recordset.length} currency group(s)`);
}
function formatTable(rows, header) {
    if (rows.length === 0)
        return { content: [{ type: 'text', text: `${header}\n\nNo records found.` }] };
    return { content: [{ type: 'text', text: `${header}\n\n${JSON.stringify(rows, null, 2)}` }] };
}
//# sourceMappingURL=recon.js.map