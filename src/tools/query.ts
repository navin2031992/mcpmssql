import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { getPool } from '../database.js';
import { MAX_ROWS } from '../config.js';
import { assertSelectOnly, optionalInt, requiredStr } from '../guard.js';
import type { ToolArgs, ToolResult } from './index.js';

export const queryTools: Tool[] = [
  {
    name: 'im_execute_select',
    description:
      'Execute an ad-hoc SELECT (or WITH…SELECT) query against the IntelliMatch database. ' +
      'Only read operations are permitted — INSERT, UPDATE, DELETE, DDL, EXEC, and SQL comments are blocked. ' +
      'Use this as an escape hatch when the dedicated BAU tools do not cover your specific query.',
    inputSchema: {
      type: 'object',
      properties: {
        sql_query: {
          type: 'string',
          description: 'A SELECT or WITH…SELECT SQL statement. Comments (-- /* */) are not allowed.',
        },
        max_rows: {
          type: 'number',
          description: `Maximum rows to return (default 100, hard cap ${MAX_ROWS})`,
        },
      },
      required: ['sql_query'],
    },
  },
];

export async function handleQueryTool(name: string, args: ToolArgs): Promise<ToolResult> {
  if (name === 'im_execute_select') return executeSelect(args);
  throw new Error(`Unknown query tool: ${name}`);
}

async function executeSelect(args: ToolArgs): Promise<ToolResult> {
  const rawSql = requiredStr(args, 'sql_query').trim();
  const maxRows = optionalInt(args, 'max_rows', 100);

  assertSelectOnly(rawSql);

  // Wrap in a TOP-limiting subquery to enforce row cap
  const wrapped = wrapWithTop(rawSql, maxRows);

  const pool = await getPool();
  const result = await pool.request().query(wrapped);

  const rows = result.recordset as Record<string, unknown>[];
  const capped = rows.length === maxRows;

  const header = `Query returned ${rows.length} row(s)${capped ? ` (capped at ${maxRows})` : ''}.`;
  const text = rows.length === 0
    ? `${header}\n\nNo records found.`
    : `${header}\n\n${JSON.stringify(rows, null, 2)}`;

  return { content: [{ type: 'text', text }] };
}

function wrapWithTop(query: string, limit: number): string {
  const upper = query.trimStart().toUpperCase();

  // If query already has TOP N, honour it (but still cap via outer SELECT)
  if (upper.startsWith('WITH')) {
    // CTE: wrap entire statement in SELECT TOP N FROM (...)
    return `SELECT TOP ${limit} * FROM (\n${query}\n) AS __im_cte__`;
  }

  // Plain SELECT: inject TOP if not already present
  if (!/^SELECT\s+TOP\s+/i.test(query)) {
    return query.replace(/^SELECT\s+/i, `SELECT TOP ${limit} `);
  }

  return query;
}
