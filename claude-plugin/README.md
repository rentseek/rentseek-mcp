<p align="center">
  <img src=".claude-plugin/icon.png" alt="RentSeek Evidence" width="96" height="96" />
</p>

# RentSeek Evidence (Claude Plugin)

Source-linked executive compensation data from U.S. SEC filings (DEF 14A, 10-K, 20-F, 40-F) via RentSeek's hosted Streamable HTTP MCP server (`https://rentseek.ing/mcp`).

## Installation

Install in Claude Code:

```bash
/plugin install rentseek-evidence --marketplace rentseek/rentseek-mcp
```

Or connect directly to the remote MCP endpoint in Claude Code or Claude.ai:

```bash
claude mcp add --transport http rentseek https://rentseek.ing/mcp
```

## Authentication

- **No sign-in required:** `list_available_tickers` and latest fiscal year `get_executive_compensation` work immediately (0 credits).
- **OAuth 2.1 (Dynamic Client Registration):** Historical compensation, company dossiers, claim evidence, screening, batch pulls, and material-change monitoring authenticate interactively via RentSeek OAuth (`https://rentseek.ing`). First-time accounts receive 100 free credits at https://rentseek.ing/developers.

## Disclaimer & Privacy

RentSeek Evidence supplies informational SEC filing data and is not investment advice.

- [Privacy Policy](https://rentseek.ing/privacy)
- [Terms of Service](https://rentseek.ing/terms)
- [Developer Documentation](https://rentseek.ing/developers)
