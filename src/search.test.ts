import { describe, expect, test } from 'bun:test';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { registerSearch, search } from './search';

type SearchHandler = (args: { query: string }) => Promise<CallToolResult>;

const createServerStub = (): { server: McpServer; handler: () => SearchHandler } => {
	let handler: SearchHandler | undefined;
	const server = {
		registerTool: (_name: string, _config: unknown, registered: SearchHandler) => {
			handler = registered;
		},
	} as unknown as McpServer;

	return {
		server,
		handler: () => {
			if (handler === undefined) {
				throw new Error('the search handler was not registered');
			}
			return handler;
		},
	};
};

const createFailingLimiter = (): RateLimit => ({
	limit: async (): Promise<RateLimitOutcome> => ({ success: false }),
});

const createSuccessLimiter = (): RateLimit => ({
	limit: async (): Promise<RateLimitOutcome> => ({ success: true }),
});

describe('search', () => {
	test('maps chunks to results with markdown paths', async () => {
		const calls: Array<{ query: string }> = [];
		const instance = {
			search: async (params: { query: string }): Promise<AiSearchSearchResponse> => {
				calls.push(params);
				return {
					search_query: params.query,
					chunks: [
						{
							id: 'a',
							type: 'text',
							score: 0.9,
							text: 'first',
							item: { key: 'https://help.emeditor.com/a/b.html' },
						},
						{
							id: 'b',
							type: 'text',
							score: 0.5,
							text: 'second',
							item: { key: 'c/d.html' },
						},
					],
				};
			},
		} as unknown as AiSearchInstance;

		const content = await search(instance, 'merge cells');

		expect(calls).toEqual([{ query: 'merge cells' }]);
		expect(content).toEqual([
			{ id: 'a', score: 0.9, path: '/a/b.md', web_url: 'https://help.emeditor.com/a/b.html' },
			{ id: 'b', score: 0.5, path: '/c/d.md', web_url: 'c/d.html' },
		]);
	});

	test('returns an empty array when there are no chunks', async () => {
		const instance = {
			search: async (params: { query: string }): Promise<AiSearchSearchResponse> => ({
				search_query: params.query,
				chunks: [],
			}),
		} as unknown as AiSearchInstance;

		expect(await search(instance, 'x')).toEqual([]);
	});
});

describe('registerSearch', () => {
	test('returns a readable error when the rate limit rejects the call', async () => {
		const { server, handler } = createServerStub();
		const instance = {
			search: async (): Promise<AiSearchSearchResponse> => {
				throw new Error('search should not run');
			},
		} as unknown as AiSearchInstance;

		registerSearch(server, instance, createFailingLimiter(), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([{ type: 'text', text: 'Search rate limit exceeded. Try again in 60 seconds.' }]);
	});

	test('returns a readable error when searching fails', async () => {
		const { server, handler } = createServerStub();
		const instance = {
			search: async (): Promise<AiSearchSearchResponse> => {
				throw new Error('boom');
			},
		} as unknown as AiSearchInstance;

		registerSearch(server, instance, createSuccessLimiter(), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([{ type: 'text', text: 'Search failed: boom' }]);
	});

	test('returns structured content when the search succeeds', async () => {
		const { server, handler } = createServerStub();
		const instance = {
			search: async (params: { query: string }): Promise<AiSearchSearchResponse> => ({
				search_query: params.query,
				chunks: [
					{
						id: 'a',
						type: 'text',
						score: 0.9,
						text: 'first',
						item: { key: 'https://help.emeditor.com/a/b.html' },
					},
				],
			}),
		} as unknown as AiSearchInstance;

		registerSearch(server, instance, createSuccessLimiter(), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toEqual({
			content: [{ id: 'a', score: 0.9, path: '/a/b.md', web_url: 'https://help.emeditor.com/a/b.html' }],
		});
	});
});
