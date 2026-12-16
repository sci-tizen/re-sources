# Security

Please **do not open a public issue** for a security problem, for example a way to read the operator's OpenAlex key,
to bypass the proxy's allowlist or daily cap, or to make the site run someone else's code.

Report it privately instead:

- on GitHub: *Security → Report a vulnerability* in this repository, or
- by e-mail to the contact address on the site's [privacy page](https://resources.scitizen.eu/privacy.html#operator).

Please describe the problem and how to reproduce it. You will get an answer within a week. Thank you!

## What is in scope

- `proxy/`: the Cloudflare Worker that holds the operator key (allowlist, CORS, daily cap, no logging).
- `resources-core.js` and `app.js`: how visitors' own keys are stored (browser `localStorage`) and sent (only to OpenAlex).
- Keys or other secrets committed to the repository (`npm test` checks for them).
