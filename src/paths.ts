const HELP_FOLDER = 'help-pages';
const SITE_FOLDER = 'emeditor-site';
const HELP_ORIGIN = 'https://help.emeditor.com';

/** Origin of each language of emeditor.com, by the language folder of the page paths. */
const SITE_ORIGINS: ReadonlyMap<string, string> = new Map([
	['en', 'https://www.emeditor.com'],
	['jp', 'https://jp.emeditor.com'],
	['ko', 'https://ko.emeditor.com'],
	['zh-cn', 'https://zh-cn.emeditor.com'],
	['zh-tw', 'https://zh-tw.emeditor.com'],
]);

const LANGUAGE_HOME_PATTERN = /^\/[^/]+\/$/;
const FIRST_SEGMENT_PATTERN = /^\/([^/]*)(\/.*)?$/;

export const PAGE_PATH_GUIDANCE = 'Use the search tool to find a valid page path.';
const EMPTY_PATH_MESSAGE = `Invalid page path: the path is empty. ${PAGE_PATH_GUIDANCE}`;

export const invalidPathMessage = (input: string): string => `Invalid page path: ${input}. ${PAGE_PATH_GUIDANCE}`;

type PageSource = typeof HELP_FOLDER | typeof SITE_FOLDER;

/** A page path, split into the site that has the page and the path on that site. */
type PageLocation = {
	source: PageSource;
	origin: string;
	/** The part of the page path that comes before `path`. */
	prefix: string;
	/** Language folder, or null for a page above the language folders. */
	language: string | null;
	/** Path on the site, with a leading slash. */
	path: string;
};

const withLeadingSlash = (path: string): string => {
	if (path.startsWith('/')) {
		return path;
	}

	return `/${path}`;
};

const stripQueryAndFragment = (path: string): string => {
	const index = path.search(/[?#]/);
	if (index === -1) {
		return path;
	}

	return path.slice(0, index);
};

/** Split off the first segment. `rest` is null when the path has only one segment. */
const splitPath = (path: string): { first: string; rest: string | null } => {
	const [, first = '', rest = null] = FIRST_SEGMENT_PATTERN.exec(path) ?? [];
	return { first, rest };
};

const helpLanguage = (path: string): string | null => {
	const { first, rest } = splitPath(path);
	if (rest === null) {
		return null;
	}

	return first;
};

const helpLocation = (path: string): PageLocation => ({
	source: HELP_FOLDER,
	origin: HELP_ORIGIN,
	prefix: `/${HELP_FOLDER}`,
	language: helpLanguage(path),
	path,
});

const siteLocation = (language: string, origin: string, path: string): PageLocation => ({
	source: SITE_FOLDER,
	origin,
	prefix: `/${SITE_FOLDER}/${language}`,
	language,
	path,
});

/** Split a page path. A path without a source folder is a help page, as in the results of older versions. */
export const locatePage = (input: string): PageLocation => {
	const path = withLeadingSlash(input);
	const { first: folder, rest } = splitPath(path);
	if (folder === HELP_FOLDER) {
		return helpLocation(rest ?? '/');
	}
	if (folder !== SITE_FOLDER) {
		return helpLocation(path);
	}

	const { first: language, rest: sitePath } = splitPath(rest ?? '/');
	const origin = SITE_ORIGINS.get(language);
	if (origin === undefined) {
		throw new Error(invalidPathMessage(input));
	}

	return siteLocation(language, origin, sitePath ?? '/');
};

const locateURL = (input: string): PageLocation => {
	let url: URL;
	try {
		url = new URL(input);
	} catch {
		throw new Error(invalidPathMessage(input));
	}

	// The origin is compared by hostname, so that http URLs are accepted.
	const origin = `https://${url.hostname}`;
	if (origin === HELP_ORIGIN) {
		return helpLocation(url.pathname);
	}
	for (const [language, siteOrigin] of SITE_ORIGINS) {
		if (origin === siteOrigin) {
			return siteLocation(language, siteOrigin, url.pathname);
		}
	}

	throw new Error(invalidPathMessage(input));
};

const withMarkdownExtension = (path: string): string => {
	if (path.endsWith('.md')) {
		return path;
	}

	return `${path}.md`;
};

const toHelpMarkdownPath = (path: string): string => {
	if (path.endsWith('/')) {
		return `${path}index.md`;
	}

	return withMarkdownExtension(path.replace(/\.html$/, '.md'));
};

// The site has no index.md files: the Markdown of `/faq/` is `/faq.md`.
const toSiteMarkdownPath = (path: string): string => {
	const trimmed = path.replace(/\/+$/, '');
	if (trimmed === '') {
		return '/index.md';
	}

	return withMarkdownExtension(trimmed);
};

const locateInput = (input: string): PageLocation => {
	if (/^https?:\/\//i.test(input)) {
		return locateURL(input);
	}

	const path = stripQueryAndFragment(input);
	if (path === '') {
		throw new Error(EMPTY_PATH_MESSAGE);
	}

	return locatePage(path);
};

/** The page path, with its source folder, of a path or URL in any form that read_page accepts. */
export const normalizePagePath = (input: string): string => {
	const { source, prefix, path } = locateInput(input.trim());
	if (source === SITE_FOLDER) {
		return `${prefix}${toSiteMarkdownPath(path)}`;
	}

	return `${prefix}${toHelpMarkdownPath(path)}`;
};

export const getMarkdownURL = (pagePath: string): string => {
	const { origin, path } = locatePage(pagePath);
	if (!path.endsWith('/index.md')) {
		return `${origin}${path}`;
	}

	const directory = path.slice(0, -'index.md'.length);
	if (directory === '/' || LANGUAGE_HOME_PATTERN.test(directory)) {
		return `${origin}${path}`;
	}

	return `${origin}${directory.slice(0, -1)}.md`;
};

export const toWebURL = (pagePath: string): string => {
	const { source, origin, path } = locatePage(stripQueryAndFragment(pagePath));
	if (path.endsWith('/index.md')) {
		return `${origin}${path.slice(0, -'index.md'.length)}`;
	}

	const page = path.replace(/\.md$/, '');
	if (source === SITE_FOLDER) {
		return `${origin}${page}/`;
	}

	return `${origin}${page}`;
};

type IndexedItem = { key: string; metadata?: Record<string, unknown> };

/**
 * The page path of an indexed item. A key can be 128 characters at most, so the key of a longer path
 * is shortened, and the `page_path` metadata has the full path.
 */
export const getItemPath = ({ key, metadata }: IndexedItem): string => {
	const pagePath = metadata?.['page_path'];
	if (typeof pagePath === 'string' && pagePath !== '') {
		return withLeadingSlash(pagePath);
	}

	return withLeadingSlash(key);
};
