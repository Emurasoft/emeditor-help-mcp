import { describe, expect, test } from 'bun:test';
import {
	cleanTitle,
	fuseRanks,
	headingTitle,
	pathLanguage,
	queryLanguages,
	sourceWeight,
	titleBoost,
	titleSimilarity,
} from './ranking';

describe('queryLanguages', () => {
	test('reads the language from the script of the query', () => {
		expect(queryLanguages('merge cells')).toEqual(['en']);
		expect(queryLanguages('EmEditor MCP サーバー')).toEqual(['ja']);
		expect(queryLanguages('셀 병합')).toEqual(['ko']);
	});

	test('allows every language that is written with Han characters alone', () => {
		expect(queryLanguages('比較')).toEqual(['ja', 'zh-cn', 'zh-tw']);
	});
});

describe('pathLanguage', () => {
	test('returns the language folder of a page', () => {
		expect(pathLanguage('/help-pages/zh-cn/cmd/index.md')).toBe('zh-cn');
		expect(pathLanguage('/emeditor-site/ko/faq.md')).toBe('ko');
		expect(pathLanguage('/help-pages/index.md')).toBeNull();
	});

	test('names the Japanese folder of emeditor.com like that of the help pages', () => {
		expect(pathLanguage('/emeditor-site/jp/faq.md')).toBe('ja');
	});
});

describe('sourceWeight', () => {
	test('lowers only the pages of emeditor.com', () => {
		expect(sourceWeight('/help-pages/en/cmd/index.md')).toBe(1);
		expect(sourceWeight('/emeditor-site/en/faq.md')).toBeLessThan(1);
	});
});

describe('fuseRanks', () => {
	test('ranks the chunks of separate searches together, whatever score each search gave them', () => {
		const help = { id: 'help', score: 1, scoring_details: { vector_score: 0.5 } };
		const site = { id: 'site', score: 0.6, scoring_details: { vector_score: 0.7 } };

		const [first, second] = fuseRanks([help, site]);

		expect(first).toMatchObject({ id: 'help', score: 1 / 22 });
		expect(second).toMatchObject({ id: 'site', score: 1 / 21 });
	});

	test('adds the ranks of both methods', () => {
		const chunk = { score: 1, scoring_details: { vector_score: 0.5, keyword_score: 12 } };

		expect(fuseRanks([chunk])[0]?.score).toBeCloseTo(2 / 21);
	});

	test('puts the best chunk of one method before a chunk that both methods rank low', () => {
		const best = { id: 'best', score: 0, scoring_details: { keyword_score: 100 } };
		const others = Array.from({ length: 30 }, (_, index) => ({
			id: `other-${index}`,
			score: 0,
			scoring_details: { vector_score: 1 - index / 100, keyword_score: 50 - index },
		}));
		const fused = fuseRanks([best, ...others]);
		const scoreOf = (id: string): number => fused.find((chunk) => chunk.id === id)?.score ?? 0;

		expect(scoreOf('best')).toBeGreaterThan(scoreOf('other-29'));
	});
});

describe('cleanTitle', () => {
	test('removes the site name', () => {
		expect(cleanTitle('EmEditor MCP Servers – EmEditor Help')).toBe('EmEditor MCP Servers');
		expect(cleanTitle('AI Prompts command — EmEditor Help')).toBe('AI Prompts command');
		expect(cleanTitle('EmEditor MCP サーバー – EmEditor ヘルプ')).toBe('EmEditor MCP サーバー');
	});

	test('keeps other titles', () => {
		expect(cleanTitle('Set - Clear')).toBe('Set - Clear');
	});
});

describe('headingTitle', () => {
	test('returns the level-one heading without its anchor and escapes', () => {
		expect(headingTitle('nav\n# EE\\_GET\\_TEXTW[¶](#id1 "Link to this heading")\ntext')).toBe('EE_GET_TEXTW');
	});

	test('returns null for a chunk below the heading', () => {
		expect(headingTitle('## Summary\ntext')).toBeNull();
	});
});

describe('titleSimilarity', () => {
	test('is 1 for the same words, whatever the case, plural, and product name', () => {
		expect(titleSimilarity('emeditor mcp server', 'EmEditor MCP Servers')).toBe(1);
	});

	test('is 0 without common words', () => {
		expect(titleSimilarity('merge cells', 'Fast View page')).toBe(0);
		expect(titleSimilarity('EmEditor', 'EmEditor for Mac')).toBe(0);
	});

	test('is higher for the title that has fewer other words', () => {
		const query = 'Close All (Current Desktop Only)';
		const exact = titleSimilarity(query, 'Close All (Current Desktop Only) dialog');
		const longer = titleSimilarity(query, 'Save Workspace and Close All (Current Desktop Only) command');

		expect(exact).toBeGreaterThan(longer);
	});

	test('compares text without spaces', () => {
		const query = '巨大ファイルを開く';

		expect(titleSimilarity(query, '高速ビュー モードで巨大ファイルを開いて編集する')).toBeGreaterThan(0.4);
		expect(titleSimilarity(query, '行を結合')).toBeLessThan(0.2);
	});
});

describe('titleBoost', () => {
	test('does not change the score without common words', () => {
		expect(titleBoost('merge cells', 'Fast View page')).toBe(1);
	});

	test('lifts the exact title over a sibling that scores a little higher', () => {
		// Scores of the live index for this query.
		const query = 'Close All (Current Desktop Only)';
		const exact = 0.671 * titleBoost(query, 'Close All (Current Desktop Only) command');
		const sibling = 0.736 * titleBoost(query, 'Save and Close All (Current Desktop Only) command');

		expect(exact).toBeGreaterThan(sibling);
	});
});
