/** Alignment evidence (`cDNA_match`, `EST_match`, `match`…): in an annotation file, but not genes. */
export function isMatchType(featureType: string): boolean {
  return featureType === "match" || featureType.endsWith("_match")
}

export interface FeatureTypeSplit {
  /** Types to ask the list for when matches are hidden. */
  geneTypes: string[]
  /** Rows of match types. */
  matchCount: number
}

/** Splits an annotation's feature types into the gene-like ones and the alignment matches. */
export function splitFeatureTypes(types: { feature_type: string; count: number }[]): FeatureTypeSplit {
  const geneTypes: string[] = []
  let matchCount = 0
  for (const t of types) {
    if (isMatchType(t.feature_type)) matchCount += t.count
    else geneTypes.push(t.feature_type)
  }
  return { geneTypes, matchCount }
}

/** What a row with no name is called: its type and number, so a match is not mistaken for a gene. */
export function unnamedLabel(featureType: string | null | undefined, localId: number): string {
  return `${featureType && featureType !== "gene" ? featureType : "gene"} ${localId}`
}
