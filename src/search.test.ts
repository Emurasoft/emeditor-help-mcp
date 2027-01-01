import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { createSnippet, registerSearch, search } from './search';

type SearchParams = { query: string; ai_search_options?: AiSearchOptions };
type SearchChunk = AiSearchSearchResponse['chunks'][number];
type SearchHandler = (args: { query: string }) => Promise<CallToolResult>;

type ChunkOptions = {
	id?: string;
	score: number;
	text: string;
	key: string;
	title?: string;
};

const makeChunk = ({ id = 'chunk', score, text, key, title }: ChunkOptions): SearchChunk => ({
	id,
	type: 'text',
	score: 1,
	text,
	scoring_details: { vector_score: score },
	item: { key, ...(title === undefined ? {} : { metadata: { title } }) },
});

/** An index that holds `chunks` and applies the folder filter of a search. */
const createInstance = (calls: SearchParams[], chunks: SearchChunk[]): AiSearchInstance =>
	({
		search: async (params: SearchParams): Promise<AiSearchSearchResponse> => {
			calls.push(params);
			const folder = params.ai_search_options?.retrieval?.filters?.['folder'];
			const { $gte, $lt } = z.object({ $gte: z.string(), $lt: z.string() }).parse(folder);
			return {
				search_query: params.query,
				chunks: chunks.filter(({ item }) => item.key >= $gte && item.key < $lt),
			};
		},
	}) as unknown as AiSearchInstance;

const expectedParams = (query: string, folder: { $gte: string; $lt: string }): SearchParams => ({
	query,
	ai_search_options: {
		retrieval: {
			max_num_results: 50,
			return_on_failure: false,
			filters: { folder },
		},
	},
});

const expectedCalls = (query: string): SearchParams[] => [
	expectedParams(query, { $gte: 'help-pages/en/', $lt: 'help-pages/en0' }),
	expectedParams(query, { $gte: 'emeditor-site/en/', $lt: 'emeditor-site/en0' }),
];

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

const createLimiter = (success: boolean): RateLimit => ({
	limit: async (): Promise<RateLimitOutcome> => ({ success }),
});

const createTrackingLimiter = (): { limiter: RateLimit; wasCalled: () => boolean } => {
	let called = false;
	const limiter = {
		limit: async (): Promise<RateLimitOutcome> => {
			called = true;
			return { success: true };
		},
	} as RateLimit;

	return { limiter, wasCalled: () => called };
};

const createTrackingInstance = (): { instance: AiSearchInstance; wasCalled: () => boolean } => {
	let called = false;
	const instance = {
		search: async (): Promise<AiSearchSearchResponse> => {
			called = true;
			throw new Error('search should not run');
		},
	} as unknown as AiSearchInstance;

	return { instance, wasCalled: () => called };
};

