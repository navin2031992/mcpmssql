import { getPool, sql } from '../database.js';
import { tables, MAX_ROWS } from '../config.js';
import { sanitizeDate, optionalStr, optionalInt, requiredStr } from '../guard.js';
export const itemTools = [
    {
        name: 'im_search_items',
        description: 'Search IntelliMatch items/transactions by reference, date, entity, currency, or match status. Useful for investigating specific transactions.',
        inputSchema: {
            type: 'object',
            properties: {
                item_ref: {
                    type: 'string',
                    description: 'Item reference or partial reference (uses LIKE search)',
                },
                value_date: {
                    type: 'string',
                    description: 'Value date (YYYY-MM-DD)',
                },
                entity: {
                    type: 'string',
                    description: 'Entity/book name (partial match)',
                },
                currency: {
                    type: 'string',
                    description: 'Currency code e.g. USD',
                },
                match_status: {
                    type: 'string',
                    description: 'MATCHED | UNMATCHED | EXCEPTION | PARTIAL',
                },
                source_system: {
                    type: 'string',
                    description: 'Source system name (partial match)',
                },
                recon_group: {
                    type: 'string',
                    description: 'Recon group name (partial match)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 50, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_item_details',
        description: 'Get full details of a specific IntelliMatch item including all columns, match result, and linked exception if any.',
        inputSchema: {
            type: 'object',
            properties: {
                item_id: {
                    type: 'string',
                    description: 'The item ID',
                },
            },
            required: ['item_id'],
        },
    },
    {
        name: 'im_get_unmatched_items',
        description: 'Retrieve unmatched items for a date with optional filters. Shows all items with MATCH_STATUS = UNMATCHED.',
        inputSchema: {
            type: 'object',
            properties: {
                value_date: {
                    type: 'string',
                    description: 'Value date (YYYY-MM-DD). Defaults to today.',
                },
                entity: {
                    type: 'string',
                    description: 'Filter by entity (partial match)',
                },
                currency: {
                    type: 'string',
                    description: 'Filter by currency code',
                },
                recon_group: {
                    type: 'string',
                    description: 'Filter by recon group name (partial match)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 100, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_daily_summary',
        description: 'Generate a daily BAU reconciliation summary: items loaded, match rates, open breaks, and job status for a given date.',
        inputSchema: {
            type: 'object',
            properties: {
                report_date: {
                    type: 'string',
                    description: 'The report date (YYYY-MM-DD). Defaults to today.',
                },
                recon_group: {
                    type: 'string',
                    description: 'Limit report to a specific recon group (optional)',
                },
            },
            required: [],
        },
    },
];
export async function handleItemTool(name, args) {
    switch (name) {
        case 'im_search_items': return searchItems(args);
        case 'im_get_item_details': return getItemDetails(args);
        case 'im_get_unmatched_items': return getUnmatchedItems(args);
        case 'im_get_daily_summary': return getDailySummary(args);
        default: throw new Error(`Unknown item tool: ${name}`);
    }
}
async function searchItems(args) {
    const itemRef = optionalStr(args, 'item_ref');
    const valueDate = optionalStr(args, 'value_date');
    if (valueDate)
        sanitizeDate(valueDate);
    const entity = optionalStr(args, 'entity');
    const currency = optionalStr(args, 'currency');
    const matchStatus = optionalStr(args, 'match_status');
    const sourceSystem = optionalStr(args, 'source_system');
    const reconGroup = optionalStr(args, 'recon_group');
    const limit = optionalInt(args, 'limit', 50);
    const pool = await getPool();
    const req = pool.request().input('limit', sql.Int, limit);
    if (itemRef)
        req.input('itemRef', sql.NVarChar(200), `%${itemRef}%`);
    if (valueDate)
        req.input('valueDate', sql.Date, valueDate);
    if (entity)
        req.input('entity', sql.NVarChar(200), `%${entity}%`);
    if (currency)
        req.input('currency', sql.NVarChar(10), currency.toUpperCase());
    if (matchStatus)
        req.input('matchStatus', sql.NVarChar(20), matchStatus.toUpperCase());
    if (sourceSystem)
        req.input('sourceSystem', sql.NVarChar(200), `%${sourceSystem}%`);
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    const res = await req.query(`
    SELECT TOP (@limit)
      i.ITEM_ID,
      i.ITEM_REF,
      rg.RECON_GROUP_NAME AS recon_group,
      i.VALUE_DATE,
      i.TRADE_DATE,
      i.ENTITY,
      i.CURRENCY,
      i.AMOUNT,
      i.MATCH_STATUS,
      i.SOURCE_SYSTEM,
      i.CREATED_DATE
    FROM ${tables.item} i
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
    WHERE 1=1
      ${itemRef ? 'AND i.ITEM_REF          LIKE @itemRef' : ''}
      ${valueDate ? 'AND i.VALUE_DATE          = @valueDate' : ''}
      ${entity ? 'AND i.ENTITY            LIKE @entity' : ''}
      ${currency ? 'AND i.CURRENCY            = @currency' : ''}
      ${matchStatus ? 'AND i.MATCH_STATUS        = @matchStatus' : ''}
      ${sourceSystem ? 'AND i.SOURCE_SYSTEM      LIKE @sourceSystem' : ''}
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME  LIKE @reconGroup' : ''}
    ORDER BY i.VALUE_DATE DESC, i.CREATED_DATE DESC
  `);
    return fmt(res.recordset, `Item search: ${res.recordset.length} found`);
}
async function getItemDetails(args) {
    const itemId = requiredStr(args, 'item_id');
    const pool = await getPool();
    const res = await pool.request()
        .input('itemId', sql.NVarChar(100), itemId)
        .query(`
      SELECT
        i.*,
        rg.RECON_GROUP_NAME,
        mr.MATCH_ID,
        mr.MATCH_DATE,
        mr.MATCH_RULE,
        e.EXCEPTION_ID,
        e.BREAK_TYPE,
        e.BREAK_REASON,
        e.AGE_DAYS       AS break_age_days
      FROM ${tables.item} i
      JOIN  ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
      LEFT JOIN ${tables.match}     mr ON mr.ITEM_ID_A = i.ITEM_ID OR mr.ITEM_ID_B = i.ITEM_ID
      LEFT JOIN ${tables.exception} e  ON e.ITEM_REF_A  = i.ITEM_REF OR e.ITEM_REF_B = i.ITEM_REF
      WHERE i.ITEM_ID = @itemId
    `);
    if (res.recordset.length === 0) {
        return { content: [{ type: 'text', text: `No item found with ID: ${itemId}` }] };
    }
    return fmt(res.recordset, `Item details for ${itemId}`);
}
async function getUnmatchedItems(args) {
    const today = new Date().toISOString().slice(0, 10);
    const valueDate = sanitizeDate(optionalStr(args, 'value_date') ?? today);
    const entity = optionalStr(args, 'entity');
    const currency = optionalStr(args, 'currency');
    const reconGroup = optionalStr(args, 'recon_group');
    const limit = optionalInt(args, 'limit', 100);
    const pool = await getPool();
    const req = pool.request()
        .input('valueDate', sql.Date, valueDate)
        .input('limit', sql.Int, limit);
    if (entity)
        req.input('entity', sql.NVarChar(200), `%${entity}%`);
    if (currency)
        req.input('currency', sql.NVarChar(10), currency.toUpperCase());
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    const res = await req.query(`
    SELECT TOP (@limit)
      i.ITEM_ID,
      i.ITEM_REF,
      rg.RECON_GROUP_NAME AS recon_group,
      i.VALUE_DATE,
      i.ENTITY,
      i.CURRENCY,
      i.AMOUNT,
      i.SOURCE_SYSTEM,
      i.CREATED_DATE
    FROM ${tables.item} i
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
    WHERE i.VALUE_DATE  = @valueDate
      AND i.MATCH_STATUS = 'UNMATCHED'
      ${entity ? 'AND i.ENTITY            LIKE @entity' : ''}
      ${currency ? 'AND i.CURRENCY           = @currency' : ''}
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME LIKE @reconGroup' : ''}
    ORDER BY ABS(i.AMOUNT) DESC
  `);
    return fmt(res.recordset, `Unmatched items for ${valueDate}: ${res.recordset.length} found`);
}
async function getDailySummary(args) {
    const today = new Date().toISOString().slice(0, 10);
    const reportDate = sanitizeDate(optionalStr(args, 'report_date') ?? today);
    const reconGroup = optionalStr(args, 'recon_group');
    const pool = await getPool();
    const req = pool.request().input('reportDate', sql.Date, reportDate);
    if (reconGroup)
        req.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    // Items summary
    const itemRes = await req.query(`
    SELECT
      rg.RECON_GROUP_NAME                                              AS recon_group,
      COUNT(*)                                                         AS total_items,
      SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED'   THEN 1 ELSE 0 END)  AS matched,
      SUM(CASE WHEN i.MATCH_STATUS = 'UNMATCHED' THEN 1 ELSE 0 END)  AS unmatched,
      SUM(CASE WHEN i.MATCH_STATUS = 'EXCEPTION' THEN 1 ELSE 0 END)  AS exceptions,
      CAST(
        SUM(CASE WHEN i.MATCH_STATUS = 'MATCHED' THEN 1 ELSE 0 END) * 100.0
        / NULLIF(COUNT(*), 0)
      AS DECIMAL(6,2))                                                AS match_pct
    FROM ${tables.item} i
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = i.RECON_GROUP_ID
    WHERE i.VALUE_DATE = @reportDate
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME LIKE @reconGroup' : ''}
    GROUP BY rg.RECON_GROUP_NAME
    ORDER BY rg.RECON_GROUP_NAME
  `);
    // Open breaks summary
    const breakReq = pool.request().input('reportDate', sql.Date, reportDate);
    if (reconGroup)
        breakReq.input('reconGroup', sql.NVarChar(200), `%${reconGroup}%`);
    const breakRes = await breakReq.query(`
    SELECT
      COUNT(*)                                    AS open_breaks,
      SUM(ABS(AMOUNT_A - ISNULL(AMOUNT_B, 0)))   AS total_break_amount,
      MAX(AGE_DAYS)                               AS oldest_break_days
    FROM ${tables.exception} e
    JOIN ${tables.reconGroup} rg ON rg.RECON_GROUP_ID = e.RECON_GROUP_ID
    WHERE e.STATUS IN ('OPEN','PENDING')
      ${reconGroup ? 'AND rg.RECON_GROUP_NAME LIKE @reconGroup' : ''}
  `);
    const sections = [
        `=== Daily BAU Summary — ${reportDate} ===`,
        '',
        '--- Reconciliation Status ---',
        JSON.stringify(itemRes.recordset, null, 2),
        '',
        '--- Open Breaks Overview ---',
        JSON.stringify(breakRes.recordset[0], null, 2),
    ];
    return { content: [{ type: 'text', text: sections.join('\n') }] };
}
function fmt(rows, header) {
    const text = rows.length === 0
        ? `${header}\n\nNo records found.`
        : `${header}\n\n${JSON.stringify(rows, null, 2)}`;
    return { content: [{ type: 'text', text }] };
}
//# sourceMappingURL=items.js.map