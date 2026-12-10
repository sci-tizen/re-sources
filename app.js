/* [re]sources page logic. The algorithm lives in resources-core.js. Licence: MIT. */
{
const R = window.Resources;
const REPO_URL = (window.RESOURCES_CONFIG || {}).repo || "";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const pct = (x, d = 0) => (100 * x).toFixed(d) + "%";
const trunc = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const regionName = (() => { try { const dn = new Intl.DisplayNames(["en"], {type: "region"}); return c => { try { return c === "??" ? "Unknown" : dn.of(c) || c; } catch { return c; } }; } catch { return c => c; } })();
const store = {get: k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} }};

$("#ver").textContent = "[re]sources v" + R.VERSION;
$("#cyear").value = new Date().getFullYear();
const citingYear = () => { const y = parseInt($("#cyear").value, 10); return y >= 1800 && y <= 2200 ? y : new Date().getFullYear(); };
if (REPO_URL) { const g = $("#gh"); g.href = REPO_URL; g.hidden = false; }

/* ---------- brand ---------- */
// Okabe–Ito (colour-vision-deficiency safe), yellow replaced by violet; validated on white.
const PAL = ["#0072B2", "#E69F00", "#009E73", "#D55E00", "#56B4E9", "#CC79A7", "#6A3D9A"];
const OTHER = "#a8a8a8", UNK = "#dddddd", ACC = (window.RESOURCES_CONFIG || {}).accent || "#15803D", INK = "#000000", INK2 = "#6b6b6b", HAIR = "#e8e8e8";
// Colour follows the entity, never its rank: every sector and every world region keeps its colour in every analysis.
// The hues are the same validated palette as the fields; each figure carries its own legend.
const SECTOR_COL = {education: PAL[0], company: PAL[3], facility: PAL[2], government: PAL[6], nonprofit: PAL[1], healthcare: PAL[5], archive: PAL[4], other: OTHER, unknown: UNK};
const REGIONS = {
  "Europe": [PAL[0], "AL AD AT AX BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE SJ CH UA GB VA"],
  "Northern America": [PAL[1], "US CA GL BM PM"],
  "Asia": [PAL[2], "AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE"],
  "Latin America and the Caribbean": [PAL[3], "AG AI AR AW BS BB BZ BO BQ BR KY CL CO CR CU CW DM DO EC SV FK GF GD GP GT GY HT HN JM MQ MX MS NI PA PY PE PR BL KN LC MF VC SX SR TT TC UY VE VG VI"],
  "Africa": [PAL[6], "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW"],
  "Oceania": [PAL[4], "AU NZ FJ PG SB VU NC PF WS TO KI FM MH PW NR TV GU AS MP CK NU TK WF"]
};
const REGION_OF = {}; for (const [name, [, codes]] of Object.entries(REGIONS)) for (const c of codes.split(" ")) REGION_OF[c] = name;
const regionOf = code => REGION_OF[code] || (code === "??" ? "Unknown" : "Other");
const regionCol = name => REGIONS[name] ? REGIONS[name][0] : name === "Unknown" ? UNK : OTHER;
const FONT = `Manrope, 'Helvetica Neue', Arial, sans-serif`;
const SECTOR_NAMES = {education: "University / education", company: "Company", facility: "Research facility", government: "Government", nonprofit: "Non-profit", healthcare: "Healthcare", archive: "Archive", other: "Other", funder: "Funder", unknown: "Unknown"};
let fontCSS = "";
const b64 = buf => { let bin = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
fetch("fonts/manrope.woff2").then(r => r.ok ? r.arrayBuffer() : Promise.reject())
  .then(m => { fontCSS = `@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${b64(m)}) format("woff2");font-weight:200 800}`; })
  .catch(() => {});
/** Text wordmark on every figure and the card: black, with the full stop in the accent green. */
function brandMark(x, base, h, size) {
  return `<text x="${x}" y="${base}" font-size="${size}" font-weight="800" fill="${INK}" letter-spacing="${(-size * 0.03).toFixed(2)}">[re]sources<tspan fill="${ACC}">.</tspan></text>`;
}

function colourMap(fields) {
  const top = Object.keys(fields).filter(k => k !== "Unknown").slice(0, 7);
  return {top, of: k => k === "Unknown" ? UNK : top.includes(k) ? PAL[top.indexOf(k)] : OTHER};
}
function grouped(dist, cm) {
  const g = {};
  for (const [k, v] of Object.entries(dist)) { const key = k === "Unknown" ? "Unknown" : cm.top.includes(k) ? k : "Other fields"; g[key] = (g[key] || 0) + v; }
  return [...cm.top, "Other fields", "Unknown"].filter(k => g[k] > 0.0005).map(k => [k, g[k]]);
}

/* ---------- SVG building blocks ---------- */
const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 13}" font-weight="${o.weight || 500}" fill="${o.fill || INK}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.halo ? ` stroke="#fff" stroke-width="3" paint-order="stroke"` : ""}>${o.raw ? s : esc(s)}</text>`;
const X0 = 40;
let W = 1000, X1 = 960, COMPACT = false;   // changed only while the one-page PDF is built
const cz = (normal, compact) => COMPACT ? compact : normal;
/** A sentence wrapped to the figure width. */
function para(x, y, text, o = {}) { const size = o.size || 13, lines = wrap(text, Math.floor((X1 - X0) / (size * 0.5))); return {svg: lines.map((l, i) => T(x, y + i * (size + 5), l, o)).join(""), h: lines.length * (size + 5)}; }

function legend(items, x, y, maxW) {
  let cx = x, cy = y, out = "";
  for (const [label, colour] of items) {
    const w = 26 + label.length * 7.1 + 18;
    if (cx + w > x + maxW && cx > x) { cx = x; cy += 22; }
    out += `<rect x="${cx}" y="${cy - 10}" width="12" height="12" rx="3" fill="${colour}"/>` + T(cx + 18, cy, label, {size: 12.5, fill: INK});
    cx += w;
  }
  return {svg: out, h: cy - y + 16};
}

/** Branded frame: wordmark, title, subtitle, body, footer with provenance. */
function wrap(text, max) { const out = []; let line = ""; for (const w of String(text).split(" ")) { if ((line + " " + w).trim().length > max && line) { out.push(line); line = w; } else line = (line + " " + w).trim(); } if (line) out.push(line); return out.slice(0, 3); }
function frame(title, subtitle, body, bodyH) {
  if (COMPACT) {
    const lines = wrap(subtitle, Math.round(118 * (W - 80) / 920)), top = 66 + 17 * (lines.length - 1), H = top + bodyH + 8;
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">
<style>${fontCSS}</style><rect width="${W}" height="${H}" fill="#fff"/>
<rect x="${X0}" y="0" width="${X1 - X0}" height="3" fill="${INK}"/>
${T(X0, 30, title, {size: 21, weight: 750})}
${lines.map((l, i) => T(X0, 49 + 17 * i, l, {size: 12.5, fill: INK2})).join("")}
<g transform="translate(0,${top})">${body}</g></svg>`;
  }
  const subLines = wrap(subtitle, 112), top = 126 + 20 * (subLines.length - 1), H = top + bodyH + 62, m = S.meta;
  const foot = `Created with [re]sources. ${m.title ? trunc(m.title, 44).replace(/[.?!]$/, c => c === "." ? "" : c) + (/[?!]$/.test(trunc(m.title, 44)) ? " " : ". ") : ""}${S.res.counts.matched} references, ${S.res.weighting === "author" ? "each author weighted equally" : "each reference weighted equally"}. Author profiles: ${S.res.precision === "precise" ? "precise" : "fast"}. Data: OpenAlex, ${m.date}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-label="${esc(title + ". " + subtitle)}">
<style>${fontCSS}</style><rect width="${W}" height="${H}" fill="#fff"/>
${brandMark(X0, 42, 32, 20)}
${T(X0, 80, title, {size: 27, weight: 750})}
${subLines.map((l, i) => T(X0, 106 + 20 * i, l, {size: 14, fill: INK2})).join("")}
<g transform="translate(0,${top})">${body}</g>
<line x1="${X0}" x2="${X1}" y1="${H - 44}" y2="${H - 44}" stroke="${HAIR}" stroke-width="1.5"/>
<text x="${X0}" y="${H - 20}" font-size="11.5" font-weight="500" fill="${INK2}"${foot.length > 150 ? ` textLength="${X1 - X0 - 24}" lengthAdjust="spacingAndGlyphs"` : ""}>${esc(foot)}</text>
<rect x="${X1 - 8}" y="${H - 28}" width="8" height="8" fill="${ACC}"/></svg>`;
}

