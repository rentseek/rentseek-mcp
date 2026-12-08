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
   - Call `list_available_tickers` (0 credits, no auth) before assuming a symbol is tracked.
2. **Start with the narrowest tool that answers the question.**
   - Single-company latest fiscal year: `get_executive_compensation` with `ticker` or `cik` and no fiscal-year filters (0 credits, works anonymously).
   - Single-company multi-year history: `get_executive_compensation` with `limit` or `fiscal_year`/`fiscal_year_gte`/`fiscal_year_lte` (1 credit, requires OAuth or `X-API-KEY`).
   - Company pay ratio, pay-versus-performance, or claim provenance: `get_company_dossier` (3 credits, requires auth). Use `format: "compact"` and `fields` projection when only a subset is needed.
   - Verify or cite a specific claim ID (`clm_...`): `get_claim_evidence` (1 credit, requires auth).
   - Monitor compensation changes across 1–50 tickers since a date: `list_material_changes` (2 credits/page, requires auth).
   - Cross-company screening or multi-ticker batch retrieval (when advertised in `tools/list`): use `screen_compensation` or `batch_executive_compensation` instead of looping single-ticker calls.
3. **Handle authentication and credit responses cleanly.**
   - Never send both OAuth Bearer and `X-API-KEY` headers in the same request.
   - If an authenticated tool fails because no credential is attached, guide the user to complete OAuth sign-in or generate an `rsk_live_...` key at `https://rentseek.ing/developers` (first credentialed account includes 100 lifetime credits).
   - If credits are exhausted, surface the returned upgrade/checkout information accurately without inventing prices or terms.

## Evidence & Citation Rules

- Always cite the exact fiscal year, reporting currency, and `source.filing_url` returned by the tool for every reported figure.
- Report `null` or withheld entries as unavailable; never backfill missing components with guesses or market estimates.
- State clearly that RentSeek Evidence provides informational SEC filing data and is not investment advice.
