# Genes page: layout, flow and sheet plan

Status: decisions locked (2026-11-30). Phase 0 (xrefs `prefix`, commit 1767510), phase 1 (page shell) and phase 2 (annotation sheet) and phase 3 (species groups, right panel removed) and phase 4 (/genes/compare, pin button) and phase 5 (docs and tests) are built. The mirror to `annotrieve/front` is skipped by decision (2026-11-30): that app has no genes code, so the Genes UI branch carries the sheet until the two are merged. Product facts live in `PRODUCT.md`; the older `genes-page-redesign.md` describes three views and predates this plan, so refresh it in phase 5.

Scope: layout, UI and user flow only. Out of scope: phone layout, reduced-motion work, contrast and target-size fixes, and the other minor audit items. Visual system stays the app's own (same tokens, blue heat ramp, one accent, amber only for warnings); no new palette.

## 1. Decisions

| # | Decision |
|---|---|
| 1 | Three levels, one job each. Page: which annotations contain my genes. Sheet: which genes are in this annotation, and what do they look like. Compare: how pinned genes differ across annotations. |
| 2 | The compare view leaves the page and lives at `/genes/compare`. The page loses its Selection tab. |
| 3 | The compare page is reached only from the Genes page and the annotation sheet: a floating pin button on the page, the toast after pinning, and a link on the sheet's Genes tab. No navbar entry. |
| 4 | The pin button is round, fixed at bottom-right (same spot as favorites), accent variant (same as `FavoritesFloatingButton`), pin icon, badge with the pinned-gene count, always visible, not mounted on the compare page. |
| 5 | The right-hand detail panel is removed. A row opens the shared annotation sheet on its Genes tab. |
| 6 | The sheet (`FileOverviewSidebar`) gets a compact header (identity, Files menu, More, close) and two tabs, Overview and Genes. It opens on Genes from the Genes page and on Overview elsewhere. |
| 7 | The Genes tab: gene search pre-filled with the page's query, Pin all, FASTA for all, gene rows that expand to transcripts and cross-references, Pin and FASTA on each row. |
| 8 | The sheet is built in this app first, then mirrored to `annotrieve/front`. |
| 9 | Searching genes inside one annotation needs a `prefix` parameter on `GET /annotations/{id}/genes` in `annotrieve-genes`. |
| 10 | Annotations are grouped under species, collapsed by default. A species row shows annotation count, genes found and latest release. Expanding shows source, assembly and release per annotation. Per-gene glyph columns are dropped. |
| 11 | The page gets a title and one-line description, and two card wrappers: the search card and the results card. |
| 12 | Search: one field (chips inside), a labelled "Search in" scope, a Search button. Typing `seleno*` opens inline suggestions under the field; "Browse and pick" opens the existing left prefix sheet, which is kept. |

## 2. Page structure

```
Genes                                  (title)
One line: what the page does and does not do   (name match, not orthology)

[ Search card ]
  [ chips + input ............ ] [ Search in: All eukaryotes v ] [ Search ]
  inline suggestions (prefix): name, count, "Add all N", "Browse and pick..."
  caveat line

[ Results card ]
  Presence | Length | Annotations 2,710 of 4,193              Download v
  species search | Source | Filters
  body: matrix, or species rows (collapsed) -> annotations

                                                   (bottom-right) pin button
```

Annotations body: species row = chevron, species, clade, annotation count, genes found (`3 of 3`), latest release. Child row = assembly, source, release. Row click opens the sheet.

## 3. Annotation sheet

```
header (fixed): organism - assembly - source - release     [Files v] [More] [x]
tabs:           Overview | Genes
Overview:       source file, features summary, BUSCO, GFF overview (unchanged)
Genes:          search (pre-filled) | Pin all | FASTA for all (estimate + quota)
                gene rows: symbol, locus, length, biotype, [Pin] [FASTA]
                expanded: transcript tracks, cross-references
```

- Files menu merges Download Source, Download BGZip and View in genome browser. More keeps contigs, JSON, Copy URLs.
- FASTA uses the existing `POST /downloads` flow (`cds`, `transcript` with optional buffer, `protein`). Limits: 5,000 sequences per request (1,000 when this plan was written), 2 active per IP, 10 per 24 hours. Show a dry-run estimate and the remaining quota before the user commits.
- Pin toast: "Added X of species" with an Open compare action.

## 4. Compare page

`/genes/compare` reuses today's Selection tracks, table, legend and download. Pins persist in `localStorage` (`annotrieve.genes.selection`) and in the URL as `sel=`; whether the compare route reads `sel=` is to be decided in phase 4. It needs an empty state that explains how to pin genes from the sheet (the pin button is always visible, so an empty compare page will be reached).

## 5. Phases

| Phase | Work | Done when |
|---|---|---|
| 0. Backend | Add `prefix` to `GET /annotations/{id}/genes` in `annotrieve-genes`; confirm min length and alias behaviour. Per the xrefs rule, commit and push to main after asking. | A prefix query returns matching genes of one annotation. |
| 1. Page shell | Title and description, search card, results card, inline prefix suggestions, "Browse and pick" opening the existing left prefix sheet (kept). | The search flow works end to end with the new wrappers. |
| 2. Sheet | Compact header, Files menu, tabs, Genes tab (search, rows, structure, Pin, FASTA), open it from the Genes page. | A gene can be searched, pinned and downloaded from the sheet. |
| 3. Annotations | Group under species, collapse, summary columns, row opens the sheet, delete the right panel. | No right panel remains and the table has no per-gene glyph columns. |
| 4. Compare | `/genes/compare`, floating pin button, toast and sheet link, empty state, remove the Selection tab. | Pins made in the sheet appear in compare; the tab is gone. |
| 5. Cleanup | Refresh `genes-page-redesign.md` (three views, new flow), update tests. Mirror to `annotrieve/front` skipped (see status). | Docs match the code. |

Phases 1 and 2 are independent and can run in either order. Phase 3 must follow phase 2, so the panel is only removed once the sheet can replace it.

## 6. Open items

- `prefix` semantics on the annotation genes endpoint (minimum length, alias handling).
- Whether `/genes/compare` reads `sel=`.
- Real pin cap shown in the badge (favorites caps at 9+).
- Sheet width when the Genes tab holds transcript tracks (not measured).
- Phase 5's mirror to `annotrieve/front` leaves the apps different until then.
