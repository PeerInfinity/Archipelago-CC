# Cloud report: rules-near-side-fixes

**Done, both parts.** The maze now opens an AP chest only from the tile below, and no AP rule changed for it. L60's lock and
L101's pole can be earned from the near side with the Ghost Spear, and L101's stairs are free both ways. `OPEN_WALK_INS` lost
exactly its six rows (L16 stays). On both arms, OFF and ON, the certifier went from 7 problems to 1 (the L16 row), and no
accepted row moved.

- Base: `git rev-parse origin/main` = `2abf3412b7ff280651622ae3cf077e1c1236578a` (train: rules-checker-tiles).
- Branch `claude/rules-near-side-fixes-8xv7w6`. Commits:
  - `0667d38a`: Part 1.
  - `e96e5463`: Part 2.
  - `c1bc5263`: Part 2b, the credits' other readers.
  - `ad066814`: the regeneration.
  - `f29f6f34`: one slow-tier pin re-recorded (L60's own-event skips 44 → 56 of 144, from its second place).
  - `b4b208c1`: the credits' last readers, which CI at `f29f6f34` found (the playback map, the maze region map, the dark-trap
    census, a maze test), plus four pins.
  - Then this report.
- **Last code commit: `b4b208c113a0b18ce746e766955a89f56a00183a`.** Land that one.
- Game evidence: no new tape was played here. The rows rest on slice rules-strict-walkins (history repo `8d3bedd4`,
  `CC/docs/cloud-reports/rules-strict-walkins-evidence/tapes/`; `WASM_PAGE` there was `seedling_bot_ap_p4h/game.html`). They are
  quoted below with tape, items and tick.

## 1. Answer table

| Row | Old rule | New rule | Game, same direction (tape, items, tick) | Maze allows it too? |
|---|---|---|---|---|
| L11 chest, from `level_11__r0c2` | AP: event in r4c2 `True_` (unchanged). Maze: fired from any neighbour | AP unchanged. Maze: raised from the south cell only (`raised_from: 'S'`) | GAME NO from above (`L11-r0c2-N1…N4`, nothing held; `APChest.as:75`) | Now agrees: the derived walk-in line is `[["Progressive Swim"]]`, was `[[]]` |
| L25 chest, from `r2c7` / `r3c2` | as above (event in r7c6) | as above | GAME NO (`L25-r2c7-N1…N5`, `L25-r3c2-N1…N4`) | Now agrees: both walk-in lines are `[]` (never), were `[[]]` and `[[Spear],[Shield],[Sword],[Wand]]` |
| L38 chest, from `r0c9` | as above (event in r8c9) | as above | GAME NO (`L38-r0c9-N1…N4`) | Now agrees: `[]`, was `[[]]` |
| L60 lock, from `level_60__r5c9` | event only in r5c0: `And(Swim, Or(Shield×2, Spear, Sword, Wand))` | + a credit in r5c9: `Has(Ghost Spear)` | GAME YES: `L60-r5c9-yes`, [Ghost Spear], tick 479, cell (9,5), 2/2 + vanilla | Yes: the certifier's L60 row is gone (the maze fires it from r5c9 with the Spear) |
| L101 pole, from `level_101__r4c9` | event only in r4c2: `Has(Ghost Spear)` | + a credit in r4c9: `Has(Ghost Spear)` | GAME YES: `L101-r4c9-yes`, [Ghost Spear], tick 18, cell (9,5), 2/2 + vanilla | Yes: the certifier's L101 row is gone |
| L101 stairs `r4c9 → level_102__r5c9` | `Has(L101 pole)` | `True_` | GAME YES with nothing: `L101-r4c9-walkon-unlit-empty` (nothing held, pole unlit, lands at L102 (184,104)), 2/2; also `walkon-unlit` [Ghost Spear], 2/2 | Yes: derived `r4c9→L102 = [[]]` (was `[[event]]`) |
| L101 stairs `level_102__r5c9 → r4c9` | `Or(pole, Ghost Spear)` (seed 1: `HasAny[Ghost Spear, pole]`) | `True_` | The same tapes boot AT this arrival: L102 `stairsdown@160,96` → (144,80), with nothing staged and nothing held, 2/2. The crossing itself is the game's stairs warp (`Teleporter.as:110`); no tape crosses it from L102 | Yes: derived `L102 r5c9 → r4c9 = [[]]` (was `[[GS],[event]]`). The table takes it as a row (`True_`) |

