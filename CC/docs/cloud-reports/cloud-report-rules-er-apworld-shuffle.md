# Seedling's staircases can be shuffled inside the APWorld (`rules-er-apworld-shuffle`)

Base: `origin/main` = `cb1f205ed52b20eb558e7a9d677666b585986e36`. **Last code commit: `25cde0dd43042dec9f5d7c0bd685b30efb3c64c7`.**
Evidence: `rules-er-apworld-shuffle-evidence/` beside this file. This slice asks no question of the game, so there are no GAME YES / NO rows.

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Is the option in the world, and does a regeneration keep it? | **Yes.** `shuffle_staircases` ("Shuffle Staircases"), off by default. The producer writes it, `world_generator` builds it; the whole chain was regenerated and every `--check` run since is OK | § 1 |
| 2 | Is the pool derived? | **Yes**, from the entrance-shuffle classifier: 25 pairs, the pinned pair near the start left out. No coordinate is typed, L16's included | § 1; `seedlingApworldShuffle.test.js` |
| 3 | Can coupling be turned off? | **No.** `True` is written into the one call, no option or field reaches it, the generator refuses a `coupled` field, and the finished layout is read back | `test_no_caller_can_turn_coupling_off`, `test_mutant_an_uncoupled_shuffle_stops` |
| 4 | Without randomized items? | **Stops in `generate_early`**: "Player1: shuffle_staircases needs randomize_items: turn randomize_items on, or turn shuffle_staircases off." | § 2 |
| 5 | Draw again? | **Yes**, at most 200 layouts, seeded. About 1 layout in 6 is accepted | § 3 |
| 6 | Spoiler? | **Lists the 25 pairs**, e.g. `Level 000 - stairs down at 32,192 <=> Level 099 - stairs up at 48,96` | `spoilerPairs` reads them back for every sample seed |
| 7 | Sample check? | **`scripts/procgen/sweep-seedling-apworld-shuffle.mjs`**. Proposed nightly: 12 seeds, 3 certified, about 7 minutes | § 4 |
| 8 | Option off: is seed 1 the base's? | **Yes.** Sphere log byte for byte; rules, spoiler and `.archipelago` identical once the option itself is taken out | `option-off-diff.txt` |
| 9 | Option on, 40 seeds? | **40 of 40 generate, 0 failures** (seeds 2–41). Redraws: mean 5.5, median 3, most 23. 2.7 s a seed | `sample-40-seeds.txt` |
| 10 | Generated rules = the JS recompile? | **All 40 seeds**, 708 rules each (707 in seed 33, where two staircases join the same two places) | `sample-40-seeds.txt` |
| 11 | Mutants red? | **All three**: uncoupled shuffle, pinned pair in the pool, staircase rule that charges its arrival | § 5 |
| 12 | Other worlds? | **None changes**: every committed generated package regenerates byte for byte | `check-worldgen-package-freshness.py` |
| 13 | CI at the last code commit | unittests and JavaScript Unit Tests **green**. ⚠ `test-templates.yml` and the train tier: **not dispatched** (HTTP 403), the planner must | § 6 |

## 1. How it is built

- **Producer** (`make-seedling-playthrough-rules.mjs`, `staircaseShuffleEffect`): takes the staircase census of the atlas (`IN_SCOPE_CLASSES`, `OPPOSITE`), the classifier's pins, and the AP exit each staircase compiled to, and writes an `entrance_shuffle` entry in `world.option_effects`. It refuses by name a staircase whose AP exit also carries another door. Only the original layout's compile gets it, so `seedling_er` and the maze preset are unchanged.
- **`world_generator`**: a third `option_effects` kind, `entrance_shuffle`. The mechanism is one static file, `ext_template/_entrance_shuffle.py`, copied into a package that declares the effect. A toggle can also carry a description, which goes into the yaml template and the world's game page.
- **World**: `connect_entrances` calls `entrance_rando.randomize_entrances`, two-way, stairs down to stairs up. No rule, room or solver changed.
- `apworlds/` holds no Seedling package, so nothing needed repacking.

The census's one failure in 12 was **seed 1**, and it was not bad luck: seed 1 is this world's canonical seed, which always turns `randomize_items` off. With the default `use_canonical_options`, seed 1 now simply gives the original game. With that turned off, it stops with a sentence saying to use another seed.

## 2. What a player sees

The option text says: every staircase down is joined to a random staircase up, going back takes you where you came from, one pair near the start stays, it needs `randomize_items`, seed 1 always gives the original game, and the web client can't play a shuffled seed yet.

## 3. Drawing again

A layout is refused when either is true:

- with only the starting items, the start reaches fewer locations than in the original layout (3). This is the frontend's EARLY-SPHERE bound on sphere 0;
- with all of this world's items, some location can no longer be reached.

Both read this player's world alone, so other worlds can only add to them.

**What it can't catch:**
- the other half of EARLY-SPHERE (a needed item among the first locations), because the items aren't placed yet;
- a fill that gets stuck later because of item placement, plando, or local or excluded locations. Archipelago then stops with its own FillError.

**The check buys a better opening, not fewer failures.** With it switched off, 500 of 500 seeds still filled.

| In-process runs (`fill-trials.py`) | Result |
|---|---|
| Alone, full accessibility, 500 seeds | 500 OK; mean 5.5 redraws, most 35 |
| Same, redraw check off | 500 OK |
| Alone, minimal accessibility, 200 seeds | 200 OK |
| Beside a second Seedling, full, 100 seeds | 100 OK |
| Beside APQuest, Yacht Dice, Hollow Knight and Seedling | 39 of 39 OK (stopped by my time limit, of 100 planned) |
| ⚠ Minimal player beside a full Seedling, 100 seeds | **66 FillErrors with the shuffle, 74 without** |