describe('createSnippet', () => {
	test('collapses whitespace and trims the ends', () => {
		expect(createSnippet('  first\n\t\nsecond  ')).toBe('first second');
	});

	test('returns short text unchanged', () => {
		expect(createSnippet('first')).toBe('first');
		expect(createSnippet('')).toBe('');
		expect(createSnippet('   \n\t ')).toBe('');
	});

	test('leaves text of exactly 300 characters unchanged', () => {
		const text = 'a'.repeat(300);
		expect(createSnippet(text)).toBe(text);
	});

	test('keeps the words of links and drops anchors, images, and link targets', () => {
		const text = '# Fast View[¶](#fast-view "Link")\n![icon](a.webp)See [the page](../b.html).';
		expect(createSnippet(text)).toBe('# Fast View See the page.');
	});

	test('drops the target of a link whose text has escaped brackets', () => {
		const text = String.raw`# \[行を結合\] コマンド: [\[ファイルを分割\] コマンド](split%5Fto%5Ffiles.html) を参照`;
		expect(createSnippet(text)).toBe(String.raw`# \[行を結合\] コマンド: \[ファイルを分割\] コマンド を参照`);
	});

	test('drops the target of a link whose text has a pair of brackets', () => {
		const text = '- [カスタマイズ] の ![[構成の選択]](a.webp)[[スニペット] ページ](/ja/dlg/customize/snippets/)を追加';
		expect(createSnippet(text)).toBe('- [カスタマイズ] の [スニペット] ページを追加');
	});

	test('cuts at a space at or after 200 characters', () => {
		const snippet = createSnippet(`${'a'.repeat(210)} ${'b'.repeat(200)}`);

		expect(snippet).toBe(`${'a'.repeat(210)}…`);
		expect(snippet.length).toBeGreaterThanOrEqual(201);
		expect(snippet.length).toBeLessThanOrEqual(301);
	});

	test('ignores a space before 200 characters and cuts at 300', () => {
		expect(createSnippet(`a ${'b'.repeat(400)}`)).toBe(`a ${'b'.repeat(298)}…`);
	});

	test('cuts long unbroken text at 300 characters', () => {
		expect(createSnippet('x'.repeat(400))).toBe(`${'x'.repeat(300)}…`);
	});

	test('appends an ellipsis when a space is at index 299', () => {
		expect(createSnippet(`${'a'.repeat(299)} ${'b'.repeat(50)}`)).toBe(`${'a'.repeat(299)}…`);
	});
});

describe('search', () => {
	test('maps chunks to one result per page with snippets', async () => {
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'a', score: 0.9, text: 'first', key: 'help-pages/en/b.md' }),
			makeChunk({ id: 'b', score: 0.5, text: 'second', key: 'help-pages/en/d.md' }),
		]);

		const content = await search(instance, 'merge cells');

		expect(calls).toEqual(expectedCalls('merge cells'));
		expect(content).toEqual([
			{
				id: 'a',
				score: 1 / 21,
				path: '/help-pages/en/b.md',
				web_url: 'https://help.emeditor.com/en/b',
				snippet: 'first',
			},
			{
				id: 'b',
				score: 1 / 22,
				path: '/help-pages/en/d.md',
				web_url: 'https://help.emeditor.com/en/d',
				snippet: 'second',
			},
		]);
	});

	test('returns a trailing-slash url for a section page', async () => {
		const instance = createInstance(
			[],
			[makeChunk({ id: 'a', score: 0.9, text: 'first', key: 'help-pages/en/cmd/index.md' })],
		);

		const [result] = await search(instance, 'x');

		expect(result?.web_url).toBe('https://help.emeditor.com/en/cmd/');
	});

	test('keeps the highest-scoring chunk for a repeated page', async () => {
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'low', score: 0.4, text: 'low text', key: 'help-pages/en/b.md' }),
			makeChunk({ id: 'high', score: 0.9, text: 'high text', key: 'help-pages/en/b.md' }),
		]);

		const content = await search(instance, 'x');

		expect(content).toEqual([
			{
				id: 'high',
				score: 1 / 21,
				path: '/help-pages/en/b.md',
				web_url: 'https://help.emeditor.com/en/b',
				snippet: 'high text',
			},
		]);
	});
});

describe('search result order', () => {
	test('sorts unique pages by score descending', async () => {
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'c', score: 0.2, text: 'c', key: 'help-pages/en/c.md' }),
			makeChunk({ id: 'a', score: 0.8, text: 'a', key: 'help-pages/en/a.md' }),
			makeChunk({ id: 'b', score: 0.5, text: 'b', key: 'help-pages/en/b.md' }),
		]);

		const content = await search(instance, 'x');

		expect(content.map((item) => item.id)).toEqual(['a', 'b', 'c']);
	});

	test('keeps input order for equal scores', async () => {
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'first', score: 0.5, text: 'first', key: 'help-pages/en/first.md' }),
			makeChunk({ id: 'second', score: 0.5, text: 'second', key: 'help-pages/en/second.md' }),
		]);

		const content = await search(instance, 'x');

		expect(content.map((item) => item.id)).toEqual(['first', 'second']);
	});

	test('returns at most ten pages', async () => {
		const calls: SearchParams[] = [];
		const chunks = Array.from({ length: 12 }, (_, index) =>
			makeChunk({
				id: `chunk-${index}`,
				score: (index + 1) / 12,
				text: `text ${index}`,
				key: `help-pages/en/${index}.md`,
			}),
		);
		const instance = createInstance(calls, chunks);

		const content = await search(instance, 'x');

		expect(content).toHaveLength(10);
		expect(content[0]?.path).toBe('/help-pages/en/11.md');
		expect(content[9]?.path).toBe('/help-pages/en/2.md');
	});

	test('returns an empty array when there are no chunks', async () => {
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, []);

		expect(await search(instance, 'x')).toEqual([]);
	});
});

