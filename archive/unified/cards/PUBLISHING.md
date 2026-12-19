# Publishing the archive dataset (not done yet)

Nothing here has been published. These files are ready for when the licence is
settled (see `LICENSE.md`). Keep this release **separate** from the polled
Kaggle dataset: own slug, own repo, never the same files.

| File | Platform | Role |
| --- | --- | --- |
| `README.md` | Hugging Face | Dataset card: YAML metadata header (licence, tags, size, one config per table) plus the full write-up. Also the one source of the prose for every other platform. |
| `dataset-metadata.json` | Kaggle | Title, subtitle, licence, keywords, sources, per-file column schemas. `description` is README.md's body. Regenerate with `build_cards.py`, never edit by hand. |
| `build_cards.py` | Kaggle | `python -I archive/unified/cards/build_cards.py --summary <unified-out>/summary.json` rewrites `dataset-metadata.json` with the latest row counts. |
| `CITATION.cff` | GitHub, Zenodo | Citation metadata; GitHub shows a "Cite this" button from it. |
| `.zenodo.json` | Zenodo | Metadata for a Zenodo record, which gives the dataset a permanent DOI. |
| `LICENSE.md` | All | Placeholder that says the licence is unresolved. Replace with the chosen licence. |

## Recommended platforms

1. **Hugging Face** (`datasets` repo). Reads `.jsonl.gz` directly, shows a viewer
   per table, and builds a Croissant (ML metadata) record automatically.
2. **Kaggle.** Biggest audience for tabular data and notebooks. Its previewer
   handles CSV best, so consider adding CSV or Parquet copies of the smaller
   tables (everything except `archive_captures` and `archive_sightings`).
   Kaggle also builds Croissant automatically.
3. **Zenodo** (recommended addition). Gives a DOI, so researchers can cite a
   fixed version, and is the norm for web-archive research data. Upload a dated
   build as a zip with `README.md`, `LICENSE.md` and `CITATION.cff`; add the DOI
   to `CITATION.cff` and the README citation afterwards.

Optional: list the release on [data.world](https://data.world) or in the
[Awesome Public Datasets](https://github.com/awesomedata/awesome-public-datasets)
list once it is live.

## Before release

- [ ] Settle the licence (Arquivo.pt terms; bot operator's permission, or ship
      without `archive_bot_posts` and the bot-only alerts). Then update
      `license` in README.md YAML, `licenses` in `build_cards.py`, `LICENSE.md`,
      `CITATION.cff` and `.zenodo.json`.
- [ ] Rebuild with the final `build.py` and update the numbers in README.md
      (they come from `summary.json` and `completeness.json` of the build of
      2026-12-19 05:10 UTC), then rerun `build_cards.py`.
- [ ] Set the Kaggle slug (`KAGGLE_USERNAME/...`) and Hugging Face repo id.
- [ ] Hugging Face: put the seven `.jsonl.gz` files under `data/` (the paths in
      the YAML `configs`), plus `summary.json`.
- [ ] Kaggle: put the files and `dataset-metadata.json` in one folder; it is set
      `isPrivate: true` so the first upload can be checked before it goes public.
- [ ] Optional cover image: `dataset-cover-image.png` next to
      `dataset-metadata.json` (Kaggle), or an image in the README.
