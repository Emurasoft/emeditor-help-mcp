import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import type { PageCache } from './pageCache';
import { normalizePagePath } from './paths';
import { PAGE_PATH_DESCRIPTION, readPage } from './readPage';
import { toErrorMessage } from './toolError';

const MAX_PAGES = 10;
const MAX_TOTAL_KB = 64;
const MAX_TOTAL_BYTES = MAX_TOTAL_KB * 1024;
const LEFT_OUT_MESSAGE = `Page left out: the response reached its limit of ${MAX_TOTAL_KB} KB. Request this page in another call.`;

const PageResultSchema = z.object({
	path: z.string().describe('Path of the page, as given in the request.'),
	text: z.string().optional().describe('Full text of the page. Missing when the page has an error.'),
	web_url: z.string().optional().describe('URL of the page on help.emeditor.com or emeditor.com.'),
	error: z.string().optional().describe('Why the page is not in the response.'),
});

const ReadPagesResponse = z.object({
	content: z.array(PageResultSchema),
});

type PageResult = z.infer<typeof PageResultSchema>;

const encoder = new TextEncoder();

/**
 * Leave out the pages that do not fit in the limit. The first page with text always stays, so that
 * a client that requests the left-out pages again gets at least one more page with each call.
 */
export const applySizeLimit = (results: PageResult[]): PageResult[] => {
	let usedBytes = 0;

	return results.map((result) => {
		if (result.text === undefined) {
			return result;
		}

		const size = encoder.encode(result.text).byteLength;
		if (usedBytes > 0 && usedBytes + size > MAX_TOTAL_BYTES) {
			return { path: result.path, error: LEFT_OUT_MESSAGE };
		}

		usedBytes += size;
		return result;
	});
};

const readPageResult = async (path: string, cache: PageCache): Promise<PageResult> => {
	try {
		const { text, web_url } = await readPage(normalizePagePath(path), cache);
		return { path, text, web_url };
	} catch (error) {
		return { path, error: toErrorMessage(error) };
	}
};

export const registerReadPages = (server: McpServer, cache: PageCache): void => {
	server.registerTool(
		'read_pages',
		{
			title: 'Read pages',
			description: `Read the contents of one or more EmEditor help pages or emeditor.com pages in one call. The response has at most ${MAX_TOTAL_KB} KB of page text. Pages that do not fit are left out and have an error; request them in another call.`,
			inputSchema: z.object({
				paths: z
					.array(z.string().describe(PAGE_PATH_DESCRIPTION))
					.min(1)
					.max(MAX_PAGES)
					.describe(`Paths of the pages to read, ${MAX_PAGES} at most.`),
			}),
			outputSchema: ReadPagesResponse,
			annotations: {
				destructiveHint: false,
				readOnlyHint: true,
				openWorldHint: false,
				idempotentHint: true,
			},
		},
		async ({ paths }) => {
			const results = await Promise.all(paths.map((path) => readPageResult(path, cache)));
			const content = applySizeLimit(results);
			return {
				content: [
					{
						type: 'text',
						text: JSON.stringify({ content }),
					},
				],
				structuredContent: { content },
				isError: content.every(({ text }) => text === undefined),
			};
		},
	);
};
