# /genes page: UI / UX / bug audit and phased fix plan

Scope: `app/genes/page.tsx` and the components it renders (`components/genes/*`, `lib/hooks/use-genes-explorer.ts`, `use-gene-set-input.ts`, `use-genes-url-sync.ts`).
Method: static code reading only. Nothing was run in a browser, so every item marked **(verify)** needs a quick repro before fixing. No graphify index exists for this folder (`graphify-out/` is absent), so files were read directly.

## 1. How the page works today

```
Header (title + summary + step tabs + Export)
Query bar  [chips | input | n/200 | Scope popover | pencil -> Gene-set editor popover]
  -> Prefix preview (inline) / Prefix sheet (left overlay)
Step header ("Where are these genes?" + Back / forward button)
View: 1 Distribution (heatmap tree)  ->  2 Annotations (virtual table + drawer + gene peek)  ->  3 Compare (tracks + FASTA)
```

State is a zustand store (`lib/genes/store.ts`) mirrored to the URL by `useGenesUrlSync`. Data comes from one `searchHits` query, and everything else is derived client-side through `createClientHitsAdapter`.

The flow is sound: one question per step, one way forward. Most problems are consistency, discoverability, and a few correctness and accessibility gaps, not architecture.

## 2. Findings

Severity: **B** = bug or wrong behaviour, **U** = UX friction, **A** = accessibility, **C** = code health.

### 2.1 Page shell (`app/genes/page.tsx`)

| # | Sev | Finding |
|---|---|---|
| P1 | U | The step navigation appears in three places: header tabs, the step header's Back / Next button, and the Export menu ("Open Compare"). Three controls do one job. The header tabs hide their labels below `sm`, leaving bare numbers 1 / 2 / 3. |
| P2 | U | The header summary line is `truncate text-[10px]` on mobile. At that size it is unreadable and usually cut off. |
| P3 | B | Fixed height `h-[calc(100vh-4rem)]` assumes a 4rem site header. On mobile browsers `100vh` includes the URL bar, so the bottom of the page is clipped. Use `100dvh`, or a flex layout from the root. **(verify)** |
| P4 | U | Fetch progress is a 0.5px `animate-pulse` bar with `aria-hidden`. There is no accessible loading announcement, and the bar is invisible against many backgrounds. |
| P5 | B | `GenesErrorAlert` always says "Search failed", even when the failure is the taxonomy tree (`fetchFlattenedTree`) and not the hits query. A tree failure is never surfaced: `adapter` stays `null` forever and the user sees skeletons or empty states. |
| P6 | A | The page has `role="tabpanel"` with `aria-labelledby="genes-tab-…"`, but `GenesViewTabs` is a `<nav>` of buttons. It has no `role="tablist"`, no `role="tab"`, no `id="genes-tab-…"`, no `aria-controls`. The ARIA references point at nothing. |
| P7 | C | The page passes about 40 props into `GenesAnnotationsView` and several into `GenesOverviewSection`. `useGenesExplorer` is a 475-line hook that returns about 60 values. Components cannot be understood or tested on their own. |
| P8 | C | `/genes/new` (`app/genes/new/page.tsx`) is a second experimental flow that reuses `GenesQueryBar`, the prefix sheet and the explorer. Two entry points to maintain. Decide whether it replaces or is deleted. |

### 2.2 Query bar and gene-set input

