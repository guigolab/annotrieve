"use client"

import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { HelpCircle } from "lucide-react"

import { GeneGlyph } from "@/components/genes/genes-glyph"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { getCoverage, getXrefsHealth } from "@/lib/api/xrefs"
import { MAX_NAMES_GET } from "@/lib/genes/prefix"
import { URL_LIMIT } from "@/lib/genes/selection-link"
import { MAX_FASTA_SEQUENCES } from "@/lib/genes/sequences-download"
import { SOURCE_DEFS } from "@/lib/genes/ui"

/** All eukaryotes: the root of the taxonomy the index covers. */
const EUKARYOTA = 2759

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

function formatDate(iso?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : DATE.format(d)
}

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "")

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  )
}

/** The current dataset, read live from the gene index (`/health`, `/coverage`). */
function DatasetFacts({ enabled }: { enabled: boolean }) {
  const health = useQuery({
    queryKey: ["xrefs-health-corpus"],
    queryFn: ({ signal }) => getXrefsHealth({ signal }),
    staleTime: 60 * 60 * 1000,
    retry: false,
    enabled,
  })
  const coverage = useQuery({
    queryKey: ["xrefs-coverage-root"],
    queryFn: ({ signal }) => getCoverage([EUKARYOTA], { signal }),
    staleTime: 60 * 60 * 1000,
    retry: false,
    enabled,
  })
  if (health.isLoading) return <p className="text-muted-foreground" role="status">Reading the current index…</p>
  const h = health.data
  if (!h) return <p className="text-muted-foreground">The index details are not available right now.</p>
  const corpus = h.corpus
  const organisms = coverage.data?.results?.find((r) => r.taxid === EUKARYOTA)
  const built = formatDate(h.built_at)
  const catalogue = formatDate(h.catalogue_date)
  return (
    <dl className="divide-y divide-border/60">
      {corpus ? (
        <>
          <Row label="Annotations in the index">{corpus.n_annotations.toLocaleString()}</Row>
          <Row label="With gene names in the GFF">
            {corpus.n_annotations_with_names.toLocaleString()} ({pct(corpus.n_annotations_with_names, corpus.n_annotations)})
          </Row>
        </>
      ) : null}
      {organisms ? (
        <Row label="Species with gene names">
          {organisms.n_organisms_with_names.toLocaleString()} of {organisms.n_organisms.toLocaleString()}
        </Row>
      ) : null}
      {catalogue ? <Row label="Annotrieve catalogue of">{catalogue}</Row> : null}
      {built ? <Row label="Index built">{built}</Row> : null}
      {h.data_version ? <Row label="Data version"><code className="font-mono text-xs">{h.data_version}</code></Row> : null}
    </dl>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  )
}

const P = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>

/**
 * A "?" beside the page title, always there: how the page works, what each part shows, and what a
 * gene name match is (and is not).
 */
