import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { getItemPath, languageFolderFilters, toWebURL } from './paths';
import { cleanTitle, fuseRanks, headingTitle, pathLanguage, queryLanguages, sourceWeight, titleBoost } from './ranking';
import { isRateLimited, SEARCH_RETRY_AFTER_SECONDS } from './rateLimit';
import { toolError, toErrorMessage } from './toolError';

const SNIPPET_MAX_CHARS = 300;
const SNIPPET_MIN_BREAK_CHARS = 200;
// The most that AI Search returns for one search.
const MAX_SEARCH_CHUNKS = 50;
const MAX_SEARCH_RESULTS = 10;
const ELLIPSIS = '…';
const INVALID_QUERY_MESSAGE =
	'Invalid search query: the query is empty. Provide search keywords, for example "merge cells".';

const SearchResultSchema = z.object({
	id: z.string(),
	score: z.number().describe('Higher score = better match'),
	title: z.string().optional().describe('Title of the page.'),
	path: z
		.string()
		.describe('Path of the page. It starts with the site: /help-pages/ or /emeditor-site/. Pass this to read_pages.'),
	web_url: z.string().describe('URL of the page on help.emeditor.com or emeditor.com.'),
	snippet: z.string().describe('Short excerpt of the matched text.'),
});

const SearchResponse = z.object({
	content: z.array(SearchResultSchema),
});

type SearchResult = z.infer<typeof SearchResultSchema>;
type SearchChunk = AiSearchSearchResponse['chunks'][number];
type Page = { path: string; chunk: SearchChunk; title: string | null };
type RankedPage = Page & { score: number };

const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

const truncateAtWordBoundary = (text: string): string => {
	const prefix = text.slice(0, SNIPPET_MAX_CHARS);
	const lastSpace = prefix.lastIndexOf(' ');
	if (lastSpace >= SNIPPET_MIN_BREAK_CHARS) {
		return `${prefix.slice(0, lastSpace)}${ELLIPSIS}`;
	}

	return `${prefix.trimEnd()}${ELLIPSIS}`;
};

/**
 * Keep the words of the Markdown and drop heading anchors, images, and link targets. Link text can have
 * brackets, escaped or in pairs: Japanese pages have both `[\[検索\] ページ](...)` and `[[検索] ページ](...)`.
 */
const stripMarkup = (text: string): string =>
	text
		.replace(/\[¶\]\([^)]*\)/g, '')
		.replace(/!\[(?:\\.|\[[^\]]*\]|[^[\]\\])*\]\([^)]*\)/g, '')
		.replace(/(?<!\\)\[((?:\\.|\[[^\]]*\]|[^[\]\\])*)\]\([^)]*\)/g, '$1');

export const createSnippet = (text: string): string => {
	const compact = collapseWhitespace(stripMarkup(text));
	if (compact.length <= SNIPPET_MAX_CHARS) {
		return compact;
	}

	return truncateAtWordBoundary(compact);
};

const chunkTitle = (chunk: SearchChunk): string | null => {
	const title = chunk.item.metadata?.['title'];
	if (typeof title === 'string' && title.trim() !== '') {
		return cleanTitle(title);
	}

	return headingTitle(chunk.text);
};

/** One entry per page, with its best chunk and the title found in any of its chunks. */
const groupByPage = (chunks: SearchChunk[]): Page[] => {
	const pages = new Map<string, Page>();
	const sorted = [...chunks].sort((a, b) => b.score - a.score);

	for (const chunk of sorted) {
		const path = getItemPath(chunk.item);
		const page = pages.get(path);
		if (page === undefined) {
			pages.set(path, { path, chunk, title: chunkTitle(chunk) });
		} else {
			page.title ??= chunkTitle(chunk);
		}
	}

	return [...pages.values()];
};

/** The folder filters of a search can cover a language that the query is not in. */
const inQueryLanguage = (query: string, pages: Page[]): Page[] => {
	const languages = queryLanguages(query);
	return pages.filter(({ path }) => languages.includes(pathLanguage(path) ?? ''));
};

const rankPage = (query: string, page: Page): RankedPage => ({
	...page,
	score: page.chunk.score * titleBoost(query, page.title ?? '') * sourceWeight(page.path),
});

const selectPages = (query: string, chunks: SearchChunk[]): RankedPage[] =>
	inQueryLanguage(query, groupByPage(chunks))
		.map((page) => rankPage(query, page))
		.sort((a, b) => b.score - a.score)
		.slice(0, MAX_SEARCH_RESULTS);

const toSearchResult = ({ chunk, path, score, title }: RankedPage): SearchResult => ({
	id: chunk.id,
	score,
	...(title === null ? {} : { title }),
	path,
	web_url: toWebURL(path),
	snippet: createSnippet(chunk.text),
});

/**
 * Search each site on its own, in the language of the query. One search of the whole index would give
 * most of its chunks to translations, and the pages of one site would push out those of the other.
 */
export const search = async (searchInstance: AiSearchInstance, query: string): Promise<SearchResult[]> => {
	const responses = await Promise.all(
		languageFolderFilters(queryLanguages(query)).map((folder) =>
			searchInstance.search({
				query,
				ai_search_options: {
					retrieval: {
						max_num_results: MAX_SEARCH_CHUNKS,
						return_on_failure: false,
						filters: { folder },
					},
				},
			}),
		),
	);
	const chunks = fuseRanks(responses.flatMap((response) => response.chunks));

	return selectPages(query, chunks).map(toSearchResult);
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
			description:
				'Search the EmEditor help pages and the FAQ and feature pages of emeditor.com. Returns one result per page with a short text snippet. Help pages are ranked first when both sites match.',
			inputSchema: z.object({
				query: z.string().describe('Search keywords, for example "merge cells".'),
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