describe('search ranking', () => {
	const help = 'help-pages';

	test('puts the page whose title matches the query first', async () => {
		const instance = createInstance(
			[],
			[
				makeChunk({
					id: 'longer',
					score: 0.7,
					text: 'a',
					key: `${help}/en/cmd/file/save_close_desktop.md`,
					title: 'Save and Close All (Current Desktop Only) command – EmEditor Help',
				}),
				makeChunk({
					id: 'exact',
					score: 0.65,
					text: 'b',
					key: `${help}/en/cmd/file/close_desktop.md`,
					title: 'Close All (Current Desktop Only) command – EmEditor Help',
				}),
			],
		);

		const content = await search(instance, 'Close All (Current Desktop Only)');

		expect(content.map((item) => item.id)).toEqual(['exact', 'longer']);
		expect(content[0]?.title).toBe('Close All (Current Desktop Only) command');
	});

	test('takes the title from the heading of any chunk of the page', async () => {
		const instance = createInstance(
			[],
			[
				makeChunk({ id: 'other', score: 0.6, text: '# Compare', key: `${help}/en/cmd/diff/index.md` }),
				makeChunk({ id: 'body', score: 0.55, text: 'body', key: `${help}/en/howto/mcp/index.md` }),
				makeChunk({ id: 'head', score: 0.5, text: '# EmEditor MCP Servers', key: `${help}/en/howto/mcp/index.md` }),
			],
		);

		const [first] = await search(instance, 'MCP servers');

		expect(first).toMatchObject({
			id: 'body',
			title: 'EmEditor MCP Servers',
			path: '/help-pages/en/howto/mcp/index.md',
		});
	});

	test('returns only pages in the language of the query', async () => {
		const chunks = [
			makeChunk({ id: 'ko', score: 0.95, text: 'd', key: `${help}/ko/macro/a.md` }),
			makeChunk({ id: 'zh', score: 0.9, text: 'a', key: `${help}/zh-tw/macro/a.md` }),
			makeChunk({ id: 'ja', score: 0.8, text: 'b', key: `${help}/ja/macro/a.md` }),
			makeChunk({ id: 'en', score: 0.7, text: 'c', key: `${help}/en/macro/a.md` }),
		];
		const idsFor = async (query: string): Promise<string[]> =>
			(await search(createInstance([], chunks), query)).map((item) => item.id);

		expect(await idsFor('LineNumbersZeroBase')).toEqual(['en']);
		expect(await idsFor('行番号のプロパティ')).toEqual(['ja']);
		expect(await idsFor('줄 번호')).toEqual(['ko']);
		// The folder range from Japanese to Chinese covers Korean as well.
		expect(await idsFor('行番號')).toEqual(['zh', 'ja']);
	});
});