| # | Sev | Finding |
|---|---|---|
| Q1 | U | Input lets the user type but gives no hint that Enter is needed to commit. The placeholder mentions prefix but not Enter. The empty state does, but it disappears once there is any result. |
| Q2 | B | Pasting 1 token is not handled by `commitPaste` (it returns `false` when fewer than 2 exact tokens), so the text lands in the input uncommitted. If the user then clicks away, the draft is silently abandoned, while `nameCount` (draft included) shows the cap as if it were committed. Draft text should either auto-commit on blur or be visibly "pending". **(verify)** |
| Q3 | B | `nameCount` counts draft tokens toward `MAX_NAMES_GET`, and the input is `disabled` when `atLimit && draftEmpty`. At the limit the user cannot focus the field to read or fix it. There is no message saying why. |
| Q4 | B | `onClick` on the wrapper focuses the input. Clicking a chip's remove button calls `stopPropagation`, but clicking the "+N more" pill or the scope trigger also bubbles to the wrapper and steals focus. Minor, but visible. |
| Q5 | U | Chips are limited to 10, then "+N more" opens a popover. On mobile the field wraps to many lines and pushes content down. Collapse to one line with horizontal scroll or a count chip. |
| Q6 | A | Zero-hit chips use a 1.5px amber dot plus line-through. The dot has `aria-label` on a `<span>` with no role, so screen readers ignore it. The `title` carries the only text. |
| Q7 | U | The pencil icon ("Edit gene set as text") has no visible label and sits beside the scope control. Its relation to "+N more" is not obvious. |
| Q8 | A | `Backspace` on an empty input deletes the last chip immediately (with a toast). Easy to trigger by accident while holding the key. Better: first Backspace highlights the chip, second deletes. |
| Q9 | U | The scope popover applies changes only on close. There is no Apply or Cancel, and Escape applies instead of cancelling. Users do not expect "close = commit". **(verify)** |
| Q10 | U | Taxon search debounces at 400 ms and needs at least 2 characters, with no hint about the minimum. The result list is capped at 8 with no scroll hint. `DraftList` has a dead `taxa.length === 0` branch. |
| Q11 | U | Gene-set editor "Apply text" replaces the whole set, but Apply and per-row remove coexist. After removing a row, the textarea draft is overwritten by an effect (`setDraft(queryNames.join(", "))`), which discards unsaved edits typed in the same popover. |
| Q12 | A | The mobile variant of the editor wraps the trigger in `<span role="button">` that contains a real `<button>`, giving nested interactive roles and double tab stops. |
| Q13 | U | The prefix sheet is a custom `fixed inset-0` overlay (not `Sheet`). No focus trap, no `role="dialog"`, no `aria-modal`, and it does not restore focus to the opener on close. The backdrop button is labelled "Cancel prefix sheet" and is tabbable. |
| Q14 | U | In the prefix sheet, "Remove shown" really means "uncheck pending names", and "Add shown" ignores names already in the set silently. Both labels are ambiguous. "Keep as one term" and "Add N to gene set" are two competing primary paths with similar weight. |
| Q15 | B | In the prefix sheet, the bucket chips and bulk buttons only render when `draft.trim() && rows.length > 0`, but `rows` can still hold the previous prefix's data while the new debounced query runs (stale rows during the 400 ms debounce). Selecting then is possible against an old list. **(verify)** |

### 2.3 Distribution (heatmap)

| # | Sev | Finding |
|---|---|---|
| D1 | U | "Where are these genes?" gives no legend or scale. The user must hover a column to learn what colour means. A one-line legend (colour ramp, unit) is missing. |
| D2 | U | Rank "Group by" defaults to Auto without saying what rank Auto resolved to. |
| D3 | U | "N genes not found · Review" opens the gene-set editor popover through a signal counter (`editorOpenSignal`). It works, but the popover is anchored to the pencil icon far from the "Review" link, so the relation is lost. |
| D4 | A | Row label uses `tabIndex={0}` on a non-interactive `div` (line 314). Heatmap cells are drawn on canvas with only an `img` label, so keyboard and screen-reader users get no per-cell values. |
| D5 | U | Expanding a clade does not scroll it into view. "Load more" appends silently at the bottom. |
| D6 | C | `genes-heatmap-table.tsx` is 990 lines and mixes layout maths, tooltips, canvas drawing and scroll shadows. |

### 2.4 Annotations view

