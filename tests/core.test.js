// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../resources-core.js");

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

/* ---------------- parsing ---------------- */
test("parses one reference per line (APA, plain DOIs, arXiv, PMID, PMCID)", () => {
  const p = C.parseReferences(`Henrich, J. (2010). The weirdest people? BBS, 33, 61–83. https://doi.org/10.1017/S0140525X0999152X.
Krakauer, D. C. (2026). The Rise and Fall of G in AGI. arXiv:2604.09911v1
Colombatto & Fleming (2024) PMID: 38618488
Some paper (2024). PMCID: PMC11008499
Duplicate: https://doi.org/10.1017/s0140525x0999152x
European Union. (2024). Regulation (EU) 2024/1689 (Artificial Intelligence Act).
short line 2020`);
  assert.equal(p.mode, "lines");
  assert.deepEqual(p.refs.map(r => r.key), ["doi:10.1017/s0140525x0999152x", "doi:10.48550/arxiv.2604.09911", "pmid:38618488", "pmcid:PMC11008499"]);
  assert.equal(p.refs[0].year, 2010);
  assert.equal(p.noId.length, 1); assert.equal(p.total, 5);
});

test("parses BibTeX entries as blocks, counting entries without DOI", () => {
  const p = C.parseReferences(`@article{a, title={One}, doi = {10.1037/0033-295X.114.4.864}, year={2007}}
@book{b,
  title = {A book without identifier},
  year = {1999}
}
@comment{ignored}
@misc{c, eprint={2604.09911}, archivePrefix={arXiv}, note={arXiv:2604.09911}, year={2026}}`);
  assert.equal(p.mode, "bibtex");
  assert.deepEqual(p.refs.map(r => r.key), ["doi:10.1037/0033-295x.114.4.864", "doi:10.48550/arxiv.2604.09911"]);
  assert.equal(p.noId.length, 1); assert.equal(p.total, 3);
});

test("parses RIS records and multi-line references separated by blank lines", () => {
  const ris = C.parseReferences("TY  - JOUR\nTI  - A\nDO  - 10.1093/nc/niae013\nPY  - 2024\nER  - \nTY  - BOOK\nTI  - B\nPY  - 2001\nER  - ");
  assert.equal(ris.mode, "ris"); assert.equal(ris.refs.length, 1); assert.equal(ris.noId.length, 1);
  const para = C.parseReferences("Epley, N., Waytz, A. (2007).\nOn seeing human. Psychological Review.\nhttps://doi.org/10.1037/0033-295X.114.4.864\n\nSmith, J. (2001).\nA book title that is long enough.\nPublisher.\n\nDoe (2020). Third. 10.1000/xyz");
  assert.equal(para.mode, "paragraphs"); assert.equal(para.refs.length, 2); assert.equal(para.noId.length, 1); assert.equal(para.total, 3);
});

test("cleans DOI suffixes and punctuation", () => {
  assert.equal(C.cleanDoi("10.1000/ABC.def/full"), "10.1000/abc.def");
  assert.equal(C.cleanDoi("10.1000/xyz)."), "10.1000/xyz");
  assert.equal(C.cleanDoi("10.1016/S0160-2896(97)90011-8"), "10.1016/s0160-2896(97)90011-8");
  assert.equal(C.cleanDoi("10.1016/S0160-2896(97)90011-8)."), "10.1016/s0160-2896(97)90011-8");
});

/* ---------------- algorithm ---------------- */
const topic = (field, subfield, count) => ({count, field: {display_name: field}, subfield: {display_name: subfield}});

test("author profile is the share of topic counts per field", () => {
  const p = C.authorProfile({topics: [topic("Psychology", "Social Psychology", 30), topic("Psychology", "Cognitive", 10), topic("Computer Science", "AI", 60)]});
  near(p.fields["Psychology"], 0.4); near(p.fields["Computer Science"], 0.6);
  near(p.subfields["AI"], 0.6);
  assert.deepEqual(C.authorProfile({}).fields, {Unknown: 1});
});

function fixture() {
  const parsed = C.parseReferences("A (2020) 10.1000/a\nB (2021) 10.1000/b\nC (2022) 10.1000/missing");
  const au = (id, countries, inst = []) => ({author: {id: "https://openalex.org/" + id, display_name: id}, countries, institutions: inst});
  const works = new Map([
    ["10.1000/a", {title: "Paper A", publication_year: 2020, authorships: [au("A1", ["US"]), au("A2", ["GB", "DE"])], _match: "doi"}],
    ["10.1000/b", {title: "Paper B", publication_year: 2021, authorships: [au("A3", [])], _match: "doi"}]
  ]);
  const authors = new Map([
    ["A1", {topics: [topic("Psychology", "Cog", 10)]}],
    ["A2", {topics: [topic("Computer Science", "AI", 10)]}],
    ["A3", {topics: [topic("Philosophy", "Phil", 5)], last_known_institutions: [{country_code: "IT"}]}]
  ]);
  const refDoi = new Map(parsed.refs.map(r => [r.key, r.value]));
  return {parsed, refDoi, works, authors};
}

