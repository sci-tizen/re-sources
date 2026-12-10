# How [re]sources extracts information — and where it can be biased

Version 0.3.0. Code: [`resources-core.js`](../resources-core.js). Tests: [`tests/core.test.js`](../tests/core.test.js).

This document follows one reference list through the pipeline. At each step it says **what is extracted**, **from where**, and **what can go wrong**.

---

## Step 1 · Reading the input

**What happens.** The pasted text is split into references:

| Input looks like | Split by |
|---|---|
| BibTeX (`@article{…}`) | entries; `@comment`, `@string`, `@preamble` ignored |
| RIS (`TY  - …`) | records ending in `ER  -` |
| Paragraphs (blank lines between references, typical when copying from a PDF) | blank lines; line breaks inside a paragraph are joined |
| Anything else | one reference per line |

From each reference, the first identifier is taken in this order: **DOI → arXiv ID → PMCID → PMID**. An arXiv ID becomes its DataCite DOI (`10.48550/arxiv.<id>`). The first four-digit year (1800–2099) is kept to check title matches later. Identical identifiers are counted once.

References without an identifier are listed as *not included*. In line/paragraph mode a block counts as a reference only if it has ≥ 30 characters and a year. In BibTeX/RIS mode every entry counts.

**Biases and failure modes**

- **Identifier bias (large).** Books, book chapters, reports, laws, older literature and much of the humanities often have no DOI. Fields that cite such work look *narrower and more STEM-like* than they are. The coverage line ("10 / 11 references analysed") is the guard against this; always report it.
- **Splitting errors.** A reference broken over several lines *without* blank lines between references is read line by line: the line with the DOI is analysed, the other lines may be counted as extra "references without identifier", inflating the total. Use blank lines between references, BibTeX or RIS.
- **DOI edge cases.** Old "SICI" DOIs containing `<`, `>` or `#` are cut at those characters and will not match. A DOI followed directly by text without a space can pick up extra characters.
- **Year heuristic.** The first year in a reference is usually the publication year, but not always (e.g. "Original work published 1890").

## Step 2 · Matching to bibliographic records

*Alternative input.* Instead of a pasted list, one published paper can be named (DOI, arXiv ID, PMID, OpenAlex ID or title). Its reference list is then taken from OpenAlex (`referenced_works`), which contains only references OpenAlex could link to an indexed work. Where Crossref reports a higher reference count, the difference is shown.


**What happens.**
1. PMCIDs → PMIDs (NCBI ESearch), PMIDs → DOIs (NCBI ESummary).
2. DOIs → **OpenAlex** works, batch filter of 40 DOIs per request.
3. DOIs OpenAlex doesn't know → single lookup → else **title match**: title from Crossref (DataCite for arXiv), OpenAlex title search; accepted only with ≥ 0.85 word overlap (Dice coefficient of the word sets) **and** ≤ 2 years difference to the year in the reference.
4. OpenAlex list responses cut author lists at 100 authors (`is_authors_truncated`). Those works are re-fetched individually, which returns all authors (verified live: 100 → 2,932 authors for an ATLAS physics paper).
5. Two identifiers that lead to the same OpenAlex work are counted once ("duplicate").

**Biases and failure modes**

- **Coverage of OpenAlex.** Coverage is broad but uneven: weaker for non-English, regional and older literature. What OpenAlex doesn't index can't be profiled.
- **Preprint + published version.** If a list cites both the arXiv preprint and the journal article, they are two works in OpenAlex and are counted twice.
- **Title matching.** Short or generic titles ("Intelligence") can match the wrong work; the year check reduces but does not remove this. Matches by title are marked in the CSV (`match`), so they can be checked.

## Step 3 · Who are the authors?

*Author lists over 100.* List responses from OpenAlex cut author lists at 100; the tool re-fetches such works one by one, which returned the full list in a live test on 9 December 2026 (1,011 authors for a work cut to 100 in the list response). OpenAlex's current documentation no longer promises this. If a single record also comes back cut, the reference is flagged and the result page says how many references are affected.


**What happens.** For every author of every matched reference, the OpenAlex author record is fetched (batched, 50 per request). OpenAlex has already linked authorships to author records ("disambiguation").

**Biases and failure modes**

- **Disambiguation errors.** Different people with the same name can be merged into one record, and one person can be split into several. This is more likely for common names and for names that are often transliterated. A merged record mixes the fields of different people.
- **Very large teams.** For references with more than 500 authors, an evenly spaced sample of 500 authors is profiled. With reference weighting the effect on the result is negligible, but it is not exact.

## Step 4 · Which field does each author belong to?

