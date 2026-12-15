# One lab rules.json alone: the Region Map and the Region Graph map look (SC2)

SC2 (`lab-seedling-map-self-contained`): on an atlas-cache miss, `procgenCore/atlasCache.js` `hookCtxFor` serves the
atlas the rules carry (`region_atlas[p].atlas_document`, written by the Seedling lab since SC1) through
`carriedAtlasOf`. The cache still wins, and the fallback never writes the cache.

The world: the in-app rows' lab compile (`buildWatchSet`: the vanilla 116 rooms + the vanilla overlay), loaded as
ONE rules.json through the Presets panel's file door, with no bundle and an empty atlas cache. Made with
`node scripts/dev/shot-lab-rules-alone-maps.mjs --port=<p> --out=CC/docs/region-map/lab-rules-alone-shots --tag=<tag>`.
"before" = the same script with `atlasCache.js` at main `7c16fda5da` (no fallback).

| | Region Map | Region Graph map look (merged) |
|---|---|---|
| before | 115 cells, 0 sized — `before-region-map.png` | 115 cells, 0 sized — `before-region-graph-map-look.png` |
| after | 115 cells, 115 sized, atlas cache 0, `atlasFallbackWhy` = `embedded` — `after-region-map.png` | 115 cells, 115 sized — `after-region-graph-map-look.png` |

The counts are in `before.json` and `after.json`.