test("reference weighting: each reference counts 1, split across authors", () => {
  const r = C.aggregate(fixture(), {weighting: "reference"});
  near(r.fields["Psychology"], 0.25); near(r.fields["Computer Science"], 0.25); near(r.fields["Philosophy"], 0.5);
  near(r.countries["US"], 0.25); near(r.countries["GB"], 0.125); near(r.countries["DE"], 0.125); near(r.countries["IT"], 0.5);
  assert.equal(r.counts.matched, 2); assert.equal(r.counts.total, 3); assert.equal(r.counts.authors, 3);
  assert.equal(r.unmatched.length, 1);
  assert.equal(r.rows.find(x => x.openalex_id === "A3").place_source, "last known");
  const sumW = r.rows.reduce((a, x) => a + x.weight, 0); near(sumW, 2);
});

test("author weighting: each authorship counts 1", () => {
  const r = C.aggregate(fixture(), {weighting: "author"});
  near(r.fields["Psychology"], 1 / 3); near(r.fields["Philosophy"], 1 / 3);
});

test("per-reference profile sums to 1", () => {
  const r = C.aggregate(fixture());
  for (const ref of r.references.filter(x => x.matched)) near(Object.values(ref.fields).reduce((a, b) => a + b, 0), 1);
});

test("statement mentions coverage, shares and method", () => {
  const r = C.aggregate(fixture());
  const s = C.statementText(r, {docType: "blog post", date: "2026-12-09"});
  assert.match(s, /Of the 3 references in this blog post, 2 could be matched/);
  assert.match(s, /Philosophy \(50%\)/);
  assert.match(s, /\[re\]sources v\d+\.\d+\.\d+ on 2026-12-09/);
  assert.match(s, /not replace/);
});

test("CSV has header and one row per authorship", () => {
  const csv = C.toCSV(C.aggregate(fixture()));
  const lines = csv.trim().split("\n");
  assert.equal(lines.length, 1 + 3);
  assert.match(lines[0], /doi,title,year,author/);
});

/* ---------------- client with a fake fetch ---------------- */
function fakeFetch(routes) {
  const calls = [];
  const f = async url => {
    calls.push(url);
    for (const [re, body] of routes) if (re.test(decodeURIComponent(url))) {
      const b = typeof body === "function" ? body(decodeURIComponent(url)) : body;
      return b === 404 ? {status: 404, ok: false} : {status: 200, ok: true, json: async () => b};
    }
    return {status: 404, ok: false};
  };
  f.calls = calls; return f;
}

test("client: batch, single, PubMed and title fallbacks all resolve", async () => {
  const work = (doi, title, aid) => ({id: "W" + aid, doi: "https://doi.org/" + doi, title, authorships: [{author: {id: "https://openalex.org/" + aid, display_name: aid}, countries: ["US"]}]});
  const f = fakeFetch([
    [/eutils.*esummary/, {result: {uids: ["38618488"], "38618488": {articleids: [{idtype: "doi", value: "10.1093/nc/niae013"}]}}}],
    [/api\.openalex\.org\/works\?filter=doi:/, url => ({meta: {cost_usd: 0.0001}, results: [work("10.1000/a", "Paper A", "A1")]})],
    [/api\.openalex\.org\/works\/https:\/\/doi\.org\/10\.1093/, work("10.1093/nc/niae013", "Folk attributions", "A2")],
    [/api\.openalex\.org\/works\/https:\/\/doi\.org\/10\.48550/, 404],
    [/datacite.*10\.48550/, {data: {attributes: {titles: [{title: "The Rise and Fall of G in AGI"}]}}}],
    [/title\.search/, {meta: {cost_usd: 0.001}, results: [{...work("10.48550/arxiv.2604.09911", "The Rise and Fall of $G$ in AGI", "A3")}]}],
    [/api\.openalex\.org\/authors\?filter=openalex:/, {meta: {cost_usd: 0.0001}, results: [{id: "https://openalex.org/A1", topics: [topic("Psychology", "Cog", 5)]}, {id: "https://openalex.org/A2", topics: []}]}],
    [/api\.openalex\.org\/authors\/A3/, {id: "https://openalex.org/A3", topics: [topic("Mathematics", "Stats", 2)]}]
  ]);
  const client = C.createClient({fetch: f, sleep: async () => {}});
  const parsed = C.parseReferences("x (2020) 10.1000/a\ny (2024) PMID: 38618488\nz (2026) arXiv:2604.09911");
  const data = await client.collect(parsed);
  assert.equal(data.works.size, 3);
  assert.equal(data.works.get("10.48550/arxiv.2604.09911")._match, "title");
  assert.equal(data.authors.size, 3);
  const r = C.aggregate({parsed, ...data});
  assert.equal(r.counts.matched, 3);
  near(r.fields["Psychology"], 1 / 3); near(r.fields["Unknown"], 1 / 3); near(r.fields["Mathematics"], 1 / 3);
  assert.ok(data.stats.costUsd > 0.001);
});

