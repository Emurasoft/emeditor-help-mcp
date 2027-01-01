/**
 * Run the queries of search-cases.json against the search tool of a running server and check that
 * the expected page is near the top. Exits with 1 when a page is missing.
 *
 *   bun run check:search                            # https://help.emeditor.com/mcp
 *   bun run check:search http://localhost:8787/mcp  # `bun run dev`
 */
import { z } from 'zod';
import cases from './search-cases.json';

const DEFAULT_ENDPOINT = 'https://help.emeditor.com/mcp';
// The server allows 10 searches a minute.
const QUERY_INTERVAL_MS = 6500;

const ToolResponse = z.object({
	result: z.object({
		structuredContent: z.object({ content: z.array(z.object({ path: z.string() })) }),
	}),
});

const parseBody = (body: string): unknown => {
	const event = /^data: (.*)$/m.exec(body)?.[1];
	return JSON.parse(event ?? body);
};

const searchPaths = async (endpoint: string, query: string): Promise<string[]> => {
	const response = await fetch(endpoint, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': '2025-06-18',
		},
		body: JSON.stringify({
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/call',
			params: { name: 'search', arguments: { query } },
		}),
	});
	const body = await response.text();
	const parsed = ToolResponse.safeParse(parseBody(body));
	if (!parsed.success) {
		throw new Error(`Unexpected response (HTTP ${response.status}): ${body.slice(0, 300)}`);
	}

	return parsed.data.result.structuredContent.content.map(({ path }) => path);
};

const [endpoint = DEFAULT_ENDPOINT] = process.argv.slice(2);
let missed = 0;

for (const [index, { query, expected, within }] of cases.entries()) {
	if (index > 0) {
		// oxlint-disable-next-line no-await-in-loop -- one query at a time, for the rate limit
		await Bun.sleep(QUERY_INTERVAL_MS);
	}

	// oxlint-disable-next-line no-await-in-loop -- one query at a time, for the rate limit
	const paths = await searchPaths(endpoint, query);
	const position = paths.findIndex((path) => expected.includes(path)) + 1;
	const found = position > 0 && position <= within;
	if (!found) {
		missed += 1;
	}

	const place = position === 0 ? 'not returned' : `#${position}`;
	console.log(`${found ? 'ok  ' : 'MISS'} ${query}: ${expected[0] ?? ''} ${place} (expected in the first ${within})`);
}

console.log(`${cases.length - missed} of ${cases.length} queries return their page.`);
process.exitCode = missed === 0 ? 0 : 1;
