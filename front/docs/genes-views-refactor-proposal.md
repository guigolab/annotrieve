# Genes views: refactor proposal (heatmap, annotations list, compare, pin endpoints)

Scope: `genes-heatmap-*`, `genes-annotations-table/toolbar/view`, `genes-compare-*`, `lib/genes/pin-gene.ts`, and the `annotrieve-genes` API they call.
Method: code reading plus live calls to the production xrefs API (`/loci`, `/annotations/{id}/genes`, `/hits`, `/sequence-plans`, `/sequence-estimates`). Nothing in this document is implemented yet.

## 1. Quick-pin endpoints: what is wrong today

### What the client does
- A cell pin calls `GET /annotations/{id}/genes?names=<gene>` for that one annotation, then takes the first row that has a `seqid`.
- A column pin ("pin this gene from the top") walks annotations with 4 workers, one request each, until 40 pins are collected.
- Download waits ("Waiting for transcript models…") until each pin's GFF slice has been downloaded and parsed in the browser, because the request body needs a `transcript_id` for every gene.

### What the API offers (verified live)
| Need | Better endpoint | Why |
|---|---|---|
| Coordinates and `local_id` for many annotations at once | `GET /loci?names=a,b&annotation_ids=id1,id2,…&alias=off&format=json` | One request for up to 5000 annotation ids. Rows carry `local_id`, `seqid`, `start`, `end`, `strand`, `biotype`, `matched_via` (symbol/alias), `terms` (which input matched). Paginated by `cursor`, 200 rows per page. |
| One gene card | `GET /annotations/{id}/genes/{local_id}` | Direct by id, no name matching. |
| Transcript choice | `POST /sequence-plans` or just `POST /sequences` with `transcript: "longest"` | The server picks the transcript. I posted two `loci` with no `transcript_id` and got `transcript_id` back for both. |
| Size check before download | `POST /sequence-estimates` | Returns gene count, bp, sync/async mode, over-limit flag. |

### The concrete bugs this explains
1. **Cell says "present" but the pin can be a different gene.** `/hits` counts symbol matches only and reports alias-only annotations separately (`p53`: 107 symbol hits, 30 `n_alias_extra`). `GET /annotations/{id}/genes?names=` has no alias control: it returns symbol ∪ alias. `resolveGenesForNames` then takes `withLocus[0]` without preferring `matches[].ns === "symbol"`, so an alias paralog can be pinned for a cell that was counted via the symbol.
2. **Ambiguous names are resolved silently.** In one real case (*Pheosia tremula*, `TP53`) one annotation has two loci with the same symbol on different scaffolds. The table cell is one dot, the pin takes the first, and `pinnedKeys` then lights the whole cell. The only hint is a toast.
3. **Unpin removes everything that matches the name** (`unpinMatching`), not the locus that was pinned.
4. **N+1 requests.** One request per annotation for pin, one for peek, one GFF slice per pin for Compare. Column pin cost grows with the number of annotations it has to walk.
5. **Download depends on browser-side GFF parsing.** The button is disabled until every pin has a parsed transcript, even though the server can choose one.

### Recommended pin path
- **One lookup layer**, `useLociForRows(visibleAnnotationIds, activeTerms)`:
  - Calls `/loci` with `annotation_ids` = visible rows ±1 page, `names` = active terms, `alias=off` (matches the symbol-based cell). Re-sorts by the table's order because `/loci` returns its own order.
  - Cached in React Query by `(ids, terms, scope)`. Cell pin and peek read from this cache, so they are instant. A miss falls back to one `/loci` call for that annotation.
  - Returns **all** loci per cell. More than one locus means the cell shows a "×2" badge and the pin popover lists both loci (seqid:start-end) to choose from. No silent first-wins.
