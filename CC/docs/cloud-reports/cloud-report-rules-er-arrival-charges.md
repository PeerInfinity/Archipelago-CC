# Cloud report — `rules-er-arrival-charges`: no shuffled staircase carries a rule of the place it lands on

Slice `rules-er-arrival-charges` (cloud, BUILD). Base `origin/main` = `a8ae00535ad8711e774642fabca44771213fbec5` (contains
`rules-near-side-fixes`; both L101 stairs exits are `True_` in the base presets). Last code commit: **`b3b85a4c81faa03e52cc380c94f98f46ae0844f0`**.
WASM_PAGE of the preset: `seedling_bot_ap_p4h/game.html`, wasm submodule `51e1e57a0e`. No game run was needed: the two witnesses exist.

## Answer table

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Are the arrival charges of L5 and L16 gone, by a derived condition? | **Yes.** `arrivalTurnsRound` (§ 1). L12 → L5 r1c1, L17 → L16 r3c7 and L16 r3c7 → L17 are free. L5 r1c1 ↔ r1c5 keeps Swim; every way from L16 r3c7 into L16 keeps the cut | `runs/producer-free-kept.txt` |
| 1a | Does a player really get back out at L5? | **GAME YES**: `up`, back in L12 at t8, 0 deaths; idle, drowns at t31 and returns to the same tile with no loss | history repo, `cloud-report-rules-l5-water-arrival.md` rows 1–1e. The model walk here says t8 too |
| 1b | And at L16, with no hit? | **GAME YES**: `down`, back in L17 at t6, 0 hits; standing still is hit at t6 | `fixtures/chaser-witness/arrowlane-l16-arrival-down.json`. The model walk says t6 too |
| 2 | Arrivals outside the pool that fit too? | **6 crossings, all unchanged**: five teleporter arrivals in water, and L63 → L65's pocket (§ 2) | `runs/producer-free-kept.txt`, `runs/other-landing-gates.txt` |
| 3 | Is every shuffled staircase's rule its departure part, whatever it is joined to? | **Yes**: default-tier test on 3 layouts, train-tier test on all 25 matchings (each of the 25 × 25 pairs once, both directions) | default tier green in CI; train file run in this container: 3 passed, 272 s |
| 4 | Is a free arrival safe, for every pool arrival? | **Yes**: 0 checks differ over 1218 item sets, on vanilla and 4 shuffled layouts; only the arrival regions themselves are added | `data/safety-*.json`; what the check can't see is in § 4 |
| 5 | Do only the named rule rows change? | **Yes**: 3 rows per preset, nothing else | `runs/rule-row-diff.txt`, § 5 |
| 6 | Certifier, both arms, OFF and ON | **Every new row explained**; all are the two freed crossings, and the maze is the stricter side | § 6 |
| 7 | ER sweep, seeds 1–6, before and after | **12 of 12 PASS; no seed's shuffle changes** (same placements, same digest) | `runs/er-sweeps.txt` |
| 8 | Are seed 3's three false certifier problems gone? | **Yes** (L37 r0c18 → r8c36, r12c6 → r8c36, r8c36 → L101 r4c9). `rules-near-side-fixes` freed L101's stairs, which removes their cause | `data/certify-seed-3.json` |
| 9 | CI | **Green at the last code commit** for JavaScript Unit Tests, unittests and type check. ⚠ **Train tier and `test-templates.yml` NOT RUN: the planner must dispatch them** (403 from here) | § 7 |

## 1. The condition, and why it is sound

An arrival charge G, with its twin on the door back, is dropped when all of these hold (`make-seedling-playthrough-rules.mjs`):

1. **SEALED.** Every location in the arrival's sub-region, and every way out of it except the door back, already costs at least G.
2. **DOOR.** The landing stands beside exactly one door (the game's return-spawn pair), in the same sub-region.
3. **BACK.** The physics model, with no items and one direction held from the first tick, takes that door before any hit or death
   (`turnRoundWalk`: L5 `up` t8, L16 `down` t6).
4. **POOL.** The landing's door and the door back are staircases of opposite classes (`IN_SCOPE_CLASSES` / `OPPOSITE`, the shuffle's own).

Without G, the freed state adds one sub-region to what the rules reach and nothing after it. In a coupled layout the door back leads
to where the player came from. No rule in these presets asks for a region by itself (the rule kinds are `True_`, `Or`, `And`, `Has`).
The no-hit ruling stands, because BACK allows no hit.

SEALED is read on the atlas and **checked again on the compiled rules** (`unsealedTurnRounds`). The producer and the ER compile both
refuse by name if a room edit or a new gate opens a cheaper way out.

⚠ **It needs coupled stairs.** With an uncoupled join, a free arrival does open new checks (the "kept door" lines in `runs/safety-*.log`,
for example 382 of 1218 item sets at L5 in cyclic-1). The APWorld option must stay coupled (TWO_WAY).

## 2. Outside the pool: fits, unchanged

| From | To | Rule kept | If it were freed |
|---|---|---|---|
| L52 `teleporter@0,112` | L51 r14c6 | Swim | free (`right`, t8) |
| L52 `teleporter@112,0` | L54 r27c8 | Swim | free (`down`, t7) |
| L53 `teleporter@144,240` | L54 r1c8 | Swim | free (`up`, t8) |
| L53 `teleporter@208,64` | L48 r7c0 | Swim | free (`left`, t8) |
| L98 `teleporter@112,192` | L93 r5c7 | Swim | free (`up`, t8) |
| L63 `teleporter@128,304` | L65 r0c8's pocket | (L63 flag 7 or Ghost Spear) and (L65 flag 0 or Ghost Spear) | the L65 part would go; the L63 part is the departure's own pole |

