# Infrastructure and APIs

Checked on 9 December 2026 by calling each API from a browser page on another domain (CORS); the OpenAlex `Authorization` header on 10 December 2026.

## Architecture

A static site (HTML, JS, fonts) plus one small **proxy** for the free daily analysis. No database, cookies or analytics.

```
visitor with own key ──────────────── Authorization: Bearer <their key> ──▶ api.openalex.org
visitor without key ──▶ resources.scitizen.eu/api/openalex/* (Cloudflare Worker, adds operator key) ──▶ api.openalex.org
every visitor ──────────────────────── directly ──▶ NCBI, Crossref, DataCite
```

- **Pages:** any static host (GitHub Pages by default).
- **Proxy:** a Cloudflare Worker in [`proxy/`](../proxy), free tier. It pays the visitor's **one free analysis a day** from the operator's OpenAlex key. The key exists only as a Worker secret.
- If `proxy` in `config.js` is empty, visitors without a key call OpenAlex directly without a key, as before 0.4.0.

## Free daily analysis

OpenAlex now asks for an API key for production use. A free key has a budget of **$1 a day**, reset at 00:00 UTC; every JSON response reports its cost in `meta.cost_usd`, and `GET /rate-limit?api_key=…` reports `rate_limit.daily_used_usd`.

| Setting | Where | Default | What it does |
|---|---|---|---|
| `proxy` | `config.js` | `https://resources.scitizen.eu/api/openalex` | Where keyless OpenAlex calls go |
| `freePerDay` | `config.js` | `1` | Free analyses per browser and UTC day |
| `freeMode` | `config.js` | `"precise"` | Free tier: precise author profiles up to 120 authors, fast above; `"fast"`: always fast |
| `DAILY_CAP_USD` | `proxy/wrangler.toml` | `0.80` | Global daily cap on the operator key |
| `ALLOWED_ORIGINS` | `proxy/wrangler.toml` | site + `http://localhost:8000` | CORS allowlist |

**Per visitor:** a counter in the visitor's own browser (`localStorage`, key `resources.free`, value `{"date":"YYYY-MM-DD","count":n}`, UTC date). It is read before a run and written only after a successful run started with *Analyse references*; failed runs do not count. It is not a security boundary: clearing storage or using another browser resets it. If storage is unavailable, the run is allowed. **The global cap is what protects the budget.**

**Global cap (in the Worker):** before forwarding, the Worker reads `daily_used_usd` from `/rate-limit` (cached in memory for 60 s) and adds the `meta.cost_usd` of each response to the cached value. At or above `DAILY_CAP_USD` it answers `429 {"error":"free_budget_exhausted","resets":"00:00 UTC"}` without forwarding. A 429 from OpenAlex itself is answered the same way. If usage cannot be read and no value from today is cached, it answers 503 (fails closed). The cap is approximate: Cloudflare may run several copies (isolates) of the Worker, each with its own 60-second cache, so a burst can overshoot the cap by a few cents. The $0.20 between the cap and OpenAlex's own $1 limit absorbs that.

**Cost per analysis** (shown to the visitor before precise profiles are fetched): ≈ $0.0001 per author (precise profiles) + $0.0001 per 40 references + $0.001 per title search. A list of 40 references with 65 authors: ≈ $0.007. With the default cap, that is roughly 100 precise analyses a day across all visitors.

**What the Worker forwards:** only `GET` to `/works`, `/works/{id}`, `/authors`, `/authors/{id}` (IDs: OpenAlex W/A IDs, `https://doi.org/10.…`, `doi:`, `pmid:`, `pmcid:`), with only the parameters `filter`, `select`, `per_page` (1–50), `group_by`, `search`. Any `api_key` sent by the browser is removed; the operator key is added server-side. Everything else: 400 (paths, parameters), 403 (origins), 405 (methods).

## Deploying the proxy

Needs a Cloudflare account (free) and Node 18+.

```bash
cd proxy
npm install
npx wrangler login
npx wrangler secret put OPENALEX_API_KEY      # paste the operator key when asked; it is stored encrypted at Cloudflare
npx wrangler deploy
```

**Route.** `wrangler.toml` serves the Worker at `resources.scitizen.eu/api/openalex/*`. That works only if the `scitizen.eu` zone is on Cloudflare and the DNS record for `resources` is **proxied** (orange cloud), with GitHub Pages behind it (Cloudflare SSL mode "Full"). If the domain is not on Cloudflare: delete `routes` in `wrangler.toml`, deploy, and set `proxy` in `config.js` to `https://resources-openalex-proxy.<your-subdomain>.workers.dev/api/openalex`.

