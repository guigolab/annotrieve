import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  assemblyHasBrowserSequences,
  assemblyHasChromosomesFile,
  browserRefName,
  findSequenceRow,
  chrAliasesFileUrl,
  chromosomesFileUrl,
  contigsFileUrl,
  fetchChromosomesFromFiles,
  headFile,
  loadBrowserSequences,
  resolveBrowserAliasesUri,
  resolveChrAliasesFileUrl,
  sequencesAliasesApiUrl,
  sequencesSeqidsApiUrl,
  type BrowserSequences,
} from "./files"
import {
  getFetchCalls,
  mockJsonResponse,
  mockTextResponse,
  uninstallFetchMock,
  withFetchHandler,
} from "@/lib/test/mock-fetch"

afterEach(() => {
  uninstallFetchMock()
})

describe("files URL builders", () => {
  it("builds chromosomes, aliases, and contigs URLs", () => {
    assert.equal(
      chromosomesFileUrl("9606", "GCA_1"),
      "/annotrieve/files/9606/GCA_1/chromosomes.json",
    )
    assert.equal(
      chrAliasesFileUrl("9606", "GCA_1"),
      "/annotrieve/files/9606/GCA_1/chr_aliases.tsv",
    )
    assert.equal(
      contigsFileUrl("/path/to/file.gff.gz"),
      "/annotrieve/files/path/to/file.gff.gz.contigs.txt",
    )
  })
})

describe("files fetch helpers", () => {
  it("headFile returns true/false from response.ok", async () => {
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    assert.equal(await headFile("/annotrieve/files/x"), true)

    withFetchHandler(() => mockTextResponse("", { status: 404 }))
    assert.equal(await headFile("/annotrieve/files/missing"), false)
  })

  it("resolveChrAliasesFileUrl prefers primary then paired", async () => {
    withFetchHandler((url) => {
      if (url.includes("GCA_primary")) return mockTextResponse("", { status: 404 })
      if (url.includes("GCA_paired")) return mockTextResponse("", { status: 200 })
      return mockTextResponse("", { status: 404 })
    })
    const url = await resolveChrAliasesFileUrl("9606", "GCA_primary", "GCA_paired")
    assert.equal(url, "/annotrieve/files/9606/GCA_paired/chr_aliases.tsv")
  })

  it("fetchChromosomesFromFiles falls back to paired accession", async () => {
    withFetchHandler((url) => {
      if (url.includes("GCA_primary")) return mockJsonResponse([], { status: 404 })
      return mockJsonResponse([{ chr_name: "1", length: 100 }])
    })
    const rows = await fetchChromosomesFromFiles("9606", "GCA_primary", "GCA_paired")
    assert.equal(rows.length, 1)
    assert.equal(rows[0].chr_name, "1")
    assert.ok(getFetchCalls().some((c) => c.url.includes("GCA_paired")))
  })

  it("assemblyHasChromosomesFile checks primary then paired", async () => {
    withFetchHandler((url) => {
      if (url.includes("GCA_primary")) return mockTextResponse("", { status: 404 })
      return mockTextResponse("", { status: 200 })
    })
    assert.equal(
      await assemblyHasChromosomesFile("9606", "GCA_primary", "GCA_paired"),
      true,
    )
  })
})

