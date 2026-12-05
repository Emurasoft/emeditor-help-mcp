import { describe, expect, test } from 'bun:test';
import { getItemPath, getURL, transformPageURL } from './paths';

const contentsUrl = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const githubBlobUrl = 'https://github.com/Emurasoft/emurasoft.github.io/blob/main';

describe('getURL', () => {
	test('normalizes relative and leading-slash paths', () => {
		const expected = `${contentsUrl}/a/b.md`;
		expect(getURL('a/b.md')).toBe(expected);
		expect(getURL('/a/b.md')).toBe(expected);
	});

	test('accepts a query string because only the pathname is checked', () => {
		expect(getURL('page.md?ref=main')).toBe(`${contentsUrl}/page.md?ref=main`);
	});

	test('rejects path traversal', () => {
		expect(() => getURL('../secret')).toThrow('invalid path: ../secret');
	});
});

describe('transformPageURL', () => {
	test('returns URLs outside the repository unchanged', () => {
		const url = 'https://example.com/other/page.md';
		expect(transformPageURL(url)).toBe(url);
	});

	test('converts a markdown page to an html help URL', () => {
		expect(transformPageURL(`${githubBlobUrl}/a/page.md`)).toBe('https://help.emeditor.com/a/page.html');
	});

	test('strips index.md to produce a directory URL', () => {
		expect(transformPageURL(`${githubBlobUrl}/a/index.md`)).toBe('https://help.emeditor.com/a/');
	});

	test('truncates any filename ending in index.md', () => {
		// Current behavior: the /index\.md$/ regex matches the suffix of myindex.md.
		expect(transformPageURL(`${githubBlobUrl}/a/myindex.md`)).toBe('https://help.emeditor.com/a/my');
	});
});

describe('getItemPath', () => {
	test('converts an absolute html URL to a markdown path', () => {
		expect(getItemPath('https://help.emeditor.com/a/b.html')).toBe('/a/b.md');
	});

	test('drops the query from an absolute URL', () => {
		// Current behavior: URL.pathname excludes the query.
		expect(getItemPath('https://help.emeditor.com/a/b.html?x=1')).toBe('/a/b.md');
	});

	test('converts relative and leading-slash paths', () => {
		expect(getItemPath('a/b.html')).toBe('/a/b.md');
		expect(getItemPath('/a/b.html')).toBe('/a/b.md');
	});

	test('is case-sensitive about the extension', () => {
		expect(getItemPath('https://help.emeditor.com/a/b.HTML')).toBe('/a/b.HTML');
	});

	test('does not strip .html when a relative path has a query', () => {
		// Current behavior: the fallback branch only matches a trailing .html,
		// so this is asymmetric with the absolute URL case above.
		expect(getItemPath('/a/b.html?x=1')).toBe('/a/b.html?x=1');
	});
});
