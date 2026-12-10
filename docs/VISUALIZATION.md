# Figures and branding

## Brand

- **Wordmark:** the text `[re]sources.` in black, with the full stop in the accent green. On the pages it is set in Archivo ExtraBold (masthead and footer); on every exported figure and the card in Manrope ExtraBold, top left. There is no logo image; `logo.png` and `logo-mark.png` are no longer used. The footer line of each figure starts with "Created with [re]sources." and is closed by a small green square.
- **Colour in figures:** one validated palette (Okabe–Ito, yellow replaced by violet). Colour follows the entity, never its rank: fields get the palette in order of size within one analysis; every **sector** (university, company, research facility, government, non-profit, healthcare, archive) and every **world region** (Europe, Northern America, Asia, Latin America and the Caribbean, Africa, Oceania) keeps the same colour in every analysis. Institutions are coloured by their sector, countries by their region. Each figure has its own legend, and every value is also printed as text.
- **Accent:** one strong green, `#15803D` (set in `config.js`): the full stop of the wordmark, the primary button, focus rings, the "Read before use" bar and the ≤ 5-year band in the timeline. It passes 4.5:1 against white, also as a button background under white text. Errors use their own red.
- **Endorsement:** "a project by scitizen" in small grey Manrope under the masthead paragraph and in the footer of the pages. It is not on the figures or the card.
- **PDF export:** always **one landscape A4 page**. All seven figures are redrawn in a compact form (no repeated wordmark or footer, top rows only: 7 fields, 10 references, 6 countries, 6 institutions, 7 department rows) and set in three columns in reading order. The figures are drawn as narrow as still fits on the page, so the type is as large as possible; if a list is so long that even the widest version does not fit, the figures are scaled down rather than spilling onto a second page. A header gives the wordmark, the title of the work, key numbers, weighting, mode and date; the footer has "Created with [re]sources" and the address of the tool as a link (`site` in `config.js`, by default https://resources.scitizen.eu). Figures are stored as lossless images at 3× so the small type stays sharp; header and footer are real text in Helvetica.
- **Editorial rules (design review):** no eyebrow labels above headlines; figures sit directly on the page between hairlines instead of in identical cards; plain sentences instead of "A · B · C" meta strings; true black ink.
- **Type:** Archivo ExtraBold at 118 % width for headings and the key numbers, Manrope for text, labels, controls and everything inside the figures. Both are self-hosted (`fonts/`, SIL OFL).
- **Page:** white, black ink, grey labels `#6B6B6B`. A masthead (wordmark, navigation, one paragraph) sits over a 5 px black rule; each section opens with a 4 px rule; controls are square with 2 px ink borders; the form sits directly on the page, without a card. Modelled on the earlier Citeprint design.
- **Every figure is a branded object:** wordmark, title, a subtitle that states the method, the chart, and a footer with *Who shaped this? · work title · number of references · weighting · data source · date*. Exports are exactly what is shown on the page (WYSIWYG), with the font embedded so PNGs look identical everywhere.

## Figures

| | Question | Form |
|---|---|---|
| Fig. 1 | Which fields shaped the list? | 100 % bar + ranked bars with 95 % bootstrap intervals |
| Fig. 2 | Who wrote each reference? | One 100 % bar per reference; "about:" = the work's own field |
| Fig. 3 | Publications or departments? | Dumbbell per field: dot = publication fields, ring = department named in the affiliation; coverage and agreement stated |
| Fig. 4 | How old are the sources? | Dot timeline (one dot per reference, coloured by main field; bars when dense), ≤ 5-year window shaded with the Price index, median line |
| Fig. 5 | Which institutions and sectors? | Sector bar + top 12 institutions, shaded by sector in a grey ramp |
| Fig. 6 | Which countries? | Ranked bars, neutral grey |
| Fig. 7 | Who wrote with whom? | Co-author network; node size = references, colour = main field or cluster |
| Tab. 1–4 | Subfields, domains, clusters, recurring authors and pairs | Tables |
| Card | Shareable summary | 1200 × 630 px |

## Colour

- **Categorical: Okabe–Ito**, the standard colour-vision-deficiency-safe palette in scientific figures, with yellow replaced by violet (yellow failed the lightness check on white): `#0072B2 #E69F00 #009E73 #D55E00 #56B4E9 #CC79A7 #6A3D9A`. Validated with a CVD/contrast checker: all adjacent-pair checks pass; orange and sky blue are below 3:1 contrast on white, so every segment is also named with its value.
- Fields get colours **by rank in the whole list**; the same field keeps its colour in every figure. Only the top 7 get hues; the rest is **Other fields** (`#A8A8A8`), missing data **Unknown** (`#DDDDDD`).
- **Hue is reserved for fields.** Countries (Fig. 6) are neutral grey and sectors (Fig. 5) use a grey ramp, so a colour never means two things on one page.
- Clusters (Fig. 7, optional) use the same seven hues in order of cluster size.

## Deliberately not drawn

- No diversity score or gauge (no reference distribution to judge against).
- No gender chart.
- No modularity score for the network (misleading for disconnected groups).
