import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const connectionTools: Tool[];
export declare function handleConnectionTool(name: string, args: ToolArgs): Promise<ToolResult>;