/** Ranked horizontal bars with values (and optional intervals). */
function rankedBars(entries, colour, {ci = {}, labelW = cz(280, 210), rowH = cz(30, 27), valueW = cz(150, 128)} = {}) {
  const bx = X0 + labelW, bw = X1 - valueW - bx, mx = Math.max(...entries.map(([k, v]) => Math.max(v, ci[k]?.[1] || 0))) || 1;
  let s = "";
  entries.forEach(([k, v, label], i) => {
    const y = i * rowH, w = Math.max(2, bw * v / mx);
    s += T(X0, y + 19, trunc(label ?? k, Math.floor((labelW - 12) / 7.3)), {size: 13.5});
    s += `<rect x="${bx}" y="${y + 7}" width="${w.toFixed(1)}" height="16" rx="4" fill="${colour(k)}"/>`;
    const c = ci[k];
    if (c) s += `<line x1="${(bx + bw * c[0] / mx).toFixed(1)}" x2="${(bx + bw * c[1] / mx).toFixed(1)}" y1="${y + 15}" y2="${y + 15}" stroke="${INK}" stroke-opacity=".55" stroke-width="1.2"/><line x1="${(bx + bw * c[0] / mx).toFixed(1)}" x2="${(bx + bw * c[0] / mx).toFixed(1)}" y1="${y + 11}" y2="${y + 19}" stroke="${INK}" stroke-opacity=".55" stroke-width="1.2"/><line x1="${(bx + bw * c[1] / mx).toFixed(1)}" x2="${(bx + bw * c[1] / mx).toFixed(1)}" y1="${y + 11}" y2="${y + 19}" stroke="${INK}" stroke-opacity=".55" stroke-width="1.2"/>`;
    s += T(X1, y + 19, c ? `${pct(v, 1)}  (${pct(c[0])}–${pct(c[1])})` : pct(v, 1), {size: 13, anchor: "end", fill: INK2});
  });
  return {svg: s, h: entries.length * rowH};
}

function stackedBar(G, cm, y, h) {
  let x = X0, s = ""; const bw = X1 - X0;
  for (const [k, v] of G) { const w = Math.max(0, bw * v - 3); s += `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="4" fill="${k === "Other fields" ? OTHER : cm.of(k)}"><title>${esc(k)}: ${pct(v, 1)}</title></rect>`; x += bw * v; }
  return s;
}

