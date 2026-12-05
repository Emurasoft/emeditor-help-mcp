const REPO_CONTENTS_URL = 'https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents';
const REPO_CONTENTS_PATH = '/repos/Emurasoft/emurasoft.github.io/contents';
const REPO_BLOB_PREFIX = '/Emurasoft/emurasoft.github.io/blob/main/';
const HELP_CONTENT_DIRECTORY = 'src/content/help';
const HELP_CONTENT_PATH = `${HELP_CONTENT_DIRECTORY}/`;
const HELP_SITE_URL = 'https://help.emeditor.com';

export const getURL = (path: string): string => {
	let normalizedPath = path;
	if (!normalizedPath.startsWith('/')) {
		normalizedPath = `/${normalizedPath}`;
	}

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

	const repoPath = url.pathname.slice(REPO_BLOB_PREFIX.length);
	if (!repoPath.startsWith(HELP_CONTENT_PATH)) {
		return html_url;
	}

	const pagePath = repoPath.slice(HELP_CONTENT_PATH.length);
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
		return new URL(url).pathname.replace(/\.html$/, '.md');
	} catch {
		const path = url.startsWith('/') ? url : `/${url}`;
		return path.replace(/\.html$/, '.md');
	}
};