/* ---------------- OpenAlex route: own key, proxy, or direct ---------------- */
/** fetch stub that records url and init (headers) of every call. */
function recFetch(respond = () => ({status: 200, ok: true, json: async () => ({meta: {cost_usd: 0.0001}, results: []})})) {
  const calls = [];
  const f = async (url, init) => { calls.push({url: String(url), init: init || null}); return respond(String(url)); };
  f.calls = calls; return f;
}
const PROXY = "https://resources.scitizen.eu/api/openalex";

test("client: with the visitor's key, OpenAlex is called directly with the key in the Authorization header, never in the URL", async () => {
  const f = recFetch();
  const client = C.createClient({fetch: f, sleep: async () => {}, openalexKey: " KEY123 ", proxyBase: PROXY});
  assert.equal(client.route, "key");
  await client.getJSON("https://api.openalex.org/works?filter=doi:10.1/x", {oa: true});
  await client.getJSON("https://api.crossref.org/works/10.1/x");
  assert.equal(f.calls[0].url, "https://api.openalex.org/works?filter=doi:10.1/x");
  assert.equal(f.calls[0].init.headers.Authorization, "Bearer KEY123");
  assert.doesNotMatch(f.calls[0].url, /KEY123|api_key/);
  assert.equal(f.calls[1].init, null, "no key or header goes to Crossref");
  assert.doesNotMatch(f.calls[1].url, /KEY123/);
});

test("client: without a key, OpenAlex calls go to the proxy with the same path and parameters and no key", async () => {
  const f = recFetch();
  const client = C.createClient({fetch: f, sleep: async () => {}, openalexKey: "", proxyBase: PROXY + "/"});
  assert.equal(client.route, "proxy");
  await client.getJSON("https://api.openalex.org/works/https://doi.org/10.1/x?select=id", {oa: true});
  await client.getJSON("https://api.openalex.org/authors?filter=openalex:A1|A2&per_page=50", {oa: true});
  await client.getJSON("https://api.crossref.org/works/10.1/x");
  assert.equal(f.calls[0].url, PROXY + "/works/https://doi.org/10.1/x?select=id");
  assert.equal(f.calls[1].url, PROXY + "/authors?filter=openalex:A1|A2&per_page=50");
  assert.equal(f.calls[2].url, "https://api.crossref.org/works/10.1/x", "Crossref is called directly");
  for (const c of f.calls) { assert.equal(c.init, null); assert.doesNotMatch(c.url, /api_key|Bearer/); }
});

test("client: no key ever appears in proxy-bound requests, through a whole analysis", async () => {
  const f = recFetch(url => ({status: 200, ok: true, json: async () => /\/authors\?/.test(url)
    ? {results: [{id: "https://openalex.org/A1", topics: []}]}
    : {meta: {cost_usd: 0.0001}, results: [{id: "W1", doi: "https://doi.org/10.1000/a", authorships: [{author: {id: "https://openalex.org/A1"}}]}]}}));
  const client = C.createClient({fetch: f, sleep: async () => {}, proxyBase: PROXY});
  await client.collect(C.parseReferences("A (2020). T. https://doi.org/10.1000/a"), () => {}, {precision: "precise"});
  const oa = f.calls.filter(c => c.url.startsWith(PROXY));
  assert.ok(oa.length >= 3, "works, authors and work-field calls went to the proxy");
  assert.ok(f.calls.every(c => !c.url.startsWith("https://api.openalex.org")), "nothing went to OpenAlex directly");
  for (const c of oa) { assert.doesNotMatch(c.url, /api_key/); assert.equal(c.init, null); }
});

