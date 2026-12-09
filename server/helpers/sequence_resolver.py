"""
Resolve sequence aliases (names, accessions, UCSC names...) against a stored raw NCBI
assembly_report.txt. The file is scanned line by line and only rows matching a requested alias
are kept, so memory is bounded by the number of aliases, not by the report size.
"""

from __future__ import annotations

import heapq
import os
import re
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Iterable, Iterator

MATCH_EXACT = "exact"
MATCH_NORMALIZED = "normalized"  # case-insensitive, accession version and 'chr' prefix ignored

STATUS_RESOLVED = "resolved"
STATUS_UNRESOLVED = "unresolved"
STATUS_AMBIGUOUS = "ambiguous"

_IDENTIFIER_COLUMNS = (
    "sequence_name",
    "assigned_molecule",
    "genbank_accn",
    "refseq_accn",
    "ucsc_style_name",
)
_VERSIONED_ACCESSION = re.compile(r"^([A-Za-z]{1,6}_?\d+)\.\d+$")
_CHR_PREFIX = re.compile(r"^chr_?", re.I)


@dataclass
class ResolvedSequence:
    alias: str
    status: str = STATUS_UNRESOLVED
    match: str | None = None
    accession: str | None = None
    db: str | None = None  # genbank | refseq
    sequence_name: str | None = None
    sequence_role: str | None = None
    length: int | None = None
    identifiers: list[str] = field(default_factory=list)  # every identifier of the matched row
    candidates: int = 0  # number of rows matching at the winning level


def normalize(value: str) -> str:
    v = value.strip()
    m = _VERSIONED_ACCESSION.match(v)
    if m:
        v = m.group(1)
    return _CHR_PREFIX.sub("", v).lower()


def _clean(value: str) -> str:
    v = value.strip()
    return "" if v.lower() in ("", "na", "n/a") else v


def iter_report_rows(path: str) -> Iterator[dict[str, str]]:
    """Yield every data row of an assembly report as {normalized_column: value}."""
    header: list[str] | None = None
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.rstrip("\r\n")
            if not line:
                continue
            if line.startswith("#"):
                cols = (
                    line.lstrip("#").strip().lower()
                    .replace(" ", "_").replace("-", "_").replace("/", "_")
                    .split("\t")
                )
                if "sequence_name" in cols and "sequence_role" in cols:
                    header = cols
                continue
            if not header:
                continue
            yield {h: _clean(v) for h, v in zip(header, line.split("\t"))}


def preferred_db(assembly_accession: str) -> str:
    """GCF_ assemblies are RefSeq, everything else GenBank."""
    return "refseq" if assembly_accession.upper().startswith("GCF_") else "genbank"


def _row_identifiers(row: dict[str, str]) -> list[str]:
    # Assigned-Molecule names the sequence itself only for assembled molecules. For unlocalized
    # scaffolds it is the *parent chromosome* ("1", "X"...), which would make every chromosome
    # alias ambiguous with all the scaffolds placed on it.
    own_molecule = (row.get("sequence_role", "") or "").strip().lower() == "assembled-molecule"
    out: list[str] = []
    for col in _IDENTIFIER_COLUMNS:
        if col == "assigned_molecule" and not own_molecule:
            continue
        v = row.get(col, "")
        if v and v not in out:
            out.append(v)
    return out


def _pick_accession(row: dict[str, str], prefer: str) -> tuple[str | None, str | None]:
    gb, rs = row.get("genbank_accn", ""), row.get("refseq_accn", "")
    order = [("refseq", rs), ("genbank", gb)] if prefer == "refseq" else [("genbank", gb), ("refseq", rs)]
    for db, acc in order:
        if acc:
            return acc, db
    return None, None


