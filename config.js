/* Site configuration. Fill this in before publishing; nothing else needs changing. */
window.RESOURCES_CONFIG = {
  repo: "https://github.com/sci-tizen/re-sources",           // your repository, e.g. "https://github.com/<user>/re-sources"; while empty, GitHub and issue links are hidden
  site: "https://resources.scitizen.eu",   // public address of the tool: printed (as a link) in the PDF export
  proxy: "",   // switched off until the Worker is deployed; then: "https://resources.scitizen.eu/api/openalex". OpenAlex proxy for the free daily analysis (proxy/ folder); "" = visitors without a key call OpenAlex directly
  freePerDay: 1,      // free analyses per browser and UTC day (counter in the visitor's own browser storage)
  freeMode: "precise",   // free tier: "precise" = precise author profiles up to 120 authors, fast above; "fast" = always fast
  contact: "hello@scitizen.eu",        // project e-mail address: shown on the privacy page and sent to NCBI and Crossref, which ask API clients to identify themselves
  operator: {name: "Alina Hantke", address: "Jaudesbergstraße 9a\n82211 Herrsching\nGermany"},   // who runs the site (name, postal address; use \n for line breaks): shown on the privacy page as the imprint
  hosting: {name: "GitHub Pages", privacy: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement", note: "GitHub is a US company, so this involves a transfer of your IP address to the United States"},   // change if you host elsewhere
  accent: "#15803D"   // the green of the wordmark's full stop, the primary button, focus rings and notes; alternatives: "#4F7A68" (sage), "#2F2BE0" (ultramarine), "#7E1F26" (oxblood)
};
if (window.RESOURCES_CONFIG.accent) document.documentElement.style.setProperty("--accent", window.RESOURCES_CONFIG.accent);
