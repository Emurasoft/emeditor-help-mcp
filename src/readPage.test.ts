import { afterEach, describe, expect, test } from 'bun:test';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { type PageCache, type PageContent } from './pageCache';
import { readPage, registerReadPage } from './readPage';

const contentsUrl = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const markdown = '# 設定\n\nHello';
const originalFetch = globalThis.fetch;

type CapturedRequest = {
	url: string | null;
	headers: Headers | null;
	signal: AbortSignal | null;
};

type FakeCache = PageCache & {
	sets: { key: string; content: PageContent }[];
};

type ReadPageHandler = (args: { path: string }) => Promise<CallToolResult>;

const createFakeCache = (cached: PageContent | null = null): FakeCache => {
	const sets: { key: string; content: PageContent }[] = [];
	return {
		sets,
		async get(_: string): Promise<PageContent | null> {
			return cached;
		},
		async set(key: string, content: PageContent): Promise<void> {
			sets.push({ key, content });
		},
	};
};

const createServerStub = (): { server: McpServer; handler: () => ReadPageHandler } => {
	let handler: ReadPageHandler | undefined;
	const server = {
		registerTool: (_name: string, _config: unknown, registered: ReadPageHandler) => {
			handler = registered;
		},
	} as unknown as McpServer;

	return {
		server,
		handler: () => {
			if (handler === undefined) {
				throw new Error('the read_page handler was not registered');
			}
			return handler;
		},
	};
};

const stubFetch = (response: Response): CapturedRequest => {
	const captured: CapturedRequest = { url: null, headers: null, signal: null };
	Reflect.set(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
		captured.url = input instanceof Request ? input.url : input.toString();
		captured.headers = new Headers(init?.headers);
		captured.signal = init?.signal ?? null;
		return response;
	});
	return captured;
};

const stubRejectingFetch = (error: unknown): void => {
	Reflect.set(globalThis, 'fetch', async (): Promise<Response> => {
		throw error;
	});
};

const pageResponse = (): Response =>
	Response.json({
		type: 'file',
		content: Buffer.from(markdown, 'utf8').toString('base64'),
		encoding: 'base64',
		html_url: 'https://github.com/Emurasoft/emurasoft.github.io/blob/main/src/content/help/ja/cmd/csv/combine_lines.md',
	});

afterEach(() => {
	Reflect.set(globalThis, 'fetch', originalFetch);
});

const rejectionMessage = async (promise: Promise<unknown>): Promise<string> => {
	try {
		await promise;
	} catch (error) {
		if (error instanceof Error) {
			return error.message;
		}
		return String(error);
	}
	throw new Error('expected the promise to reject');
};

describe('readPage', () => {
	test('fetches, decodes, and transforms a page', async () => {
		const captured = stubFetch(pageResponse());

		const content = await readPage('ja/cmd/csv/combine_lines.md', 'secret-token', createFakeCache());

		expect(captured.url).toBe(`${contentsUrl}/src/content/help/ja/cmd/csv/combine_lines.md`);
		expect(captured.headers?.get('authorization')).toBe('Bearer secret-token');
		expect(captured.headers?.get('user-agent')).toBe('emeditor-help-mcp');
		expect(captured.headers?.get('accept')).toBe('application/vnd.github.object+json');
		expect(content).toEqual({
			text: markdown,
			web_url: 'https://help.emeditor.com/ja/cmd/csv/combine_lines.html',
		});
	});

	test('returns cached content without calling GitHub', async () => {
		const cached: PageContent = {
			text: 'cached page',
			web_url: 'https://help.emeditor.com/cached.html',
		};
		let fetchCalled = false;
		Reflect.set(globalThis, 'fetch', async (): Promise<Response> => {
			fetchCalled = true;
			return new Response('unexpected');
		});

		const content = await readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache(cached));

		expect(content).toEqual(cached);
		expect(fetchCalled).toBe(false);
	});

	test('stores the decoded page in the cache', async () => {
		const cache = createFakeCache();
		stubFetch(pageResponse());

		const content = await readPage('ja/cmd/csv/combine_lines.md', 'token', cache);

		expect(cache.sets).toEqual([{ key: `${contentsUrl}/src/content/help/ja/cmd/csv/combine_lines.md`, content }]);
	});

	test('bounds the GitHub request with a timeout signal', async () => {
		const captured = stubFetch(pageResponse());

		await readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache());

		expect(captured.signal).toBeInstanceOf(AbortSignal);
		expect(captured.signal?.aborted).toBe(false);
	});

	test('reports a timeout as a readable error', async () => {
		const timeoutError = new Error('The operation was aborted due to timeout');
		timeoutError.name = 'TimeoutError';
		stubRejectingFetch(timeoutError);

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'Reading the page timed out: ja/cmd/csv/combine_lines.md. Try again later.',
		);
	});
});

