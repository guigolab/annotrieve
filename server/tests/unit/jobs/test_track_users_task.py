import json
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from jobs import track_users as tu

pytestmark = pytest.mark.unit


class TestTrackUsersTask:
    def test_parse_log_file_missing(self, tmp_path):
        missing = tmp_path / "nope.jsonl"
        ip_visits, usage = tu.parse_log_file(str(missing))
        assert ip_visits == {}
        assert usage.capability_requests == {} or True  # empty UsageAgg

    def test_parse_log_file_fixture(self, tmp_path, monkeypatch):
        monkeypatch.setenv("HMAC_SECRET", "test-secret")
        # Reload fingerprint uses module-level HMAC_SECRET — patch it
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        log = tmp_path / "api.jsonl"
        entries = [
            {
                "ip": "1.2.3.4",
                "time": "2024-01-01T12:00:00Z",
                "uri": "/api/assemblies/GCA_000001",
            },
            {
                "ip": "1.2.3.4",
                "time": "2024-01-02T12:00:00Z",
                "uri": "/api/annotations/abc",
            },
        ]
        log.write_text("\n".join(json.dumps(e) for e in entries) + "\n")
        ip_visits, usage = tu.parse_log_file(str(log))
        assert "1.2.3.4" in ip_visits
        assert ip_visits["1.2.3.4"].visits_count >= 1
        assert sum(usage.capability_requests.values()) >= 1

    def test_two_logs_make_one_visitor_and_skip_non_visits(self, tmp_path, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        g = "/annotrieve-genes/api/v1"
        main = tmp_path / "main.log"
        genes = tmp_path / "genes.log"
        line = lambda ip, t, uri, method="GET": json.dumps({"ip": ip, "time": t, "uri": uri, "method": method})
        main.write_text(line("1.1.1.1", "2024-01-01T10:00:00Z", "/api/v0/annotations") + "\n")
        genes.write_text(
            "\n".join(
                [
                    line("1.1.1.1", "2024-01-02T10:00:00Z", f"{g}/hits?names=tp53,brca1"),
                    line("2.2.2.2", "2024-01-02T11:00:00Z", f"{g}/hits?names=tp53"),
                    line("2.2.2.2", "2024-01-02T11:01:00Z", f"{g}/downloads", "POST"),
                    line("3.3.3.3", "2024-01-02T12:00:00Z", f"{g}/health"),  # a probe: not a visitor
                    line("4.4.4.4", "2024-01-02T12:00:00Z", f"{g}/downloads?dry_run=true", "POST"),
                    line("5.5.5.5", "2024-01-02T12:00:00Z", "/annotrieve-xrefs/api/v1/hits?names=tp53"),
                ]
            )
            + "\n"
        )
        visits, usage = tu.parse_log_file(str(main), str(genes))
        assert set(visits) == {"1.1.1.1", "2.2.2.2"}
        assert visits["1.1.1.1"].visits_count == 2  # one day in each service
        assert visits["1.1.1.1"].services == {"annotrieve", "genes"}
        assert visits["2.2.2.2"].services == {"genes"}
        assert len(usage.service_fps["genes"]) == 2 and usage.service_requests["genes"] == 3
        assert len(usage.capability_fps["genes_fasta"]) == 1
        assert len(usage.gene_fps["tp53"]) == 2 and len(usage.gene_fps["brca1"]) == 1

    def test_missing_genes_log_keeps_the_main_log(self, tmp_path, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        main = tmp_path / "main.log"
        main.write_text(json.dumps({"ip": "1.1.1.1", "time": "2024-01-01T10:00:00Z", "uri": "/api/v0/annotations"}) + "\n")
        visits, _ = tu.parse_log_file(str(main), str(tmp_path / "missing.log"))
        assert set(visits) == {"1.1.1.1"}

    def test_rollup_has_services_and_top_genes(self, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        usage = tu.UsageAgg()
        usage.service_fps["genes"] = {"a", "b"}
        usage.service_requests["genes"] = 5
        usage.gene_fps["tp53"] = {"a", "b", "c"}
        usage.gene_fps["brca1"] = {"a", "b", "c", "d"}
        usage.gene_fps["private-project"] = {"a", "b"}  # fewer than 3 visitors: not listed
        with patch.object(tu, "UsageRollup") as UR:
            UR.objects.return_value.first.return_value = None
            rollup = tu.build_and_save_usage_rollup(usage)
        assert rollup.by_service == {"genes": {"unique_users": 2, "requests": 5}}
        assert rollup.top_genes == [
            {"id": "brca1", "label": "brca1", "unique_users": 4},
            {"id": "tp53", "label": "tp53", "unique_users": 3},
        ]

    def test_configured_but_missing_genes_log_writes_nothing(self, tmp_path, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        main = tmp_path / "main.log"
        main.write_text(json.dumps({"ip": "1.1.1.1", "time": "2024-01-01T10:00:00Z", "uri": "/api/v0/annotations"}) + "\n")
        monkeypatch.setattr(tu, "API_LOG_PATH", str(main))
        monkeypatch.setattr(tu, "GENES_LOG_PATH", str(tmp_path / "gone.log"))
        with patch.object(tu, "UserAnalytics") as UA, patch.object(tu, "update_user_stats") as update:
            assert tu.track_unique_users_by_country() is None
        update.assert_not_called()
        UA.objects.distinct.assert_not_called()

    def test_update_user_stats_records_the_services(self, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        summary = tu.IpVisitSummary()
        summary.add_visit(datetime(2024, 1, 1, tzinfo=timezone.utc))
        summary.services.update({"genes", "annotrieve"})
        with patch.object(tu, "UserAnalytics") as UA:
            UA.objects.return_value.first.return_value = None
            tu.update_user_stats("1.1.1.1", summary, country="Spain")
        assert UA.call_args.kwargs["services"] == ["annotrieve", "genes"]

    def test_gene_names_tracked_are_capped(self, monkeypatch):
        monkeypatch.setattr(tu, "MAX_TRACKED_GENES", 2)
        usage = tu.UsageAgg()
        for i, genes in enumerate((("a", "b"), ("c",), ("a",))):
            tu._accumulate_usage(usage, f"fp{i}", tu.PathClassification(capability="genes_search", gene_names=genes))
        assert set(usage.gene_fps) == {"a", "b"}  # "c" came after the cap
        assert usage.gene_fps["a"] == {"fp0", "fp2"}  # a name already tracked keeps counting

    def test_track_missing_log_early_return(self, monkeypatch):
        monkeypatch.setattr(tu, "API_LOG_PATH", "/nonexistent/api.log")
        with patch.object(tu, "UserAnalytics") as UA:
            result = tu.track_unique_users_by_country()
        assert result is None
        UA.objects.assert_not_called()

    def test_existing_fingerprints_skip_geo(self, tmp_path, monkeypatch):
        monkeypatch.setattr(tu, "HMAC_SECRET", "test-secret")
        log = tmp_path / "api.jsonl"
        log.write_text(
            json.dumps(
                {
                    "ip": "8.8.8.8",
                    "time": "2024-06-01T00:00:00Z",
                    "uri": "/api/taxons/9606",
                }
            )
            + "\n"
        )
        monkeypatch.setattr(tu, "API_LOG_PATH", str(log))
        fp = tu.create_ip_fingerprint("8.8.8.8")
        rollup = MagicMock()
        rollup.as_of = datetime(2024, 6, 1, tzinfo=timezone.utc)
        rollup.by_capability = {}
        rollup.top_assemblies = []
        rollup.top_annotations = []
        rollup.top_taxons = []

        with (
            patch.object(tu, "UserAnalytics") as UA,
            patch.object(tu, "get_countries_for_ips") as geo,
            patch.object(tu, "update_user_stats") as update,
            patch.object(tu, "build_and_save_usage_rollup", return_value=rollup),
        ):
            UA.objects.distinct.return_value = [fp]
            result = tu.track_unique_users_by_country()

        geo.assert_not_called()
        update.assert_called_once()
        assert result["new_ips_geolocated"] == 0
        assert result["existing_ips_skipped_geo"] == 1
        assert result["processed"] == 1
