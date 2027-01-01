import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { pageContentSchema, type PageCache, type PageContent } from './pageCache';
import { getMarkdownURL, locatePage, normalizePagePath, PAGE_PATH_GUIDANCE, toWebURL } from './paths';
import { toErrorMessage, toolError } from './toolError';

const ReadPageResponse = z.object({
	content: pageContentSchema,
});

const userAgentString = 'emeditor-help-mcp';
const FETCH_TIMEOUT_MS = 10_000;

export const PAGE_PATH_DESCRIPTION =
	'Path of the page, as returned in the "path" field of a search result (for example "/help-pages/en/cmd/csv/combine_lines.md"). The URL of a help.emeditor.com or emeditor.com page is also accepted.';

const isTimeoutError = (error: unknown): boolean => {
	if (typeof error !== 'object' || error === null) {
		return false;
	}
	return 'name' in error && error.name === 'TimeoutError';
};

const unexpectedResponseMessage = (path: string): string =>
	`Unexpected response from the site while reading page: ${path}.`;

const describeSiteError = (response: Response, path: string): string => {
	if (response.status === 404) {
		return `Page not found: ${path}. ${PAGE_PATH_GUIDANCE}`;
	}

	return `The site returned ${response.status} ${response.statusText} while reading page: ${path}.`;
};

/**
 * Point the root-relative links and images of an emeditor.com page at its site. read_page would take
 * such a path for a help page. The links of help pages stay as they are, because read_page accepts them.
 */
const resolveLinks = (path: string, markdown: string): string => {
	const { source, origin } = locatePage(path);
	if (source === 'help-pages') {
		return markdown;
	}

	return markdown.replace(/\]\(\/(?!\/)/g, `](${origin}/`);
};

export const readPage = async (path: string, cache: PageCache): Promise<PageContent> => {
	const url = getMarkdownURL(path);

	const cached = await cache.get(url);
	if (cached !== null) {
		return cached;
	}

	let response: Response;
	try {
		response = await fetch(url, {
			headers: {
				'User-Agent': userAgentString,
				Accept: 'text/markdown',
			},
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
	} catch (error) {
		if (isTimeoutError(error)) {
			throw new Error(`Reading the page timed out: ${path}. Try again later.`, { cause: error });
		}

		throw new Error(`Could not reach the site while reading page: ${path}. ${toErrorMessage(error)}`, {
			cause: error,
		});
	}

	if (!response.ok) {
		throw new Error(describeSiteError(response, path));
	}

	const contentType = response.headers.get('content-type') ?? '';
	if (!contentType.toLowerCase().startsWith('text/markdown')) {
		throw new Error(unexpectedResponseMessage(path));
	}

	const content: PageContent = {
		text: resolveLinks(path, await response.text()),
		web_url: toWebURL(path),
	};
	await cache.set(url, content);
	return content;
};

export const registerReadPage = (server: McpServer, cache: PageCache): void => {
	server.registerTool(
		'read_page',
		{
			title: 'Read page',
			description:
				'Read the contents of an EmEditor help page or emeditor.com page. Prefer read_pages, which reads one or more pages in one call.',
			inputSchema: z.object({
				path: z.string().describe(PAGE_PATH_DESCRIPTION),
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
				const content = await readPage(normalizePagePath(path), cache);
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
