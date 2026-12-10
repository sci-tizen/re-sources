/*
 * [re]sources OpenAlex proxy (Cloudflare Worker).
 *
 * Pays the free daily analysis of visitors without their own key from the operator's OpenAlex key.
 *
 * PRIVACY RULES. Keep them when you change this file; tests/worker.test.js checks the first two.
 *  1. Nothing about a request is logged: there is no console.* call in this file, and no request headers,
 *     IP addresses, query strings or bodies are written anywhere. Workers Logs and Logpush are off in wrangler.toml.
 *  2. CF-Connecting-IP, X-Forwarded-For and other visitor identifiers are never read.
 *  3. No per-visitor state: no KV, no database, no cookies. The only state is one number held in memory:
 *     how much of the operator key's daily budget is spent, refreshed from OpenAlex at most every 60 seconds.
 *  4. The operator key comes only from the Worker secret OPENALEX_API_KEY. It is added here, server-side,
 *     and never sent to the browser. A key sent by the visitor is removed.
 *
 * Only GET requests to /works, /works/{id}, /authors and /authors/{id}, with the query parameters the app
 * uses, are forwarded to https://api.openalex.org. Everything else is answered with 400 (or 403/405).
 */

const UPSTREAM = "https://api.openalex.org";
const PREFIX = "/api/openalex";
const PARAMS = new Set(["filter", "select", "per_page", "group_by", "search"]);
const DROPPED = new Set(["api_key"]);
const DEFAULT_ORIGINS = "https://resources.scitizen.eu,http://localhost:8000";
const CACHE_MS = 60_000;
const MAX_QUERY = 8000;

/** In-memory spend of today (per Worker isolate). No visitor data. */
const spend = {usd: null, at: 0, day: ""};
export function _resetSpend() { spend.usd = null; spend.at = 0; spend.day = ""; }

const utcDay = now => new Date(now).toISOString().slice(0, 10);

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers}});
}

/** CORS: only the configured origins. Same-origin requests (no Origin header) are allowed unless the browser marks them cross-site. */
function corsFor(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map(s => s.trim()).filter(Boolean);
  const origin = request.headers.get("Origin");
  if (origin) return allowed.includes(origin) ? {ok: true, headers: {"access-control-allow-origin": origin, "vary": "Origin"}} : {ok: false};
  const site = request.headers.get("Sec-Fetch-Site");
  return {ok: !site || site === "same-origin" || site === "none", headers: {"vary": "Origin"}};
}

/** Path allowlist. Returns the upstream path or null. */
export function allowedPath(pathname) {
  let p = pathname.startsWith(PREFIX + "/") ? pathname.slice(PREFIX.length) : pathname;
  if (/\.\.|%2e/i.test(p) || /[\s\\]/.test(p)) return null;
  if (p === "/works" || p === "/authors") return p;
  const m = p.match(/^\/(works|authors)\/(.+)$/);
  if (!m) return null;
  const id = m[2];
  const ok = m[1] === "works"
    ? /^W\d+$/i.test(id) || /^https:\/\/doi\.org\/10\.\d{4,9}\/\S+$/i.test(id) || /^doi:10\.\d{4,9}\/\S+$/i.test(id) || /^pmid:\d+$/i.test(id) || /^pmcid:(PMC)?\d+$/i.test(id) || /^https:\/\/openalex\.org\/W\d+$/i.test(id)
    : /^A\d+$/i.test(id) || /^https:\/\/openalex\.org\/A\d+$/i.test(id);
  return ok ? p : null;
}

/** Query allowlist. Returns sanitised URLSearchParams (without any api_key) or null. */
export function allowedQuery(search) {
  if (search.length > MAX_QUERY) return null;
  const inp = new URLSearchParams(search), out = new URLSearchParams(), seen = new Set();
  for (const [k, v] of inp) {
    if (DROPPED.has(k)) continue;
    if (!PARAMS.has(k) || seen.has(k)) return null;
    seen.add(k);
    if (k === "per_page" && !(/^\d{1,2}$/.test(v) && +v >= 1 && +v <= 50)) return null;
    if (k === "group_by" && !/^[a-z_.]{1,60}$/.test(v)) return null;
    if (k === "select" && !/^[a-z_.,]{1,400}$/.test(v)) return null;
    out.append(k, v);
  }
  return out;
}

/** The operator key's spend today in USD, or null if it cannot be read. */
async function spentToday(env, fetchImpl, now) {
  const day = utcDay(now);
  if (spend.usd !== null && spend.day === day && now - spend.at < CACHE_MS) return spend.usd;
  try {
    const r = await fetchImpl(`${UPSTREAM}/rate-limit?api_key=${encodeURIComponent(env.OPENALEX_API_KEY)}`);
    if (r.ok) {
      const v = Number((await r.json())?.rate_limit?.daily_used_usd);
      if (Number.isFinite(v)) { spend.usd = v; spend.at = now; spend.day = day; return v; }
    }
  } catch { /* fall through: nothing is logged */ }
  return spend.usd !== null && spend.day === day ? spend.usd : null;
}

const exhausted = cors => json(429, {error: "free_budget_exhausted", resets: "00:00 UTC"}, cors);

export async function handle(request, env, {fetch: fetchImpl = globalThis.fetch, now = Date.now()} = {}) {
  const cors = corsFor(request, env);
  if (!cors.ok) return json(403, {error: "origin_not_allowed"});
  if (request.method === "OPTIONS") {
    return new Response(null, {status: 204, headers: {...cors.headers, "access-control-allow-methods": "GET, OPTIONS", "access-control-max-age": "86400"}});
  }
  if (request.method !== "GET") return json(405, {error: "method_not_allowed"}, {...cors.headers, allow: "GET, OPTIONS"});

  const url = new URL(request.url);
  const path = allowedPath(url.pathname);
  if (!path) return json(400, {error: "path_not_allowed"}, cors.headers);
  const query = allowedQuery(url.search);
  if (!query) return json(400, {error: "parameter_not_allowed"}, cors.headers);
  if (!env.OPENALEX_API_KEY) return json(500, {error: "proxy_not_configured"}, cors.headers);

  const cap = Number.isFinite(parseFloat(env.DAILY_CAP_USD)) ? parseFloat(env.DAILY_CAP_USD) : 0.8;
  const used = await spentToday(env, fetchImpl, now);
  if (used === null) return json(503, {error: "budget_check_failed"}, cors.headers);
  if (used >= cap) return exhausted(cors.headers);

  query.set("api_key", env.OPENALEX_API_KEY);
  let upstream;
  try { upstream = await fetchImpl(`${UPSTREAM}${path}?${query}`, {headers: {accept: "application/json"}}); }
  catch { return json(502, {error: "upstream_unreachable"}, cors.headers); }
  if (upstream.status === 429) return exhausted(cors.headers);

  const body = await upstream.text();
  try {
    const cost = Number(JSON.parse(body)?.meta?.cost_usd);
    if (Number.isFinite(cost) && spend.usd !== null && spend.day === utcDay(now)) spend.usd += cost;
  } catch { /* not JSON: pass through unchanged */ }
  return new Response(body, {status: upstream.status, headers: {
    "content-type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...cors.headers,
  }});
}

export default {fetch: (request, env) => handle(request, env)};