/* ---------- figures: each returns {title, svg, csv, alt} ---------- */
const FIG = {};
const small = v => v > 0 && v < 0.005 ? "<1%" : pct(v);
const MAX_ROWS = 40;   // per-reference figure: longer lists are cut here, the CSV keeps every row
FIG.f1 = () => {
  const {res} = S, cm = S.cm, G = grouped(res.fields, cm);
  const lg = legend(G.map(([k, v]) => [`${k} ${pct(v)}`, k === "Other fields" ? OTHER : cm.of(k)]), X0, 86, X1 - X0);
  const entries = Object.entries(res.fields).filter(([k, v]) => v >= 0.005).slice(0, cz(14, 7));
  const rb = rankedBars(entries, k => cm.of(k), {ci: res.fieldCI});
  const y2 = 86 + lg.h + 24;
  const body = stackedBar(G, cm, 0, 56) + lg.svg + `<g transform="translate(0,${y2})">${rb.svg}</g>`;
  const sub = `Share of the cited authors' published work per field. Whiskers: 95% bootstrap interval over references (how much depends on single references)`;
  return {title: "Disciplinary profile of the reference list", sub, svg: frame("Disciplinary profile of the reference list", sub, body, y2 + rb.h),
    csv: R.tableCSV(["field", "share", "ci_low", "ci_high"], Object.entries(res.fields).map(([k, v]) => [k, v.toFixed(5), res.fieldCI[k]?.[0]?.toFixed(5) ?? "", res.fieldCI[k]?.[1]?.toFixed(5) ?? ""]))};
};
FIG.f2 = () => {
  const {res} = S, cm = S.cm, allRefs = res.references.filter(r => r.matched), refs = allRefs.slice(0, cz(MAX_ROWS, 10)), rowH = cz(28, 24), lx = X0 + cz(500, Math.round((X1 - X0) * 0.56));
  const G0 = grouped(res.fields, cm);
  const lg = legend(G0.map(([k]) => [k, k === "Other fields" ? OTHER : cm.of(k)]), X0, 12, X1 - X0);
  let s = lg.svg; const y0 = lg.h + 18;
  refs.forEach((r, i) => {
    const y = y0 + i * rowH, g = grouped(r.fields, cm);
    s += T(X0, y + 18, COMPACT ? `${trunc(r.title, 34)} (${r.year ?? "n.d."}, n=${r.nAuthors})` : `${trunc(r.title, r.topicField ? 36 : 56)} (${r.year ?? "n.d."}, n=${r.nAuthors}${r.topicField ? ", about " + trunc(r.topicField, 16) : ""})`, {size: 12.5});
    let x = lx; const bw = X1 - lx;
    for (const [k, v] of g) { const w = Math.max(0, bw * v - 2); s += `<rect x="${x.toFixed(1)}" y="${y + 6}" width="${w.toFixed(1)}" height="16" rx="3" fill="${k === "Other fields" ? OTHER : cm.of(k)}"><title>${esc(r.title)}: ${esc(k)} ${pct(v)}</title></rect>`; x += bw * v; }
  });
  const sub = "Share of each reference's authors per field. n is the number of authors; about is the main field of the cited work itself" + (allRefs.length > refs.length ? (COMPACT ? `. First ${refs.length} of ${allRefs.length} references` : `. First ${refs.length} of ${allRefs.length} references; the CSV has all`) : "");
  const keys = Object.keys(res.fields);
  return {title: "Who wrote each reference?", sub, svg: frame("Who wrote each reference?", sub, s, y0 + refs.length * rowH),
    csv: R.tableCSV(["title", "doi", "year", "n_authors", "about_field", ...keys], allRefs.map(r => [r.title, r.doi, r.year ?? "", r.nAuthors, r.topicField, ...keys.map(k => (r.fields[k] || 0).toFixed(5))]))};
};
FIG.f3 = () => {
  const {res} = S, ce = Object.entries(res.countries), known = ce.filter(([k]) => k !== "??");
  const nTop = cz(11, 6), rest = known.slice(nTop).reduce((a, [, v]) => a + v, 0);
  const entries = [...known.slice(0, nTop).map(([k, v]) => [k, v, regionName(k)]), ...(rest ? [["OTHER", rest, `${known.length - nTop} other ${known.length - nTop === 1 ? "country" : "countries"}`]] : []), ...(res.countries["??"] ? [["??", res.countries["??"], "Unknown"]] : [])];
  // world regions: one fixed colour each, in a fixed order
  const reg = {}; for (const [k, v] of ce) { const r = regionOf(k); reg[r] = (reg[r] || 0) + v; }
  const regs = [...Object.keys(REGIONS), "Other", "Unknown"].filter(r => reg[r] > 0.0005).map(r => [r, reg[r]]);
  let x = X0, s = ""; const bw = X1 - X0;
  for (const [r, v] of regs) { const w = Math.max(0, bw * v - 3); s += `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="40" rx="4" fill="${regionCol(r)}"><title>${esc(r)} ${pct(v, 1)}</title></rect>`; x += bw * v; }
  const lg = legend(regs.map(([r, v]) => [`${r} ${small(v)}`, regionCol(r)]), X0, 66, X1 - X0);
  const y2 = 66 + lg.h + 22;
  s += lg.svg + T(X0, y2 - 6, "Top countries", {size: 13, weight: 700, fill: INK2});
  const rb = rankedBars(entries, k => k === "??" ? UNK : k === "OTHER" ? OTHER : regionCol(regionOf(k)));
  s += `<g transform="translate(0,${y2 + 4})">${rb.svg}</g>`;
  const sub = `Country of the institution on each cited paper (else the author's last known institution), coloured by world region. ${known.length} countries in total`;
  return {title: "Countries of affiliation", sub, svg: frame("Countries of affiliation", sub, s, y2 + 4 + rb.h),
    csv: R.tableCSV(["country_code", "country", "region", "share"], ce.map(([k, v]) => [k, regionName(k), regionOf(k), v.toFixed(5)]))};
};
FIG.f4 = () => {
  const {res} = S, sectors = Object.entries(res.sectors), sc = {};
  for (const [k] of sectors) sc[k] = SECTOR_COL[k] || OTHER;
  let x = X0, s = ""; const bw = X1 - X0;
  for (const [k, v] of sectors) { const w = Math.max(0, bw * v - 3); s += `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="40" rx="4" fill="${sc[k]}"><title>${esc(SECTOR_NAMES[k] || k)} ${pct(v, 1)}</title></rect>`; x += bw * v; }
  const lg = legend(sectors.map(([k, v]) => [`${SECTOR_NAMES[k] || k} ${small(v)}`, sc[k]]), X0, 66, X1 - X0);
  s += lg.svg;
  const typeOf = {}; for (const r of res.rows) r.institutions.split("; ").forEach((n, i) => { if (n) typeOf[n] = r.institution_types.split("; ")[i] || "unknown"; });
  const inst = Object.entries(res.institutions).filter(([k]) => k !== "Unknown").slice(0, cz(12, 6));
  const y2 = 66 + lg.h + 22;
  s += T(X0, y2 - 6, "Top institutions", {size: 13, weight: 700, fill: INK2});
  const rb = rankedBars(inst.map(([k, v]) => [k, v, k]), k => sc[typeOf[k.replace(/ \([A-Z]{2}\)$/, "")] || "unknown"] || OTHER, {labelW: cz(400, 300), valueW: cz(150, 70)});
  s += `<g transform="translate(0,${y2 + 4})">${rb.svg}</g>`;
  const sub = `Affiliations on the cited papers, weighted like the fields. Institutions are coloured by sector. ${res.counts.institutions} institutions in total`;
  return {title: "Institutions and sectors", sub, svg: frame("Institutions and sectors", sub, s, y2 + 4 + rb.h),
    csv: R.tableCSV(["institution", "share"], Object.entries(res.institutions).map(([k, v]) => [k, v.toFixed(5)])) };
};
FIG.f5 = () => {
  const net = S.net, cm = S.cm, byCluster = S.netColour === "cluster";
  const H = cz(560, 400), n = net.nodes.length;
  const deg = new Array(n).fill(0); for (const e of net.edges) { deg[e.s] += e.w; deg[e.t] += e.w; }
  const px = nd => (X0 + 12 + nd.x * (X1 - X0 - 170)).toFixed(1), py = nd => (18 + nd.y * (H - 36)).toFixed(1);
  const col = nd => byCluster ? (nd.cluster < 7 ? PAL[nd.cluster] : OTHER) : cm.of(nd.field);
  let s = "";
  for (const e of net.edges) { const a = net.nodes[e.s], b = net.nodes[e.t]; s += `<line x1="${px(a)}" y1="${py(a)}" x2="${px(b)}" y2="${py(b)}" stroke="${e.w > 1 ? "#555" : "#cfcfcf"}" stroke-width="${(0.7 + 1.1 * (e.w - 1)).toFixed(1)}" stroke-opacity="${e.w > 1 ? 0.8 : 0.7}"/>`; }
  const ranked = net.nodes.map((nd, i) => [i, nd.refs * 100 + deg[i]]).sort((a, b) => b[1] - a[1]);
  const labelled = new Set(ranked.slice(0, n > 80 ? 18 : 30).filter(([i]) => net.nodes[i].refs > 1 || n <= 30).map(([i]) => i));
  // one name per cluster, so every group can be told apart
  const named = new Set(); for (const [i] of ranked) { const c = net.nodes[i].cluster; if (!named.has(c) && named.size < 14) { named.add(c); labelled.add(i); } }
  net.nodes.forEach((nd, i) => { s += `<circle cx="${px(nd)}" cy="${py(nd)}" r="${(5.5 + 3.5 * Math.sqrt(nd.refs - 1)).toFixed(1)}" fill="${col(nd)}" stroke="#fff" stroke-width="1.5"><title>${esc(nd.name)}: ${nd.refs} reference${nd.refs > 1 ? "s" : ""}, ${esc(nd.field)}${nd.institution ? ", " + esc(nd.institution) : ""}, cluster ${nd.cluster + 1}</title></circle>`; });
  // names are placed in order of importance; one that would cover an earlier name is left out
  const boxes = [];
  for (const [i] of ranked) {
    if (!labelled.has(i)) continue;
    const nd = net.nodes[i], name = trunc(nd.name, 24), lx = +px(nd) + 11 + 3.5 * Math.sqrt(nd.refs - 1), ly = +py(nd) + 4, bx = [lx - 2, ly - 12, lx + name.length * 6.4 + 2, ly + 4];
    if (boxes.some(o => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1])) continue;
    boxes.push(bx);
    s += T(lx.toFixed(1), ly.toFixed(1), name, {size: 11.5, weight: nd.refs > 1 ? 700 : 500, halo: true});
  }
  const items = byCluster ? net.clusters.slice(0, 7).map(c => [`Cluster ${c.cluster + 1} (${c.size})`, PAL[c.cluster] || OTHER]) : (present => [...cm.top, "Other fields", "Unknown"].filter(k => present.has(k)).map(k => [k, k === "Other fields" ? OTHER : cm.of(k)]))(new Set(net.nodes.map(nd => cm.top.includes(nd.field) ? nd.field : nd.field === "Unknown" ? "Unknown" : "Other fields")));
  const lg = legend([...items, ["node size = number of references", "#ffffff00"]], X0, H + 22, X1 - X0);
  s += lg.svg;
  const sub = `One dot per author; a line joins two authors of the same reference. Names: authors in several references and one per group. ${n} authors, ${net.edges.length} links, ${net.components} connected group${net.components === 1 ? "" : "s"}, ${net.clusters.length} cluster${net.clusters.length === 1 ? "" : "s"}${net.excluded.length ? `. ${net.excluded.length} large-team reference${net.excluded.length > 1 ? "s" : ""} left out` : ""}`;
  return {title: "Who wrote with whom", sub, svg: frame("Who wrote with whom", sub, s, H + lg.h + 12),
    csv: R.tableCSV(["openalex_id", "name", "n_references", "main_field", "main_institution", "cluster"], net.nodes.map(nd => [nd.id, nd.name, nd.refs, nd.field, nd.institution, nd.cluster + 1]))};
};

