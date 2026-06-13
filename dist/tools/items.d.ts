import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const itemTools: Tool[];
export declare function handleItemTool(name: string, args: ToolArgs): Promise<ToolResult>;