def resolve_aliases_in_report(
    report_path: str,
    aliases: Iterable[str],
    assembly_accession: str,
) -> list[ResolvedSequence]:
    """Resolve each alias (results are returned in request order, duplicates included)."""
    requested = [a for a in aliases]
    prefer = preferred_db(assembly_accession)
    exact_req: dict[str, set[str]] = {}
    norm_req: dict[str, set[str]] = {}
    for alias in requested:
        a = alias.strip()
        if not a:
            continue
        exact_req.setdefault(a, set()).add(alias)
        norm_req.setdefault(normalize(a), set()).add(alias)

    # alias -> level -> {row_index: row}
    found: dict[str, dict[str, dict[int, dict[str, str]]]] = {}
    for idx, row in enumerate(iter_report_rows(report_path)):
        for ident in _row_identifiers(row):
            for alias in exact_req.get(ident, ()):
                found.setdefault(alias, {}).setdefault(MATCH_EXACT, {})[idx] = row
            for alias in norm_req.get(normalize(ident), ()):
                found.setdefault(alias, {}).setdefault(MATCH_NORMALIZED, {})[idx] = row

    results: list[ResolvedSequence] = []
    for alias in requested:
        levels = found.get(alias, {})
        level = MATCH_EXACT if MATCH_EXACT in levels else MATCH_NORMALIZED if MATCH_NORMALIZED in levels else None
        if level is None:
            results.append(ResolvedSequence(alias=alias))
            continue
        rows = levels[level]
        if len(rows) > 1:
            results.append(ResolvedSequence(alias=alias, status=STATUS_AMBIGUOUS, match=level, candidates=len(rows)))
            continue
        row = next(iter(rows.values()))
        accession, db = _pick_accession(row, prefer)
        length = row.get("sequence_length", "").replace(",", "")
        results.append(
            ResolvedSequence(
                alias=alias,
                status=STATUS_RESOLVED if accession else STATUS_UNRESOLVED,
                match=level,
                accession=accession,
                db=db,
                sequence_name=row.get("sequence_name") or None,
                sequence_role=row.get("sequence_role") or None,
                length=int(length) if length.isdigit() else None,
                identifiers=_row_identifiers(row)
                + [v.split(".")[0] for v in _row_identifiers(row) if _VERSIONED_ACCESSION.match(v)],
                candidates=1,
            )
        )
    return results


def _row_length(row: dict[str, str]) -> int:
    raw = row.get("sequence_length", "").replace(",", "")
    return int(raw) if raw.isdigit() else 0


def row_matches_query(row: dict[str, str], query_lower: str) -> bool:
    """Case-insensitive substring of any identifier of the row (name, accessions, UCSC name)."""
    return any(query_lower in ident.lower() for ident in _row_identifiers(row))


def list_report_sequences(
    report_path: str,
    offset: int = 0,
    limit: int = 50,
    roles: frozenset[str] | None = None,
    query: str | None = None,
) -> tuple[int, list[dict[str, str]]]:
    """
    Page of the report's sequences ordered by length, longest first (ties keep report order, so
    the order never depends on how the report is sorted). `roles` (lower-case) keeps only rows
    with one of those Sequence-Roles, `query` keeps only rows with an identifier containing it
    (case-insensitive). Returns (total number of matching sequences, rows of the page). The file is streamed once and only offset+limit rows are held in memory.
    """
    offset = max(int(offset), 0)
    limit = max(int(limit), 0)
    query_lower = (query or "").strip().lower()
    total = 0

    def keyed() -> Iterator[tuple[int, int, dict[str, str]]]:
        nonlocal total
        for idx, row in enumerate(iter_report_rows(report_path)):
            if roles is not None and (row.get("sequence_role") or "").strip().lower() not in roles:
                continue
            if query_lower and not row_matches_query(row, query_lower):
                continue
            total += 1
            yield (-_row_length(row), idx, row)

    # idx is unique, so tuples never compare the row dicts
    top = heapq.nsmallest(offset + limit, keyed(), key=lambda t: (t[0], t[1]))
    return total, [row for _, _, row in top[offset:]]


@lru_cache(maxsize=32)
def _list_report_sequences_cached(
    path: str, mtime_ns: int, size: int, offset: int, limit: int, roles: frozenset[str] | None, query: str
):
    total, rows = list_report_sequences(path, offset, limit, roles, query)
    return total, tuple(rows)


