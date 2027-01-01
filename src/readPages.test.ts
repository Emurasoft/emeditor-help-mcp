import { afterEach, describe, expect, test } from 'bun:test';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import type { PageCache } from './pageCache';
import { applySizeLimit, registerReadPages } from './readPages';

const helpSiteUrl = 'https://help.emeditor.com';
const maxTotalBytes = 65_536;
const leftOutMessage = 'Page left out: the response reached its limit of 64 KB. Request this page in another call.';
const originalFetch = globalThis.fetch;

type ReadPagesHandler = (args: { paths: string[] }) => Promise<CallToolResult>;
type StubPage = { text: string; delayMs?: number };

const emptyCache: PageCache = {
	async get(): Promise<null> {
		return null;
	},
	async set(): Promise<void> {},
};

const registerHandler = (): ReadPagesHandler => {
	let handler: ReadPagesHandler | undefined;
	const server = {
		registerTool: (_name: string, _config: unknown, registered: ReadPagesHandler) => {
			handler = registered;
		},
	} as unknown as McpServer;

	registerReadPages(server, emptyCache);
	if (handler === undefined) {
		throw new Error('the read_pages handler was not registered');
	}
	return handler;
};

/** Serve the given pages by URL, and 404 for any other URL. */
const stubPages = (pages: Record<string, StubPage>): void => {
	Reflect.set(globalThis, 'fetch', async (url: string): Promise<Response> => {
		const page = pages[url];
		if (page === undefined) {
			return new Response('not found', { status: 404, statusText: 'Not Found' });
		}

		await Bun.sleep(page.delayMs ?? 0);
		return new Response(page.text, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
	});
};

const pageOfSize = (path: string, bytes: number): { path: string; text: string; web_url: string } => ({
	path,
	text: 'a'.repeat(bytes),
	web_url: `${helpSiteUrl}${path}`,
});

afterEach(() => {
	Reflect.set(globalThis, 'fetch', originalFetch);
});

describe('applySizeLimit', () => {
	test('keeps pages under the limit, in order', () => {
		const pages = [pageOfSize('/a', 10), pageOfSize('/b', 20), pageOfSize('/c', 30)];

		expect(applySizeLimit(pages)).toEqual(pages);
	});

	test('keeps pages that fill the limit exactly', () => {
		const pages = [pageOfSize('/a', 100), pageOfSize('/b', maxTotalBytes - 100)];

		expect(applySizeLimit(pages)).toEqual(pages);
	});

	test('leaves out a page that is one byte over the limit', () => {
		const first = pageOfSize('/a', 100);

		expect(applySizeLimit([first, pageOfSize('/b', maxTotalBytes - 99)])).toEqual([
			first,
			{ path: '/b', error: leftOutMessage },
		]);
	});

	test('keeps a shorter page after one that does not fit', () => {
		const first = pageOfSize('/a', 100);
		const last = pageOfSize('/c', 100);

		expect(applySizeLimit([first, pageOfSize('/b', maxTotalBytes), last])).toEqual([
			first,
			{ path: '/b', error: leftOutMessage },
			last,
		]);
	});

	test('keeps the first page with text even when it is over the limit', () => {
		const failed = { path: '/a', error: 'Page not found' };
		const long = pageOfSize('/b', maxTotalBytes + 1);

		expect(applySizeLimit([failed, long, pageOfSize('/c', 1)])).toEqual([
			failed,
			long,
			{ path: '/c', error: leftOutMessage },
		]);
	});

	test('counts bytes instead of characters', () => {
		// 12,000 characters are 36,000 bytes, so two pages are under the limit only by characters.
		const text = 'あ'.repeat(12_000);
		const first = { path: '/a', text, web_url: `${helpSiteUrl}/a` };
		const second = { path: '/b', text, web_url: `${helpSiteUrl}/b` };

		expect(applySizeLimit([first, second])).toEqual([first, { path: '/b', error: leftOutMessage }]);
	});
});

describe('registerReadPages', () => {
	test('returns the pages in the order requested', async () => {
		stubPages({
			[`${helpSiteUrl}/en/a.md`]: { text: 'page a', delayMs: 20 },
			[`${helpSiteUrl}/en/b.md`]: { text: 'page b' },
		});

		const result = await registerHandler()({ paths: ['/en/a.md', `${helpSiteUrl}/en/b`] });

		const content = [
			{ path: '/en/a.md', text: 'page a', web_url: `${helpSiteUrl}/en/a` },
			{ path: `${helpSiteUrl}/en/b`, text: 'page b', web_url: `${helpSiteUrl}/en/b` },
		];
		expect(result.isError).toBe(false);
		expect(result.structuredContent).toEqual({ content });
		expect(result.content).toEqual([{ type: 'text', text: JSON.stringify({ content }) }]);
	});

	test('reads a help page and a website page in one call', async () => {
		const siteUrl = 'https://www.emeditor.com';
		stubPages({
			[`${helpSiteUrl}/en/a.md`]: { text: 'page a' },
			[`${siteUrl}/faq/b.md`]: { text: '[c](/faq/c/)' },
		});

		const result = await registerHandler()({ paths: ['/help-pages/en/a.md', '/emeditor-site/en/faq/b.md'] });

		expect(result.isError).toBe(false);
		expect(result.structuredContent).toEqual({
			content: [
				{ path: '/help-pages/en/a.md', text: 'page a', web_url: `${helpSiteUrl}/en/a` },
				{ path: '/emeditor-site/en/faq/b.md', text: `[c](${siteUrl}/faq/c/)`, web_url: `${siteUrl}/faq/b/` },
			],
		});
	});

	test('returns the other pages when some cannot be read', async () => {
		stubPages({ [`${helpSiteUrl}/en/a.md`]: { text: 'page a' } });

		const result = await registerHandler()({
			paths: ['/en/missing.md', 'https://example.com/en/a', '/en/a.md'],
		});

		expect(result.isError).toBe(false);
		expect(result.structuredContent).toEqual({
			content: [
				{
					path: '/en/missing.md',
					error: 'Page not found: /help-pages/en/missing.md. Use the search tool to find a valid page path.',
				},
				{
					path: 'https://example.com/en/a',
					error: 'Invalid page path: https://example.com/en/a. Use the search tool to find a valid page path.',
				},
				{ path: '/en/a.md', text: 'page a', web_url: `${helpSiteUrl}/en/a` },
			],
		});
	});

	test('reports an error when no page can be read', async () => {
		stubPages({});

		const result = await registerHandler()({ paths: ['/en/a.md', '/en/b.md'] });

		expect(result.isError).toBe(true);
		expect(result.structuredContent).toEqual({
			content: [
				{
					path: '/en/a.md',
					error: 'Page not found: /help-pages/en/a.md. Use the search tool to find a valid page path.',
				},
				{
					path: '/en/b.md',
					error: 'Page not found: /help-pages/en/b.md. Use the search tool to find a valid page path.',
				},
			],
		});
	});
});
