import {describe, it, expect, beforeEach, vi} from "vitest";
import {readFileSync} from "node:fs";
import {handle, allowedPath, allowedQuery, _resetSpend} from "../src/worker.js";

const SITE = "https://resources.scitizen.eu";
const BASE = SITE + "/api/openalex";
const KEY = "operator-test-key-000";
const env = {OPENALEX_API_KEY: KEY, DAILY_CAP_USD: "0.80", ALLOWED_ORIGINS: SITE + ",http://localhost:8000"};
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);

/** Fake OpenAlex: /rate-limit reports `used`, everything else returns a result with meta.cost_usd = cost. */
function upstream({used = 0.1, cost = 0.0001, status = 200} = {}) {
  const calls = [];
  const f = vi.fn(async url => {
    calls.push(String(url));
    if (String(url).includes("/rate-limit")) return new Response(JSON.stringify({rate_limit: {daily_used_usd: used}}), {status: 200});
    return new Response(JSON.stringify({meta: {cost_usd: cost}, results: []}), {status, headers: {"content-type": "application/json"}});
  });
  f.calls = calls;
  return f;
}
const req = (path, {origin = SITE, method = "GET", headers = {}} = {}) =>
  new Request(BASE + path, {method, headers: {...(origin ? {Origin: origin} : {}), ...headers}});

beforeEach(() => _resetSpend());

