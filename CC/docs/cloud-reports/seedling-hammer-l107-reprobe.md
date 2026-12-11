# seedling-hammer-l107-reprobe — the L107 crusher under `PARTIAL_DODGE_REPROBE`

Slice `seedling-hammer-l107-reprobe` (planner `seedling-hammer-phase-planning-25`). ⚖ The user approved it on 2026-12-10:
*"(c) L107 fix (Recommended)"*. The brief: measure first; land any change switch-guarded OFF.

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off8` @ `942ff62b89`. The branch was cut from it and has not been rebased.
- **Branch:** `claude/seedling-hammer-l107-reprobe-0rgcv5`.
- **Commits:**
  - `8cdbcd87`: the rows, their fixture and the first evidence;
  - then this report, with the census evidence.
- **Head:** this report's commit. The chat message names its SHA.
- **Planner follow-ups:** none arrived.

## 2. The answer first

**Class (a) → (b): the re-probe is over-strict on this leg, and the cause is the danger model's crusher predicate. No
switch.** This is a FIDELITY hand-over with rows, and no model edit (§9).

**The one thing to know first:** in L107 the room's `pulser@80,32` shoves `pushableblockfire@64,32` west to x 48 over the
first 34 ticks of the visit. It stays there, directly under `crusher@32,0`'s right half.
- The run's own crusher (`levelRun` → `crusher.stepCrusher`) scans lane S, sets its charge, and **cannot take its first
  1 px step**. It never leaves its park.
- The danger predicate (`dangerMap.crusherDanger` → `crusherBait.crusherSightDanger`) asks only "lane + clear sight
  line". It prices every one of the 52 ticks the OFF walk spends in lane S as a trigger.
- OFF, nobody asks: the ladder's beam **lane walk** is kept as a progress partial naming the crusher, driven 319 ticks,
  and the rest is walked unprobed.
- With the re-probe, the rest is probed from the stall's end and meets "the crusher's trigger lane" on the next sample.
  No rung handles a crusher, so the ladder is EXHAUSTED.

**Numbers** (node, the page's captured request, page budgets 640 → 2560; arrival phases d 0–179):

| arm | solved (hitless) | refused |
|---|---|---|
| defaults | **180 (180)**, 328–389 t, ≤21 work | 0 |
| defaults + `PARTIAL_DODGE_REPROBE` | 0 | **180**, all at `crusher:crusher@32,0` (trigger lane S), work 312–388 |
| + re-probe + a prototype "jammed charge is not a trigger" check (not applied) | **180 (180)**, the **same plan** as defaults at every d | 0 |

- **Game:** the defaults plan is GAME YES ×2 on the wasm page `seedling_bot_ap_p4h` (382 t and 334 t, `roomHits.max 0`,
  no divergence).
- **Census:** over the 115 legs in rooms with a lava chain, beam tower or spinning axe, the re-probe moves **one** leg,
  this one (§7).

## 3. The reproduction (measured)

**Request.** `probe-seedling-divergence-sweep.mjs --page=seedling_bot_ap_p4h --capture-requests`, mode bare, defaults.
The leg list was `seedling-divergence-legs.mjs --presets=seedling_playthrough --carry-route-flags --stage-edge-events`
(920 legs). The page row was `done`, 382 t, `roomHits.max 0`, `divs []` (`page/sw-l107-def.jsonl.gz`).

**Node, d 0** (`tools/solve.mjs`, `tools/arm.sh`):

| arm | result |
|---|---|
| defaults | ok, 382 t, 0 hits, L102, work 19, verbs `dodge, walk`, answer `42af3af60831` |
| defaults + `SEEDLING_PARTIAL_DODGE_REPROBE=1` | refused at 640 **and** at 2560, work 350 both times, "the combat ladder is EXHAUSTED … crusher:crusher@32,0 (trigger lane S with a clear sight line (LIVE centre 48,16))" (`msg-rp.txt`) |
| the full ON set (`env-full.txt`, 27 names) | the same refusal, work 350 |

The ON set is the axe-next ON + WBA + re-probe set plus `BEAM_WALL_LANE` and `PHASE_DODGE_ASK_PER_PREVIEW`.

**What answers OFF.** This came from temporary `console.error`s in `solverBot.js`, not committed. They were removed before
any page run.
- The first probe meets `beamtower@208,120` (phase).
- The PHASE arm's band-to-band **lane walk** (`beamLaneWalk`) is kept:
  - `{at 0, ticks 319, door null, partial ['crusher@32,0']}`;
  - the lane walk's first danger is the crusher's lane at sample 319, so the lane is driven up to it.
- The returned rest is `[(40,56), (8,56)]`: up the column below the crusher, then west to the door.

**What the re-probe rejects.**
- **Where:** from (39.55, 96.8) at t319, `probeCorridor` of that rest meets `crusher@32,0` at t320.
- **Why:** the player box enters the +y detection rect (x 32–64, y 0–96) with a clear sight line.
- **What follows:** the second climb's rungs are avoid, time, bait, kill and forced-hit. All refuse, since a crusher is
  none of their classes.

It is not a stall that is rejected: the lane partial's own driven part is clean. It is the **rest** that the probe calls
dangerous.

**Why the run disagrees** (`crscan-off.txt`, `tools/crstep.mjs`, `block-off.txt`):
- **Every tick, t320–370, on the OFF plan's replay:**
  - `crusherDanger` names lane S;
  - `scanCrusher` at the run's own inputs returns `S` and no shield;
  - the run's crusher stays at (48,16): `crushersParked` true, `crusherContacts` empty.
- **`stepCrusher` at t322** with the run's solids returns `{scan S, moved 0, stopped true}`. The rect one step south
  overlaps `pushableblockfire@64,32`, whose live box is x 48–64, y 32–48.
- **The block's track:** x 64 at arrival, then shoved 0.5 px/tick by the pulser from t3, reaching x 48 at t34. It stays
  there until the room is left. From t3 on, the crusher is jammed for the whole visit.
- **Over d 0–179 the block is always there in time:** every one of the 180 phases refuses with the re-probe, and every
  one solves with the jam check.

## 4. Design + change, OFF identity

**No solver change, no switch.** Option (c) does not hold. The alternative the OFF path found is not "found by accident":
it is correct, and the game agrees.

What is wrong is the danger predicate's answer for a lane whose charge cannot move. That predicate is fidelity's model:
`dangerMap.crusherDanger` and, behind `CRUSHER_BAIT`, `crusherBait.crusherSightDanger`. A hammer-side switch would be
a second reading of one fact, so the slice stops at rows + a hand-over (§9).

**The prototype** (`prototype/crusher-jam-prototype.diff`, applied only in a scratch worktree, never committed):
`crusherSightDanger` drops a lane trigger when the crusher's rect moved one step in the scanned direction overlaps one of
the same solids (`solidsFor(id)`, the run's `crusherCtx` list). Its measurements are in §2 and §5.

**OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`:
- base `942ff62b89`: `391322d681b7aa0229d94b3f6906d024`;
- head: `391322d681b7aa0229d94b3f6906d024`.

