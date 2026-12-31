import { locatePage } from './paths';

const TITLE_SUFFIX_PATTERN = /\s+[–—]\s+EmEditor\s+\S+$/;
const HEADING_PATTERN = /^#\s+(.+)$/m;
const HEADING_ANCHOR_PATTERN = /\[¶\]\([^)]*\)/g;
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;
const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+|[\p{Script=Hangul}]+/gu;

// The product name is on every page, so it says nothing about which page matches.
const STOP_WORDS = new Set([
	...['a', 'an', 'and', 'are', 'as', 'at', 'by', 'can', 'do', 'does', 'for', 'from', 'how', 'i', 'in', 'is', 'it'],
	...['of', 'on', 'or', 'the', 'to', 'up', 'using', 'what', 'when', 'where', 'which', 'with', 'you', 'emeditor'],
]);

// The kind of page that ends an English title. "Close All" should equal "Close All command".
const PAGE_KIND_PATTERN = /\s+(?:command|page|dialog box|plug-in)$/i;

// How much the title can raise the score. Sibling pages differ by a word or two and by a few
// hundredths of score, so a title that is the query needs more than its extra share of terms.
const PARTIAL_TITLE_WEIGHT = 1;
const EXACT_TITLE_WEIGHT = 2;

// Low enough that a help page wins when both sites match about equally, and high enough that a page
// of emeditor.com whose title is the query wins over help pages that match a part of it.
const SITE_SCORE_WEIGHT = 0.75;

/**
 * Languages of the help pages that can answer the query, judged by its script.
 * Han characters without kana or Hangul can be Japanese or either Chinese.
 */
export const queryLanguages = (query: string): readonly string[] => {
	if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(query)) {
		return ['ja'];
	}
	if (/\p{Script=Hangul}/u.test(query)) {
		return ['ko'];
	}
	if (/\p{Script=Han}/u.test(query)) {
		return ['ja', 'zh-cn', 'zh-tw'];
	}

	return ['en'];
};

/** Language of a page. emeditor.com has its Japanese pages in the folder `jp`, not `ja`. */
export const pathLanguage = (path: string): string | null => {
	const { language } = locatePage(path);
	if (language === 'jp') {
		return 'ja';
	}

	return language;
};

/** Factor for the score of a page that puts help pages before similar pages of emeditor.com. */
export const sourceWeight = (path: string): number => {
	if (locatePage(path).source === 'emeditor-site') {
		return SITE_SCORE_WEIGHT;
	}

	return 1;
};

/** Remove the site name that every HTML title ends with. */
export const cleanTitle = (title: string): string => title.trim().replace(TITLE_SUFFIX_PATTERN, '');

/** The level-one heading of a chunk, or null when the chunk starts below it. */
export const headingTitle = (text: string): string | null => {
	const heading = HEADING_PATTERN.exec(text)?.[1];
	if (heading === undefined) {
		return null;
	}

	return heading.replace(HEADING_ANCHOR_PATTERN, '').replace(/\\/g, '').trim();
};

// "servers" and "server" are the same word for a title match.
const singular = (word: string): string => {
	if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
		return word.slice(0, -1);
	}

	return word;
};

// Japanese and Chinese have no spaces and Korean attaches particles, so compare pairs of characters.
const characterPairs = (run: string): string[] => {
	const characters = Array.from(run);
	if (characters.length === 1) {
		return characters;
	}

	return characters.slice(1).map((character, index) => `${characters[index] ?? ''}${character}`);
};

const toTerms = (text: string): Set<string> => {
	const normalized = text.normalize('NFKC').toLowerCase();
	const pairs = (normalized.match(CJK_PATTERN) ?? []).flatMap(characterPairs);
	const words = (normalized.replace(CJK_PATTERN, ' ').match(WORD_PATTERN) ?? [])
		.filter((word) => !STOP_WORDS.has(word))
		.map(singular);

	return new Set([...words, ...pairs]);
};

/** Share of terms that the query and the title have in common, from 0 to 1 (Dice coefficient). */
export const titleSimilarity = (query: string, title: string): number => {
	const queryTerms = toTerms(query);
	const titleTerms = toTerms(title.replace(PAGE_KIND_PATTERN, ''));
	if (queryTerms.size === 0 || titleTerms.size === 0) {
		return 0;
	}

	return (2 * queryTerms.intersection(titleTerms).size) / (queryTerms.size + titleTerms.size);
};

/** Factor for the retrieval score of a page. A factor works for both cosine and rank fusion scores. */
export const titleBoost = (query: string, title: string): number => {
	const similarity = titleSimilarity(query, title);
	if (similarity === 1) {
		return 1 + EXACT_TITLE_WEIGHT;
	}

	return 1 + PARTIAL_TITLE_WEIGHT * similarity;
};
