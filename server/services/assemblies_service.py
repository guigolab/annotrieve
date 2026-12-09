from fastapi import HTTPException
from db.models import GenomeAnnotation, GenomeAssembly
from functools import lru_cache
from helpers import response as response_helper, query_visitors as query_visitors_helper
from helpers.parameters import format_boolean_param
from jobs.services.assembly import (
    assemblies_with_complete_report,
    assemblies_with_failed_report,
    assemblies_with_incomplete_report,
    assemblies_with_pending_report,
)
from fastapi.responses import FileResponse, Response
import os

from helpers import assembly_sequence_files as seq_files

def get_assemblies(filter: str = None, 
                    taxids: str = None, 
                    assembly_accessions: str = None, 
                    offset: int = 0, 
                    limit: int = 20, 
                    sort_by: str = None, 
                    sort_order: str = None, 
                    field: str = None, 
                    submitters: str = None, 
                    response_type: str = 'metadata',
                    assembly_levels: str = None,
                    refseq_categories: str = None,
                    assembly_statuses: str = None,
                    assembly_types: str = None,
                    report_status: str = None,
                    report_incomplete: str | bool = None,
                    ):
    try:

        query = {}
        if taxids:
            query['taxon_lineage__in'] = taxids.split(',') if isinstance(taxids, str) else taxids
        if assembly_accessions:
            query['assembly_accession__in'] = assembly_accessions.split(',') if isinstance(assembly_accessions, str) else assembly_accessions
        if submitters:
            query['submitter__in'] = [submitters]
        if assembly_levels:
            query['assembly_level__in'] = assembly_levels.split(',') if isinstance(assembly_levels, str) else assembly_levels
        if refseq_categories:
            query['refseq_category__in'] = refseq_categories.split(',') if isinstance(refseq_categories, str) else refseq_categories
        if assembly_statuses:
            query['assembly_status__in'] = assembly_statuses.split(',') if isinstance(assembly_statuses, str) else assembly_statuses
        if assembly_types:
            query['assembly_type__in'] = assembly_types.split(',') if isinstance(assembly_types, str) else assembly_types
        assemblies = GenomeAssembly.objects(**query)
        if report_status is not None:
            status = report_status.strip().lower()
            if status == "failed":
                assemblies = assemblies.filter(assemblies_with_failed_report())
            elif status == "ok":
                assemblies = assemblies.filter(assemblies_with_complete_report())
            elif status == "pending":
                assemblies = assemblies.filter(assemblies_with_pending_report())
            else:
                raise HTTPException(
                    status_code=400,
                    detail="report_status must be one of: pending, ok, failed",
                )
        if report_incomplete is not None:
            if format_boolean_param(report_incomplete):
                assemblies = assemblies.filter(assemblies_with_incomplete_report())
            else:
                assemblies = assemblies.filter(assemblies_with_complete_report())
        
        q_filter =  query_visitors_helper.assembly_query(filter) if filter else None
        if q_filter:
            assemblies = assemblies.filter(q_filter)
        if response_type == 'frequencies':
            if not field:
                raise HTTPException(status_code=400, detail=f"Field is required for frequencies response")
            return query_visitors_helper.get_frequencies(assemblies, field, type='assembly')

        if sort_by:
            sort = '-' + sort_by if sort_order == 'desc' else sort_by
            assemblies = assemblies.order_by(sort)

        return response_helper.json_response_with_pagination(assemblies, assemblies.count(), offset, limit)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error fetching assemblies: {e}")

def get_assembly(assembly_accession: str):
    assembly = GenomeAssembly.objects(assembly_accession=assembly_accession).exclude('id').first()
    if not assembly:
        raise HTTPException(status_code=404, detail=f"Assembly {assembly_accession} not found")
    return assembly


def get_chromosomes_file(accession: str):
    """Stream chromosomes.json from LOCAL_ANNOTATIONS_DIR for the assembly (or its pair)."""
    assembly = get_assembly(accession)
    path = seq_files.resolve_chromosomes_path(
        assembly.taxid, accession, assembly.paired_assembly_accession
    )
    if not path or not os.path.isfile(path):
        raise HTTPException(
            status_code=404,
            detail=f"Assembly {accession} lacks chromosomes.json on disk",
        )
    return FileResponse(
        path,
        media_type="application/json",
        filename=f"{accession}_chromosomes.json",
        headers={
            "Cache-Control": "public, max-age=86400",
            "X-Accel-Buffering": "no",
        },
    )


