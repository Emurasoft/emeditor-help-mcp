import { describe, expect, test } from 'bun:test';
import { getItemPath, getMarkdownURL, languageFolderFilters, normalizePagePath, toWebURL } from './paths';

const helpSiteUrl = 'https://help.emeditor.com';

describe('languageFolderFilters', () => {
	test('covers the language folder of each site', () => {
		expect(languageFolderFilters(['ja'])).toEqual([
			{ $gte: 'help-pages/ja/', $lt: 'help-pages/ja0' },
			{ $gte: 'emeditor-site/jp/', $lt: 'emeditor-site/jp0' },
		]);
	});

	test('covers every folder from the first language to the last one', () => {
		const [help] = languageFolderFilters(['ja', 'zh-cn', 'zh-tw']);

		expect(help).toEqual({ $gte: 'help-pages/ja/', $lt: 'help-pages/zh-tw0' });
	});
});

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
	test('adds a leading slash to the key', () => {
		expect(getItemPath({ key: 'help-pages/en/howto/mcp/index.md' })).toBe('/help-pages/en/howto/mcp/index.md');
	});

	test('prefers the full path in the metadata to a shortened key', () => {
		const item = {
			key: 'emeditor-site/en/faq/file-faq/i-want-to-1a2b3c4d.md',
			metadata: { page_path: 'emeditor-site/en/faq/file-faq/i-want-to-open-a-file.md' },
		};

		expect(getItemPath(item)).toBe('/emeditor-site/en/faq/file-faq/i-want-to-open-a-file.md');
	});
});

