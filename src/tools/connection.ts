import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { getPool, sql } from '../database.js';
import { configSummary } from '../config.js';
import { requiredStr } from '../guard.js';
import type { ToolArgs, ToolResult } from './index.js';

export const connectionTools: Tool[] = [
  {
    name: 'im_test_connection',
    description:
      'Test the MS SQL connection to the IntelliMatch database. Returns server version and database name.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'im_get_configuration',
    description:
      'Show current MCP server configuration (connection details, table mappings, row limits). Password is never shown.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'im_list_tables',
    description:
      'List all user tables in a given schema (default: dbo). Useful for discovering the IntelliMatch schema layout.',
    inputSchema: {
      type: 'object',
      properties: {
        schema_name: {
          type: 'string',
          description: 'Database schema name to search (default: dbo)',
        },
      },
      required: [],
    },
  },
  {
    name: 'im_describe_table',
    description:
      'Show column names, data types, nullability, and default values for a given table. Helps understand IntelliMatch table structure before writing queries.',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: {
          type: 'string',
          description: 'Table name with or without schema prefix, e.g. ITEM or dbo.ITEM',
        },
      },
      required: ['table_name'],
    },
  },
];

export async function handleConnectionTool(name: string, args: ToolArgs): Promise<ToolResult> {
  switch (name) {
    case 'im_test_connection': return testConnection();
    case 'im_get_configuration': return getConfiguration();
    case 'im_list_tables': return listTables(args);
    case 'im_describe_table': return describeTable(args);
    default: throw new Error(`Unknown connection tool: ${name}`);
  }
}

async function testConnection(): Promise<ToolResult> {
  const pool = await getPool();
  const res = await pool.request().query(
    "SELECT @@SERVERNAME AS server_name, DB_NAME() AS database_name, @@VERSION AS sql_version",
  );
  const row = res.recordset[0] as Record<string, unknown>;
  return ok(
    `Connection successful!\n` +
    `Server  : ${row['server_name']}\n` +
    `Database: ${row['database_name']}\n` +
    `Version : ${String(row['sql_version']).split('\n')[0]}`,
  );
}

async function getConfiguration(): Promise<ToolResult> {
  return ok(JSON.stringify(configSummary(), null, 2));
}

async function listTables(args: ToolArgs): Promise<ToolResult> {
  const schemaName = (args['schema_name'] as string | undefined) ?? 'dbo';
  const pool = await getPool();
  const res = await pool.request()
    .input('schema', sql.NVarChar(128), schemaName)
    .query(`
      SELECT
        t.TABLE_SCHEMA   AS schema_name,
        t.TABLE_NAME     AS table_name,
        t.TABLE_TYPE     AS table_type,
        p.value          AS description
      FROM INFORMATION_SCHEMA.TABLES t
      LEFT JOIN sys.extended_properties p
        ON p.major_id  = OBJECT_ID(t.TABLE_SCHEMA + '.' + t.TABLE_NAME)
        AND p.minor_id = 0
        AND p.name     = 'MS_Description'
      WHERE t.TABLE_SCHEMA = @schema
      ORDER BY t.TABLE_NAME
    `);

  if (res.recordset.length === 0) {
    return ok(`No tables found in schema "${schemaName}".`);
  }

  const lines = res.recordset.map(
    (r) =>
      `${String(r['schema_name'])}.${String(r['table_name'])}` +
      (r['description'] ? `  — ${String(r['description'])}` : ''),
  );
  return ok(`Tables in schema "${schemaName}" (${lines.length} found):\n\n${lines.join('\n')}`);
}

async function describeTable(args: ToolArgs): Promise<ToolResult> {
  const rawName = requiredStr(args, 'table_name');
  const [schema, table] = rawName.includes('.')
    ? rawName.split('.').map((s) => s.replace(/[\[\]]/g, ''))
    : ['dbo', rawName.replace(/[\[\]]/g, '')];

  const pool = await getPool();
  const res = await pool.request()
    .input('schema', sql.NVarChar(128), schema)
    .input('table', sql.NVarChar(128), table)
    .query(`
      SELECT
        c.COLUMN_NAME       AS column_name,
        c.DATA_TYPE         AS data_type,
        c.CHARACTER_MAXIMUM_LENGTH AS max_length,
        c.NUMERIC_PRECISION AS num_precision,
        c.NUMERIC_SCALE     AS num_scale,
        c.IS_NULLABLE       AS nullable,
        c.COLUMN_DEFAULT    AS default_value,
        ep.value            AS description
      FROM INFORMATION_SCHEMA.COLUMNS c
      LEFT JOIN sys.extended_properties ep
        ON ep.major_id  = OBJECT_ID(@schema + '.' + @table)
        AND ep.minor_id = c.ORDINAL_POSITION
        AND ep.name     = 'MS_Description'
      WHERE c.TABLE_SCHEMA = @schema
        AND c.TABLE_NAME   = @table
      ORDER BY c.ORDINAL_POSITION
    `);

  if (res.recordset.length === 0) {
    return ok(`Table "${rawName}" not found in the database.`);
  }

  const rows = res.recordset.map((r) => {
    const type = r['max_length']
      ? `${r['data_type']}(${r['max_length']})`
      : r['num_precision']
      ? `${r['data_type']}(${r['num_precision']},${r['num_scale']})`
      : String(r['data_type']);
    const nullable = r['nullable'] === 'YES' ? 'NULL' : 'NOT NULL';
    const desc = r['description'] ? `  -- ${r['description']}` : '';
    return `  ${String(r['column_name']).padEnd(35)} ${type.padEnd(20)} ${nullable}${desc}`;
  });

  return ok(`${schema}.${table} (${rows.length} columns):\n\n${rows.join('\n')}`);
}

function ok(text: string): ToolResult {
  return { content: [{ type: 'text', text }] };
}
