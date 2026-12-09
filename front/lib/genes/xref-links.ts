/** Where a database's own page for an identifier lives. Only the databases we are sure of. */
const strip = (acc: string, prefix: string) => (acc.toUpperCase().startsWith(prefix) ? acc.slice(prefix.length) : acc)
const enc = encodeURIComponent

/** NCBI keeps proteins (three letters and five digits, `WP_`, `NP_`, `XP_`) apart from nucleotides. */
function ncbiSequence(acc: string): string {
  const protein = /^(?:[A-Z]{3}\d{5,}|[NXWY]P_)/i.test(acc)
  return `https://www.ncbi.nlm.nih.gov/${protein ? "protein" : "nuccore"}/${enc(acc)}`
}

const ensemblId = (a: string) => `https://www.ensembl.org/id/${enc(a).replace(/%3A/g, ":")}`

const LINKS: Partial<Record<string, (acc: string) => string>> = {
  geneid: (a) => `https://www.ncbi.nlm.nih.gov/gene/${enc(a)}`,
  genbank: ncbiSequence,
  refseq_protein: (a) => `https://www.ncbi.nlm.nih.gov/protein/${enc(a)}`,
  refseq_transcript: (a) => `https://www.ncbi.nlm.nih.gov/nuccore/${enc(a)}`,
  // Ensembl's own /id route finds genes, transcripts and proteins of every genome it hosts (main
  // and Rapid Release alike), and takes a version or ":cds" tail.
  ensembl: ensemblId,
  ensembl_gene: ensemblId,
  ensembl_transcript: ensemblId,
  ensembl_protein: ensemblId,
  ensemblgenomes: ensemblId,
  "ensemblgenomes-tr": ensemblId,
  hgnc: (a) => `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:${enc(strip(a, "HGNC:"))}`,
  vgnc: (a) => `https://vertebrate.genenames.org/data/gene-symbol-report/#!/vgnc_id/VGNC:${enc(strip(a, "VGNC:"))}`,
  "uniprot/swiss-prot": (a) => `https://www.uniprot.org/uniprotkb/${enc(a)}`,
  "uniprot/trembl": (a) => `https://www.uniprot.org/uniprotkb/${enc(a)}`,
  uniprotkb: (a) => `https://www.uniprot.org/uniprotkb/${enc(a)}`,
  interpro: (a) => `https://www.ebi.ac.uk/interpro/entry/InterPro/${enc(a)}/`,
  pfam: (a) => `https://www.ebi.ac.uk/interpro/entry/pfam/${enc(a)}/`,
  go: (a) => `https://amigo.geneontology.org/amigo/term/GO:${enc(strip(a, "GO:"))}`,
  goa: (a) => `https://amigo.geneontology.org/amigo/term/GO:${enc(strip(a, "GO:"))}`,
  cdd: (a) => `https://www.ncbi.nlm.nih.gov/Structure/cdd/${enc(a)}`,
  cog: (a) => `https://www.ncbi.nlm.nih.gov/research/cog/cog/${enc(a)}/`,
  mgi: (a) => `https://www.informatics.jax.org/marker/MGI:${enc(strip(a, "MGI:"))}`,
  rgd: (a) => `https://rgd.mcw.edu/rgdweb/report/gene/main.html?id=${enc(strip(a, "RGD:"))}`,
  zfin: (a) => `https://zfin.org/${enc(a)}`,
  flybase: (a) => `https://flybase.org/reports/${enc(a)}`,
  wormbase: (a) => `https://wormbase.org/species/all/gene/${enc(a)}`,
  sgd: (a) => `https://www.yeastgenome.org/locus/${enc(a)}`,
  pombase: (a) => `https://www.pombase.org/gene/${enc(a)}`,
  dictybase: (a) => `https://dictybase.org/gene/${enc(a)}`,
  mirbase: (a) => `https://mirbase.org/hairpin/${enc(a)}`,
  rfam: (a) => `https://rfam.org/family/${enc(a)}`,
  mim: (a) => `https://omim.org/entry/${enc(a)}`,
}

/** The page of this identifier in its own database, or null when we do not know that database. */
export function xrefUrl(namespace: string, accession: string): string | null {
  const build = LINKS[namespace.toLowerCase()]
  const acc = accession.trim()
  return build && acc ? build(acc) : null
}