describe("browser sequences (chromosomes.json with API fallback)", () => {
  const apiPage = {
    total: 1200,
    offset: 0,
    limit: 50,
    results: [{ ref_name: "scafB", sequence_name: "scafB", length: 300 }],
  }

  it("builds the aliases API url for the same page", () => {
    assert.equal(
      sequencesAliasesApiUrl("GCA_1.1", 0, 50),
      "/annotrieve/api/v0/assemblies/GCA_1.1/sequences/aliases?offset=0&limit=50",
    )
  })

  it("uses chromosomes.json and chr_aliases.tsv when the assembly has them", async () => {
    withFetchHandler((url) => {
      if (url.endsWith("chromosomes.json")) return mockJsonResponse([{ chr_name: "1", length: 100 }])
      return mockTextResponse("", { status: 200 })
    })
    const out = await loadBrowserSequences("9606", "GCA_1.1", null)
    assert.equal(out.source, "file")
    assert.equal(out.rows[0].chr_name, "1")
    assert.ok(out.aliasesUri.endsWith("/9606/GCA_1.1/chr_aliases.tsv"))
    assert.ok(!getFetchCalls().some((c) => c.url.includes("/sequences")))
  })

  it("falls back to the API sequences when chromosomes.json is missing", async () => {
    withFetchHandler((url) => {
      if (url.includes("/sequences")) return mockJsonResponse(apiPage)
      return mockJsonResponse([], { status: 404 })
    })
    const out = await loadBrowserSequences("9606", "GCA_1.1", null)
    assert.equal(out.source, "api")
    assert.equal(out.total, 1200)
    assert.equal(out.rows[0].ref_name, "scafB")
    assert.ok(out.aliasesUri.includes("/assemblies/GCA_1.1/sequences/aliases"))
  })

  it("falls back to the API when chromosomes.json is empty", async () => {
    withFetchHandler((url) => {
      if (url.includes("/sequences")) return mockJsonResponse(apiPage)
      return mockJsonResponse([])
    })
    assert.equal((await loadBrowserSequences("9606", "GCA_1.1", null)).source, "api")
  })

  it("rejects when neither source has sequences", async () => {
    withFetchHandler(() => mockJsonResponse({ detail: "no" }, { status: 409 }))
    await assert.rejects(() => loadBrowserSequences("9606", "GCA_1.1", null))
  })

  it("assemblyHasBrowserSequences: file, then API, else false", async () => {
    withFetchHandler((url) => mockTextResponse("", { status: url.endsWith("chromosomes.json") ? 200 : 404 }))
    assert.equal(await assemblyHasBrowserSequences("9606", "GCA_1.1", null), true)

    withFetchHandler((url) => {
      if (url.includes("/sequences")) return mockJsonResponse(apiPage)
      return mockTextResponse("", { status: 404 })
    })
    assert.equal(await assemblyHasBrowserSequences("9606", "GCA_1.1", null), true)

    withFetchHandler(() => mockJsonResponse({ detail: "no" }, { status: 409 }))
    assert.equal(await assemblyHasBrowserSequences("9606", "GCA_1.1", null), false)

    withFetchHandler((url) => {
      if (url.includes("/sequences")) return mockJsonResponse({ ...apiPage, total: 0, results: [] })
      return mockTextResponse("", { status: 404 })
    })
    assert.equal(await assemblyHasBrowserSequences("9606", "GCA_1.1", null), false)
  })
})

