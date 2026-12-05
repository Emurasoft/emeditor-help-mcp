import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { getItemPath } from './paths';
import { isRateLimited, SEARCH_RETRY_AFTER_SECONDS } from './rateLimit';
import { toolError, toErrorMessage } from './toolError';

const SearchResponse = z.object({
	content: z.array(
		z.object({
			id: z.string(),
			score: z.number().describe('Higher score = better match'),
			path: z.string().describe('Path of the page. Pass this to read_page.'),
			web_url: z.string().describe('URL of the page on help.emeditor.com.'),
		}),
	),
});

export const search = async (
	searchInstance: AiSearchInstance,
	query: string,
): Promise<z.infer<typeof SearchResponse>['content']> => {
	const result = await searchInstance.search({
		query,
	});

	return result.chunks.map((item) => ({
		id: item.id,
		score: item.score,
		path: getItemPath(item.item.key),
		web_url: item.item.key,
	}));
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
			description: 'Search in help pages',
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
			try {
				if (await isRateLimited(rateLimiter, ip)) {
					return toolError(`Search rate limit exceeded. Try again in ${SEARCH_RETRY_AFTER_SECONDS} seconds.`);
				}

				const content = await search(searchInstance, query);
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