`r4c9 ↔ r4c2` is unchanged: `And(Ghost Sword Fusion, Ghost Spear, Progressive Sword)` both ways (old = new in all four presets).
No Ghost Sword arm was added.

## 2. What a player would notice

- **In Archipelago play: nothing.** The census below found no item set, out of 1500 per preset, in which any check or region
  becomes reachable or unreachable. The stairs were already open whenever the region beyond the pocket could be used, and both
  credits cost the Ghost Spear, which already reached those events.
- **In the spoiler and tracker:** two new event lines, `L60 flag 0: lock@128,80 cleared (from level_60__r5c9)` and
  `L101 flag 0: lightpole@144,64 cleared (from level_101__r4c9)`. Each holds the same event item as its own event.
- **In the seed-1 sphere log:** the two credits are collection steps of their own (7.5 and 14.7). Later steps in spheres 8 and 15
  renumber by one (Level 069 - Lights 8.8 → 8.9, The Seed 15.2 → 15.3). Every major sphere is the same.
- **In the maze (the lab's played version):** an AP chest opens only by walking up into it from below. From the sides or above it
  stays shut, as in the game.
- **The flag is collected once:** the runtime collector reads the event's own location only (`runtimeEventsOf` lists credits
  apart, in `credits`). So the flag is credited once, whichever side set it in the game.
- **A side effect to know about (UNVERIFIED in a browser):** the frontend checks the event's own location when the flag is set.
  Nothing checks the credit's location, so in a location list the credit can stay unchecked after its event is collected. Its
  item is already held, so no rule waits on it. A planner may want the tracker to hide a credit, or mark it with its event.
  That is a display choice, not made here.

## 3. Part 1: maze chests

**Design.** The side comes from the overlay's `chest` row (`overlayOpeningSide`), the same row the rules read. It is carried on
the chest event as a NEW key, `raised_from: 'S'`. The deriver's `eventAdjacentCell` falls back to it.
- `probe` was rejected: it would make the chest a lock (reader 1), keep it in library rooms (reader 2) and make it a sided opener
  (reader 3).
- `opens_from` was rejected: it is an encounter lock's side grade, and the lab reads it as a one-sided lock.

**The five readers** (each pinned in `frontend/modules/mazeRoom/chestOpensFromBelow.test.js`):
1. `isLockRecord` / `lockEventsOf`: a chest is not a lock, because it has no `probe`.
2. `withoutEventNames`: the chest event is still dropped from a placed library room. Only `probe` events are kept.
3. `sidedOpeners`: no chest cell becomes a sided opener, because sidedness comes from `probe`. Before this slice, the chest's own
   entry gates already let it be entered only from below; the played maze agreed, and only the deriver did not. Stacked chest
   cells: none (each chest is one cell, and L25's two rows are one chest reached from two roots).
4. `mazeForcedPush`, `mazeLinks`, `mazeFeatureEditHalf` read `probe` only. `raised_from` passes them unread (a comment was added
   in `mazeFeatureEditHalf`).
5. Changed files: in `seedling_playthrough_maze/AP_1` only the three chest rooms' sidecars change (`level_11__r0c2`,
   `level_25__r2c7`, `level_38__r0c9`), with 0 AP-rule changes (`runs/rules-census.txt`, the last block). No lab library file
   changes.

**Played vs derived.** The test steps the engine from each side of every chest holding every real item: only the step north from
below opens it. Mutants: without `raised_from`, the deriver raises it from the north; without the entry gates, the engine opens
it from the north.

## 4. Part 2: the three rows

**Design: an event CREDIT.** The credit is a second AP event location, `<event> (from <side>)`. It holds the SAME item, with the
same `event_id` / `event_kind` / `obstacle` / `action`, its own `side` and rule, `across: []`, and `credit_of: <event name>`
(`seedlingObstacleEvents.eventCreditAt`). The compiler mints the item once and counts it per location (`max_count` 2, pool 2); any
other reuse of an item name still throws.

Rejected designs:
- Moving the event's location: it changes the rule's strictness for every other user.
- A `CanReachRegion` term: not in this rule vocabulary, and the certifier's `holds` cannot read it.
- A new region: structural, and it would move other rows.
- A credit with a non-game_state kind: it would auto-collect.

