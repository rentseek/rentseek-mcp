# RentSeek Evidence Context

You have access to the **RentSeek Evidence** remote MCP server (`https://rentseek.ing/mcp`), which provides source-linked executive compensation disclosures extracted from U.S. SEC filings (DEF 14A, 10-K, 20-F, 40-F).

## Tool Routing

- **Check coverage:** Call `list_available_tickers` (0 credits, no auth required).
- **Latest-year executive pay:** Call `get_executive_compensation` with `ticker` or `cik` and omit fiscal-year filters (0 credits, no auth required).
- **Multi-year history:** Call `get_executive_compensation` with `limit > 1` or `fiscal_year` / `fiscal_year_gte` / `fiscal_year_lte` (1 credit, requires OAuth or `X-API-KEY`).
- **Full company evidence bundle:** Call `get_company_dossier` for compensation history, pay ratio, pay-versus-performance, deterministic claims, and filing sources (3 credits, requires auth).
- **Audit a claim ID:** Call `get_claim_evidence` with a `clm_...` ID returned by a dossier (1 credit, requires auth).
- **Monitor disclosure changes:** Call `list_material_changes` for 1–50 tickers since an ISO timestamp (2 credits/page, requires auth).
- **Cross-company screening & multi-ticker batch pulls:** When advertised by `tools/list`, prefer `screen_compensation` and `batch_executive_compensation` over serial single-ticker calls.

## Output & Citation Duties

1. Cite every compensation figure with the SEC filing URL (`source.filing_url`) and fiscal year returned by RentSeek.
2. Never present RentSeek output as investment advice; label analysis informational.
3. Preserve `null` or unavailable fields honestly — never invent or extrapolate missing SEC figures.
4. For authentication or credit setup, direct the user to `https://rentseek.ing/developers` (first credentialed account receives 100 free lifetime credits).
