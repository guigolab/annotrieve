import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createHash } from "node:crypto"

import {
  decodeCells,
  decodeIdList,
  decodeModels,
  encodeCells,
  encodeIdList,
  encodeModels,
  PACK_MARK,
} from "@/lib/genes/url-pack"

const rnd = (seed: number) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff

describe("id lists", () => {
  it("keeps a short list plain and readable", () => {
    assert.equal(encodeIdList([9606, 10090]), "9606,10090")
    assert.deepEqual(decodeIdList("9606,10090"), [9606, 10090])
  })

  it("packs a long list, keeps its order, and is shorter", () => {
    const r = rnd(1)
    const ids = Array.from({ length: 200 }, () => 2 + Math.floor(r() * 3_000_000))
    const packed = encodeIdList(ids)
    assert.ok(packed.startsWith(PACK_MARK))
    assert.ok(packed.length < ids.join(",").length * 0.65, `${packed.length}`)
    assert.deepEqual(decodeIdList(packed), ids)
  })

  it("ignores junk and survives a damaged packed value", () => {
    assert.deepEqual(decodeIdList("9606,abc,-4,0,10090"), [9606, 10090])
    assert.deepEqual(decodeIdList("~!!!"), [])
    assert.deepEqual(decodeIdList(null), [])
  })
})

describe("cells", () => {
  const names = ["TP53", "MDM2", "BRCA1"]

  it("round-trips, case-insensitively on the gene, 'all' included", () => {
    const r = rnd(5)
    const cells = Array.from({ length: 60 }, (_, i) => ({
      taxid: i % 7 === 0 ? "all" : String(2 + Math.floor(r() * 1_000_000)),
      gene: names[i % 3]!.toLowerCase(),
    }))
    const packed = encodeCells(cells, names)
    assert.ok(packed.startsWith(PACK_MARK))
    assert.ok(packed.length < cells.map((c) => `${c.taxid}:${c.gene}`).join(",").length * 0.6)
    assert.deepEqual(
      decodeCells(packed, names),
      cells.map((c) => ({ ...c, gene: names.find((n) => n.toLowerCase() === c.gene)! })),
    )
  })

  it("stays plain when a gene is not in the query or a clade is not a taxid", () => {
    const cells = Array.from({ length: 12 }, (_, i) => ({ taxid: String(100 + i), gene: i === 3 ? "OTHER" : "TP53" }))
    assert.ok(!encodeCells(cells, names).startsWith(PACK_MARK))
    assert.deepEqual(decodeCells("40674:TP53,all:MDM2", names), [
      { taxid: "40674", gene: "TP53" },
      { taxid: "all", gene: "MDM2" },
    ])
  })
})

describe("models", () => {
  const md5 = (i: number) => createHash("md5").update(String(i)).digest("hex")
  const plain = (m: { annotationId: string; localId: number; transcriptId: string | null }) =>
    `${m.annotationId}:${m.localId}${m.transcriptId ? `~${m.transcriptId}` : ""}`

  it("round-trips hex and non-hex annotation ids with and without a transcript", () => {
    const models = Array.from({ length: 40 }, (_, i) => ({
      annotationId: i === 4 ? "custom-id" : md5(i),
      localId: i * 331,
      transcriptId: i % 2 ? `ENST${String(i).padStart(11, "0")}` : null,
    }))
    const packed = encodeModels(models, plain)
    assert.ok(packed.startsWith(PACK_MARK))
    assert.ok(packed.length < models.map(plain).join(",").length)
    assert.deepEqual(decodeModels(packed), models)
  })

  it("leaves a handful plain, and plain input is for the plain parser", () => {
    const few = [{ annotationId: md5(1), localId: 3, transcriptId: null }]
    assert.equal(encodeModels(few, plain), plain(few[0]!))
    assert.equal(decodeModels(plain(few[0]!)), null)
  })
})