describe('search across both sites', () => {
	const help = 'help-pages';
	const site = 'emeditor-site';

	test('puts a help page before an emeditor.com page that matches as well', async () => {
		const title = 'Large File Controller';
		const instance = createInstance(
			[],
			[
				makeChunk({ id: 'site', score: 0.7, text: 'a', key: `${site}/en/text-editor-features/controller.md`, title }),
				makeChunk({ id: 'help', score: 0.7, text: 'b', key: `${help}/en/features/large_file_controller.md`, title }),
			],
		);

		const content = await search(instance, title);

		expect(content.map((item) => item.id)).toEqual(['help', 'site']);
	});

	test('puts an emeditor.com page first when its title is the query', async () => {
		const instance = createInstance(
			[],
			[
				makeChunk({ id: 'help', score: 0.7, text: 'a', key: `${help}/en/dlg/csv.md`, title: 'CSV page' }),
				makeChunk({
					id: 'site',
					score: 0.7,
					text: 'b',
					key: `${site}/en/faq/csv-faq/detect.md`,
					title: 'How do I disable CSV detection?',
				}),
			],
		);

		const [first] = await search(instance, 'disable CSV detection');

		expect(first).toMatchObject({
			id: 'site',
			path: '/emeditor-site/en/faq/csv-faq/detect.md',
			web_url: 'https://www.emeditor.com/faq/csv-faq/detect/',
		});
	});

	test('finds the Japanese pages of emeditor.com for a Japanese query', async () => {
		const instance = createInstance(
			[],
			[
				makeChunk({ id: 'en', score: 0.9, text: 'a', key: `${help}/en/cmd/a.md` }),
				makeChunk({ id: 'jp', score: 0.5, text: 'b', key: `${site}/jp/faq.md` }),
			],
		);

		expect((await search(instance, 'よくある質問')).map((item) => item.id)).toEqual(['jp']);
	});
});

describe('registerSearch query validation', () => {
	test('rejects a blank query without searching or consuming the rate limit', async () => {
		const { server, handler } = createServerStub();
		const { limiter, wasCalled: limiterWasCalled } = createTrackingLimiter();
		const { instance, wasCalled: searchWasCalled } = createTrackingInstance();

		registerSearch(server, instance, limiter, '1.2.3.4');
		const results = await Promise.all(['', '   ', '\t\n '].map((query) => handler()({ query })));

		for (const result of results) {
			expect(result.isError).toBe(true);
			expect(result.content).toEqual([
				{
					type: 'text',
					text: 'Invalid search query: the query is empty. Provide search keywords, for example "merge cells".',
				},
			]);
		}

		expect(limiterWasCalled()).toBe(false);
		expect(searchWasCalled()).toBe(false);
	});

	test('trims surrounding whitespace before searching', async () => {
		const { server, handler } = createServerStub();
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'a', score: 0.9, text: 'first', key: 'help-pages/en/b.md' }),
		]);

		registerSearch(server, instance, createLimiter(true), '1.2.3.4');
		const result = await handler()({ query: '  merge cells  ' });

		expect(calls).toEqual(expectedCalls('merge cells'));
		expect(result.isError).toBeUndefined();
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

		registerSearch(server, instance, createLimiter(false), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([{ type: 'text', text: 'Search rate limit exceeded. Try again in 60 seconds.' }]);
	});

	test('returns an error result when retrieval fails', async () => {
		const { server, handler } = createServerStub();
		const instance = {
			search: async (): Promise<AiSearchSearchResponse> => {
				throw new Error('retrieval failed');
			},
		} as unknown as AiSearchInstance;

		registerSearch(server, instance, createLimiter(true), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([{ type: 'text', text: 'Search failed: retrieval failed' }]);
	});

	test('returns structured content when the search succeeds', async () => {
		const { server, handler } = createServerStub();
		const calls: SearchParams[] = [];
		const instance = createInstance(calls, [
			makeChunk({ id: 'a', score: 0.9, text: 'first', key: 'help-pages/en/b.md' }),
		]);

		registerSearch(server, instance, createLimiter(true), '1.2.3.4');
		const result = await handler()({ query: 'merge cells' });

		const expected = {
			content: [
				{
					id: 'a',
					score: 1 / 21,
					path: '/help-pages/en/b.md',
					web_url: 'https://help.emeditor.com/en/b',
					snippet: 'first',
				},
			],
		};
		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toEqual(expected);

		const [firstContent] = result.content;
		if (firstContent === undefined || firstContent.type !== 'text') {
			throw new Error('expected a text content block');
		}
		expect(JSON.parse(firstContent.text)).toEqual(expected);
	});
});
