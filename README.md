# [re]sources. — Who shaped this?

[re]sources shows which **fields**, **institutions**, **sectors** and **countries** a reference list draws on, and **who wrote with whom**. Paste references, or name a published paper (DOI, arXiv ID, PMID, OpenAlex link or title) to analyse the reference list OpenAlex holds for it, and get:

- a disciplinary profile with 95 % bootstrap intervals, and a profile per reference;
- a second lens from the **departments** named in affiliations, compared with the publication fields;
- a **timeline** of publication years with median year and Price index (how recent are the sources?);
- institutions, sectors (university, company, …) and countries;
- a co-author network with clusters, recurring authors and recurring pairs;
- branded figures, each exportable as **PNG, SVG and CSV** (network also as edge list and GraphML for Gephi), and **all figures together on one landscape A4 page (PDF)** with a link to the tool;
- a **ready-to-paste statement** for papers and a 1200 × 630 **card** with alt text for blogs and websites.

It runs in the browser: no account, cookies or tracking. The only server part is a small proxy that pays each visitor's **one free analysis a day**; with their own free OpenAlex key, visitors bypass it. Data come from [OpenAlex](https://openalex.org) (CC0), with PubMed E-utilities, Crossref and DataCite for matching.

> [re]sources is **descriptive**. It gives no diversity score and does not infer gender. It complements, and does not replace, citation diversity statements (Zurn, Bassett & Rust, 2020).

## Pages

- `index.html`: the tool
- `about.html`: the idea, the science behind it (Abramo, D'Angelo & Zhang, 2018; Stirling, 2007), how it works, known biases, how to contribute

## Documentation

| File | What |
|---|---|
| [`docs/HOW-IT-WORKS.md`](docs/HOW-IT-WORKS.md) | Step by step: what is extracted, from where, and the biases at each step |
| [`docs/REVIEW.md`](docs/REVIEW.md) | Scientific review of the tool, including the correctness checks that were run |
| [`docs/VISUALIZATION.md`](docs/VISUALIZATION.md) | Figure design, colours, branding |
| [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md) | APIs, keys, limits, hosting |
| [`CHANGELOG.md`](CHANGELOG.md) | Changes, including those that change numbers |

## Run locally

```bash
python3 -m http.server 8000      # Windows: py -m http.server 8000
# open http://localhost:8000
npm test                         # unit tests of the algorithm and the secret check (needs Node 18+)
cd proxy && npm install && npm test   # tests of the OpenAlex proxy (vitest)
```

## Publish (GitHub Pages, free)

1. Create a public repository (e.g. `re-sources`) and upload all files, keeping the folders.
2. **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`.
3. In [`config.js`](config.js) set `repo` to the repository URL (so both pages link to the code) and, if you like, `accent` to another dot colour.
4. Optional: connect to [Zenodo](https://zenodo.org) and make a release for a citable DOI.

**No secrets in the repository.** The operator's OpenAlex key goes only into the proxy's Worker secret; `npm test` fails if something that looks like a key is committed (`git config core.hooksPath scripts/hooks` runs that check before every commit). Visitors can paste their own free OpenAlex key; it stays in their browser and goes only to OpenAlex.

### Deploy the proxy (free daily analysis)

```bash
cd proxy
npm install
npx wrangler login
npx wrangler secret put OPENALEX_API_KEY   # the operator key; never put it in a file in the repository
npx wrangler deploy
```

The route `resources.scitizen.eu/api/openalex/*` needs the domain on Cloudflare with the record proxied; otherwise use the workers.dev address and set `proxy` in `config.js`. Cap, privacy rules and details: [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md).

## Structure

```
index.html, about.html   pages
style.css                shared design
config.js                site settings: repository, proxy, free analyses, operator
app.js                   UI: figures, branding, exports
resources-core.js        algorithm + API client (browser and Node), unit-tested
tests/                   node:test unit tests, including the secret check
proxy/                   Cloudflare Worker for the free daily analysis (own package.json, vitest tests)
scripts/hooks/           optional pre-commit hook (secret check)
docs/                    method, biases, review, design, infrastructure
logo.png, logo-mark.png  an earlier image logo, no longer used by the site
fonts/                   Archivo, Manrope and Instrument Serif (SIL OFL), self-hosted: no request goes to Google
```

## Privacy, intended use and what to fill in before publishing

The site carries its own notice: [`privacy.html`](privacy.html), linked from every page footer. It states who operates the site, what the host, the proxy and the four data services receive, how the free-analysis counter and the optional OpenAlex key are stored, how researchers can ask for corrections, the intended use and the absence of warranty.

Before you publish a copy, fill in `config.js`:

- `operator` (name and postal address) and `contact` (e-mail): shown on the privacy page, which also serves as the imprint. An imprint is required in Germany under § 5 DDG for services offered on a business-like basis.
- `contact` is also sent to NCBI (`email`) and Crossref (`mailto`), which ask API clients to identify themselves.
- `repo`: until it is set, the GitHub and issue links are hidden.
- `hosting`: set to GitHub Pages by default; change it if you host elsewhere.

**Intended use:** describing the composition of a reference list, for transparency statements, teaching and reflection. **Not** for evaluating, ranking or comparing individual researchers, or for hiring, promotion, funding or peer-review decisions. Discuss patterns, not individuals.

## Contribute

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Security problems: [`SECURITY.md`](SECURITY.md).

## Cite

See [`CITATION.cff`](CITATION.cff). Please also cite OpenAlex: Priem, J., Piwowar, H., & Orr, R. (2022). arXiv:2205.01833.

## Licence

Code: MIT ([`LICENSE`](LICENSE)). Documentation: CC BY 4.0 ([`docs/LICENSE.md`](docs/LICENSE.md)). We claim no rights in the figures and statements you generate with the tool; please cite [re]sources and OpenAlex. Fonts: SIL Open Font License ([`fonts/`](fonts/)).

A project by [scitizen](https://scitizen.eu). The tool is hosted at <https://resources.scitizen.eu>.