describe('readPage errors', () => {
	test('rejects a missing page with search guidance', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'Page not found: ja/cmd/csv/combine_lines.md. Use the search tool to find a valid page path.',
		);
	});

	test('rejects directories with search guidance', async () => {
		stubFetch(Response.json({ type: 'dir' }));

		expect(await rejectionMessage(readPage('ja', 'token', createFakeCache()))).toBe(
			'Not a page: ja refers to a directory. Use the search tool to find a page path.',
		);
	});

	test('rejects a response missing file fields', async () => {
		stubFetch(Response.json({ type: 'file' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'Unexpected response from GitHub while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('rejects an unsupported encoding', async () => {
		stubFetch(
			Response.json({
				type: 'file',
				content: 'abc',
				encoding: 'utf-8',
				html_url: `${contentsUrl}/src/content/help/ja/cmd/csv/combine_lines.md`,
			}),
		);

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'Unexpected response from GitHub while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('explains an invalid path', async () => {
		expect(await rejectionMessage(readPage('../secret', 'token', createFakeCache()))).toBe(
			'Invalid page path: ../secret. Use the search tool to find a valid page path.',
		);
	});
});

describe('readPage GitHub errors', () => {
	test('explains a GitHub rate limit with the retry delay', async () => {
		stubFetch(
			new Response('rate limited', {
				status: 403,
				statusText: 'Forbidden',
				headers: {
					'x-ratelimit-remaining': '0',
					'retry-after': '30',
				},
			}),
		);

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'GitHub API rate limit reached. Try again in 30 seconds.',
		);
	});

	test('uses the reset header when the retry-after header is absent', async () => {
		const reset = Math.floor(Date.now() / 1000) + 120;
		stubFetch(
			new Response('rate limited', {
				status: 429,
				statusText: 'Too Many Requests',
				headers: { 'x-ratelimit-reset': String(reset) },
			}),
		);

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toMatch(
			/^GitHub API rate limit reached\. Try again in \d+ seconds\.$/,
		);
	});

	test('uses a later-retry message when no delay is available', async () => {
		stubFetch(new Response('rate limited', { status: 429, statusText: 'Too Many Requests' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'GitHub API rate limit reached. Try again later.',
		);
	});

	test('explains a permission failure', async () => {
		stubFetch(new Response('forbidden', { status: 403, statusText: 'Forbidden' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'GitHub denied access (403) while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('explains an unexpected GitHub status', async () => {
		stubFetch(new Response('boom', { status: 500, statusText: 'Internal Server Error' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'GitHub API error 500 Internal Server Error while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('explains an unreachable GitHub', async () => {
		stubRejectingFetch(new Error('network down'));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', 'token', createFakeCache()))).toBe(
			'Could not reach GitHub while reading page: ja/cmd/csv/combine_lines.md. network down',
		);
	});
});

describe('registerReadPage', () => {
	test('returns a readable tool error for a missing page', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));
		const { server, handler } = createServerStub();

		registerReadPage(server, 'token', createFakeCache());
		const result = await handler()({ path: 'ja/cmd/csv/combine_lines.md' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([
			{
				type: 'text',
				text: 'Page not found: /ja/cmd/csv/combine_lines.md. Use the search tool to find a valid page path.',
			},
		]);
	});

	test('accepts a help page URL', async () => {
		const captured = stubFetch(pageResponse());
		const { server, handler } = createServerStub();

		registerReadPage(server, 'token', createFakeCache());
		await handler()({ path: 'https://help.emeditor.com/ja/cmd/csv/combine_lines.html' });

		expect(captured.url).toBe(`${contentsUrl}/src/content/help/ja/cmd/csv/combine_lines.md`);
	});

	test('treats a trailing slash as index.md', async () => {
		const captured = stubFetch(pageResponse());
		const { server, handler } = createServerStub();

		registerReadPage(server, 'token', createFakeCache());
		await handler()({ path: '/ja/cmd/csv/' });

		expect(captured.url).toBe(`${contentsUrl}/src/content/help/ja/cmd/csv/index.md`);
	});

	test('rejects a URL from another host without calling GitHub', async () => {
		let fetchCalled = false;
		Reflect.set(globalThis, 'fetch', async (): Promise<Response> => {
			fetchCalled = true;
			return new Response('unexpected');
		});
		const { server, handler } = createServerStub();

		registerReadPage(server, 'token', createFakeCache());
		const result = await handler()({ path: 'https://example.com/ja/cmd/csv/combine_lines.html' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([
			{
				type: 'text',
				text: 'Invalid page path: https://example.com/ja/cmd/csv/combine_lines.html. Pass a path returned by the search tool or a https://help.emeditor.com page URL.',
			},
		]);
		expect(fetchCalled).toBe(false);
	});
});
