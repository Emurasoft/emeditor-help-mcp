import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { pageContentSchema, type PageCache, type PageContent } from './pageCache';
import { getURL, transformPageURL } from './paths';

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

export const readPage = async (path: string, githubToken: string, cache: PageCache): Promise<PageContent> => {
	const url = getURL(path);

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
			throw new Error('GitHub request timed out', { cause: error });
		}
		throw error;
	}

	if (!response.ok) {
		throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
	}

	const data = await response.json();
	if (!(typeof data === 'object' && data !== null && 'type' in data)) {
		throw new Error('invalid GitHub response');
	}

	if (data.type !== 'file') {
		throw new Error('not a file');
	}

	if (!(
		'content' in data &&
		typeof data.content === 'string' &&
		'encoding' in data &&
		'html_url' in data &&
		typeof data.html_url === 'string'
	)) {
		throw new Error('invalid GitHub response');
	}

	if (data.encoding === 'base64') {
		const bytes = Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0));
		const decoded = new TextDecoder().decode(bytes);
		const content: PageContent = {
			text: decoded,
			web_url: transformPageURL(data.html_url),
		};
		await cache.set(url, content);
		return content;
	}

	throw new Error('unexpected GitHub API response format');
};

export const registerReadPage = (server: McpServer, githubToken: string, cache: PageCache): void => {
	server.registerTool(
		'read_page',
		{
			title: 'Read page',
			description: 'Read the contents of a help page',
			inputSchema: z.object({
				path: z.string(),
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
			const content = await readPage(path, githubToken, cache);
			return {
				content: [
					{
						type: 'text',
						text: JSON.stringify({ content }),
					},
				],
				structuredContent: { content },
			};
		},
	);
};