describe("seqids aliases for the genome browser", () => {
  const apiLoaded: BrowserSequences = {
    rows: [{ ref_name: "scafB" }, { ref_name: "scafC" }],
    total: 900,
    aliasesUri: "/api/plain-aliases",
    source: "api",
  }
  const fileLoaded: BrowserSequences = {
    rows: [{ chr_name: "1" }, { chr_name: "2" }, { chr_name: "3" }],
    total: 3,
    aliasesUri: "/files/9606/GCA_1.1/chr_aliases.tsv",
    source: "file",
  }

  it("builds the seqids url with annotations, page, role and tsv format", () => {
    assert.equal(
      sequencesSeqidsApiUrl("GCA_1.1", ["a", "b"], { limit: 50 }),
      "/annotrieve/api/v0/assemblies/GCA_1.1/sequences/seqids?annotation_ids=a%2Cb&offset=0&limit=50&format=tsv",
    )
    assert.ok(
      sequencesSeqidsApiUrl("GCA_1.1", ["a"], { limit: 3, role: "assembled-molecule" }).endsWith(
        "&format=tsv&role=assembled-molecule",
      ),
    )
  })

  it("api source: asks for the same page the viewer shows (all roles)", async () => {
    withFetchHandler(() => mockTextResponse("1\tNC_1\n", { status: 200 }))
    const uri = await resolveBrowserAliasesUri(apiLoaded, "GCA_1.1", ["m1", "m2"])
    assert.ok(uri.includes("/sequences/seqids?annotation_ids=m1%2Cm2&offset=0&limit=2&format=tsv"))
    assert.ok(!uri.includes("role="))
    assert.equal(getFetchCalls().length, 1)
  })

  it("file source: asks for the assembled molecules, as many as chromosomes.json lists", async () => {
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    const uri = await resolveBrowserAliasesUri(fileLoaded, "GCA_1.1", ["m1"])
    assert.ok(uri.includes("limit=3") && uri.endsWith("role=assembled-molecule"))
  })

  it("falls back to the plain alias file when the endpoint fails or throws", async () => {
    withFetchHandler(() => mockJsonResponse({ detail: "x" }, { status: 500 }))
    assert.equal(await resolveBrowserAliasesUri(apiLoaded, "GCA_1.1", ["m1"]), "/api/plain-aliases")
    withFetchHandler(() => {
      throw new Error("network")
    })
    assert.equal(await resolveBrowserAliasesUri(fileLoaded, "GCA_1.1", ["m1"]), fileLoaded.aliasesUri)
  })

  it("does not call the API without annotations, or for more than 1000 displayed sequences", async () => {
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    assert.equal(await resolveBrowserAliasesUri(apiLoaded, "GCA_1.1", []), apiLoaded.aliasesUri)
    const huge = { ...fileLoaded, rows: Array.from({ length: 1001 }, () => ({ chr_name: "x" })) }
    assert.equal(await resolveBrowserAliasesUri(huge, "GCA_1.1", ["m1"]), huge.aliasesUri)
    assert.equal(getFetchCalls().length, 0)
  })

  it("sends at most 100 distinct annotation ids", async () => {
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    const ids = Array.from({ length: 150 }, (_, i) => `m${i % 120}`)
    const uri = await resolveBrowserAliasesUri(apiLoaded, "GCA_1.1", ids)
    const sent = decodeURIComponent(new URL(uri, "http://x").searchParams.get("annotation_ids") ?? "").split(",")
    assert.equal(sent.length, 100)
    assert.equal(new Set(sent).size, 100)
  })
})

describe("browserRefName (the name JBrowse shows)", () => {
  it("prefers the chromosome name, then the sequence name, never an accession first", () => {
    assert.equal(browserRefName({ chr_name: "X", sequence_name: "x", genbank_accession: "CM1.1" }), "X")
    assert.equal(
      browserRefName({ sequence_name: "scaffold_290", genbank_accession: "JH1.1", refseq_accession: "NW_1.1" }),
      "scaffold_290",
    )
  })

  it("takes the sequence name before the UCSC name, as the alias file does", () => {
    // chr_name empty: the alias file's first column is the sequence name, so the viewer must agree
    assert.equal(
      browserRefName({ chr_name: "", sequence_name: "scafB", ucsc_style_name: "chrUn_scafB" }),
      "scafB",
    )
  })

  it("keeps the server's ref_name when there is one", () => {
    assert.equal(browserRefName({ ref_name: "scafB", chr_name: "1", sequence_name: "other" }), "scafB")
  })

  it("falls back to UCSC name, then accessions, only when the report has no name", () => {
    assert.equal(browserRefName({ ucsc_style_name: "chr1", genbank_accession: "CM1.1" }), "chr1")
    assert.equal(browserRefName({ genbank_accession: "CM1.1", refseq_accession: "NC_1.1" }), "CM1.1")
    assert.equal(browserRefName({ refseq_accession: "NC_1.1" }), "NC_1.1")
    assert.equal(browserRefName({}), "")
  })

  it("ignores blanks", () => {
    assert.equal(browserRefName({ chr_name: "  ", sequence_name: " s1 " }), "s1")
  })
})

