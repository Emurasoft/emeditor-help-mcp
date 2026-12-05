import { describe, expect, test } from 'bun:test';
import { search } from './search';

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
