# Internal review of [re]sources v0.3.0

*This is an internal review, not independent peer review. It was written during development by the project itself, with the help of an AI assistant (Claude), in the form of a reviewer's report for a methods/software paper (e.g. JOSS or Quantitative Science Studies). Review carried out on 9 December 2026 during development; items marked **fixed** were changed in v0.3.0 as a result.*

## Summary of the submission

[re]sources is a browser-only, open-source tool that describes the disciplinary, institutional and geographic composition of a reference list, and the co-authorship structure among the cited authors. It uses OpenAlex (plus PubMed, Crossref and DataCite for identifier matching), produces branded figures, a CSV and a ready-to-paste statement, and positions itself as a complement to citation diversity statements. Its conceptual basis is the distinction between reference-list and author-based measures of interdisciplinarity (Abramo, D'Angelo & Zhang, 2018).

## Overall assessment

A useful, transparent and carefully scoped tool. Its strongest features are the explicit refusal to score "diversity", the provenance carried on every figure, full per-authorship data export, and reproducibility (fixed seeds, versioned statement). The main scientific limitation is **construct validity**: "field" is operationalised as the OpenAlex classification of an author's publications, which is a reasonable but unvalidated proxy for disciplinary background. The tool states this clearly, but it has not yet been validated against an independent ground truth.

**Recommendation: accept for use as a descriptive tool, with the major revision items below addressed before results are used as evidence in research.**

---

## Correctness of the algorithm: what was checked

| Check | Method | Result |
|---|---|---|
| Unit tests | 29 tests with fixture data (`npm test`): parsing (lines, BibTeX, RIS, paragraphs), DOI cleaning, author profiles, both weightings, institutions/sectors, bootstrap, Louvain, network counts, layout, timeline/Price index, department lens (incl. German and French unit names), truncation re-fetch, title year check, team sampling | all pass |
| Weights | Sum of authorship weights in the CSV equals the number of matched references (reference weighting) | 9.999995 for 10 references (rounding to 6 decimals) ✔ |
| Independent re-implementation | Field shares recomputed in Python from the exported authorship CSV, compared with the JavaScript figure CSV | max. absolute difference 4.5 × 10⁻⁶ (rounding) ✔ |
| Network | Co-authorship edges rebuilt in Python from the authorship CSV, compared with the exported edge list | identical (30/30 edges, same weights) ✔ |
| Interval coverage | Every point estimate lies inside its bootstrap interval; identical intervals on re-run (fixed seed) | ✔ |
| Live data, end to end | Algorithm run against the live APIs on 10 real references (incl. PMID and arXiv) | 9/9 identifiers matched, 65 authors, 3.5 s ✔ |
| Live audit: author lists | OpenAlex list endpoints truncate authorships at 100 | **confirmed** (100 vs 2,932) → **fixed** by re-fetching truncated works |
| Live audit: author topics | Author records list only the top 5 topics | **confirmed** (5 topics for an author with 623 works) → **fixed**: precise mode from all works; impact quantified (see M2) |
| Browser test | Full page with mocked APIs, desktop and phone: all 17 exports download, no page errors | ✔ |

Not yet checked: behaviour on very long lists (> 300 references) against the live API's rate limits; Safari and Firefox download behaviour; screen-reader experience.

---

## Note on the timeline (added after review)

The Price index depends on the definition of the window (age 0–5 here; other studies use 0–4 or 0–2) and on coverage: classic works without DOIs are missing, which biases lists towards looking recent. Both are documented; the figure shows the full distribution, not only the index.

## Major issues

**M1 · Construct validity of "field" (partly addressed).** The central measure is the distribution of an author's publications over OpenAlex fields. This conflates training, current position and publication venue, depends on an automatic topic classifier, and on automatic author disambiguation. *Request:* a small validation study, e.g. 100–200 randomly drawn cited authors with manually coded disciplinary background (degree, department), reporting agreement with the tool's main field (Cohen's κ) by mode. Until then, results should be presented as "publication fields", as the tool already does. *Response (v0.3):* a second, independent operationalisation was added: fields from the **department named in the affiliation** on the cited paper, with its coverage and the agreement rate between department and main publication field. This gives users a convergent-validity check per list, but the keyword mapping itself is unvalidated and coverage is partial (40 % of authorships in a live sample).

**M2 · Author profiles from the top 5 topics (fixed, documented).** The original method used the topics listed on author records, which OpenAlex caps at five. In a live comparison on 65 authors, mean fields per author were 2.3 (top 5) vs 6.5 (all works); mean entropy 0.61 vs 0.89; at list level the total variation distance was 0.066. *Response:* precise mode (all works) added and made the default for ≤ 120 authors; fast mode labelled and its bias documented. *Remaining request:* consider using all three topics per work, weighted by their scores, instead of only the primary topic.

**M3 · Truncated author lists (fixed).** Batch responses silently cut author lists at 100. For large-team papers the per-reference profile was computed from the first 100 authors (an order-dependent subset). *Response:* truncated works are re-fetched in full; teams > 500 are profiled from an evenly spaced, deterministic sample of 500, reported in the method note.

**M4 · Meaning of the intervals (documented).** The bootstrap treats references as exchangeable draws. A reference list is not a random sample, so the interval is a *sensitivity* measure ("how much depends on individual references"), not inference about a population, and it excludes measurement error from classification and disambiguation. The about page and HOW-IT-WORKS state this. *Request:* make this explicit in the figure caption too (currently "95% intervals from resampling references").

**M5 · Coverage bias (documented; partly unfixable).** Reliance on identifiers and on OpenAlex coverage under-represents books, the humanities and non-English work. The tool reports coverage per list. *Request:* report coverage in the statement text as a percentage, and consider a manual "add field for this reference" option for unmatched items.

## Minor issues

- **m1 · Parsing of multi-line references (fixed).** Line-based parsing counted the non-DOI lines of a wrapped reference as extra references. Paragraph, BibTeX and RIS block parsing was added.
- **m2 · Title matching (fixed).** A year check (± 2 years) was added to avoid generic-title false matches.
- **m3 · Preprint/published duplicates (open).** An arXiv preprint and its journal version are counted as two works. Could be detected via OpenAlex `locations` or title + author overlap.
- **m4 · Modularity (fixed).** Displaying modularity was misleading for networks made of disconnected cliques, where it is high by construction. Replaced by the number of connected groups.
- **m5 · Recurring authors (fixed).** Authors recurring across references were counted only within the drawn network, so people whose second paper was a large-team paper were missed. Now counted over all references.
- **m6 · SICI DOIs (open).** DOIs containing `<`, `>` or `#` are cut. Rare in recent literature.
- **m7 · Equal author split (open, by design).** Author roles (first/last/corresponding) are ignored. A role-weighted option could be offered for fields with strong authorship-order conventions.
- **m8 · KPI "fields" (fixed).** Counted every field with any share; now counts fields ≥ 1 %.
- **m9 · Colour (fixed).** The palette is now Okabe–Ito (yellow replaced by violet), checked with a colour-vision-deficiency validator. Two hues fall below 3:1 contrast on white; all segments are labelled with values (legend and table), so colour is never the only carrier of information.

## Reproducibility and openness

- Code MIT, documentation CC BY 4.0, CITATION.cff present.
- Deterministic: bootstrap and layout use fixed seeds; Louvain uses a fixed node order.
- Every statement carries version and retrieval date; every figure carries the method and date in its footer.
- *Request:* archive releases on Zenodo for a DOI, and add a changelog that flags method changes affecting numbers (as v0.2 → v0.3 does: precise mode, truncation fix).

## Ethics

- No inference of gender or ethnicity; public bibliographic data only; queries go from the user's browser to the data providers, with no server-side storage.
- The co-author network names individuals. The documentation asks users to discuss patterns, not people.
- Risk of Goodhart effects (citing to "improve" a profile) is acknowledged by not providing any score.

## Verdict

Correct with respect to its stated method (verified by tests, an independent re-implementation and live audits), honest about its limits, and suitable for descriptive use in blogs, papers and teaching. For use as research evidence, M1 (validation) and the M2 refinement should be addressed first.
