# /genes/new: UI audit and redesign plan

Target: `front/app/genes/new/page.tsx` and `front/components/genes-flow/*`, plus the shared pieces it reuses (`GenesQueryBar`, `GenesRankSelect`, prefix sheet).
This replaces my earlier plan for `/genes`. The old `/genes` views (heatmap table, annotation list, compare) are folded in below as views this flow carries over.

How I checked: read the code, then ran `/genes/new` on a dev server at 1440×900 and 375×812 with TP53, BRCA1, EGFR. I selected Metazoa and walked Explore → Check → Get. I did **not** press Download (it would start a ~4,300-sequence server job).

State of the tree: `/genes/new`, `components/genes-flow/`, `lib/genes/flow/` and `use-genes-flow.ts` are all **uncommitted**. `/genes/v2` is already deleted (staged), so this flow is the only alternative left. Nothing below touches the other uncommitted work.

Related notes already in `front/docs/`: `genes-ui-audit-and-plan.md` (bug and accessibility audit of `/genes`; its P8 asks whether to promote or delete `/genes/new`) and `genes-views-refactor-proposal.md` (pin/loci API, heatmap density, annotations, compare). This plan answers P8 with "promote" and reuses the second one where noted.

---

## 1. What /genes/new is today

```
Genes  (H1 + count line)                                  1 Genes › 2 Explore › 3 Check › 4 Get
[ query bar: chips · scope · edit ]
─────────────────────────────────────────────────────────────────────────────────────────────
Explore:  clade bars (select + expand)        │ "Genes found per species" histogram
          sort · group by · legend · footnote │ "Narrow it": one per species · thin · source
Check:    12-row sample, "Transcript per gene" rule
Get:      4 output cards, size estimate, Download, Copy API request
─────────────────────────────────────────────────────────────────────────────────────────────
Basket (footer): "2,553 species · 3 genes · About 4,348 sequences · 1.7 h"  [Next →]
```

It is a better shape than `/genes` for the real job (choose clades, then download sequences). The problems are in hierarchy, repetition and what it leaves out.

## 2. Audit

Severity: **B** bug or missing behaviour, **U** UX friction, **A** accessibility.

### Page and header

| # | Sev | Finding |
|---|---|---|
| N1 | U | **Step 1 is not a step.** The query bar is in the header on every step, so "1 Genes" is only the empty state. With genes typed, the page jumps straight to step 2. Clicking "1" back shows a wall of intro text and an "Explore these genes" button. The stepper reads as four steps; there are three. |
| N2 | U | **Check and Get are one decision split in two.** Check is read-only except one control ("Transcript per gene"), which is really a download option. It ends with "Choose output". Get then restates the same size sentence. |
| N3 | U | **The same estimate is shown three times**: footer basket ("About 4,348 sequences · 1.7 h · Medium. Runs as a background job."), Check heading ("about 4,348 sequences"), Get card ("About 4,348 sequences … Estimated time 1.7 h"). |
| N4 | U | **The basket's orange bar has no scale.** It is log-scaled and unlabeled, so it reads as "progress" rather than "size". "1.7 h" is alarming and unexplained. Three lines of text plus a bar plus a button make a 90 px footer on every step, 130 px on a phone. |
| N5 | U | **Chrome before content.** H1 + count line + stepper + query bar come to roughly 150 px at 1440×900. The count line also lists species before annotations, the reverse of `/genes`. |
| N6 | B | **State is not in the URL.** `step`, selected clades, coverage floor, one-per-species, thinning and transcript rule are `useState`. Refresh or Back loses them, there is no shareable link, and browser Back leaves the page instead of going to the previous step. (`/genes` had Copy link.) |
| N7 | B | **Zero-hit genes and tree errors are not surfaced.** `editorOpenSignal` is `useState(0)` and never changes, so nothing can open the gene-set editor. `GenesZeroHitsBanner` and `explorer.treeError` are used by `/genes` but not here. A gene with no annotations only shows as a struck-through chip. |
| N8 | U | **Query bar noise** (shared with `/genes`): "3/200" always shown, an unlabeled pencil, and on a phone the chips stack one per line and take ~170 px. |

### Explore (clades)

