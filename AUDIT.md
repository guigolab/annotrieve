# Audit: `server/jobs/import_annotations.py` flow

Scope: static read of `import_annotations.py`, `services/annotation.py`, `services/feature_stats.py`, `services/feature_summary.py`, `helpers/file.py` (full); `services/taxonomy.py`, `services/assembly.py`, `services/stats.py`, `write_contigs_from_tabix` (partial). NCBI/ENA clients not reviewed. Nothing was run; findings are from reading the code only.

## High severity

1. **Source-metadata reconcile never updates stored md5/dates → reprocessing every run.**
   `update_annotation_source_metadata` (`server/jobs/services/annotation.py:105`) returns early when the URL is unchanged, and never writes the new `source_file_info.uncompressed_md5` / `last_modified` (also not in the URL-changed case). The filter (`annotation.py:320`) then never matches, so the file is re-downloaded, re-sorted and re-bgzipped on every run. Same for identical sorted content appearing under a different assembly / source database: no document is created and no error is recorded.

2. **Duplicate-content branch leaks files and rewrites live files in place.**
   The comment at `import_annotations.py:150` claims the output path equals the existing document's path. That only holds if the *source* md5 is identical: the path uses `annotation_to_process.md5_checksum` (`annotation.py:356`), not the content md5.
   - Different source md5 or assembly → new `.gff.gz` + `.csi` written to a new path and never deleted (orphans every run).
   - Same path → bgzip truncates and rewrites a file nginx/tabix may be reading.
   - On failure the file is only protected from deletion, not from corruption (no temp file + atomic rename).

3. **Truncated/corrupt download can be saved as valid.**
   Pipeline at `annotation.py:376` has no `set -o pipefail`; exit code is bgzip's. A failing `zcat`/`sort` (corrupt gz, disk full) still returns 0. TSV `md5_checksum` is never verified against the downloaded data. Result: truncated GFF with a valid-looking content md5.

4. **`clean_up_annotations_with_errors` erases errors for failed updates.**
   (`annotation.py:735`) deletes any `AnnotationError` whose URL has a live annotation. If URL A has an old version and the new version fails, the error just recorded is wiped at the end of the same job; the failure is retried silently each run and never surfaces. Also one delete query per document, loads full documents, and is redundant with `save_annotations`, which already clears errors on success.

5. **BioProject insert failure aborts the job and strands new assemblies.**
   `assembly.py:183` does `raise e` after assemblies are already inserted. `new_saved_assemblies` is lost, so `sync_new_assemblies_from_summary` never runs; on the next run they count as "existing" and keep their placeholder `download_url` permanently.

6. **No isolation of setup code from failures.**
   `init_annotation_file_paths` / `create_dir_path` run outside the `try` (`import_annotations.py:120`). `rmtree` in `finally` has no `ignore_errors`; if it raises, the batch's `processed_annotations` are lost (files on disk, no DB rows). `LOCAL_ANNOTATIONS_DIR` is never validated; if unset, paths like `"None/..."` get created in the CWD.

## Medium severity

7. **`DEV` truthiness and sampling.** Any non-empty string (`DEV=0`, `DEV=false`) enables dev mode (`import_annotations.py:27`). `random.sample(new_annotations, 200)` raises `ValueError` when fewer than 200 items remain.

8. **No lock; temp names collide.** Overlapping runs (beat + manual) share `/tmp/<md5>`, `taxons_{idx}_{len}.xml.gz`, and output paths; one run's `rmtree` / empty-parent cleanup can delete another's files. `assemblies_*.txt` are never removed. After an OOM-kill the `finally` doesn't run, leaving multi-GB temp dirs in `/tmp` with no sweeper.

9. **No timeouts.** `requests.get` in `fetch_from_url` and `download_gff_file` has none; neither do the `Popen` calls. One stalled connection or hung `sort` blocks the worker forever.

10. **md5 via process substitution is a likely race; sort not locale-pinned.** `tee >(md5sum …)` isn't reliably waited on by bash → intermittent "MD5 file not created" / "Empty MD5" (not reproduced). `sort` runs without `LC_ALL=C` under `bash -lc` (sources login profile), so locale can change sort order and therefore the content md5 / `annotation_id` across machines. `##FASTA` sections in GFF3 would be sorted in as data lines.

11. **Silent drops at lineage/assembly stages.** Annotations filtered at `import_annotations.py:66` and `:79` get no `AnnotationError`; they are re-queried against ENA/NCBI every run. Later-stage failures are recorded.

12. **No in-run dedup despite the comment at line 38.** Same URL in two TSVs, or two rows with the same md5, are both processed; `save_annotations` for the second deletes the first and its files — if both share a path, the new document points at deleted files. `existing_annotation_md5s` is never updated during the run, so two same-content items are both processed and the duplicate branch never fires for the second.