**Regeneration:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: GREEN, 382 rows;
- `generate-procgen-reference.mjs`: no change;
- `generate-docs-index.mjs`: no change.

No docs under `docs/json/developer/procgen/` were edited. **Thread:** none (no switch).

## 5. Rows + bounded vitest runs

**New: `frontend/modules/seedlingDemo/hammerL107Reprobe.test.js`** (default tier, 4 tests). Its fixture is
`fixtures/hammer-l107-reprobe/l107-leg-request.json.gz` (the page's captured request, 87 KB).

| # | row |
|---|---|
| 1 | the fixture is this leg's key; the re-probe is OFF by default |
| 2 | defaults: ok under the page's first 640, verbs `dodge, walk`, 0 hits, 0 deaths, leaves L107, the run's crusher in one park the whole visit, no `crusherContacts` |
| 3 | re-probe ON (`withContactFidelity`): refused under 640 (not a budget refusal), "combat ladder is EXHAUSTED", names `crusher:crusher@32,0 (trigger lane S with a clear sight line` |
| 4 | **the disagreement:** on the OFF walk, every tick the danger names lane S (measured 52, the row asks > 40) the run's own `stepCrusher` scans S and is stopped with `moved 0`, and its only blocker is `pushableblockfire@64,32` |

**Run:** `npx vitest run frontend/modules/seedlingDemo/hammerL107Reprobe.test.js` → 4 passed (0.7 s tests, 4.5 s total).
No other vitest was run, and no pytest.

**Mutant / flip** (`tools/mutant.mjs`): rows 3 and 4 against the prototype tree.
- At this head: row 3 refuses, work 350; row 4 prices 52 ticks.
- With the jam check: row 3 **solves**, work 20; row 4 prices **0** ticks.

Both rows go red when fidelity lands a fix. That is the intended signal: the fix's own rows replace them.

## 6. Page play / game witness

- **The OFF plan, wasm `seedling_bot_ap_p4h`:**

  | witness | run | seam | ticks | `roomHits.max` | divergences | end |
  |---|---|---|---|---|---|---|
  | 1 | the leg alone | 4884 | 382 | 0 | none | L102 (232,104), as expected |
  | 2 | the census defaults arm | (page arrival) | 334 | 0 | none | `done` |

  **GAME YES ×2.** The game's crusher does not kill the player walking through its south lane, which matches the run.
- **The re-probe arm on the page** refuses this leg (`failed`, the same EXHAUSTED refusal).
- A dev server (`serve-nocache.py 8000`) was started for the page runs and killed by its PID at the end.

## 7. Census

**Method.**
- **Legs:** `tools/phaselegs.mjs` keeps the 115 seed-1 legs whose room holds a `lavachain`, `beamtower` or `spinningaxe`
  (`census/legs-keys.txt`).
  - Only those rooms can produce a ladder partial: the PHASE arm's needs a lava chain or beam tower, and the AXE arm's is
    OFF by default.
  - So defaults + re-probe can move no leg outside them.
- **Page arms:** defaults, then defaults + re-probe, under the box lock (`census/sweep.sh`, `census/sw-*.jsonl.gz`).
- **Node:** both arms over the defaults arm's captured requests (`tools/nodecensus.mjs`, `census/nc-*.jsonl.gz`).

| arm | done | failed | skipped | `roomHits.max > 0` |
|---|---|---|---|---|
| page defaults | 71 | 34 | 10 | 0 |
| page + re-probe | 71 | 34 | 10 | 0 |

**Movers (by key):**
- **`level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`**: done → failed. **The only leg the re-probe moves**, page and
  node alike.
- `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`: failed (defaults) → done (re-probe) on the page. **Not the
  re-probe's doing:**
  - the two page runs arrived at different seams (5525 vs 5526);
  - the re-probe arm's request solves identically in node under both arms (385 t, verbs `walk`, answer `419a9db77f15`,
    no ladder partial);
  - the defaults request refuses identically in both (`beamtower@48,40`).
