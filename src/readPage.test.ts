import { afterEach, describe, expect, test } from 'bun:test';
import { type PageCache, type PageContent } from './pageCache';
import { readPage } from './readPage';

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
		html_url: 'https://github.com/Emurasoft/emurasoft.github.io/blob/main/a/page.md',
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

		const content = await readPage('a/page.md', 'secret-token', createFakeCache());

		expect(captured.url).toBe(`${contentsUrl}/a/page.md`);
		expect(captured.headers?.get('authorization')).toBe('Bearer secret-token');
		expect(captured.headers?.get('user-agent')).toBe('emeditor-help-mcp');
		expect(captured.headers?.get('accept')).toBe('application/vnd.github.object+json');
		expect(content).toEqual({
			text: markdown,
			web_url: 'https://help.emeditor.com/a/page.html',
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

		const content = await readPage('a/page.md', 'token', createFakeCache(cached));

		expect(content).toEqual(cached);
		expect(fetchCalled).toBe(false);
	});

	test('stores the decoded page in the cache', async () => {
		const cache = createFakeCache();
		stubFetch(pageResponse());

		const content = await readPage('a/page.md', 'token', cache);

		expect(cache.sets).toEqual([{ key: `${contentsUrl}/a/page.md`, content }]);
	});

	test('bounds the GitHub request with a timeout signal', async () => {
		const captured = stubFetch(pageResponse());

		await readPage('a/page.md', 'token', createFakeCache());

		expect(captured.signal).toBeInstanceOf(AbortSignal);
		expect(captured.signal?.aborted).toBe(false);
	});

	test('reports a timeout as a readable error', async () => {
		const timeoutError = new Error('The operation was aborted due to timeout');
		timeoutError.name = 'TimeoutError';
		stubRejectingFetch(timeoutError);

		expect(await rejectionMessage(readPage('a/page.md', 'token', createFakeCache()))).toBe('GitHub request timed out');
	});
});

describe('readPage errors', () => {
	test('rejects with the status when GitHub returns an error', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));

		expect(await rejectionMessage(readPage('a/page.md', 'token', createFakeCache()))).toBe(
			'GitHub API error: 404 Not Found',
		);
	});

	test('rejects directories', async () => {
		stubFetch(Response.json({ type: 'dir' }));

		expect(await rejectionMessage(readPage('a', 'token', createFakeCache()))).toBe('not a file');
	});

	test('rejects a response missing file fields', async () => {
		stubFetch(Response.json({ type: 'file' }));

		expect(await rejectionMessage(readPage('a', 'token', createFakeCache()))).toBe('invalid GitHub response');
	});

	test('rejects an unsupported encoding', async () => {
		stubFetch(
			Response.json({
				type: 'file',
				content: 'abc',
				encoding: 'utf-8',
				html_url: `${contentsUrl}/a`,
			}),
		);

		expect(await rejectionMessage(readPage('a', 'token', createFakeCache()))).toBe(
			'unexpected GitHub API response format',
		);
	});
});