- **Pin identity is `annotation_id:local_id`** (already `pin.id`). A cell shows "pinned" only if one of its loci is pinned; unpin removes exactly that locus.
- **Column pin** = one `/loci` call with the filtered annotation ids (up to the room left under `MAX_PINS`), not a walk.
- **Alias-only annotations**: show them as a lighter "alias" dot (hollow), pinnable, with the alias name in the popover. Use `alias=include` only for those.
- **Download**: send `loci: ["ann:local", …]` plus `transcript: "longest"` (or the user's preset). Send an explicit `transcript_id` only when the user picked one in Compare. Remove the "waiting for transcript models" gate. Run `/sequence-estimates` when the Download popover opens to show "N genes · ~X MB · direct/queued".
- **Keep** the GFF slice request in Compare for drawing exons. `/sequence-plans` returns metrics (`n_exons`, `cds_len`, `span`) but no exon coordinates, so it cannot draw the structure.

Not verified: behaviour of `/sequences` with `transcript` presets other than `longest`, and rate limits under many parallel `/loci` calls. Both should be checked in Phase A below.

## 2. Heatmap: scaling from 1–5 genes to 200

### Today
Tiles with counts per (clade × gene). Good at 1–12 genes. Past about 20 columns the labels rotate, tiles shrink, counts disappear, and the user scrolls horizontally through a wall of blue with no summary. At 200 columns it is technically virtualized but not readable.

### Proposal: one component, three densities chosen from the gene count (user can override)
| Genes | Density | What the user sees |
|---|---|---|
| 1 | **Bars** (as now) | Bar per clade, length = annotations. |
| 2–15 | **Matrix** | Tiles with counts, full labels. Columns sorted by prevalence by default. |
| 16–200 | **Overview + detail** | See below. |

**Overview + detail for 16–200 genes** (the new part):
1. **Summary column first, sticky**: "Genes found per annotation" for each clade, as a small stacked bar of annotations by k-of-N bins (0, 1–25%, 25–50%, 50–75%, 75–100%). It answers "how complete is this clade for my set?" with one glance and does not grow with N. It reuses the coverage histogram logic already in the Filters popover.
2. **Dense matrix**, cells without text (about 12–16 px wide), a fixed sticky taxon column, and a **sticky column header that shows the hovered or focused gene name**. A column hover or focus highlights the column and the row (crosshair).
3. **Column order controls** (one small menu): prevalence (default), input order, A–Z, "most missing first". Ordering by prevalence puts the shared core to the left and the sparse tail to the right, which is what makes 200 columns legible.
4. **Minimap strip** above the matrix when columns exceed the viewport: one pixel-wide column per gene showing overall prevalence, with the visible window as a draggable box.
5. **"Genes as rows" toggle** (transpose). 200 rows scroll vertically with a sticky clade header, which is easier to read than 200 columns. Offer it automatically once N > 40.
6. **Gene list panel** (collapsible, right): the genes with prevalence bar and a search box. Click a gene to scroll to its column; click "only this" to filter the Annotations step.

**Interaction shared by all densities** (this is the cohesion with the other views):
- Click a clade label: expand (as now).
- Click a **cell**: go to Annotations with that clade and gene applied as a filter (`listFilters.includeCells` already exists, so this is wiring, not new state).
- Click a **column header**: filter Annotations to that gene.
- Keyboard: arrow keys move a focus ring across cells; Enter opens Annotations for that cell; `aria-label` on the focused cell reads "Metazoa, BRCA1: 2,358 annotations (96%)". This replaces the canvas that is currently `role="img"` with no per-cell semantics.

Implementation notes:
- Keep the canvas renderer; add a layout function `heatmapDensity(columnCount, viewportWidth)` in `lib/genes/heatmap.ts` returning `{mode, cellW, showCounts, rotateHeaders}`. The existing `heatmapColumnLayout` is the starting point.
- The summary column is a pure function over `rowCounts` (already computed per visible row), so no new API call.
- Column sort lives in the URL (`hsort=prev|input|az|missing`) alongside `view` and `unit`.

## 3. Annotations list

### Today
One dot per (annotation × gene). A click on a dot opens a popover (details) and pinning is a second click inside it. Column headers pin from the top. Row click opens a drawer. The user cannot tell what a click will do before doing it, and pinning is the less obvious action even though it is the main one.

### Proposal
**Make the two actions explicit and close together.**
- **Dot = pin toggle.** Click or Space toggles the pin immediately (optimistic: uses the cached loci, section 1). Hover or focus turns the dot into a pin icon; a pinned cell shows a filled pin. Disambiguate with a "×2" badge when the cell has 2+ loci; clicking then opens a small chooser instead of pinning blindly.
- **Details = a small "i" affordance on hover/focus of the same cell** (and the `Shift+click`/`I` shortcut), opening the same peek popover as today, but now with data that is already in the loci cache: seqid, start–end, strand, biotype, `matched_via` (symbol/alias), sibling count, plus "Pin" and "Open gene card". Transcripts and xrefs load on demand (`/annotations/{id}/genes/{local_id}` and `/xrefs`).
- **Row click = open annotation drawer** (unchanged). Remove the duplicate inner button so a row has one focus stop (done in Phase 2).
- **Persistent selection tray** at the bottom of the Annotations step (and Compare): "6 pinned · Compare →", with chips for each pin (click to unpin) and "Clear". It makes the result of quick pinning visible without leaving the list and replaces the Compare tab's counter as the primary call to action.
- **Column header actions**: "Pin top N" becomes a small menu on the header (Pin first 5 / Pin first 10 / Pin all visible, up to the limit), using the single `/loci` batch call. Clicking the header name filters the list to annotations with that gene.
- **Toolbar**: keep search, Keep (All/Best/Latest), Filters. Move the result count into the table footer so the toolbar has one row on desktop and mobile.
- **Table footer** (sticky): "2,453 annotations · 1,501 species" + selection tray. This removes the count from the toolbar and the "pinned" counter from the header, so each fact lives in one place.

## 4. Compare

### Today
Toolbar with 6 controls on one row (pinned count, feature mode, zoom, Download, Clear, Add genes); one GFF request per pin; download disabled until all transcripts resolve; tracks list in pin order.

### Proposal
- **Group tracks by gene, then by species** (taxonomic or alphabetical), with a gene header row ("TP53 · 12 annotations"). Right now the same gene in 12 species is 12 unrelated rows in pin order.
- **Toolbar reduced to two clusters**:
  - Left: "12 pinned" and the feature display (All / Exons / CDS).
  - Right: Zoom (with a **Fit** button) and one **Download** button. "Clear" and "Add genes" move into a "⋯" menu (Add genes also stays as the empty-state action and as the tray link).
- **Download popover**: sequence type, transcript rule (Longest · Longest CDS · Most exons · All), buffer, exon coordinates, and a live line from `/sequence-estimates` ("12 genes · direct download"). The button is always enabled when there are pins. The selected-transcript picker per track stays as an override.
- **Per-track header**: species, assembly, locus (`seqid:start–end`), transcript id with the picker, and a remove (×). When a pin came from an alias match or an ambiguous cell, show a small badge ("alias", "1 of 2").
- **Lazy GFF loading**: only fetch slices for tracks in the viewport (the list is virtualizable); the rest show a skeleton. With 40 pins this removes up to 40 simultaneous requests.
- **Same empty state** card and same toolbar component as the other steps.

## 5. Cohesion across the three views

One shared vocabulary, one set of components:
- **`GenesViewToolbar`** is the only toolbar (one row desktop; wraps on mobile). Left = scope of what you see (search, density/group), right = view tools (zoom, sort), never a count.
- **`GenesFooterBar`** (new): sticky bottom bar holding counts and the selection tray. Same position in Distribution (genes · clades), Annotations (annotations · species · pins), Compare (pins · est. size).
- **Selection tray** is global: pins are visible and removable from anywhere, and "Compare →" / "Download" are reachable from any step.
- **Same interaction grammar**: click = go deeper/filter, pin icon = select, `i` = details, Esc closes any floating panel, arrows move focus in any grid.
- **Same density tokens**: row heights 40/44/52 → one `ROW_H` per view, text sizes `text-xs`/`text-sm` only, buttons `h-8`/`h-9` only.

## 6. Phased plan (each phase ships alone)

| Phase | Work | Effort | Risk |
|---|---|---|---|
| A. API alignment | Add `useLociForRows` and `pin-gene` rewrite on `/loci` (prefer symbol, expose all loci, exact unpin); download via `loci` + `transcript` preset, drop the GFF gate; verify presets and rate limits live. Tests for resolve/pin identity. | 1.5 d | Medium (touches pin identity) |
| B. Annotations list | Dot = pin toggle, hover "i", loci chooser for ambiguous cells, column-header menu, selection tray + footer bar. | 2 d | Medium |
| C. Compare | Group by gene, slimmer toolbar, Fit, Download popover with estimate and transcript rule, lazy GFF. | 1.5 d | Low–medium |
| D. Heatmap | Density function, summary column, sticky hover header, prevalence sort, minimap, transpose, cell/column click to filter Annotations, keyboard focus. | 3 d | Medium (canvas) |
| E. Cohesion pass | Shared toolbar/footer, tokens, empty states, docs. | 1 d | Low |

Order: A first because B and C depend on it and it removes the pin bugs. D is independent and can run in parallel after A.

## 7. Decisions needed from you
1. **Dot click = pin** (my recommendation) or keep "dot = details" and make pin the explicit second control? Pin-first is faster for the main task; details-first is closer to today.
2. **Ambiguous cells** (2+ loci): chooser popover on click (recommended), or pin all loci?
3. **Alias-only matches**: show as hollow dots (recommended) or hide them as the table does now?
4. **Heatmap at N > 40**: switch to genes-as-rows automatically, or only offer the toggle?
5. **Selection tray**: bottom bar in all steps (recommended), or only in Annotations?
