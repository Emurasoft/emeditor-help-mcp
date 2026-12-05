import { z } from 'zod';

export const pageContentSchema = z.object({
	text: z.string(),
	web_url: z.string(),
});

export type PageContent = z.infer<typeof pageContentSchema>;

export const PAGE_CACHE_NAME = 'emeditor-help-mcp-pages';
export const PAGE_CACHE_TTL_SECONDS = 3600;

export interface PageCache {
	get(key: string): Promise<PageContent | null>;
	set(key: string, content: PageContent): Promise<void>;
}

export const createPageCache = (storage: Pick<Cache, 'match' | 'put'>): PageCache => ({
	async get(key: string): Promise<PageContent | null> {
		try {
			const response = await storage.match(key);
			if (response === undefined) {
				return null;
			}

			const parsed = pageContentSchema.safeParse(await response.json());
			if (!parsed.success) {
				return null;
			}

			return parsed.data;
		} catch {
			return null;
		}
	},

	async set(key: string, content: PageContent): Promise<void> {
		try {
			const response = Response.json(content, {
				headers: {
					'Cache-Control': `max-age=${PAGE_CACHE_TTL_SECONDS}`,
				},
			});
			await storage.put(key, response);
		} catch {
			// A cache write failure must never fail the caller.
		}
	},
});