| # | Sev | Finding |
|---|---|---|
| E1 | U | **Selecting is the main action and the least visible.** A clade is selected by clicking its name; the only feedback is a faint row tint. There is no checkbox, and the one hint is a disabled "Check what you get" under "Nothing selected". |
| E2 | U | **The chart needs a paragraph to decode.** Legend says "Species with 1/3 · 2/3 · 3/3"; a footnote under the list explains bar length, the right column and the percentage. A chart you must read a caption for is not self-explanatory. |
| E3 | U | **The coverage scale is one hue at different opacities.** In dark mode the "1/3" band is a dark teal that nearly disappears on the background (visible in the screenshot). Not measured, but it looks below 3:1. |
| E4 | U | **Two charts say the same thing.** The per-clade stacked bar and the right-hand histogram both show species per coverage band. The histogram is also a filter ("click a bar to keep that coverage and above"), which is only explained in a caption. |
| E5 | U | **The right panel is a bag of controls**: coverage, one per species, thin by taxonomy, source. No summary of what is applied and no reset. "Narrow it" does not say what it narrows. |
| E6 | U | **"Group by Kingdom 3"**: the unlabeled "3" (clade count) is confusing. Same control as in `/genes`. |
| E7 | U | **No per-gene view.** With 3 genes you cannot see that EGFR is missing from Fungi. Only "how many of the set" is shown. That per-gene breakdown is exactly what the heatmap table in `/genes` provides. |
| E8 | A | `role="tree"` with `treeitem` rows that hold buttons, and no arrow-key navigation. Bars are `aria-hidden` and carry their numbers only in `title`. |

### Check and Get

| # | Sev | Finding |
|---|---|---|
| C1 | U | **The list is a 12-row sample you cannot act on.** "Showing the 12 with the most genes of 2,553". You cannot scroll, search, or remove an annotation. This is the annotation list, cut down to a preview. |
| C2 | U | The gene strip uses colour only (blue vs grey squares) and gene names appear only in `title` tooltips. |
| G1 | U | Download label is "Download FASTA" for three FASTA types and "Download TSV" for coordinates; the card titles say "Protein FASTA", "Coordinates". Use the chosen output name on the button. |
| G2 | U | "Copy API request" is a ghost button at the same size as Cancel, easy to miss for a feature developers will want. |
| G3 | U | Large selections disable the button with an explanation inside a paragraph ("too long to wait for here"). The reason and the two ways out (narrow, use the API) should sit next to the button. |

### Mobile (375 px)

| # | Sev | Finding |
|---|---|---|
| M1 | B | **Clade bars are not visible** in the Explore rows (only name and "2,553 · 57%"). Seen in the screenshot; I have not diagnosed the cause. The grid `grid-cols-[minmax(9rem,15rem)_1fr_6.5rem]` likely leaves the bar no width. |
| M2 | U | The narrowing panel and histogram stack below the list, under the fold. Coverage and source filters are effectively hidden. |
| M3 | U | Stepper shows numbers only. The subtitle is truncated. The footer basket takes about 16% of the screen. |

---

## 3. Principles

1. **One page, two decisions.** Choose which clades, then get the data. Everything else supports one of those two.
2. **The query is the title.** In the results state the query bar is the top of the page. The big "Genes" title and intro text live only in the empty state.
3. **Say each fact once.** Species, annotations and size estimate appear in one summary component, not in the header, basket and step body.
4. **The primary action is always obvious and always in the same place** (right end of the step row on desktop, bottom bar on a phone).
5. **Self-explanatory charts.** Plain-words legend, no footnote paragraph, details in a tooltip.
6. **The URL holds the state**, so Back, refresh and sharing work.
7. **Colour roles:** `primary` for actions; data uses its own ordered scale that holds up in light and dark mode.

---

## 4. Proposed flow and layout

Three steps: **Genes → Choose → Download.** Check is merged into Download.

### Empty state (step 1)

```
                        Find genes across eukaryotes
      See which clades carry a gene set, then download sequences, no assemblies needed.

      ┌──────────────────────────────────────────────────────────────────────────┐
      │ 🔍 Type a gene (BRCA1) or prefix (seleno*) …            🌐 All eukaryotes ▾ │   ← the same query bar, centred
      └──────────────────────────────────────────────────────────────────────────┘
        Try:  TP53, BRCA1, EGFR   ·   GAPDH, ACTB, RPL13A   ·   seleno*
```

