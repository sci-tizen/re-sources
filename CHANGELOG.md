# Changelog

Changes marked **⚠ numbers** change results compared with the previous version.

## 0.4.0 — 2026-12-10 · one free analysis a day
- **Free daily analysis through a proxy.** Visitors without a key get one free analysis per UTC day, paid from the operator's OpenAlex key by a Cloudflare Worker (`proxy/`). The key is only a Worker secret; the Worker forwards only the paths and parameters the app uses, strips any `api_key`, allows only the site's origin (and `localhost:8000`), logs nothing, reads no IP addresses and keeps no per-visitor state.
- **Global daily cap** (`DAILY_CAP_USD`, default $0.80 of the $1 key budget): the Worker reads the key's spend from OpenAlex (cached 60 s, plus each response's `meta.cost_usd`) and refuses with `free_budget_exhausted` when it is reached.
- **Counter in the visitor's browser** (`localStorage` `resources.free`), written only after a successful analysis, reset at the UTC date change. No cookies or identifiers.
- **Own key bypasses the proxy** and is now sent to OpenAlex in the `Authorization: Bearer` header instead of the URL.
- **Cost estimate** before precise author profiles ("This list has N authors: precise mode will use about $X …"). On the free tier, precise profiles are used up to 120 authors (`freeMode`).
- Precise profiles are now always fetched as a separate step after the works and authors; the algorithm and the figures are unchanged.
- New tests: counter, cost estimate, route choice (own key / proxy / direct), no key in proxy-bound requests, a repository-wide secret check, and vitest tests for the Worker.
- Privacy page: draft section on the proxy, the counter and Cloudflare.

## 0.3.0 — 2026-12-09 · renamed to [re]sources
- **All figures on one landscape A4 page** ("Download PDF (A4)" under *Use it*): header with the key numbers, the seven figures in a compact three-column layout, and a footer with a link to the tool (https://resources.scitizen.eu, set as `site` in `config.js`). Never more than one page. Built in the browser without a library.
- **Rebrand:** [re]sources is now "a project by scitizen" (https://scitizen.eu) on all pages, in `CITATION.cff` and the README; the byline is set in Manrope instead of the earlier serif.
- **After the accuracy and legal review (9 Dec 2026):**
  - Department lens: joint units keep **every** matching field, with the weight split ("Psychology and Neuroscience" → both); a specific rule uses up its words; "Communication Disorders" → Health Professions; "Human Development" and "Neuro Imaging" are recognised. **Department numbers change.**
  - Department agreement is reported with the **share expected by chance and Cohen's κ**.
  - **Price index now uses age 0–4** (five calendar years, named in the figure) instead of 0–5. **Values are lower than before.**
  - The **profile mode** is printed on every figure and the card and is a column in the data CSV; the result page warns that modes are not comparable and that Tab. 1 always uses main topics.
  - A reference whose author list OpenAlex cuts at 100 even on a single record is flagged (the full-list fetch was re-tested live and still works).
  - API terms: an operator contact address from `config.js` is sent to NCBI (`email`) and Crossref (`mailto`); NCBI's disclaimer is linked; the OpenAlex budget is explained and shown per analysis.
  - New **privacy and legal notice** page (`privacy.html`), linked from every footer: operator and imprint, hosting, what each data service receives, the OpenAlex key, data about cited researchers, intended use, no warranty, licences.
  - Tool page: "Intended use and no warranty" next to "Read before use"; a note on names next to the network.
  - No licence is claimed any more over figures and statements users generate.
  - About page: the Abramo et al. framing is corrected (the author lens on *cited* authors is new and unvalidated); Zhang et al. (2018) is cited; the total-variation and "top 5 topics" wording is corrected; GitHub and issue links appear only when `repo` is set.
  - `docs/REVIEW.md` is retitled "Internal review".
- The image logo is replaced by the **text wordmark** `[re]sources.` (black, green full stop) in the masthead, footer, every figure and the card.
- Figures: **institutions and sectors** are coloured by sector and **countries** by world region (new region bar with shares; `region` column in the CSV), with a fixed colour per sector and region. Per-reference figure shows the first 40 references of long lists (CSV has all); network names one author per group and no longer prints overlapping names; legends list only what the figure shows; shares under 0.5 % print as "<1%".
- **Second input: the references of a published paper.** Enter a DOI, arXiv ID, PMID, PMCID, OpenAlex link or exact title; the tool reads that paper's reference list from OpenAlex and analyses the cited works (not the paper itself). Title, year and type are filled in from the paper. If the publisher lists more references than OpenAlex links (Crossref count), the difference is stated. The statement says the list came from OpenAlex. New in the core: `parsePaperId`, `client.fetchPaper`, `client.collectPaper`.
- Fix: figures are numbered **Fig. 1 to Fig. 7** in reading order (two were labelled "undefined"); matches `docs/VISUALIZATION.md`.
- Results page: **references that were not counted** are summarised directly under the key figures; section links stay in view while scrolling; smaller headline on the tool page.
- Statement: once edited, it is **no longer overwritten** by changes to title, year, type or weighting; "Regenerate from settings" restores the generated text.
- New look, after the earlier Citeprint design: a masthead with the wordmark and one paragraph over a heavy black rule; every section opens with a thick rule; square controls with 2px ink borders; one solid **green** primary button; headings and key numbers in **Archivo** (wide, heavy; self-hosted). The logo is embedded in every exported figure and the card, without the endorsement; their footer line starts with "Created with [re]sources."; the accent is a strong green (`#15803D`), also used for the square in the logo.
- Figures: **hue is reserved for fields**; countries are neutral grey and sectors use a grey ramp (numbers unchanged).
- New: **department lens** (fields from the department named in affiliations; coverage, agreement with publication fields; domains table), incl. German/French/Spanish/Italian unit names.
- Brand: **made by The Ps[ai]chology Project** (endorsement in Instrument Serif on the pages; later removed from figures and card, see above); accent colour configurable in `config.js`; design review (no eyebrows, no card kit, plain sentences instead of dot-joined meta strings).
- New: **timeline** of publication years with median year, share older than ten years and the **Price index** (share ≤ 5 years old; Price, 1970); "Year of your work" input; timeline sentence in the statement.
- ⚠ numbers: **precise author profiles** from all of an author's works (one grouped query per author); default when ≤ 120 authors. The previous method used only the top 5 topics OpenAlex lists per author.
- ⚠ numbers: works with **truncated author lists** (> 100 authors) are re-fetched in full; teams > 500 profiled from an even sample of 500.
- ⚠ numbers: input read as **BibTeX entries, RIS records or blank-line paragraphs** where applicable (coverage counts change).
- ⚠ numbers: title matches must be within **± 2 years** of the reference's year.
- New: institutions and sectors; co-author network with Louvain clusters, recurring authors and pairs; 95 % bootstrap intervals; per-figure PNG/SVG/CSV export; GraphML.
- New: "Idea & science" page; docs `HOW-IT-WORKS.md` and `REVIEW.md`.
- Design: new brand, Okabe–Ito palette, self-hosted Manrope.

## 0.2.0
- PubMed IDs, modular core with unit tests, statement text, card, CSV.

## 0.1.0
- First prototype ("Citeprint").
