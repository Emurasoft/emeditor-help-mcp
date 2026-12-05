import { describe, expect, test } from 'bun:test';
import {
	handleRateLimit,
	IP_RETRY_AFTER_SECONDS,
	isRateLimited,
	rateLimitResponseObj,
	SEARCH_RETRY_AFTER_SECONDS,
} from './rateLimit';

type FakeLimiter = {
	rateLimiter: RateLimit;
	callCount: () => number;
};

const createLimiter = (outcomes: boolean[]): FakeLimiter => {
	let calls = 0;
	const rateLimiter: RateLimit = {
		limit: async (_: RateLimitOptions): Promise<RateLimitOutcome> => {
			const outcome = outcomes[calls] ?? false;
			calls += 1;
			return { success: outcome };
		},
	};

	return {
		rateLimiter,
		callCount: () => calls,
	};
};

describe('isRateLimited', () => {
	test('returns false and skips the limiter when the IP is unknown', async () => {
		const fake = createLimiter([]);

		expect(await isRateLimited(fake.rateLimiter, null)).toBe(false);
		expect(fake.callCount()).toBe(0);
	});

	test('returns false after a single successful check', async () => {
		const fake = createLimiter([true]);

		expect(await isRateLimited(fake.rateLimiter, '1.2.3.4')).toBe(false);
		expect(fake.callCount()).toBe(1);
	});

	test('returns true after a single failed check', async () => {
		const fake = createLimiter([false]);

		expect(await isRateLimited(fake.rateLimiter, '1.2.3.4')).toBe(true);
		expect(fake.callCount()).toBe(1);
	});
});

describe('rate limit constants', () => {
	test('match the windows configured in wrangler.jsonc', () => {
		expect(IP_RETRY_AFTER_SECONDS).toBe(10);
		expect(SEARCH_RETRY_AFTER_SECONDS).toBe(60);
		expect(rateLimitResponseObj.data.retryAfterSeconds).toBe(IP_RETRY_AFTER_SECONDS);
	});
});

type RateLimitBody = {
	jsonrpc: string;
	id: string | number;
	error: typeof rateLimitResponseObj;
};

const post = (body: string): Request => new Request('https://example.com/mcp', { method: 'POST', body });

const expectEmptyRateLimit = async (response: Response): Promise<void> => {
	expect(response.status).toBe(429);
	expect(response.headers.get('retry-after')).toBe(String(IP_RETRY_AFTER_SECONDS));
	expect(await response.text()).toBe('');
};

describe('handleRateLimit', () => {
	test('returns a JSON-RPC error with the request id', async () => {
		const response = await handleRateLimit(post(JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'tools/call' })));

		expect(response.status).toBe(429);
		expect(response.headers.get('retry-after')).toBe(String(IP_RETRY_AFTER_SECONDS));
		expect(await response.json<RateLimitBody>()).toEqual({
			jsonrpc: '2.0',
			id: 42,
			error: rateLimitResponseObj,
		});
	});

	test('keeps a string id', async () => {
		const response = await handleRateLimit(post(JSON.stringify({ jsonrpc: '2.0', id: 'abc', method: 'tools/call' })));

		const body = await response.json<RateLimitBody>();
		expect(body.id).toBe('abc');
	});

	test('returns an empty 429 for a notification', async () => {
		const response = await handleRateLimit(
			post(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })),
		);

		await expectEmptyRateLimit(response);
	});

	test('returns an empty 429 when the body is not valid JSON', async () => {
		const response = await handleRateLimit(post('not json'));

		await expectEmptyRateLimit(response);
	});

	test('returns an empty 429 for a batch', async () => {
		const response = await handleRateLimit(post(JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'tools/call' }])));

		await expectEmptyRateLimit(response);
	});

	test('returns an empty 429 for a JSON-RPC response', async () => {
		const response = await handleRateLimit(post(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} })));

		await expectEmptyRateLimit(response);
	});

	test('returns an empty 429 for a GET request', async () => {
		const response = await handleRateLimit(new Request('https://example.com/mcp'));

		await expectEmptyRateLimit(response);
	});
});
