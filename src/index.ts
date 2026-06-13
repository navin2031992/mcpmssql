import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { closePool } from './database.js';
import { allTools, dispatchTool } from './tools/index.js';

const server = new Server(
  { name: 'mcp-intellimatch-mssql', version: '1.0.0' },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allTools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  return dispatchTool(name, (args ?? {}) as Record<string, unknown>);
});

async function gracefulShutdown(signal: string): Promise<void> {
  process.stderr.write(`Received ${signal}. Shutting down...\n`);
  await closePool();
  process.exit(0);
}

process.on('SIGINT',  () => { void gracefulShutdown('SIGINT'); });
process.on('SIGTERM', () => { void gracefulShutdown('SIGTERM'); });

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `FIS IntelliMatch MCP server started (${allTools.length} tools available)\n`,
  );
}

main().catch((err: unknown) => {
  process.stderr.write(`Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
