import { describe, expect, test } from 'bun:test';
import { getItemPath, getMarkdownURL, normalizePagePath, toWebURL } from './paths';

const helpSiteUrl = 'https://help.emeditor.com';

describe('getMarkdownURL', () => {
	test('points a leaf page at its markdown asset', () => {
		const expected = `${helpSiteUrl}/ja/cmd/csv/combine_lines.md`;
		expect(getMarkdownURL('/ja/cmd/csv/combine_lines.md')).toBe(expected);
		expect(getMarkdownURL('ja/cmd/csv/combine_lines.md')).toBe(expected);
	});

	test('replaces index.md with the directory markdown file', () => {
		expect(getMarkdownURL('/en/cmd/index.md')).toBe(`${helpSiteUrl}/en/cmd.md`);
		expect(getMarkdownURL('/en/dlg/configurations/index.md')).toBe(`${helpSiteUrl}/en/dlg/configurations.md`);
	});

	test('keeps the language home index.md', () => {
		expect(getMarkdownURL('/en/index.md')).toBe(`${helpSiteUrl}/en/index.md`);
		expect(getMarkdownURL('/ja/index.md')).toBe(`${helpSiteUrl}/ja/index.md`);
		expect(getMarkdownURL('/zh-cn/index.md')).toBe(`${helpSiteUrl}/zh-cn/index.md`);
	});

	test('keeps a root index.md', () => {
		expect(getMarkdownURL('/index.md')).toBe(`${helpSiteUrl}/index.md`);
	});
});

describe('toWebURL', () => {
	test('converts a leaf markdown path to a clean url', () => {
		expect(toWebURL('/ja/cmd/csv/combine_lines.md')).toBe(`${helpSiteUrl}/ja/cmd/csv/combine_lines`);
	});

	test('converts an index page to a trailing-slash directory url', () => {
		expect(toWebURL('/en/dlg/configurations/index.md')).toBe(`${helpSiteUrl}/en/dlg/configurations/`);
		expect(toWebURL('/en/index.md')).toBe(`${helpSiteUrl}/en/`);
		expect(toWebURL('/index.md')).toBe(`${helpSiteUrl}/`);
	});

	test('does not treat a name ending in index.md as an index page', () => {
		expect(toWebURL('/en/macro/match/first_index.md')).toBe(`${helpSiteUrl}/en/macro/match/first_index`);
	});

	test('strips a query and fragment', () => {
		expect(toWebURL('/ja/cmd/csv/combine_lines.md?x=1#section')).toBe(`${helpSiteUrl}/ja/cmd/csv/combine_lines`);
	});
});

describe('getItemPath', () => {
	test('converts an absolute html URL to a markdown path', () => {
		expect(getItemPath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('converts an index html URL to an index markdown path', () => {
		expect(getItemPath('https://help.emeditor.com/en/dlg/configurations/index.html')).toBe(
			'/en/dlg/configurations/index.md',
		);
	});

	test('converts the extensionless URLs of the sitemap', () => {
		expect(getItemPath('https://help.emeditor.com/en/howto/file/file_fast_view')).toBe(
			'/en/howto/file/file_fast_view.md',
		);
		expect(getItemPath('https://help.emeditor.com/en/howto/mcp/')).toBe('/en/howto/mcp/index.md');
	});

	test('drops the query from an absolute URL', () => {
		// Current behavior: URL.pathname excludes the query.
		expect(getItemPath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html?x=1')).toBe(
			'/ja/cmd/csv/combine_lines.md',
		);
	});

	test('converts relative and leading-slash paths', () => {
		expect(getItemPath('ja/cmd/csv/combine_lines.html')).toBe('/ja/cmd/csv/combine_lines.md');
		expect(getItemPath('/ja/cmd/csv/combine_lines.html')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('is case-sensitive about the extension', () => {
		expect(getItemPath('https://help.emeditor.com/ja/cmd/csv/combine_lines.HTML')).toBe(
			'/ja/cmd/csv/combine_lines.HTML',
		);
	});

	test('does not strip .html when a relative path has a query', () => {
		// Current behavior: the fallback branch only matches a trailing .html,
		// so this is asymmetric with the absolute URL case above.
		expect(getItemPath('/ja/cmd/csv/combine_lines.html?x=1')).toBe('/ja/cmd/csv/combine_lines.html?x=1');
	});
});

describe('normalizePagePath', () => {
	test('keeps a canonical search-result path unchanged', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.md')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('adds a leading slash', () => {
		expect(normalizePagePath('ja/cmd/csv/combine_lines.md')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('converts an html path to markdown', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.html')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('strips the help origin and converts an html page URL', () => {
		expect(normalizePagePath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html')).toBe(
			'/ja/cmd/csv/combine_lines.md',
		);
		expect(normalizePagePath('http://help.emeditor.com/ja/cmd/csv/combine_lines.html')).toBe(
			'/ja/cmd/csv/combine_lines.md',
		);
	});

	test('turns a trailing slash into index.md', () => {
		expect(normalizePagePath('/en/dlg/configurations/')).toBe('/en/dlg/configurations/index.md');
		expect(normalizePagePath('https://help.emeditor.com/en/dlg/configurations/')).toBe(
			'/en/dlg/configurations/index.md',
		);
	});

	test('turns the help origin into the root index page', () => {
		expect(normalizePagePath('https://help.emeditor.com/')).toBe('/index.md');
		expect(normalizePagePath('https://help.emeditor.com')).toBe('/index.md');
	});

	test('adds .md to an extensionless path', () => {
		expect(normalizePagePath('/en/features/plugins')).toBe('/en/features/plugins.md');
		expect(normalizePagePath('https://help.emeditor.com/en/features/plugins')).toBe('/en/features/plugins.md');
	});

	test('strips a query and fragment', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.md?x=1#section')).toBe('/ja/cmd/csv/combine_lines.md');
		expect(normalizePagePath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html?x=1#section')).toBe(
			'/ja/cmd/csv/combine_lines.md',
		);
	});

	test('trims surrounding whitespace', () => {
		expect(normalizePagePath('  /ja/cmd/csv/combine_lines.md  ')).toBe('/ja/cmd/csv/combine_lines.md');
	});

	test('rejects a URL from another host', () => {
		expect(() => normalizePagePath('https://example.com/ja/cmd/csv/combine_lines.html')).toThrow(
			'Invalid page path: https://example.com/ja/cmd/csv/combine_lines.html. Use the search tool to find a valid page path.',
		);
	});

	test('rejects an empty or whitespace-only path', () => {
		expect(() => normalizePagePath('')).toThrow(
			'Invalid page path: the path is empty. Use the search tool to find a valid page path.',
		);
		expect(() => normalizePagePath('   ')).toThrow(
			'Invalid page path: the path is empty. Use the search tool to find a valid page path.',
		);
	});
});

describe('recorded live pair', () => {
	const searchPath = '/ja/cmd/csv/combine_lines.md';
	const recordedIndexKey = 'https://help.emeditor.com/ja/cmd/csv/combine_lines.html';
	const recordedMarkdownURL = `${helpSiteUrl}/ja/cmd/csv/combine_lines.md`;
	const recordedHelpURL = `${helpSiteUrl}/ja/cmd/csv/combine_lines`;

	test('maps the search path to the markdown asset and the help url', () => {
		expect(getMarkdownURL(searchPath)).toBe(recordedMarkdownURL);
		expect(toWebURL(searchPath)).toBe(recordedHelpURL);
		expect(getItemPath(recordedIndexKey)).toBe(searchPath);
	});
});
