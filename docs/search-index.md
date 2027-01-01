# Search index

The `search` tool queries the Cloudflare AI Search instance `emeditor-search` (namespace `default`). The instance has built-in storage and no data source: nothing crawls the sites, and it holds only the files that two other repositories upload. A deploy of this Worker does not change it.

| Folder           | Pages                                                                                                                | Uploaded by                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `help-pages/`    | Pages of help.emeditor.com, without the pages that only repeat others                                                | `bun run sync:search` in [emurasoft.github.io](https://github.com/Emurasoft/emurasoft.github.io), after a release tag is deployed |
| `emeditor-site/` | FAQ and feature pages of emeditor.com, without the version history, the pages that only list other pages, and German | `bun run sync:search` in `emeditor-site-new`, after every deploy of `main`                                                        |

Each script uploads only the pages whose content changed and deletes the ones that are gone. It never changes the folder of the other. The section "AI Search index" in `docs/deployment.md` of each repository has the details.

Both scripts leave out the pages that only list links, such as the command categories and the sections of the feature list. These hold the words of every page they link to, so they took the place of the page that has the answer. The help script also leaves out the old feature announcements, the glossary entries that only refer to another entry, the list of command IDs, and the list of toolbar buttons. `read_pages` can still read all of these, because it reads the site and not the index.

## Items

An item's key is its page path without the leading slash, such as `help-pages/en/cmd/csv/combine_lines.md` or `emeditor-site/jp/faq/csv-faq/how-can-i-disable-csv-detection.md`. The language folders are those of the site, so Japanese is `ja` in one and `jp` in the other.

| Metadata       | Use                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`        | Heading of the page. The Worker ranks by it and shows it in the results                                                                                     |
| `content_hash` | Tells the scripts which pages changed                                                                                                                       |
| `page_path`    | Full path of an emeditor.com page. A key can have 128 characters at most, so the scripts shorten longer ones. The Worker uses this field when it is present |

## Settings

A change to the embedding model, the chunk size, the tokenizer, the search method, or the metadata fields indexes and bills every page again.

| Setting                          | Value                                       | Reason                                                                                                                                          |
| -------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Embedding model                  | `@cf/qwen/qwen3-embedding-0.6b`             |                                                                                                                                                 |
| Chunk size and overlap           | 1024 and 10                                 |                                                                                                                                                 |
| Vector search and keyword search | Both on, fusion `rrf`                       | Vector search alone does not find exact names such as `EEID_CLOSE_DESKTOP`. The fusion only chooses the 50 chunks; the Worker scores them again |
| Keyword tokenizer                | `trigram`                                   | `porter` cannot split Japanese and Chinese                                                                                                      |
| Keyword match mode               | `or`                                        | With `and`, a question must have every word on the page                                                                                         |
| Match threshold                  | 0.4                                         |                                                                                                                                                 |
| Custom metadata                  | `title`, `content_hash`, `page_path` (text) | See the table above                                                                                                                             |

Do not pause the instance. A paused instance refuses uploads, and the scripts fail.

## Ranking

A search returns 50 chunks at most. In one search of the whole index, more than half of them were translations that the Worker had to drop, and the pages of one site pushed out those of the other. The Worker therefore searches each site on its own, with a filter on the `folder` of the query's language.

1. `fuseRanks` ranks the chunks of both searches together by their vector score and by their keyword score, and adds `1 / (20 + rank)` for each. These two scores do not depend on the filter. The `score` that AI Search returns does, because it is relative to the best chunk of its own search.
2. The score of a page whose title matches the query is raised.
3. The score of an emeditor.com page is multiplied by `SITE_SCORE_WEIGHT`.

The values in `src/ranking.ts` were chosen in January 2027 with 90 graded queries:

- **Rank constant, 20.** With the usual 60, a chunk that both methods rank 30th beats the best chunk of one method. Values from 10 to 40 gave about the same results.
- **Site weight, 0.85.** At 0.75, the feature page about a topic was often below plug-in messages and structures for the same topic. From 0.95, pages of emeditor.com come before help pages that answer equally well.

After a change to either value, run `bun run check:search`. Its cases cover both sites, and some of them fail when the site weight is too low or too high.

## When a page is missing from the results

1. Run `bun run check:search` to see whether only some pages are missing.
2. Check that the page is not one of those that `scripts/lib/search-sync.ts` in the repository that uploads it leaves out.
3. Look at the last run of the deploy workflow in the repository that uploads the page. The upload is its last step, and a failure there does not undo the deploy. The next run completes it.
4. Run `bun run sync:search --dry-run` in that repository, with a build of the deployed version. It lists the pages that differ from the index and changes nothing.
5. Read the state of the index: `bun wrangler ai-search get emeditor-search` and `bun wrangler ai-search stats emeditor-search`. Pages that failed to index are uploaded again by the next run.