def get_paired_assembly(assembly_accession: str):
    assembly = get_assembly(assembly_accession)
    paired_assembly_accession = assembly.paired_assembly_accession
    if not paired_assembly_accession:
        raise HTTPException(status_code=404, detail=f"Assembly {assembly_accession} is not a paired assembly")
    return get_assembly(paired_assembly_accession)

def get_chr_aliases_file(accession: str):
    assembly = get_assembly(accession)
    path = seq_files.resolve_chr_aliases_path(
        assembly.taxid, accession, assembly.paired_assembly_accession
    )
    if not path or not os.path.isfile(path):
        raise HTTPException(
            status_code=404,
            detail=f"Assembly {accession} lacks chr_aliases.tsv on disk",
        )
    return FileResponse(
        path,
        media_type="text/tab-separated-values",
        filename=f"{accession}_chr_aliases.tsv",
        headers={
            "Cache-Control": "public, max-age=86400",
            "X-Accel-Buffering": "no",
        },
    )


MAX_RESOLVE_ALIASES = 1000


def resolve_sequence_aliases(accession: str, aliases: list[str]) -> list[dict]:
    """
    Resolve sequence aliases to the INSDC accession (RefSeq for GCF_, GenBank for GCA_) using the
    stored assembly report (or its paired assembly's).
    """
    from helpers import sequence_resolver

    aliases = [str(a).strip() for a in aliases if a is not None and str(a).strip()]
    if not aliases:
        raise HTTPException(status_code=422, detail="Provide at least one alias")
    if len(aliases) > MAX_RESOLVE_ALIASES:
        raise HTTPException(
            status_code=422, detail=f"Too many aliases ({len(aliases)}), maximum is {MAX_RESOLVE_ALIASES}"
        )
    assembly = get_assembly(accession)
    path = seq_files.resolve_assembly_report_path(
        assembly.taxid, accession, assembly.paired_assembly_accession
    )
    if not path:
        raise HTTPException(
            status_code=409, detail=f"Assembly report for {accession} is not available yet"
        )
    return [
        {
            "alias": r.alias,
            "status": r.status,
            "accession": r.accession,
            "db": r.db,
            "sequence_name": r.sequence_name,
            "length": r.length,
            "match": r.match,
        }
        for r in sequence_resolver.resolve_aliases_in_report(path, aliases, accession)
    ]


DEFAULT_SEQUENCES_LIMIT = 50
MAX_SEQUENCES_LIMIT = 1000
MAX_SEQIDS_ANNOTATIONS = 100
MAX_SEQUENCES_QUERY = 100
MAX_SEQUENCES_INCLUDE = 20
# offset + limit: a page holds that many rows in memory while the report is streamed
MAX_SEQUENCES_WINDOW = 1000


def _roles_filter(role: str | None) -> frozenset[str] | None:
    """Comma-separated Sequence-Roles (case-insensitive) -> filter, None meaning every role."""
    roles = frozenset(r.strip().lower() for r in (role or "").split(",") if r.strip())
    return roles or None


def _include_names(include: str | list[str] | None) -> list[str]:
    """`include` (comma-separated or list) -> distinct non-empty names, validated."""
    if include is None:
        return []
    items = include.split(",") if isinstance(include, str) else include
    names = list(dict.fromkeys(i.strip() for i in items if i and i.strip()))
    if len(names) > MAX_SEQUENCES_INCLUDE:
        raise HTTPException(
            status_code=422, detail=f"include takes at most {MAX_SEQUENCES_INCLUDE} sequence names"
        )
    if any(len(n) > MAX_SEQUENCES_QUERY for n in names):
        raise HTTPException(
            status_code=422, detail=f"include names must be at most {MAX_SEQUENCES_QUERY} characters"
        )
    return names


