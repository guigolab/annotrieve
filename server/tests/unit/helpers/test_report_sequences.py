from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from helpers import assembly_sequence_files as seq_files
from helpers import sequence_resolver as sr
from services import assemblies_service as svc

pytestmark = pytest.mark.unit

HEADER = (
    "# Assembly name: x\n"
    "# Sequence-Name\tSequence-Role\tAssigned-Molecule\tAssigned-Molecule-Location/Type\t"
    "GenBank-Accn\tRelationship\tRefSeq-Accn\tAssembly-Unit\tSequence-Length\tUCSC-style-name\n"
)
# deliberately NOT sorted by length: the endpoint must not depend on the report order
REPORT = HEADER + (
    "scafA\tunplaced-scaffold\tna\tna\tJH000001.1\t<>\tNW_000001.1\tPrimary Assembly\t50\tna\n"
    "1\tassembled-molecule\t1\tChromosome\tCM000001.1\t=\tNC_000001.11\tPrimary Assembly\t1,000\tchr1\n"
    "scafB\tunlocalized-scaffold\t1\tChromosome\tJH000002.1\t<>\tNW_000002.1\tPrimary Assembly\t300\tna\n"
    "scafC\tunplaced-scaffold\tna\tna\tJH000003.1\t<>\tNW_000003.1\tPrimary Assembly\t300\tna\n"
    "scafD\tunplaced-scaffold\tna\tna\tJH000004.1\t<>\tNW_000004.1\tPrimary Assembly\t70\tna\n"
)


@pytest.fixture
def report(tmp_path):
    p = tmp_path / "assembly_report.txt"
    p.write_text(REPORT)
    return str(p)


def names(rows):
    return [r["sequence_name"] for r in rows]


def test_longest_first_with_stable_ties(report):
    total, rows = sr.list_report_sequences(report, 0, 10)
    assert total == 5
    assert names(rows) == ["1", "scafB", "scafC", "scafD", "scafA"]


def test_pages_do_not_overlap_and_cover_everything(report):
    _, first = sr.list_report_sequences(report, 0, 2)
    _, second = sr.list_report_sequences(report, 2, 2)
    _, third = sr.list_report_sequences(report, 4, 2)
    assert names(first + second + third) == ["1", "scafB", "scafC", "scafD", "scafA"]


def test_offset_past_the_end_is_empty_but_total_is_kept(report):
    total, rows = sr.list_report_sequences(report, 100, 10)
    assert (total, rows) == (5, [])


def test_scaffold_does_not_inherit_the_parent_chromosome_name(report):
    _, rows = sr.list_report_sequences(report, 0, 10)
    by_name = {r["sequence_name"]: seq_files.browser_sequence_dict(seq_files.report_row_to_sequence(r)) for r in rows}
    assert by_name["1"]["chr_name"] == "1" and by_name["1"]["ref_name"] == "1"
    # scafB is localized on chromosome 1 but is not chromosome 1
    assert by_name["scafB"]["chr_name"] == ""
    assert by_name["scafB"]["ref_name"] == "scafB"
    assert by_name["scafB"]["length"] == 300
    assert by_name["scafB"]["genbank_accession"] == "JH000002.1"


def test_first_alias_column_is_the_ref_name_the_viewer_uses(report):
    _, rows = sr.list_report_sequences(report, 0, 10)
    for row in rows:
        seq = seq_files.report_row_to_sequence(row)
        line = seq_files.build_alias_line(seq)
        assert line.split("\t")[0] == seq_files.browser_sequence_dict(seq)["ref_name"]


def test_cached_variant_returns_same_page(report):
    assert sr.list_report_sequences_cached(report, 0, 3) == sr.list_report_sequences(report, 0, 3)


def test_cached_variant_sees_a_rewritten_report(tmp_path):
    p = tmp_path / "assembly_report.txt"
    p.write_text(REPORT)
    assert sr.list_report_sequences_cached(str(p), 0, 1)[0] == 5
    p.write_text(HEADER + "only\tassembled-molecule\t1\tChromosome\tCM9.1\t=\tNC9.1\tx\t5\tna\n")
    assert sr.list_report_sequences_cached(str(p), 0, 1)[0] == 1


