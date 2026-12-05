import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { getURL, transformPageURL } from './paths';

const ReadPageResponse = z.object({
	content: z.object({
		text: z.string(),
		web_url: z.string(),
	}),
});

const userAgentString = 'emeditor-help-mcp';

export const readPage = async (
	path: string,
	githubToken: string,
): Promise<z.infer<typeof ReadPageResponse>['content']> => {
	const headers: Record<string, string> = {
		'User-Agent': userAgentString,
		Accept: 'application/vnd.github.object+json',
		Authorization: `Bearer ${githubToken}`,
	};
	const response = await fetch(getURL(path), { headers });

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
		return {
			text: decoded,
			web_url: transformPageURL(data.html_url),
		};
	}

	throw new Error('unexpected GitHub API response format');
};

export const registerReadPage = (server: McpServer, githubToken: string): void => {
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
			const content = await readPage(path, githubToken);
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