describe("loading more sequences and searching them", () => {
  const page = (n: number, total: number) => ({
    total,
    offset: 0,
    limit: n,
    results: Array.from({ length: n }, (_, i) => ({ ref_name: `s${i}`, length: 100 - i })),
  })

  it("asks the API for the requested number of sequences, from offset 0, and keeps aliases on the same page", async () => {
    withFetchHandler((url) => (url.includes("/sequences") ? mockJsonResponse(page(150, 900)) : mockJsonResponse([], { status: 404 })))
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { limit: 150 })
    const call = getFetchCalls().find((c) => c.url.includes("/assemblies/GCA_1.1/sequences?"))!
    assert.ok(call.url.includes("offset=0") && call.url.includes("limit=150"))
    assert.equal(out.rows.length, 150)
    assert.ok(out.aliasesUri.includes("limit=150"))
  })

  it("never asks for more than the API's page limit", async () => {
    withFetchHandler((url) => (url.includes("/sequences") ? mockJsonResponse(page(1, 1)) : mockJsonResponse([], { status: 404 })))
    await loadBrowserSequences("9606", "GCA_1.1", null, { limit: 5000 })
    assert.ok(getFetchCalls().some((c) => c.url.includes("limit=1000")))
  })

  it("passes the search to the sequences, the aliases and the seqids", async () => {
    withFetchHandler((url) => (url.includes("/sequences") ? mockJsonResponse(page(2, 2)) : mockJsonResponse([], { status: 404 })))
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { q: "  scaf 1 " })
    assert.equal(out.query, "scaf 1")
    assert.ok(getFetchCalls().some((c) => c.url.includes("/sequences?") && c.url.includes("q=scaf+1")))
    assert.ok(out.aliasesUri.includes("q=scaf+1"))
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    const uri = await resolveBrowserAliasesUri(out, "GCA_1.1", ["m1"])
    assert.ok(uri.includes("/sequences/seqids?") && uri.includes("q=scaf+1") && uri.includes("limit=100"))
  })

  it("asks the API to append picked sequences and resolves seqids for the same page and picks", async () => {
    withFetchHandler((url) => (url.includes("/sequences") ? mockJsonResponse(page(3, 90)) : mockJsonResponse([], { status: 404 })))
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { limit: 2, include: [" scaf 88 ", "scaf 88", "NW_9.1", ""] })
    assert.deepEqual(out.include, ["scaf 88", "NW_9.1"])
    assert.ok(getFetchCalls().some((c) => c.url.includes("/sequences?") && c.url.includes("include=scaf+88%2CNW_9.1")))
    assert.ok(out.aliasesUri.includes("include=scaf+88%2CNW_9.1") && out.aliasesUri.includes("limit=2"))
    withFetchHandler(() => mockTextResponse("", { status: 200 }))
    const uri = await resolveBrowserAliasesUri(out, "GCA_1.1", ["m1"])
    // rows hold 3 (page + pick) but the seqids page is the 2 requested
    assert.ok(uri.includes("limit=2") && uri.includes("include=scaf+88%2CNW_9.1"))
  })

  it("never sends more picked sequences than the API accepts", async () => {
    withFetchHandler((url) => (url.includes("/sequences") ? mockJsonResponse(page(1, 1)) : mockJsonResponse([], { status: 404 })))
    const many = Array.from({ length: 30 }, (_, i) => `s${i}`)
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { include: many })
    assert.equal(out.include?.length, 20)
  })

  it("a search with no match returns no rows instead of failing; no search and no sequences still fails", async () => {
    withFetchHandler((url) =>
      url.includes("/sequences") ? mockJsonResponse({ total: 0, offset: 0, limit: 50, results: [] }) : mockJsonResponse([], { status: 404 }),
    )
    const none = await loadBrowserSequences("9606", "GCA_1.1", null, { q: "zzz" })
    assert.deepEqual([none.rows.length, none.total, none.source], [0, 0, "api"])
    await assert.rejects(() => loadBrowserSequences("9606", "GCA_1.1", null))
  })

  it("assemblies with chromosomes.json ignore limit and search (they show all their molecules)", async () => {
    withFetchHandler((url) => (url.endsWith("chromosomes.json") ? mockJsonResponse([{ chr_name: "1", length: 5 }]) : mockTextResponse("", { status: 200 })))
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { limit: 500, q: "x" })
    assert.equal(out.source, "file")
    assert.ok(!getFetchCalls().some((c) => c.url.includes("/sequences")))
  })
})

