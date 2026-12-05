import { describe, expect, test } from 'bun:test';
import { handleRateLimit, rateLimitError, rateLimitResponseObj, shouldReturnRateLimitError } from './rateLimit';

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

describe('shouldReturnRateLimitError', () => {
	test('returns false and skips the limiter when the IP is unknown', async () => {
		const fake = createLimiter([]);

		expect(await shouldReturnRateLimitError(fake.rateLimiter, null)).toBe(false);
		expect(fake.callCount()).toBe(0);
	});

	test('returns false when the first attempt succeeds', async () => {
		const fake = createLimiter([true]);

		expect(await shouldReturnRateLimitError(fake.rateLimiter, '1.2.3.4')).toBe(false);
		expect(fake.callCount()).toBe(1);
	});

	test('returns false when the retry succeeds', async () => {
		// The implementation waits one second before retrying.
		const fake = createLimiter([false, true]);

		expect(await shouldReturnRateLimitError(fake.rateLimiter, '1.2.3.4')).toBe(false);
		expect(fake.callCount()).toBe(2);
	});

	test('returns true when both attempts fail', async () => {
		// The implementation waits one second before retrying.
		const fake = createLimiter([false, false]);

		expect(await shouldReturnRateLimitError(fake.rateLimiter, '1.2.3.4')).toBe(true);
		expect(fake.callCount()).toBe(2);
	});
});

describe('rateLimitError', () => {
	test('is a readable tool error', () => {
		expect(rateLimitError.isError).toBe(true);
		expect(rateLimitError.content).toEqual([{ type: 'text', text: JSON.stringify({ error: rateLimitResponseObj }) }]);
	});
});

type RateLimitBody = {
	jsonrpc: string;
	id: string | number | null;
	error: typeof rateLimitResponseObj;
};

describe('handleRateLimit', () => {
	test('returns a JSON-RPC error with the request id', async () => {
		const response = await handleRateLimit(
			new Request('https://example.com/mcp', {
				method: 'POST',
				body: JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'tools/call' }),
			}),
		);

		expect(response.status).toBe(429);
		expect(await response.json<RateLimitBody>()).toEqual({
			jsonrpc: '2.0',
			id: 42,
			error: rateLimitResponseObj,
		});
	});

	test('returns a null id when the body is not valid JSON', async () => {
		const response = await handleRateLimit(
			new Request('https://example.com/mcp', {
				method: 'POST',
				body: 'not json',
			}),
		);

		expect(response.status).toBe(429);
		expect(await response.json<RateLimitBody>()).toEqual({
			jsonrpc: '2.0',
			id: null,
			error: rateLimitResponseObj,
		});
	});
});