### Results state

```
┌ site nav ──────────────────────────────────────────────────────────────────────────────┐
│ 🔍 [TP53 ×] [BRCA1 ×] [EGFR ×]  Add genes…               │ 🌐 All eukaryotes ▾ │ ✎   │ ← query bar (sticky)
│ ⚠ FOO not found · Review · Remove                                                      │   only when needed
│ ① Genes  ✓   ② Choose   ③ Download            2,553 species · ~4,348 sequences [Download →] │ ← step row + live summary + CTA
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                  step content                                          │
└────────────────────────────────────────────────────────────────────────────────────────┘
 (phone only) bottom bar: "2,553 species · ~4,348 seq   [Download →]"
```

Removed: visible H1 and count line (the H1 stays `sr-only`), the 90 px footer basket on desktop, "Check" as a step.

### Step 2: Choose

```
 Group by [Kingdom ▾]   View [Completeness | Per gene]   Sort [Most complete ▾]       Select all
 Species that have:  ■ all 3 genes   ■ 2 of 3   ■ 1 of 3                                    ⓘ
 ┌────────────────────────────────────────────────────────────────────┐ ┌ Refine ────────────┐
 │ ☑ ▸ Metazoa     ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇   2,553 · 57% │ │ Coverage  ≥ 2 of 3 │
 │ ☐ ▸ Viridiplantae ▇▇                                      121 · 37% │ │ [histogram/slider] │
 │ ☐ ▸ Fungi         ▇                                        32 · 33% │ │ One per species ⬤  │
 └────────────────────────────────────────────────────────────────────┘ │ Thin  [Off ▾]      │
                                                                        │ Source ● Ensembl … │
                                                                        │ 2 active · Reset   │
                                                                        └────────────────────┘
```

- **Checkboxes** make selection visible. A selected row gets the tint as well.
- **Legend in plain words**, with a stepped scale that stays distinct on a dark background. Drop the footnote; bar-length detail goes into the ⓘ popover and row tooltips.
- **Remove "3"** next to the rank. Show "Auto: Kingdom" only when Auto is chosen.
- **Refine panel**: rename "Narrow it". One list of four controls, a count of active ones and a Reset. The histogram stays as the coverage control, with the label "Coverage" and the help text in its tooltip. On a phone it becomes a "Refine (2)" button that opens a sheet.
- **Per gene** view (new, see section 6): the existing heatmap table with the same clade rows and checkboxes.

### Step 3: Download (Check + Get)

```
 ← Change selection
 ┌ Included: 2,553 annotations · 2,553 species ──────────────┐ ┌ Output ─────────────────────┐
 │ 🔍 Search                                    [Remove ✕ n] │ │ ◉ Protein FASTA  Translated CDS │
 │ ☑ Homo sapiens    Ensembl · GRCh38   2026-04  ▪▪▪ 3/3     │ │ ○ CDS FASTA                     │
 │ ☑ Herpailurus …   RefSeq · PumYag    2025-07  ▪▪▪ 3/3     │ │ ○ Transcript FASTA              │
 │ ☐ Ovis aries …    (excluded)                              │ │ ○ Coordinates (TSV)             │
 │   … virtualised, all rows …                               │ │ Transcript per gene [Longest ▾] │
 └───────────────────────────────────────────────────────────┘ │ ≈ 4,348 sequences · Medium      │
                                                               │ Background job, est. 1.7 h      │
                                                               │ [ Download protein FASTA ]      │
                                                               │ Copy API request                │
                                                               └─────────────────────────────────┘
```

- The list shows **all** included annotations (virtualised) with search and per-row exclude. It is the annotation list the old `/genes` had, in service of the download.
- Gene strip shows names on hover/focus and uses a pattern (filled vs hollow) as well as colour.
- **One size block** replaces the three repeated ones: sequence count, a Small/Medium/Large label with an explanation, and the time estimate worded as "est. 1.7 h as a background job".
- **Button names the output** ("Download protein FASTA"). When the selection is too large, the reason and both ways out ("narrow the selection · copy the API request") sit directly under the button, and "Copy API request" is promoted to a secondary button.
- Phone: the output card first, the list behind a "Review 2,553 annotations" row that opens a sheet.