test("client: without key and proxy, OpenAlex is called directly without a key (old behaviour)", async () => {
  const f = recFetch();
  const client = C.createClient({fetch: f, sleep: async () => {}});
  assert.equal(client.route, "direct");
  await client.getJSON("https://api.openalex.org/works?x=1", {oa: true});
  assert.equal(f.calls[0].url, "https://api.openalex.org/works?x=1");
});

test("client: free_budget_exhausted from the proxy stops the whole run at once", async () => {
  const f = recFetch(url => url.startsWith(PROXY) ? {status: 429, ok: false, json: async () => ({error: "free_budget_exhausted", resets: "00:00 UTC"})}
    : {status: 404, ok: false, json: async () => null});
  let slept = 0;
  const client = C.createClient({fetch: f, sleep: async () => { slept++; }, proxyBase: PROXY});
  await assert.rejects(client.collect(C.parseReferences("https://doi.org/10.1000/a\nhttps://doi.org/10.1000/b")), /free_budget_exhausted/);
  assert.equal(slept, 0, "no retries");
  assert.equal(f.calls.length, 1, "no further requests (not even title fallbacks) after the first refusal");
});

/* ---------------- cost estimate ---------------- */
test("cost estimate: $0.0001 per author, $0.0001 per 40 references, $0.001 per title search", () => {
  near(C.estimateCost({authors: 65, references: 40}), 0.0066);
  near(C.estimateCost({authors: 65, references: 41}), 0.0067);
  near(C.estimateCost({authors: 10, references: 20, titleSearches: 2}), 0.0031);
  near(C.estimateCost({}), 0);
  assert.equal(C.formatUsd(0.0066), "$0.0066");
  assert.equal(C.formatUsd(0.01234), "$0.012");
  assert.equal(C.formatUsd(0), "$0.0001");
});

/* ---------------- free-analysis counter ---------------- */
function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m};
}
const DAY = Date.UTC(2026, 11, 10, 23, 59, 0), NEXT = Date.UTC(2026, 11, 11, 0, 1, 0);

test("free counter: one analysis per UTC day, stored as {date, count}", () => {
  const ls = memStore();
  assert.equal(C.freeAllowed(ls, 1, DAY), true);
  assert.equal(C.recordFree(ls, DAY), true);
  assert.deepEqual(JSON.parse(ls.getItem(C.FREE_KEY)), {date: "2026-12-10", count: 1});
  assert.equal(C.freeAllowed(ls, 1, DAY), false);
  assert.equal(C.freeAllowed(ls, 2, DAY), true, "freePerDay is respected");
});

test("free counter: resets when the UTC date changes", () => {
  const ls = memStore({[C.FREE_KEY]: JSON.stringify({date: "2026-12-10", count: 1})});
  assert.equal(C.freeAllowed(ls, 1, DAY), false);
  assert.equal(C.freeAllowed(ls, 1, NEXT), true);
  C.recordFree(ls, NEXT);
  assert.deepEqual(JSON.parse(ls.getItem(C.FREE_KEY)), {date: "2026-12-11", count: 1});
});

test("free counter: reading never writes; only recordFree (after a successful run) does", () => {
  const ls = memStore(); let writes = 0; const set = ls.setItem; ls.setItem = (k, v) => { writes++; set(k, v); };
  C.freeAllowed(ls, 1, DAY); C.freeUsed(ls, DAY);
  assert.equal(writes, 0);
  C.recordFree(ls, DAY);
  assert.equal(writes, 1);
});

test("free counter: unavailable or broken storage allows the run and does not throw", () => {
  const broken = {getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceeded"); }};
  assert.equal(C.freeAllowed(broken, 1, DAY), true);
  assert.equal(C.recordFree(broken, DAY), false);
  assert.equal(C.freeAllowed(null, 1, DAY), true);
  assert.equal(C.recordFree(null, DAY), false);
  assert.equal(C.freeAllowed(memStore({[C.FREE_KEY]: "{not json"}), 1, DAY), true);
});

test("app: the counter is written only after a successful analysis started by the Analyse button", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "app.js"), "utf8");
  const go = app.slice(app.indexOf('$("#go").onclick'));
  const body = go.slice(0, go.indexOf("} catch (e) {"));
  assert.equal((app.match(/recordFree\(/g) || []).length, 1, "recordFree is called in one place only");
  assert.ok(body.includes("if (free) R.recordFree(LS);"), "inside the Analyse handler's try block");
  assert.ok(body.indexOf("R.recordFree") > body.indexOf("render();"), "after the results are rendered");
  assert.doesNotMatch(app, /document\.cookie/);
});