| # | Sev | Finding |
|---|---|---|
| A1 | B | **Stale copy:** the table is always rendered with `pinMode="inspect"` (`genes-annotations-view.tsx:377`). The compare empty state tells users to "Switch to Pin mode in Annotations and click a gene cell". No Pin mode toggle exists. The `pinMode === "pin"` branches in the table are dead code. |
| A2 | U | Pinning is discoverable only by clicking a cell to open a popover, then clicking "Pin to compare". It is a two-step path to the most important action. The column header pin (pin all in this column) has an icon but is unexplained. |
| A3 | B | The row is `role="row"` with `tabIndex=0`, and inside it is one big `<button>`. Two focus stops per row, and Enter on the row and click on the button do the same thing. The grid has no `role="gridcell"` / `columnheader`, so `role="grid"` is incomplete. |
| A4 | A | Arrow-key navigation is registered on `window` and only active while the drawer is open. When the drawer is closed there is no keyboard row navigation at all. Arrow keys also hijack scrolling while the drawer is open if focus is elsewhere. |
| A5 | B | `onOpenGeneCell` awaits `resolveGenesByName` without error handling or a loading state: a network failure rejects an unhandled promise, and the peek never opens. The click gives no feedback while it waits. **(verify)** |
| A6 | B | The peek popover is positioned from a rect captured at click time (`position: fixed`). `onScrollClosePeek` closes it on table scroll, but not on window resize, drawer open or sidebar changes, so it can drift. |
| A7 | U | When the drawer is open on screens `< lg`, the table is `hidden` and the drawer takes the full screen. The user loses table position (virtualised scroll resets on remount). Prev / next only works with ArrowUp / ArrowDown, so there are no touch controls. |
| A8 | U | The result count (`N of M annotations · K species`) is hidden below `sm`. |
| A9 | U | Filters popover is 28rem wide with no responsive cap, so it overflows on phones. Active filters appear in a separate chip row, but "Reset" lives in three places (popover header, chip row, empty state). |
| A10 | U | The search box is labelled "Search organisms…", but the `/` shortcut isn't advertised anywhere. The 150 ms debounce effect re-runs `onSearchChange` whenever the parent callback identity changes, which risks loops if the callback isn't stable. **(verify)** |
| A11 | C | `GenesAnnotationsView` takes `filter: _filter` and ignores it, plus `activeNames` and `activeTerms` overlap (`activeNames` has since been removed). Table duplicates sort-header markup three times. |
| A12 | U | Empty state ("No annotations match") offers a Reset button only when `showReset`. If no filter is active and the result is empty, there is no action. |

### 2.5 Compare view

| # | Sev | Finding |
|---|---|---|
| C1 | B | Empty state copy is wrong (see A1). Button label "Add genes" does not say it goes back to Annotations. |
| C2 | U | "Clear" has no confirmation but does offer Undo. Good, but "Clear" and "Add genes" sit next to Download with equal weight. Primary action (Download) is the same size as the rest. |
| C3 | U | Sequence download needs transcripts to resolve first. The Download button is disabled with only a `title` tooltip as an explanation. Touch users never see it. |
| C4 | B | `bufferBp` is a free text → number string. `clampBufferBp` clamps silently, so entering 999999 downloads with a different value than shown. Show the clamped value or an error. Number input also lets `e`/`-` through. |
| C5 | U | `zoom` resets to 1 whenever the pin set changes, which discards the user's zoom while they remove one pin. |
| C6 | U | Zoom shows as a percentage; nothing explains that it zooms the genomic axis, and there is no fit-to-window button. |

### 2.6 Export menu

| # | Sev | Finding |
|---|---|---|
| E1 | U | Four unlike items in one popover: two direct downloads, one inline sub-form, two "navigate elsewhere" rows that look like downloads. Two of the four items do not export anything. |
| E2 | B | The pipeline is recomputed (`getPipeline()`) every time the menu opens, over all annotations. With thousands of annotations that blocks the main thread on open. **(verify)** |
| E3 | U | Disabled "Export" button (no adapter) has no explanation. |
| E4 | A | The heatmap export is only available while the Distribution view is mounted (registered through `useRegisterExport`), and the menu then shows a navigation button instead. Behaviour changes with view with no hint beforehand. |

### 2.7 Cross-cutting

| # | Sev | Finding |
|---|---|---|
| X1 | U | Loading states are three different patterns: skeleton rows, spinner, and the top bar. Empty states are three differently-styled dashed cards with different copy tones. |
| X2 | U | Mixed button heights (h-7, h-8, h-9) and ad-hoc font sizes (`text-[10px]`, `text-[11px]`, `text-xs`). Touch targets under 44px on mobile (chip remove 12px icons, pencil 32px). |
| X3 | A | Colour carries meaning in several places (source dot, zero hits, pinned rows) without text alternatives or sufficient contrast checks. `text-muted-foreground` on `bg-muted/50` at 10–11px likely fails WCAG AA. **(verify)** |
| X4 | B | URL history: opening the drawer pushes a history entry and closing calls `router.back()`. If the user deep-links straight to a URL with `ann=`, `drawerPushedRef` is false so close replaces. This is fine, but `router.back()` after a refresh could leave the app entirely. **(verify)** |
| X5 | U | There is no "share" or "copy link" affordance although the whole state is URL-encoded. |
| X6 | C | Props named inconsistently (`onApplyText` vs `onApply`, `onClose` vs `onCancel`). Lots of inline `lib/genes/*.test.ts` exist for logic, but no component tests exist. |

