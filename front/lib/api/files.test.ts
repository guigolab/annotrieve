import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  assemblyHasBrowserSequences,
  assemblyHasChromosomesFile,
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