test("title similarity tolerates LaTeX and punctuation", () => {
  assert.ok(C.titleSimilarity("The Rise and Fall of G in AGI", "The Rise and Fall of $G$ in AGI") > 0.95);
  assert.ok(C.titleSimilarity("A Definition of AGI", "Sparks of AGI: early experiments") < 0.85);
});

test("cleans titles and de-duplicates the same work reached via two identifiers", () => {
  assert.equal(C.cleanTitle("The Rise and Fall of $G$ in <i>AGI</i>"), "The Rise and Fall of G in AGI");
  const parsed = C.parseReferences("A (2020) 10.1000/a\nA again (2020) PMID: 12345678");
  const w = {id: "W1", title: "T", authorships: [{author: {id: "A1"}, countries: ["US"]}]};
  const r = C.aggregate({parsed, refDoi: new Map([["doi:10.1000/a", "10.1000/a"], ["pmid:12345678", "10.1000/a"]]), works: new Map([["10.1000/a", w]]), authors: new Map()});
  assert.equal(r.counts.matched, 1); assert.equal(r.duplicates.length, 1); assert.equal(r.unmatched.length, 0);
});

test("statement uses semicolons when a field name contains a comma", () => {
  const res = {version: "x", weighting: "reference", counts: {total: 2, matched: 2, authors: 3, countries: 1},
    fields: {"Economics, Econometrics and Finance": 0.5, "Psychology": 0.5}, countries: {US: 1}};
  assert.match(C.statementText(res), /Economics, Econometrics and Finance \(50%\) and Psychology \(50%\)/);
  const res3 = {...res, fields: {"Economics, Econometrics and Finance": 0.4, "Psychology": 0.3, "Medicine": 0.3}};
  assert.match(C.statementText(res3), /Finance \(40%\); Psychology \(30%\) and Medicine/);
});


test("precise profiles from all works override top topics", () => {
  const p = C.authorProfile({topics: [topic("Psychology", "Cog", 10)]}, {"Psychology": 6, "Computer Science": 4});
  assert.equal(p.source, "works"); near(p.fields["Computer Science"], 0.4);
});

test("institutions and sectors are aggregated with the same weights", () => {
  const f = fixture();
  f.works.get("10.1000/a").authorships[0].institutions = [{display_name: "Uni X", country_code: "US", type: "education"}];
  f.works.get("10.1000/a").authorships[1].institutions = [{display_name: "Lab Y", country_code: "GB", type: "company"}, {display_name: "Uni Z", country_code: "DE", type: "education"}];
  const r = C.aggregate(f);
  near(r.institutions["Uni X (US)"], 0.25); near(r.institutions["Lab Y (GB)"], 0.125);
  near(r.sectors["education"], 0.375); near(r.sectors["company"], 0.125);
  near(Object.values(r.institutions).reduce((a, b) => a + b, 0), 1);
});

test("bootstrap interval contains the point estimate and is reproducible", () => {
  const r = C.aggregate(fixture(), {bootstrapB: 500});
  for (const [k, v] of Object.entries(r.fields)) { const [lo, hi] = r.fieldCI[k]; assert.ok(lo <= v + 1e-9 && v <= hi + 1e-9, k); }
  assert.deepEqual(C.aggregate(fixture(), {bootstrapB: 500}).fieldCI, r.fieldCI);
});

test("Louvain splits two cliques joined by one edge", () => {
  const e = [];
  for (const [a, b] of [[0,1],[0,2],[1,2],[3,4],[3,5],[4,5],[2,3]]) e.push({s: a, t: b, w: 1});
  const c = C.louvain(6, e);
  assert.equal(new Set(c).size, 2); assert.equal(c[0], c[1]); assert.equal(c[1], c[2]); assert.notEqual(c[2], c[3]);
  assert.ok(C.modularity(6, e, c) > 0.3);
});

test("co-author network counts shared references and drops huge teams", () => {
  const parsed = C.parseReferences("a (2020) 10.1000/a\nb (2021) 10.1000/b\nc (2022) 10.1000/c");
  const au = id => ({author: {id, display_name: id}, countries: ["US"]});
  const big = Array.from({length: 40}, (_, i) => au("B" + i));
  const works = new Map([
    ["10.1000/a", {id: "W1", authorships: [au("X"), au("Y")]}],
    ["10.1000/b", {id: "W2", authorships: [au("X"), au("Y"), au("Z")]}],
    ["10.1000/c", {id: "W3", authorships: big}]]);
  const res = C.aggregate({parsed, refDoi: new Map(parsed.refs.map(r => [r.key, r.value])), works, authors: new Map()}, {bootstrapB: 0});
  const net = C.coauthorNetwork(res, {maxTeam: 25});
  assert.equal(net.nodes.length, 3); assert.equal(net.excluded.length, 1);
  assert.deepEqual(net.strongPairs, [{a: "X", b: "Y", refs: 2}]);
  assert.equal(net.recurring.length, 2);
  assert.deepEqual(net.recurring.map(r => r.name), ["X", "Y"]);
  for (const n of net.nodes) { assert.ok(n.x >= 0 && n.x <= 1 && n.y >= 0 && n.y <= 1); }
});