## 3. Phased plan

Principle for every phase: smallest change that removes the problem, reuse existing `components/ui/*` primitives, no new dependencies, and keep each phase shippable on its own. Run `npm run lint`, `tsc --noEmit` and the existing `lib/genes/*.test.ts` after each phase.

### Phase 0: Reproduce and lock down (0.5 day)
Goal: turn every **(verify)** into a confirmed or dropped item before touching code.
- Run the page against the xrefs API and walk the three steps on desktop and a 375px viewport.
- Add a short repro note per confirmed bug to this file (✓ or ✗ on each row).
- Add Vitest tests for the pure logic that bugs depend on: `commitDraft` and `commitPaste` cases (Q2), `nameCount` at the cap (Q3), `clampBufferBp` (C4).
- Exit: list of confirmed bugs; failing tests for the logic ones.

### Phase 1: Correctness bugs (1 day)
Small, low-risk, high value.
1. **A1 / C1**: remove the dead `pinMode="pin"` branches from the table (or wire a real toggle). Fix the compare empty-state copy to: "Open a gene in Annotations and choose Pin to compare." Rename the button "Go to Annotations".
2. **P5**: separate error sources. Expose `treeError` from `useFlattenedTreeStore`; show "Could not load the taxonomy" with its own Retry. Title the hits error "Gene search failed".
3. **A5**: wrap `onOpenGeneCell` in try/catch, show `toast.error`, add a pending state on the clicked cell (reuse `pendingPinKeys` style).
4. **C4**: clamp on blur and show the clamped value; use `inputMode="numeric"` and strip non-digits.
5. **Q3**: do not disable the input at the limit. Allow focus, and show "Gene limit reached (200)" under the bar.
6. **Q2**: commit a single pasted token on paste when it is a valid name, and commit the draft on blur if it parses cleanly. Otherwise show an inline "Press Enter to add".
7. **Q15**: gate bucket chips and bulk buttons on `!query.isFetching && debounced === draft.trim()`.
8. **Q11**: only reset the textarea draft when the editor opens, not on every `queryNames` change.
9. **P3**: replace `h-[calc(100vh-4rem)]` with `h-[calc(100dvh-4rem)]` in `page.tsx` (and `/genes/new` if kept).
- Exit: each fixed item has a test or a recorded manual repro.

### Phase 2: Accessibility and keyboard (1.5 days)
1. **P6**: make `GenesViewTabs` a real `role="tablist"` with `role="tab"`, `id="genes-tab-…"`, `aria-selected`, `aria-controls`; arrow-key roving focus. Keep the visual design.
2. **Q13**: rebuild the prefix sheet on the existing `Sheet` primitive (side="left") to get focus trap, `role="dialog"`, Escape, and focus restore for free.
3. **Q12**: drop the wrapper `<span role="button">` in the mobile editor; open the sheet from the real trigger.
4. **A3 / A4**: one focus stop per row. Make the row the focusable element with `aria-selected`; drop the inner button. Add Arrow Up/Down roving between rows when the grid has focus (not window-level) and Enter to open.
5. **Q6, Q8, X3**: text alternatives for state dots (`sr-only` text), two-step Backspace, and a contrast pass on `text-[10px]` / `text-[11px]` muted text (bump to `text-xs` and `text-foreground/70`).
6. **D4**: remove `tabIndex` from the non-interactive label; add a visually hidden table summary or a "View as table" toggle for the heatmap.
7. **P4**: add `role="status"` / `aria-live="polite"` text ("Updating results…") alongside the top bar.
- Exit: keyboard-only walkthrough of all three steps passes; axe (browser extension) shows no critical issues on each view.