**Every reader of the event name:**
| Reader | What it does with a credit |
|---|---|
| Runtime collector (`runtimeEventsOf`) | skips it: one event per flag, the event's own location, collected once from either side (mutant pinned) |
| Exporter / compiler | one item, counted per location |
| Sphere log / spoiler | two lines, one item (above) |
| Saved rules (`worlds/seedling_playthrough`) | `Locations.py` +2 rows; `Rules.py` drops the two stairs rules (`True_`) and adds the 2 credit rules; `__init__.py` maps each credit to its event item. Seed 1 generates with it (the spoiler above) |
| Certifier (`certifyPlaythroughMaze`) | an event row is "reach ANY of its places, holding that place's rule"; an event's rule is the Or of its places' rules; a credit is priced by its event's rows, never "not priced" (3 mutants) |
| Maze preset (`neededEvents`) | keeps a credit with its event, by item (mutant) |
| Maze runtime (`mazeObstacleEvents`) | unchanged: it checks the event's own location. Its test now also drives each credit: the event, opened from the credit's own region (its near-side entrance: L60 (9,5), L101 (9,5)), is reported once under the event's name on hand play, replay and the visualizer's walk |
| Playback map (`runtimeEventsOf`, `vanillaArmPlaybackMap`, `realRoomPlaybackMap`) | a credit is the map's fourth class, `credits`, never an `events` row, so the collector (which reads `events`) still collects the event's own location once. `resolveSeedlingAtlasGoal` walks a credit as its event's clear-tag, anchored in the credit's own room. Every location is accounted for: entries + refusals + events + credits (2 mutants) |
| Maze region map (`mazeLocationTiles`) | a credit sits on its event's tile, after it (unit row + mutant) |
| Dark-trap census (report only) | a credit stays at its own side's piece; its variant moves are the old pin again |
| `eventRoute` / `surveyRoute` `gameStateEventsOf` | skip credits: the route planner and the survey still break the event at its own location (Part 2b). Earning it from the credit's side in play is unwitnessed on the bot |
| `sidecarIssues` | a room's payload is not asked to carry a credit (no runtime checks one) |
| Divergence legs' route carry | an event's flag is collected at the earliest of its places; a credit's leg never carries its own event (by item; unit row + mutant) |

**Derived, no level literals.**
- L60: `encounterLockCredits`. An encounter lock whose `through` arm opens it ACROSS the cut (`encounterLocksOf`, verdict
  `across`) gets a credit in each sub-region its across-stances stand in, other than the event's place, priced by the arm. Only
  L60 qualifies (L71's lock has `through.event` false).
- L101: `pocketSeal`. A pole whose stance stands in a pocket sub-region other than the event's place, with nothing there
  already crediting it, gets a credit priced by the arm.
- The same seal frees a pocket door when the gate it carries is already implied by every other way into or out of the
  sub-region beyond the pocket. For the way out, it is also implied by an internal crossing from the event's place that costs
  the arm. That is the L101 ↔ L102 stairs (`r4c2 → r4c9` costs `And(GSF, GS, Sword)`, which implies the Spear).

**`L101 flag 0`'s other users.** At the base, its only AP users were the two stairs exits (`runs/rules-census.txt`). After the
change no AP rule asks for it; it is still produced (both places) and opens the DarkTrap in the maze world. `r4c9 ↔ r4c2` does
not name it and is unchanged.

**Outside the table: L65 (not landed).** The general seal also passes L65's two pocket doors (`level_63__r6c9 ↔ level_65__r0c8`,
the `Or(L65 flag 0, Ghost Spear)` conjunct). The landing restricts freeing to a pocket that also gets a credit, a derived
condition; L65 gets none, because its stance is in the event's own place. So both doors keep their gates, and the producer prints
them as `NOT LANDED`. Patch and rows: `patches/L65-pocket-doors-not-landed.md` (UNWITNESSED; a maintainer ruling plus a tape would
land it by dropping `&& seal.credit`).

## 5. Generated files and the table

- One `regen-seedling.mjs --write` (`runs/regen-write.log`). WROTE: rules, partition, world, template, host-settings, seed1
  (byte-identical to the stale-table run), maze, er, sphere-order. After Part 2b, `regen-seedling.mjs` (check) is OK on every step
  (`runs/regen-check-after-2b.log`).
- **census: STALE**, `campaign-frontier.json: sources` (it pins the playthrough rules md5). I did not run `--write-frontier`: it
  needs CI survey data. The planner refreshes it from a survey run.
