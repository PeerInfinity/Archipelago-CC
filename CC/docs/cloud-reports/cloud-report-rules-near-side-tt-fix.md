# Cloud report: `rules-near-side-tt-fix`

Both red rows are test-side: they are fixed and both whole batches are green at the tip.
**Last code commit (the one to land): `3e37e7b036d2e0be5172a24cda02b6dfe255976f`.**

| Row | Cause | Fix | Base `ec90502e` | Tip `3e37e7b0` |
|---|---|---|---|---|
| `apworld-a-ready-made-room-that-loses-an-event-warns` (batch `apworld`) | No rule asks for `L101 flag 0` since slice rules-near-side-fixes made its two stairs free | The row uses L112's rock lock, `L112 flag 1: rocklock@112,16 cleared`; the asking rules and their regions are read from the document | Row alone: FAILED, 4 conditions | Row alone: PASSED. Batch: **149/149**, no red |
| `seedling-js-runtime-checkpoint-deep-resume` (batch `seedling-js`) | (a) the mount key moved; (b) the record predates credits, and `TiedCheckedSet` now checks one with its event | (a) `mountKeySha256` re-taken; (b) the row expects the record's checks plus the credits the rules' `credit_of` ties to them | Row alone: FAILED, 2 conditions | Row alone: PASSED. Batch: **52/52**, no red |

The conditions that failed at the base are exactly the ones the brief lists. The batches were run at the base only as these
two single rows, not whole.

**Did the resume need a change? No.** At the base, with nothing edited, it already answered `ok: true`, took all six steps
and matched the staging digest (`00d761d3f006ad1c5e48ce1960c1`). No production code, rule, preset, atlas or table changed.

## Row 1: the lost event

- Two rules ask for the L112 event, both exits of `level_113`: `level_113 -> level_112__r0c7` and
  `level_113 -> level_112__r0c7 #2`. L112 works in the browser row, so no other event was needed.
- `rulesAskingFor` (new, in the test file) finds the exits and locations whose rule names the event, from the raw JSON. The cut
  document now holds the level, its exits' targets, every region that asks, and those exits' targets. The `asker` and `asking`
  literals are gone.
- New checks: the cut document keeps every rule that asks, and a rule of another region asks exactly where a warning is due.
- The L19 row (`apworld-a-ready-made-room-whose-rule-goes-too-does-not-warn`) shares the helper. It passes alone and in the batch.
- The row's title and docblock, and its comment in `playwright_tests_config-substrates.json`, now say L112.

## Row 2: the deep checkpoint

- **⚠ The brief's reason for the moved mount key is not the measured one.** The rooms of the seed-1 `seedling_playthrough` preset
  did not change: its `preset_sidecars` are equal at `1884098a3f` and `ec90502e`. Only the key's `placement` part moved, by two new
  credit locations: `L60 flag 0: lock@128,80 cleared (from level_60__r5c9)` and
  `L101 flag 0: lightpole@144,64 cleared (from level_101__r4c9)`.
- `seedlingMountKey`, run in node over each commit's preset, gives the old value at `1884098a3f` (`c64aabe7…`) and the new one at
  `ec90502e` (`eda79f69…`). The page agrees with the new one. The reason stands in the fixture's `_comment`.
- `level_69` and all 64 checked names are still in the preset. The captured `ap.checked` is untouched.
- One credit is tied to the record's checks: L60's. The row reads it from the raw rules, not through `creditTies.js`, so it checks
  the tie independently.

## Gates

| Gate | Result |
|---|---|
| `npm test -- --mode=test-substrates --batch=apworld` at the tip | `[PROGRESS 149/149]`, exit 0 |
| `npm test -- --mode=test-substrates --batch=seedling-js` at the tip | `[PROGRESS 52/52]`, exit 0 |
| `node --check`, both touched JS files | OK |
| Bounded vitest: `lostEvents`, the four `seedlingCheckpoint*` files, `flashPanelSameWiringRemount`, `creditTies`, the plans-path guard | 8 files, 197 tests, all pass |
| CI `unittests` at the tip, run 50923069547 | success |
| CI `JavaScript Unit Tests` at the tip, run 50923069384 | success: suite 38934 passed, 7 skipped, 0 failed; slow battery 871 passed, 0 failed |
| CI `test-templates.yml` | **NOT RUN**: this session may not dispatch it; the planner does |

Both batch results are stamped `head 3e37e7b0`, clean tree, `treeMoved: false`. The train tier was skipped in run 50923069384, as on
every slice push. No vitest file reads the checkpoint fixture; the deep-resume row is its only reader.

## Setup

- Base: `origin/rules-near-side-fixes-land` = `ec90502e15d0484e1856adf8a32e54c624a48e93`; `origin/main` =
  `1884098a3fc98d353362a1832a2e7891b3aed6be`. Main was not merged.
- Bootstrap `--seedling`: READY. WASM_PAGE `seedling_bot_ap_p4h/game.html`, wasm submodule at `51e1e57a0e`. No submodule pointer moved.
- The personal-info override was not used.
