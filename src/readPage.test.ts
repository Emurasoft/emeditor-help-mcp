import { afterEach, describe, expect, test } from 'bun:test';
import { readPage } from './readPage';

const contentsUrl = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const markdown = '# 設定\n\nHello';
const originalFetch = globalThis.fetch;

type CapturedRequest = {
	url: string | null;
	headers: Headers | null;
};

const stubFetch = (response: Response): CapturedRequest => {
	const captured: CapturedRequest = { url: null, headers: null };
	Reflect.set(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
		captured.url = input instanceof Request ? input.url : input.toString();
		captured.headers = new Headers(init?.headers);
		return response;
	});
	return captured;
};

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
		const captured = stubFetch(
			Response.json({
				type: 'file',
				content: Buffer.from(markdown, 'utf8').toString('base64'),
				encoding: 'base64',
				html_url: 'https://github.com/Emurasoft/emurasoft.github.io/blob/main/a/page.md',
			}),
		);

		const content = await readPage('a/page.md', 'secret-token');

		expect(captured.url).toBe(`${contentsUrl}/a/page.md`);
		expect(captured.headers?.get('authorization')).toBe('Bearer secret-token');
		expect(captured.headers?.get('user-agent')).toBe('emeditor-help-mcp');
		expect(captured.headers?.get('accept')).toBe('application/vnd.github.object+json');
		expect(content).toEqual({
			text: markdown,
			web_url: 'https://help.emeditor.com/a/page.html',
		});
	});

	test('rejects with the status when GitHub returns an error', async () => {
		stubFetch(new Response('not found', { status: 404, statusText: 'Not Found' }));

		expect(await rejectionMessage(readPage('a/page.md', 'token'))).toBe('GitHub API error: 404 Not Found');
	});

	test('rejects directories', async () => {
		stubFetch(Response.json({ type: 'dir' }));

		expect(await rejectionMessage(readPage('a', 'token'))).toBe('not a file');
	});

	test('rejects a response missing file fields', async () => {
		stubFetch(Response.json({ type: 'file' }));

		expect(await rejectionMessage(readPage('a', 'token'))).toBe('invalid GitHub response');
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

		expect(await rejectionMessage(readPage('a', 'token'))).toBe('unexpected GitHub API response format');
	});
});
