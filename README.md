# [re]sources. Who shaped this?

**Use it: <https://resources.scitizen.eu>**

Paste a reference list, or name a published paper, and see which **fields**, **institutions**, **sectors** and **countries** your sources come from, and **who wrote with whom**. You get:

- a disciplinary profile (with 95 % bootstrap intervals), also per reference and by department;
- a timeline of publication years (median, Price index);
- institutions, sectors and countries, and a co-author network;
- figures as PNG, SVG and CSV, all of them on one A4 page (PDF), a ready-to-paste statement and a share card.

It runs in your browser: no account, no cookies, no tracking. Data: [OpenAlex](https://openalex.org) (CC0), with PubMed, Crossref and DataCite for matching. A free [OpenAlex key](https://openalex.org/settings/api) under *Settings* gives you more daily analyses; it stays in your browser.

> [re]sources is **descriptive**. It gives no diversity score and does not infer gender. It is made for transparency, teaching and reflection, **not** for evaluating, ranking or comparing researchers.

## Documentation

| | |
|---|---|
| [How it works](docs/HOW-IT-WORKS.md) | What is extracted, from where, and the biases at each step |
| [Review](docs/REVIEW.md) | Scientific review and correctness checks |
| [Visualisation](docs/VISUALIZATION.md) | Figure design and colours |
| [Infrastructure](docs/INFRASTRUCTURE.md) | APIs, keys, limits, hosting, the optional proxy |
| [Changelog](CHANGELOG.md) | Changes, marked where they change results |
| [Idea & science](https://resources.scitizen.eu/about.html) | Why the tool exists and the research behind it |

## Run locally

```bash
python3 -m http.server 8000      # then open http://localhost:8000
npm test                         # unit tests and secret check (Node 18+)
```

No build step and no dependencies in the browser. Site settings (operator, contact, repository, proxy) are in [`config.js`](config.js). The optional proxy for a free daily analysis lives in [`proxy/`](proxy); how to deploy it is in [Infrastructure](docs/INFRASTRUCTURE.md). Never commit keys: `npm test` fails if something looks like one.

## Contribute, cite, licence

- **Contribute:** see [CONTRIBUTING.md](CONTRIBUTING.md); security problems: [SECURITY.md](SECURITY.md).
- **Cite:** see [CITATION.cff](CITATION.cff), and please also cite OpenAlex (Priem, Piwowar & Orr, 2022, arXiv:2205.01833).
- **Licence:** code MIT ([LICENSE](LICENSE)), documentation CC BY 4.0 ([docs/LICENSE.md](docs/LICENSE.md)), fonts SIL OFL ([fonts/](fonts)). The figures and statements you generate are yours.

A project by [scitizen](https://scitizen.eu) · [Privacy and legal notice](https://resources.scitizen.eu/privacy.html)
