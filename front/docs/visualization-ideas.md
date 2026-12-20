# Genes page: new visualization ideas

Status: proposal, nothing built. Mockups use made-up data.

The Genes page already has a clade × gene heatmap (Presence; its cells open a card with one dot per annotation, by gene length), a per-gene
structure card (annotation sheet, Genes tab) and a compare page for pinned models. These three
ideas add views that answer different questions:

| View | Question it answers |
|---|---|
| 1. Taxonomy tree | Where in the tree of life is this gene present, lost or expanded? |
| 3. Length vs genome size | Why does the gene's length vary between species? |
| 6. Gene model gallery | What does this gene look like in each species? |

They chain: the tree shows where, the scatter shows why, the gallery shows what. A click on a tree
node can open the gallery for that clade.

---

## 1. Taxonomy tree, coloured by a value

**What you see.** The clades in the current taxon scope as a tree, from the scope root (Eukaryota
by default) down to species. A selector sets the colour: presence (share of annotations with the
gene), median length, or copy number. Nodes collapse. A bar or ring at each tip gives the exact
value. Hover shows clade name, "412 of 600 annotations", median and range.

**Why.** The heatmap shows a table of clades; the tree shows lineages. A gene missing from a whole
branch, or expanded in one, appears as a block of colour.

**Data.** Exists already: tree structure and clade counts (taxonomy, `/coverage`), values from
`/hits` and `/distributions`. No backend change.

**Placement.** A toggle on the Presence tab, so it reuses the same filters and gene set.

**Open points.**
- A tree colours one value for one gene at a time: needs a gene picker when several are selected.
- Thousands of species are unreadable: start collapsed at order or family level.

## 3. Gene length against genome size

**What you see.** One dot per species: genome size on x, gene length on y, both log scales, with
a trend line and R². Dots coloured by clade; a click opens that annotation's sheet. One gene at a
time.

**Why.** Context for the gene lengths on the points card. Longer genes in bigger genomes would show intron expansion, and
a dot far from the trend is an interesting species or an annotation problem.

**Data.**
- Gene length: `/distributions/{taxid}/points` (rows are `[annotation_id, taxid, length, copies, via]`).
- Genome size: assembly record `total_sequence_length` (a string in the Annotrieve API types).
- **Open question:** getting genome size for thousands of annotations without thousands of
  requests. Options: a batch or list endpoint in the Annotrieve API, or put the size into
  `loci.sqlite` at build time. Not confirmed yet.

## 6. Gene model gallery

**What you see.** One small row per species for a chosen gene: exons, CDS and introns on a shared
scale (or normalised so structures line up), sorted by taxonomy. Columns for length, exon count,
strand. Sort by exon count or length; pinned species stay on top.

**Why.** Makes one gene comparable across the tree at a glance: different exon counts and missing
exons stand out.

**Data.** The browser already parses a GFF slice per gene (detail card, compare page). No new
backend, but one request per species:
- v1: capped gallery of 24 species (pinned first, then the top of the current sort), "Load more".
- Later: a precomputed exon encoding in `loci.sqlite` for more species, or a glyph in every
  Annotations table row. Size not measured.

---

## Suggested order

1. Taxonomy tree (all data exists).
2. Gene model gallery (no backend, capped).
3. Length vs genome size (blocked on the genome size lookup).
