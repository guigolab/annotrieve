import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { hiddenBySpecies, runAnnotationsPipeline } from "./annotations-pipeline"
import { applyKeep, matchesSpeciesSearch, type ScoredAnnotation } from "./keep"

const item = (id: string, speciesId: number, release: string, k = 1, source = 3): ScoredAnnotation => ({
  row: { annotationId: id, taxid: speciesId, source, matchedTerms: [0], releaseDate: release, assemblyName: id },
  k,
  speciesId,
  speciesLabel: `species ${speciesId}`,
})

describe("hiddenBySpecies", () => {
  const all = [
    item("h1", 9606, "2024-01-01", 2),
    item("h2", 9606, "2022-01-01", 1),
    item("h3", 9606, "2023-06-01", 1),
    item("m1", 10090, "2021-01-01", 2),
  ]
  const shown = applyKeep(all, "best")

  it("lists, per shown species, what the keep policy left out, newest first", () => {
    const hidden = hiddenBySpecies(all, shown)
    assert.deepEqual(shown.map((s) => s.row.annotationId).sort(), ["h1", "m1"])
    assert.deepEqual(hidden.get(9606)?.map((s) => s.row.annotationId), ["h3", "h2"])
    assert.equal(hidden.has(10090), false)
  })

  it("leaves out species the search removed", () => {
    const hidden = hiddenBySpecies(all, shown.filter((s) => s.speciesId === 10090))
    assert.equal(hidden.size, 0)
  })
})

describe("runAnnotationsPipeline", () => {
  const row = (annotationId: string, taxid: number, releaseDate: string, assemblyName: string, assemblyAccession: string) =>
    ({ annotationId, taxid, source: 3, matchedTerms: [0], releaseDate, assemblyName, assemblyAccession, organismName: `sp ${taxid}` })
  const rows = [
    row("t2t", 9606, "2026-11-07", "T2T-CHM13v2.0", "GCF_009914755.1"),
    row("hg38", 9606, "2023-01-01", "GRCh38.p14", "GCF_000001405.40"),
    row("sheep", 9940, "2025-01-01", "ARS-UI_Ramb", "GCF_016772045.2"),
  ]
  const adapter = {
    rows,
    annotations: () => ({ total: rows.length, results: rows, matched: rows.map(() => 1) }),
  } as unknown as Parameters<typeof runAnnotationsPipeline>[0]["adapter"]
  const run = (opts: Partial<Parameters<typeof runAnnotationsPipeline>[0]>) =>
    runAnnotationsPipeline({ adapter, filter: {} as never, taxonIndex: new Map(), ...opts })
  const ids = (opts: Parameters<typeof run>[0]) => run(opts).annotations.map((a) => a.row.annotationId)

  it("finds a species by an assembly that is not its best one", () => {
    assert.deepEqual(ids({}), ["t2t", "sheep"])
    assert.deepEqual(ids({ search: "GRCh38" }), ["hg38"])
    assert.deepEqual(ids({ search: "GCF_000001405" }), ["hg38"])
  })

  it("sorts the listed annotations, which are what the table draws", () => {
    assert.deepEqual(ids({ sort: "release", sortDir: "desc" }), ["t2t", "sheep"])
    assert.deepEqual(ids({ sort: "release", sortDir: "asc" }), ["sheep", "t2t"])
  })

  it("finds a ticked annotation the search hides", () => {
    const out = run({ search: "ARS-UI" }).find(new Set(["t2t"]))
    assert.deepEqual(out.map((a) => a.row.annotationId), ["t2t"])
  })
})

describe("matchesSpeciesSearch", () => {
  const id = "39b3425332b8fa6b2bbd29da6383cc59"
  const base = item(id, 9606, "2026-11-07")
  const it_ = { ...base, row: { ...base.row, assemblyName: "T2T-CHM13v2.0" }, speciesLabel: "Homo sapiens" }
  it("matches the annotation id only when the whole id is typed", () => {
    assert.ok(!matchesSpeciesSearch(it_, "bbd", new Map()))
    assert.ok(matchesSpeciesSearch(it_, id, new Map()))
    assert.ok(matchesSpeciesSearch(it_, "sapiens", new Map()))
  })
})
