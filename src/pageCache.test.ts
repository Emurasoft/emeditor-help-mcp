import { describe, expect, test } from 'bun:test';
import { createPageCache, PAGE_CACHE_TTL_SECONDS, type PageContent } from './pageCache';

const pageContent: PageContent = {
	text: '# 設定\n\nHello',
	web_url: 'https://help.emeditor.com/a/page.html',
};

const keyOf = (input: RequestInfo | URL): string => {
	if (typeof input === 'string') {
		return input;
	}
	if (input instanceof URL) {
		return input.toString();
	}
	return input.url;
};

type FakeStorage = {
	entries: Map<string, Response>;
	errors: { match: Error | null; put: Error | null };
	storage: Pick<Cache, 'match' | 'put'>;
};

const createFakeStorage = (): FakeStorage => {
	const entries = new Map<string, Response>();
	const errors = { match: null as Error | null, put: null as Error | null };

	return {
		entries,
		errors,
		storage: {
			async match(input: RequestInfo | URL): Promise<Response | undefined> {
				if (errors.match !== null) {
					throw errors.match;
				}
				return entries.get(keyOf(input));
			},
			async put(input: RequestInfo | URL, response: Response): Promise<void> {
				if (errors.put !== null) {
					throw errors.put;
				}
				entries.set(keyOf(input), response.clone());
			},
		},
	};
};

describe('createPageCache', () => {
	test('returns the parsed content for a stored entry', async () => {
		const { entries, storage } = createFakeStorage();
		entries.set('https://api.github.com/page', Response.json(pageContent));

		const content = await createPageCache(storage).get('https://api.github.com/page');

		expect(content).toEqual(pageContent);
	});

	test('returns null on a miss', async () => {
		const { storage } = createFakeStorage();

		expect(await createPageCache(storage).get('https://api.github.com/page')).toBeNull();
	});

	test('returns null when the cached body is not JSON', async () => {
		const { entries, storage } = createFakeStorage();
		entries.set('https://api.github.com/page', new Response('not json'));

		expect(await createPageCache(storage).get('https://api.github.com/page')).toBeNull();
	});

	test('returns null when the cached body has the wrong shape', async () => {
		const { entries, storage } = createFakeStorage();
		entries.set('https://api.github.com/page', Response.json({ text: 'missing web_url' }));

		expect(await createPageCache(storage).get('https://api.github.com/page')).toBeNull();
	});

	test('returns null when the cache lookup throws', async () => {
		const { errors, storage } = createFakeStorage();
		errors.match = new Error('cache unavailable');

		expect(await createPageCache(storage).get('https://api.github.com/page')).toBeNull();
	});

	test('stores the content with a one-hour TTL', async () => {
		const { entries, storage } = createFakeStorage();

		await createPageCache(storage).set('https://api.github.com/page', pageContent);

		const stored = entries.get('https://api.github.com/page');
		if (stored === undefined) {
			throw new Error('expected the cache entry to be stored');
		}
		expect(stored.headers.get('cache-control')).toBe(`max-age=${PAGE_CACHE_TTL_SECONDS}`);
		expect(await stored.json()).toEqual(pageContent);
	});

	test('resolves when the cache write throws', async () => {
		const { entries, errors, storage } = createFakeStorage();
		errors.put = new Error('response too large');

		await createPageCache(storage).set('https://api.github.com/page', pageContent);

		expect(entries.has('https://api.github.com/page')).toBe(false);
	});
});