def _report_sequences_page(
    accession: str,
    offset: int,
    limit: int,
    role: str | None = None,
    q: str | None = None,
    include: str | list[str] | None = None,
):
    """
    (assembly, total, [AssemblyReportSequence]) of one page of the assembly's stored report.
    `include` names sequences (exact name or accession) that are appended after the page when it
    does not already hold them, so the browser can show a picked sequence next to the longest ones.
    `total` still counts the sequences matching role/q only.
    """
    from helpers import sequence_resolver

    try:
        offset, limit = int(offset), int(limit)
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="offset and limit must be integers")
    if offset < 0:
        raise HTTPException(status_code=422, detail="offset must be >= 0")
    if limit < 1 or limit > MAX_SEQUENCES_LIMIT:
        raise HTTPException(status_code=422, detail=f"limit must be between 1 and {MAX_SEQUENCES_LIMIT}")
    if offset + limit > MAX_SEQUENCES_WINDOW:
        raise HTTPException(
            status_code=422,
            detail=f"offset + limit must be at most {MAX_SEQUENCES_WINDOW}: search by name (q) to reach other sequences",
        )
    if q is not None and len(q) > MAX_SEQUENCES_QUERY:
        raise HTTPException(status_code=422, detail=f"q must be at most {MAX_SEQUENCES_QUERY} characters")
    include_names = _include_names(include)
    assembly = get_assembly(accession)
    path = seq_files.resolve_assembly_report_path(
        assembly.taxid, accession, assembly.paired_assembly_accession
    )
    if not path:
        raise HTTPException(
            status_code=409, detail=f"Assembly report for {accession} is not available yet"
        )
    try:
        total, rows = sequence_resolver.list_report_sequences_cached(
            path, offset, limit, _roles_filter(role), q
        )
        found = sequence_resolver.find_report_sequences_cached(path, include_names) if include_names else []
    except FileNotFoundError:
        # replaced or removed between path resolution and reading
        raise HTTPException(
            status_code=409, detail=f"Assembly report for {accession} is not available yet"
        )
    seqs = [seq_files.report_row_to_sequence(r) for r in rows]
    if include_names:
        have = {tuple(seq_files.sequence_identifiers(s)) for s in seqs}
        for row in found:
            extra = seq_files.report_row_to_sequence(row)
            key = tuple(seq_files.sequence_identifiers(extra))
            if key not in have:
                have.add(key)
                seqs.append(extra)
    return assembly, total, seqs


def get_report_sequences(
    accession: str,
    offset: int = 0,
    limit: int = DEFAULT_SEQUENCES_LIMIT,
    role: str | None = None,
    q: str | None = None,
    include: str | None = None,
) -> dict:
    """Page of the assembly's sequences (any role unless `role`), longest first, from the stored assembly report."""
    _, total, seqs = _report_sequences_page(accession, offset, limit, role, q, include)
    return {
        "assembly_accession": accession,
        "total": total,
        "offset": int(offset),
        "limit": int(limit),
        "results": [seq_files.browser_sequence_dict(s) for s in seqs],
    }


def _tsv_response(lines: list[str], max_age: int) -> Response:
    body = "".join(line + "\n" for line in lines if line.strip())
    return Response(
        content=body,
        media_type="text/tab-separated-values",
        headers={"Cache-Control": f"public, max-age={max_age}"},
    )


def get_report_sequences_aliases(
    accession: str,
    offset: int = 0,
    limit: int = DEFAULT_SEQUENCES_LIMIT,
    role: str | None = None,
    q: str | None = None,
    include: str | None = None,
) -> Response:
    """The same page as a JBrowse RefNameAliasAdapter TSV (refName first, then its aliases)."""
    _, _, seqs = _report_sequences_page(accession, offset, limit, role, q, include)
    return _tsv_response([seq_files.build_alias_line(s) for s in seqs], 86400)


SEQIDS_STATUS_OK = "ok"
SEQIDS_STATUS_NOT_FOUND = "not_found"
SEQIDS_STATUS_OTHER_ASSEMBLY = "other_assembly"
SEQIDS_STATUS_NO_CONTIGS = "no_contigs"


def _annotation_seqid_source(annotation):
    """(path, kind) of the file listing the annotation's seqids, or None. kind: 'contigs' | 'gff'."""
    from helpers import file as file_helper

    info = annotation.indexed_file_info
    if not info or not info.bgzipped_path:
        return None
    rel = info.bgzipped_path.lstrip("/")
    if seq_files.contigs_file_exists(rel):
        return seq_files.contigs_path_for_bgzipped(rel), "contigs"
    try:
        gff = file_helper.get_annotation_file_path(annotation)
    except ValueError:
        return None
    return (gff, "gff") if os.path.isfile(gff) else None


