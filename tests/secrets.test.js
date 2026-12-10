// Fails if anything that looks like an API key or secret is in the repository. Run with `npm test`;
// scripts/hooks/pre-commit runs it before every commit (git config core.hooksPath scripts/hooks).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "fonts", ".impeccable", ".claude"]);
const SKIP_FILES = new Set([".dev.vars"]);   // git-ignored, checked below
const TEXT = /\.(js|mjs|cjs|json|toml|html|css|md|cff|txt|yml|yaml|sh|example)$|^(\.gitignore|LICENSE|pre-commit)$/;

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) out.push(...files(path.join(dir, e.name))); }
    else if (!SKIP_FILES.has(e.name) && !e.name.startsWith(".dev.vars.") && TEXT.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

// A value assigned to something named like a key/secret/token, 16+ characters of key alphabet.
const ASSIGNED = /\b(?:api[_-]?key|apikey|secret|token|OPENALEX_API_KEY|bearer)\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9_\-]{16,})/gi;
const BEARER = /\bBearer\s+([A-Za-z0-9_\-.]{16,})/g;
const KNOWN = [/\bsk-[A-Za-z0-9]{20,}/, /\bghp_[A-Za-z0-9]{30,}/, /\bAKIA[0-9A-Z]{16}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
// Placeholders and code that only look like assignments.
const ALLOWED = /^(?:operator-test-key-000|encodeURIComponent|OPENALEX_API_KEY)$/;

test("no keys or secrets are committed", () => {
  const hits = [];
  for (const f of files(ROOT)) {
    const rel = path.relative(ROOT, f), text = fs.readFileSync(f, "utf8");
    for (const re of [ASSIGNED, BEARER]) for (const m of text.matchAll(re)) if (!ALLOWED.test(m[1])) hits.push(`${rel}: ${m[0].slice(0, 40)}…`);
    for (const re of KNOWN) if (re.test(text)) hits.push(`${rel}: matches ${re}`);
  }
  assert.deepEqual(hits, [], "Possible secrets found. Remove them, and revoke the key at the provider if it was ever pushed.");
});

test(".dev.vars is ignored by git, at the top level and in proxy/", () => {
  for (const g of [".gitignore", "proxy/.gitignore"]) {
    const lines = fs.readFileSync(path.join(ROOT, g), "utf8").split(/\r?\n/).map(s => s.trim());
    assert.ok(lines.some(l => l === ".dev.vars" || l === "**/.dev.vars"), `${g} must list .dev.vars`);
  }
});

test("the browser configuration holds no key", () => {
  const cfg = fs.readFileSync(path.join(ROOT, "config.js"), "utf8");
  assert.doesNotMatch(cfg, /api_?key\s*:/i);
});