class TestServiceEndpoints:
    def _patch(self, report_path):
        assembly = SimpleNamespace(taxid="9606", paired_assembly_accession=None)
        return (
            patch.object(svc, "get_assembly", return_value=assembly),
            patch.object(seq_files, "resolve_assembly_report_path", return_value=report_path),
        )

    def test_sequences_page(self, report):
        a, b = self._patch(report)
        with a, b:
            out = svc.get_report_sequences("GCA_1.1", 0, 2)
        assert out["total"] == 5 and out["offset"] == 0 and out["limit"] == 2
        assert [r["sequence_name"] for r in out["results"]] == ["1", "scafB"]
        assert out["results"][1]["ref_name"] == "scafB"

    def test_aliases_tsv_matches_the_page(self, report):
        a, b = self._patch(report)
        with a, b:
            resp = svc.get_report_sequences_aliases("GCA_1.1", 0, 2)
        assert resp.media_type == "text/tab-separated-values"
        lines = resp.body.decode().strip().split("\n")
        assert [ln.split("\t")[0] for ln in lines] == ["1", "scafB"]
        assert "JH000002.1" in lines[1].split("\t")

    def test_missing_report_is_409(self):
        a, b = self._patch(None)
        with a, b:
            with pytest.raises(HTTPException) as ctx:
                svc.get_report_sequences("GCA_1.1")
        assert ctx.value.status_code == 409

    @pytest.mark.parametrize("offset,limit", [(-1, 10), (0, 0), (0, 1001), ("x", 10)])
    def test_bad_paging_is_422(self, report, offset, limit):
        a, b = self._patch(report)
        with a, b:
            with pytest.raises(HTTPException) as ctx:
                svc.get_report_sequences("GCA_1.1", offset, limit)
        assert ctx.value.status_code == 422


def test_role_filter_keeps_only_those_roles_and_totals_follow(report):
    total, rows = sr.list_report_sequences(report, 0, 10, frozenset({"assembled-molecule"}))
    assert (total, names(rows)) == (1, ["1"])
    total, rows = sr.list_report_sequences(report, 0, 10, frozenset({"unplaced-scaffold", "unlocalized-scaffold"}))
    assert total == 4 and names(rows) == ["scafB", "scafC", "scafD", "scafA"]


def ids(*sequences):
    return [seq_files.sequence_identifiers(seq_files.report_row_to_sequence(r)) for r in sequences]


def displayed(report, limit=10):
    return sr.list_report_sequences(report, 0, limit)[1]


class TestMatchSeqids:
    def test_each_gff_naming_convention_resolves_to_its_sequence(self, report):
        idents = ids(*displayed(report))  # [1, scafB, scafC, scafD, scafA]
        for gff_seqid, index in [("NC_000001.11", 0), ("CM000001.1", 0), ("chr1", 0), ("1", 0), ("JH000002.1", 1), ("NW_000004.1", 3)]:
            res = sr.match_seqids([gff_seqid], idents)
            assert res[index] == [(gff_seqid, sr.MATCH_EXACT)], gff_seqid

    def test_normalised_match_when_only_case_or_version_differs(self, report):
        idents = ids(*displayed(report))
        res = sr.match_seqids(["Chr1", "NC_000001", "SCAFB"], idents)
        assert res[0] == [("Chr1", sr.MATCH_NORMALIZED), ("NC_000001", sr.MATCH_NORMALIZED)]
        assert res[1] == [("SCAFB", sr.MATCH_NORMALIZED)]

    def test_exact_wins_over_normalised(self, report):
        idents = ids(*displayed(report))
        res = sr.match_seqids(["NC_000001", "NC_000001.11"], idents)
        assert res[0] == [("NC_000001.11", sr.MATCH_EXACT)]

    def test_unrelated_seqids_match_nothing(self, report):
        idents = ids(*displayed(report))
        assert sr.match_seqids(["chrUn_zzz", "MT"], idents) == [[], [], [], [], []]

    def test_a_scaffold_is_not_matched_by_its_parent_chromosome_name(self, report):
        # scafB is localized on chromosome 1: seqid "1" must name the chromosome only
        idents = ids(*displayed(report))
        res = sr.match_seqids(["1"], idents)
        assert res[0] == [("1", sr.MATCH_EXACT)] and res[1] == []

    def test_identifier_shared_by_two_sequences_never_matches(self):
        idents = [["dup", "A1.1"], ["dup", "B1.1"]]
        assert sr.match_seqids(["dup"], idents) == [[], []]
        assert sr.match_seqids(["A1.1"], idents) == [[("A1.1", sr.MATCH_EXACT)], []]

    def test_ambiguous_normalised_seqid_is_dropped(self):
        idents = [["chr1"], ["Chr_1x", "1"]]  # normalise("chr1") == normalise("1") == "1"
        assert sr.match_seqids(["CHR1"], idents) == [[], []]

    def test_stops_reading_once_everything_is_found(self):
        idents = [["a"], ["b"]]
        consumed = []

        def gen():
            for name in ["a", "b", "never", "never2"]:
                consumed.append(name)
                yield name

        res = sr.match_seqids(gen(), idents)
        assert res == [[("a", sr.MATCH_EXACT)], [("b", sr.MATCH_EXACT)]]
        assert consumed == ["a", "b"]

    def test_sequences_without_identifiers_do_not_block_early_exit(self):
        consumed = []

        def gen():
            for name in ["a", "x", "y"]:
                consumed.append(name)
                yield name

        assert sr.match_seqids(gen(), [["a"], []]) == [[("a", sr.MATCH_EXACT)], []]
        assert consumed == ["a"]


