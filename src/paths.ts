const REPO_CONTENTS_URL = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const REPO_CONTENTS_PATH = '/repos/Emurasoft/emurasoft.github.io/contents';
const REPO_BLOB_PREFIX = '/Emurasoft/emurasoft.github.io/blob/main/';
const HELP_CONTENT_DIRECTORY = 'src/content/help';
const HELP_CONTENT_PATH = `${HELP_CONTENT_DIRECTORY}/`;
const HELP_BLOB_PREFIX = `${REPO_BLOB_PREFIX}${HELP_CONTENT_PATH}`;
const HELP_SITE_URL = 'https://help.emeditor.com';

const HELP_HOSTNAME = 'help.emeditor.com';
export const PAGE_PATH_GUIDANCE = 'Use the search tool to find a valid page path.';
const EMPTY_PATH_MESSAGE = `Invalid page path: the path is empty. ${PAGE_PATH_GUIDANCE}`;

export const invalidPathMessage = (input: string): string => `Invalid page path: ${input}. ${PAGE_PATH_GUIDANCE}`;

const withLeadingSlash = (path: string): string => {
	if (path.startsWith('/')) {
		return path;
	}

	return `/${path}`;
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
		const queryIndex = path.search(/[?#]/);
		if (queryIndex !== -1) {
			path = path.slice(0, queryIndex);
		}
	}

	if (path === '') {
		throw new Error(EMPTY_PATH_MESSAGE);
	}

	path = withLeadingSlash(path);

	if (path.endsWith('/')) {
		path = `${path}index.md`;
	}

	return toMarkdownPath(path);
};

export const getURL = (path: string): string => {
	const normalizedPath = withLeadingSlash(path);

	const url = new URL(`${REPO_CONTENTS_URL}/${HELP_CONTENT_DIRECTORY}${normalizedPath}`);
	if (!url.pathname.startsWith(`${REPO_CONTENTS_PATH}/${HELP_CONTENT_PATH}`)) {
		throw new Error(`invalid path: ${path}`);
	}

	return url.toString();
};

export const transformPageURL = (html_url: string): string => {
	const url = new URL(html_url);
	if (!url.pathname.startsWith(REPO_BLOB_PREFIX)) {
		return html_url;
	}

	if (!url.pathname.startsWith(HELP_BLOB_PREFIX)) {
		return html_url;
	}

	const pagePath = url.pathname.slice(HELP_BLOB_PREFIX.length);
	if (pagePath === 'index.md') {
		return `${HELP_SITE_URL}/`;
	}

	if (pagePath.endsWith('/index.md')) {
		return `${HELP_SITE_URL}/${pagePath.replace(/index\.md$/, '')}`;
	}

	if (pagePath.endsWith('.md')) {
		return `${HELP_SITE_URL}/${pagePath.replace(/\.md$/, '.html')}`;
	}

	return html_url;
};

export const getItemPath = (url: string): string => {
	try {
		return toMarkdownPath(new URL(url).pathname);
	} catch {
		return toMarkdownPath(withLeadingSlash(url));
	}
};