describe("path and parameter allowlist", () => {
  it("allows the four paths the app uses", () => {
    for (const p of ["/api/openalex/works", "/api/openalex/authors", "/api/openalex/works/W123", "/api/openalex/authors/A5000",
      "/api/openalex/works/https://doi.org/10.1017/S0140525X0999152X", "/api/openalex/works/pmid:38618488", "/api/openalex/works/pmcid:PMC123"])
      expect(allowedPath(p), p).toBeTruthy();
  });
  it("rejects other paths", () => {
    for (const p of ["/api/openalex/rate-limit", "/api/openalex/sources", "/api/openalex/works/W1/../rate-limit", "/api/openalex/works/%2e%2e/x",
      "/api/openalex/api-keys", "/api/openalex/authors/https://evil.example/x", "/api/openalex/works/W1/extra", "/api/openalex/"])
      expect(allowedPath(p), p).toBeNull();
  });
  it("allows only filter, select, per_page, group_by and search, and strips api_key", () => {
    const q = allowedQuery("?filter=doi:10.1/x&per_page=50&select=id,doi&api_key=VISITORKEY");
    expect(q.get("api_key")).toBeNull();
    expect(q.get("filter")).toBe("doi:10.1/x");
    expect(allowedQuery("?mailto=a@b.c")).toBeNull();
    expect(allowedQuery("?page=2")).toBeNull();
    expect(allowedQuery("?per_page=200")).toBeNull();
    expect(allowedQuery("?filter=a&filter=b")).toBeNull();
    expect(allowedQuery("?filter=" + "x".repeat(9000))).toBeNull();
  });
  it("answers disallowed paths and parameters with 400 and does not forward", async () => {
    const f = upstream();
    expect((await handle(req("/sources"), env, {fetch: f, now: NOW})).status).toBe(400);
    expect((await handle(req("/works?cursor=*"), env, {fetch: f, now: NOW})).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it("forwards only GET", async () => {
    const f = upstream();
    expect((await handle(req("/works", {method: "POST"}), env, {fetch: f, now: NOW})).status).toBe(405);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("key handling", () => {
  it("removes the visitor's api_key and adds the operator key server-side", async () => {
    const f = upstream();
    const r = await handle(req("/works?filter=doi:10.1/x&api_key=VISITORKEY"), env, {fetch: f, now: NOW});
    expect(r.status).toBe(200);
    const fwd = f.calls.find(u => u.includes("/works"));
    expect(fwd.startsWith("https://api.openalex.org/works?")).toBe(true);
    expect(fwd).not.toContain("VISITORKEY");
    expect(new URL(fwd).searchParams.getAll("api_key")).toEqual([KEY]);
  });
  it("never puts the operator key in the response", async () => {
    const r = await handle(req("/works?filter=doi:10.1/x"), env, {fetch: upstream(), now: NOW});
    const text = await r.text() + JSON.stringify([...r.headers]);
    expect(text).not.toContain(KEY);
  });
  it("refuses to run without the secret", async () => {
    const r = await handle(req("/works"), {...env, OPENALEX_API_KEY: ""}, {fetch: upstream(), now: NOW});
    expect(r.status).toBe(500);
  });
});

describe("CORS", () => {
  it("allows the site and localhost:8000", async () => {
    for (const o of [SITE, "http://localhost:8000"]) {
      const r = await handle(req("/works", {origin: o}), env, {fetch: upstream(), now: NOW});
      expect(r.status).toBe(200);
      expect(r.headers.get("access-control-allow-origin")).toBe(o);
    }
  });
  it("rejects other origins without forwarding", async () => {
    const f = upstream();
    const r = await handle(req("/works", {origin: "https://other.example"}), env, {fetch: f, now: NOW});
    expect(r.status).toBe(403);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("allows same-origin requests without an Origin header, but not cross-site ones", async () => {
    expect((await handle(req("/works", {origin: null, headers: {"Sec-Fetch-Site": "same-origin"}}), env, {fetch: upstream(), now: NOW})).status).toBe(200);
    expect((await handle(req("/works", {origin: null, headers: {"Sec-Fetch-Site": "cross-site"}}), env, {fetch: upstream(), now: NOW})).status).toBe(403);
  });
  it("answers preflight requests", async () => {
    const r = await handle(req("/works", {method: "OPTIONS"}), env, {fetch: upstream(), now: NOW});
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-methods")).toContain("GET");
  });
});

describe("global daily cap", () => {
  it("returns 429 free_budget_exhausted when the cap is reached, without forwarding", async () => {
    const f = upstream({used: 0.8});
    const r = await handle(req("/works?filter=doi:10.1/x"), env, {fetch: f, now: NOW});
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({error: "free_budget_exhausted", resets: "00:00 UTC"});
    expect(f.calls.every(u => u.includes("/rate-limit"))).toBe(true);
  });
  it("uses DAILY_CAP_USD and defaults to 0.80", async () => {
    expect((await handle(req("/works"), {...env, DAILY_CAP_USD: "0.5"}, {fetch: upstream({used: 0.6}), now: NOW})).status).toBe(429);
    _resetSpend();
    expect((await handle(req("/works"), {...env, DAILY_CAP_USD: undefined}, {fetch: upstream({used: 0.79}), now: NOW})).status).toBe(200);
  });
  it("caches usage for 60 s and adds each response's cost_usd", async () => {
    const f = upstream({used: 0.7995, cost: 0.0003});
    expect((await handle(req("/works"), env, {fetch: f, now: NOW})).status).toBe(200);         // 0.7995 -> 0.7998
    expect((await handle(req("/works"), env, {fetch: f, now: NOW + 1000})).status).toBe(200);  // 0.7998 -> 0.8001
    expect((await handle(req("/works"), env, {fetch: f, now: NOW + 2000})).status).toBe(429);  // cached value is over the cap
    expect(f.calls.filter(u => u.includes("/rate-limit")).length).toBe(1);
    await handle(req("/works"), env, {fetch: f, now: NOW + 61_000});
    expect(f.calls.filter(u => u.includes("/rate-limit")).length).toBe(2);
  });
  it("maps a 429 from OpenAlex to free_budget_exhausted", async () => {
    const r = await handle(req("/works"), env, {fetch: upstream({status: 429}), now: NOW});
    expect(r.status).toBe(429);
    expect((await r.json()).error).toBe("free_budget_exhausted");
  });
  it("passes other OpenAlex status codes through", async () => {
    expect((await handle(req("/works/W1"), env, {fetch: upstream({status: 404}), now: NOW})).status).toBe(404);
  });
  it("fails closed when usage cannot be read", async () => {
    const f = vi.fn(async () => { throw new Error("down"); });
    expect((await handle(req("/works"), env, {fetch: f, now: NOW})).status).toBe(503);
  });
});

describe("privacy", () => {
  const src = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it("has no logging calls", () => {
    expect(code).not.toMatch(/console\s*\.|\.log\s*\(|ctx\.waitUntil|logpush/i);
  });
  it("does not read visitor identifiers", () => {
    expect(code).not.toMatch(/CF-Connecting-IP|X-Forwarded-For|X-Real-IP|request\.cf|cookie/i);
  });
  it("writes nothing to a log while handling a request", async () => {
    const spies = ["log", "info", "warn", "error", "debug"].map(m => vi.spyOn(console, m).mockImplementation(() => {}));
    await handle(req("/works?filter=doi:10.1/x&api_key=V"), env, {fetch: upstream(), now: NOW});
    await handle(req("/nope"), env, {fetch: upstream(), now: NOW});
    await handle(req("/works"), env, {fetch: vi.fn(async () => { throw new Error("x"); }), now: NOW});
    for (const s of spies) { expect(s).not.toHaveBeenCalled(); s.mockRestore(); }
  });
  it("switches off Workers Logs and Logpush and keeps no state store", () => {
    const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    expect(toml).toMatch(/^logpush\s*=\s*false/m);
    expect(toml).toMatch(/\[observability\]\s*\nenabled\s*=\s*false/);
    expect(toml).not.toMatch(/kv_namespaces|d1_databases|durable_objects|OPENALEX_API_KEY\s*=/);
  });
});