OpenAlex classifies works into topics, which roll up into subfields, **26 fields** and 4 domains (a hierarchy based on Scopus' ASJC scheme). The classification is done by a model, not by people.

**What happens.** Each author gets a *field profile*: a distribution over fields that sums to 1.

- **Precise mode** (default when ≤ 120 authors): for every author, one grouped query counts all their works by the work's *primary* field. Profile = share of works per field.
- **Fast mode:** uses the topics listed on the author record. OpenAlex documents these as the topics an author works on most, ranked, with no stated number. **Observed in a live test on 9 December 2026: five topics per author**, regardless of career length (an author with 623 works had five). Profile = share of those topic counts per field.
- Authors without data → "Unknown".
- **Auto** (the default) uses precise mode up to 120 authors and fast mode above. The two modes give different numbers, so **profiles made in different modes are not comparable**. The mode is printed in the footer of every figure, in the statement, and in the `profile_mode` column of the data CSV.
- **Tab. 1 (subfields) uses the author's main topics in both modes.** Only the field profile (Fig. 1) uses all works in precise mode.

**Measured difference between the modes** (live test on 65 authors of nine Part 3 references):

| | Fast (top 5 topics) | Precise (all works) |
|---|---|---|
| Fields per author (mean) | 2.3 | 6.5 |
| Entropy per author (mean, nats) | 0.61 | 0.89 |
| List-level difference | total variation distance 0.066: 6.6 % of the profile shifts between fields, i.e. the absolute differences sum to 13.2 percentage points (e.g. Arts & Humanities 13.5 % vs 9.8 %) |
| OpenAlex cost | ≈ $0.0003 | ≈ $0.0068 |

**Biases and failure modes**

- **Field ≠ training or identity.** A field profile says where someone *publishes*, not what they studied or how they see themselves. Career changers and interdisciplinary researchers are described by their output.
- **Fast mode narrows people** (see table): it systematically under-states how interdisciplinary individual authors are, and slightly over-weights their main field at list level.
- **Precise mode misses works where the author is listed after position 100.** OpenAlex does not return such works when filtering by author ID, which is the query precise mode uses. Members of very large collaborations (particle physics, genomics consortia) are under-profiled.
- **Precise mode uses one field per work** (the primary topic). Secondary topics of interdisciplinary papers are ignored, which also understates breadth, but less.
- **Classification boundaries.** The following are observations of what OpenAlex's classifier returns, not judgements by this tool. Some fields are broad or cut across disciplines: philosophy sits under *Arts and Humanities*; much psychology appears under *Social Sciences* or *Neuroscience*; most AI work under *Computer Science*. Read field names as database categories.
- **Time.** The profile covers the whole career up to today, including work published long after the cited paper.
- **Productivity.** Prolific authors have stable profiles; authors with one or two works have noisy ones.

## Step 4b · A second lens: the department on the paper

**What happens.** The affiliation text that authors give on the cited paper (`raw_affiliation_strings`, e.g. *"Department of Experimental Psychology, University College London"*) is split into parts. Parts that name a unit (department, division, lab, institute, centre; also *Institut für*, *Département*, *Dipartimento* …) are matched against a keyword list that maps to the same 26 OpenAlex fields (e.g. *psycholog* → Psychology, *biostatist* → Mathematics, *philosoph* → Arts and Humanities). A department beats the school or faculty it belongs to; if only a school or faculty is named, that is used. Organisation names with *AI* / *machine learning* map to Computer Science. Several departments are split equally. Fields roll up into the four OpenAlex domains (Life, Social, Physical, Health Sciences).

A unit that names several disciplines keeps all of them: *"Department of Psychology and Neuroscience"* counts half for Psychology and half for Neuroscience. The words a rule has matched are removed before the next rule is tried, so *"Chemical Engineering"* is not also counted as Chemistry and Engineering.

Reported: the department profile, its **coverage** (share of the weight where a department was found), and the **agreement** between an author's department and their main publication field. Agreement is counted over authorships that have both, unweighted; an authorship agrees if the main publication field is one of its department fields. Because some agreement arises by chance when a few fields dominate, the tool also reports the **share expected by chance** (from the two marginal distributions) and **Cohen's κ** = (observed − expected) / (1 − expected).

Prior work: Zhang, Sun, Chinchilla-Rodríguez, Chen & Huang (2018, *Scientometrics* 117(1), 271–291) compared disciplinary diversity in departmental affiliations with diversity in reference lists using a similar keyword approach.

**Biases and failure modes**

- **Coverage is partial.** In a live sample of 78 authorships from psychology/AI papers, 40 % named a department. Large AI papers and company authors usually give only an organisation. The department profile describes the covered part only.
- **Keyword mapping.** The list is hand-written and not validated. Ambiguous units (cognitive science, information science, "Brain & Mind" institutes) are assigned to one field by rule. Non-English names are only partly covered.
- **Who gives departments differs by field.** Medicine and psychology papers list departments more often than physics or AI papers, so coverage itself is field-dependent.
- **Department ≠ training either.** It is the current organisational home, closer to "discipline" than publication fields, but still not the degree.

## Step 5 · Aggregating the reference list

**Reference weighting (default).** Each matched reference has weight 1, split equally across its *n* authors:

  share(f) = (1/R) · Σ<sub>references r</sub> Σ<sub>authors a of r</sub> p<sub>a</sub>(f) / n<sub>r</sub>

**Author weighting (optional).** Each authorship has weight 1, so large teams weigh more.

The same weights are used for institutions, sectors and countries. An author with several affiliations is split equally among them.

**Uncertainty.** Fig. 1 shows 95 % percentile bootstrap intervals: references are resampled with replacement 1,000 times (fixed seed, so results are reproducible) and the shares recomputed.

**Biases and failure modes**

- **Equal split ignores roles.** First, last and corresponding authors count the same as everyone else.
- **Weighting is a choice.** The two weightings can rank fields differently. Both are offered and the statement names the one used.
- **What the interval means.** It shows how much the profile depends on *which* references happen to be in the list. It is not a confidence interval for a population (a reference list is not a random sample), and it does not include classification or disambiguation error.

## Step 6 · Places: institutions, sectors, countries

**What happens.** Institutions and countries come from the affiliations listed on the cited paper; if there are none, from the author's last known institution (marked `place_source` in the CSV). The sector (university/education, company, facility, government, non-profit, healthcare…) is the institution's type in OpenAlex.

**Biases and failure modes**

- **Country = institution's country**, not nationality, origin or residence.
- **Missing affiliations** are more common in some fields and older papers; the "last known institution" fallback can be years later than the cited paper.
- **Sector labels** come from institution records and can be coarse: a university hospital, a company research lab or a government lab may be typed differently than you'd expect.

## Step 7 · Who knows who (co-author network)

**What happens.** Nodes are the authors of references with ≤ 25 authors. Two authors are linked if they co-wrote at least one reference in the list; the link weight is the number of shared references. Clusters are found with the Louvain method (modularity optimisation, deterministic node order). The drawing lays out each connected group separately and packs the groups into a grid (force-directed layout, fixed seed).

**Biases and failure modes**

- **It is a network of *your list*, not of the field.** Two people who often collaborate appear unconnected if you cite none of their joint papers.
- **Cliques by construction.** All authors of one paper are linked to each other. A cluster is informative only when people *recur* across several references; Tab. 3 lists exactly those people and pairs.
- **Large teams are left out** of the drawing (otherwise one 300-author paper would hide everything). They are still counted in "authors in more than one reference".
- **Modularity is not reported as a quality score:** for lists whose groups don't connect it is high by construction.
- **Privacy.** The network names real people. The data are public bibliographic records, but please discuss patterns, not individuals.

## Step 7b · Timeline (how old are the sources?)

**What happens.** Each matched reference's publication year (from OpenAlex) is compared with the **year of your work** (input field; default: this year). Reported: oldest and newest year, median year and median age, the share older than ten years, and the **Price index**: the share of references published in the five years up to and including the year of your work (age 0–4; for a 2026 work: 2022–2026), after Price (1970), who used it to describe how strongly a field builds on recent work.

**Biases and failure modes**

- **Publication year in OpenAlex** is sometimes the year of the online version, sometimes of the print issue; preprints carry the preprint year. Differences of one year are common.
- **Old works without DOIs** (classic books, early articles) are missing, so lists look *younger* than they are. Read the timeline together with the "not included" list.
- **Conventions differ.** [re]sources uses age 0–4 and prints the years of the window in the figure. Versions before this change used age 0–5 (six calendar years), which gives higher values; the six-year value is still returned by the code as `priceIndex6`. Price's chapter was not available to check the exact window; secondary sources describe it as "no older than five years".
- **Field norms differ strongly.** A low Price index is normal in the humanities and mathematics and says nothing about quality.

## Step 8 · Outputs

- **Statement text:** counts, fields ≥ 5 %, remainder as "other or unclassified", top three countries, sectors ≥ 5 %, method and weighting, version and date.
- **Figures:** each with the brand header, a subtitle stating the method, and a footer with title, number of references, weighting, data source and date, so a figure doesn't travel without its provenance.
- **CSV:** one row per authorship with weights and per-author field shares (6 decimals), so every number can be recomputed independently.

## Summary: direction of the main biases

| Bias | Typical direction |
|---|---|
| Identifier and coverage gaps | Humanities, books, non-English and Global South work **under-represented** |
| Fast mode (top 5 topics) | Individual authors look **less interdisciplinary**; main fields slightly **over-weighted** |
| Primary-field counting (precise mode) | Breadth **slightly understated** |
| Whole-career profiles | Profiles reflect **today**, not the time of citation |
| Disambiguation merges | Profiles of common-name authors become **artificially broad** |
| Reference weighting | Single-author and small-team papers count **more** than with author weighting |
| Affiliation fallback | Places can be **later** than the cited paper |
| Missing old works without DOI | Reference lists look **younger** (Price index too high) |
| Department lens coverage | Fields that list departments (medicine, psychology) **over-represented** in the department profile |
