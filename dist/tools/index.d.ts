import type { Tool } from '@modelcontextprotocol/sdk/types.js';
export type ToolArgs = Record<string, unknown>;
export type ToolResult = {
    content: Array<{
        type: 'text';
        text: string;
    }>;
    isError?: boolean;
};
export declare const allTools: Tool[];
export declare function dispatchTool(name: string, args: ToolArgs): Promise<ToolResult>;
