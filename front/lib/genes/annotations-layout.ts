/** Sizes are for 16px text; the list multiplies them by the reader's text size (`u`), so large text is not clipped. */
export const CHECK_W = 36
export const SOURCE_W = 108
export const RELEASE_W = 92
/** The last column: the FASTA and the details buttons. */
export const FASTA_W = 76
/** With room, up to this many genes are shown by name (a chip each) instead of a square. */
export const MAX_CHIPS = 6
/** A chip shows at most this many characters of the name (the full name is in the tooltip). */
export const CHIP_MAX_CH = 12
/** From this list width, Source and Date are two columns. */
export const MIN_W = 804
/** Narrowed by the annotation card: Source stays while the list is at least this wide. */
export const SOURCE_MIN_W = 500
const SPECIES_MIN_W = 240

export interface ListLayout {
  /** Beside the panel, or at large text, and too narrow for the full columns. */
  tight: boolean
  showSource: boolean
  /** Source and Date are two columns. */
  split: boolean
  /** The genes are shown by name. */
  showChips: boolean
  /** The room the chips and their "k of N" need, in px. */
  chipsW: number
}

/** Which columns the annotation list has at this width (`width` and `u` as in the table). */
export function listLayout(width: number, u: number, compact: boolean, geneNames: string[], oneGene: boolean): ListLayout {
  const tight = (compact || u > 1) && width < (MIN_W - RELEASE_W) * u
  const showSource = !tight || width >= SOURCE_MIN_W * u
  const split = !tight && width >= MIN_W * u
  const chipsW = Math.round((geneNames.reduce((sum, name) => sum + Math.min(name.length, CHIP_MAX_CH) * 6.8 + 20, 0) + 54) * u)
  const showChips =
    split && !oneGene && geneNames.length > 0 && geneNames.length <= MAX_CHIPS && width >= Math.round((CHECK_W + SPECIES_MIN_W + SOURCE_W + RELEASE_W + FASTA_W) * u) + chipsW
  return { tight, showSource, split, showChips, chipsW }
}
