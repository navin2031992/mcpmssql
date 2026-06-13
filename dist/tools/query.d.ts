import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const queryTools: Tool[];
export declare function handleQueryTool(name: string, args: ToolArgs): Promise<ToolResult>;