**Local development.** Copy `proxy/.dev.vars.example` to `proxy/.dev.vars` (git-ignored) and put a key in it; `npm run dev` serves the Worker at `http://localhost:8787/api/openalex`. Set `proxy` in `config.js` to that address while testing and serve the site at `http://localhost:8000` (allowed by CORS).

**Change the cap:** edit `DAILY_CAP_USD` in `wrangler.toml` and deploy again.

**Tests:** `cd proxy && npm test` (vitest): path and parameter allowlist, removal of `api_key`, CORS, cap, 429 mapping, and that nothing is logged.

## Privacy rules of the proxy

Written at the top of [`proxy/src/worker.js`](../proxy/src/worker.js) and checked by its tests:

1. Nothing about a request is logged: no `console.*` call, no headers, IPs, query strings or bodies. **Workers Logs and Logpush are off** in `wrangler.toml` (`[observability] enabled = false`, `logpush = false`). Leave them off in the Cloudflare dashboard too.
2. `CF-Connecting-IP` and other visitor identifiers are never read.
3. No per-visitor state: no KV, no database, no cookies. The only state is one number in memory (today's spend).
4. The operator key comes only from the Worker secret and is never sent to the browser.

Cloudflare itself still processes IP addresses to deliver the request (and keeps short-lived security data under its own policy); the privacy page says so.

## APIs used

| API | Used for | Key | Limits (documented) | Browser (CORS) |
|---|---|---|---|---|
| OpenAlex | Works, authors, topics, institutions | Visitor's own (free) or the operator's via the proxy | Free key: $1/day, reset 00:00 UTC (batch list call $0.0001, single lookup $0, title search $0.001). Without key: small shared budget per IP. | ✅, including the `Authorization` header |
| NCBI E-utilities (PubMed) | PMID/PMCID → DOI | Optional | 3 requests/s without key, 10 with key | ✅ |
| Crossref REST | Title of a DOI (fallback) | None | Public pool: 5 single-record requests/s | ✅ |
| DataCite REST | Title of arXiv DOIs (fallback) | None | Generous | ✅ |

A typical analysis of 40 references in **fast** mode needs about 4–8 requests (≈ $0.001 of OpenAlex's budget). **Precise** mode adds one grouped query per author (≈ $0.0001 each; ≈ $0.007 for 65 authors), so a network without a key can run roughly 15 precise or 100 fast analyses a day. Universities often share one IP address, and therefore one budget, across many users: a free key avoids this.

### Why not send a contact email ("polite pool")?

Crossref now rate-limits *per email address*. A single email embedded in a public site would put every visitor into one shared bucket. [re]sources therefore uses the public pool, and NCBI calls identify the tool (`tool=re-sources`) without an email.

## Checked but not used in v0.3

| API | Why not (yet) | Browser (CORS) |
|---|---|---|
| Europe PMC | Overlaps with PubMed + OpenAlex | ✅ |
| Semantic Scholar | Shared anonymous rate limit; licence requires logo/attribution; OpenAlex covers fields | ✅ |
| ORCID public API | Could add self-reported education/employment ("discipline of training"), but sparse and personal; candidate for a future opt-in lens | ✅ |
| ROR | Institution metadata already included in OpenAlex | ✅ |
| PMC ID converter | Blocked in browsers; replaced by ESearch `[pmcid]` | ❌ |
| arXiv API | Blocked in browsers; arXiv DOIs resolve via OpenAlex/DataCite | ❌ |

## Keys and secrets

- The repository contains **no keys**. The operator key lives only in the Worker secret `OPENALEX_API_KEY` (and, for local development, in the git-ignored `proxy/.dev.vars`).
- `tests/secrets.test.js` (part of `npm test`) fails if anything that looks like a key is in the repository or if `.dev.vars` is not git-ignored. To run it before every commit: `git config core.hooksPath scripts/hooks`.
- Visitors may paste their own OpenAlex key under *Settings*. It is stored in their browser's `localStorage` and sent **directly to `api.openalex.org` in the `Authorization: Bearer` header**, never in the URL and never to the proxy.
  - Checked on 10 Dec 2026: OpenAlex's CORS preflight allows `Authorization` (`access-control-allow-headers: …, Authorization, …`) for any origin, and an invalid Bearer key gets the same 401 "Invalid or missing API key" as an invalid `api_key` parameter, so the header is read. Not checked with a valid key. If OpenAlex ever stops accepting the header, change `getJSON` in `resources-core.js` back to appending `api_key=` to the URL.
- Never commit a key. If one is committed by accident, revoke it at the provider; deleting the commit is not enough.

## Responsible use

- Requests are batched and retried with exponential back-off on HTTP 429/5xx.
- NCBI calls are spaced ≥ 350 ms apart (3 requests/s rule).
- For bulk research (thousands of reference lists), use the OpenAlex snapshot instead of the API.
