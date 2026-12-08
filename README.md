# RentSeek Evidence MCP & Agent Plugin

Official remote MCP configuration, zero-dependency `stdio` bridge (`rentseek-mcp`), and portable Agent Skill for **[RentSeek Evidence](https://rentseek.ing/developers)** — source-linked executive compensation data from U.S. SEC filings.

- **Remote Streamable HTTP MCP:** `https://rentseek.ing/mcp` (OAuth 2.1 + DCR or `X-API-KEY`; free latest-FY access, metered history/dossiers/monitoring)
- **Public Free No-Auth MCP:** `https://rentseek.ing/mcp/public-facts` (latest-FY compensation & ticker catalog only)
- **Official MCP Registry:** `ing.rentseek/evidence`
- **Docs:** https://rentseek.ing/api/mcp.md

## Quick Install by Client

### Claude Code (Plugin or Native Streamable HTTP)

Install as a Claude Code plugin (once published to the companion repository or Claude Directory):

```bash
/plugin install rentseek-evidence --marketplace rentseek/rentseek-mcp
```

Or add the remote Streamable HTTP MCP server directly:

```bash
claude mcp add --transport http rentseek https://rentseek.ing/mcp
```

With an API key:

```bash
claude mcp add --transport http rentseek https://rentseek.ing/mcp \
  --header "X-API-KEY: $RENTSEEK_API_KEY"
```

### Claude.ai (Custom Connector)

Open **Settings → Connectors → Add custom connector** and enter:

```text
https://rentseek.ing/mcp
```

### Gemini CLI Extension

```bash
gemini extensions install https://github.com/rentseek/rentseek-mcp
```

### Antigravity / Cursor / Agent Plugins 1.0.0

Add the remote Streamable HTTP endpoint to your client's MCP config:

```json
{
  "mcpServers": {
    "rentseek": {
      "type": "streamable-http",
      "url": "https://rentseek.ing/mcp"
    }
  }
}
```

### Stdio-Only MCP Clients (`npx`)

For hosts that only speak local `stdio` transport:

```json
{
  "mcpServers": {
    "rentseek": {
      "command": "npx",
      "args": ["-y", "rentseek-mcp"],
      "env": {
        "RENTSEEK_API_KEY": "rsk_live_..."
      }
    }
  }
}
```

Pass `--public-facts` to target `https://rentseek.ing/mcp/public-facts` without credentials.

## Disclaimer & Privacy

RentSeek Evidence supplies informational SEC filing data and is not investment advice.

- [Privacy Policy](https://rentseek.ing/privacy)
- [Terms of Service](https://rentseek.ing/terms)
- [Developer Documentation](https://rentseek.ing/developers)