### Query bar changes (shared)

Show "n/200" only when near the limit; tooltip and label on the pencil ("Edit as text"); on a phone keep chips on one scrollable line with a "+N" pill; wire the zero-hit banner and tree error that `/genes` already has.

---

## 5. Component changes

**New**
- `flow-hero.tsx` replaces `flow-ask.tsx`: centred query bar, plain-text examples.
- `flow-step-nav.tsx` replaces `flow-stepper.tsx`: three steps, live summary, primary CTA.
- `flow-summary.tsx` replaces `flow-basket.tsx`: one line (species · sequences · size label), reused by the step row and the phone bottom bar.
- `flow-refine.tsx` replaces `flow-narrow.tsx`: panel on desktop, sheet on a phone, active count and Reset.
- `flow-review.tsx` replaces `flow-check.tsx`: virtualised included-annotations list with search and exclude.
- `flow-output.tsx` replaces `flow-fetch.tsx`: the output card; the download logic moves over unchanged.
- `flow-matrix.tsx`: wraps `genes-heatmap-table` for the Per gene view.

**Edit**
- `app/genes/new/page.tsx`: new shell, banner, error alerts, `sr-only` H1, URL-driven step.
- `flow-clades.tsx`: checkboxes, plain-words legend, new colour scale, mobile layout, arrow-key navigation.
- `lib/hooks/use-genes-flow.ts`: drop the `check` step, add `excludedIds`, read and write URL state (`step`, `sel`, `cov`, `best`, `thin`, `rule`, `out`) through `use-genes-url-sync`.
- `genes-query-bar.tsx`: see above.
- `genes-heatmap-*` and `lib/genes/heatmap.ts`: fill the width, show the share as a % with one encoding, 36 px rows, one-line clade cell (from the earlier plan).

**Delete after migration:** `flow-stepper`, `flow-ask`, `flow-basket`, `flow-check`, `flow-fetch`, `flow-narrow`.

---

## 6. What happens to the old /genes views

| Old view | In the new flow | Notes |
|---|---|---|
| Heatmap table | **Choose → "Per gene"** toggle | Answers E7. Read-only at first (hover tooltips, same clade checkboxes). Density rules for 16–200 genes are in `docs/genes-views-refactor-proposal.md` §2. |
| Annotation list | **Download → included list** | Same virtualised table, but with search and exclude instead of pin. Pinning belongs to Compare. |
| Compare | **Not in the core flow.** Optional later: a "Compare structures" action on the list (up to 40 rows) opening the existing view as a sheet. | Compare answers "how do a few genes differ", while this flow answers "give me all of them". See the question below. |
| Export menu, step header, view tabs | Retired | Downloads live in the Download step only. |

---

## 7. Order of work (each phase ships on its own)

0. **Close the gaps in `/genes/new`** (N6, N7, M1): URL state, zero-hit banner, tree error, wire `editorOpenSignal`, fix the missing mobile bars.
1. **Shell:** hero, three-step nav with live summary and CTA, remove the footer basket on desktop, bottom bar on a phone, `sr-only` H1, query bar tweaks.
2. **Choose:** checkboxes, legend, colour scale, Refine panel and sheet, remove the unlabeled "3".
3. **Download:** merge Check and Get, full included list with exclude, single size block, button naming.
4. **Per gene view** using the heatmap table.
5. **Decide on Compare and retire `/genes`:** redirect `/genes` to the new flow once phases 0–4 reach parity.

After each phase: `npx tsc --noEmit`, `npm test` (there is `lib/genes/flow/clades.test.ts`), and a manual pass at 1440×900 and 375×812 in light and dark mode with the TP53/BRCA1/EGFR set.

## 8. Not verified

- The Download button was never pressed, so the job, progress and "skipped" manifest paths are read from code only.
- The mobile bar bug (M1) and the low-contrast band (E3) are from screenshots; neither is diagnosed or measured.
- Light mode was not checked.

## 9. Decisions for you

1. **Merge Check into Download.** Decided: merge (confirmed).
2. **Compare:** leave it out of the new flow for now and keep `/genes` for it, or port it as an optional action in phase 5?
3. **Default selection:** keep "nothing selected" until the user picks a clade, or start with all clades selected and show the size warning?
