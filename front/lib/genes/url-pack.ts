/**
 * Compact forms for the long lists in the Genes URL (taxon ids, list-filter cells, shared
 * gene models). A short list stays plain and readable; a long one is packed into base64url
 * behind a `~` marker, which no plain value can start with. Plain forms (every link written
 * before this existed) keep parsing.
 */

export const PACK_MARK = "~"
/** A list at most this long is never packed: it reads better than it saves. */
export const PACK_MIN_ITEMS = 8
/** No list in a URL is trusted past this many entries. */
const MAX_ITEMS = 5000

// ---- bytes ---------------------------------------------------------------------------------

function toBase64Url(bytes: Uint8Array): string {
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null
  try {
    const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

class Writer {
  bytes: number[] = []
  varint(n: number) {
    let v = Math.max(0, Math.floor(n))
    while (v >= 0x80) {
      this.bytes.push((v % 0x80) | 0x80)
      v = Math.floor(v / 0x80)
    }
    this.bytes.push(v)
  }
  /** Signed, small when near zero. */
  zigzag(n: number) {
    this.varint(n >= 0 ? n * 2 : -n * 2 - 1)
  }
  byte(b: number) {
    this.bytes.push(b & 0xff)
  }
  raw(b: ArrayLike<number>) {
    for (let i = 0; i < b.length; i++) this.bytes.push(b[i]!)
  }
  text(s: string) {
    const b = new TextEncoder().encode(s)
    this.varint(b.length)
    this.raw(b)
  }
  done(): string {
    return toBase64Url(Uint8Array.from(this.bytes))
  }
}

class Reader {
  private i = 0
  ok = true
  constructor(private readonly b: Uint8Array) {}
  get end() {
    return this.i >= this.b.length
  }
  varint(): number {
    let result = 0
    let mul = 1
    for (let n = 0; n < 8; n++) {
      if (this.i >= this.b.length) {
        this.ok = false
        return 0
      }
      const byte = this.b[this.i++]!
      result += (byte & 0x7f) * mul
      if (!(byte & 0x80)) return result
      mul *= 0x80
    }
    this.ok = false
    return 0
  }
  zigzag(): number {
    const v = this.varint()
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2
  }
  byte(): number {
    if (this.i >= this.b.length) {
      this.ok = false
      return 0
    }
    return this.b[this.i++]!
  }
  raw(n: number): Uint8Array {
    if (n < 0 || this.i + n > this.b.length) {
      this.ok = false
      return new Uint8Array(0)
    }
    const out = this.b.subarray(this.i, this.i + n)
    this.i += n
    return out
  }
  text(): string {
    const n = this.varint()
    return new TextDecoder().decode(this.raw(n))
  }
}

function reader(raw: string): Reader | null {
  if (!raw.startsWith(PACK_MARK)) return null
  const bytes = fromBase64Url(raw.slice(PACK_MARK.length))
  return bytes ? new Reader(bytes) : null
}

// ---- id lists (taxids) ---------------------------------------------------------------------

const isId = (n: number) => Number.isSafeInteger(n) && n > 0

/** `9606,10090` while short; `~<packed>` past a few ids, when that is shorter. Order is kept. */
export function encodeIdList(ids: readonly number[]): string {
  const plain = ids.join(",")
  if (ids.length <= PACK_MIN_ITEMS || !ids.every(isId)) return plain
  const w = new Writer()
  let prev = 0
  for (const id of ids) {
    w.zigzag(id - prev)
    prev = id
  }
  const packed = PACK_MARK + w.done()
  return packed.length < plain.length ? packed : plain
}

/** Plain or packed; anything that is not a positive integer is left out. */
export function decodeIdList(raw: string | null | undefined): number[] {
  const text = raw?.trim()
  if (!text) return []
  const out: number[] = []
  if (text.startsWith(PACK_MARK)) {
    const r = reader(text)
    if (!r) return []
    let prev = 0
    while (!r.end && out.length < MAX_ITEMS) {
      prev += r.zigzag()
      if (!r.ok) return []
      if (isId(prev)) out.push(prev)
    }
    return out
  }
  for (const part of text.split(",")) {
    const n = Number(part.trim())
    if (isId(n)) out.push(n)
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

// ---- list-filter cells (a clade × a gene of the query) -------------------------------------

export interface PackableCell {
  taxid: string
  gene: string
}

/** The "all clades" cell of the page. */
const ALL_CELL = "all"

const plainCells = (cells: readonly PackableCell[]) => cells.map((c) => `${c.taxid}:${c.gene}`).join(",")

/**
 * Cells name their gene by its place in the query, so packing needs the query's names. A cell
 * whose gene is not one of them, or whose clade is not a taxid, keeps the whole list plain.
 */
export function encodeCells(cells: readonly PackableCell[], names: readonly string[]): string {
  const plain = plainCells(cells)
  if (cells.length <= PACK_MIN_ITEMS) return plain
  const index = new Map(names.map((n, i) => [n.toLowerCase(), i]))
  const w = new Writer()
  let prev = 0
  for (const c of cells) {
    const gi = index.get(c.gene.toLowerCase())
    const tax = Number(c.taxid)
    if (gi == null || (c.taxid !== ALL_CELL && !isId(tax))) return plain
    w.varint(gi)
    if (c.taxid === ALL_CELL) w.byte(0)
    else {
      w.byte(1)
      w.zigzag(tax - prev)
      prev = tax
    }
  }
  const packed = PACK_MARK + w.done()
  return packed.length < plain.length ? packed : plain
}

export function decodeCells(raw: string | null | undefined, names: readonly string[]): PackableCell[] {
  const text = raw?.trim()
  if (!text) return []
  const out: PackableCell[] = []
  if (text.startsWith(PACK_MARK)) {
    const r = reader(text)
    if (!r) return []
    let prev = 0
    while (!r.end && out.length < MAX_ITEMS) {
      const gi = r.varint()
      const kind = r.byte()
      let taxid = ALL_CELL
      if (kind === 1) {
        prev += r.zigzag()
        taxid = String(prev)
      }
      if (!r.ok) return []
      const gene = names[gi]
      if (gene && (taxid === ALL_CELL || isId(Number(taxid)))) out.push({ taxid, gene })
    }
    return out
  }
  for (const part of text.split(",")) {
    const item = part.trim()
    const colon = item.indexOf(":")
    if (colon <= 0) continue
    const taxid = item.slice(0, colon).trim()
    const gene = item.slice(colon + 1).trim()
    if (taxid && gene) out.push({ taxid, gene })
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

// ---- shared gene models --------------------------------------------------------------------

const HEX32 = /^[0-9a-f]{32}$/

// ---- the ticked annotations and genes --------------------------------------------------------

/**
 * What is ticked, as the link carries it. `all` means every annotation the list shows, except
 * `ids` (listed rows left unticked), plus `adds` (ticked rows the list does not show). Otherwise
 * `ids` are the ticked rows. `genes` are single genes, as `annotationId:localId`.
 */
export interface PackableSelection {
  all: boolean
  ids: string[]
  adds: string[]
  genes: string[]
}

/** The whole list, nothing left out: the shortest value there is. */
const ALL_LISTED = "*"
const ID_TOKEN = /^[\w-]{8,64}$/
const GENE_REF = /^[\w-]{8,64}:\d+$/

const hexToBytes = (hex: string) => Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16))
const bytesToHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
const refId = (ref: string) => ref.slice(0, ref.lastIndexOf(":"))

/** Plain `id,id,id:3` for a few rows; past that the shorter of plain and packed (16 bytes an id). */
export function encodeSelection(sel: PackableSelection): string {
  if (!sel.all && !sel.ids.length && !sel.genes.length) return ""
  if (sel.all && !sel.ids.length && !sel.adds.length && !sel.genes.length) return ALL_LISTED
  const plain = sel.all ? null : [...sel.ids, ...sel.genes].join(",")
  if (plain != null && sel.ids.length + sel.genes.length <= PACK_MIN_ITEMS) return plain
  const everyId = [...sel.ids, ...sel.adds, ...sel.genes.map(refId)]
  if (!everyId.every((id) => HEX32.test(id))) return plain ?? ""
  const w = new Writer()
  w.byte(sel.all ? 1 : 0)
  for (const list of [sel.ids, sel.adds]) {
    w.varint(list.length)
    for (const id of list) w.raw(hexToBytes(id))
  }
  w.varint(sel.genes.length)
  for (const ref of sel.genes) {
    w.raw(hexToBytes(refId(ref)))
    w.varint(Number(ref.slice(ref.lastIndexOf(":") + 1)))
  }
  const packed = PACK_MARK + w.done()
  return plain != null && plain.length <= packed.length ? plain : packed
}

/** Plain, packed or `*`; whatever is not an annotation id or `id:localId` is left out. */
export function decodeSelection(raw: string | null | undefined): PackableSelection | null {
  const text = raw?.trim()
  if (!text) return null
  if (text === ALL_LISTED) return { all: true, ids: [], adds: [], genes: [] }
  if (text.startsWith(PACK_MARK)) {
    const r = reader(text)
    if (!r) return null
    const all = r.byte() === 1
    const lists: string[][] = []
    for (let k = 0; k < 2; k++) {
      const n = Math.min(r.varint(), MAX_ITEMS)
      const ids: string[] = []
      for (let i = 0; i < n && r.ok; i++) ids.push(bytesToHex(r.raw(16)))
      lists.push(ids)
    }
    const genes: string[] = []
    const n = Math.min(r.varint(), MAX_ITEMS)
    for (let i = 0; i < n && r.ok; i++) genes.push(`${bytesToHex(r.raw(16))}:${r.varint()}`)
    return r.ok ? { all, ids: lists[0]!, adds: lists[1]!, genes } : null
  }
  const ids = new Set<string>()
  const genes = new Set<string>()
  for (const part of text.split(",").slice(0, MAX_ITEMS)) {
    const t = part.trim()
    if (GENE_REF.test(t)) genes.add(t)
    else if (ID_TOKEN.test(t)) ids.add(t)
  }
  return ids.size || genes.size ? { all: false, ids: [...ids], adds: [], genes: [...genes] } : null
}
