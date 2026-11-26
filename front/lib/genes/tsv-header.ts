/** The caveat every export carries, word for word the page's. */
export const NAME_MATCH_CAVEAT =
  "Name match, not orthology: gene symbols and aliases written in GFF files. Not found never means absent."

/**
 * Comment lines that open every TSV the page builds: what was asked, the scope, the data
 * version, and the caveat. Lines start with `#` so TSV readers can skip them.
 */
export function tsvCommentHeader(opts: {
  what: string
  names: string[]
  includeTaxids?: number[]
  excludeTaxids?: number[]
  dataVersion?: string | null
  extra?: string[]
}): string {
  const scope = [
    opts.includeTaxids?.length ? `include taxids ${opts.includeTaxids.join(",")}` : "all eukaryotes",
    opts.excludeTaxids?.length ? `exclude taxids ${opts.excludeTaxids.join(",")}` : null,
  ]
    .filter(Boolean)
    .join("; ")
  const lines = [
    `# Annotrieve genes · ${opts.what}`,
    `# names: ${opts.names.join(",")}`,
    `# scope: ${scope}`,
    opts.dataVersion ? `# data_version: ${opts.dataVersion}` : null,
    ...(opts.extra ?? []).map((l) => `# ${l}`),
    `# ${NAME_MATCH_CAVEAT}`,
  ].filter((l): l is string => l != null)
  return lines.join("\n") + "\n"
}