test("very large teams are sampled evenly for profiles", () => {
  const list = Array.from({length: 2932}, (_, i) => ({author: {id: "A" + i}}));
  const s = C.sampleAuthorships(list);
  assert.equal(s.length, 500); assert.equal(s[0].author.id, "A0");
});

test("works with truncated author lists are re-fetched in full", async () => {
  const many = n => Array.from({length: n}, (_, i) => ({author: {id: "https://openalex.org/A" + i}}));
  const f = fakeFetch([
    [/works\?filter=doi:/, {results: [{id: "https://openalex.org/W9", doi: "https://doi.org/10.1000/big", authorships: many(100), is_authors_truncated: true}]}],
    [/works\/W9\?select/, {id: "W9", authorships: many(2932), is_authors_truncated: false}]]);
  const w = await C.createClient({fetch: f, sleep: async () => {}}).fetchWorks(["10.1000/big"]);
  assert.equal(w.get("10.1000/big").authorships.length, 2932);
});

test("title fallback rejects matches whose year differs by more than 2", async () => {
  const f = fakeFetch([
    [/crossref/, {message: {title: ["Intelligence"]}}],
    [/title\.search/, {results: [{id: "W1", title: "Intelligence", publication_year: 1923}]}]]);
  const c = C.createClient({fetch: f, sleep: async () => {}});
  assert.equal(await c.titleFallback("10.1000/x", 2020), null);
  assert.ok(await c.titleFallback("10.1000/x", 1924));
});

test("packed layout keeps all components inside the unit square and apart", () => {
  const e = [{s: 0, t: 1, w: 1}, {s: 2, t: 3, w: 1}, {s: 3, t: 4, w: 1}];
  const p = C.packedLayout(6, e);
  assert.equal(p.length, 6);
  for (const [x, y] of p) assert.ok(x >= -1e-9 && x <= 1 + 1e-9 && y >= -1e-9 && y <= 1 + 1e-9);
  const box = ids => [Math.min(...ids.map(i => p[i][0])), Math.max(...ids.map(i => p[i][0])), Math.min(...ids.map(i => p[i][1])), Math.max(...ids.map(i => p[i][1]))];
  const overlap = (a, b) => a[0] <= b[1] && b[0] <= a[1] && a[2] <= b[3] && b[2] <= a[3];
  const A = box([0, 1]), B = box([2, 3, 4]), S = box([5]);
  assert.ok(!overlap(A, B) && !overlap(A, S) && !overlap(B, S), "components must not overlap");
});

test("statement names sectors and precision", () => {
  const f = fixture();
  f.works.get("10.1000/a").authorships[0].institutions = [{display_name: "Uni X", country_code: "US", type: "education"}];
  const s = C.statementText(C.aggregate(f, {bootstrapB: 0}));
  assert.match(s, /by sector: universities/);
  assert.match(s, /main research topics/);
});


test("timeline: years, median and Price index relative to the citing year", () => {
  const res = {references: [
    {matched: true, year: 2024, title: "a", fields: {Psychology: 1}}, {matched: true, year: 2021, title: "b", fields: {Psychology: 1}},
    {matched: true, year: 2019, title: "c", fields: {"Computer Science": 1}}, {matched: true, year: 1923, title: "d", fields: {Psychology: 1}},
    {matched: false}]};
  const t = C.timeline(res, 2026);
  assert.equal(t.n, 4); assert.equal(t.min, 1923); assert.equal(t.max, 2024);
  near(t.median, 2020); near(t.priceIndex, 0.25); near(t.priceIndex6, 0.5); assert.deepEqual(t.priceWindow, [2022, 2026]); near(t.olderThan10, 0.25);
  assert.equal(t.items[0].year, 1923); assert.equal(t.items[0].age, 103);
});

test("statement includes the timeline sentence", () => {
  const s = C.statementText(C.aggregate(fixture(), {bootstrapB: 0}), {date: "2026-12-09"});
  assert.match(s, /published between 2020 and 2021 \(median 2021\); 0% are at most five years old|published between 2020 and 2021/);
  assert.match(s, /Price index/);
});


