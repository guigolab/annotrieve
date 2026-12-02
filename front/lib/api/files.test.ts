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
  resolveChrAliasesFileUrl,
  sequencesAliasesApiUrl,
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
