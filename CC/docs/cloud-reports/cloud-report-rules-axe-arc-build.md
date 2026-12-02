# Cloud report — `rules-axe-arc-build`: the producer prices a SpinningAxe crossing by its spin direction

Slice `rules-axe-arc-build` (WIRED). Planner: `seedling-rules-planning-13`. Base `origin/main`
**cbdfa4f99fa39c56651b1316c7599f0bff1f5e6e**. Branch `claude/spinningaxe-spin-direction-pricing-v3jr6f`.
Scout: `rules-axe-arc-scout` (`origin/claude/spinningaxe-exit-blocking-rules-llai6f` @abf5659296), whose §3 rule this wires.
Evidence: `CC/docs/cloud-reports/rules-axe-arc-build-evidence/`.

## Answer table

| # | question | answer | evidence |
|---|---|---|---|
| 1 | L75 south → north | **`Dark Suit & W`** (was `W` through the arc); north → south stays **`W`** | AP_1 rows below; certificate: 0/60 hitless × 2 corridors walking, 0 at dash chains 8/12/20 (`producer-census.log`). **GAME NO**: the scout's tapes `axe-l75-3_11-to-3_8-s{0,15,30,45}-c0-no`, `-s0-c1-no`, `…-e12-c0-dash-no` (first hits t63/68/74/75/20; dash t57/66/69/73, the model's own tick). Reverse **GAME YES**: `axe-l75-3_7-to-5_11-s19-c0-yes`, 0 hits, 125 t |
| 2 | L61 `r6c12/r5c10 -> r0c7` | **Progressive Sword** (the dash; spelled `(Progressive Sword \| (Ghost Sword Fusion & Ghost Spear & Progressive Sword))`, which the second arm absorbs); `r0c7 -> r6c12/r5c10` stays **True** | certificate: walk 0/51, dash chain 8 hitless (stall 12 first; 13/51 exhaustively). **GAME NO walking / GAME YES dashing**: scout tapes `axe-l61-13_6-to-8_6-s{0,12,25,38}-c0-no` (first hits t40/44/46/86) and `axe-l61-13_6-to-8_6-s38-e8-c0-dash-yes` (0 hits, 79 t). East **GAME YES**: `axe-l61-7_6-to-12_6-s13-c0-yes`, 0 hits, 81 t |
| 3 | L71 `r6c16 -> r0c6` | **`Dark Suit \| Progressive Sword`** (+ the absorbed fusion arm); `r0c6 -> r6c16` stays **True** | certificate: 0/51 × 4 corridors walking; dash chain 8 hitless on corridor 0 (10/51). **GAME NO walking / GAME YES dashing**: scout `axe-l71-18_7-to-17_11-s{0,12,25,38}-c0-no`, `-c1-no`, `axe-l71-18_7-to-16_11-s0-c2-no` (t47/51/56/59/47/47); `axe-l71-18_7-to-17_11-s0-e8-c0-dash-yes` (0 hits, 33 t). Into the pocket **GAME YES**: `axe-l71-18_11-to-18_8-s27-c0-yes`, 0 hits, 92 t |
| 4 | any row LOOSER? | **0 LOOSER** over all 4 presets | §3. The one rule that shrinks in print, `level_75__r3c3 -> r11c3/r11c5` `(Dark Suit & W)` → `W`, was already `W` in effect through the in-arc chain (r3c3 → r8c4 → … → r11c5, every hop `W`): equal reach |
| 5 | difference from the scout's scratch | **none in any rule row**: the 71-line AP_1 delta is byte-identical to `scratch-ap1-delta.txt` | `ap1-delta.txt`, `ap1-delta-vs-scratch.txt`. In-process differences (staging, member counts) are in §2; none moves a verdict or a gate |
| 6 | both-blocked transits | **reported, not gated**: L54 `6,27<->8,29`, L63 `6,6<->7,7` | `producer-census.log` (`reported`) |
| 7 | seed 1 | **89/89 locations, 16 spheres, no location changes sphere**. Spoiler **byte-identical** (md5 `39ca6d69…` unchanged) | §4 |
| 8 | `seedling_er` | **beatable**: 1 draw, **0 unbeatable**, 0 shuffle-refused, 0 check-rejected; **the 50 placements are byte-identical to main**; 89/89 in 16 spheres | `er-draw.txt`, `er-sweep.txt` |
| 9 | derived-rule table | rows 99 / regions 47 / excluded 6, **0 verdict moves**, every row byte-identical; `composed ≠ table` **0** (`rules --check` OK; the producer refuses on any); **0 orphans** (the producer throws on one; it did not); certifier 1/16/0 (OPEN_L63 only) | §5. ⚠ made by a LOCAL probe: the CI dispatch was refused (HTTP 403) |
| 10 | engineMd5 | **unchanged**, `6c8cd75145bdf58d2eed7d7cc9e6b512` (42 files). The closure did not move: the new module sits in the producer, outside `certifyPlaythroughMaze.js`'s closure | `seedlingDerivedRuleTable.js --print-engine-closure` |
| 11 | producer wall time | `regen-seedling --check --only=rules` **14.7 s → 25.7 s (+11.0 s)**. `make-seedling-playthrough-rules.mjs --check` 15.4 s → 26.3 s. Full `regen-seedling --write` 2 m 19 s | §6 |
| 12 | entry 38 (L63 → L61) owes the sword? | **YES, by reading**: it lands in `level_61__r6c12`, whose only free exits are back to L63 and to r5c10; out costs Progressive Sword. The walk holds it (sword sphere 0.1). UNWITNESSED whether the shipped leg after 38:2 dashed | §7 |
| 13 | other whole-game entries crossing a gated direction | **entry 39** (L75 → L74, from the L71 arrival r13c3): south → north now costs **Dark Suit & W**, and the walk has no Dark Suit until entry 40. The logic now reaches Darkshield by L71 → L72 → L73 → L74 (`level_75__r0c4` at sphere 10.1 via L74) | §7 |