test("department lens reads fields from affiliation strings", () => {
  const f = C.departmentFields;
  assert.deepEqual(Object.keys(f(["Department of Experimental Psychology, University College London, London, UK"]).fields), ["Psychology"]);
  assert.deepEqual(Object.keys(f(["Department of Psychology and Department of Economics, University of British Columbia"]).fields).sort(), ["Economics, Econometrics and Finance", "Psychology"]);
  assert.deepEqual(Object.keys(f(["Department of Biostatistics, Epidemiology and Informatics, Perelman School of Medicine"]).fields), ["Mathematics"]);
  assert.deepEqual(Object.keys(f(["Department of Bioengineering, School of Engineering and Applied Science, University of Pennsylvania"]).fields), ["Engineering"]);
  assert.deepEqual(Object.keys(f(["Department of Philosophy and Religion, American University"]).fields), ["Arts and Humanities"]);
  assert.deepEqual(Object.keys(f(["Graduate School of Business, University of Chicago"]).fields), ["Business, Management and Accounting"]);
  assert.deepEqual(Object.keys(f(["Center for AI Safety"]).fields), ["Computer Science"]);
  assert.equal(f(["LG AI Research | University of Michigan"]).source, "organisation name");
  assert.equal(f(["Graduate School of Business, University of Chicago"]).source, "school or faculty");
  assert.deepEqual(Object.keys(f(["Institut für Psychologie, Universität Hamburg"]).fields), ["Psychology"]);
  assert.deepEqual(Object.keys(f(["Département d'informatique, Université de Montréal"]).fields), ["Computer Science"]);
  // joint departments keep every discipline; the weight is split
  assert.deepEqual(f(["Department of Psychology and Neuroscience, Duke University"]).fields, {Neuroscience: 0.5, Psychology: 0.5});
  assert.deepEqual(Object.keys(f(["Department of Political Science and Economics, University Z"]).fields).sort(), ["Economics, Econometrics and Finance", "Social Sciences"]);
  assert.deepEqual(Object.keys(f(["Department of Communication Disorders, University Z"]).fields), ["Health Professions"]);
  assert.deepEqual(Object.keys(f(["Department of Human Development, Cornell University"]).fields), ["Psychology"]);
  assert.deepEqual(Object.keys(f(["Laboratory of Neuro Imaging, University of Southern California"]).fields), ["Neuroscience"]);
  // a specific rule uses up its words: no double counting
  assert.deepEqual(Object.keys(f(["Department of Chemical Engineering, MIT"]).fields), ["Chemical Engineering"]);
  assert.deepEqual(Object.keys(f(["Department of Biomedical Engineering, Johns Hopkins"]).fields), ["Engineering"]);
  assert.deepEqual(Object.keys(f(["Department of Electrical Engineering and Computer Science, MIT"]).fields), ["Computer Science"]);
  assert.equal(f(["University of Oxford"]), null);
  assert.equal(f(["Massachusetts Institute of Technology"]), null);
  assert.equal(f([]), null);
});

test("department profile, coverage and agreement are aggregated", () => {
  const fx = fixture();
  fx.works.get("10.1000/a").authorships[0].raw_affiliation_strings = ["Department of Psychology, Uni X"];
  fx.works.get("10.1000/a").authorships[1].raw_affiliation_strings = ["University Y"];
  const r = C.aggregate(fx, {bootstrapB: 0});
  near(r.departments.coverage, 0.25); near(r.departments.fields["Psychology"], 1);
  assert.equal(r.departments.agreement.n, 1); assert.equal(r.departments.agreement.same, 1);
  near(r.departments.agreement.expected, 1); assert.equal(r.departments.agreement.kappa, null);
  near(r.domains.publications["Social Sciences"], 0.25); near(r.domains.publications["Physical Sciences"], 0.25);
});

test("paper: identifiers are recognised", () => {
  assert.deepEqual(C.parsePaperId("https://doi.org/10.1017/S0140525X0999152X."), {type: "doi", value: "10.1017/s0140525x0999152x"});
  assert.deepEqual(C.parsePaperId("arXiv:2510.18212v2"), {type: "doi", value: "10.48550/arxiv.2510.18212"});
  assert.deepEqual(C.parsePaperId("2510.18212"), {type: "doi", value: "10.48550/arxiv.2510.18212"});
  assert.deepEqual(C.parsePaperId("PMID: 38618488"), {type: "pmid", value: "38618488"});
  assert.deepEqual(C.parsePaperId("38618488"), {type: "pmid", value: "38618488"});
  assert.deepEqual(C.parsePaperId("https://openalex.org/works/w2100837269"), {type: "openalex", value: "W2100837269"});
  assert.deepEqual(C.parsePaperId("The weirdest people in the world?"), {type: "title", value: "The weirdest people in the world?"});
  assert.equal(C.parsePaperId("  "), null);
  assert.equal(C.parsePaperId("https://example.org/some/page"), null);
});