FIG.f7 = () => {
  const {res} = S, cm = S.cm, d = res.departments, title = "Publications or departments?";
  const keys = [...new Set([...Object.keys(res.fields).filter(k => k !== "Unknown").slice(0, 10), ...Object.keys(d.fields).slice(0, 6)])];
  const rows = keys.map(k => [k, res.fields[k] || 0, d.fields[k] || 0]).sort((x, y) => Math.max(y[1], y[2]) - Math.max(x[1], x[2])).slice(0, cz(12, 7));
  const sub = `Dot: fields the cited authors publish in. Ring: the department named in their affiliation on the paper, where there is one (${pct(d.coverage)} of the weight)`;
  if (d.coverage < 0.02 || !rows.length) return {title, sub, svg: frame(title, "Too few affiliations name a department to compare", T(X0, 20, "No department information in the affiliations of these references.", {size: 14, fill: INK2}), 30), csv: ""};
  const raw = Math.max(...rows.map(r => Math.max(r[1], r[2]))) || 1, stepV = [0.02, 0.05, 0.1, 0.2, 0.25].find(s => raw / s <= 6) || 0.25, mx = Math.ceil(raw / stepV) * stepV;
  const rowH = cz(32, 27), bx = X0 + cz(300, 250), bw = X1 - 120 - bx, X = v => bx + bw * v / mx;
  let s = "";
  for (let v = 0; v <= mx + 1e-9; v += stepV) { const x = X(v).toFixed(1); s += `<line x1="${x}" x2="${x}" y1="0" y2="${rows.length * rowH}" stroke="${HAIR}"/>` + T(x, rows.length * rowH + 18, pct(v), {size: 11.5, fill: INK2, anchor: "middle"}); }
  rows.forEach(([k, p, q], i) => {
    const y = i * rowH + 16, c = cm.of(k) === UNK ? OTHER : cm.of(k);
    s += T(X0, y + 5, trunc(k, 38), {size: 13.5});
    s += `<line x1="${X(Math.min(p, q)).toFixed(1)}" x2="${X(Math.max(p, q)).toFixed(1)}" y1="${y}" y2="${y}" stroke="${OTHER}" stroke-width="2"/>`;
    s += `<circle cx="${X(p).toFixed(1)}" cy="${y}" r="7" fill="${c}"><title>${esc(k)} by publications: ${pct(p, 1)}</title></circle>`;
    s += `<circle cx="${X(q).toFixed(1)}" cy="${y}" r="6.5" fill="#fff" stroke="${c}" stroke-width="3"><title>${esc(k)} by department: ${pct(q, 1)}</title></circle>`;
    s += T(X1, y + 5, `${pct(p)} / ${pct(q)}`, {size: 13, fill: INK2, anchor: "end"});
  });
  const ag = d.agreement, y2 = rows.length * rowH + 44;
  s += `<circle cx="${X0 + 6}" cy="${y2 - 4}" r="6" fill="${INK}"/>` + T(X0 + 18, y2, "by publications", {size: 12.5}) + `<circle cx="${X0 + 146}" cy="${y2 - 4}" r="5.5" fill="#fff" stroke="${INK}" stroke-width="2.5"/>` + T(X0 + 158, y2, "by department", {size: 12.5});
  const agP = ag.n ? para(X0, y2 + 26, `For ${ag.n} authorship${ag.n === 1 ? "" : "s"} with both, the department matches the main publication field in ${ag.same} (${pct(ag.same / ag.n)}); ${pct(ag.expected)} expected by chance${ag.kappa == null ? "" : `, Cohen's κ = ${ag.kappa.toFixed(2)}`}.`, {size: 13, fill: INK2}) : {svg: "", h: 18};
  s += agP.svg;
  return {title, sub, svg: frame(title, sub, s, y2 + 16 + agP.h),
    csv: R.tableCSV(["field", "share_by_publications", "share_by_department"], [...new Set([...Object.keys(res.fields), ...Object.keys(d.fields)])].map(k => [k, (res.fields[k] || 0).toFixed(5), (d.fields[k] || 0).toFixed(5)]))};
};

FIG.f6 = () => {
  const t = S.time, cm = S.cm, H = 250, base = H - 40;
  if (!t.n) return {title: "When were the sources published?", sub: "No publication years available", svg: frame("When were the sources published?", "No publication years available", "", 10), csv: ""};
  const y0 = Math.min(t.min, t.citingYear - 6) - 1, y1 = Math.max(t.max, t.citingYear) + 1, span = y1 - y0;
  const ax0 = X0 + 10, ax1 = X1 - 10, sx = y => ax0 + (y - y0) / span * (ax1 - ax0);
  const stacks = {}; for (const it of t.items) (stacks[it.year] = stacks[it.year] || []).push(it);
  const maxStack = Math.max(...Object.values(stacks).map(a => a.length)), pxPerYear = (ax1 - ax0) / span;
  const r = Math.max(3, Math.min(8, pxPerYear / 2 - 0.5, (base - 30) / maxStack / 2 - 1));
  let s = `<rect x="${sx(t.citingYear - 4 - 0.5).toFixed(1)}" y="0" width="${(sx(t.citingYear + 0.5) - sx(t.citingYear - 4 - 0.5)).toFixed(1)}" height="${base}" fill="${ACC}" fill-opacity=".06"/>`;
  s += T((sx(t.citingYear + 0.5) - 6).toFixed(1), 16, `${t.priceWindow[0]}–${t.priceWindow[1]}: Price index ${pct(t.priceIndex)}`, {size: 12.5, weight: 700, fill: ACC, anchor: "end"});
  s += `<line x1="${ax0}" x2="${ax1}" y1="${base}" y2="${base}" stroke="${INK}" stroke-width="1.2"/>`;
  const step = span <= 14 ? 1 : span <= 35 ? 5 : span <= 90 ? 10 : 20;
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) s += `<line x1="${sx(y).toFixed(1)}" x2="${sx(y).toFixed(1)}" y1="${base}" y2="${base + 5}" stroke="${INK}"/>` + T(sx(y).toFixed(1), base + 20, String(y), {size: 12, fill: INK2, anchor: "middle"});
  const mx = sx(t.median).toFixed(1);
  s += `<line x1="${mx}" x2="${mx}" y1="26" y2="${base}" stroke="${INK}" stroke-dasharray="3 4" stroke-width="1.2"/>` + T((+mx + 6).toFixed(1), 38, `median ${Math.round(t.median)}`, {size: 12.5, weight: 700});
  const dots = maxStack * (2 * r + 2) <= base - 40;
  if (dots) {
    for (const [yr, arr] of Object.entries(stacks)) arr.forEach((it, i) => { s += `<circle cx="${sx(+yr).toFixed(1)}" cy="${(base - r - 2 - i * (2 * r + 2)).toFixed(1)}" r="${r.toFixed(1)}" fill="${cm.of(it.field)}" stroke="#fff" stroke-width="1"><title>${esc(it.title)} (${it.year}), ${esc(it.field)}</title></circle>`; });
  } else {
    const hmax = base - 40;
    for (const [yr, arr] of Object.entries(stacks)) { const h = hmax * arr.length / maxStack; s += `<rect x="${(sx(+yr) - Math.max(1.5, pxPerYear / 2 - 1)).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${Math.max(3, pxPerYear - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${PAL[0]}"><title>${yr}: ${arr.length} references</title></rect>`; }
  }
  const shown = new Set(t.items.map(it => cm.top.includes(it.field) ? it.field : it.field === "Unknown" ? "Unknown" : "Other fields"));
  const lg = dots ? legend([...cm.top, "Other fields", "Unknown"].filter(k => shown.has(k)).map(k => [k, k === "Other fields" ? OTHER : cm.of(k)]), X0, H + 18, X1 - X0) : {svg: "", h: 0};
  s += lg.svg;
  const stats = `Oldest ${t.min}, newest ${t.max}, median age ${Math.round(t.medianAge)} year${Math.round(t.medianAge) === 1 ? "" : "s"}, older than 10 years: ${pct(t.olderThan10)}. Price index: share published ${t.priceWindow[0]}–${t.priceWindow[1]}${t.afterCitingYear ? `. ${t.afterCitingYear} published after ${t.citingYear}` : ""}`;
  const stP = para(X0, H + lg.h + 30, stats, {size: 13, fill: INK2});
  s += stP.svg;
  const sub = dots ? `One dot per reference, coloured by its authors' main field, seen from ${t.citingYear}` : `Number of references per publication year, seen from ${t.citingYear}`;
  return {title: "When were the sources published?", sub, svg: frame("When were the sources published?", sub, s, H + lg.h + 22 + stP.h),
    csv: R.tableCSV(["title", "doi", "year", "age_in_years", "main_author_field"], t.items.map(i => [i.title, i.doi, i.year, i.age, i.field]))};
};

