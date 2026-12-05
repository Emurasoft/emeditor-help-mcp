# EmEditor Help Pages

Claude Code plugin that searches and reads the EmEditor help pages hosted at https://help.emeditor.com.

## Installation

1. Add the marketplace: `claude plugin marketplace add Emurasoft/emeditor-help-mcp`
2. Install the plugin: `claude plugin install emeditor-help-pages@emurasoft`
3. Start a new session, or run `/reload-plugins`, and check that the `help` server is connected with `/mcp`.

If you already added the MCP server manually with `claude mcp add`, remove that entry first with `claude mcp remove emeditor-help-pages`. The plugin registers the same endpoint under different tool names, so otherwise you run two copies of the same server.

## Tools

- `mcp__plugin_emeditor-help-pages_help__search`: Search the EmEditor help pages and return matching page paths with snippets.
- `mcp__plugin_emeditor-help-pages_help__read_page`: Read an EmEditor help page as Markdown.

No authentication is required.

## Learn more

See the [repository README](https://github.com/Emurasoft/emeditor-help-mcp#readme) for instructions for other apps and for development.

## License

MIT. See [LICENSE.md](https://github.com/Emurasoft/emeditor-help-mcp/blob/main/LICENSE.md).
