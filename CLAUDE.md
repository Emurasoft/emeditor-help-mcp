## Project overview

This project is a Cloudflare Worker-based MCP server that provides tools to search and read the EmEditor help pages at `https://help.emeditor.com` and the FAQ and feature pages at `https://www.emeditor.com`.

## Project structure

- `src/index.ts`: Contains server info
- `src/readPage.ts`: Contains the `read_page` tool
- `src/readPages.ts`: Contains the `read_pages` tool, which reads several pages with the functions of `src/readPage.ts`
- `src/search.ts`: Contains the `search` tool
- `src/paths.ts`: Page paths and the sites they belong to. Only this file knows the folders and URLs of the two sites
- `src/ranking.ts`: Title, language, and site rules that order the search results
- `scripts/check-search.ts`: Checks that known queries return their page on a running server
- `docs/search-index.md`: Settings of the AI Search instance, which repositories upload to it, and what to do when a page is missing from the results

## Development commands

- Run `bun tsc --noEmit` to validate TypeScript without emitting files.
- Run `bun run lint:fix` at the end of a task.
- Run `bun run dev` to start the local Cloudflare Worker.
- Run `bun run check:search [endpoint]` after a change to the search or its index. It takes about three minutes because of the rate limit.
- Run `bun wrangler types` to update types after wrangler is updated.

## Runtime and configuration

- This project runs as a Cloudflare Worker. Keep worker bindings and deployment settings in `wrangler.jsonc`.
- `read_page` and `read_pages` fetch Markdown from `https://help.emeditor.com/<lang>/<path>.md` or from the site of the language, such as `https://www.emeditor.com/<path>.md`, so reading documentation requires no authentication.
- A page path without a site folder, such as `/en/cmd/index.md`, is a help page. `read_page` and `read_pages` must keep accepting these paths, which older search results have.
- `read_pages` takes up to 10 paths and returns up to 64 KB of page text. A page that does not fit is left out whole, with an error that asks for another call. The first page that can be read is always returned.
- Guidance for models, such as the server instructions and the search results, names only `read_pages`. `read_page` stays for existing clients.
- The `AI_SEARCH`, `IP_RATE_LIMITER`, and `SEARCH_RATE_LIMITER` bindings are configured by Wrangler and should not be replaced with local hard-coded implementations.

## Project conventions

- Preserve strict TypeScript settings and validate external API responses before using them.
- Run `bun run lint:fix` after a task to ensure that the formatting is to project standards.

## CI

- `.github/workflows/lint.yml`: Ensures that the commit follows linting rules.
- `.github/workflows/deploy.yml`: Runs when a commit is pushed to the branch `production` to deploy the Cloudflare Worker.