function cardSVG() {
  const {res, meta, cm} = S, G = grouped(res.fields, cm), c = res.counts, Wc = 1200, Hc = 630, x0 = 64, bw = Wc - 2 * x0;
  let x = x0, segs = "";
  for (const [k, v] of G) { const w = Math.max(0, bw * v - 4); segs += `<rect x="${x.toFixed(1)}" y="262" width="${w.toFixed(1)}" height="92" rx="8" fill="${k === "Other fields" ? OTHER : cm.of(k)}"/>`; x += bw * v; }
  const leg = G.slice(0, 9).map(([k, v], i) => {
    const cx = x0 + (i % 3) * 360, cy = 410 + Math.floor(i / 3) * 44;
    return `<rect x="${cx}" y="${cy - 16}" width="18" height="18" rx="5" fill="${k === "Other fields" ? OTHER : cm.of(k)}"/><text x="${cx + 28}" y="${cy}" font-size="22" fill="${INK}">${esc(trunc(k, 24))} <tspan font-weight="800">${pct(v)}</tspan></text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${Wc} ${Hc}" width="${Wc}" height="${Hc}" font-family="${FONT}" role="img" aria-label="${esc(altText())}">
<style>${fontCSS}</style><rect width="${Wc}" height="${Hc}" fill="#fff"/>
${brandMark(x0, 76, 46, 32)}
<text x="${x0}" y="150" font-size="68" font-weight="750" fill="${INK}" letter-spacing="-2.6">Who shaped this<tspan fill="${ACC}">?</tspan></text>
<text x="${x0}" y="196" font-size="24" fill="${INK2}">${esc(trunc(meta.title || "Disciplinary profile of the reference list", 70))}</text>
<text x="${x0}" y="236" font-size="20" fill="${INK}"><tspan font-weight="800">${c.matched}</tspan> references, <tspan font-weight="800">${c.authors}</tspan> authors, <tspan font-weight="800">${c.institutions}</tspan> institutions, <tspan font-weight="800">${c.countries}</tspan> countries${S.time.n ? `, median year <tspan font-weight="800">${Math.round(S.time.median)}</tspan>` : ""}</text>
${segs}${leg}
<line x1="${x0}" x2="${Wc - x0}" y1="568" y2="568" stroke="${HAIR}" stroke-width="2"/>
<text x="${x0}" y="600" font-size="16" fill="${INK2}">Created with [re]sources. Fields show where authors publish (OpenAlex). ${res.weighting === "author" ? "Each author" : "Each reference"} weighted equally. Profiles: ${res.precision === "precise" ? "precise" : "fast"}. ${esc(meta.date)}</text>
<rect x="${Wc - x0 - 14}" y="586" width="14" height="14" fill="${ACC}"/></svg>`;
}
function altText() {
  const {res, cm} = S, c = res.counts;
  return `Chart "Who shaped this?" by [re]sources: ${c.matched} references by ${c.authors} authors from ${c.countries} countries draw on ` + grouped(res.fields, cm).map(([k, v]) => `${k} ${pct(v)}`).join(", ") + ". Fields reflect where authors publish (OpenAlex).";
}

/* ---------- export ---------- */
function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const fname = (part, ext) => `re-sources-${slug(S.meta.title) || "references"}-${part}.${ext}`;
function svgToPng(svg, name, scale = 2) {
  const img = new Image();
  img.onload = () => { const c = document.createElement("canvas"); c.width = img.width * scale; c.height = img.height * scale; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => download(b, name), "image/png"); };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
async function copy(text) { const m = $("#cpMsg"); try { await navigator.clipboard.writeText(text); m.textContent = "Copied."; } catch { m.textContent = "Copy failed: select and copy by hand."; } setTimeout(() => m.textContent = "", 2500); }
function graphML(net) {
  const x = s => esc(s);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n<key id="name" for="node" attr.name="name" attr.type="string"/><key id="refs" for="node" attr.name="n_references" attr.type="int"/><key id="field" for="node" attr.name="main_field" attr.type="string"/><key id="inst" for="node" attr.name="main_institution" attr.type="string"/><key id="cl" for="node" attr.name="cluster" attr.type="int"/><key id="w" for="edge" attr.name="shared_references" attr.type="int"/>\n<graph edgedefault="undirected">\n` +
    net.nodes.map(n => `<node id="${x(n.id)}"><data key="name">${x(n.name)}</data><data key="refs">${n.refs}</data><data key="field">${x(n.field)}</data><data key="inst">${x(n.institution)}</data><data key="cl">${n.cluster + 1}</data></node>`).join("\n") + "\n" +
    net.edges.map(e => `<edge source="${x(net.nodes[e.s].id)}" target="${x(net.nodes[e.t].id)}"><data key="w">${e.w}</data></edge>`).join("\n") + "\n</graph>\n</graphml>\n";
}

/* ---------- one A4 PDF with every figure ---------- */
// Written by hand (no library): each figure is drawn to a canvas and stored as a lossless image;
// the header, the page footers and the link to the site are real PDF text.
const SITE_URL = ((window.RESOURCES_CONFIG || {}).site || "https://resources.scitizen.eu").replace(/\/$/, "");
function svgToCanvas(svg, scale) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); ok(c); };
    img.onerror = () => fail(new Error("figure could not be drawn"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
async function pdfImage(svg, scale = 2.5) {
  const c = await svgToCanvas(svg, scale), w = c.width, h = c.height;
  if (typeof CompressionStream === "function") {
    const d = c.getContext("2d").getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
    const data = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    return {w, h, filter: "FlateDecode", data};
  }
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.93));
  return {w, h, filter: "DCTDecode", data: new Uint8Array(await blob.arrayBuffer())};
}
/** Text for the standard PDF fonts: Latin-1 only, with ( ) \ escaped. */
function pdfText(s) {
  return String(s).replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&");
}
/** Order-preserving split of figure heights into `cols` columns with the smallest tallest column. */
function splitColumns(hs, cols, gap) {
  const n = hs.length, colH = (a, b) => hs.slice(a, b).reduce((s, h) => s + h, 0) + gap * Math.max(0, b - a - 1);
  let best = null;
  const walk = (start, left, cuts) => {
    if (left === 1) { const all = [...cuts, n], tall = Math.max(...all.map((c, i) => colH(i ? all[i - 1] : 0, c))); if (!best || tall < best.tall) best = {cuts: all, tall}; return; }
    for (let c = start + 1; c <= n - (left - 1); c++) walk(c, left - 1, [...cuts, c]);
  };
  walk(0, Math.min(cols, n), []);
  return best;
}
/** One landscape A4 page: header, all figures in three columns, footer with a link to the tool. Never more than one page. */
async function buildPDF() {
  const PW = 841.89, PH = 595.28, M = 24, HEAD = 36, FOOT = 18, COLS = 3, GUT = 12, GAP = 8;
  const colW = (PW - 2 * M - GUT * (COLS - 1)) / COLS, avail = PH - 2 * M - HEAD - FOOT;
  const {res, meta} = S, c = res.counts, site = SITE_URL.replace(/^https?:\/\//, "");
  // Figures are redrawn in a compact form (fewer rows, no repeated wordmark and footer), as narrow as possible so the type stays as large
  // as possible. The first width at which everything fits on the page is used; if even the widest does not fit, the figures are scaled down.
  let figs, plan, scale = 1;
  const keep = [W, X1, COMPACT];
  try {
    COMPACT = true;
    for (const w of [700, 760, 840, 920, 1000]) {
      W = w; X1 = w - 40;
      figs = FIG_ORDER.map(id => FIG[id]()).filter(f => f.svg).map(f => ({svg: f.svg, h: +(f.svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/) || [0, 400])[1], w}));
      plan = splitColumns(figs.map(f => colW * f.h / f.w), COLS, GAP);
      if (plan.tall <= avail) break;
    }
  } finally { [W, X1, COMPACT] = keep; }
  if (plan.tall > avail) scale = (avail - GAP * 3) / (plan.tall - GAP * 3);
  const imgs = []; for (const f of figs) imgs.push(await pdfImage(f.svg, 3));
  const items = []; let k = 0;
  plan.cuts.forEach((end, col) => {
    let y = PH - M - HEAD;
    for (; k < end; k++) { const w = colW * scale, h = w * figs[k].h / figs[k].w; items.push({k, x: M + col * (colW + GUT), y: y - h, w, h}); y -= h + GAP; }
  });
  const enc = new TextEncoder(), latin1 = s => Uint8Array.from(s, ch => ch.charCodeAt(0) & 255);
  const parts = [], offsets = []; let size = 0;
  const put = b => { parts.push(b); size += b.length; };
  const obj = (n, head, stream) => {
    offsets[n] = size;
    put(latin1(`${n} 0 obj\n${head}${stream ? `\nstream\n` : "\n"}`));
    if (stream) { put(stream); put(latin1("\nendstream\n")); }
    put(latin1("endobj\n"));
  };
  put(latin1("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"));
  const FIRST_IMG = 5, PAGE = FIRST_IMG + imgs.length;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count 1 /Kids [${PAGE} 0 R] >>`);
  obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  imgs.forEach((im, i) => obj(FIRST_IMG + i, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${im.filter} /Length ${im.data.length} >>`, im.data));
  const text = (font, pt, grey, x, y, s) => `BT /${font} ${pt} Tf ${grey} g ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(s)}) Tj ET\n`;
  const top = PH - M, footText = `Created with [re]sources - ${site}`, footW = footText.length * 7.5 * 0.5;
  let s = text("F2", 17, 0, M, top - 14, "[re]sources.");
  s += text("F2", 11, 0, M + 112, top - 9, trunc(meta.title || "Who shaped this reference list?", 110));
  s += text("F1", 7.5, 0.42, M + 112, top - 19.5, `${c.matched} of ${c.total} references analysed, ${c.authors} authors, ${c.institutions} institutions, ${c.countries} countries. ${res.weighting === "author" ? "Each author" : "Each reference"} weighted equally. Author profiles: ${res.precision}. Data: OpenAlex, ${meta.date}.`);
  s += `0 g ${M} ${(top - 27).toFixed(2)} ${(PW - 2 * M).toFixed(2)} 1.5 re f\n`;
  for (const it of items) s += `q ${it.w.toFixed(2)} 0 0 ${it.h.toFixed(2)} ${it.x.toFixed(2)} ${it.y.toFixed(2)} cm /Im${it.k} Do Q\n`;
  s += `0.8 g ${M} ${(M + 11).toFixed(2)} ${(PW - 2 * M).toFixed(2)} 0.5 re f\n`;
  s += text("F1", 7.5, 0.42, M, M, footText);
  s += text("F1", 7.5, 0.42, PW - M - 250, M, "Fields show where authors publish (OpenAlex), not their training.");
  const body = enc.encode(s);
  obj(PAGE, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${items.map(it => `/Im${it.k} ${FIRST_IMG + it.k} 0 R`).join(" ")} >> >> /Contents ${PAGE + 1} 0 R /Annots [${PAGE + 2} 0 R] >>`);
  obj(PAGE + 1, `<< /Length ${body.length} >>`, body);
  obj(PAGE + 2, `<< /Type /Annot /Subtype /Link /Rect [${M} ${M - 3} ${(M + footW).toFixed(2)} ${M + 9}] /Border [0 0 0] /A << /S /URI /URI (${pdfText(SITE_URL)}) >> >>`);
  const total = PAGE + 3, xref = size;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  put(latin1(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return new Blob(parts, {type: "application/pdf"});
}

// Figures in reading order; the position gives the number shown on the page (Fig. 1 to Fig. 7).
const FIG_ORDER = ["f1", "f2", "f7", "f6", "f4", "f3", "f5"];
function renderFig(id) {
  const f = FIG[id](), box = $("#" + id), num = "Fig. " + (FIG_ORDER.indexOf(id) + 1);
  const extra = id === "f5" ? `<button class="pill" data-x="edges">Edges CSV</button><button class="pill" data-x="graphml">GraphML (Gephi)</button>` : "";
  const ctl = id === "f5" ? `<div class="net-ctl"><label class="opt">Colour by <select id="ncol"><option value="field"${S.netColour === "field" ? " selected" : ""}>main field</option><option value="cluster"${S.netColour === "cluster" ? " selected" : ""}>cluster</option></select></label><label class="opt">Show <select id="nmin"><option value="1"${S.netMin === 1 ? " selected" : ""}>all authors</option><option value="2"${S.netMin === 2 ? " selected" : ""}>recurring authors and their co-authors</option></select></label></div>` : "";
  box.innerHTML = `<div class="head"><span class="label"><b>${num}</b></span><span class="exp"><button class="pill" data-x="png">PNG</button><button class="pill" data-x="svg">SVG</button><button class="pill" data-x="csv">${id === "f5" ? "Nodes CSV" : "CSV"}</button>${extra}</span></div>${ctl}<div class="svgbox">${f.svg}</div>`;
  box.querySelectorAll("[data-x]").forEach(b => b.onclick = () => {
    const g = FIG[id](), k = b.dataset.x, part = slug(g.title);
    if (k === "png") svgToPng(g.svg, fname(part, "png"));
    if (k === "svg") download(new Blob([g.svg], {type: "image/svg+xml"}), fname(part, "svg"));
    if (k === "csv") download(new Blob([g.csv], {type: "text/csv"}), fname(part, "csv"));
    if (k === "edges") download(new Blob([R.tableCSV(["source", "target", "source_name", "target_name", "shared_references"], S.net.edges.map(e => [S.net.nodes[e.s].id, S.net.nodes[e.t].id, S.net.nodes[e.s].name, S.net.nodes[e.t].name, e.w]))], {type: "text/csv"}), fname("edges", "csv"));
    if (k === "graphml") download(new Blob([graphML(S.net)], {type: "application/xml"}), fname("network", "graphml"));
  });
  if (id === "f5") {
    $("#ncol").onchange = e => { S.netColour = e.target.value; renderFig("f5"); };
    $("#nmin").onchange = e => { S.netMin = +e.target.value; S.net = R.coauthorNetwork(S.res, {minRefs: S.netMin}); renderNetTables(); renderFig("f5"); };
  }
}

function renderNetTables() {
  const net = S.net;
  $("#clus").innerHTML = `<thead><tr><th>Cluster</th><th class="num">Authors</th><th class="num">Refs</th><th>Most connected members</th></tr></thead><tbody>` +
    net.clusters.slice(0, 15).map(c => `<tr><td>${c.cluster + 1}</td><td class="num">${c.size}</td><td class="num">${c.refs}</td><td>${esc(c.members.slice(0, 5).join(", "))}${c.members.length > 5 ? "…" : ""}</td></tr>`).join("") + "</tbody>";
  $("#recur").innerHTML = net.recurring.length ? `<thead><tr><th>Author</th><th class="num">Refs</th><th>Main field</th></tr></thead><tbody>` + net.recurring.slice(0, 15).map(n => `<tr><td>${esc(n.name)}</td><td class="num">${n.refs}</td><td>${esc(n.field)}</td></tr>`).join("") + "</tbody>" : `<tbody><tr><td class="muted">No author appears in more than one reference.</td></tr></tbody>`;
  $("#pairs").innerHTML = net.strongPairs.length ? `<thead><tr><th>Pair</th><th class="num">Refs</th></tr></thead><tbody>` + net.strongPairs.slice(0, 15).map(p => `<tr><td>${esc(p.a)} & ${esc(p.b)}</td><td class="num">${p.refs}</td></tr>`).join("") + "</tbody>" : `<tbody><tr><td class="muted">No pair co-wrote more than one reference.</td></tr></tbody>`;
}

/* ---------- render ---------- */
let S = null;
// The statement is editable. Once the user has changed it, settings no longer overwrite it.
let stmtEdited = false;
const markStatement = edited => { stmtEdited = edited; $("#regen").hidden = !edited; $("#stmtNote").hidden = !edited; };
const setStatement = () => { if (!stmtEdited) $("#stmt").textContent = R.statementText(S.res, {docType: S.meta.docType, date: S.meta.date, regionName, citingYear: S.meta.year}); };
function render() {
  const {res} = S; S.cm = colourMap(res.fields); S.time = R.timeline(res, S.meta.year);
  const c = res.counts, nLeft = res.unmatched.length + res.noId.length;
  $("#kpis").innerHTML = [[c.matched, nLeft ? `of ${c.total} references analysed<br><a href="#notcounted">${nLeft} not counted</a>` : "references analysed"], [c.authors, "authors"], [c.fields, "fields ≥ 1%"], [c.institutions, "institutions"], [c.countries, "countries"], [S.time.n ? Math.round(S.time.median) : "–", "median year"]]
    .map(([b, t]) => `<div class="kpi"><b>${b}</b><span>${t}</span></div>`).join("");
  S.net = R.coauthorNetwork(res, {minRefs: S.netMin});
  if (S.net.nodes.length > 350 && S.netMin === 1) { S.netMin = 2; S.net = R.coauthorNetwork(res, {minRefs: 2}); }
  FIG_ORDER.forEach(renderFig);
  const dm = res.domains, dk = ["Social Sciences", "Physical Sciences", "Life Sciences", "Health Sciences", "Unknown"].filter(k => dm.publications[k] || dm.departments[k]);
  $("#doms").innerHTML = `<thead><tr><th>Domain</th><th class="num">By publications</th><th class="num">By department</th></tr></thead><tbody>` + dk.map(k => `<tr><td>${esc(k)}</td><td class="num">${pct(dm.publications[k] || 0, 1)}</td><td class="num">${res.departments.coverage ? pct(dm.departments[k] || 0, 1) : "–"}</td></tr>`).join("") + "</tbody>";
  renderNetTables();
  $("#subs").innerHTML = `<thead><tr><th>Subfield (from authors' main topics)</th><th class="num">Share</th></tr></thead><tbody>` + Object.entries(res.subfields).slice(0, 12).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${pct(v, 1)}</td></tr>`).join("") + "</tbody>";
  setStatement();
  $("#card").innerHTML = cardSVG();
  $("#alt").textContent = "Alt text: " + altText();
  const miss = res.unmatched, noId = res.noId, dup = res.duplicates || [];
  const list = (t, a) => a.length ? `<p><strong>${t}</strong></p><ul class="miss">${a.map(l => `<li>${esc(trunc(l, 180))}</li>`).join("")}</ul>` : "";
  const lists = list(`${miss.length} with an identifier, not found in OpenAlex`, miss) + list(`${noId.length} without DOI, arXiv ID or PMID (books, laws, web pages…)`, noId) + list(`${dup.length} duplicate${dup.length === 1 ? "" : "s"}, counted once`, dup);
  const why = [noId.length ? `${noId.length} without an identifier` : "", miss.length ? `${miss.length} not found in OpenAlex` : ""].filter(Boolean).join(", ");
  const P = S.paper, gap = P && P.listed != null ? P.listed - c.total : 0;
  const paperNote = !P ? "" : `<p class="small muted">Reference list read from OpenAlex for: ${esc(P.line.replace(/[.?!]$/, m => m === "." ? "" : m))}${/[?!]$/.test(P.line) ? "" : "."} ` +
    (gap > 0 ? `<b>The publisher lists ${P.listed} references; OpenAlex links ${c.total} of them.</b> The other ${gap} (often books, reports or web pages) are not in this analysis. To include what can be matched, paste the full list instead.`
      : `OpenAlex links only references it could match to an indexed work, so books, reports and web pages may be missing.`) + `</p>`;
  $("#notcounted").innerHTML = nLeft ? `<details class="nc"><summary><span><b>${nLeft} of ${c.total} references not counted:</b> ${why}.</span></summary>${lists}</details>`
    : dup.length ? `<details class="nc"><summary><span><b>Every reference was counted.</b> ${dup.length} duplicate${dup.length === 1 ? "" : "s"} merged.</span></summary>${lists}</details>`
    : `<p><b>${P ? "Every reference OpenAlex links was counted." : "Every reference was counted."}</b></p>`;
  $("#notcounted").insertAdjacentHTML("beforeend", paperNote);
  const toLeft = $("#kpis a"); if (toLeft) toLeft.onclick = () => { $("#notcounted details").open = true; };
  const ps = res.counts.profileSources;
  $("#method").innerHTML = `<p>Input read as <b>${res.parseMode === "paper" ? "the reference list of one paper (from OpenAlex)" : esc(res.parseMode)}</b>. Author profiles: <b>${res.precision === "precise" ? "precise (all works of each author)" : "fast (top 5 topics per author)"}</b>; ${ps.works || 0} from all works, ${ps.topics || 0} from topics, ${ps.none || 0} without data (counted as Unknown).
    Tab. 1 (subfields) always comes from each author's main topics, also in precise mode. Results made in different profile modes are not comparable: "auto" uses precise up to 120 authors and fast above, so compare lists only when the mode named here is the same.
    ${res.counts.cutRefs ? `<b>${res.counts.cutRefs} reference(s) have an author list that OpenAlex cut at 100 authors</b>; later authors are missing from the profile.` : ""}
    ${res.counts.sampledRefs ? `${res.counts.sampledRefs} reference(s) with more than 500 authors were profiled from an evenly spaced sample of 500 authors.` : ""}
    Weighting: ${res.weighting === "author" ? "each authorship counts 1" : "each reference counts 1, split equally across its authors"}. Intervals in Fig. 1: percentile bootstrap over references (1,000 draws, fixed seed).
    Data retrieved ${esc(S.meta.date)} with ${S.stats.requests} requests (≈ $${S.stats.costUsd.toFixed(4)} of ${S.route === "key" ? "the budget of your OpenAlex key" : S.route === "proxy" ? "the shared free budget of [re]sources" : "the free daily OpenAlex budget of your network"}). Full method and biases: <a href="about.html#method">Idea &amp; science</a>.</p>`;
  $("#out").hidden = false;
}

/* ---------- section links ---------- */
{
  const links = [...document.querySelectorAll(".jump a")], secs = [...document.querySelectorAll("#out section.block")];
  let queued = false;
  const mark = () => {
    queued = false;
    const line = 90, cur = secs.filter(sec => sec.getBoundingClientRect().top <= line).pop();
    links.forEach(a => cur && a.getAttribute("href") === "#" + cur.id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, {passive: true});
}

/* ---------- actions ---------- */
$("#stmt").oninput = () => markStatement(true);
$("#regen").onclick = () => { markStatement(false); setStatement(); };
$("#cpTxt").onclick = () => copy($("#stmt").innerText);
$("#cpAlt").onclick = () => copy(altText());
$("#cpSvg").onclick = () => copy(cardSVG());
$("#dlSvg").onclick = () => download(new Blob([cardSVG()], {type: "image/svg+xml"}), fname("card", "svg"));
$("#dlPng").onclick = () => svgToPng(cardSVG(), fname("card", "png"));
$("#dlCsv").onclick = () => download(new Blob([R.toCSV(S.res)], {type: "text/csv"}), fname("all-authorships", "csv"));
$("#dlPdf").onclick = async () => {
  const b = $("#dlPdf"), m = $("#pdfMsg"); b.disabled = true; m.textContent = "Building the PDF…";
  try { download(await buildPDF(), fname("all-figures", "pdf")); m.textContent = ""; }
  catch (e) { console.error(e); m.textContent = "The PDF could not be built. Export the figures one by one instead."; }
  finally { b.disabled = false; }
};
$("#oakey").value = store.get("resources.oakey");
$("#saveKey").onclick = () => { store.set("resources.oakey", $("#oakey").value.trim()); st("Key saved in this browser."); if (typeof showFreeNote === "function") showFreeNote(); };
$("#clearKey").onclick = () => { $("#oakey").value = ""; store.set("resources.oakey", ""); st("Key removed."); if (typeof showFreeNote === "function") showFreeNote(); };
const st = (t, err) => { $("#status").textContent = t; $("#status").className = err ? "err" : ""; };

const EXAMPLE = `Chen, E. K., Belkin, M., Bergen, L., & Danks, D. (2026). Does AI already have human-level intelligence? The evidence is clear. Nature, 650, 36–40. https://doi.org/10.1038/d41586-026-00285-6
Quattrociocchi, W., Capraro, V., & Marcus, G. (2026). Statistical approximation is not general intelligence. Nature, 650, 792. https://doi.org/10.1038/d41586-026-00495-y
Hendrycks, D., et al. (2025). A Definition of AGI. arXiv:2510.18212
Burnell, R., et al. (2026). Measuring Progress Toward AGI: A Cognitive Framework. arXiv:2605.28405
Krakauer, D. C. (2026). The Rise and Fall of G in AGI. arXiv:2604.09911
Reinecke, M. G., Ting, F., Savulescu, J., & Singh, I. (2025). The double-edged sword of anthropomorphism in LLMs. Proceedings, 114(1), 4. https://doi.org/10.3390/proceedings2025114004
Epley, N., Waytz, A., & Cacioppo, J. T. (2007). On seeing human: A three-factor theory of anthropomorphism. Psychological Review, 114(4), 864–886. https://doi.org/10.1037/0033-295X.114.4.864
Colombatto, C., & Fleming, S. M. (2024). Folk psychological attributions of consciousness to large language models. Neuroscience of Consciousness. PMID: 38618488
Colombatto, C., Birch, J., & Fleming, S. M. (2025). The influence of mental state attributions on trust in large language models. Communications Psychology. https://doi.org/10.1038/s44271-025-00262-1
Henrich, J., Heine, S. J., & Norenzayan, A. (2010). The weirdest people in the world? Behavioral and Brain Sciences, 33(2–3), 61–83. https://doi.org/10.1017/S0140525X0999152X
European Union. (2024). Regulation (EU) 2024/1689 (Artificial Intelligence Act), Article 3.`;
const srcMode = () => document.querySelector('input[name="src"]:checked').value;
let autoMeta = null;   // title, year and type filled in from the paper that was looked up; replaced by the next lookup unless edited
const setSrc = () => {
  const paper = srcMode() === "paper";
  $("#srcList").hidden = paper; $("#srcPaper").hidden = !paper; $("#uplBtn").hidden = paper;
};
document.querySelectorAll('input[name="src"]').forEach(r => { r.onchange = setSrc; });
setSrc();
$("#ex").onclick = () => {
  if (srcMode() === "paper") { $("#paper").value = "https://doi.org/10.1017/S0140525X0999152X"; return; }
  $("#refs").value = EXAMPLE; $("#wtitle").value = "What is Intelligence? Part 3"; $("#dtype").value = "blog post";
};
$("#paper").onkeydown = e => { if (e.key === "Enter") $("#go").click(); };
const DOC_TYPES = {article: "article", preprint: "preprint", "book-chapter": "chapter", dissertation: "thesis", report: "report", review: "article"};
/** Fills title, year and type from the paper, without overwriting what the user typed. */
function fillMeta(p) {
  const set = (sel, v) => { const el = $(sel); if (v && (!el.value.trim() || (autoMeta && el.value === autoMeta[sel]))) { el.value = v; return true; } return false; };
  const next = {};
  if (set("#wtitle", p.title)) next["#wtitle"] = p.title;
  if (p.year && ($("#cyear").value === String(new Date().getFullYear()) || (autoMeta && $("#cyear").value === autoMeta["#cyear"]))) { $("#cyear").value = p.year; next["#cyear"] = String(p.year); }
  const dt = DOC_TYPES[p.type]; if (dt) $("#dtype").value = dt;
  autoMeta = next;
}
$("#upl").onchange = async e => { const f = e.target.files[0]; if (f) $("#refs").value = await f.text(); };
let raw = null;
const weighting = () => $("#weight").value === "auth" ? "author" : "reference";
$("#weight").onchange = () => { if (raw) { S.res = R.aggregate(raw, {weighting: weighting()}); render(); } };
$("#cyear").onchange = () => { if (S) { S.meta.year = citingYear(); render(); } };
$("#wtitle").oninput = () => { if (S) { S.meta.title = $("#wtitle").value.trim(); render(); } };
$("#dtype").onchange = () => { if (S) { S.meta.docType = $("#dtype").value; setStatement(); } };

const CFG = window.RESOURCES_CONFIG || {};
let LS = null; try { LS = window.localStorage; } catch {}
const userKey = () => ($("#oakey").value || store.get("resources.oakey")).trim();
/** The free-analysis note above the form: shown while no key is saved and a proxy is configured. */
const showFreeNote = () => { $("#freeNote").hidden = !CFG.proxy || !!store.get("resources.oakey"); };
showFreeNote();

$("#go").onclick = async () => {
  const fromPaper = srcMode() === "paper";
  let parsed = null, pid = null;
  if (fromPaper) {
    pid = R.parsePaperId($("#paper").value);
    if (!pid) { st("Enter the paper's DOI, arXiv ID, PMID, OpenAlex link or title.", true); return; }
  } else {
    parsed = R.parseReferences($("#refs").value);
    if (!parsed.refs.length) { st("No DOIs, arXiv IDs or PubMed IDs found. Paste references that include them.", true); return; }
  }
  const key = userKey(), free = !key && !!CFG.proxy;
  if (free && !R.freeAllowed(LS, CFG.freePerDay ?? 1)) {
    st("You've used today's free analysis. Add your own free OpenAlex key under Settings to keep going; the free analysis resets at midnight UTC.", true);
    return;
  }
  const btn = $("#go"); btn.disabled = true; $("#bar").style.width = "2%";
  try {
    const mode = $("#prec").value;
    const client = R.createClient({openalexKey: key, proxyBase: free ? CFG.proxy : "", contact: CFG.contact});
    const prog = p => { $("#bar").style.width = (2 + 88 * p).toFixed(1) + "%"; };
    let data, paper = null;
    if (fromPaper) {
      st("Looking up the paper…"); $("#found").hidden = true;
      paper = await client.fetchPaper(pid);
      if (!paper) throw new Error("nopaper");
      $("#found").innerHTML = `<b>Found:</b> ${esc(paper.line)}${paper.match === "title" ? " <span class=\"muted\">(matched by title; check that this is the right paper)</span>" : ""}`;
      $("#found").hidden = false;
      if (!paper.referenced.length) throw new Error("norefs");
      fillMeta(paper);
      st(`Looking up the ${paper.referenced.length} references of this paper…`);
      data = await client.collectPaper(paper, prog, {precision: "fast"});
      parsed = data.parsed;
    } else {
      st(`Looking up ${parsed.refs.length} references…`);
      data = await client.collect(parsed, prog, {precision: "fast"});
    }
    if (!data.works.size) throw new Error("none");
    // Precise profiles (all works of each author). On the free tier only up to 120 authors (freeMode "precise"), or never (freeMode "fast").
    const nA = data.authors.size, freeMax = CFG.freeMode === "fast" ? 0 : 120;
    const precise = free ? mode !== "fast" && nA <= freeMax : mode === "precise" || (mode === "auto" && nA <= 120);
    if (precise) {
      const est = R.estimateCost({authors: nA, references: parsed.refs.length, titleSearches: client.stats.titleSearches});
      st(`This list has ${nA} authors: precise mode will use about ${R.formatUsd(est)} of the OpenAlex budget.`);
      let k = 0; const ids = [...data.authors.keys()];
      data.workFields = await client.fetchAuthorWorkFields(ids, () => { k++; $("#bar").style.width = (90 + 10 * k / ids.length).toFixed(1) + "%"; });
      data.stats = client.stats;
    }
    raw = {...data, parsed};
    markStatement(false);
    S = {res: R.aggregate(raw, {weighting: weighting()}), stats: client.stats, netColour: "field", netMin: 1, paper, route: client.route,
      meta: {title: $("#wtitle").value.trim(), docType: $("#dtype").value, date: today(), year: citingYear()}};
    render();
    if (free) R.recordFree(LS);
    st(fromPaper ? `Done: ${S.res.counts.matched} of the ${parsed.refs.length} references OpenAlex links for this paper analysed, ${S.res.counts.authors} authors.`
      : `Done: ${S.res.counts.matched} of ${parsed.refs.length} references with identifiers matched, ${S.res.counts.authors} authors.`);
    $("#out").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  } catch (e) {
    console.error(e);
    st(e.message === "network" ? "Could not reach the databases. Check your connection and try again."
      : e.message === "none" ? "None of the references were found. Check the identifiers."
      : e.message === "nopaper" ? "This paper was not found in OpenAlex. Check the identifier, or paste its reference list instead."
      : e.message === "norefs" ? "OpenAlex has no reference list for this paper. Paste its reference list instead."
      : e.message === "free_budget_exhausted" ? "Today's shared free analyses are used up. Add your own free OpenAlex key under Settings to keep going; it resets at midnight UTC."
      : e.message === "ratelimit" ? (key ? "OpenAlex is not answering for your key right now: its daily budget may be used up (it resets at midnight UTC), or the service is busy. Try again later."
        : free ? "The shared free service is busy right now. Try again in a minute, or add your own free OpenAlex key under Settings."
        : "The free daily OpenAlex budget for your network is used up. Try tomorrow, switch Author profiles to fast, or add a free key under Settings.")
      : "Something went wrong (" + e.message + "). Try again in a minute.", true);
  } finally { btn.disabled = false; setTimeout(() => $("#bar").style.width = "0", 900); }
};
}
