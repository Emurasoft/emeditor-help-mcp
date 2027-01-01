import { afterEach, describe, expect, test } from 'bun:test';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { type PageCache, type PageContent } from './pageCache';
import { readPage, registerReadPage } from './readPage';

const helpSiteUrl = 'https://help.emeditor.com';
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

const pageResponse = (text: string = markdown): Response =>
	new Response(text, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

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
	test('fetches a page as markdown', async () => {
		const captured = stubFetch(pageResponse());

		const content = await readPage('ja/cmd/csv/combine_lines.md', createFakeCache());

		expect(captured.url).toBe(`${helpSiteUrl}/ja/cmd/csv/combine_lines.md`);
		expect(captured.headers?.get('user-agent')).toBe('emeditor-help-mcp');
		expect(captured.headers?.get('accept')).toBe('text/markdown');
		expect(captured.headers?.has('authorization')).toBe(false);
		expect(content).toEqual({
			text: markdown,
			web_url: `${helpSiteUrl}/ja/cmd/csv/combine_lines`,
		});
	});

	test('returns a section page with a trailing-slash url', async () => {
		stubFetch(pageResponse());

		const content = await readPage('en/cmd/index.md', createFakeCache());

		expect(content.web_url).toBe(`${helpSiteUrl}/en/cmd/`);
	});

	test('returns cached content without calling the help site', async () => {
		const cached: PageContent = {
			text: 'cached page',
			web_url: 'https://help.emeditor.com/cached',
		};
		let fetchCalled = false;
		Reflect.set(globalThis, 'fetch', async (): Promise<Response> => {
			fetchCalled = true;
			return new Response('unexpected');
		});

		const content = await readPage('ja/cmd/csv/combine_lines.md', createFakeCache(cached));

		expect(content).toEqual(cached);
		expect(fetchCalled).toBe(false);
	});

	test('stores the page in the cache under the markdown url', async () => {
		const cache = createFakeCache();
		stubFetch(pageResponse());

		const content = await readPage('ja/cmd/csv/combine_lines.md', cache);

		expect(cache.sets).toEqual([{ key: `${helpSiteUrl}/ja/cmd/csv/combine_lines.md`, content }]);
	});

	test('bounds the request with a timeout signal', async () => {
		const captured = stubFetch(pageResponse());

		await readPage('ja/cmd/csv/combine_lines.md', createFakeCache());

		expect(captured.signal).toBeInstanceOf(AbortSignal);
		expect(captured.signal?.aborted).toBe(false);
	});

	test('reports a timeout as a readable error', async () => {
		const timeoutError = new Error('The operation was aborted due to timeout');
		timeoutError.name = 'TimeoutError';
		stubRejectingFetch(timeoutError);

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', createFakeCache()))).toBe(
			'Reading the page timed out: ja/cmd/csv/combine_lines.md. Try again later.',
		);
	});
});

describe('readPage links', () => {
	const text =
		'[Fast View](/text-editor-features/fast-view/) ![a](/media/a.webp) [b](https://x.com/) [c](//x.com) [d](#e)';

	test('points the links of an emeditor.com page at its site', async () => {
		const captured = stubFetch(pageResponse(text));

		const content = await readPage('/emeditor-site/jp/faq.md', createFakeCache());

		expect(captured.url).toBe('https://jp.emeditor.com/faq.md');
		expect(content).toEqual({
			text: '[Fast View](https://jp.emeditor.com/text-editor-features/fast-view/) ![a](https://jp.emeditor.com/media/a.webp) [b](https://x.com/) [c](//x.com) [d](#e)',
			web_url: 'https://jp.emeditor.com/faq/',
		});
	});

	test('keeps the links of a help page', async () => {
		stubFetch(pageResponse(text));

		expect((await readPage('/help-pages/en/cmd/index.md', createFakeCache())).text).toBe(text);
	});
});

