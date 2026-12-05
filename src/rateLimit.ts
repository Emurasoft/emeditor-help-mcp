// Must match the simple.period of IP_RATE_LIMITER in wrangler.jsonc.
export const IP_RETRY_AFTER_SECONDS = 10;

// Must match the simple.period of SEARCH_RATE_LIMITER in wrangler.jsonc.
export const SEARCH_RETRY_AFTER_SECONDS = 60;

export const rateLimitResponseObj = {
	code: -32029,
	message: `IP rate limit exceeded. Try again in ${IP_RETRY_AFTER_SECONDS} seconds.`,
	data: {
		code: 'rate_limited',
		retryAfterSeconds: IP_RETRY_AFTER_SECONDS,
	},
};

type JsonRpcRequestLike = {
	id: string | number;
	method: string;
};

const isJsonRpcRequest = (body: unknown): body is JsonRpcRequestLike => {
	if (typeof body !== 'object' || body === null || Array.isArray(body)) {
		return false;
	}
	if (!('method' in body) || typeof body.method !== 'string') {
		return false;
	}
	return 'id' in body && (typeof body.id === 'string' || typeof body.id === 'number');
};

const retryAfterHeaders = (): Record<string, string> => ({
	'Retry-After': String(IP_RETRY_AFTER_SECONDS),
});

export const isRateLimited = async (rateLimiter: RateLimit, ip: string | null): Promise<boolean> => {
	if (ip === null) {
		return false;
	}

	const { success } = await rateLimiter.limit({ key: ip });
	return !success;
};

export const handleRateLimit = async (req: Request): Promise<Response> => {
	let body: unknown = null;
	try {
		body = await req.json();
	} catch {}

	if (!isJsonRpcRequest(body)) {
		return new Response(null, { status: 429, headers: retryAfterHeaders() });
	}

	return Response.json(
		{
			jsonrpc: '2.0',
			id: body.id,
			error: rateLimitResponseObj,
		},
		{ status: 429, headers: retryAfterHeaders() },
	);
};
