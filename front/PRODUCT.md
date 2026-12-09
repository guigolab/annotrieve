# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: a genomics researcher or bioinformatician who needs to know where a set of genes appears across eukaryotic genome annotations, then pull the relevant annotations and gene models out for analysis (TSV, GFF-derived gene structures). They work from gene symbols or prefixes, scope by taxon, and move between clade-level overview and individual annotations.

Secondary (served, not optimized for): a wet-lab biologist checking whether a gene exists in a given species. Entry points and terminology should stay readable for them.

## Product Purpose
The Genes page of Annotrieve answers "which annotations contain my gene set, across which clades?". One query (gene names or prefixes plus an optional taxon scope) drives three views: Presence and Length (clade × gene matrices) and Annotations (the matching annotations, grouped under species). Opening an annotation shows the shared annotation sheet, where the user searches the annotation's genes, pins them and downloads their sequences. Pinned genes are compared on a separate page, `/genes/compare`. Success is that a researcher gets from a gene list to a trustworthy set of annotations and gene models, with the query shareable by URL.

## Positioning
Annotrieve aggregates GFF annotations from Ensembl, NCBI RefSeq, NCBI GenBank and the community registry in one place. The Genes page is a name-match search across that corpus, not an ortholog finder. It states this limit permanently ("Name match, not orthology") and treats "not found" as "not found under this name", never as absence.

## Operating Context
- Deployed as part of the Annotrieve site (https://genome.crg.es/annotrieve), served under a base path, statically exported, against the production API.
- Query state lives in the URL (`names`, `view`, `sel`, and others), so views are shareable and restorable.
- Typical session: enter or paste gene names, optionally scope by taxa, read the clade matrix, narrow to annotations, open an annotation, pin genes, then compare the pins on their own page and download.
- Used on desktop. Users are unlikely to visit this page from a phone, so phone layout is not a requirement (confirmed by the user).

## Capabilities and Constraints
- Gene set input: exact names, prefixes ending in `*` resolved through a prefix picker, paste, edit as text. The gene set is capped.
- Three views on the page: Presence, Length, Annotations. One query fetch; switching views does not refetch. The Annotations view groups annotations under species, collapsed by default.
- The compare view is separate from the page, at `/genes/compare`. It is reachable only from the Genes page (a floating pin button at bottom-right in the same place and accent colour as the favorites button, always visible, with a badge counting pinned genes) and from the annotation sheet (a toast after pinning and a link on the Genes tab). There is no navbar entry. Pins persist across pages.
- The Genes page has a title and one-line description, a search card (chips field, labelled "Search in" scope, Search button, inline prefix suggestions, "Browse and pick" opening the existing left prefix sheet) and a results card holding the three tabs.
- The detailed plan and decisions are in `docs/genes-page-plan.md`.
- The shared annotation sheet (`FileOverviewSidebar`) is restructured into a compact header (identity, a Files menu that merges the download and browser buttons, More, close) with two tabs, Overview and Genes. Overview keeps today's four sections unchanged. The Genes tab holds a gene search (pre-filled with the page's query), Pin all and FASTA for all, and gene rows that expand to transcripts and cross-references, each with Pin and FASTA. It opens on Genes from the Genes page and on Overview elsewhere. The Genes page opens this sheet instead of its own right-hand detail panel. It lives in this app; `annotrieve/front` has no genes code, so it is not ported until the two apps are merged.
- Downloads act on the current filtered list; TSV exports carry the query in comment headers and are capped (the redesign spec records 10,000 rows).
- Heatmaps and violins are drawn on canvas/SVG for scale; the gene set is capped at 50 names (`MAX_NAMES_GET`).
- Terminology to keep consistent: clade, annotation, alias match, "not found", pin (code also calls the pinned set the Selection).
- FASTA is served by the xrefs API (`POST /downloads`: `cds`, `transcript` with an optional flank buffer, or `protein`; queued, then polled). It is capped at 5,000 sequences per request, 2 active downloads per IP and 10 downloads per 24 hours, so the UI must show an estimate and the remaining quota.
- "Get sequences" is the page's one primary action, a button in the results card header on every tab with a live count. It opens a right drawer: Genes (the search's genes, each can be left out), Annotations (all listed, ticked rows, best annotation per species when that changes the list, pinned gene models) with an estimated sequence count each, Sequence options, then Start download. Over the 5,000 limit it offers one-click fixes. The job runs in the same drawer (progress, saved, per-gene report, download again) and the button shows its progress when the drawer is closed. Annotations rows carry checkboxes (species rows tick their best annotation) and a selection bar ("n annotations selected", "Select best per species", "Clear", "Get sequences for selection"). The old Download menu of the Annotations tab is "Export" (TSV and gene coordinates). Downloads of at most 50 genes do not use the daily quota. State: `lib/genes/dataset.ts` (pure scopes and counts), `lib/genes/dataset-store.ts` (ticked rows, drawer).
- Searching the genes of one annotation currently supports exact names only (symbol or alias, no wildcards). A `prefix` parameter on `GET /annotations/{id}/genes` in `annotrieve-genes` (formerly `annotrieve-xrefs`) is a planned dependency of the sheet's Genes tab.

## Brand Commitments
- The Genes page belongs to the Annotrieve visual system and must share it with the rest of the app (confirmed by the user, 2026-11-30): the shared design tokens in `app/globals.css` (identical to `annotrieve/front`), one `primary` accent, the existing blue heat ramp, amber reserved for warnings, quiet flat surfaces (see `docs/genes-page-redesign.md` §2 and §10). The page's character comes from its structure and content, not from a separate palette.
- The brand gradient (primary → secondary → accent) on the "Annotrieve" wordmark is an intentional brand element (`lib/brand-gradient.ts`).
- Changes to shared primitives in `components/ui/` affect the whole app and must be mirrored in `annotrieve/front` or scoped to Genes.

## Evidence on Hand
- Product spec and decisions: `docs/genes-page-redesign.md` (v1, with decisions D-1 to D-15; its three-view description predates the current four tabs), `docs/genes-page-roadmap.md`, `docs/genes-ui-audit-and-plan.md`, `docs/genes-views-refactor-proposal.md`.
- Live data from the production API; the dev server proxies it.
- No testimonials, usage metrics or user research are on hand. Do not invent any.

## Product Principles
1. One intent, one control: if two controls do the same thing, remove one.
2. The query changes only in the query bar; views read it.
3. No silent data changes: hidden or filtered rows are always counted, with a one-click reset.
4. Say what the data cannot tell you: name match is not orthology, and absence of a name is not absence of a gene.
5. Quiet visuals, recoverable actions: neutral surfaces, undo instead of confirm dialogs.

## Accessibility & Inclusion
The redesign spec sets: tabs with roving tabindex, matrices and tables as grids, counts in a polite live region, targets of at least 32px (44px on touch), never colour alone for state, and `prefers-reduced-motion` respected. No formal standard such as WCAG AA is recorded as required; confirm before treating it as a gate.
