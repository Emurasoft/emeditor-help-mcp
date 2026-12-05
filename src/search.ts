import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { getItemPath, toWebURL } from './paths';
import { isRateLimited, SEARCH_RETRY_AFTER_SECONDS } from './rateLimit';
import { toolError, toErrorMessage } from './toolError';

const SNIPPET_MAX_CHARS = 300;
const SNIPPET_MIN_BREAK_CHARS = 200;
const MAX_SEARCH_CHUNKS = 20;
const MAX_SEARCH_RESULTS = 10;
const ELLIPSIS = '…';
const INVALID_QUERY_MESSAGE =
	'Invalid search query: the query is empty. Provide search keywords, for example "merge cells".';

const SearchResultSchema = z.object({
	id: z.string(),
	score: z.number().describe('Higher score = better match'),
	path: z.string().describe('Path of the page. Pass this to read_page.'),
	web_url: z.string().describe('URL of the page on help.emeditor.com.'),
	snippet: z.string().describe('Short excerpt of the matched text.'),
});

const SearchResponse = z.object({
	content: z.array(SearchResultSchema),
});

type SearchResult = z.infer<typeof SearchResultSchema>;
type SearchChunk = AiSearchSearchResponse['chunks'][number];
type SelectedPage = { chunk: SearchChunk; path: string };

const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

const truncateAtWordBoundary = (text: string): string => {
	const prefix = text.slice(0, SNIPPET_MAX_CHARS);
	const lastSpace = prefix.lastIndexOf(' ');
	if (lastSpace >= SNIPPET_MIN_BREAK_CHARS) {
		return `${prefix.slice(0, lastSpace)}${ELLIPSIS}`;
	}

	return `${prefix.trimEnd()}${ELLIPSIS}`;
};

export const createSnippet = (text: string): string => {
	const compact = collapseWhitespace(text);
	if (compact.length <= SNIPPET_MAX_CHARS) {
		return compact;
	}

	return truncateAtWordBoundary(compact);
};

const selectPages = (chunks: SearchChunk[]): SelectedPage[] => {
	const seenPaths = new Set<string>();
	const selected: SelectedPage[] = [];
	const sorted = [...chunks].sort((a, b) => b.score - a.score);

	for (const chunk of sorted) {
		const path = getItemPath(chunk.item.key);
		if (seenPaths.has(path)) {
			continue;
		}

		seenPaths.add(path);
		selected.push({ chunk, path });
		if (selected.length === MAX_SEARCH_RESULTS) {
			break;
		}
	}

	return selected;
};

const toSearchResult = (page: SelectedPage): SearchResult => ({
	id: page.chunk.id,
	score: page.chunk.score,
	path: page.path,
	web_url: toWebURL(page.path),
	snippet: createSnippet(page.chunk.text),
});

export const search = async (searchInstance: AiSearchInstance, query: string): Promise<SearchResult[]> => {
	const result = await searchInstance.search({
		query,
		ai_search_options: {
			retrieval: {
				max_num_results: MAX_SEARCH_CHUNKS,
				return_on_failure: false,
			},
		},
	});

	return selectPages(result.chunks).map(toSearchResult);
};

export const registerSearch = (
	server: McpServer,
	searchInstance: AiSearchInstance,
	rateLimiter: RateLimit,
	ip: string | null,
): void => {
	server.registerTool(
		'search',
		{
			title: 'Search',
			description: 'Search EmEditor help pages. Returns one result per page with a short text snippet.',
			inputSchema: z.object({
				query: z.string().describe('Search keywords for EmEditor help, for example "merge cells".'),
			}),
			outputSchema: SearchResponse,
			annotations: {
				destructiveHint: false,
				readOnlyHint: true,
				openWorldHint: false,
				idempotentHint: true,
			},
		},
		async ({ query }) => {
			const normalizedQuery = query.trim();
			if (normalizedQuery === '') {
				return toolError(INVALID_QUERY_MESSAGE);
			}

			try {
				if (await isRateLimited(rateLimiter, ip)) {
					return toolError(`Search rate limit exceeded. Try again in ${SEARCH_RETRY_AFTER_SECONDS} seconds.`);
				}

				const content = await search(searchInstance, normalizedQuery);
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
				return toolError(`Search failed: ${toErrorMessage(error)}`);
			}
		},
	);
};
