/**
 * What the Genes page hands the annotation sheet when it opens one: the genes of the query that
 * this annotation has, so the sheet's Genes tab starts on them.
 */
export interface GenesSheetContext {
  /** Query names (symbol or alias) the annotation has, in column order. */
  names: string[]
  /** Names it has only as an alias. */
  aliasNames: string[]
  /** A gene to open on arrival; null keeps every gene folded. */
  focus: string | null
}
