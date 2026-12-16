# Contributing to [re]sources

Thank you for helping. Issues, corrections and pull requests are welcome.

## Before you start

- **Found a wrong number or a misclassified field?** Open an issue with the reference list (or the DOIs) and what you expected.
  Problems in the source data are best corrected at [OpenAlex](https://help.openalex.org/hc/en-us/requests/new).
- **Security problems:** see [SECURITY.md](SECURITY.md), not a public issue.
- For larger changes, open an issue first so we can agree on the approach.

## Making a change

```bash
python3 -m http.server 8000           # open http://localhost:8000
npm test                              # algorithm, client and secret check (Node 18+)
cd proxy && npm install && npm test   # only if you change the proxy
```

- The site has **no build step and no browser dependencies**; please keep it that way.
- Changes that alter results go into `CHANGELOG.md` with **⚠ numbers**, and the method docs in `docs/` are updated with them.
- Never commit API keys or `.dev.vars`. `npm test` fails if something looks like a key.
- Keep the intended use in mind: the tool describes reference lists. It does not score, rank or compare researchers.

## Licence of contributions

By contributing you agree that your code is released under the MIT licence and your documentation under CC BY 4.0,
as the rest of the project.

## Code of conduct

This project follows the [Contributor Covenant, version 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).
Be kind and constructive. Report unacceptable behaviour to the contact address on the site's
[privacy page](https://resources.scitizen.eu/privacy.html#operator).