13. **`save_annotations` deletes before insert and swallows failures.** If batch and single insert both fail, the old document and its files are gone, new files are removed, and the failure is only printed (no `AnnotationError`). Individual-failure cleanup doesn't remove `.contigs.txt`. Same gap at `import_annotations.py:167` when stats fail after `write_contigs_from_tabix` → orphaned contigs file.

14. **"Corrupted annotations" cleanup is a global delete** (`import_annotations.py:100`). The pipeline already rejects empty summaries, so it's dead code for new items; for old documents it deletes anything matching three empty lists, unrelated to this run.

15. **md5 skip filter mixes URLs and md5s** (`annotation.py:324`). `url__in` and `md5__in` are independent set checks, so an item can be skipped because *another* URL in the list has that md5. `$in` arrays grow with TSV size → 16 MB command limit risk.

16. **Possible silent loss from MongoDB key rules (unverified).** `root_type_counts`, `biotype_counts`, etc. are dicts keyed by feature type/biotype; a key containing `.` or starting with `$` fails validation at insert → silent loss as in #13, repeated every run.

## OOM / memory risks

(Relevant to the 2 GB budget; see memory note `feedback_memory-budget-2gb`.)

- **`feature_stats` buffering** (`feature_stats.py:371`): `seqid_lines` flushes only when the seqid changes after 200k lines. Genomes with a few giant chromosomes (wheat, salamander, lungfish) buffer millions of Python strings for one seqid → potentially multiple GB. Each line is also parsed three times (steps 1–3).
- **`update_taxon_gene_and_transcript_stats`** (`stats.py:211`): `$unwind` on `taxon_lineage` multiplies each annotation by ~30 ancestors, each copy carrying the full `transcript_type_stats` payload; Python lists of per-annotation counts then grow to tens of millions of ints. Aggregate server-side with `$group`, or unwind in Python from one document per annotation and project only the counts.
- **GNU `sort`** sizes its buffer from host RAM, not the cgroup limit → OOM-kill risk in containers. Add `-S 512M -T <dir> --parallel=1`.
- **`/tmp` may be tmpfs**, so multi-GB downloads and sort spill count as RAM.
- **Lazy mongoengine querysets cache full documents**: `remove_files_from_annotations`, `delete_annotations`, `clean_up_annotations_with_errors` iterate whole documents including stats → use `.only(...)` and `.no_cache()`. `existing_annotation_md5s` and `valid_accessions` are lazy querysets used for `in` checks → materialize as `set`. `filter_annotations_dict_by_field` uses a list (O(N×M)).
- Smaller: unbounded `stderr=PIPE` buffering; unbounded `attribute_keys` set; `update_taxon_gene_and_transcript_stats` does a `modify` on every `TaxonNode` each run.

## Inconsistencies / minor

- `init_annotation_file_paths` is annotated as returning 3 values and returns 2.
- Two different `uncompressed_md5` fields: `SourceFileInfo` = source md5; `IndexedFileInfo` / `annotation_id` = sorted-content md5.
- Gene biotypes are lowercased, transcript biotypes are not. `feature_summary` doesn't strip attribute-key whitespace, `feature_stats` does. The two modules use different biotype keys.
- `_extract_transcript_counts` claims to merge `lnc_RNA` and `lncRNA` but picks one via `or`; if both exist the second is ignored.
- `compute_distribution_stats` computes variance from the already-rounded mean.
- Dead branch in `feature_stats.py:217` (both arms yield `feature_type`).
- `get_last_modified_date` is annotated `-> str` but can return `None`; its `%Z` parse only accepts GMT.
- Dead/buggy helpers: `fetch_annotations`, `bgzip_gff_file` (passes literal `'>'` arg), `tabix_gff_file`, `sort_gff_file`, `get_sources_and_types`.
- Output paths use unsanitized TSV fields (`taxon_id`, `assembly_accession`, `source_database`); `../` would escape `ANNOTATIONS_PATH`. Low risk (own GitHub source) but cheap to validate.
- Early `return`s at `import_annotations.py:71` and `:82` skip stats refresh and taxonomy export even after new organisms/taxons were saved.
- `print` instead of `logging`; no Celery time limits.

## Suggested fix order

1. Fix the `update_annotation_source_metadata` early return (#1) and clean up leaked files (#2).
2. Add `pipefail`, `LC_ALL=C` and a source-md5 check to the pipeline (#3, #10).
3. Write to temp paths and rename into place; wrap per-item setup in the `try`; `rmtree(ignore_errors=True)` (#2, #6).
4. Add timeouts, a task lock and a temp sweeper (#8, #9).
5. Rework the stats aggregation and `feature_stats` buffering (OOM section).
