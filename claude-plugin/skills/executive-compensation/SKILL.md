---
name: executive-compensation
description: >-
  Retrieve, verify, screen, and cite SEC-filing executive compensation data
  (named executive pay components, CEO pay ratios, pay-versus-performance
  dossiers, and disclosure changes) using the RentSeek Evidence MCP server.
---

# RentSeek Evidence: Executive Compensation Research

Use the `rentseek` MCP server (`https://rentseek.ing/mcp`) whenever the user asks about public-company CEO pay, named-executive compensation tables, pay ratios, pay-versus-performance, or executive-pay governance disclosures.

## Workflow

1. **Verify ticker availability when uncertain.**
   - Call `list_available_tickers` (0 credits, no authentication required) before assuming a symbol is tracked.
2. **Start with the narrowest tool that answers the question.**
   - Single-company latest fiscal year: `get_executive_compensation` with `ticker` or `cik` and no fiscal-year filters (0 credits, works without signing in).
   - Single-company multi-year history: `get_executive_compensation` with `limit` or `fiscal_year`/`fiscal_year_gte`/`fiscal_year_lte` (1 credit, requires RentSeek OAuth sign-in).
   - Company pay ratio, pay-versus-performance, or claim provenance: `get_company_dossier` (3 credits, requires OAuth sign-in). Use `format: "compact"` and `fields` projection when only a subset is needed.
   - Verify or cite a specific claim ID (`clm_...`): `get_claim_evidence` (1 credit, requires OAuth sign-in).
   - Monitor compensation changes across 1–50 tickers since a date: `list_material_changes` (2 credits/page, requires OAuth sign-in).
   - Cross-company screening or multi-ticker batch retrieval (when advertised in `tools/list`): use `screen_compensation` or `batch_executive_compensation` instead of looping single-ticker calls.
3. **Handle authentication and credits cleanly.**
   - Interactive Claude clients authenticate via RentSeek's OAuth 2.1 flow (Dynamic Client Registration).
   - First-time accounts receive 100 free lifetime credits at `https://rentseek.ing/developers`.
   - If credits are exhausted, surface the returned guidance accurately without inventing prices or terms.

## Evidence & Citation Rules

- Always cite the exact fiscal year, reporting currency, and `source.filing_url` returned by the tool for every reported figure.
- Report `null` or withheld entries as unavailable; never backfill missing components with guesses or market estimates.
- State clearly that RentSeek Evidence provides informational SEC filing data and is not investment advice.