describe("finding the sequence a GFF seqid names", () => {
  const rows = [
    { chr_name: "1", genbank_accession: "CM000001.2", refseq_accession: "NC_000001.11", ucsc_style_name: "chr1", length: 10 },
    { sequence_name: "scaf_7", genbank_accession: "JH7.1", length: 5 },
  ]
  it("matches any name or accession, case-insensitively", () => {
    assert.equal(findSequenceRow(rows, "NC_000001.11"), rows[0])
    assert.equal(findSequenceRow(rows, "CHR1"), rows[0])
    assert.equal(findSequenceRow(rows, "scaf_7"), rows[1])
  })
  it("falls back to another accession version, never to a substring", () => {
    assert.equal(findSequenceRow(rows, "NC_000001.10"), rows[0])
    assert.equal(findSequenceRow(rows, "scaf"), undefined)
    assert.equal(findSequenceRow(rows, " "), undefined)
  })
  it("refuses an identifier two sequences share", () => {
    assert.equal(findSequenceRow([...rows, { sequence_name: "x", ucsc_style_name: "chr1" }], "chr1"), undefined)
  })
})

describe("chromosome-level assemblies and a gene off the chromosomes", () => {
  const chromosomes = [{ chr_name: "1", refseq_accession: "NC_1.1", length: 100 }]
  const scaffold = { sequence_name: "u1", refseq_accession: "NW_9.1", ref_name: "u1", length: 7 }

  it("appends the scaffold from the report and resolves its seqids with the chromosomes", async () => {
    withFetchHandler((url) => {
      if (url.endsWith("chromosomes.json")) return mockJsonResponse(chromosomes)
      if (url.includes("/sequences?")) return mockJsonResponse({ total: 2, offset: 0, limit: 1, results: [{ chr_name: "1", ref_name: "1", length: 100 }, scaffold] })
      return mockTextResponse("", { status: 200 })
    })
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { include: ["NW_9.1"] })
    assert.equal(out.source, "file")
    assert.deepEqual(out.rows.map((r) => browserRefName(r)), ["1", "u1"])
    assert.equal(out.pageLimit, 1)
    assert.ok(getFetchCalls().some((c) => c.url.includes("/sequences?") && c.url.includes("include=NW_9.1")))
    const uri = await resolveBrowserAliasesUri(out, "GCA_1.1", ["m1"])
    assert.ok(uri.includes("role=assembled-molecule") && uri.includes("limit=1") && uri.includes("include=NW_9.1"))
  })

  it("asks nothing more when the gene is on a chromosome", async () => {
    withFetchHandler((url) => (url.endsWith("chromosomes.json") ? mockJsonResponse(chromosomes) : mockTextResponse("", { status: 200 })))
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { include: ["NC_1.1"] })
    assert.equal(out.rows.length, 1)
    assert.ok(!getFetchCalls().some((c) => c.url.includes("/sequences?")))
  })

  it("shows the chromosomes when the report is missing", async () => {
    withFetchHandler((url) =>
      url.endsWith("chromosomes.json") ? mockJsonResponse(chromosomes) : url.includes("/sequences?") ? mockJsonResponse({}, { status: 409 }) : mockTextResponse("", { status: 200 }),
    )
    const out = await loadBrowserSequences("9606", "GCA_1.1", null, { include: ["NW_9.1"] })
    assert.deepEqual([out.rows.length, out.include], [1, []])
  })
})
