# rules-checker-leftovers — evidence

These files back `CC/docs/cloud-reports/cloud-report-rules-checker-leftovers.md`. Everything was measured at
`origin/main` 1d342997d8 in a cloud container, with node only (no wasm and no game tape).

| Path | What it is |
|------|------------|
| `off/certify-vanilla.log`, `off/certify-er.log` | `probe-seedling-whole-game-certify.mjs --arms=new [--source=er]`, setting OFF (the default). Both 1 / 14 / 0; the ER arm PASSes against its pin. |
| `off/whole-game-certify*.json` | The probe's full per-arm output (every problem, accepted entry, skipped row and line). |
| `on/certify-vanilla.log`, `on/certify-er.log`, `on/whole-game-certify*.json` | The same probe with `SEEDLING_RULE_K_DSTAR=on`, after the nightly job's ON regen (`regen-seedling.mjs --write --rule-k-dstar --only=rules,partition,maze,er`) in a throwaway detached worktree, never committed. Both 1 / 20 / 0; the ER arm PASSes against its `.rule-k-dstar-on.json` pin. |
| `off/rowpoints-vanilla.txt` | `tools/rowpoints.mjs` over L39, L57, L63 and L82: every row with a verdict other than "agrees", its derived and AP rules, its counts, and every mismatching point with EVERY excuse that would cover it. |
| `on/rowpoints-vanilla-L72-L75.txt` | The same for the six ON-only rows. |
| `maps/*.txt` | `tools/mapprint.mjs`: the maze world of each leftover level (tiles, gates, obstacles, exits, items, game landings). |
| `tools/l63foothold.mjs` + its output in the report | Q3: replays the problem row's witnesses and floods the real `step` from their end states. |
| `plants/p*.json`, `plants/out/*.txt` | Q4: each file plants one wrong AP rule into a scratch copy of the compiled rules document (never written back). `out/p0-baseline.txt` is the unplanted run over the same 13 levels. |

The compiled whole-game rules documents (`whole-game-rules*.json`, 2.2 MB each) are not committed: the probe rebuilds
them byte for byte from the tree. To redo a tool run, run the probe first, then point `--rules=` at its output.

`tools/rowpoints.mjs` writes an instrumented copy of the certifier next to the original, named `*.oldframing.tmp.js`
(which `.gitignore` covers, the same trick the probe's old arm uses), and deletes it in `finally`. The certifier on the
tree is not changed.