describe('readPage errors', () => {
	test('rejects a missing page with search guidance', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', createFakeCache()))).toBe(
			'Page not found: ja/cmd/csv/combine_lines.md. Use the search tool to find a valid page path.',
		);
	});

	test('rejects a response that is not markdown', async () => {
		stubFetch(new Response('<html></html>', { headers: { 'content-type': 'text/html' } }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', createFakeCache()))).toBe(
			'Unexpected response from the site while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('explains an unexpected status', async () => {
		stubFetch(new Response('boom', { status: 500, statusText: 'Internal Server Error' }));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', createFakeCache()))).toBe(
			'The site returned 500 Internal Server Error while reading page: ja/cmd/csv/combine_lines.md.',
		);
	});

	test('explains an unreachable site', async () => {
		stubRejectingFetch(new Error('network down'));

		expect(await rejectionMessage(readPage('ja/cmd/csv/combine_lines.md', createFakeCache()))).toBe(
			'Could not reach the site while reading page: ja/cmd/csv/combine_lines.md. network down',
		);
	});
});

describe('registerReadPage', () => {
	test('returns a readable tool error for a missing page', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));
		const { server, handler } = createServerStub();

		registerReadPage(server, createFakeCache());
		const result = await handler()({ path: 'ja/cmd/csv/combine_lines.md' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([
			{
				type: 'text',
				text: 'Page not found: /help-pages/ja/cmd/csv/combine_lines.md. Use the search tool to find a valid page path.',
			},
		]);
	});

	test('accepts a help page URL', async () => {
		const captured = stubFetch(pageResponse());
		const { server, handler } = createServerStub();

		registerReadPage(server, createFakeCache());
		await handler()({ path: 'https://help.emeditor.com/ja/cmd/csv/combine_lines.html' });

		expect(captured.url).toBe(`${helpSiteUrl}/ja/cmd/csv/combine_lines.md`);
	});

	test('accepts an extensionless help page URL', async () => {
		const captured = stubFetch(pageResponse());
		const { server, handler } = createServerStub();

		registerReadPage(server, createFakeCache());
		await handler()({ path: 'https://help.emeditor.com/en/features/plugins' });

		expect(captured.url).toBe(`${helpSiteUrl}/en/features/plugins.md`);
	});

	test('treats a trailing slash as index.md', async () => {
		const captured = stubFetch(pageResponse());
		const { server, handler } = createServerStub();

		registerReadPage(server, createFakeCache());
		await handler()({ path: '/ja/cmd/csv/' });

		expect(captured.url).toBe(`${helpSiteUrl}/ja/cmd/csv.md`);
	});

	test('reads the same page for a path with and without the source folder', async () => {
		const { server, handler } = createServerStub();
		registerReadPage(server, createFakeCache());

		const urls: (string | null)[] = [];
		for (const path of ['/en/cmd/csv/combine_lines.md', '/help-pages/en/cmd/csv/combine_lines.md']) {
			const captured = stubFetch(pageResponse());
			// oxlint-disable-next-line no-await-in-loop -- each call has its own stub
			await handler()({ path });
			urls.push(captured.url);
		}

		expect(urls).toEqual(Array(2).fill(`${helpSiteUrl}/en/cmd/csv/combine_lines.md`));
	});

	test('rejects a URL from another host without fetching', async () => {
		let fetchCalled = false;
		Reflect.set(globalThis, 'fetch', async (): Promise<Response> => {
			fetchCalled = true;
			return new Response('unexpected');
		});
		const { server, handler } = createServerStub();

		registerReadPage(server, createFakeCache());
		const result = await handler()({ path: 'https://example.com/ja/cmd/csv/combine_lines.html' });

		expect(result.isError).toBe(true);
		expect(result.content).toEqual([
			{
				type: 'text',
				text: 'Invalid page path: https://example.com/ja/cmd/csv/combine_lines.html. Use the search tool to find a valid page path.',
			},
		]);
		expect(fetchCalled).toBe(false);
	});
});
