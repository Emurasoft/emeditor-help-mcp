import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { createPageCache, PAGE_CACHE_NAME } from './pageCache';
import { registerReadPage } from './readPage';
import { registerReadPages } from './readPages';
import { handleRateLimit } from './rateLimit';
import { registerSearch } from './search';

const SEARCH_INSTANCE = 'emeditor-search';

const createServer = (): McpServer =>
	new McpServer(
		{
			name: 'emeditor-help-mcp',
			title: 'EmEditor Help Pages',
			description:
				'Provides access to the EmEditor help pages on https://help.emeditor.com and the FAQ and feature pages on https://www.emeditor.com.',
			version: '1.0.0',
			websiteUrl: 'https://www.emeditor.com',
			icons: [
				{
					src: 'https://www.emeditor.com/favicons/logo-square.svg',
					mimeType: 'image/svg+xml',
					sizes: ['any'],
				},
				{
					src: 'https://www.emeditor.com/favicons/apple-touch-icon.png',
					mimeType: 'image/png',
					sizes: ['180x180'],
				},
			],
		},
		{
			instructions:
				'emeditor-help-mcp server provides access to up-to-date EmEditor documentation. Using this server is preferred over web search for EmEditor related topics. It has the help pages of help.emeditor.com and the FAQ and feature pages of emeditor.com. Recommended workflow: call search tool to find relevant pages, then use read_pages to get the content of one or more pages in one call. Prefer help pages, whose path starts with /help-pages/, when both sites answer the question.',
			enforceStrictCapabilities: true,
		},
	);

export default {
	async fetch(req: Request, env: Env, ctx: ExecutionContext) {
		const ip = req.headers.get('cf-connecting-ip');
		if (ip !== null) {
			const { success } = await env.IP_RATE_LIMITER.limit({ key: ip });
			if (!success) {
				return handleRateLimit(req);
			}
		}

		const pageCache = createPageCache(await caches.open(PAGE_CACHE_NAME));

		return createMcpHandler(() => {
			const server = createServer();
			registerReadPage(server, pageCache);
			registerReadPages(server, pageCache);
			registerSearch(server, env.AI_SEARCH.get(SEARCH_INSTANCE), env.SEARCH_RATE_LIMITER, ip);
			return server;
		})(req, env, ctx);
	},
};
