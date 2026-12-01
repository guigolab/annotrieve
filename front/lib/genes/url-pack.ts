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

export interface PackableModel {
  annotationId: string
  localId: number
  transcriptId: string | null
}

const HEX32 = /^[0-9a-f]{32}$/

/** Plain `annotationId:localId[~transcriptId]` for a handful, packed past that. */
export function encodeModels(models: readonly PackableModel[], plain: (m: PackableModel) => string): string {
  const plainText = models.map(plain).join(",")
  if (models.length <= PACK_MIN_ITEMS) return plainText
  const w = new Writer()
  for (const m of models) {
    if (HEX32.test(m.annotationId)) {
      w.byte(0)
      for (let i = 0; i < 32; i += 2) w.byte(parseInt(m.annotationId.slice(i, i + 2), 16))
    } else {
      w.byte(1)
      w.text(m.annotationId)
    }
    w.varint(m.localId)
    w.text(m.transcriptId ?? "")
  }
  const packed = PACK_MARK + w.done()
  return packed.length < plainText.length ? packed : plainText
}

export function decodeModels(raw: string): PackableModel[] | null {
  if (!raw.startsWith(PACK_MARK)) return null
  const r = reader(raw)
  if (!r) return []
  const out: PackableModel[] = []
  while (!r.end && out.length < MAX_ITEMS) {
    const kind = r.byte()
    const annotationId =
      kind === 0
        ? Array.from(r.raw(16), (b) => b.toString(16).padStart(2, "0")).join("")
        : r.text()
    const localId = r.varint()
    const tx = r.text()
    if (!r.ok) return []
    if (annotationId) out.push({ annotationId, localId, transcriptId: tx || null })
  }
  return out
}