describe('normalizePagePath', () => {
	test('reads a path without a source folder as a help page', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.md')).toBe('/help-pages/ja/cmd/csv/combine_lines.md');
	});

	test('adds a leading slash', () => {
		expect(normalizePagePath('ja/cmd/csv/combine_lines.md')).toBe('/help-pages/ja/cmd/csv/combine_lines.md');
	});

	test('converts an html path to markdown', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.html')).toBe('/help-pages/ja/cmd/csv/combine_lines.md');
	});

	test('strips the help origin and converts an html page URL', () => {
		expect(normalizePagePath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html')).toBe(
			'/help-pages/ja/cmd/csv/combine_lines.md',
		);
		expect(normalizePagePath('http://help.emeditor.com/ja/cmd/csv/combine_lines.html')).toBe(
			'/help-pages/ja/cmd/csv/combine_lines.md',
		);
	});

	test('turns a trailing slash into index.md', () => {
		expect(normalizePagePath('/en/dlg/configurations/')).toBe('/help-pages/en/dlg/configurations/index.md');
		expect(normalizePagePath('https://help.emeditor.com/en/dlg/configurations/')).toBe(
			'/help-pages/en/dlg/configurations/index.md',
		);
	});

	test('turns the help origin into the root index page', () => {
		expect(normalizePagePath('https://help.emeditor.com/')).toBe('/help-pages/index.md');
		expect(normalizePagePath('https://help.emeditor.com')).toBe('/help-pages/index.md');
	});

	test('adds .md to an extensionless path', () => {
		expect(normalizePagePath('/en/features/plugins')).toBe('/help-pages/en/features/plugins.md');
		expect(normalizePagePath('https://help.emeditor.com/en/features/plugins')).toBe(
			'/help-pages/en/features/plugins.md',
		);
	});

	test('strips a query and fragment', () => {
		expect(normalizePagePath('/ja/cmd/csv/combine_lines.md?x=1#section')).toBe(
			'/help-pages/ja/cmd/csv/combine_lines.md',
		);
		expect(normalizePagePath('https://help.emeditor.com/ja/cmd/csv/combine_lines.html?x=1#section')).toBe(
			'/help-pages/ja/cmd/csv/combine_lines.md',
		);
	});

	test('trims surrounding whitespace', () => {
		expect(normalizePagePath('  /ja/cmd/csv/combine_lines.md  ')).toBe('/help-pages/ja/cmd/csv/combine_lines.md');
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

describe('help pages of older search results', () => {
	// Every form that read_page accepted before the paths had a source folder, with the page it fetched.
	const forms = [
		['/ja/cmd/csv/combine_lines.md', '/ja/cmd/csv/combine_lines.md'],
		['ja/cmd/csv/combine_lines.md', '/ja/cmd/csv/combine_lines.md'],
		['/ja/cmd/csv/combine_lines.html', '/ja/cmd/csv/combine_lines.md'],
		['/ja/cmd/csv/combine_lines.md?x=1#section', '/ja/cmd/csv/combine_lines.md'],
		['https://help.emeditor.com/ja/cmd/csv/combine_lines.html', '/ja/cmd/csv/combine_lines.md'],
		['http://help.emeditor.com/ja/cmd/csv/combine_lines', '/ja/cmd/csv/combine_lines.md'],
		['/en/features/plugins', '/en/features/plugins.md'],
		['/en/dlg/configurations/', '/en/dlg/configurations.md'],
		['/en/dlg/configurations/index.md', '/en/dlg/configurations.md'],
		['/en/', '/en/index.md'],
		['/zh-cn/index.md', '/zh-cn/index.md'],
		['/index.md', '/index.md'],
		['https://help.emeditor.com', '/index.md'],
	];

	test.each(forms)('%s', (input, expected) => {
		expect(getMarkdownURL(normalizePagePath(input))).toBe(`${helpSiteUrl}${expected}`);
	});

	test('is the same page with the source folder', () => {
		expect(normalizePagePath('/help-pages/en/dlg/configurations/')).toBe('/help-pages/en/dlg/configurations/index.md');
		expect(normalizePagePath('/en/dlg/configurations/')).toBe('/help-pages/en/dlg/configurations/index.md');
	});
});

describe('emeditor.com pages', () => {
	const hosts = [
		['en', 'https://www.emeditor.com'],
		['jp', 'https://jp.emeditor.com'],
		['ko', 'https://ko.emeditor.com'],
		['zh-cn', 'https://zh-cn.emeditor.com'],
		['zh-tw', 'https://zh-tw.emeditor.com'],
	];

	test.each(hosts)('maps the paths and URLs of %s', (language, origin) => {
		const path = `/emeditor-site/${language}/faq/csv-faq/detect.md`;

		expect(getMarkdownURL(path)).toBe(`${origin}/faq/csv-faq/detect.md`);
		expect(toWebURL(path)).toBe(`${origin}/faq/csv-faq/detect/`);
		expect(normalizePagePath(path)).toBe(path);
		expect(normalizePagePath(`${origin}/faq/csv-faq/detect/`)).toBe(path);
		expect(normalizePagePath(`${origin}/faq/csv-faq/detect.md?x=1#section`)).toBe(path);
	});

	test('names a section page without index.md', () => {
		expect(normalizePagePath('https://www.emeditor.com/faq/')).toBe('/emeditor-site/en/faq.md');
		expect(normalizePagePath('emeditor-site/en/faq')).toBe('/emeditor-site/en/faq.md');
	});

	test('names the home page', () => {
		expect(normalizePagePath('https://www.emeditor.com')).toBe('/emeditor-site/en/index.md');
		expect(normalizePagePath('/emeditor-site/en')).toBe('/emeditor-site/en/index.md');
		expect(toWebURL('/emeditor-site/en/index.md')).toBe('https://www.emeditor.com/');
	});

	test('rejects a language that is not searched', () => {
		expect(() => normalizePagePath('/emeditor-site/de/faq.md')).toThrow('Invalid page path: /emeditor-site/de/faq.md.');
		expect(() => normalizePagePath('/emeditor-site')).toThrow('Invalid page path: /emeditor-site.');
		expect(() => normalizePagePath('https://de.emeditor.com/faq/')).toThrow('Invalid page path');
	});
});
