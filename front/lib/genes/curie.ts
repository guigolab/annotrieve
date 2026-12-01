/** Namespace (stored) → CURIE prefix used in /hits requests. */
const NAMESPACE_TO_PREFIX: Record<string, string> = {
  "uniprot/swiss-prot": "swiss-prot",
  "uniprot/trembl": "trembl",
  "imgt/gene-db": "imgt",
}

const MAX_CURIES_GET = 20
const MAX_CURIES_POST = 100

export { MAX_CURIES_GET, MAX_CURIES_POST }

export function namespaceToCuriePrefix(namespace: string): string {
  return NAMESPACE_TO_PREFIX[namespace] ?? namespace
}

export function accessionToCurie(namespace: string, accession: string): string {
  return `${namespaceToCuriePrefix(namespace)}:${accession}`
}

export function formatLocus(seqid: string, start: number, end: number): string {
  return `${seqid}:${start.toLocaleString()}-${end.toLocaleString()}`
}

/** `database:accession`, such as `GO:0006915` or `geneid:7157`; a gene name has no colon. */
export function isCurie(text: string): boolean {
  return /^[A-Za-z][\w./-]*:[^\s:][^\s]*$/.test(text.trim())
}
