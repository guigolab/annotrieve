import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { HitTerm } from "@/lib/api/xrefs-types"
import type { GenesHitsAdapter, ResolvedTerm } from "@/lib/genes/adapter"
import type { AnnotationsPipelineResult } from "@/lib/genes/annotations-pipeline"
import { annotationsTsv } from "@/lib/genes/annotations-export"

const hitTerms = ["tp53", "brca1", "kras"].map((name) => ({ input: name, name }) as HitTerm)
const gene = (name: string, termIndex: number): ResolvedTerm => ({ name, id: name, termIndex, viaAlias: false, count: 1 })

function pipelineOf(): AnnotationsPipelineResult {
  return {
    annotations: [
      {
        k: 3,
        speciesId: 9606,
        speciesLabel: "Homo sapiens",
        row: {
          annotationId: "a1",
          taxid: 9606,
          source: 3,
          matchedTerms: [0, 1],
          aliasTerms: [2],
          releaseDate: "2025-07-31T00:00:00",
          assemblyName: "GRCh38",
        },
      },
    ],
  } as unknown as AnnotationsPipelineResult
}

const adapter = { terms: hitTerms } as unknown as GenesHitsAdapter

describe("annotationsTsv", () => {
  it("names the genes in the typed order, with the alias-only ones apart", () => {
    const { tsv } = annotationsTsv(pipelineOf(), adapter, [gene("brca1", 1), gene("kras", 2), gene("tp53", 0)])
    const [head, row] = tsv.split("\n")
    assert.equal(head, "annotation_id\tspecies\ttaxid\tassembly_name\tsource\trelease_date\tn_matched\tmatched_names\talias_only_names")
    assert.equal(row, "a1\tHomo sapiens\t9606\tGRCh38\tRefSeq\t2025-07-31\t3\tbrca1,tp53\tkras")
  })

  it("leaves a switched-off gene out of the names", () => {
    const { tsv } = annotationsTsv(pipelineOf(), adapter, [gene("tp53", 0)])
    assert.match(tsv.split("\n")[1]!, /\t3\ttp53\t$/)
  })
})
