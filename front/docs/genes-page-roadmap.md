# Genes page roadmap

Working notes for the end-to-end Genes flow: [annotrieve-genes API](../../../../annotrieve-xrefs/api/) (repo folder still `annotrieve-xrefs`) + [front Genes page](../app/genes/page.tsx). Complements [genes-page-redesign.md](./genes-page-redesign.md) and the short wishlist in the repo-root `GENES PAGE.txt`.

Last updated: 2026-10-30.

---

## Current baseline

| Area | What exists today |
|------|-------------------|
| Discovery | `GET/POST /hits`, `GET /names` (presence via `xref_file`) |
| Annotations UI | Client adapter over full hits; virtual table; drawer; pin column |
| Locus resolve | Per-annotation `GET /annotations/{id}/genes?names=` (N requests for column pin) |
| Compare | Up to 40 pins; N GFF streams; longest transcript client-side; `POST /sequences` |
| Exports | Client hits TSV (no coords, 10k cap); heatmap PNG/SVG/TSV; Compare FASTA |
| Corpus unused by HTTP | `gene_hit`, `xref_meta`, `namespace_stats`, `xref_label` / FTS |

Prerequisite for locus features: finish `gene_hit` symbol/alias repair (`python -m gene_corpus.repair_gene_hit_deletes`) so stale via_level>0 names are gone.

---

## Product ideas (owner list)

1. **Annotations TSV with matching gene coordinates**, plus a GFF slice URL or download (path vs URL TBD — see below).
2. **Make the Genes page faster and more robust.**
3. **Further polish** — easier to interpret and navigate.
4. **Multi-alignment** on Compare pins.
5. **Exploit the heatmap more** as navigation, not only visualization.

---

## 1. Locus-aware annotations export

### Problem

Annotations download today is client-side presence/matched-terms TSV (`hitsToTsv`), no coordinates, capped at `GENES_TSV_DOWNLOAD_CAP` (10 000). Users who want “every match locus” cannot get it from the UI.

### Target

Server-backed export (after `gene_hit` is clean), one row per gene locus match, for example:

| Column | Notes |
|--------|--------|
| `annotation_id` | |
| `organism` / `taxid` / `source` / `assembly` | From corpus `annotation` |
| `matched_name` | Query term that hit |
| `primary_name` | From `gene_hit` |
| `local_id` | Shard gene id |
| `seqid`, `start`, `end`, `strand` | Coordinates |
| `gff_url` | Public GET slice URL (preferred) |

### GFF path vs URL vs bulk download

| Option | Pros | Cons |
|--------|------|------|
| **`gff_url` in TSV** | Sheet is self-documenting; scripts can curl later | Needs a stable public slice route |
| **Filesystem `gff_path`** | Easy internally | Useless externally; leaks infra |
| **Separate “Download GFF”** | Clean TSV; bulk is its own action | Two steps for users |

**Recommendation:** TSV with **coords + public `gff_url`** (e.g. `…/annotations/{id}/gff?seqid=&start=&end=`), plus an optional toolbar action for **bulk GFF** over the same locus list. Do not put host filesystem paths in the download.

### API sketch

- `POST /export/loci` (or equivalent) → `text/tab-separated-values`
- Body shaped like hits scope: `names[]`, tax filters, optional `annotation_ids[]` / “current visible set”
- Same query powers **batch pin resolve** (see §2)

---

## 2. Faster and more robust UI

Highest-impact engineering, mostly independent of visual polish:

1. **Batch locus resolve from `gene_hit`** — replace N× `/genes?names=` for column pin, peek, and pin-many. One request → fill up to `MAX_PINS` (40).
2. **Stop materializing every annotation row** for the virtual table (`limit: Number.MAX_SAFE_INTEGER` in the annotations pipeline). Window, index, or server-page.
3. **Compare cost** — fewer full GFF parses: e.g. `GET …/genes/{local_id}/transcripts?prefer=longest`, or cache parsed tracks.
4. **Hardening**
   - Pins / Compare state shareable (URL or pack id)
   - Verify prefix-add and filter-reset bugs (`GENES PAGE.txt`)
   - Unify GFF API base (Compare still hardcodes annotrieve `api/v0` in places)
   - Clearer empty / error / partial-failure states on sequences

