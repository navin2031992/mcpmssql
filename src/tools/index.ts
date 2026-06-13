import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { connectionTools, handleConnectionTool } from './connection.js';
import { reconTools, handleReconTool } from './recon.js';
import { breakTools, handleBreakTool } from './breaks.js';
import { itemTools, handleItemTool } from './items.js';
import { jobTools, handleJobTool } from './jobs.js';
import { queryTools, handleQueryTool } from './query.js';

export type ToolArgs = Record<string, unknown>;
export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export const allTools: Tool[] = [
  ...connectionTools,
  ...reconTools,
  ...breakTools,
  ...itemTools,
  ...jobTools,
  ...queryTools,
];

type Handler = (name: string, args: ToolArgs) => Promise<ToolResult>;

const routeMap: Record<string, Handler> = {};

for (const t of connectionTools) routeMap[t.name] = handleConnectionTool;
for (const t of reconTools)      routeMap[t.name] = handleReconTool;
for (const t of breakTools)      routeMap[t.name] = handleBreakTool;
for (const t of itemTools)       routeMap[t.name] = handleItemTool;
for (const t of jobTools)        routeMap[t.name] = handleJobTool;
for (const t of queryTools)      routeMap[t.name] = handleQueryTool;

export async function dispatchTool(name: string, args: ToolArgs): Promise<ToolResult> {
  const handler = routeMap[name];
  if (!handler) {
    return {
      content: [{ type: 'text', text: `Unknown tool: "${name}". Available tools: ${allTools.map((t) => t.name).join(', ')}` }],
      isError: true,
    };
  }

  try {
    return await handler(name, args);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: 'text', text: `Error executing "${name}": ${message}` }],
      isError: true,
    };
  }
}