def _iter_seqids(path: str, kind: str):
    from helpers import pysam_helper

    if kind == "contigs":
        with open(path, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                name = line.rstrip("\n\r")
                if name:
                    yield name
    else:
        yield from pysam_helper.stream_contigs_names(path)


@lru_cache(maxsize=512)
def _match_seqids_cached(path: str, kind: str, mtime_ns: int, size: int, identifiers_key: tuple):
    """Memoised per (file version, displayed sequences): contigs files only change on re-import."""
    from helpers import sequence_resolver

    matched = sequence_resolver.match_seqids(
        _iter_seqids(path, kind), [list(i) for i in identifiers_key]
    )
    return tuple(tuple(m) for m in matched)


def _match_with_cache(path: str, kind: str, identifiers_key: tuple):
    st = os.stat(path)
    return _match_seqids_cached(path, kind, st.st_mtime_ns, st.st_size, identifiers_key)


def get_sequences_seqids(
    accession: str,
    annotation_ids: list[str],
    offset: int = 0,
    limit: int = DEFAULT_SEQUENCES_LIMIT,
    role: str | None = None,
    as_tsv: bool = False,
    q: str | None = None,
    include: str | None = None,
):
    """
    For the displayed page of the assembly's sequences, the seqid each annotation's GFF uses for
    each of them. Only the displayed sequences are matched, so cost follows the page size.
    JSON by default; as_tsv returns the alias file (refName, its aliases, then the GFF seqids).
    """
    ids = list(dict.fromkeys(a.strip() for a in annotation_ids if a and a.strip()))
    if len(ids) > MAX_SEQIDS_ANNOTATIONS:
        raise HTTPException(
            status_code=422,
            detail=f"Too many annotations ({len(ids)}), maximum is {MAX_SEQIDS_ANNOTATIONS}",
        )
    assembly, total, seqs = _report_sequences_page(accession, offset, limit, role, q, include)
    allowed = {accession, assembly.paired_assembly_accession} - {None}

    found = {
        a.annotation_id: a
        for a in GenomeAnnotation.objects(annotation_id__in=ids).only(
            "annotation_id", "assembly_accession", "indexed_file_info"
        )
    }
    identifiers_key = tuple(tuple(seq_files.sequence_identifiers(s)) for s in seqs)

    statuses: dict[str, str] = {}
    per_sequence: list[dict[str, list[dict]]] = [{} for _ in seqs]
    for ann_id in ids:
        annotation = found.get(ann_id)
        if annotation is None:
            statuses[ann_id] = SEQIDS_STATUS_NOT_FOUND
            continue
        if annotation.assembly_accession not in allowed:
            statuses[ann_id] = SEQIDS_STATUS_OTHER_ASSEMBLY
            continue
        source = _annotation_seqid_source(annotation)
        if source is None:
            statuses[ann_id] = SEQIDS_STATUS_NO_CONTIGS
            continue
        path, kind = source
        try:
            matched = _match_with_cache(path, kind, identifiers_key)
        except OSError:
            statuses[ann_id] = SEQIDS_STATUS_NO_CONTIGS
            continue
        statuses[ann_id] = SEQIDS_STATUS_OK
        for slot, pairs in zip(per_sequence, matched):
            if pairs:
                slot[ann_id] = [{"seqid": sid, "match": how} for sid, how in pairs]

    if as_tsv:
        lines = []
        for seq, slot in zip(seqs, per_sequence):
            names = seq_files.ordered_report_alias_names(seq)
            extra = [m["seqid"] for ms in slot.values() for m in ms]
            lines.append("\t".join(dict.fromkeys(names + extra)) if names else "")
        return _tsv_response(lines, 3600)

    return {
        "assembly_accession": accession,
        "total": total,
        "offset": int(offset),
        "limit": int(limit),
        "annotations": statuses,
        "results": [
            {
                "ref_name": seq_files.browser_sequence_dict(seq)["ref_name"],
                "sequence_name": seq.sequence_name,
                "length": seq.sequence_length,
                "seqids": slot,
            }
            for seq, slot in zip(seqs, per_sequence)
        ],
    }
