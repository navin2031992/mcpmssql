import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const breakTools: Tool[];
export declare function handleBreakTool(name: string, args: ToolArgs): Promise<ToolResult>;
