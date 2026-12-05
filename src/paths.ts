export const getURL = (path: string): string => {
	const normalizedPath = path.startsWith('/') ? path : `/${path}`;
	const url = new URL(`https://api.github.com/repos/Emurasoft/emurasoft.github.io/contents${normalizedPath}`);
	if (!url.pathname.startsWith('/repos/Emurasoft/emurasoft.github.io/contents/')) {
		throw new Error(`invalid path: ${path}`);
	}

	return url.toString();
};

export const transformPageURL = (html_url: string): string => {
	const url = new URL(html_url);
	const prefix = '/Emurasoft/emurasoft.github.io/blob/main/';
	if (!url.pathname.startsWith(prefix)) {
		return html_url;
	}
	let path = url.pathname.slice(prefix.length);
	path = path.replace(/index\.md$/, '');
	path = path.replace(/\.md$/, '.html');
	return `https://help.emeditor.com/${path}`;
};

export const getItemPath = (url: string): string => {
	try {
		return new URL(url).pathname.replace(/\.html$/, '.md');
	} catch {
		const path = url.startsWith('/') ? url : `/${url}`;
		return path.replace(/\.html$/, '.md');
	}
};