- `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16` (node only): refused in both arms. Only the reason changes, from
  no corridor to `chaser:jellyfish@72,40`.

**Node over 104 captured legs:** 71 vs 70 solved, 0 with hits in either arm.

**So this is one leg, not a class, at seed 1.** The hazard shape (a crusher whose charge is jammed by a Solid) is the
class. L107 is its only instance on the route that a ladder partial reaches.

## 8. What the brief got wrong (measured)

- **"It runs out of 640 units, the held retry at 2560 then refuses."** In node on the page's own request it refuses at
  640 with **work 350**, and at 2560 with the same 350. Under the full ON set it is also 350. It is not a budget
  exhaustion: the ladder is exhausted. (The planner's page arm may count a held retry differently; I did not page-run the
  22-name set.)
- **"The 22-name hammer ON set"**: its exact list was not in my hands. I used 27 names (§3); the outcome is the same as
  defaults + re-probe alone.
- **The rejection is not of a "partial/stall whose own samples are in the crusher's danger".**
  - The stall is the beam lane walk's driven part, clean.
  - The re-probe rejects the **rest** of the corridor, and the danger it names is a trigger lane whose charge cannot move.
- **Option (c) does not apply.** There is no missing solver alternative: the OFF plan is correct and GAME YES.

## 9. Residue / hand-overs

**FIDELITY hand-over (the fix is theirs):** `crusherSightDanger` (`crusherBait.js`) and the rects arm of
`dangerMap.crusherDanger` price a lane trigger without asking whether the charge can move.
- **The run:** `stepCrusher` zeroes `v` on the first step whose rect meets a Solid, and stays put.
- **Witness:** `hammerL107Reprobe.test.js` row 4, plus GAME YES ×2 (§6).
- **The prototype** (`prototype/crusher-jam-prototype.diff`): 180/180 hitless with the re-probe on this leg, the same
  plans as OFF.
- **Open questions for fidelity's design:**
  - **Snapshot.** The prototype asks the blocker at the probe's own snapshot. A blocker that moves later (here a pushable
    the pulser shoves; at arrival it is not yet under the crusher) can unjam the charge mid-walk. A real fix should ask
    over the walk's window, or refuse when a pusher can move the blocker.
    - Here the re-probe runs at t319, long after the block settles at t34.
    - The OFF arm's first probe, at t0, still names the crusher, correctly: the block is at x 64 then.
  - **Partial reach.** A charge that can move a few px before its first Solid is a smaller danger, the swept body to that
    Solid, rather than none. The prototype handles only the 0 px case.
- **For the planner:** with a fidelity fix landed, `PARTIAL_DODGE_REPROBE` no longer refuses this leg. Until then this
  leg is the reason the re-probe set loses L107.
- **No train-tier dispatch is owed:** no solver code changed.
- **The box lock:** the rows commit was made with `BOX_LOCK_COMMIT_ANYWAY=1` under my own census sweep's lock. It added
  only a test, a fixture and evidence, but the census results record that the tree moved after their freeze.
- **Cleanup:**
  - the dev server, killed by its PID;
  - the scratch worktree (the prototype tree), removed;
  - the temporary instrumentation, reverted before any page run. An earlier census launch was stopped for this and its
    partial rows discarded.
- No whole-game walk was run.
