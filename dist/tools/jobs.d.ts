import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const jobTools: Tool[];
export declare function handleJobTool(name: string, args: ToolArgs): Promise<ToolResult>;
