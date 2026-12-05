export const rateLimitResponseObj = {
	code: -32029,
	message: 'IP rate limit exceeded',
	data: {
		code: 'rate_limited',
	},
};

export const rateLimitError = {
	content: [
		{
			type: 'text' as const,
			text: JSON.stringify({
				error: rateLimitResponseObj,
			}),
		},
	],
	isError: true,
};

export const shouldReturnRateLimitError = async (rateLimiter: RateLimit, ip: string | null): Promise<boolean> => {
	if (ip === null) {
		return false;
	}

	const { success } = await rateLimiter.limit({ key: ip });
	if (!success) {
		// Retry after 1 second
		await new Promise((resolve) => setTimeout(resolve, 1000));
		const { success: retrySuccess } = await rateLimiter.limit({ key: ip });
		if (!retrySuccess) {
			return true;
		}
	}

	return false;
};

export const handleRateLimit = async (req: Request): Promise<Response> => {
	let id: string | number | null = null;
	try {
		const body = await req.json<{ id?: string | number }>();
		if (body.id !== undefined) {
			id = body.id;
		}
	} catch {}

	return Response.json(
		{
			jsonrpc: '2.0',
			id,
			error: rateLimitResponseObj,
		},
		{ status: 429 },
	);
};
