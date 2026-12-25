const HELP_SITE_URL = 'https://help.emeditor.com';
const HELP_HOSTNAME = 'help.emeditor.com';
const LANGUAGE_HOME_PATTERN = /^\/[^/]+\/$/;

export const PAGE_PATH_GUIDANCE = 'Use the search tool to find a valid page path.';
const EMPTY_PATH_MESSAGE = `Invalid page path: the path is empty. ${PAGE_PATH_GUIDANCE}`;

export const invalidPathMessage = (input: string): string => `Invalid page path: ${input}. ${PAGE_PATH_GUIDANCE}`;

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

const toMarkdownPath = (path: string): string => path.replace(/\.html$/, '.md');

export const normalizePagePath = (input: string): string => {
	const trimmed = input.trim();
	if (trimmed === '') {
		throw new Error(EMPTY_PATH_MESSAGE);
	}

	let path = trimmed;
	if (/^https?:\/\//i.test(trimmed)) {
		let url: URL;
		try {
			url = new URL(trimmed);
		} catch {
			throw new Error(invalidPathMessage(input));
		}

		if (url.hostname !== HELP_HOSTNAME) {
			throw new Error(invalidPathMessage(input));
		}

		path = url.pathname;
	} else {
		path = stripQueryAndFragment(path);
	}

	if (path === '') {
		throw new Error(EMPTY_PATH_MESSAGE);
	}

	path = withLeadingSlash(path);

	if (path.endsWith('/')) {
		path = `${path}index.md`;
	}

	path = toMarkdownPath(path);
	if (!path.endsWith('.md')) {
		path = `${path}.md`;
	}

	return path;
};

export const getMarkdownURL = (path: string): string => {
	const normalizedPath = withLeadingSlash(path);

	if (!normalizedPath.endsWith('/index.md')) {
		return `${HELP_SITE_URL}${normalizedPath}`;
	}

	const directory = normalizedPath.slice(0, -'index.md'.length);
	if (directory === '/' || LANGUAGE_HOME_PATTERN.test(directory)) {
		return `${HELP_SITE_URL}${normalizedPath}`;
	}

	return `${HELP_SITE_URL}${directory.slice(0, -1)}.md`;
};

export const toWebURL = (path: string): string => {
	const normalizedPath = withLeadingSlash(stripQueryAndFragment(path));

	if (normalizedPath.endsWith('/index.md')) {
		return `${HELP_SITE_URL}${normalizedPath.slice(0, -'index.md'.length)}`;
	}

	if (normalizedPath.endsWith('.md')) {
		return `${HELP_SITE_URL}${normalizedPath.slice(0, -'.md'.length)}`;
	}

	return `${HELP_SITE_URL}${normalizedPath}`;
};

const FILE_EXTENSION_PATTERN = /\.[^/]*$/;

/** The page path of an indexed item, whose key is a page URL with or without `.html`. */
export const getItemPath = (url: string): string => {
	let path: string;
	try {
		path = new URL(url).pathname;
	} catch {
		path = withLeadingSlash(url);
	}

	if (path.endsWith('/')) {
		return `${path}index.md`;
	}
	if (!FILE_EXTENSION_PATTERN.test(path)) {
		return `${path}.md`;
	}

	return toMarkdownPath(path);
};
