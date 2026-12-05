import { describe, expect, test } from 'bun:test';
import { getItemPath, getURL, normalizePagePath, transformPageURL } from './paths';

const contentsUrl = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const helpContentUrl = `${contentsUrl}/src/content/help`;
const githubBlobUrl = 'https://github.com/Emurasoft/emurasoft.github.io/blob/main/src/content/help';
const helpSiteUrl = 'https://help.emeditor.com';

describe('getURL', () => {
	test('normalizes relative and leading-slash paths', () => {
		const expected = `${helpContentUrl}/ja/cmd/csv/combine_lines.md`;
		expect(getURL('ja/cmd/csv/combine_lines.md')).toBe(expected);
		expect(getURL('/ja/cmd/csv/combine_lines.md')).toBe(expected);
	});

	test('accepts a query string because only the pathname is checked', () => {
		expect(getURL('ja/cmd/csv/combine_lines.md?ref=main')).toBe(
			`${helpContentUrl}/ja/cmd/csv/combine_lines.md?ref=main`,
		);
	});

	test('rejects path traversal', () => {
		expect(() => getURL('../secret')).toThrow('invalid path: ../secret');
	});

	test('rejects a path that escapes the help content directory', () => {
		expect(() => getURL('ja/../../../secret')).toThrow('invalid path: ja/../../../secret');
	});
});

describe('transformPageURL', () => {
	test('returns URLs outside the repository unchanged', () => {
		const url = 'https://example.com/other/page.md';
		expect(transformPageURL(url)).toBe(url);
	});

	test('converts a real markdown page to an html help URL', () => {
		expect(transformPageURL(`${githubBlobUrl}/ja/cmd/csv/combine_lines.md`)).toBe(
			`${helpSiteUrl}/ja/cmd/csv/combine_lines.html`,
		);
	});

	test('strips index.md to produce a directory URL', () => {
		expect(transformPageURL(`${githubBlobUrl}/en/dlg/configurations/index.md`)).toBe(
			`${helpSiteUrl}/en/dlg/configurations/`,
		);
		expect(transformPageURL(`${githubBlobUrl}/en/index.md`)).toBe(`${helpSiteUrl}/en/`);
		expect(transformPageURL(`${githubBlobUrl}/index.md`)).toBe(`${helpSiteUrl}/`);
	});

	test('keeps any filename ending in index.md intact', () => {
		expect(transformPageURL(`${githubBlobUrl}/en/macro/match/first_index.md`)).toBe(
			`${helpSiteUrl}/en/macro/match/first_index.html`,
		);
	});

	test('returns repository files outside the help directory unchanged', () => {
		const url = 'https://github.com/Emurasoft/emurasoft.github.io/blob/main/astro.config.ts';
		expect(transformPageURL(url)).toBe(url);
	});

	test('returns non-markdown files under the help directory unchanged', () => {
		const url = `${githubBlobUrl}/ja/cmd/csv/combine_lines.txt`;
		expect(transformPageURL(url)).toBe(url);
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
			'Invalid page path: https://example.com/ja/cmd/csv/combine_lines.html. Pass a path returned by the search tool or a https://help.emeditor.com page URL.',
		);
	});

	test('rejects an empty or whitespace-only path', () => {
		expect(() => normalizePagePath('')).toThrow(
			'Invalid page path: the path is empty. Pass the path returned by the search tool.',
		);
		expect(() => normalizePagePath('   ')).toThrow(
			'Invalid page path: the path is empty. Pass the path returned by the search tool.',
		);
	});
});

describe('recorded live pair', () => {
	const searchPath = '/ja/cmd/csv/combine_lines.md';
	const recordedContentsURL = `${helpContentUrl}/ja/cmd/csv/combine_lines.md`;
	const recordedBlobURL =
		'https://github.com/Emurasoft/emurasoft.github.io/blob/main/src/content/help/ja/cmd/csv/combine_lines.md';
	const recordedHelpURL = 'https://help.emeditor.com/ja/cmd/csv/combine_lines.html';

	test('maps the search path to the repository and back', () => {
		expect(getURL(searchPath)).toBe(recordedContentsURL);
		expect(transformPageURL(recordedBlobURL)).toBe(recordedHelpURL);
		expect(getItemPath(recordedHelpURL)).toBe(searchPath);
	});
});