export function GenesAboutButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
        aria-label="Help: how this page works"
        title="Help: how this page works"
        onClick={() => setOpen(true)}
      >
        <HelpCircle className="h-4 w-4" aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[min(90vh,46rem)] max-w-2xl gap-0 overflow-y-auto p-0">
          <div className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <DialogTitle>How the Genes page works</DialogTitle>
            <DialogDescription className="text-sm">
              Find the annotations that contain your genes, see where they are, and get their sequences.
            </DialogDescription>
          </div>

          <div className="space-y-6 px-5 py-4 text-sm leading-relaxed">
            <Section title="A name match, not orthology">
              <P>
                For each annotation, the page looks for a gene whose symbol is one of the names you typed, ignoring case.
                A match means that annotation&apos;s GFF file uses that name for a gene.
              </P>
              <P>
                It says nothing about orthology, homology or function. A gene with the same symbol in two species may or may
                not be an ortholog, and an ortholog may carry a different name. Several genes with one name in the same
                annotation are shown as copies, not as paralogs. For orthology, use a resource built for it.
              </P>
            </Section>

            <Section title="1. Search">
              <P>
                Type gene symbols in the search box, or paste a list of up to {MAX_NAMES_GET}. Type the start of a name with a star
                (<span className="font-mono">seleno*</span>) to pick from the genes that match. <span className="font-medium text-foreground">Edit as text</span> opens
                the whole set as a list.
              </P>
              <P>
                The number on each gene chip is how many annotations have that gene as a symbol, in the scope you chose.
              </P>
            </Section>

            <Section title="2. Scope: which taxa">
              <P>
                The globe button narrows the search to a clade (<span className="text-foreground">Include</span>, e.g. Mammalia) and
                can leave clades out (<span className="text-foreground">Exclude</span>, e.g. Homo sapiens). Excluding a part of an
                included clade works: Mammalia except Homo sapiens. The picker will not take a clade inside an excluded one
                (Primates with Mammalia excluded would leave nothing), and tells you why.
              </P>
              <P>
                The scope applies to everything on the page: the chips, the heatmap, the list, the exports and the downloads.
              </P>
            </Section>

            <Section title="3. The annotation list">
              <P>
                One row per species, by default its best annotation. The best is the one with most of your genes. On a tie, the reference genome
                wins, then the newest release, then the source (RefSeq, then Ensembl, then GenBank). In
                Filters, choose <span className="text-foreground">All annotations</span> or the latest per species and source. A
                chip such as <span className="font-mono">+3</span> opens that species&apos; other annotations. You can also filter by
                source ({SOURCE_DEFS.map((s) => s.label).join(", ")}) and gene length, search by species or assembly, and sort by any column.
              </P>
              <ul className="space-y-1.5 text-muted-foreground">
                <li className="flex items-center gap-2.5">
                  <GeneGlyph kind="found" />
                  <span><span className="text-foreground">Found:</span> a gene in the GFF has that symbol. Only these decide what is listed.</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <GeneGlyph kind="alias" />
                  <span><span className="text-foreground">Alias:</span> the name appears only as a synonym of a gene. Shown, and counted in &quot;k of n&quot;.</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <GeneGlyph kind="none" />
                  <span><span className="text-foreground">None:</span> the name is not in this annotation.</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <GeneGlyph kind="hatched" />
                  <span><span className="text-foreground">No names:</span> the GFF carries no gene names, so it cannot be searched.</span>
                </li>
              </ul>
              <P>
                Annotations that have your genes only as aliases are not listed; a note above the list says how many.
              </P>
              <P>
                Open a row to see its genes: their loci, transcripts drawn to scale (compact or true length), cross-references,
                a link to the genome browser and the GFF3 of the gene.
              </P>
            </Section>

            <Section title="4. Genes by clade (the heatmap)">
              <P>
                The side panel on the left shows, for each clade of the taxonomy, what share of its annotations have each of your
                genes as a symbol. The share is taken over the clade&apos;s annotations whose GFF carries gene names. Hover a tile
                for the counts behind it; click one to filter the list to that clade and gene (click it again to clear). <span className="text-foreground">All clades</span> is
                the same over your whole scope.
              </P>
              <P>
                Expand it to the full matrix to open and close clades. In Display, count annotations (each GFF once) or species
                (each species once), and group the clades by rank.
              </P>
              <P>
                These counts, like the gene chips, take every annotation in the scope. They do not follow the Source filter or
                &quot;Best per species&quot;, which only shape the list, so the list can show fewer annotations than the chips.
              </P>
            </Section>

            <Section title="5. Compare">
              <P>
                Tick annotations (or single genes in an annotation&apos;s panel) and press <span className="text-foreground">Compare</span> to draw
                their gene models side by side. <span className="text-foreground">Clear</span> unticks everything.
              </P>
            </Section>

            <Section title="6. Get FASTA">
              <P>
                Pick the annotations (all listed, or the ones you ticked), the genes (click a chip to leave one out) and what to
                get: CDS, transcript, protein or genomic sequence. For CDS, transcript and protein you also choose, for each gene,
                the longest transcript, the longest coding one, or all. Genomic is the whole gene, start to end, one record per
                gene, plus an optional flank; a gene on the minus strand is written as its reverse complement. A download holds at most {MAX_FASTA_SEQUENCES.toLocaleString()} sequences; over that, the sheet says so and Start stays off.
              </P>
              <P>
                The sequence count is asked of the server when the sheet opens. It reads &quot;up to&quot; when genes with several copies
                may add sequences. The job runs on the server: you can close the panel or leave the page and come back to it in
                Your downloads. Daily downloads are limited; your own NCBI key (More options) is optional.
              </P>
              <P>
                <span className="text-foreground">Export</span> is different: the list as a table, or the coordinates of the matched genes.
              </P>
            </Section>

            <Section title="7. Share your search">
              <P>
                <span className="text-foreground">Copy link</span> keeps your genes, scope, filters, sort and ticked annotations in the
                address, as far as it fits in a link of about {URL_LIMIT.toLocaleString()} characters. If too many rows are ticked, the link leaves them
                out and the page says so.
              </P>
            </Section>

            <Section title="Not found is not absent">
              <P>
                Only annotations whose GFF carries gene names can be searched. Without names, a gene may be there but cannot be
                matched. An annotation can also name the same gene differently from the symbol you typed.
              </P>
            </Section>

            <Section title="The current dataset">
              <P>
                Annotations of eukaryotic genomes from {SOURCE_DEFS.map((s) => s.label).join(", ")}, as listed in Annotrieve. The
                gene index is rebuilt from their GFF files when the catalogue changes.
              </P>
              <DatasetFacts enabled={open} />
            </Section>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