`regen-seedling --check`: **10/10 OK** (`regen-check.log`). `refresh-seedling-derived-rules --check`: fresh, on count.

## 1. What was built

**`scripts/procgen/seedlingAxeArcGates.js`** (new; general code, no level literal). It holds the rule, its terms and their
citations:

- **The sweep zone Z.** Passable cells, the hub cell excluded, on which none of five entity-point samples is out of the
  blade's reach. This is `spinningAxe.axeCanReach` on `playerBoxAt`, with the blade from `SpinningAxe.as:19-20,52-58`. The hub
  sits at the tile centre (`:36`), read off the map's `spinningaxe` entities.
- **The safe components** are the passable cells outside Z under the no-lava item set. The item flags are read off
  `tapeFormat.ITEM_PROPERTIES`, and the lava flag is its `darksuit` row. **The transits** are pairs of safe components that
  touch one Z component.
- **Closure, per direction.** Corridors are found by BFS through Z and certified one at a time (Yen-style ban-sets), at most
  8 per direction, until one passes.
- **The certificate** (`walkCertificate`, the engine injected by the producer). It walks a lead-in from the nearest fully
  safe cell, holds a doorstep stall `s = 0 … 360/|rate|−1`, then follows a greedy cell-centre walk on `levelRun` with the axe
  billed. The staging is `procgenOracle.bootStaging`, with every engine item except `CERTIFICATE_WITHOUT` (Dark Suit,
  Ghost Sword), nothing cleared, and rng `{seed 1, split}`.
  - A member stops at its first hit. In the producer, a corridor stops at its first hitless member, because the verdict
    reads only whether one exists.
  - **The dash chain** (`Player.as:782-789`) is asked only of a direction that is blocked walking while its reverse passes.
    It runs at chain periods `DASH_CHAIN_PERIODS` = 8, 12, `SLASH_TIMER_MAX` (20), with the second press 2 ticks after the
    first.
- **The gates** (`axeArcGatesOf`). A blocked direction is gated only when its reverse passes. Every step u→v of its certified
  corridors gets an `enter[d]` gate, except steps a passable corridor of the same axe takes the same way. The cost is `null`,
  or `SWORD_DASH` = `hasSword | hasGhostSword` when the dash had a hitless member. Both-blocked transits go to `reported`.
- **`stampAxeArcGates`**: an `open` cell becomes `directional`, an existing `null` stays `null`, and a cost is ANDed after
  an existing one.