- **Derived-rule table:** I could not dispatch (see §7), and a probe dispatched at the pushed Part 2 commit would have read the
  OLD maze preset. So I ran `probe-seedling-derived-rules.mjs --shards=2` in the container on the regenerated maze
  (`runs/derived-probe-off.log`) and copied its `seedling-playthrough-derived-rules.json` over the committed table, then ran the
  chain.
  - Inputs: payloadMd5 `6ea31cbe` → `2876fde7`, engineMd5 `8934cb32` → `c3d08d8e`, witnessMd5 unchanged.
  - Rows 98 → 99, regions 47, excluded 3 → 2.
  - **One verdict moves:** `level_102__r5c9|level_102__r5c9 -> level_101__r4c9` leaves the exclusions (it named L101's pole, a
    sharedBinding) and enters as `True_`, the licensed free stairs. **This owes the tile-primitives designer review.**
  - `refresh-seedling-derived-rules.mjs --check`: OK, fresh and on count.
- **engineMd5** `8934cb32587176e62843ea8bb37d21f7` → `c3d08d8ecbc40798ea7890e77250bb79`. Two files of the closure changed:
  - `tileSpike/deriveTileLogic.js` (Part 1): reads `raised_from`; the closure md5 was `bed98efe…` in between.
  - `tileSpike/certifyPlaythroughMaze.js` (Part 2): an event's places and its Or'd rule.
  - `HAND_RULE_ENGINE_MD5` was re-recorded. `VERIFIER_SOURCE` was re-recorded, NOT bumped: the hand-rule check does not call the
    certifier, and the deriver change touches only chest events, which no stored hand-rule verdict covers. No mazeHandRule check
    or lab library verdict changes (`mazeHandRule.test.js` 149/149).
- The four expected files were re-recorded, each with its reason in its `$comment`:
  - Vanilla OFF and ON: `certifier.problems` 7 → 1, `sharedBinding` 176 → 174, `table.rows` 98 → 99, `table.excluded` 3 → 2.
  - ER OFF and ON: the six problem rows were removed.
  - The ON numbers come from the nightly rule-k-dstar-on job's own steps, run in the container (`runs/on-1…on-4`;
    `probe-rule-k-dstar-on.mjs` ALL CHECKS PASSED).
- `docs/json/developer/procgen/seedling-derived-rules.md` holds no counts, so it did not change. `maze.md` describes
  `raised_from`, the credits and the closed walk-ins, and the procgen reference was regenerated (`--check`: all match).

## 6. Censuses and gates

**AP rules, base → HEAD** (`runs/rules-census.txt`). Exactly 6 changes in each of `seedling_playthrough/AP_1`,
`AP_14089154938208861744`, `seedling_er/AP_1` and `seedling_playthrough_maze/AP_1`:
- the two stairs exits → `True_` (in ER the shuffled pair `level_101__r4c9 ↔ level_20__r1c4`);
- the two credit locations;
- the two event items' `max_count` and pool counts 1 → 2.

Part 1 alone: 0 changes.

**Reachable checks** (`runs/reach-census.txt`, 1500 item sets per preset, the empty set and the whole pool included): no set loses
or gains a check or a region, in any of the four presets.

**Certifier**, whole game:
| Arm | Base | Now | Which rows |
|---|---|---|---|
| vanilla OFF | 7 / 32 / 0 | 1 / 32 / 0 | `derived-probe-off.log` |
| vanilla ON (rule-k-dstar) | 7 / 38 / 0 | 1 / 38 / 0 | `on-3` |
| ER OFF | 7 / 32 / 0 | 1 / 32 / 0 | `er-certify-off.log` |
| ER ON | 7 / 38 / 0 | 1 / 38 / 0 | `on-4` |

The six rows that go are the L11, L25 ×2 and L38 chests and the L60 and L101 events. The row left is L16 r3c7 → L17 (ER: →
`level_98__r3c3`) [Fire]. No new problem and no new accepted row.

**ER sweep, seeds 1–6** (`runs/er-sweep-seeds-1-6.txt`, one process per seed, base worktree vs HEAD): all PASS, before and after.
Swept 92/92 → 94/94: the two credit locations. The digests move, because they hash the location list.

**Tests.**
- Bounded vitest over every default-tier file that reads the Seedling presets or imports a touched reader: 179 files, 3774
  tests, all green (`runs/vitest-preset-readers.txt`). `romAtlasLevel.test.js` is excluded: it needs the `nesRom/engine`
  submodule, and it is red at the base in this container too.
- The slice's own files are green as well.
- `node --check` on every touched file: clean.
- The guard tests on plans-path references: green.
- The intermediate commits read presets that only the regeneration commit brings, so the tip is the green point.

**Mutants** (`runs/part2-mutants.txt`, 13, all RED):
- `pocketSeal`: the arm-crossing clause, the already-credited clause, both `sealImplies` branches.
- Freeing without a credit.
- No encounter credits; no pole credits.
- The compiler's credit branch.
- The certifier: own place only, credit not priced, rule overwritten instead of Or'd.
- The runtime collecting a credit.
- `neededEvents` by name.