⚠ The last row is an existing problem, not the shuffle's: every item of this world is a progression item, and mixing the two accessibility settings leaves the fill without room. It is worth its own slice.

## 4. The sample check, and what the nightly must run

Per seed: `Generate.py` in a scratch player folder, the spoiler's pairs against the pool and the exported connections, every exported rule against the producer's compile of the same layout, the maze certifier, and the beatability walk. It exits 1 on any problem not excused by name.

**Excused by name:** only the two freed arrivals (`OPEN_TURN_ROUNDS`), L16 r3c7 and L5 r1c1. They are read from the producer, not typed, and only on the stricter side, on a staircase of that layout. Seeds 2–5 were certified: 32 or 33 accepted rows, no other problem.

Time here (4 cores): 25 s setup, 6.7 s a seed, about 100 s more for a certified one.

**The planner arranges** (I did not touch `.github/`), in a job with Node, `npm ci`, the six frontend submodules and Archipelago's Python requirements installed:

- every night: `node scripts/procgen/sweep-seedling-apworld-shuffle.mjs --first=<a number that moves each night, 2 or more>`. The defaults are 12 seeds, 3 certified;
- when the rules, atlas or `world_generator` change: `… --seeds=4 --certify=1` (about 2½ minutes).

A `check-*.mjs` name would have made it a per-push gate of the headless JS job, which has no Python packages. My first push went red there, so the script is named `sweep-…`.

## 5. Mutants

| Mutant | Goes red in |
|---|---|
| Uncoupled shuffle | Python: `RuntimeError … not coupled`; sample check: `joined … one way only` |
| Pool with the pinned pair | generator: `is both shuffled and fixed`; sample check: `is not a staircase of the pool` |
| Staircase rule charging its arrival (Swim, on an exported seed) | sample check: `the generated rule is stricter than the JS recompile's` |
| Redraw check off | Python: some openings are smaller than the original's |

## 6. Gates

CI at the last code commit `25cde0dd`:

| Workflow | Run | Result |
|---|---|---|
| unittests | 51159323598 | success |
| JavaScript Unit Tests | 51159323563 | success; vitest 39636 passed, 7 skipped, 0 failed; slow tier 889 passed; producer checks, headless and browser gates green |
| type check, Analyze modified files | 51148713183, 51148713133 | success, at `be355e67` (no Python changed after it) |
| `test-templates.yml` | none | ⚠ **403 on dispatch: the planner must run it** |
| train tier (`unittests_frontend.yml`, `train_only=true`) | none | ⚠ **403 on dispatch: the planner must run it** |

`25cde0dd` changes one test line, one doc link and the generated docs after `be355e67`, where the full run had 4 red vitest tests, all mine (three link-count pins, one typed count in a test). The 40-seed sample ran at `b30a7222`; after it only the script's name, defaults and header changed, plus docs.

Run here instead of the missing two: the in-app spoiler test for `seedling_playthrough` seed 1 (passed), and one train-tier file, `seedlingErStaircaseRules.train.test.js` (3 of 3).
Also here: `node --check` on the touched JS, the touched vitest suites, 59 Python tests for this option, the generator's option effects and package freshness, 120 for the embedded rules, and `regen-seedling --check` for rules, world, template, host settings, sphere order and census.

**Landing:** `origin/main` has moved to `1c520afe` since my base. A trial merge conflicts in two generated files only, `docs/json/developer/procgen/README.md` and `frontend/modules/procgenDocs/generated/docsIndex.js`: rerun `generate-procgen-reference.mjs`. Main also changed `world_generator` (it merges cleanly, but I did not test the merge), so rerun `regen-seedling --check` and the freshness check on the merged tree.

Container notes: `requirements.txt` pins a `bsdiff4` older than the one the bootstrap installed, so I ran with `SKIP_REQUIREMENTS_UPDATE=1`, and I installed pytest into the venv. No submodule pointer moved. `PERSONAL_INFO_GUARD` was not used. WASM_PAGE is `seedling_bot_ap_p4h` (nothing here used it).

## 7. The next slice: playing an APWorld layout on the web

What it needs:
1. **The layout in slot data**, as pairs of AP exits (`world._entrance_shuffle_pairs` holds them).
2. **The exporter's `entrance_randomization` block** and each exit's `er` field, in the shape `annotateEntranceRandomization` writes. The exported exits already have the right `connected_region`.
3. **Room data that follows**: the exported sidecars still give each staircase its original level and landing.

What blocks it:
- ⚠ **A shuffled room sends no rules** (`worldgen_rules_omitted`, with the reason), because the package's file describes the original staircases. The client prints the reason, but if it has a local Seedling Playthrough preset it uses that one, **with the original staircases, so its logic is wrong** (read from the client's code, not run). Until the next slice the client should refuse such a room.
- **Exit names stay original** ("level_4 -> level_5__r1c5" may lead elsewhere). A layout can't be read from the regions alone, because some regions hold several staircases; use the pairs.
- **Universal Tracker** regenerates the world and should then draw another layout, unless it is given this one from slot data (not run).
- **The maze** still can't take shuffled stairs: L16's armed lane holds the player there (known since `rules-er-arrival-charges`).