Robustness here means fewer round-trips, explicit caps, and resumable exports — not more chrome.

---

## 3. Polish: interpretability and navigation

One job per view, stronger cross-links:

| View | Job | Navigation out |
|------|-----|----------------|
| **Distribution** | Where in the tree? | Cell/row → Annotations filtered (tax + gene) |
| **Annotations** | Which assemblies? | Pin / drawer / export / Compare |
| **Compare** | How do loci look? | Sequences / later alignment |

Also worth polishing: denser legend for coverage / matched terms; sticky summary (“searched X / filtered to Y”); shared gene-column language between heatmap and annotations table (column width helpers already exist).

---

## 4. Multi-alignment

Only after Compare is fast and pins are trustworthy. Layers:

1. **v0 — visual only (today):** side-by-side tracks, longest transcript default.
2. **v1 — sequence MSA:** for pinned transcripts, reuse `POST /sequences` → client or server aligner (MAFFT/muscle) on CDS or protein; protein is usually better cross-species. Cap (e.g. ≤20 sequences). Action: “Align current pins”.
3. **v2 — exon / structure:** map exons into a common frame after sequence alignment — harder; defer.

Do not invent a new pin model; alignment consumes the existing Compare pin tray.

---

## 5. Exploit the heatmap

[`genes-heatmap-table.tsx`](../components/genes/genes-heatmap-table.tsx) is already a strong virtualized canvas view; it is underused as an **index** into the other tabs.

Ideas:

- **Click gene column header** → Annotations filtered/sorted to that gene (and/or pin-column shortcut).
- **Click taxon row/cell** → set include taxid(s) and switch to Annotations.
- **Click gene×taxon cell** → `listFilters` cell `(taxid, gene)` or open that clade’s matching annotations.
- **Brush / multi-select taxa** → include set.
- **Tooltip CTA** → “Open N annotations”.
- Optional: coverage brushing on the heatmap that mirrors the Annotations coverage control.

---

## Suggested delivery order

```text
A. gene_hit-backed loci export + batch resolve     ← idea 1 + core of 2
B. Heatmap → Annotations navigation               ← idea 5 (cheap, high UX)
C. Pipeline/perf + polish/navigation              ← ideas 2 + 3
D. GFF slice download (URL in TSV + bulk)         ← finish idea 1
E. Multi-align on pins                            ← idea 4
```

**A** unblocks export and pin speed. **B** makes the three views feel like one product without new schema. **E** waits until pins and sequences are solid.

---

## Open decisions

1. **Resolve request shape:** exact `names[] × annotation_ids[]` (pin-shaped) vs `names[] × tax filters, top-K by hits order` (explore-shaped)? May need both modes on one endpoint.
2. **GFF serving home:** keep slices on annotrieve `api/v0`, or move/mirror under annotrieve-genes for one base URL?
3. **MSA:** in-browser vs server job; CDS vs protein default.
4. **Wishlist leftovers** (from `GENES PAGE.txt`): nuccore fetch; gffread `-u` on `POST /sequences`.

---

## Related files

- Front page: `annotrieve/front/app/genes/page.tsx`
- Heatmap: `annotrieve/front/components/genes/genes-heatmap-table.tsx`
- Pins / resolve: `annotrieve/front/lib/genes/pin-gene.ts`, `compare-store.ts`
- Xrefs API routers: `annotrieve-xrefs/api/routers/{hits,annotations,names,sequences}.py`
- Corpus: `gene_hit` in `annotrieve-xrefs/gene_corpus/sql/schema.py`
- Repair: `python -m gene_corpus.repair_gene_hit_deletes`