These are model walks only: **UNWITNESSED** on the game. No obstacle, lock, button or talk landing fits.

## 3. The tests

- `seedlingErStaircaseRules.test.js` (default tier): vanilla and two cyclic matchings, so three different staircases land on every arrival.
  Mutants: the Swim charge put back at L5 and the cut put back at L16 each go red and name that arrival. A staircase that needs its own
  arrival charge fails with `the ARRIVAL beside … charges …`. An arrival no free staircase ever lands on is reported, not assumed.
- `seedlingErStaircaseRules.train.test.js` (train tier): all 25 matchings.
- Updated: the tests and docs that cited the 2026-11-10 ruling for these stairs. `doorwaysBesideLanding` still gates the door back of an
  arrival that does **not** turn round; the decoupling test holds that with the condition switched off.

## 4. The safety check, and its blind spots

`tools/safety.mjs`: each pool arrival is joined to the start region, once charged and once free, items held fixed.
Layouts: cyclic-0 (vanilla), cyclic-1, random-1, random-2, random-3.

| Mutant (in both arms) | L5 r1c1 | L16 r3c7 | L101 r4c9 (its earlier charge) |
|---|---|---|---|
| a free way past the hazard | seen in random-1, random-3; **NOT SEEN** in cyclic-0, cyclic-1, random-2 | seen in all 5 | seen in 4; **NOT SEEN** in random-1 |
| a free door to the goal region | seen in all 5 | seen in all 5 | **NOT SEEN** in random-1 |
| a free check in the region | seen in all 5 | seen in all 5 | **NOT SEEN** in random-1 |

- L5's far side is already reachable without Swim in the three layouts where its crossing mutant is missed, so no check can move there.
- In random-1, L101 r4c9 is already reached whenever the test asks, so charged and free are the same state.
- For every other arrival nothing was charged, so charged equals free by construction and **the check says nothing about them**. The pool
  test (§ 3) is what covers those.
- The compile guard refuses every L5 and L16 mutant, the unseen ones included.

## 5. Rule rows, old against new

| Preset | Row | Old | New |
|---|---|---|---|
| vanilla (AP_1, seed 1, maze) | L12 r13c6 → L5 r1c1 | Swim | free |
| | L16 r3c7 → L17 | cut | free |
| | L17 → L16 r3c7 | cut | free |
| ER | L100 r2c3 → L5 r1c1 | Swim | free |
| | L16 r3c7 → L98 r3c3 | cut | free |
| | L98 r3c3 → L16 r3c7 | (weapon or 2 Shields) and cut | weapon or 2 Shields: L98's own departure part |

**Derived-rule table: it moves by one row** (99 → 100). L17's landing from L16 is admitted without the cut now, so `Level 017 - Chest` is priced
over its whole axis and enters as `True_`, the rule it already had. ⚠ That is a moved verdict: it owes the tile-primitives designer review.
`HAND_RULE_ENGINE_MD5` does not move.

## 6. Certifier (problems / accepted / threw)

| Arm | OFF before | OFF after | ON before | ON after |
|---|---|---|---|---|
| vanilla | 1 / 32 / 0 | 22 / 33 / 0 | 1 / 38 / 0 | 22 / 39 / 0 |
| ER | 1 / 32 / 0 | 13 / 33 / 0 | 1 / 38 / 0 | 13 / 39 / 0 |

- **Gone:** L16 r3c7's stairs holding Fire (a walk-in row). The rule no longer names the cut.
- **New, vanilla:** 16 rows for L17 → L16 r3c7, one per set of {Fire, Spear, Swim, Sword}, "the arrival stands in an armed lane"; 6 rows for
  L12 r13c6 → L5 r1c1, one from its own entrance and five walk-ins.
- **New, ER:** 13 rows, all L98 r3c3 → L16 r3c7.
- **Accepted, +1 per arm:** L17 → L16 r3c7 (every way into L17 needs the cut); in ER, L100 r2c3 → L5 (every way into it needs Swim).
- **Why:** the maze does not model a turn-round and keeps those two arrival cells shut. It is stricter than the rules, never looser. I did not
  change the certifier (the projection is outside this slice, and it is in the engine md5). The rows are pinned by name (`OPEN_TURN_ROUNDS`).
- **Follow-up to consider:** a turn-round in the maze projection would close all of them.

## 7. Gates and disclosures

- `regen-seedling.mjs --write`: all nine producers WROTE, census OK (`runs/regen.log`). `--write-frontier` was not used; `campaign-frontier.json`
  has its playthrough-rules md5 edited by hand, as `ebc17915` did.
- CI at `b3b85a4c81`: JavaScript Unit Tests run 51006980128 success (39,248 passed, 7 skipped, 0 failed; slow tier 889 passed; browser gates,
  headless gates and producer `--check`s green); unittests run 51006980126 success; type check run 51006980101 success.
- **Not run:** the train-tier dispatch and `test-templates.yml`. This session's token may not dispatch workflows (HTTP 403).
- Train files run here instead, each green: `seedlingErStaircaseRules.train` (3 tests) and `tileArrival.train` (2 tests). The scripted sample in
  `deriveLevelWorldLogic.train` was **not** run; only its native half was (0 problems).
- The calib tier's per-level certifier was run for L5, L16 and L17 only (green); L12, whose six open rows it also pins, was not run there.
- `PERSONAL_INFO_GUARD` was not overridden. No submodule pointer moved.
- Two slips, both fixed before any number above was taken: the "before" sweeps of seeds 1–3 were first started twice at once and were rerun
  clean, and the first safety run compared L16's own door against its partner's rule.
- `tools/censusLib.mjs` and `tools/certify-seed.mjs` are copies from the census evidence in the history repo.