class TestSeqidsEndpointService:
    def _annotation(self, ann_id, assembly="GCA_1.1"):
        return SimpleNamespace(annotation_id=ann_id, assembly_accession=assembly, indexed_file_info=object())

    def _run(self, tmp_path, annotations, contigs, **kw):
        report_path = tmp_path / "assembly_report.txt"
        report_path.write_text(REPORT)
        files = {}
        for ann_id, names_ in contigs.items():
            f = tmp_path / f"{ann_id}.contigs.txt"
            f.write_text("\n".join(names_) + "\n")
            files[ann_id] = (str(f), "contigs")
        svc._match_seqids_cached.cache_clear()
        assembly = SimpleNamespace(taxid="9606", paired_assembly_accession="GCF_1.1")
        qs = SimpleNamespace(only=lambda *a, **k: annotations)
        with patch.object(svc, "get_assembly", return_value=assembly), \
             patch.object(seq_files, "resolve_assembly_report_path", return_value=str(report_path)), \
             patch.object(svc, "GenomeAnnotation") as GA, \
             patch.object(svc, "_annotation_seqid_source", side_effect=lambda a: files.get(a.annotation_id)):
            GA.objects.return_value = qs
            return svc.get_sequences_seqids("GCA_1.1", kw.pop("ids", list(contigs)), **kw)

    def test_different_gffs_use_different_names_for_the_same_sequences(self, tmp_path):
        out = self._run(
            tmp_path,
            [self._annotation("refseq"), self._annotation("genbank"), self._annotation("ensembl")],
            {
                "refseq": ["NC_000001.11", "NW_000002.1", "NW_000003.1"],
                "genbank": ["CM000001.1", "JH000002.1"],
                "ensembl": ["1", "scafB"],
            },
            limit=3,
        )
        assert out["annotations"] == {"refseq": "ok", "genbank": "ok", "ensembl": "ok"}
        r0, r1, r2 = out["results"]
        assert r0["ref_name"] == "1" and r1["ref_name"] == "scafB"
        assert {k: [m["seqid"] for m in v] for k, v in r0["seqids"].items()} == {
            "refseq": ["NC_000001.11"], "genbank": ["CM000001.1"], "ensembl": ["1"]}
        assert {k: [m["seqid"] for m in v] for k, v in r1["seqids"].items()} == {
            "refseq": ["NW_000002.1"], "genbank": ["JH000002.1"], "ensembl": ["scafB"]}
        assert set(r2["seqids"]) == {"refseq"}  # scafC only appears in the RefSeq GFF

    def test_only_the_displayed_page_is_resolved(self, tmp_path):
        out = self._run(tmp_path, [self._annotation("a")], {"a": ["NC_000001.11", "NW_000001.1"]}, offset=0, limit=1)
        assert len(out["results"]) == 1 and out["total"] == 5
        assert list(out["results"][0]["seqids"]) == ["a"]

    def test_statuses_for_unknown_foreign_and_contigless_annotations(self, tmp_path):
        out = self._run(
            tmp_path,
            [self._annotation("ok"), self._annotation("foreign", assembly="GCA_999.1"), self._annotation("empty")],
            {"ok": ["1"]},
            ids=["ok", "foreign", "empty", "ghost"],
            limit=2,
        )
        assert out["annotations"] == {
            "ok": "ok", "foreign": "other_assembly", "empty": "no_contigs", "ghost": "not_found"}
        assert list(out["results"][0]["seqids"]) == ["ok"]

    def test_paired_assembly_annotations_are_accepted(self, tmp_path):
        out = self._run(tmp_path, [self._annotation("p", assembly="GCF_1.1")], {"p": ["NC_000001.11"]}, limit=1)
        assert out["annotations"] == {"p": "ok"}

    def test_tsv_is_the_alias_line_plus_the_gff_seqids(self, tmp_path):
        resp = self._run(
            tmp_path, [self._annotation("a")], {"a": ["Chr1", "scafB"]}, limit=2, as_tsv=True)
        lines = [ln.split("\t") for ln in resp.body.decode().strip().split("\n")]
        assert lines[0][0] == "1" and "Chr1" in lines[0] and "NC_000001.11" in lines[0]
        assert lines[1][0] == "scafB" and lines[1].count("scafB") == 1

    def test_role_filter_applies_to_the_page(self, tmp_path):
        out = self._run(tmp_path, [self._annotation("a")], {"a": ["1"]}, role="assembled-molecule")
        assert out["total"] == 1 and out["results"][0]["ref_name"] == "1"

    def test_too_many_annotations_is_422(self, tmp_path):
        with pytest.raises(HTTPException) as ctx:
            self._run(tmp_path, [], {}, ids=[f"a{i}" for i in range(svc.MAX_SEQIDS_ANNOTATIONS + 1)])
        assert ctx.value.status_code == 422

    def test_result_is_cached_per_file_version_and_page(self, tmp_path):
        self._run(tmp_path, [self._annotation("a")], {"a": ["1"]}, limit=2)
        info = svc._match_seqids_cached.cache_info()
        assert info.misses == 1