def list_report_sequences_cached(
    report_path: str,
    offset: int = 0,
    limit: int = 50,
    roles: frozenset[str] | None = None,
    query: str | None = None,
) -> tuple[int, list[dict[str, str]]]:
    """
    Same as list_report_sequences, memoised per (file version, page): the report is static.
    Searches are not cached: each keystroke is a new query, they would only evict the pages.
    """
    if (query or "").strip():
        return list_report_sequences(report_path, offset, limit, roles, query)
    st = os.stat(report_path)
    total, rows = _list_report_sequences_cached(
        report_path, st.st_mtime_ns, st.st_size, int(offset), int(limit), roles, (query or "").strip().lower()
    )
    return total, list(rows)


def find_report_sequences(report_path: str, names: Iterable[str]) -> list[dict[str, str]]:
    """
    Rows of the report that any of `names` identifies exactly (case-insensitive, on any name or
    accession of the row), longest first. Streams the file once; holds only the matches.
    """
    wanted = {n.strip().lower() for n in names if n and n.strip()}
    if not wanted:
        return []
    found = [
        row
        for row in iter_report_rows(report_path)
        if wanted.intersection(ident.lower() for ident in _row_identifiers(row))
    ]
    found.sort(key=lambda r: -_row_length(r))  # stable: ties keep report order
    return found


@lru_cache(maxsize=64)
def _find_report_sequences_cached(path: str, mtime_ns: int, size: int, names: tuple[str, ...]):
    return tuple(find_report_sequences(path, names))


def find_report_sequences_cached(report_path: str, names: Iterable[str]) -> list[dict[str, str]]:
    """Same as find_report_sequences, memoised per (file version, names)."""
    st = os.stat(report_path)
    key = tuple(sorted({n.strip().lower() for n in names if n and n.strip()}))
    return list(_find_report_sequences_cached(report_path, st.st_mtime_ns, st.st_size, key))


def match_seqids(seqids: Iterable[str], identifiers: list[list[str]]) -> list[list[tuple[str, str]]]:
    """
    For each sequence (given as the list of all its identifiers) find the seqids of an annotation
    that name it. Returns, per sequence, [(seqid, match)] where match is MATCH_EXACT, or
    MATCH_NORMALIZED (case, accession version and 'chr' prefix ignored) when the sequence has no
    exact seqid. An identifier shared by two sequences never matches exactly, and a normalised
    seqid that could be either of two sequences is dropped: no guessing.

    `seqids` is streamed once and only the displayed sequences are tracked, so cost and memory
    depend on the page size, not on how many contigs the annotation has. The scan stops early
    once every sequence has an exact seqid.
    """
    exact: dict[str, int] = {}
    shared: set[str] = set()
    norm: dict[str, set[int]] = {}
    for i, idents in enumerate(identifiers):
        for ident in idents:
            if exact.setdefault(ident, i) != i:
                shared.add(ident)
            norm.setdefault(normalize(ident), set()).add(i)
    for ident in shared:
        exact.pop(ident, None)

    wanted = {i for i, idents in enumerate(identifiers) if idents}
    exact_found: list[list[str]] = [[] for _ in identifiers]
    norm_found: list[list[str]] = [[] for _ in identifiers]
    for name in seqids:
        i = exact.get(name)
        if i is not None:
            if name not in exact_found[i]:
                exact_found[i].append(name)
            if all(exact_found[w] for w in wanted):
                break
            continue
        owners = norm.get(normalize(name))
        if owners and len(owners) == 1:
            (j,) = owners
            if name not in norm_found[j]:
                norm_found[j].append(name)

    out: list[list[tuple[str, str]]] = []
    for ex, nm in zip(exact_found, norm_found):
        if ex:
            out.append([(n, MATCH_EXACT) for n in ex])
        else:
            out.append([(n, MATCH_NORMALIZED) for n in nm])
    return out
