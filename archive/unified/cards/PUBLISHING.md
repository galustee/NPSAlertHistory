# Publishing the archive dataset (not done yet)

Nothing here has been published.

**What goes in the release:** only the web archives (Wayback Machine and End of
Term), under CC BY-NC 4.0. Arquivo.pt and the Parks Alerts bot posts stay out
of every public release. The Landlog website may use all sources. Keep this
release **separate** from the polled dataset, with its own slug, its own repo
and never the same files.

| File | Platform | Role |
| --- | --- | --- |
| `README.md` | Hugging Face | Dataset card: YAML metadata header (licence, tags, size, one config per table) plus the full write-up. Also the single source of the prose for every other platform. |
| `dataset-metadata.json` | Kaggle | Title, subtitle, licence, keywords, sources and per-file column schemas. Its `description` is README.md's body. Regenerate it with `build_cards.py` instead of editing it by hand. |
| `build_cards.py` | Kaggle | `python -I archive/unified/cards/build_cards.py --summary <release-out>/summary.json` rewrites `dataset-metadata.json` with the latest row counts. |
| `LICENSE.md` | All | CC BY-NC 4.0 notice plus source attribution lines. |
| `CITATION.cff` | GitHub, Zenodo | Citation metadata. GitHub shows a "Cite this" button from it. |
| `.zenodo.json` | Zenodo | Metadata for a Zenodo record, which gives the dataset a permanent DOI. |

## Building the release

From the repo root (stdlib only, about 40 seconds):

```
python -I archive/unified/build.py \
  --wayback archive/harvest-out/dataset \
  --eot archive/unified/inputs/eot \
  --out archive/release-out/unified-out
```

Leave out `--arquivo` and `--bots`. The build of 2026-12-19 is at
`archive/release-out/` in the unified worktree on A's PC. The numbers in
README.md come from that build and from its `completeness.json`. To rerun
completeness, pass an empty `archive_bot_posts.jsonl.gz`, because the script
expects that file to exist.

## Recommended platforms

1. **Hugging Face** (a `datasets` repo). It reads `.jsonl.gz` directly, shows a
   viewer for each table, and builds a Croissant (ML metadata) record
   automatically.
2. **Kaggle.** It has the biggest audience for tabular data and notebooks. Its
   previewer handles CSV best, so consider adding CSV or Parquet copies of the
   smaller tables. Kaggle also builds Croissant automatically.
3. **Zenodo.** It gives each version a DOI that researchers can cite. Upload a
   dated build as a zip with `README.md`, `LICENSE.md` and `CITATION.cff`, then
   add the DOI to `CITATION.cff` and to the README citation.

## Before release

- [ ] Set the Kaggle slug (`KAGGLE_USERNAME/...`) and the Hugging Face repo id.
- [ ] Hugging Face: put the six `.jsonl.gz` files under `data/` (the paths in
      the YAML `configs`), plus `summary.json` and `LICENSE.md`.
- [ ] Kaggle: put the files and `dataset-metadata.json` in one folder. It is
      set to `isPrivate: true`, so the first upload can be checked before it
      goes public.
- [ ] Don't use the NPS Arrowhead logo in any cover image or thumbnail.
- [ ] Optional cover image: `dataset-cover-image.png` next to
      `dataset-metadata.json` (Kaggle), or an image in the README.