**`make-seedling-playthrough-rules.mjs`**: `baseGridFor = stampAxeArcGates(baseGridForUnaxed(level, o), axeArcGatesFor(level).gates)`.
- The census runs IN-PROCESS on the grid that K and T finished (`baseGridForUnaxed`'s default call). It is memoized per
  level and exported as `playthroughAxeArcCensus`.
- A re-entry throws by name. None happens.
- It is stamped on every grid variant, as the scratch did.

**Determinism:** two processes, byte-identical census (`tools/dump-producer-census.mjs`; `cmp` clean).

**Gate steps:** L61 4 (W, sword), L71 18 (S/W, sword), L75 15 (N/E/W, never). Every other axe gets none.

**Unit rows** (`seedlingAxeArcGates.test.js`, 9 rows, bounded run green). They use a fixture corridor under a hub with a stub
certificate:
- with-spin pass (nothing gated, the grid object unchanged, the dash never asked);
- against-spin gate (`enter.W = null` on directional cells, exactly the corridor's steps);
- dash cost (`enter.W = [SWORD_DASH]`);
- both-blocked (reported, not gated, the dash never asked);
- stamp composition;
- the rate sign → with/against;
- one ENGINE row on L61 axe B: west 0 walking and > 0 at chain 8, east > 0 walking.

## 2. Differences from the scout's scratch, and why

- **Rows: none.** The AP_1 delta is identical, line for line, to `scratch-ap1-delta.txt` (the scratch ran on base 231ac906;
  main moved to cbdfa4f9 and still gives the same delta).
- **Staging.**
  - The scout re-booted the committed L75 witness tape for every level. The producer builds its staging from
    `bootStaging` instead (no level literal). My first staging held every item but the Dark Suit, and the dash then found
    **0/51 at chain 8 on L61**, where the scout found 13.
  - Bisection (`tools/staging-bisect.mjs`): the only field that matters is the item set, and inside it the **Ghost Sword**.
    It takes the Sword's slot 0 (`Inventory.addItemsFromSave` = `tapeFormat.appendInventorySlots`) and reshapes the slash
    (`Player.as:917-934,1260-1275`).
  - With the Ghost Sword ALONE (no Sword), every dash member is hit (`tools/dash-by-sword.mjs`): `slash()`, which runs the
    slash timer, is called only under `if (hasSword)` (`Player.as:560`).
  - So the certificate dashes with the **Sword**, the cost's first arm. The Ghost Sword arm is in the cost by the source
    (`:782`: `hasSword || hasGhostSword`), and AP spells it as the fusion, which `Progressive Sword` absorbs.
  - ⚠ A Ghost-Sword-only dash is not certified, and the model says it fails. With the progressive item ladder it is never
    the only arm held, so no row is affected.
- **Counts.** The census's verdicts equal the scout's on **every direction of every transit** (`census-vs-scout.log`,
  `census-exhaustive.json`). Some passable corridors' clean-member counts differ (e.g. L48 3 vs 24, L101 10 vs 27): the
  staging differs, and the corridors are seeded in a different order (sorted, not Map insertion). Every gated direction's
  corridors and every dash verdict are the scout's (L61 13/51 at chain 8, L71 10/51 on corridor 0, L75 0 at every chain).
- **No game tapes were played in this slice.** The certificate family, corridors and verdicts are the scout's. Its 24 game
  tapes (18 walking, 6 dashing; every first hit on the model's tick) are the GAME rows above.

## 3. Row diff over the 4 Seedling presets (ADD / DEL / CHG)

Tool: `tools/delta-ap1.py` (the scout's), main vs branch.

**`seedling_playthrough/AP_1`** (307 → 306 regions; `ap1-delta.txt`, 71 lines):
- **ADD** (internal rows of the new sub-regions; L61 +r5c10/+r6c12, L71 +r6c16):
  - `r0c7 -> r5c10`, `r0c7 -> r6c12` True, `r5c10 -> r6c12` True: the with-spin direction, free as before (the room was one
    free region).
  - `r5c10 -> r0c7`, `r6c12 -> r0c7`, `r6c12 -> r5c10` **Progressive Sword**: STRICTER (free before).
  - `r6c12 -> L63 r0c1` True and `L63 r0c1 -> L61 r6c12` True: the door's re-binding, equal.
  - L71: `r0c6 -> r6c16` True (equal); `r6c16 -> r0c6` **Dark Suit | Progressive Sword**: STRICTER; `r6c16 <-> L72 r11c6`
    True (the door re-binds).
- **DEL**:
  - `L61 r0c7 <-> L63 r0c1` and `L71 r0c6 <-> L72 r11c6`: re-bound to the pockets (equal reach, see ADD).
  - The 4 L75 in-arc regions r8c4/r8c6/r10c4/r10c6 and all 49 of their rows. Their reach goes: south → north now needs the
    lava edge, `Dark Suit & W` (STRICTER); the north side reaches the south by `r3c3 -> r11c3/r11c5 W` (equal).
- **CHG**: `level_75__r3c3 -> r11c3` and `-> r11c5`, `(Dark Suit & W)` → `W`. It is **not LOOSER in effect**: before, r3c3
  reached r11c5 through r8c4 → r8c6 → r10c6, every hop `W`, so the reach under every item set was already `W`. The row now
  spells the path the analyzer walks directly.
- **Net: 0 LOOSER.** The sweep agrees: under vanilla placement every location's sphere is unchanged (`ap1-sweep.txt`).

**`seedling_playthrough/AP_14089154938208861744`** (seed 1): the same region and exit change (it is the same world). The
Spoiler is byte-identical. The sphere log differs only in which regions appear at 5.6 (+L61 r5c10/r6c12) and 10.1 (+L71
r6c16, −the four L75 in-arc regions).

**`seedling_playthrough_maze/AP_1`**: the maze projection of the same atlas. Regions 306 → 305 (rooms 116, room-less
190 → 189). L61 is now projected by the colliding-crossings arm (its pocket rows share exit tiles), still ONE level world.
Entry gates 41 → 43 (the two pockets). The table compares it to AP_1 element by element: `composed ≠ table` 0.

**`seedling_er/AP_1`**: the shuffled exits are byte-identical (50 placements); the internal rows change exactly as AP_1's.
`er-sweep.txt`: 89/89, 16 spheres, no location sphere moves.

## 4. Seed 1

- `regen-seedling` seed1 step OK. Spoiler md5 `39ca6d69e41ce151…` unchanged. `.archipelago`, `_rules.json` and
  `_sphere_log.jsonl` moved (the atlas id, the regions).
- **Spheres per location**: 89/89, the same sphere for every location (sphere-log diff: `moved {}`). There are 90 sphere
  states; the integer spheres run 0–15 (**16**), as the scout measured.
- Item timing on the route: Progressive Sword at 0.1, Dark Suit at 12.2, Ghost Sword Fusion at 13.7. `level_61__r6c12` is
  reached at 5.6, and `level_71__r6c16` and `level_75__r0c4` at 10.1 (L71 → L72 → L73 → L74 → L75).

## 5. Derived-rule table

- ⚠ **CI dispatch refused.** `refresh-seedling-derived-rules.mjs --dispatch`'s recipe (`seedling-probe.yml`,
  `probes=probe-seedling-derived-rules.mjs`) was dispatched through this session's GitHub integration and refused: **HTTP 403
  "Resource not accessible by integration"**. This container has no `gh`.
- The table is therefore the SAME probe run locally on the branch at its pass-1 commit, as `4b6ed580` and `1c4ba85a` did:
  `GITHUB_SHA=c2a397a37f node scripts/procgen/probe-seedling-derived-rules.mjs --shards=2` (`derived-probe.log`; 855
  rows, 75.8 s).
  - It is not hand-edited: the artifact `test-results/seedling-probe/seedling-playthrough-derived-rules.json` was copied
    over the committed table.
  - The planner may confirm it with `node scripts/procgen/refresh-seedling-derived-rules.mjs --dispatch
    --ref=claude/spinningaxe-spin-direction-pricing-v3jr6f`. The table's rows are byte-identical to main, so a CI run should
    differ only in `measuredAt`.
- Table: rows **99** / regions **47** / excluded **6**, every row and exclusion byte-identical to main. Only
  `inputs.payloadMd5` (2cd0114b → a16315ab: the maze AP_1 moved) and `measuredAt` move. **Verdict moves: 0.**
- `seedling-derived-rules-expected.json`: **12** measurement counts drifted, all on L61/L71/L75. They are re-pinned, and the
  reason is appended to its `$comment`:
  - `labels.pair.path-vs-edge` 181→177, `labels.pair.derived` 229→242
  - `labels.exit.derived` 290→289, `labels.exit.arrival-dependent` 54→56
  - `arrivals.regionsPriced` 208→210, `arrivals.arrivalNodes` 244→248, `regionsPerArrivalCount` 1: 174→176, 2: 32→30, 3: 2→4
  - `routeA walk-in` 108→110, `unpriced` 572→530, `bindingWitnessed` 14→15
- The table counts (99/47/6) are unchanged.
- Pass 2 (`regen-seedling --write` with the new table): **no product moves.** `refresh-seedling-derived-rules --check`:
  fresh (payloadMd5, engineMd5 and witnessMd5 match), on count.
- **engineMd5** `6c8cd75145bdf58d2eed7d7cc9e6b512` (42 files, root `certifyPlaythroughMaze.js`), equal to main's: **the
  closure did not move.**

## 6. Producer cost

| measure | main | branch | delta |
|---|---|---|---|
| `regen-seedling --check --only=rules` | 14.7 s | 25.7 s | **+11.0 s** |
| `make-seedling-playthrough-rules.mjs --check` | 15.4 s | 26.3 s | +10.9 s |
| the census alone, in-process (all axes) | — | 23.7 s inside the grids build (`producer-census.log`) | — |
| `regen-seedling --write` (pass 1, whole chain) | not measured | 2 m 19 s | — |

The first wiring asked every stall of every corridor: 79 s for the producer. Two early exits cut that to the numbers above
without changing any byte of output (AP_1 `cmp`-identical): a member stops at its first hit, and a corridor stops at its
first hitless member.

## 7. Walk impact (by reading; no walk run)

The route is re-measure-13's (`seedling-whole-game-wasm-remeasure-13.md` on `origin/claude/whole-game-remeasure-13-uan0z1`).

- **Entry 38**: 38:2 `wasm-exit-63` (L63 → L61, `3aaff030ee8b`, 694 t, 0 h), then 38:13 the L71 chest.
  - The L63 door lands at (13,6), `in_L63_0_96`, which is now `level_61__r6c12`, the pocket.
  - Its exits: L63 (True), r5c10 (Progressive Sword), r0c7 (Progressive Sword). Every way on into L61's room is **against
    the spin**.
  - **So entry 38 now owes the sword in logic**, after 38:2. The walk holds the Progressive Sword from sphere 0.1, so the
    entry stays in logic.
  - What the hammer planner needs: the leg out of the pocket is a GAME NO at walk speed (4 tapes) and a GAME YES only
    dashing. The solver's leg after 38:2 has to dash, or bend round the blade in a way the walk certificate does not.
  - The walk passed with 0 hits in 6/6 runs. Whether its shipped plan dashed is **UNWITNESSED** here (no plan was read).
- **L71** (38:13, 39:0): the route leaves L71 by L71 → L75 (`39:0 ca8e3b516a83`). The re-measure-13 report names no leg
  through the L72 door, so as far as that report shows, the gated `r6c16 -> r0c6` is not crossed.
- **Entry 39** ("Level 074 - Darkshield", L75 → L74): it arrives from L71 at `level_75__r13c3`, the south side.
  - **South → north is now `Dark Suit & W`**, the walk has no Dark Suit (entry 40 is the Dark Suit), and the solver's
    refusal `10274690e672` ("the combat ladder is EXHAUSTED … hazard:spinningaxe@80,144") is this rule's GAME NO.
  - The logic routes Darkshield another way: L71 `r0c6 -> r6c16` (with the spin, True) → L72 → L73 → L74 `r8c18` → `r2c2`.
    Seed 1 reaches `level_75__r0c4` at 10.1 that way.
  - **The planner's entry 39 should be re-routed through the L72 door.** The current route asks for a crossing the logic no
    longer grants.
- No other entry in the route list names L61's pocket, L71's pocket or L75's arc.

## 8. Pins re-recorded (bounded vitest, all green)

- **Region, sub-region and exit counts**:
  - the atlas id `seedling-4586de3a → seedling-687c4f30` (`atlas_files.json`, `levelSetExporter`, `seedlingAtlasDoorCensus`,
    the `watchSetIdentity` comment);
  - the campaign-frontier `sources` AP_1 md5 `40974657 → 5c047599` (by hand, never `--write-frontier`);
  - internal exits 489 → 473; sub-regions 251 → 250; the K-lava rule count 75 → 58;
  - the vanilla-overlay atlas md5 (`make-seedling-vanilla-overlay --check` byte-identical); the three moved presets' mount keys;
  - plain level worlds 19 → 18; atlas-knob zones 191 → 193; maze 306/190 → 305/189, entry gates 41 → 43;
  - `deriveLevelWorldLogic` weapon-gated set and the slow tier's skip census (100 → 99).
- **The divergence door-leg keys**: 827 → 816, by the fixture's own `rerecord` recipe. 13 keys go and 2 come, and one L63
  r0c1 pair reorders. The ids are named in its `recordedAt`.
- **`seedlingPlaythroughLogicalLinks`**: the free direction of an axe gate is a legitimate one-way ruleless row, read off
  `playthroughAxeArcCensus`. That is L61 `r0c7->r5c10`, `r0c7->r6c12`, `r5c10->r6c12` and L71 `r0c6->r6c16`.
- Bounded runs:
  - 27 files / 399 tests: the touched files, `frontend/modules/regionGraph/*.test.js` (21 files, 303/303), the frontier and
    table consumers;
  - 128 files that read the producer or the moved presets (2156 tests: 11 failures, all pins, re-recorded and re-run green);
  - 39 more files (903 tests: 5 pin failures, re-recorded and green);
  - the slow tier's `deriveLevelWorldLogic.slow` (2/2).
- **Suite:** quoted from CI at the tip (Ruling 52), below.

**CI at `08f18c7f68`** (JavaScript Unit Tests run **46177911377**). One red: shard 2/3's
`seedlingAtlasArm.test.js` pinned the playthrough's room-region count at 306, which is now 305 (10501/10502 in that shard).
It is re-pinned in `1387b697` and green locally (25/25).
- Passed: Vitest shards 1/3 and 3/3, the slow tier, Producer `--checks`, headless procgen gates (shards 0, 1) and every
  browser gate shard.
- Earlier runs: `c2a397a3` (pass 1) was red as expected, with the pins not yet moved; `7fd1687a` was cancelled by the next
  push.
- ⚠ The run at this report's tip (pins + report) had not finished when the report was written. Read it with
  `node scripts/procgen/ci-vitest-summary.mjs <tip sha>`.

## Reproduce

```
node CC/docs/cloud-reports/rules-axe-arc-build-evidence/tools/dump-producer-census.mjs --out=a.json   # the producer's own census
node …/tools/census-vs-scout.mjs <out.json> <scout census.json>                                        # verdicts vs the scout (exhaustive walk)
python3 …/tools/delta-ap1.py <main AP_1> <branch AP_1>; python3 …/tools/ap-sweep.py <main> --diff <branch>
node scripts/procgen/regen-seedling.mjs --check
node scripts/procgen/refresh-seedling-derived-rules.mjs --check
```

## Re-merge onto main (88a2e6bd7a) + MUST-PASS

Slice `rules-remerge-axe`. Planner `seedling-rules-planning-14`. Branch `claude/axe-arc-remerge-main-oiww8o`.
SOURCE HEAD **84c7ef8c264033e9df6a35a19f9ea533a85aee79**; `origin/main` **88a2e6bd7a09555ac2dca5c0ff604a311a132019**.
Commits: merge `64ffe479`, regen pass 1 `b4161c4b`, table `f30d8d1f`, pins `e8ba4ee3`, evidence `0d35bf76`, then this
report. Evidence: `CC/docs/cloud-reports/rules-axe-arc-build-evidence/remerge/`.

### MUST-PASS: the certificate with the Sword AND the Ghost Sword held — **PASS**

Tool: `remerge/tools/must-pass-both-swords.mjs`, an evidence tool, not a producer change.
- It builds the producer's own in-process census on the merge (`playthroughAxeArcCensus`) and takes the corridors and
  lead-ins from it.
- It asks EVERY doorstep stall (exhaustive) of every gated direction and of each passable reverse. The family is the
  producer's: `DASH_CHAIN_PERIODS` 8/12/20, `PIN_NAMES`, rng `{seed 1, split}`, the same `walkOnce` line for line.
- It runs two stagings side by side:
  - **producer**: every engine item but `CERTIFICATE_WITHOUT` (Dark Suit, Ghost Sword);
  - **both**: every engine item but the Dark Suit. Here `hasSword` and `hasGhostSword` are both held.
- Cross-check: the producer staging's counts equal `walkCertificate({exhaustive: true})`'s own, for every corridor and
  period. The tool throws on any mismatch, and none happened.
- Log: `remerge/must-pass.log`; per member: `remerge/must-pass.json`.

Hitless members / total, per gated direction (A/B are the census's transit ends):

| direction (rows) | gate | corridor | walk prod \| both | dash e8 prod \| both | dash e12 prod \| both | dash e20 prod \| both | verdict |
|---|---|---|---|---|---|---|---|
| L61 12,6 → 8,6 (`r6c12`/`r5c10 -> r0c7`) | SWORD_DASH | 12,6 (len 5) | 0/51 \| 0/51 | 13/51 \| **0/51** | 9/51 \| **9/51** | 1/51 \| **1/51** | **PASS** |
| L61 reverse 8,6 → 12,6 | (True) | 8,6 | 21/51 \| **21/51** | — | — | — | passes |
| L71 18,8 → 17,11 (`r6c16 -> r0c6`) | SWORD_DASH | 17,7 (len 5) | 0/51 \| 0/51 | 10/51 \| **0/51** | 0/51 \| 0/51 | 0/51 \| 0/51 | |
| | | 18,8 (len 5) | 0/51 \| 0/51 | 0/51 \| **8/51** | 0/51 \| 0/51 | 0/51 \| 0/51 | **PASS** |
| | | 17,7 (len 6) | 0/51 \| 0/51 | 0/51 \| 0/51 | 0/51 \| 0/51 | 0/51 \| 0/51 | |
| | | 18,8 (len 6) | 0/51 \| 0/51 | 0/51 \| 0/51 | 0/51 \| 0/51 | 0/51 \| 0/51 | |
| L71 reverse 17,11 → 18,8 | (True) | 17,11 | 17/51 \| **17/51** | — | — | — | passes |
| L75 5,11 → 3,8 (south → north) | null | 5,11 (len 8) | 0/60 \| 0/60 | 0/60 \| 0/60 | 0/60 \| 0/60 | 0/60 \| 0/60 | info: no hitless |
| | | 4,11 (len 9) | 0/60 \| 0/60 | 0/60 \| 0/60 | 0/60 \| 0/60 | 0/60 \| 0/60 | |
| L75 reverse 3,8 → 5,11 | (`W`) | 3,8 | 9/60 \| **9/60** | — | — | — | passes |

- **PASS**: both `SWORD_DASH` directions keep ≥1 hitless dash member with both swords, and every passing reverse passes
  unchanged.
- **L61**: the margin moves from chain 8 (13 → 0) to chain 12 (9/51 with both) and chain 20 (1/51).
- **L71**: the producer's corridor 0 at chain 8 (10 → 0) no longer passes. Corridor 1 (`18,8`, len 5) does at chain 8 with
  both swords (0 → **8/51**). The gate holds on a different corridor. The producer never asks that corridor, because it
  stops at the first hitless one.
- **L75** (gated `null`): the both-swords dash finds **no** hitless member (0/60 on both corridors at every period). The
  gate stays.
- **First hits** (both swords; `stall + walk tick @ (x, y) source`), from `must-pass.log`:
  - L61 e8: s0+t33@(153.6,104), s1+t32@(155.1,104), s2+t31@(156,104), all `spinningaxe`;
  - L71 corridor 0 e8: s0+t43@(279.2,179.9), s1+t42@(279.2,177.3);
  - L75 walk: s0+t63@(103.5,158.8), s2+t62@(103.8,160.1).

**The certificate ran the GHOST SWORD's slash path** (design-9's addendum):
- **The staging.** `tapeFormat.appendInventorySlots` gives the both-swords staging the slots `[ghostsword(4), firewand(5)]`
  with primary 0, so the Ghost Sword is in slot 0 (`staging-slots.txt`). The producer staging gets
  `[sword(0), firewand(5), spear(3)]`.
- **The run's flags.** Inventory flags in the run: `{"hasSword":true,"hasGhostSword":true}`, so `slash()` (`Player.as:560`,
  `if (hasSword)`) runs.
- **Every press of every witnessed member** (`run.presses`) is weapon `ghostsword`, and its rect is `ghostSlashRect`'s: 24
  along × 48 across. That is `getSlashRect`'s `hasGhostSword ? width*2` (`Player.as:934`). The LINE is waived for it
  (`|| hasGhostSword`, `:917/:919`).
- **The witnesses:**
  - L61 c12,6 e12 (both): 24 presses, all `ghostsword`; first t10 dir 3, rect x191.2 y104.0 **w48 h24**.
  - L71 c18,8 e8 (both): 32 presses, all `ghostsword`; first t0 dir 3, rect x272.0 y120.8 **w48 h24**.
  - Producer staging, for contrast: weapon `sword`, rect w32 h16 (the plain 16 × 32 sprite).
- `geometry check: OK`.

### Answer table

| # | item | answer |
|---|---|---|
| 1 | MUST-PASS (both swords) | **PASS**: L61 9/51 at e12 and 1/51 at e20; L71 8/51 at e8 (corridor 18,8). The reverses are unchanged (21/51, 17/51, 9/60). The Ghost Sword path is proven (24 × 48 rect, slot 0). L75: no hitless member |
| 2 | HEAD / main | 84c7ef8c26 / 88a2e6bd7a; merge `64ffe479` |
| 3 | axe census vs the branch's | **0 verdict moves**. Gates byte-identical (L61 4, L71 18, L75 15, all others 0), zones, corridors and every clean/members count identical; reported L54 `6,27<->8,29`, L63 `6,6<->7,7` (`census-vs-branch.log`) |
| 4 | row diff vs main | exactly the branch's movers on all 4 presets (AP_1, seed 1, maze, ER identical deltas); 0 LOOSER; names differ only where main renamed (k-exempt's `level_72__r16c0` for the L72 landing, L75's `r2c5`) |
| 5 | seed 1 | sphere log: regions only (5.7 +L61 r5c10/r6c12; 10.1 +L71 r6c16, −the four L75 in-arc). **0 location moves** (92/92), integer spheres 0–15. **Spoiler byte-identical** (`b1932fb6…`) |
| 6 | ER | beatable: 1 draw, **0 unbeatable**, 0 shuffle-refused, 0 check-rejected; **50 placements byte-identical** (only `source.atlas_id` moves); 92/92 in 13 spheres, 0 location moves |
| 7 | derived-rule table | main 94/45/4 → tip **94/45/4**, **0 verdict moves** (rows and exclusions byte-identical). Only `inputs.payloadMd5` `e6cc7ffd… → 0fa571c9…` and `measuredAt` `253c619f43 → b4161c4be3` move. Certifier 1/13/0 (OPEN_L63 only). Fixed point at `f30d8d1f` |
| 8 | engineMd5 | **8626ed2f79ca3dd501c2df8e0777e469** (42 files), equal to main; closure ∩ diff(main..tip) **empty** |
| 9 | certifier | vanilla `ARM new: 1 problems … / 13 accepted / 0 threw` PASS (`ARM old: 9 / 11 / 0`); ER `--arms=new` `ARM new: 1 / 13 / 0` PASS, matching `seedling-er-whole-game-certify-expected.json`; ALL CHECKS PASSED both. The one problem is OPEN_L63 (`level_63__r6c9 → r0c1`) |
| 10 | regen `--check` | **10/10 OK** (`regen-check.log`); constants 7282 literals 0 moved; solver surface 375 rows GREEN; procgen reference 7 modules + 5 regions match; vanilla overlay byte-identical; `refresh-seedling-derived-rules --check` fresh, on count; frontier 15/0 |
| 11 | frontier md5 | `sources` AP_1 `241dd87518ace17870b70ce0f7444549 → dfcb6a5b786ac1f5a5a3042c0b165d2d`, by hand (the only failing row) |
| 12 | vitest | default **192 files / 3376 tests** green; slow **8 / 23** green; train **3 / 7** green (lists below) |

### Conflicts and their resolution (33)

- **The merge itself.** `make-seedling-playthrough-rules.mjs` auto-merged with no conflict.
  - Its diff against main is only the axe additions plus one rename: main's `baseGridFor` body, unchanged, becomes
    `baseGridForUnaxed`. That body is raw grid → encounter locks → T (on the pull-disc `playthroughLavaTrapPulls`) → K,
    with the chest in the raw grid.
  - `baseGridFor = stampAxeArcGates(baseGridForUnaxed(...), axeArcGatesFor(level).gates)`, so the axe stamp is applied
    LAST, as on the branch.
- **Generated, main's side, then regenerated by recipe** (18):
  - atlases: `atlas_files.json`, `seedling-playthrough.json`, `seedling-subregion-partition.json`,
    `seedling-playthrough-derived-rules.json`;
  - presets: the 6 seedling preset files (AP_1 ×3, seed 1 `.archipelago` / `_rules` / `_sphere_log`);
  - worlds: `worlds/seedling_playthrough/` `Regions.py`, `Rules.py`, `_worldgen_region_atlas.json`, `_worldgen_rules.json`,
    `_worldgen_sidecars.json`;
  - fixtures and pins: `campaign-frontier.json` (md5 by hand), `divergence-door-leg-keys.json` (by its `rerecord` recipe),
    `seedling-derived-rules-expected.json` (by the probe's counts);
  - the atlas id in `atlas_files.json` was set from the producer's output.
- **Hand-merged, both intents kept:**
  - `seedlingPlaythroughLogicalLinks.test.js` keeps BOTH exceptions: main's one-sided chest (`throughOneSided`) and the
    branch's axe free direction (`axeFree`). Both imports are kept (`playthroughEntitySemantics`, `playthroughAxeArcCensus`).
  - `mazeInputOutputSplit.test.js` keeps both colliding-crossings assertions (L74 and L61). The plain count is 19 → 18.
  - `deriveLevelWorldLogic.test.js`: main's SPHERE85 list, minus L75's four in-arc regions, plus the branch's
    `level_71__r6c16`.
- **The other 12 pin files** took main's values in the merge, then were re-recorded from the producers.
  - ⚠ That checkout also dropped three NON-conflicting branch hunks: `mazeConvertedLoad`'s entry-gate note, the slow test's
    axe note and its `L63 → level_61__r6c12` row, and the `seedlingDivergenceLegs` L71 `in_L76_0_80` 5 → 4 / 4 → 3.
  - They were restored by `git merge-file --theirs` over the true base, in the pins commit `e8ba4ee3`.
- Submodule gitlinks: `git diff origin/main --raw | grep 160000` is **empty**.

### Re-recorded pins (old → new, from the producers)

- **Atlas id** `seedling-41ff82ac → seedling-71fd35e4`: `atlas_files.json`, `watchSetIdentity.js`,
  `levelSetExporter.test.js`, `seedlingAtlasDoorCensus.test.js`.
- **Region and zone counts:**
  - knob zones 194 → 196;
  - room regions 314 → 313;
  - maze sidecars / rooms / shared 314/116/198 → 313/116/197, viaHolder 198 → 197, roomless 198 → 197;
  - entry gates 48 → 50.
- **Atlas census:**
  - internal exits 525 → 505 (L61 1 → 7, L71 5 → 7, L75 45 → 17);
  - sub-regions 261 → 260;
  - the K-lava rule count 103 → 82;
  - plain level worlds 19 → 18.
- **Vanilla overlay:** the atlas md5 `25b1ed2ce4354dd854699c6493f624f0 → 97068e4cd8a1d70b1550086c831ec794`.
- **Mount keys / JS save keys:**
  - `seedling_er` `810c26432bdf4049 → 4a3e4d62430fdc39` / `…7f751053156959a6 → …ede3e2c9a7c8ab6c`;
  - playthrough AP_1 `4efd5e9907963780 → 90ed9382ea9b38f3` / `…d9917ab0098be86d → …3cef5626cb13a287`;
  - seed 1 `ed657cd12d15af59 → bdf4a724df955e50` / `…ee6d1f326448c3bb → …e4b2f1a8df3e231d`.
- **Divergence door-leg keys** 819 → 808: 13 go and 2 come, the same legs as on the branch.
  - Goal-event ids shift by −4 from 504 and −11 from 595. 65 goal-event legs, the same keys.
  - Gated 42 → 41, staged 35 → 34.
- **`deriveLevelWorldLogic.slow` skip census** 104 → 103:
  - L71 `r0c6 → level_75__r13c3` / `→ level_80__r0c2` 24/48 → 48/96;
  - `r0c6 → level_72__r16c0` goes.
- **`seedling-derived-rules-expected.json`**: 12 counts, all on L61/L71/L75. They are the same 12 keys the branch moved:
  - `labels.pair.path-vs-edge` 194→189, `labels.pair.derived` 233→247;
  - `labels.exit.derived` 290→289, `labels.exit.arrival-dependent` 54→56;
  - `arrivals.regionsPriced` 212→214, `arrivals.arrivalNodes` 249→253;
  - `regionsPerArrivalCount` 1: 177→179, 2: 33→31, 3: 2→4;
  - `routeA walk-in` 113→115, `unpriced` 621→571, `bindingWitnessed` 14→15.
- **Frontier** `sources` md5, above.

### The row diff (ADD / DEL / CHG), per preset

`remerge/delta-*.txt` (tool `tools/delta-ap1.py`, main vs tip).
- **The four presets carry the identical delta.** `seedling_playthrough/AP_1`, `seedling_playthrough_maze/AP_1` and
  `seedling_er/AP_1` are byte-identical (79 lines each). Seed 1 has the same rows, with the chaser-guard arm printed
  unshortened.
- **Regions** 315 → 314: +`level_61__r5c10`, +`level_61__r6c12`, +`level_71__r6c16`; − L75's `r8c4`/`r8c6`/`r10c4`/`r10c6`.
- **ADD:**
  - L61:
    - `r0c7 -> r5c10`, `r0c7 -> r6c12`, `r5c10 -> r6c12` True;
    - `r5c10 -> r0c7`, `r6c12 -> r0c7`, `r6c12 -> r5c10` `(Progressive Sword | (Ghost Sword Fusion & Ghost Spear & Progressive Sword))`;
    - `r6c12 <-> level_63__r0c1` True.
  - L71:
    - `r0c6 -> r6c16` True;
    - `r6c16 -> r0c6` `(Dark Suit | Progressive Sword | (Ghost Sword Fusion & Ghost Spear & Progressive Sword))`;
    - `r6c16 <-> level_72__r16c0` True.
- **DEL:**
  - `level_61__r0c7 <-> level_63__r0c1` and `level_71__r0c6 <-> level_72__r16c0`: the doors re-bind to the pockets (equal).
  - All rows of the four L75 in-arc regions, including main's rows to `level_75__r2c5`. South → north now goes only by the
    lava edge, `Dark Suit & W`, which is STRICTER. North → south stays `W`.
- **CHG:** `level_75__r3c3 -> r11c3` and `-> r11c5`, `(Dark Suit & W)` → `W`.
  - This prints shorter but is **equal in effect**: on main, r3c3 already reached r11c5 through the in-arc chain with every
    hop `W`.
- **No other row moves. 0 LOOSER.**
- **The sweep** (`sweeps.txt`): AP_1, maze and ER all collect 92/92 on main and on the tip. Spheres are 16 / 16 / 13 and
  **0 location moves**.

### Seed 1

`sphere-log-diff.txt` (verbatim):

```
lines 94 -> 94
sphere 5.7 (line 38) new_accessible_regions: removed [] added ['level_61__r5c10', 'level_61__r6c12']
sphere 10.1 (line 71) new_accessible_regions: removed ['level_75__r10c4', 'level_75__r10c6', 'level_75__r8c4', 'level_75__r8c6'] added ['level_71__r6c16']
locations 92 92 moved {}
sphere states 93 integer spheres [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
```

- **Spoiler**: `git diff origin/main` is empty; md5 `b1932fb6bb57501b60fd977f86a16d9b` on both.
- **Seed 1 files**: `.archipelago`, `_rules.json` and `_sphere_log.jsonl` moved.

### Bounded vitest (Ruling 52: the SUITE number is CI's)

- **Default tier: 192 files, 3376/3376.** The list is `remerge/vitest-default-files.txt`, made of two parts, guarded non-empty:
  - every default-tier test that names the producer, a moved preset or artifact, `seedlingAxeArcGates`, the frontier or
    the derived-rule pins;
  - every test file in `diff origin/main`.
  - The H-AP1 guard test is left out (this branch carries `CC/docs/cloud-reports/…`; the planner moves the reports).
- **Slow tier: 8 files, 23/23.**
  - `deriveLevelWorldLogic.slow`, `deriveLevelWorldLogic.latchSandwich.slow`;
  - `fidelityL32ArenaPrefix`, `hammerDashShape`, `jsRuntimeSolverCalibration`, `jsRuntimeSolverForkRun`, `jsRuntimeTape`,
    `strategySwitchTable` (the slow files that read the atlas, the presets or the divergence/survey inputs).
- **Train tier: 3 files, 7/7.** `deriveLevelWorldLogic.train` (722 s), `deriveLevelWorldLogic.latchSandwich.train`,
  `learnLattice.train`.

### Notes

- **The derived-rule table is a LOCAL probe** (`GITHUB_SHA=<regen commit> probe-seedling-derived-rules.mjs --shards=2`,
  pass 1 at `b4161c4b`, fixed point at `f30d8d1f`), as on the branch. The planner re-derives it on CI.
- **Environment only, not committed.** The container's venv had `bsdiff4 1.4.4` against `requirements.txt`'s `==1.2.6`,
  so `ModuleUpdate` prompted and seed 1 refused (`EOFError`). `pip install bsdiff4==1.2.6` in the venv fixed it.