### Phase 3: UX simplification and navigation flow (2 days)
1. **P1 (one nav)**: keep the header stepper as the single navigation. Keep the step header's primary forward button, but remove Back (the stepper does that), and replace the Export menu's two "Open …" rows with a plain hint line. Show step labels on mobile as the current step name only ("2 · Annotations").
2. **E1**: split Export into direct downloads only (Annotations TSV, Gene coordinates, Heatmap, Sequences). Items unavailable in the current view are disabled with visible helper text ("Available in Distribution"), never navigation buttons.
3. **Q1 / Q5**: placeholder "Type a gene, press Enter"; show an "↵ add" hint chip while the draft is non-empty. On small screens render chips in one scrollable line with a `+N` pill.
4. **Q9 / Q10**: scope popover gets explicit **Apply** and **Cancel**; Escape cancels. Show "Type 2+ letters" hint; scrollable results.
5. **D1 / D2**: add a one-line legend above the heatmap (colour ramp, unit) and show the resolved rank next to "Auto" (for example "Auto · Order").
6. **D3**: render the zero-hit "Review" action as a small banner under the query bar instead of a link in the distribution toolbar, so it works in every step.
7. **A2**: add a visible Pin button in the annotation drawer header and the first-column hover state; one-line tip below the table header on first visit (dismissible, `localStorage`).
8. **A7**: mobile drawer gets Prev / Next buttons and a Back-to-list label; keep scroll position (do not unmount the table, use `hidden` on the wrapper only).
9. **A8 / A9**: always show the result count (compact on mobile); make the filters popover `w-[min(28rem,calc(100vw-2rem))]`; keep Reset in one place (the chip row) plus the empty state.
10. **A12 / X1**: one shared `EmptyState` component (icon, title, hint, optional action) used by the main empty state, distribution, annotations and compare. One shared loading skeleton.
11. **X5**: add a "Copy link" button in the header (URL already holds the state).
- Exit: a first-time user can go from empty page to a downloaded FASTA without leaving the header and primary buttons; no step has more than one primary button.

### Phase 4: Performance and robustness (1 day)
1. **E2**: compute the export pipeline lazily on click (not on menu open), or memoise it by filter key and reuse `annotationsPipeline` when the Annotations view is active.
2. **A10**: stabilise `onSearchChange` (`useCallback` in the store selector) or move the debounce into the store setter.
3. **A6**: close the peek popover on resize and when the drawer opens, or anchor it to the cell element instead of a captured rect.
4. **C5**: keep zoom unless the pin count goes from 0 to something.
5. **X4**: guard `router.back()` with `window.history.state?.idx > 0` (or fall back to `replace`).
6. Measure with the React Profiler on a large set (about 200 genes, thousands of annotations): record commit time for typing in the query bar and for toggling a source filter. Fix only what exceeds roughly 50 ms.
- Exit: no main-thread block over 100 ms when opening Export or typing in search with a large result.

### Phase 5: Code health (1.5 days, optional but recommended)
1. **P7**: split `useGenesExplorer` into three hooks (`useGenesHits`, `useGenesFilters`, `useGenesDerived`) and group props into objects (`filtersProps`, `tableProps`, `drawerProps`) passed to `GenesAnnotationsView`. Remove unused props (`filter`, `group`, `openPopover`).
2. **A11 / D6**: extract `SortHeader` from the table; split `genes-heatmap-table.tsx` into layout maths, canvas drawing and tooltip files.
3. **P8**: decide on `/genes/new`: promote it or delete it, and drop the duplicate wiring.
4. **X2 / X6**: a small design-tokens pass (button heights h-8 / h-9 only, text sizes `text-xs` / `text-sm`, 44px touch targets on mobile). Add React Testing Library smoke tests for the query bar, the step tabs, the export menu and the compare empty state.
- Exit: no component takes more than about 15 props; the files above are under about 400 lines.

## 4. Suggested order and effort

| Phase | Effort | Risk | Why this order |
|---|---|---|---|
| 0 Repro | 0.5 d | none | Avoids fixing things that aren't broken |
| 1 Bugs | 1 d | low | Wrong behaviour and wrong copy first |
| 2 A11y | 1.5 d | low–med | Mostly markup, prefix sheet rebuild is the biggest piece |
| 3 UX | 2 d | med | Visible changes; do after bugs so reviews are clear |
| 4 Perf | 1 d | low | Needs measurement first |
| 5 Code health | 1.5 d | med | Safe only once behaviour is locked by tests |

Total about 7.5 days. Phases 0 and 1 alone remove the real bugs and can ship first.

## 5. Not verified

- Nothing above was run. Items tagged **(verify)** are suspected from reading the code only.
- The backend (`annotrieve-genes`, formerly `annotrieve-xrefs`) behaviour, error shapes and rate limits were not inspected.
- Contrast and touch-target claims are estimates from class names, not measured.
