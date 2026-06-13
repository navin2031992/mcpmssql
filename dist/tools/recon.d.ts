import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolArgs, ToolResult } from './index.js';
export declare const reconTools: Tool[];
export declare function handleReconTool(name: string, args: ToolArgs): Promise<ToolResult>;