class TestSequenceSearch:
    def test_matches_names_and_accessions_case_insensitively(self, report):
        assert names(sr.list_report_sequences(report, 0, 10, query="SCAF")[1]) == ["scafB", "scafC", "scafD", "scafA"]
        assert names(sr.list_report_sequences(report, 0, 10, query="jh000003")[1]) == ["scafC"]
        assert names(sr.list_report_sequences(report, 0, 10, query="NC_000001")[1]) == ["1"]
        assert names(sr.list_report_sequences(report, 0, 10, query="chr1")[1]) == ["1"]  # UCSC name

    def test_total_counts_matches_and_pages_stay_longest_first(self, report):
        total, first = sr.list_report_sequences(report, 0, 2, query="scaf")
        _, second = sr.list_report_sequences(report, 2, 2, query="scaf")
        assert total == 4
        assert names(first + second) == ["scafB", "scafC", "scafD", "scafA"]

    def test_a_scaffold_is_not_found_through_its_parent_chromosome_name(self, tmp_path):
        p = tmp_path / "r.txt"
        p.write_text(HEADER + (
            "Zeta\tassembled-molecule\tZeta\tChromosome\tCM1.1\t=\tNC1.1\tx\t900\tna\n"
            "s1\tunlocalized-scaffold\tZeta\tChromosome\tJH2.1\t<>\tNW2.1\tx\t100\tna\n"
        ))
        total, rows = sr.list_report_sequences(str(p), 0, 10, query="zeta")
        assert (total, names(rows)) == (1, ["Zeta"])

    def test_no_match_is_an_empty_page_not_an_error(self, report):
        assert sr.list_report_sequences(report, 0, 10, query="zzz") == (0, [])

    def test_blank_query_means_no_filter(self, report):
        assert sr.list_report_sequences(report, 0, 10, query="  ")[0] == 5

    def test_combines_with_the_role_filter(self, report):
        total, rows = sr.list_report_sequences(report, 0, 10, frozenset({"unplaced-scaffold"}), "scaf")
        assert (total, names(rows)) == (3, ["scafC", "scafD", "scafA"])

    def test_cache_separates_queries(self, report):
        a = sr.list_report_sequences_cached(report, 0, 10, None, "scafa")
        b = sr.list_report_sequences_cached(report, 0, 10, None, "scafb")
        assert names(a[1]) == ["scafA"] and names(b[1]) == ["scafB"]

    def test_service_passes_q_and_rejects_a_long_one(self, report):
        assembly = SimpleNamespace(taxid="9606", paired_assembly_accession=None)
        with patch.object(svc, "get_assembly", return_value=assembly), \
             patch.object(seq_files, "resolve_assembly_report_path", return_value=report):
            out = svc.get_report_sequences("GCA_1.1", 0, 10, q="scafc")
            assert out["total"] == 1 and out["results"][0]["ref_name"] == "scafC"
            tsv = svc.get_report_sequences_aliases("GCA_1.1", 0, 10, q="scafd")
            assert tsv.body.decode().startswith("scafD\t")
            with pytest.raises(HTTPException) as ctx:
                svc.get_report_sequences("GCA_1.1", 0, 10, q="x" * (svc.MAX_SEQUENCES_QUERY + 1))
            assert ctx.value.status_code == 422


