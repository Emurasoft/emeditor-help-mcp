# Search index

The `search` tool queries the Cloudflare AI Search instance `emeditor-help-search` (namespace `default`). The instance crawls `https://help.emeditor.com` on its own schedule, so its settings and its state are not part of this repository, and a deploy of the Worker does not change them. The instance can stop crawling without any error in the search tool: it keeps answering from the pages it has.

## Settings

Set these in the Cloudflare dashboard under **AI** > **AI Search** > **emeditor-help-search**. A change to the tokenizer, the search method, or the metadata schema indexes every page again.

| Setting                          | Value                                                     | Reason                                                                             |
| -------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Parse type                       | Sitemap, found through `robots.txt` (no specific sitemap) | `robots.txt` names `sitemap_index.xml`, which lists the five languages             |
| Content selector                 | Path `**`, selector `main`                                | Without it, the links of the sidebar are indexed as text of every page             |
| Vector search and keyword search | Both on, fusion `rrf`                                     | Vector search alone does not find exact names such as `EEID_CLOSE_DESKTOP`         |
| Keyword tokenizer                | `trigram`                                                 | `porter` cannot split Japanese and Chinese                                         |
| Keyword match mode               | `or`                                                      | With `and`, a question must have every word on the page                            |
| Custom metadata                  | `title` (text)                                            | Read from `og:title`. The Worker ranks by it, and uses the page heading without it |
| Sync interval                    | 24 hours, not paused                                      |                                                                                    |

The same settings as fields of the REST API (`PUT /accounts/<account>/ai-search/namespaces/default/instances/emeditor-help-search`). Read the instance first and keep its other `source_params`:

```json
{
	"paused": false,
	"index_method": { "vector": true, "keyword": true },
	"fusion_method": "rrf",
	"indexing_options": { "keyword_tokenizer": "trigram" },
	"retrieval_options": { "keyword_match_mode": "or" },
	"custom_metadata": [{ "field_name": "title", "data_type": "text" }],
	"source_params": {
		"web_crawler": {
			"parse_options": { "content_selector": [{ "path": "**", "selector": "main" }] }
		}
	}
}
```

## When a page is missing from the results

1. Run `bun run check:search`. If only new pages are missing, the crawl has stopped.
2. Read the state of the index: `bun wrangler ai-search get emeditor-help-search`, `bun wrangler ai-search stats emeditor-help-search`, and `bun wrangler ai-search jobs list emeditor-help-search`. `jobs logs emeditor-help-search <job-id>` has the reason of a failed job.
3. If the instance is paused, resume it. Then start a crawl with `bun wrangler ai-search jobs create emeditor-help-search`.
4. When the job is done, run `bun run check:search` again.
