from fastapi import APIRouter, Depends, Body, Query
from typing import Optional, Dict, Any
from services import assemblies_service
from helpers import parameters as params_helper

router = APIRouter()

@router.get("/assemblies")
@router.post("/assemblies")
async def get_assemblies(
    commons: Dict[str, Any] = Depends(params_helper.common_params),
    payload: Optional[Dict[str, Any]] = Body(None),
    report_status: Optional[str] = Query(
        None,
        description="Filter by report sync: pending, ok (chromosomes.json on disk), or failed",
    ),
    report_incomplete: Optional[bool] = Query(
        None,
        description="When true, chromosome-level assemblies missing chromosomes.json or with fetch failed; when false, complete or non-chromosome-level",
    ),
):
    params = params_helper.handle_request_params(commons, payload)
    if report_status is not None:
        params["report_status"] = report_status
    if report_incomplete is not None:
        params["report_incomplete"] = report_incomplete
    return assemblies_service.get_assemblies(**params)


@router.get("/assemblies/frequencies/{field}")
@router.post("/assemblies/frequencies/{field}")
async def get_assemblies_frequencies(field: str, commons: Dict[str, Any] = Depends(params_helper.common_params), payload: Optional[Dict[str, Any]] = Body(None)):
    params = params_helper.handle_request_params(commons, payload)
    return assemblies_service.get_assemblies(**params, field=field, response_type='frequencies')

@router.get("/assemblies/{assembly_accession}/sequences/resolve")
@router.post("/assemblies/{assembly_accession}/sequences/resolve")
async def resolve_sequence_aliases(
    assembly_accession: str,
    aliases: Optional[str] = Query(None, description="Comma-separated aliases (GET), max 1000"),
    payload: Optional[Dict[str, Any]] = Body(None),
):
    """
    Resolve sequence aliases (names, GenBank/RefSeq accessions, UCSC names) to the INSDC accession
    of the assembly: RefSeq for GCF_ assemblies, GenBank for GCA_ ones.
    """
    items: list = []
    if aliases:
        items.extend(aliases.split(","))
    body_aliases = (payload or {}).get("aliases")
    if isinstance(body_aliases, str):
        items.extend(body_aliases.split(","))
    elif isinstance(body_aliases, list):
        items.extend(body_aliases)
    return {
        "assembly_accession": assembly_accession,
        "results": assemblies_service.resolve_sequence_aliases(assembly_accession, items),
    }


@router.get("/assemblies/{assembly_accession}/sequences")
def get_assembly_sequences(
    assembly_accession: str,
    offset: int = Query(0, ge=0, lt=assemblies_service.MAX_SEQUENCES_WINDOW),
    limit: int = Query(assemblies_service.DEFAULT_SEQUENCES_LIMIT, ge=1, le=assemblies_service.MAX_SEQUENCES_LIMIT),
    role: Optional[str] = Query(None, description="Comma-separated Sequence-Roles to keep, e.g. assembled-molecule"),
    q: Optional[str] = Query(None, max_length=assemblies_service.MAX_SEQUENCES_QUERY, description="Keep only sequences whose name or accession contains this text (case-insensitive)"),
    include: Optional[str] = Query(None, description="Comma-separated sequence names or accessions (max 20) appended to the page when it does not hold them"),
):
    """
    Sequences of the assembly (chromosomes, scaffolds, contigs...), longest first, read from the
    stored assembly report. Fallback for assemblies without chromosomes.json.
    Plain `def` on purpose (also below): the report is streamed synchronously, so FastAPI runs
    these in its threadpool instead of blocking the event loop.
    """
    return assemblies_service.get_report_sequences(assembly_accession, offset, limit, role, q, include)


@router.get("/assemblies/{assembly_accession}/sequences/aliases")
def get_assembly_sequences_aliases(
    assembly_accession: str,
    offset: int = Query(0, ge=0, lt=assemblies_service.MAX_SEQUENCES_WINDOW),
    limit: int = Query(assemblies_service.DEFAULT_SEQUENCES_LIMIT, ge=1, le=assemblies_service.MAX_SEQUENCES_LIMIT),
    role: Optional[str] = Query(None, description="Comma-separated Sequence-Roles to keep"),
    q: Optional[str] = Query(None, max_length=assemblies_service.MAX_SEQUENCES_QUERY, description="Keep only sequences whose name or accession contains this text (case-insensitive)"),
    include: Optional[str] = Query(None, description="Comma-separated sequence names or accessions (max 20) appended to the page when it does not hold them"),
):
    """Alias TSV (JBrowse RefNameAliasAdapter) for the same page of sequences."""
    return assemblies_service.get_report_sequences_aliases(assembly_accession, offset, limit, role, q, include)


@router.get("/assemblies/{assembly_accession}/sequences/seqids")
def get_assembly_sequences_seqids(
    assembly_accession: str,
    annotation_ids: str = Query(..., description="Comma-separated annotation ids (md5), max 100"),
    offset: int = Query(0, ge=0, lt=assemblies_service.MAX_SEQUENCES_WINDOW),
    limit: int = Query(assemblies_service.DEFAULT_SEQUENCES_LIMIT, ge=1, le=assemblies_service.MAX_SEQUENCES_LIMIT),
    role: Optional[str] = Query(None, description="Comma-separated Sequence-Roles to keep"),
    q: Optional[str] = Query(None, max_length=assemblies_service.MAX_SEQUENCES_QUERY, description="Keep only sequences whose name or accession contains this text (case-insensitive)"),
    include: Optional[str] = Query(None, description="Comma-separated sequence names or accessions (max 20) appended to the page when it does not hold them"),
    format: str = Query("json", pattern="^(json|tsv)$"),
):
    """
    For the displayed page of sequences (same offset/limit/role as /sequences), the seqid each
    annotation's GFF uses for each sequence. Only the displayed sequences are resolved, so the
    cost follows the page size, not the number of sequences or contigs. format=tsv returns the
    alias file for the genome browser: refName, its aliases, then the GFF seqids.
    """
    return assemblies_service.get_sequences_seqids(
        assembly_accession,
        annotation_ids.split(","),
        offset,
        limit,
        role,
        as_tsv=(format == "tsv"),
        q=q,
        include=include,
    )


@router.get("/assemblies/{assembly_accession}")
async def get_assembly(assembly_accession: str):
    return assemblies_service.get_assembly(assembly_accession).to_mongo().to_dict()

@router.get("/assemblies/{assembly_accession}/chr-aliases")
@router.get("/assemblies/{assembly_accession}/chr_aliases")  # Deprecated: use .../chr-aliases instead.
async def get_chr_aliases(assembly_accession: str):
    return assemblies_service.get_chr_aliases_file(assembly_accession)

@router.get("/assemblies/{assembly_accession}/assembled-molecules")
@router.get("/assemblies/{assembly_accession}/assembled_molecules")  # Deprecated: use .../assembled-molecules instead.
async def get_assembled_molecules(
    assembly_accession: str,
    offset: int = Query(
        0,
        deprecated=True,
        description="Deprecated; ignored. Kept for backward compatibility.",
    ),
    limit: int = Query(
        20,
        deprecated=True,
        description="Deprecated; ignored. Kept for backward compatibility.",
    ),
):
    return assemblies_service.get_chromosomes_file(assembly_accession)

@router.get("/assemblies/{assembly_accession}/paired") 
async def get_paired_assembly(assembly_accession: str):
    return assemblies_service.get_paired_assembly(assembly_accession).to_mongo().to_dict()
