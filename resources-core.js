/*!
 * [re]sources core: who shaped this reference list?
 * Algorithm + API client. Runs in browsers (window.Resources) and Node (require).
 * Licence: MIT. Data: OpenAlex (CC0), PubMed E-utilities, Crossref, DataCite.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Resources = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const VERSION = "0.4.0";
  const OA = "https://api.openalex.org";
  const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
  const WORK_FIELDS = "id,doi,title,display_name,publication_year,type,authorships,primary_topic,is_authors_truncated";
  const PAPER_FIELDS = "id,doi,title,display_name,publication_year,type,authorships,referenced_works";
  const AUTHOR_FIELDS = "id,display_name,orcid,topics,last_known_institutions,works_count";
  const MAX_TEAM_PROFILE = 500;   // larger teams: evenly spaced sample of authors for profiles
  const MAX_TEAM_NETWORK = 25;    // larger teams: left out of the co-author network (cliques swamp it)

  /* ================================================================== *
   * 1. Parsing                                                          *
   * ================================================================== */
  const RE = {
    doi: /10\.\d{4,9}\/[^\s"'<>\]\[{}]+/i,
    arxiv: /arxiv[:\s/]*(?:abs\/)?(\d{4}\.\d{4,5})(?:v\d+)?/i,
    pmcid: /\bPMC\s?(\d{5,9})\b/i,
    pmid: /\bPMID[:\s]*(\d{5,9})\b|pubmed\.ncbi\.nlm\.nih\.gov\/(\d{5,9})/i,
    year: /\b(1[89]\d{2}|20\d{2})\b/
  };

  function cleanDoi(d) {
    d = d.trim().replace(/[.,;:\]]+$/, "").split(/[?#]/)[0];
    // drop a trailing ")" only if parentheses are unbalanced, e.g. "(https://doi.org/10.1/x)"
    while (d.endsWith(")") && (d.match(/\(/g) || []).length < (d.match(/\)/g) || []).length) d = d.slice(0, -1).replace(/[.,;:]+$/, "");
    for (const s of ["/full", "/abstract", "/pdf", ".pdf", "/epdf"]) {
      if (d.toLowerCase().endsWith(s)) d = d.slice(0, -s.length);
    }
    return d.toLowerCase();
  }

  /** Splits input into reference blocks: BibTeX entries, RIS records, blank-line paragraphs, or lines. */
  function splitReferences(text) {
    const t = String(text || "").replace(/\r\n?/g, "\n").trim();
    if (!t) return {mode: "empty", blocks: []};
    if (/^\s*@\w+\s*[{(]/m.test(t)) return {mode: "bibtex", blocks: t.split(/\n(?=\s*@\w+\s*[{(])/).map(s => s.trim()).filter(b => /^@\w+/.test(b) && !/^@(comment|string|preamble)\b/i.test(b))};
    if (/^TY\s{2}-/m.test(t)) return {mode: "ris", blocks: t.split(/^ER\s{2}-.*$/m).map(s => s.trim()).filter(Boolean)};
    const paras = t.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    const lines = t.split("\n").map(s => s.trim()).filter(Boolean);
    // Paragraph mode only if paragraphs clearly group several lines (e.g. copied from a PDF)
    if (paras.length > 1 && paras.length < lines.length * 0.8) return {mode: "paragraphs", blocks: paras.map(p => p.replace(/\s*\n\s*/g, " "))};
    return {mode: "lines", blocks: lines};
  }

  function looksLikeReference(block, mode) {
    if (mode === "bibtex" || mode === "ris") return true;
    return block.length >= 30 && RE.year.test(block);
  }

  /** @returns {{refs, noId, total, mode}} */
  function parseReferences(text) {
    const {mode, blocks} = splitReferences(text);
    const refs = [], noId = [], seen = new Set();
    for (const block of blocks) {
      let ref = null, m;
      if ((m = block.match(RE.doi))) ref = {type: "doi", value: cleanDoi(m[0])};
      else if ((m = block.match(RE.arxiv))) ref = {type: "doi", value: "10.48550/arxiv." + m[1]};
      else if ((m = block.match(RE.pmcid))) ref = {type: "pmcid", value: "PMC" + m[1]};
      else if ((m = block.match(RE.pmid))) ref = {type: "pmid", value: m[1] || m[2]};
      const line = block.replace(/\s+/g, " ").slice(0, 400);
      const y = block.match(RE.year);
      if (ref) {
        const key = ref.type + ":" + ref.value;
        if (!seen.has(key)) { seen.add(key); refs.push({...ref, key, line, year: y ? +y[1] : null}); }
      } else if (looksLikeReference(block, mode)) noId.push(line);
    }
    return {refs, noId, total: refs.length + noId.length, mode};
  }

  /** One paper, named by DOI, arXiv ID, PMID, PMCID, OpenAlex ID or (as a last resort) its title. */
  function parsePaperId(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    let m;
    if (!t) return null;
    if ((m = t.match(/openalex\.org\/(?:works\/)?(W\d+)/i) || t.match(/^(W\d{4,})$/i))) return {type: "openalex", value: m[1].toUpperCase()};
    if ((m = t.match(RE.doi))) return {type: "doi", value: cleanDoi(m[0])};
    if ((m = t.match(RE.arxiv) || t.match(/^(\d{4}\.\d{4,5})(?:v\d+)?$/))) return {type: "doi", value: "10.48550/arxiv." + m[1]};
    if ((m = t.match(RE.pmcid))) return {type: "pmcid", value: "PMC" + m[1]};
    if ((m = t.match(RE.pmid))) return {type: "pmid", value: m[1] || m[2]};
    if ((m = t.match(/^(\d{5,9})$/))) return {type: "pmid", value: m[1]};
    if (t.length >= 12 && /\p{L}{3}/u.test(t) && !/^https?:\/\//i.test(t)) return {type: "title", value: t.slice(0, 300)};
    return null;
  }

  /** "Henrich et al. (2010). The weirdest people in the world?" */
  function workLine(w) {
    const a = (w.authorships || []).map(x => x.author?.display_name).filter(Boolean);
    const who = !a.length ? "" : a.length === 1 ? a[0] : a.length === 2 ? a.join(" & ") : a[0] + " et al.";
    return [who + (w.publication_year ? ` (${w.publication_year})` : ""), cleanTitle(w.title || w.display_name) || "(untitled)"].filter(Boolean).join(". ").replace(/\.$/, "").trim();
  }

  /* ================================================================== *
   * 2. API client (fetch is injectable for tests)                       *
   * ================================================================== */
  const sleepDefault = ms => new Promise(r => setTimeout(r, ms));
  const chunk = (a, n) => Array.from({length: Math.ceil(a.length / n)}, (_, i) => a.slice(i * n, i * n + n));
  const normDoi = d => (d || "").toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
  const shortId = id => String(id || "").split("/").pop();
  const cleanTitle = t => String(t || "").replace(/<[^>]+>/g, "").replace(/\$([^$]*)\$/g, "$1").replace(/\s+/g, " ").trim();

  function titleSimilarity(a, b) {
    const words = s => (s || "").toLowerCase().replace(/<[^>]+>|\$/g, "").replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
    const A = new Set(words(a)), B = new Set(words(b));
    if (!A.size || !B.size) return 0;
    let m = 0; for (const w of A) if (B.has(w)) m++;
    return 2 * m / (A.size + B.size);
  }

  async function pool(items, n, fn) {
    let i = 0;
    const workers = Array.from({length: Math.min(n, items.length)}, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } });
    await Promise.all(workers);
  }

  function createClient(opts = {}) {
    const f = opts.fetch || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    if (!f) throw new Error("No fetch available");
    const sleep = opts.sleep || sleepDefault;
    const key = (opts.openalexKey || "").trim();
    // Route for OpenAlex: with the visitor's own key straight to OpenAlex (key in the Authorization header);
    // without a key through the operator's proxy (same paths and parameters, no key); with neither, straight to OpenAlex without a key.
    const proxyBase = key ? "" : String(opts.proxyBase || "").trim().replace(/\/+$/, "");
    const oaBase = proxyBase || OA, route = key ? "key" : proxyBase ? "proxy" : "direct";
    let budgetOut = false, titleSearches = 0;
    const checkBudget = () => { if (budgetOut) throw new Error("free_budget_exhausted"); };
    // Contact address of the site operator: NCBI and Crossref ask API clients to identify themselves.
    const contact = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((opts.contact || "").trim()) ? encodeURIComponent(opts.contact.trim()) : "";
    const ncbi = "&tool=re-sources" + (contact ? "&email=" + contact : ""), polite = contact ? "?mailto=" + contact : "";
    let costUsd = 0, requests = 0;

    async function getJSON(url, {oa = false} = {}) {
      let init = null;
      if (oa) {
        checkBudget();
        if (url.startsWith(OA)) url = oaBase + url.slice(OA.length);
        if (key) init = {headers: {Authorization: "Bearer " + key}};
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        let r;
        try { r = await (init ? f(url, init) : f(url)); requests++; }
        catch (e) { if (attempt === 3) throw new Error("network"); await sleep(700 * 2 ** attempt); continue; }
        if (r.status === 404) return null;
        if (r.status === 429) {
          if (oa && route === "proxy") {
            const b = await r.json().catch(() => null);
            if (b && b.error === "free_budget_exhausted") { budgetOut = true; throw new Error("free_budget_exhausted"); }
          }
          await sleep(1200 * 2 ** attempt); continue;
        }
        if (r.status >= 500) { await sleep(800 * 2 ** attempt); continue; }
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        if (oa && j && j.meta && typeof j.meta.cost_usd === "number") costUsd += j.meta.cost_usd;
        return j;
      }
      throw new Error("ratelimit");
    }

    /** PMIDs / PMCIDs -> DOIs via PubMed E-utilities. */
    async function resolvePubMed(refs) {
      const out = new Map(), pmcToPmid = new Map();
      for (const r of refs.filter(r => r.type === "pmcid")) {
        const j = await getJSON(`${EUTILS}/esearch.fcgi?db=pubmed&term=${r.value}[pmcid]&retmode=json${ncbi}`).catch(() => null);
        const id = j?.esearchresult?.idlist?.[0];
        if (id) pmcToPmid.set(r.value, id);
        await sleep(350);
      }
      const pmids = [...new Set([...refs.filter(r => r.type === "pmid").map(r => r.value), ...pmcToPmid.values()])];
      const pmidToDoi = new Map();
      for (const c of chunk(pmids, 150)) {
        const j = await getJSON(`${EUTILS}/esummary.fcgi?db=pubmed&id=${c.join(",")}&retmode=json${ncbi}`).catch(() => null);
        for (const uid of j?.result?.uids || []) {
          const doi = (j.result[uid].articleids || []).find(a => a.idtype === "doi")?.value;
          if (doi) pmidToDoi.set(uid, cleanDoi(doi));
        }
        await sleep(350);
      }
      for (const r of refs) {
        const pmid = r.type === "pmid" ? r.value : pmcToPmid.get(r.value);
        if (pmid && pmidToDoi.has(pmid)) out.set(r.key, pmidToDoi.get(pmid));
      }
      return out;
    }

    async function titleFor(doi) {
      if (!doi.startsWith("10.48550/")) {
        const cr = await getJSON(`https://api.crossref.org/works/${encodeURI(doi)}${polite}`).catch(() => null);
        const t = cr?.message?.title?.[0];
        if (t) return t;
      }
      const dc = await getJSON(`https://api.datacite.org/dois/${encodeURI(doi)}`).catch(() => null);
      return dc?.data?.attributes?.titles?.[0]?.title || null;
    }

    /** Title match; accepted only with >= 0.85 word overlap and, if the reference has a year, |year difference| <= 2. */
    async function titleFallback(doi, year, fields = WORK_FIELDS) {
      checkBudget();   // no Crossref/DataCite lookups once the shared free budget is gone
      const title = await titleFor(doi);
      return title ? titleSearch(title, year, fields) : null;
    }

    async function titleSearch(title, year, fields = WORK_FIELDS) {
      const q = title.replace(/[,:|()"]/g, " ").replace(/\s+/g, " ").slice(0, 200);
      titleSearches++;
      const res = await getJSON(`${OA}/works?filter=${encodeURIComponent("title.search:" + q)}&per_page=5&select=${fields}`, {oa: true}).catch(() => null);
      let best = null, score = 0;
      for (const w of res?.results || []) {
        if (year && w.publication_year && Math.abs(w.publication_year - year) > 2) continue;
        const s = titleSimilarity(title, w.title || w.display_name);
        if (s > score) { best = w; score = s; }
      }
      return best && score >= 0.85 ? {...best, _match: "title", _matchScore: score} : null;
    }

    async function fetchWorks(dois, yearOf = () => null, tick = () => {}) {
      const found = new Map();
      for (const c of chunk(dois, 40)) {
        const filter = "doi:" + c.map(d => "https://doi.org/" + d).join("|");
        const j = await getJSON(`${OA}/works?filter=${encodeURIComponent(filter)}&per_page=50&select=${WORK_FIELDS}`, {oa: true}).catch(() => null);
        for (const w of j?.results || []) found.set(normDoi(w.doi), {...w, _match: "doi"});
        tick(c.length * 0.6);
      }
      for (const d of dois.filter(d => !found.has(d))) {
        let w = await getJSON(`${OA}/works/https://doi.org/${encodeURI(d)}?select=${WORK_FIELDS}`, {oa: true}).catch(() => null);
        w = w ? {...w, _match: "doi"} : await titleFallback(d, yearOf(d)).catch(() => null);
        if (w) found.set(d, w);
        tick(0.6);
      }
      return fullAuthorLists(found);
    }

    /** List responses cut author lists at 100: re-fetch those works individually (single lookups are free). */
    async function fullAuthorLists(found) {
      for (const [d, w] of found) {
        if (!w.is_authors_truncated) continue;
        const full = await getJSON(`${OA}/works/${shortId(w.id)}?select=id,authorships,is_authors_truncated`, {oa: true}).catch(() => null);
        // If the single record is cut as well (OpenAlex caps author lists at 100 in newer data versions), the reference is flagged.
        const cut = !full?.authorships?.length || full.is_authors_truncated === true || (full.authorships.length === 100 && (w.authorships || []).length === 100);
        found.set(d, {...w, authorships: full?.authorships?.length ? full.authorships : w.authorships, _fullAuthors: !cut, _authorsCut: cut});
      }
      return found;
    }

    /** Works by OpenAlex ID (the form in which OpenAlex stores a paper's reference list). */
    async function fetchWorksById(ids, tick = () => {}) {
      const found = new Map();
      for (const c of chunk(ids, 50)) {
        const j = await getJSON(`${OA}/works?filter=${encodeURIComponent("openalex:" + c.join("|"))}&per_page=50&select=${WORK_FIELDS}`, {oa: true}).catch(() => null);
        for (const w of j?.results || []) found.set(shortId(w.id), {...w, _match: "openalex"});
        tick(c.length * 0.6);
      }
      return fullAuthorLists(found);
    }

    /**
     * Looks up one paper and the reference list OpenAlex holds for it.
     * @returns {{id, doi, title, year, type, line, match, referenced: string[], listed: number|null}|null}
     * `listed` is the number of references the publisher deposited at Crossref, if known; it can be larger than `referenced.length`.
     */
    async function fetchPaper(pid) {
      const one = path => getJSON(`${OA}/works/${path}?select=${PAPER_FIELDS}`, {oa: true}).catch(() => null);
      let w = null, match = pid.type;
      if (pid.type === "openalex") w = await one(pid.value);
      else if (pid.type === "doi") {
        w = await one("https://doi.org/" + encodeURI(pid.value));
        if (!w) { w = await titleFallback(pid.value, null, PAPER_FIELDS).catch(() => null); if (w) match = "title"; }
      } else if (pid.type === "pmid" || pid.type === "pmcid") {
        w = await one(pid.type + ":" + pid.value);
        if (!w) {
          const key = pid.type + ":" + pid.value, doi = (await resolvePubMed([{...pid, key}])).get(key);
          if (doi) w = await one("https://doi.org/" + encodeURI(doi));
        }
      } else if (pid.type === "title") w = await titleSearch(pid.value, null, PAPER_FIELDS).catch(() => null);
      checkBudget();
      if (!w) return null;
      const doi = normDoi(w.doi) || null;
      let listed = null;
      if (doi && !doi.startsWith("10.48550/")) {
        const cr = await getJSON(`https://api.crossref.org/works/${encodeURI(doi)}${polite}`).catch(() => null);
        const n = cr?.message?.["reference-count"];
        if (typeof n === "number") listed = n;
      }
      return {id: shortId(w.id), doi, title: cleanTitle(w.title || w.display_name), year: w.publication_year || null, type: w.type || null,
        line: workLine(w), match, referenced: [...new Set((w.referenced_works || []).map(shortId).filter(Boolean))], listed};
    }

    async function fetchAuthors(ids, tick = () => {}) {
      const out = new Map();
      for (const c of chunk(ids, 50)) {
        const j = await getJSON(`${OA}/authors?filter=${encodeURIComponent("openalex:" + c.join("|"))}&per_page=50&select=${AUTHOR_FIELDS}`, {oa: true}).catch(() => null);
        for (const a of j?.results || []) out.set(shortId(a.id), a);
        for (const id of c.filter(id => !out.has(id))) {
          const a = await getJSON(`${OA}/authors/${id}`, {oa: true}).catch(() => null);
          if (a) out.set(id, a);
        }
        tick(c.length);
      }
      return out;
    }

    /** Precise profiles: number of each author's works per primary field (one grouped query per author). */
    async function fetchAuthorWorkFields(ids, tick = () => {}) {
      const out = new Map();
      await pool(ids, 3, async id => {
        const j = await getJSON(`${OA}/works?filter=author.id:${id}&group_by=primary_topic.field.id`, {oa: true}).catch(() => null);
        if (j?.group_by) {
          const m = {};
          for (const g of j.group_by) if (g.key && g.key !== "unknown" && g.key_display_name) m[g.key_display_name] = g.count;
          out.set(id, m);
        }
        tick(1);
      });
      checkBudget();
      return out;
    }

    /**
     * Pipeline for the reference list of one paper (from fetchPaper). Returns what collect() returns, plus `parsed`:
     * one entry per reference OpenAlex links, so aggregate() works unchanged.
     */
    async function collectPaper(paper, onProgress = () => {}, {precision = "fast"} = {}) {
      let done = 0, total = paper.referenced.length * 1.6 + 1;
      const tick = n => { done += n; onProgress(Math.min(1, done / total)); };
      const byId = await fetchWorksById(paper.referenced, tick);
      const works = new Map(), refDoi = new Map(), refs = [];
      for (const id of paper.referenced) {
        const w = byId.get(id), key = "openalex:" + id, handle = w ? normDoi(w.doi) || id : id;
        refs.push({type: "openalex", value: id, key, line: w ? workLine(w) : "https://openalex.org/" + id, year: w?.publication_year || null});
        refDoi.set(key, handle);
        if (w) works.set(handle, w);
      }
      const ids = [...new Set([...works.values()].flatMap(w => sampleAuthorships(w.authorships || []).map(x => shortId(x.author?.id)).filter(Boolean)))];
      total = done + ids.length * (precision === "precise" ? 2 : 1) + 1;
      const authors = await fetchAuthors(ids, tick);
      const workFields = precision === "precise" ? await fetchAuthorWorkFields(ids, tick) : null;
      checkBudget();
      onProgress(1);
      return {parsed: {refs, noId: [], total: refs.length, mode: "paper"}, refDoi, works, authors, workFields, precision, stats: {requests, costUsd}};
    }

    /** Full pipeline. precision: "fast" (top-5 topics per author) or "precise" (all works per author). */
    async function collect(parsed, onProgress = () => {}, {precision = "fast"} = {}) {
      let done = 0, total = parsed.refs.length * 1.6 + 1;
      const tick = n => { done += n; onProgress(Math.min(1, done / total)); };
      const pm = parsed.refs.some(r => r.type !== "doi") ? await resolvePubMed(parsed.refs) : new Map();
      const refDoi = new Map(parsed.refs.map(r => [r.key, r.type === "doi" ? r.value : pm.get(r.key) || null]));
      const yearByDoi = new Map(parsed.refs.map(r => [refDoi.get(r.key), r.year]));
      const dois = [...new Set([...refDoi.values()].filter(Boolean))];
      const works = await fetchWorks(dois, d => yearByDoi.get(d), tick);
      const ids = [...new Set([...works.values()].flatMap(w => sampleAuthorships(w.authorships || []).map(x => shortId(x.author?.id)).filter(Boolean)))];
      total = done + ids.length * (precision === "precise" ? 2 : 1) + 1;
      const authors = await fetchAuthors(ids, tick);
      const workFields = precision === "precise" ? await fetchAuthorWorkFields(ids, tick) : null;
      checkBudget();
      onProgress(1);
      return {refDoi, works, authors, workFields, precision, stats: {requests, costUsd}};
    }

    return {getJSON, resolvePubMed, fetchWorks, fetchWorksById, fetchPaper, fetchAuthors, fetchAuthorWorkFields, titleFallback, titleSearch, collect, collectPaper, route, get stats() { return {requests, costUsd, titleSearches}; }};
  }

  /* ================================================================== *
   * 3. Algorithm                                                        *
   * ================================================================== */
  function sampleAuthorships(list, max = MAX_TEAM_PROFILE) {
    const a = list.filter(x => x.author?.id);
    if (a.length <= max) return a;
    const step = a.length / max;
    return Array.from({length: max}, (_, i) => a[Math.floor(i * step)]);
  }

  /** Field profile of an author: from all works (precise) if available, else from the top topics OpenAlex lists. */
  function authorProfile(author, workFieldCounts) {
    const fields = {}, subfields = {};
    let tf = 0, ts = 0, source = "topics";
    if (workFieldCounts && Object.keys(workFieldCounts).length) {
      source = "works";
      for (const [k, n] of Object.entries(workFieldCounts)) { fields[k] = (fields[k] || 0) + n; tf += n; }
    } else {
      for (const t of author?.topics || []) {
        const n = t.count > 0 ? t.count : 1, fn = t.field?.display_name;
        if (fn) { fields[fn] = (fields[fn] || 0) + n; tf += n; }
      }
    }
    for (const t of author?.topics || []) {
      const n = t.count > 0 ? t.count : 1, sn = t.subfield?.display_name;
      if (sn) { subfields[sn] = (subfields[sn] || 0) + n; ts += n; }
    }
    if (!tf) return {fields: {Unknown: 1}, subfields: {}, known: false, source: "none"};
    for (const k in fields) fields[k] /= tf;
    for (const k in subfields) subfields[k] /= ts;
    return {fields, subfields, known: true, source};
  }

  const addInto = (acc, dist, w) => { for (const k in dist) acc[k] = (acc[k] || 0) + dist[k] * w; };
  const sortDesc = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
  const normalise = o => { const t = Object.values(o).reduce((a, b) => a + b, 0) || 1; return sortDesc(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / t]))); };

  function authorPlaces(authorship, record) {
    const inst = (authorship.institutions || []).filter(i => i.display_name);
    let cc = authorship.countries?.length ? authorship.countries : [...new Set(inst.map(i => i.country_code).filter(Boolean))];
    if (inst.length || cc.length) return {inst, cc: cc.length ? cc : ["??"], source: "paper"};
    const lkAll = record?.last_known_institutions || [], lk = lkAll.filter(i => i.display_name);
    cc = [...new Set(lkAll.map(i => i.country_code).filter(Boolean))];
    return lk.length || cc.length ? {inst: lk, cc: cc.length ? cc : ["??"], source: "last known"} : {inst: [], cc: ["??"], source: "unknown"};
  }

  /** Deterministic PRNG (mulberry32) so bootstrap and layout are reproducible. */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** Percentile bootstrap over references: how much do the shares depend on which references were cited? */
  function bootstrap(contribs, B = 1000, seed = 42) {
    const n = contribs.length; if (n < 2) return {};
    const keys = [...new Set(contribs.flatMap(c => Object.keys(c.v)))], r = rng(seed), sims = Object.fromEntries(keys.map(k => [k, []]));
    for (let b = 0; b < B; b++) {
      const acc = {}; let W = 0;
      for (let i = 0; i < n; i++) { const c = contribs[Math.floor(r() * n)]; W += c.w; for (const k in c.v) acc[k] = (acc[k] || 0) + c.v[k]; }
      for (const k of keys) sims[k].push((acc[k] || 0) / (W || 1));
    }
    const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); const i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
    return Object.fromEntries(keys.map(k => [k, [q(sims[k], 0.025), q(sims[k], 0.975)]]));
  }

  /**
   * weighting "reference": each matched reference has weight 1, split equally among its authors (and their institutions/countries).
   * weighting "author":    each authorship has weight 1.
   */
  function aggregate({parsed, refDoi, works, authors, workFields}, {weighting = "reference", bootstrapB = 1000} = {}) {
    const F = {}, S = {}, C = {}, I = {}, T = {}, topicF = {}, D = {};
    let dW = 0, allW = 0; const agree = {n: 0, same: 0}, agPub = {}, agDept = {};
    const references = [], rows = [], uniq = new Set(), seenWork = new Set(), contribs = [];
    const authorRefs = new Map(); // id -> {name, refs:Set, fieldsMain, inst:Counter}
    let sampledRefs = 0, cutRefs = 0, profileSources = {works: 0, topics: 0, none: 0};
    for (const ref of parsed.refs) {
      const doi = refDoi.get(ref.key), w = doi && works.get(doi);
      if (!w) { references.push({ref, doi, matched: false}); continue; }
      const wid = w.id || doi;
      if (seenWork.has(wid)) { references.push({ref, doi, matched: false, reason: "duplicate"}); continue; }
      seenWork.add(wid);
      const title = cleanTitle(w.title || w.display_name) || "(untitled)";
      const all = (w.authorships || []).filter(x => x.author?.id), au = sampleAuthorships(all);
      if (!au.length) { references.push({ref, doi, matched: false, reason: "no authors"}); continue; }
      if (au.length < all.length) sampledRefs++;
      if (w._authorsCut) cutRefs++;
      const own = {}, refW = weighting === "author" ? all.length : 1, wt = refW / au.length, cv = {};
      for (const x of au) {
        const id = shortId(x.author.id); uniq.add(id);
        const rec = authors.get(id), prof = authorProfile(rec, workFields?.get(id));
        profileSources[prof.source] = (profileSources[prof.source] || 0) + 1;
        addInto(own, prof.fields, 1 / au.length); addInto(F, prof.fields, wt); addInto(cv, prof.fields, wt); addInto(S, prof.subfields, wt);
        const dept = departmentFields(x.raw_affiliation_strings);
        allW += wt;
        if (dept) {
          addInto(D, dept.fields, wt); dW += wt;
          if (prof.known) {
            agree.n++; const pm = Object.entries(prof.fields).sort((a, b) => b[1] - a[1])[0][0]; if (dept.fields[pm]) agree.same++;
            agPub[pm] = (agPub[pm] || 0) + 1; for (const f in dept.fields) agDept[f] = (agDept[f] || 0) + 1;
          }
        }
        const pl = authorPlaces(x, rec);
        for (const c of pl.cc) C[c] = (C[c] || 0) + wt / pl.cc.length;
        const insts = pl.inst.length ? pl.inst : [{display_name: "Unknown", type: "unknown"}];
        for (const i of insts) {
          const k = i.display_name + (i.country_code ? ` (${i.country_code})` : "");
          I[k] = (I[k] || 0) + wt / insts.length;
          const ty = i.type || "unknown"; T[ty] = (T[ty] || 0) + wt / insts.length;
        }
        const ar = authorRefs.get(id) || {id, name: x.author.display_name || id, refs: new Set(), fields: prof.fields, inst: {}};
        ar.refs.add(wid); for (const i of pl.inst) ar.inst[i.display_name] = (ar.inst[i.display_name] || 0) + 1;
        authorRefs.set(id, ar);
        rows.push({
          doi, title, year: w.publication_year ?? "", author: x.author.display_name || "", openalex_id: id,
          orcid: x.author.orcid || rec?.orcid || "", position: x.author_position || "",
          institutions: pl.inst.map(i => i.display_name).join("; "), institution_types: pl.inst.map(i => i.type || "").join("; "),
          countries: pl.cc.join("; "), place_source: pl.source, profile_source: prof.source,
          fields: Object.entries(prof.fields).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(6)}`).join("; "),
          dept_fields: dept ? Object.keys(dept.fields).join("; ") : "", dept_source: dept ? dept.source : "",
          raw_affiliation: (x.raw_affiliation_strings || []).join(" | "),
          weight: wt
        });
      }
      contribs.push({w: refW, v: cv});
      const topic = w.primary_topic?.field?.display_name || "";
      if (topic) topicF[topic] = (topicF[topic] || 0) + 1;
      references.push({ref, doi, wid, matched: true, match: w._match, title, year: w.publication_year, nAuthors: all.length,
        sampled: au.length < all.length, authorIds: au.map(x => shortId(x.author.id)), fields: normalise(own), topicField: topic});
    }
    const matched = references.filter(r => r.matched), fields = normalise(F);
    return {
      version: VERSION, weighting, precision: workFields ? "precise" : "fast", parseMode: parsed.mode,
      counts: {
        total: parsed.total, withId: parsed.refs.length, matched: matched.length, authors: uniq.size,
        fields: Object.entries(fields).filter(([k, v]) => k !== "Unknown" && v >= 0.01).length,
        countries: Object.keys(C).filter(c => c !== "??").length,
        institutions: Object.keys(I).filter(k => k !== "Unknown").length, sampledRefs, cutRefs, profileSources
      },
      fields, fieldCI: bootstrapB ? bootstrap(contribs, bootstrapB) : {},
      departments: {fields: normalise(D), coverage: allW ? dW / allW : 0, agreement: agreementStats(agree, agPub, agDept)},
      domains: (() => { const roll = o => { const r = {}; for (const [k, v] of Object.entries(o)) { const d = DOMAIN_OF[k] || "Unknown"; r[d] = (r[d] || 0) + v; } return normalise(r); }; return {publications: roll(fields), departments: roll(normalise(D))}; })(),
      subfields: normalise(S), countries: normalise(C), institutions: normalise(I), sectors: normalise(T), topicFields: normalise(topicF),
      references, rows, authorRefs,
      unmatched: references.filter(r => !r.matched && r.reason !== "duplicate").map(r => r.ref.line),
      duplicates: references.filter(r => r.reason === "duplicate").map(r => r.ref.line),
      noId: parsed.noId
    };
  }

  /* ================================================================== *
   * 3b. Department lens: field from the affiliation text on the paper   *
   * ================================================================== */
  const DOMAIN_OF = {
    "Agricultural and Biological Sciences": "Life Sciences", "Biochemistry, Genetics and Molecular Biology": "Life Sciences", "Immunology and Microbiology": "Life Sciences", "Neuroscience": "Life Sciences", "Pharmacology, Toxicology and Pharmaceutics": "Life Sciences",
    "Arts and Humanities": "Social Sciences", "Business, Management and Accounting": "Social Sciences", "Decision Sciences": "Social Sciences", "Economics, Econometrics and Finance": "Social Sciences", "Psychology": "Social Sciences", "Social Sciences": "Social Sciences",
    "Chemical Engineering": "Physical Sciences", "Chemistry": "Physical Sciences", "Computer Science": "Physical Sciences", "Earth and Planetary Sciences": "Physical Sciences", "Energy": "Physical Sciences", "Engineering": "Physical Sciences", "Environmental Science": "Physical Sciences", "Materials Science": "Physical Sciences", "Mathematics": "Physical Sciences", "Physics and Astronomy": "Physical Sciences",
    "Medicine": "Health Sciences", "Nursing": "Health Sciences", "Veterinary": "Health Sciences", "Dentistry": "Health Sciences", "Health Professions": "Health Sciences"
  };
  // Ordered: more specific patterns first. Fields follow the OpenAlex/ASJC field names.
  // A unit can match several rules ("Psychology and Neuroscience"): the text a rule matched is removed before the next rule is tried,
  // so "Chemical Engineering" does not also count as Chemistry and Engineering.
  const DEPT_RULES = [
    [/chemical engineering/i, "Chemical Engineering"], [/biomedical engineering|bioengineering/i, "Engineering"],
    [/electrical engineering and computer|\bEECS\b|computer science|computing|informati|artificial intelligence|machine learning|data science|robotics|\bAI\b/i, "Computer Science"],
    [/psychiatr/i, "Medicine"], [/neurolog(y|ical)\b|neurosurg/i, "Medicine"],
    [/neuroscien|neuro[- ]?imag|brain (and|&) (cognitive|mind)|brain sciences?\b|brain research/i, "Neuroscience"],
    [/psycholog|cognitive science|cognitive sciences|behaviou?ral science|(human|child) development/i, "Psychology"],
    [/biostatist|statistic|mathemat/i, "Mathematics"],
    [/physics|astronom|astrophys/i, "Physics and Astronomy"],
    [/biochem|genetic|genomic|molecular biology|cell biology/i, "Biochemistry, Genetics and Molecular Biology"],
    [/immunolog|microbio/i, "Immunology and Microbiology"], [/pharma|toxicolog/i, "Pharmacology, Toxicology and Pharmaceutics"],
    [/nursing/i, "Nursing"], [/dental|dentistry/i, "Dentistry"], [/veterinar/i, "Veterinary"],
    [/physiotherap|occupational therap|speech (and language )?(therapy|patholog)|speech[- ](language|and hearing)|communication (sciences? (and|&) )?disorders|audiolog|rehabilitation/i, "Health Professions"],
    [/medicine|medical|clinical|surgery|pediatric|paediatric|oncolog|epidemiolog|public health|cardiolog|radiolog|hospital|health sciences?/i, "Medicine"],
    [/chemi/i, "Chemistry"], [/materials/i, "Materials Science"], [/energy/i, "Energy"],
    [/environment/i, "Environmental Science"], [/geolog|earth (and|&) |geoscien|planetary|ocean/i, "Earth and Planetary Sciences"],
    [/ecolog|zoolog|botan|plant |evolution|biolog|agricultur/i, "Agricultural and Biological Sciences"],
    [/engineering/i, "Engineering"],
    [/econom|finance/i, "Economics, Econometrics and Finance"], [/decision science|operations research/i, "Decision Sciences"],
    [/business|management|marketing|accounting/i, "Business, Management and Accounting"],
    [/philosoph|history|historical|literatur|linguistic|languages?\b|music|\bart\b|arts\b|religio|theolog|classics|humanities/i, "Arts and Humanities"],
    [/sociolog|politic|\blaw\b|legal|education|anthropolog|communication|media|geograph|demograph|policy|library|information science|international relations|gender|social science/i, "Social Sciences"]
  ];
  // Unit markers by specificity: a department beats the school or faculty it belongs to.
  const DEPT_LEVELS = [
    /\b(department|dept\.?|division of|laborator|lab\b|unit\b|group\b|program(me)? in|centre for|center for|institute (of|for)|institut (für|de|d')|lehrstuhl|arbeitsbereich|abteilung|département|departamento|dipartimento|laboratoire|laboratorio)/i,
    /\b(school of|faculty of|graduate school|college of|fakultät|fachbereich|faculté|facultad|facoltà|scuola di)/i
  ];

  /**
   * Agreement between an author's main publication field and their department field(s), over authorships that have both.
   * `expected` is the agreement two independent labellings with the same marginals would reach by chance; kappa = (observed - expected) / (1 - expected).
   */
  function agreementStats({n, same}, pub, dept) {
    if (!n) return {n: 0, same: 0, expected: 0, kappa: null};
    let e = 0; for (const f in pub) e += (pub[f] / n) * ((dept[f] || 0) / n);
    e = Math.min(1, e);
    return {n, same, expected: e, kappa: e < 1 ? (same / n - e) / (1 - e) : null};
  }

  /** Fields named by department-like parts of affiliation strings, e.g. "Department of Psychology, University of X". */
  function departmentFields(rawStrings) {
    const levels = [new Set(), new Set()], ai = new Set();
    for (const raw of rawStrings || []) {
      for (const seg of String(raw).split(/[|,;]| and (?=department|dept|school|faculty|institute)/i)) {
        const t = seg.trim(); if (!t) continue;
        const lvl = DEPT_LEVELS.findIndex(re => re.test(t));
        const target = lvl >= 0 ? levels[lvl] : /\bAI\b|artificial intelligence|machine learning/i.test(t) ? ai : null;
        if (!target) continue;
        let rest = t;
        for (const [re, field] of DEPT_RULES) if (re.test(rest)) { target.add(field); rest = rest.replace(new RegExp(re.source, "gi"), " "); }
      }
    }
    const pick = levels[0].size ? [levels[0], "department"] : levels[1].size ? [levels[1], "school or faculty"] : ai.size ? [ai, "organisation name"] : null;
    if (!pick) return null;
    const found = [...pick[0]];
    return {fields: Object.fromEntries(found.map(f => [f, 1 / found.length])), source: pick[1]};
  }

  /* ================================================================== *
   * 4. Co-author network                                                *
   * ================================================================== */

  /** Louvain community detection on a weighted undirected graph. Deterministic (fixed node order). */
  function louvain(n, edges) {
    let comm = Array.from({length: n}, (_, i) => i);
    let nodes = n, E = edges.map(e => ({s: e.s, t: e.t, w: e.w}));
    let mapping = Array.from({length: n}, (_, i) => i); // original node -> current super-node
    for (let level = 0; level < 20; level++) {
      const adj = Array.from({length: nodes}, () => new Map()), k = new Array(nodes).fill(0);
      let m2 = 0;
      for (const {s, t, w} of E) {
        adj[s].set(t, (adj[s].get(t) || 0) + w); if (s !== t) adj[t].set(s, (adj[t].get(s) || 0) + w);
        k[s] += w; k[t] += w; m2 += 2 * w;
      }
      if (!m2) break;
      const c = Array.from({length: nodes}, (_, i) => i), tot = k.slice();
      let moved = true, any = false, guard = 0;
      while (moved && guard++ < 100) {
        moved = false;
        for (let i = 0; i < nodes; i++) {
          const ci = c[i], links = new Map();
          for (const [j, w] of adj[i]) if (j !== i) links.set(c[j], (links.get(c[j]) || 0) + w);
          tot[ci] -= k[i];
          let best = ci, gain = (links.get(ci) || 0) - tot[ci] * k[i] / m2;
          for (const [cj, w] of links) { const g = w - tot[cj] * k[i] / m2; if (g > gain + 1e-12) { gain = g; best = cj; } }
          tot[best] += k[i];
          if (best !== ci) { c[i] = best; moved = true; any = true; }
        }
      }
      const ids = [...new Set(c)], idx = new Map(ids.map((v, i) => [v, i]));
      mapping = mapping.map(sn => idx.get(c[sn]));
      if (!any) break;
      const agg = new Map();
      for (const {s, t, w} of E) { const a = idx.get(c[s]), b = idx.get(c[t]), key = a < b ? a + "," + b : b + "," + a; agg.set(key, (agg.get(key) || 0) + w); }
      E = [...agg].map(([key, w]) => { const [s, t] = key.split(",").map(Number); return {s, t, w}; });
      nodes = ids.length;
    }
    // renumber communities by size (largest = 0)
    const size = {}; for (const x of mapping) size[x] = (size[x] || 0) + 1;
    const order = Object.keys(size).map(Number).sort((a, b) => size[b] - size[a] || a - b), rank = new Map(order.map((v, i) => [v, i]));
    comm = mapping.map(x => rank.get(x));
    return comm;
  }

  function modularity(n, edges, comm) {
    const k = new Array(n).fill(0); let m2 = 0, inW = 0;
    for (const {s, t, w} of edges) { k[s] += w; k[t] += w; m2 += 2 * w; if (comm[s] === comm[t]) inW += 2 * w; }
    if (!m2) return 0;
    const tot = {}; for (let i = 0; i < n; i++) tot[comm[i]] = (tot[comm[i]] || 0) + k[i];
    return inW / m2 - Object.values(tot).reduce((a, x) => a + (x / m2) ** 2, 0);
  }

  /** Fruchterman–Reingold layout with a seeded start; returns positions in [0,1]². */
  function layout(n, edges, {iterations = 300, seed = 7} = {}) {
    const r = rng(seed), P = Array.from({length: n}, () => [r(), r()]);
    if (n === 1) return [[0.5, 0.5]];
    const k = Math.sqrt(1 / n) * 0.9;
    for (let it = 0; it < iterations; it++) {
      const temp = 0.1 * (1 - it / iterations) + 0.002, D = Array.from({length: n}, () => [0, 0]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        let dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = Math.hypot(dx, dy) || 1e-4;
        const f = k * k / d; dx /= d; dy /= d;
        D[i][0] += dx * f; D[i][1] += dy * f; D[j][0] -= dx * f; D[j][1] -= dy * f;
      }
      for (const {s, t, w} of edges) {
        let dx = P[s][0] - P[t][0], dy = P[s][1] - P[t][1], d = Math.hypot(dx, dy) || 1e-4;
        const f = d * d / k * Math.min(3, 1 + Math.log(w)); dx /= d; dy /= d;
        D[s][0] -= dx * f; D[s][1] -= dy * f; D[t][0] += dx * f; D[t][1] += dy * f;
      }
      for (let i = 0; i < n; i++) {
        D[i][0] += (0.5 - P[i][0]) * 0.05 * n * k; D[i][1] += (0.5 - P[i][1]) * 0.05 * n * k; // gravity keeps components together
        const d = Math.hypot(D[i][0], D[i][1]) || 1e-9, s = Math.min(d, temp) / d;
        P[i][0] += D[i][0] * s; P[i][1] += D[i][1] * s;
      }
    }
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), sc = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
    return P.map(([x, y]) => [(x - x0) / sc, (y - y0) / sc]);
  }

  /** Lays out each connected component on its own and packs them into rows (largest first), filling a w:h box. */
  function packedLayout(n, edges, {aspect = 1.6, seed = 7} = {}) {
    if (!n) return [];
    const parent = Array.from({length: n}, (_, i) => i), find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
    for (const e of edges) parent[find(e.s)] = find(e.t);
    const groups = {}; for (let i = 0; i < n; i++) (groups[find(i)] = groups[find(i)] || []).push(i);
    const comps = Object.values(groups).sort((a, b) => b.length - a.length || a[0] - b[0]);
    const cells = comps.map(c => ({c, s: c.length === 1 ? 0.7 : Math.sqrt(c.length) * 1.15}));
    const area = cells.reduce((a, x) => a + x.s * x.s, 0), rowW = Math.max(Math.sqrt(area * aspect) * 1.05, cells[0].s);
    let x = 0, y = 0, rowH = 0; const pos = new Array(n);
    for (const cell of cells) {
      if (x + cell.s > rowW + 1e-9 && x > 0) { x = 0; y += rowH; rowH = 0; }
      const idx = new Map(cell.c.map((v, i) => [v, i]));
      const sub = edges.filter(e => idx.has(e.s) && idx.has(e.t)).map(e => ({s: idx.get(e.s), t: idx.get(e.t), w: e.w}));
      const P = layout(cell.c.length, sub, {seed});
      const pad = cell.c.length === 1 ? 0.5 : 0.14;
      cell.c.forEach((v, i) => { pos[v] = [x + cell.s * (pad + (1 - 2 * pad) * (cell.c.length === 1 ? 0 : P[i][0])), y + cell.s * (pad + (1 - 2 * pad) * (cell.c.length === 1 ? 0 : P[i][1]))]; });
      x += cell.s; rowH = Math.max(rowH, cell.s);
    }
    const W = Math.max(...pos.map(p => p[0])) || 1, H = Math.max(...pos.map(p => p[1])) || 1, m0 = Math.min(...pos.map(p => p[0])), m1 = Math.min(...pos.map(p => p[1]));
    return pos.map(([px, py]) => [(px - m0) / ((W - m0) || 1), (py - m1) / ((H - m1) || 1)]);
  }

  /**
   * Co-authorship among the authors of the cited references.
   * Edge weight = number of cited references two authors wrote together. Teams > maxTeam are left out.
   */
  function coauthorNetwork(res, {maxTeam = MAX_TEAM_NETWORK, minRefs = 1} = {}) {
    const refs = res.references.filter(r => r.matched && r.authorIds.length <= maxTeam);
    const excluded = res.references.filter(r => r.matched && r.authorIds.length > maxTeam).map(r => ({title: r.title, n: r.nAuthors}));
    const nRefs = new Map();
    for (const r of refs) for (const id of new Set(r.authorIds)) nRefs.set(id, (nRefs.get(id) || 0) + 1);
    let ids = [...nRefs.keys()];
    if (minRefs > 1) {
      const keep = new Set(ids.filter(id => nRefs.get(id) >= minRefs));
      for (const r of refs) { const a = r.authorIds.filter(id => nRefs.has(id)); if (a.some(id => keep.has(id))) a.forEach(id => keep.add(id)); }
      ids = ids.filter(id => keep.has(id));
    }
    const index = new Map(ids.map((id, i) => [id, i])), pair = new Map();
    for (const r of refs) {
      const a = [...new Set(r.authorIds)].filter(id => index.has(id)).map(id => index.get(id)).sort((x, y) => x - y);
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const key = a[i] + "," + a[j]; pair.set(key, (pair.get(key) || 0) + 1); }
    }
    const edges = [...pair].map(([key, w]) => { const [s, t] = key.split(",").map(Number); return {s, t, w}; });
    const comm = louvain(ids.length, edges), pos = packedLayout(ids.length, edges);
    const nodes = ids.map((id, i) => {
      const a = res.authorRefs.get(id) || {name: id, fields: {Unknown: 1}, inst: {}};
      const field = Object.entries(a.fields).sort((x, y) => y[1] - x[1])[0]?.[0] || "Unknown";
      const inst = Object.entries(a.inst).sort((x, y) => y[1] - x[1])[0]?.[0] || "";
      return {id, name: a.name, refs: nRefs.get(id), field, institution: inst, cluster: comm[i], x: pos[i][0], y: pos[i][1]};
    });
    // components
    const parent = ids.map((_, i) => i), find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
    for (const e of edges) parent[find(e.s)] = find(e.t);
    const components = new Set(ids.map((_, i) => find(i))).size;
    const clusters = {};
    for (const nd of nodes) (clusters[nd.cluster] = clusters[nd.cluster] || []).push(nd);
    const clusterList = Object.entries(clusters).map(([c, m]) => ({cluster: +c, size: m.length,
      members: m.sort((a, b) => b.refs - a.refs).map(x => x.name), refs: new Set(refs.filter(r => r.authorIds.some(id => m.some(x => x.id === id))).map(r => r.wid)).size}))
      .sort((a, b) => b.size - a.size);
    return {
      nodes, edges, excluded, components, modularity: modularity(ids.length, edges, comm), clusters: clusterList,
      // recurring authors are counted over ALL matched references, including large teams left out of the drawing
      recurring: [...res.authorRefs.values()].filter(a => a.refs.size > 1).map(a => ({id: a.id, name: a.name, refs: a.refs.size,
        field: Object.entries(a.fields).sort((x, y) => y[1] - x[1])[0]?.[0] || "Unknown"})).sort((a, b) => b.refs - a.refs || a.name.localeCompare(b.name)),
      strongPairs: edges.filter(e => e.w > 1).sort((a, b) => b.w - a.w).map(e => ({a: nodes[e.s].name, b: nodes[e.t].name, refs: e.w}))
    };
  }

  /* ================================================================== *
   * 4b. Timeline                                                        *
   * ================================================================== */
  const quantile = (sorted, p) => { if (!sorted.length) return null; const i = (sorted.length - 1) * p, lo = Math.floor(i); return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo); };

  /**
   * Publication years of the matched references, seen from the year of the citing work.
   * Price index (Price, 1970): share of references at most 5 years older than the citing work (age 0–5).
   */
  function timeline(res, citingYear = new Date().getFullYear()) {
    const items = (res.references || []).filter(r => r.matched && Number.isFinite(r.year)).map(r => ({title: r.title, doi: r.doi, year: r.year, age: citingYear - r.year,
      field: Object.entries(r.fields).sort((a, b) => b[1] - a[1])[0]?.[0] || "Unknown"})).sort((a, b) => a.year - b.year);
    const ys = items.map(i => i.year), n = ys.length;
    if (!n) return {n: 0, items, citingYear};
    // Price index: references published in the five years up to and including the citing year (age 0-4). The six-year window (age 0-5) is kept for comparison.
    const recent = items.filter(i => i.age <= 4).length, recent6 = items.filter(i => i.age <= 5).length, old = items.filter(i => i.age > 10).length, future = items.filter(i => i.age < 0).length;
    const byDecade = {}; for (const y of ys) { const d = Math.floor(y / 10) * 10; byDecade[d] = (byDecade[d] || 0) + 1; }
    return {n, items, citingYear, min: ys[0], max: ys[n - 1], median: quantile(ys, 0.5), q1: quantile(ys, 0.25), q3: quantile(ys, 0.75),
      medianAge: citingYear - quantile(ys, 0.5), priceIndex: recent / n, priceIndex6: recent6 / n, priceWindow: [citingYear - 4, citingYear], olderThan10: old / n, afterCitingYear: future, byDecade};
  }

  /* ================================================================== *
   * 5. Outputs                                                          *
   * ================================================================== */
  const pct = x => Math.round(100 * x) + "%";
  const listJoin = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(a.some(x => x.includes(",")) ? "; " : ", ") + " and " + a[a.length - 1];
  const SECTOR = {education: "universities", company: "companies", facility: "research facilities", government: "government", nonprofit: "non-profits", healthcare: "healthcare", archive: "archives", other: "other organisations"};

  function statementText(res, {docType = "article", date = "", regionName = c => c, minShare = 0.05, citingYear} = {}) {
    const c = res.counts;
    if (!c.matched) return `None of the ${c.total} references in this ${docType} could be matched in OpenAlex, so no disciplinary profile could be computed ([re]sources v${res.version}${date ? ", " + date : ""}).`;
    const main = Object.entries(res.fields).filter(([k, v]) => k !== "Unknown" && v >= minShare);
    const rest = 1 - main.reduce((a, [, v]) => a + v, 0);
    const parts = main.map(([k, v]) => `${k} (${pct(v)})`);
    if (rest >= 0.005) parts.push(`other or unclassified fields (${pct(rest)})`);
    const cs = Object.entries(res.countries).filter(([k]) => k !== "??");
    const top = cs.slice(0, 3).map(([k, v]) => `${regionName(k)} (${pct(v)})`);
    const sec = Object.entries(res.sectors || {}).filter(([k, v]) => k !== "unknown" && v >= 0.05).map(([k, v]) => `${SECTOR[k] || k} (${pct(v)})`);
    const how = res.weighting === "author" ? "Each author of each reference was counted equally" : "Each reference was weighted equally and split across its authors";
    const prof = res.precision === "precise" ? "the fields of all their publications" : "the fields of their main research topics";
    const paper = res.parseMode === "paper";
    return `Disciplinary composition of the reference list. ` + (paper ? `Of the ${c.total} references that OpenAlex links for this ${docType}, ${c.matched} could be analysed, written by ${c.authors} authors. `
        : `Of the ${c.total} references in this ${docType}, ${c.matched} could be matched in OpenAlex, written by ${c.authors} authors. `) +
      `${how}, and each author across ${prof}. On this basis, the cited work draws on ${listJoin(parts)}. ` +
      `Authors were affiliated with institutions in ${c.countries} ${c.countries === 1 ? "country" : "countries"}${top.length ? `, most often ${listJoin(top)}` : ""}` +
      `${sec.length ? `; by sector: ${listJoin(sec)}` : ""}. ` +
      (() => { const d = res.departments; if (!d || d.coverage < 0.05) return ""; const top = Object.entries(d.fields).slice(0, 3).map(([k, v]) => `${k} (${pct(v)})`);
        return `Where the affiliations name a department (${pct(d.coverage)} of the weight), they point to ${listJoin(top)}. `; })() +
      (() => { const t = timeline(res, citingYear || (date ? +date.slice(0, 4) : new Date().getFullYear())); return t.n ? `The cited works were published between ${t.min} and ${t.max} (median ${Math.round(t.median)}); ${pct(t.priceIndex)} were published in the five years ${t.priceWindow[0]}–${t.priceWindow[1]} (Price index) and ${pct(t.olderThan10)} are older than ten years. ` : ""; })() +
      `Fields reflect where authors publish (OpenAlex classification), not their training; ${paper ? "the reference list was taken from OpenAlex, so references it could not link to an indexed work" : "references without a DOI, PMID or arXiv ID and works not indexed in OpenAlex"} are not included. ` +
      `This profile is descriptive and is meant to accompany, not replace, a citation diversity statement. Generated with [re]sources v${res.version}${date ? " on " + date : ""} (data: OpenAlex).`;
  }

  const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  function toCSV(res) {
    const cols = ["doi", "title", "year", "author", "openalex_id", "orcid", "position", "institutions", "institution_types", "countries", "place_source", "profile_source", "fields", "dept_fields", "dept_source", "raw_affiliation", "weight", "profile_mode", "weighting", "tool_version"];
    const run = {profile_mode: res.precision, weighting: res.weighting, tool_version: res.version};
    return "﻿" + [cols.join(","), ...res.rows.map(r => cols.map(c => csvCell(c === "weight" ? r[c].toFixed(6) : c in run ? run[c] : r[c])).join(","))].join("\n");
  }
  function tableCSV(header, rows) { return "﻿" + [header.map(csvCell).join(","), ...rows.map(r => r.map(csvCell).join(","))].join("\n"); }

  /* ---------- free daily analysis: cost estimate and counter (kept only in the visitor's browser) ---------- */

  /** OpenAlex cost of an analysis in USD: ≈ $0.0001 per author (precise profiles), $0.0001 per 40 references, $0.001 per title search. */
  function estimateCost({authors = 0, references = 0, titleSearches = 0} = {}) {
    return 0.0001 * authors + 0.0001 * Math.ceil(references / 40) + 0.001 * titleSearches;
  }
  const formatUsd = x => "$" + (x >= 1 ? x.toFixed(2) : String(Number(Math.max(x, 0.0001).toPrecision(2))));

  const FREE_KEY = "resources.free";
  const utcDate = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
  /** Free analyses used today (UTC). Unreadable or missing storage counts as 0, so the run is allowed and the global cap protects the budget. */
  function freeUsed(storage, now = Date.now()) {
    try {
      const v = JSON.parse(storage.getItem(FREE_KEY) || "null");
      return v && v.date === utcDate(now) && Number.isFinite(v.count) ? v.count : 0;
    } catch { return 0; }
  }
  const freeAllowed = (storage, perDay = 1, now = Date.now()) => freeUsed(storage, now) < perDay;
  /** Call only after a successful analysis. Returns false if the browser does not allow storage. */
  function recordFree(storage, now = Date.now()) {
    try { storage.setItem(FREE_KEY, JSON.stringify({date: utcDate(now), count: freeUsed(storage, now) + 1})); return true; }
    catch { return false; }
  }

  return {VERSION, MAX_TEAM_NETWORK, DOMAIN_OF, departmentFields, splitReferences, parseReferences, parsePaperId, workLine, cleanDoi, cleanTitle, createClient, authorProfile, aggregate,
    bootstrap, louvain, modularity, layout, packedLayout, coauthorNetwork, timeline, statementText, toCSV, tableCSV, titleSimilarity, sampleAuthorships,
    estimateCost, formatUsd, freeUsed, freeAllowed, recordFree, FREE_KEY};
});