class TestIncludeSequences:
    @pytest.fixture
    def patched(self, report):
        assembly = SimpleNamespace(taxid="9606", paired_assembly_accession=None)
        with patch.object(svc, "get_assembly", return_value=assembly), \
             patch.object(seq_files, "resolve_assembly_report_path", return_value=report):
            yield

    def test_find_matches_exactly_on_any_identifier(self, report):
        assert names(sr.find_report_sequences(report, ["scafa"])) == ["scafA"]
        assert names(sr.find_report_sequences(report, ["NW_000003.1"])) == ["scafC"]
        assert sr.find_report_sequences(report, ["scaf"]) == []  # no substring match
        assert sr.find_report_sequences(report, ["", "  "]) == []

    def test_find_orders_longest_first(self, report):
        assert names(sr.find_report_sequences_cached(report, ["scafA", "scafD", "scafB"])) == ["scafB", "scafD", "scafA"]

    def test_included_sequence_follows_the_page_and_total_is_unchanged(self, patched):
        out = svc.get_report_sequences("GCA_1.1", 0, 2, include="scafA")
        assert [r["ref_name"] for r in out["results"]] == ["1", "scafB", "scafA"]
        assert out["total"] == 5 and out["limit"] == 2

    def test_included_sequence_already_on_the_page_is_not_repeated(self, patched):
        out = svc.get_report_sequences("GCA_1.1", 0, 2, include="scafB,scafB")
        assert [r["ref_name"] for r in out["results"]] == ["1", "scafB"]

    def test_include_is_added_to_the_alias_file_in_the_same_order(self, patched):
        tsv = svc.get_report_sequences_aliases("GCA_1.1", 0, 1, include="scafA").body.decode().splitlines()
        assert [line.split("\t")[0] for line in tsv] == ["1", "scafA"]

    def test_include_ignores_unknown_names_and_validates_size(self, patched):
        out = svc.get_report_sequences("GCA_1.1", 0, 2, include="nope")
        assert [r["ref_name"] for r in out["results"]] == ["1", "scafB"]
        with pytest.raises(HTTPException) as ctx:
            svc.get_report_sequences("GCA_1.1", 0, 2, include=",".join(f"s{i}" for i in range(svc.MAX_SEQUENCES_INCLUDE + 1)))
        assert ctx.value.status_code == 422
        with pytest.raises(HTTPException) as ctx:
            svc.get_report_sequences("GCA_1.1", 0, 2, include="x" * (svc.MAX_SEQUENCES_QUERY + 1))
        assert ctx.value.status_code == 422


class TestMemoryBounds:
    @pytest.fixture
    def patched(self, report):
        assembly = SimpleNamespace(taxid="9606", paired_assembly_accession=None)
        with patch.object(svc, "get_assembly", return_value=assembly), \
             patch.object(seq_files, "resolve_assembly_report_path", return_value=report):
            yield

    @pytest.mark.parametrize("offset,limit", [(svc.MAX_SEQUENCES_WINDOW, 1), (10_000_000, 1000), (1, svc.MAX_SEQUENCES_WINDOW)])
    def test_pages_past_the_window_are_rejected_before_reading(self, patched, offset, limit):
        with patch.object(sr, "list_report_sequences") as scan, pytest.raises(HTTPException) as ctx:
            svc.get_report_sequences("GCA_1.1", offset, limit)
        assert ctx.value.status_code == 422
        scan.assert_not_called()

    def test_last_page_of_the_window_is_allowed(self, patched):
        out = svc.get_report_sequences("GCA_1.1", svc.MAX_SEQUENCES_WINDOW - 10, 10)
        assert out["results"] == [] and out["total"] == 5

    def test_searches_are_not_cached(self, report):
        sr._list_report_sequences_cached.cache_clear()
        sr.list_report_sequences_cached(report, 0, 10, None, "scafa")
        sr.list_report_sequences_cached(report, 0, 10, None, "scafb")
        assert sr._list_report_sequences_cached.cache_info().currsize == 0
        sr.list_report_sequences_cached(report, 0, 10)
        assert sr._list_report_sequences_cached.cache_info().currsize == 1

    def test_report_vanishing_is_a_409_not_a_500(self, patched):
        with patch.object(sr, "list_report_sequences_cached", side_effect=FileNotFoundError), \
             pytest.raises(HTTPException) as ctx:
            svc.get_report_sequences("GCA_1.1", 0, 10)
        assert ctx.value.status_code == 409
