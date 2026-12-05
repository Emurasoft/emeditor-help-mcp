import type { CallToolResult } from '@modelcontextprotocol/server';

export const toolError = (message: string): CallToolResult => ({
	content: [{ type: 'text', text: message }],
	isError: true,
});

export const toErrorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));
