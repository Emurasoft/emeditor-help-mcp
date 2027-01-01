# EmEditor Help Pages MCP server

The EmEditor Help Pages MCP server (MCP server name `emeditor-help-mcp`) provides access to the EmEditor help pages at `https://help.emeditor.com` and to the FAQ and feature pages at `https://www.emeditor.com`. It has tools for searching for pages and for reading one or more pages at once. Help pages come first in the search results when both sites match.

When you use this MCP server with your AI app, the AI is able to answer EmEditor-related questions more accurately than an internet-wide search tool.

## Adding this MCP server

The MCP server is hosted at `https://help.emeditor.com/mcp`. It does not require authenticating to connect. Follow the instructions below to use this MCP server in your AI app.

### EmEditor Chat with AI

- [Chat with AI](https://help.emeditor.com/en/howto/plugin/plugin_chat_with_ai.html) comes with the EmEditor help pages MCP connector built in! You only need to enable the connector to start using it.

1. Open Chat with AI in EmEditor. If Chat with AI is not installed, [see these instructions](https://help.emeditor.com/en/howto/plugin/plugin_chat_with_ai.html).
2. In Chat with AI, go to **⚙️ (top of sidebar) > Settings**. Go to the **MCP Connectors** page.
3. Enable **EmEditor Help Pages**. The connector will be available in new chats.

### Claude

1. Open Claude, then go to **Plugins**.
2. Click **Add** > **Add marketplace** and select **Add from a repository**.
3. Enter `Emurasoft/claude-plugin`. Optionally select **Sync automatically**. Click **Sync**.
4. Go back to the **Plugins** list. Click on **EmEditor Help Pages** and click **Finish Setup**. Click **Add** on the **help** connector. Confirm with the default connector settings. Click **Connect** on the **help** connector then click **Done**.

The plugin loads in Claude Code as `emeditor-help-pages@synced` the next time you start a session signed in to the same account.

### Claude Code

1. In your terminal, add the marketplace: `claude plugin marketplace add Emurasoft/claude-plugin`.
2. Install the plugin: `claude plugin install emeditor-help-pages@emurasoft`.
3. Start a new session, or run `/reload-plugins`, and check that the `help` server is connected with `/mcp`.

### ChatGPT

1. Go to **Settings** > **Security and login**.
2. Enable **Developer mode**.
3. Close **Settings** and go to the **Plugins** page.
4. Click **+**, and click **Create app**.
5. Click **Create MCP App**.
6. In **New Plugin**, set these fields and then click **Create**.

- **Name**: `EmEditor Help Pages`
- **Connection**: `https://help.emeditor.com/mcp`
- **Authentication**: **No Auth**
- Acknowledge the disclaimer at the bottom.

### Other apps

- For apps that are not listed above, find instructions on how to add an MCP server. When prompted, use the following connection details:
  - Name: `EmEditor Help Pages`
  - Server URL: `https://help.emeditor.com/mcp`
  - Authentication type: No authentication
  - Transport protocol: Streamable HTTP

## Using the MCP server in a chat app

Once the MCP connector is enabled for your app, try asking an EmEditor-related question, for example:

> What is Chat with AI for EmEditor?

While generating a response, the app may show a message indicating that the AI is using the EmEditor Help Pages connector to retrieve information. The response should include accurate, up-to-date information on the topic, sourced directly from the help pages and the EmEditor website.

## Development

- Requires Bun.
- See [CLAUDE.md](CLAUDE.md) for project structure and build instructions