test("paper: reference list comes from OpenAlex and feeds the same aggregation", async () => {
  const work = (doi, title, aid) => ({id: "W" + aid, doi: "https://doi.org/" + doi, title, authorships: [{author: {id: "https://openalex.org/" + aid, display_name: aid}, countries: ["US"]}]});
  const paper = {...work("10.1000/paper", "The Paper", "P1"), id: "https://openalex.org/W9", publication_year: 2024, type: "article",
    referenced_works: ["https://openalex.org/W1", "https://openalex.org/W2", "https://openalex.org/W3", "https://openalex.org/W1"]};
  const f = fakeFetch([
    [/api\.openalex\.org\/works\/https:\/\/doi\.org\/10\.1000\/paper/, paper],
    [/api\.crossref\.org\/works\/10\.1000\/paper/, {message: {"reference-count": 5}}],
    [/api\.openalex\.org\/works\?filter=openalex/, {results: [{...work("10.1000/a", "Ref A", "A1"), id: "https://openalex.org/W1", publication_year: 2010}, {...work(null, "Ref B", "A2"), id: "https://openalex.org/W2", doi: null}]}],
    [/api\.openalex\.org\/authors\?filter=openalex:/, {results: [{id: "https://openalex.org/A1", topics: [topic("Psychology", "Cog", 5)]}, {id: "https://openalex.org/A2", topics: [topic("Mathematics", "Stats", 2)]}]}]
  ]);
  const client = C.createClient({fetch: f, sleep: async () => {}});
  const p = await client.fetchPaper(C.parsePaperId("10.1000/paper"));
  assert.equal(p.id, "W9"); assert.equal(p.year, 2024); assert.equal(p.listed, 5);
  assert.deepEqual(p.referenced, ["W1", "W2", "W3"]);
  const data = await client.collectPaper(p);
  assert.equal(data.parsed.mode, "paper"); assert.equal(data.parsed.total, 3);
  assert.equal(data.works.size, 2);
  const r = C.aggregate(data);
  assert.equal(r.counts.total, 3); assert.equal(r.counts.matched, 2); assert.equal(r.unmatched.length, 1);
  near(r.fields["Psychology"], 0.5); near(r.fields["Mathematics"], 0.5);
  assert.match(C.statementText(r, {docType: "article"}), /Of the 3 references that OpenAlex links for this article, 2 could be analysed/);
  assert.equal(await client.fetchPaper({type: "openalex", value: "W404"}), null);
});

test("department agreement reports the share expected by chance and Cohen's kappa", () => {
  const fx = fixture();
  const a = fx.works.get("10.1000/a").authorships;
  a[0].raw_affiliation_strings = ["Department of Psychology, Uni X"];
  a[1].raw_affiliation_strings = ["Department of Physics, Uni Y"];
  const ag = C.aggregate(fx, {bootstrapB: 0}).departments.agreement;
  assert.equal(ag.n, 2);
  assert.ok(ag.expected >= 0 && ag.expected <= 1);
  if (ag.kappa !== null) near(ag.kappa, (ag.same / ag.n - ag.expected) / (1 - ag.expected));
});

test("client: contact address is sent to NCBI and Crossref only, and only if it is an address", async () => {
  const f = fakeFetch([[/./, 404]]);
  const c = C.createClient({fetch: f, sleep: async () => {}, contact: "team@example.org"});
  await c.resolvePubMed([{type: "pmid", value: "123456", key: "pmid:123456"}]);
  await c.titleFallback("10.1000/x");
  const eutils = f.calls.filter(u => u.includes("eutils")), cr = f.calls.filter(u => u.includes("crossref")), other = f.calls.filter(u => !u.includes("eutils") && !u.includes("crossref"));
  assert.ok(eutils.length && eutils.every(u => u.includes("email=team%40example.org") && u.includes("tool=re-sources")));
  assert.ok(cr.length && cr.every(u => u.includes("mailto=team%40example.org")));
  assert.ok(other.every(u => !u.includes("example.org")));
  const f2 = fakeFetch([[/./, 404]]);
  await C.createClient({fetch: f2, sleep: async () => {}, contact: "not an address"}).titleFallback("10.1000/x");
  assert.ok(f2.calls.every(u => !u.includes("mailto")));
});
