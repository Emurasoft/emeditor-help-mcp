import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { pageContentSchema, type PageCache, type PageContent } from './pageCache';
import { getURL, normalizePagePath, transformPageURL } from './paths';
import { toErrorMessage, toolError } from './toolError';

const ReadPageResponse = z.object({
	content: pageContentSchema,
});

const userAgentString = 'emeditor-help-mcp';
const GITHUB_FETCH_TIMEOUT_MS = 10_000;

const isTimeoutError = (error: unknown): boolean => {
	if (typeof error !== 'object' || error === null) {
		return false;
	}
	return 'name' in error && error.name === 'TimeoutError';
};

const resolvePageURL = (path: string): string => {
	try {
		return getURL(path);
	} catch (error) {
		throw new Error(`Invalid page path: ${path}. Use the search tool to find a valid page path.`, { cause: error });
	}
};

const unexpectedResponseMessage = (path: string): string =>
	`Unexpected response from GitHub while reading page: ${path}.`;

const parsePositiveInteger = (value: string | null): number | null => {
	if (value === null) {
		return null;
	}

	const parsed = Number.parseInt(value, 10);
	if (!Number.isInteger(parsed) || parsed <= 0) {
		return null;
	}

	return parsed;
};

const getRateLimitRetryAfterSeconds = (response: Response): number | null => {
	const retryAfter = parsePositiveInteger(response.headers.get('retry-after'));
	if (retryAfter !== null) {
		return retryAfter;
	}

	const reset = parsePositiveInteger(response.headers.get('x-ratelimit-reset'));
	if (reset === null) {
		return null;
	}

	return Math.max(1, reset - Math.floor(Date.now() / 1000));
};

const isRateLimitedByGitHub = (response: Response): boolean => {
	if (response.status === 429) {
		return true;
	}

	return response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0';
};

const rateLimitMessage = (response: Response): string => {
	const retryAfterSeconds = getRateLimitRetryAfterSeconds(response);
	if (retryAfterSeconds === null) {
		return 'GitHub API rate limit reached. Try again later.';
	}

	return `GitHub API rate limit reached. Try again in ${retryAfterSeconds} seconds.`;
};

const describeGitHubError = (response: Response, path: string): string => {
	if (isRateLimitedByGitHub(response)) {
		return rateLimitMessage(response);
	}

	if (response.status === 404) {
		return `Page not found: ${path}. Use the search tool to find a valid page path.`;
	}

	if (response.status === 403) {
		return `GitHub denied access (403) while reading page: ${path}.`;
	}

	return `GitHub API error ${response.status} ${response.statusText} while reading page: ${path}.`;
};

export const readPage = async (path: string, githubToken: string, cache: PageCache): Promise<PageContent> => {
	const url = resolvePageURL(path);

	const cached = await cache.get(url);
	if (cached !== null) {
		return cached;
	}

	const headers: Record<string, string> = {
		'User-Agent': userAgentString,
		Accept: 'application/vnd.github.object+json',
		Authorization: `Bearer ${githubToken}`,
	};

	let response: Response;
	try {
		response = await fetch(url, {
			headers,
			signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
		});
	} catch (error) {
		if (isTimeoutError(error)) {
			throw new Error(`Reading the page timed out: ${path}. Try again later.`, { cause: error });
		}

		throw new Error(`Could not reach GitHub while reading page: ${path}. ${toErrorMessage(error)}`, {
			cause: error,
		});
	}

	if (!response.ok) {
		throw new Error(describeGitHubError(response, path));
	}

	let data: unknown;
	try {
		data = await response.json();
	} catch (error) {
		throw new Error(unexpectedResponseMessage(path), { cause: error });
	}

	if (!(typeof data === 'object' && data !== null && 'type' in data)) {
		throw new Error(unexpectedResponseMessage(path));
	}

	if (data.type !== 'file') {
		throw new Error(`Not a page: ${path} refers to a directory. Use the search tool to find a page path.`);
	}

	if (!(
		'content' in data &&
		typeof data.content === 'string' &&
		'encoding' in data &&
		'html_url' in data &&
		typeof data.html_url === 'string'
	)) {
		throw new Error(unexpectedResponseMessage(path));
	}

	if (data.encoding === 'base64') {
		let decoded: string;
		try {
			const bytes = Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0));
			decoded = new TextDecoder().decode(bytes);
		} catch (error) {
			throw new Error(unexpectedResponseMessage(path), { cause: error });
		}

		const content: PageContent = {
			text: decoded,
			web_url: transformPageURL(data.html_url),
		};
		await cache.set(url, content);
		return content;
	}

	throw new Error(unexpectedResponseMessage(path));
};

export const registerReadPage = (server: McpServer, githubToken: string, cache: PageCache): void => {
	server.registerTool(
		'read_page',
		{
			title: 'Read page',
			description: 'Read the contents of a help page',
			inputSchema: z.object({
				path: z
					.string()
					.describe(
						'Path of the help page, as returned in the "path" field of a search result (for example "/en/features/merge_cells.md"). A https://help.emeditor.com page URL is also accepted.',
					),
			}),
			outputSchema: ReadPageResponse,
			annotations: {
				destructiveHint: false,
				readOnlyHint: true,
				openWorldHint: false,
				idempotentHint: true,
			},
		},
		async ({ path }) => {
			try {
				const content = await readPage(normalizePagePath(path), githubToken, cache);
				return {
					content: [
						{
							type: 'text',
							text: JSON.stringify({ content }),
						},
					],
					structuredContent: { content },
				};
			} catch (error) {
				return toolError(toErrorMessage(error));
			}
		},
	);
};
