# Search index

The `search` tool queries the Cloudflare AI Search instance `emeditor-search` (namespace `default`). The instance has built-in storage and no data source: nothing crawls the sites, and it holds only the files that two other repositories upload. A deploy of this Worker does not change it.

| Folder           | Pages                                                                                 | Uploaded by                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `help-pages/`    | Every page of help.emeditor.com                                                       | `bun run sync:search` in [emurasoft.github.io](https://github.com/Emurasoft/emurasoft.github.io), after a release tag is deployed |
| `emeditor-site/` | FAQ and feature pages of emeditor.com, without the version history and without German | `bun run sync:search` in `emeditor-site-new`, after every deploy of `main`                                                        |

Each script uploads only the pages whose content changed and deletes the ones that are gone. It never changes the folder of the other. The section "AI Search index" in `docs/deployment.md` of each repository has the details.

## Items

An item's key is its page path without the leading slash, such as `help-pages/en/cmd/csv/combine_lines.md` or `emeditor-site/jp/faq.md`. The language folders are those of the site, so Japanese is `ja` in one and `jp` in the other.

| Metadata       | Use                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`        | Heading of the page. The Worker ranks by it and shows it in the results                                                                                     |
| `content_hash` | Tells the scripts which pages changed                                                                                                                       |
| `page_path`    | Full path of an emeditor.com page. A key can have 128 characters at most, so the scripts shorten longer ones. The Worker uses this field when it is present |

## Settings

A change to the embedding model, the chunk size, the tokenizer, the search method, or the metadata fields indexes and bills every page again.

| Setting                          | Value                                       | Reason                                                                     |
| -------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| Embedding model                  | `@cf/qwen/qwen3-embedding-0.6b`             |                                                                            |
| Chunk size and overlap           | 1024 and 10                                 |                                                                            |
| Vector search and keyword search | Both on, fusion `rrf`                       | Vector search alone does not find exact names such as `EEID_CLOSE_DESKTOP` |
| Keyword tokenizer                | `trigram`                                   | `porter` cannot split Japanese and Chinese                                 |
| Keyword match mode               | `or`                                        | With `and`, a question must have every word on the page                    |
| Match threshold                  | 0.4                                         |                                                                            |
| Custom metadata                  | `title`, `content_hash`, `page_path` (text) | See the table above                                                        |

Do not pause the instance. A paused instance refuses uploads, and the scripts fail.

## Ranking

One query searches both folders, so the scores are comparable. The Worker raises the score of a page whose title matches the query, and then multiplies the score of an emeditor.com page by `SITE_SCORE_WEIGHT` in `src/ranking.ts`. After a change to it, run `bun run check:search`: its cases cover both sites.

## When a page is missing from the results

1. Run `bun run check:search` to see whether only some pages are missing.
2. Look at the last run of the deploy workflow in the repository that uploads the page. The upload is its last step, and a failure there does not undo the deploy. The next run completes it.
3. Run `bun run sync:search --dry-run` in that repository, with a build of the deployed version. It lists the pages that differ from the index and changes nothing.
4. Read the state of the index: `bun wrangler ai-search get emeditor-search` and `bun wrangler ai-search stats emeditor-search`. Pages that failed to index are uploaded again by the next run.