Part 1's mutants are in `chestOpensFromBelow.test.js` and `runs/part1-mutant-old-preset.txt`.

**Pins re-recorded because the leg list or reach moved** (each with its reason in place):
- `divergence-door-leg-keys.json` 782 → 784 (the two credit legs; nothing goes, order kept).
- `seedlingDivergenceLegs`: 41 → 39 gated legs (L102's arrival from the free stairs).
- `lostEvents.test.js`: its "one event, several rules" example moves from L101, now asked by no rule, to L112's rock lock.
- `deriveLevelWorldLogic.test.js`: two credits unchecked without the Spear.
- `seedlingErProducerDecoupling`: the moved departure is now read in `freed`.
- `deriveLevelWorldLogic.slow.test.js` (commit `f29f6f34`): L60's own-event skips 44 → 56 of 144, because the lock event has
  a second place.
- Commit `b4b208c1`:
  - `seedlingCompositeMap`: events 41 → 43 (the two credits, on their events' obstacles).
  - `seedlingErDoorCensus`: gated 66 → 64 and gatedLandingEvent 17 → 16 (L101's stairs, now free); its two stairs rows go.
  - `mazeDerivationStatus`: the corpus `rule_gate` 86 → 85 (maze room L102 loses its gate on the stairs to r4c9).
  - The derived-rule expected files: `measuredAt` = `ad06681470`. That is the commit whose tree the container probe measured;
    the pin test asks for a SHA.

## 7. CI and what I could not do

- `gh workflow run` is refused from this session (HTTP 403, "Resource not accessible by integration"). **The planner owes:**
  - the train-tier dispatch: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/rules-near-side-fixes-8xv7w6 -f train_only=true`;
  - a `test-templates.yml` dispatch;
  - the campaign-frontier refresh.
- At `ad066814` the push started unittests `50887769117` (success), type check `50887769130` (success), Analyze modified
  files `50887769193` (success) and JavaScript Unit Tests `50887769236` (cancelled by the next push).
- At `f29f6f34`: unittests `50894173583` (success). JavaScript Unit Tests `50894173610` FAILED: 8 test files over its 3 shards.
  Each was a reader of the credits or a pin this slice moved, and all are fixed in `b4b208c1` (§6, pins).
- At the last code commit `b4b208c1`: see §8.
- The slow tier run here: see §8.
- Environment: the container's venv had `bsdiff4` 1.4.4, and `Generate.py` (seed1) needs 1.2.6, so I installed `bsdiff4==1.2.6`
  in the venv (not tracked).
- No personal-info override was used.

## 8. Late results

- **CI at the last code commit `b4b208c1`:**
  - unittests `50901356196`: success.
  - JavaScript Unit Tests `50901356193`: success, every job: the 3 Vitest shards, the 4 slow shards, the headless procgen
    gates, the producer `--check`s and every browser gate shard. The train tier is skipped on a slice push, as designed;
    the planner owes the train-tier dispatch.
- **The slow tier, run here one file at a time** (`runs/slow-tier-preset-readers.txt`, plus the files named in §6). Green:
  - `deriveLevelWorldLogic.slow` 2/2, after its pin (`f29f6f34`);
  - `sphereOrderLevels.slow` 34/34;
  - the maze slow files: `mazeExitPocket` 2, `mazeExportDerived` 1, `mazeHandRule` 6, `mazeLoadedRoomDoor` 1,
    `mazeObstacleMemoryRoutes` 8, `latchSandwich` 2;
  - `pitLandingPick` 5, `seedlingGenGoalChestPipeline` 42, `seedlingGenKeyGateColours` 6, `presetDefs.generate` 28.
- **The bounded run after `b4b208c1`:** 20 files / 418 tests green. They are every reader of `runtimeEventsOf`, the playback
  controller and mount-key tests, the touched files, and `mazeHandRule` with the plans-path guards (151).
  `refresh-seedling-derived-rules --check` is OK, and so is `generate-procgen-reference --check`.
- **Still owed, by the planner:**
  - the train-tier dispatch;
  - `test-templates.yml`, the browser tests, including the Seedling playthrough spoiler test with the two credit lines;
  - the campaign-frontier refresh;
  - the designer's review of the one moved table verdict (`level_102__r5c9 -> level_101__r4c9`, now `True_`).
  - Optional: how the tracker should show a credit (§2).
