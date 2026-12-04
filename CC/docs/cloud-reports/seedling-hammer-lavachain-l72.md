# Seedling hammer-phase — L72 → L73 lavachain (`seedling-hammer-lavachain-l72`)

Slice of planner `seedling-hammer-phase-planning-21`. ⚖ The user approved it on 2026-12-04: *"L72→L73 lavachain (Recommended)"*. No planner follow-up arrived during the slice, so none was followed.

## 1. Start, head, branch

| | |
|---|---|
| start SHA | **`edcc82d8f5`** (`hammer-land-wba`: main dfcee4a2eb, train 298, W68, plus the WBA group, all OFF) |
| branch | `claude/seedling-l72-l73-lavachain-8nuezt` |
| head | the commit that carries this report (the code is at `cdc1bd67`, the evidence at `ec26f579`) |
| box | cloud container, 4 cores, Node 22.23.5; `session_bootstrap.sh --seedling` → `READY`; every non-wasm submodule initialised; wasm `51e1e57a`; the p4h witness was served by `scripts/serve-nocache.py 8000` (started here, killed by PID afterwards) |
| evidence | `CC/docs/cloud-reports/seedling-hammer-lavachain-l72-evidence/` |

## 2. The answer

**Switch: `SEEDLING_PHASE_PARTIAL_PREFIX` (`phasePartialPrefix.js`, OFF).** It is read in the solve worker and in node (`solveSegment`'s ladder). No main-thread mapper reads it.

- **The cause is (a), a solver defect, and not the danger map.** The DODGE rung's PHASE arm accepts a stall as `partial` after probing only the walk's **last** sample. `previewWalk` never asks `stopWhen` on a stall's own samples (`stallHere`).
  - On L72 the accepted stall (walk offset 227, 6 ticks) glides on momentum into `lavachain@224,160`'s arm on updates 229–230.
  - The danger map prices that hit, the model bills it at t229, and **the game bills it too** (p4h: `hits 1` at t229).
  - The drive guard then hands back, and the next walk's WAIT gate refuses inside the arm's union volume. That refusal is the `ef8f6b452631` the brief names.
- **ON, a `partial` is kept only when every sample before its stop probes clean.**
- **⚠ The one thing to know first: the leg solves only with BOTH switches ON**, this slice's and fidelity's existing `SEEDLING_PARTIAL_DODGE_REPROBE` (`CONTACT_FIDELITY.partialDodgeReprobe`, OFF, "no licence").
  - Under ALL+ + both, 39:4 is **SOLVED: dashless pass, 803 ticks, 0 model hits, 0 deaths**, answer `99928382f622`, the same over 3 runs, 2562 work at the page's 2560 budget. Base + both gives the same answer.
  - The **p4h game witness** of those keys reaches L73 (40,136) at tick 803 with **0 game hits**, and the player equals the model on 803 of 803 ticks.
  - Either switch alone still refuses (§3).
- **39:3 (the 640-unit ask) is unchanged:** a `phase-dodge` deadline at 643 in every arm. The page's held retry is 39:4.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base, and the same on this branch with the switch OFF and ON.

## 3. The reproduction (measured at `edcc82d8f5`)

The base defaults of the ALL+ names (from source at the base) are all **OFF** (`=== '1'`). Every one of the 15 is still read, so none was dropped:
- PRESS_KILL_START_WAIT, PRESS_KILL_REFUGE_BOMBS, DASH_STAND_SIGHT, OPP_AIM_CHASERS, HIT_AVOID_STAND_BOMBS, PRESS_KILL_STRIKE_BOMBS, REFUSAL_STAND_BOMBS, HIT_PLAN_RETRY, KILLLOCK_PINNED_SPEAR;
- WAND_SHOT_TRAP_BODIES and WAND_SHOT_ENEMY_BODIES (`contactFidelity`, OFF since W68);
- AXE_TIMING_SWORD_SWAP, WALK_BLADE_ARM, SPEAR_PRESS_GATE_WAIT and PRESS_GLIDE_FOLLOW (the WBA group).

**Replays.** I replayed with `replay-seedling-solve-request.mjs --requests=A5.requests-37-38-39.jsonl --id=39 --i=K --n=3 --live`. Both reproduce re-measure-14's `replay/*.txt` at `e73fc5cbaf` **byte for byte**: the same answer and the same trace.

| request | env | answer | trace | work | passes |
|---|---|---|---|---|---|
| 39:3 `wasm-exit-72` (640) | ALL+ / base | `09b91cf503f5` ×3 | `ccda85620291` | 643 | dashless 642 deadline `phase-dodge`; full 1 deadline `walk` |
| 39:4 `wasm-exit-72` (2560) | ALL+ / base | `ef8f6b452631` ×3 | `648c98542a35` | 2530 | dashless 1265 refusal; full 1265 refusal |

The refusal, in full:

> solverBot(wasm-exit-72) reach-exit (176,0)->L73: the danger map forbids (229.45040831916364,204.25187673180793) — hazard:lavachain@224,160 (avoid (phase-band) — rect: the arm, +y). Slice 2 has NO DODGE POLICY (kickoff §4: combat is slice 3); sensing and refusing loudly is the whole of this slice's danger response.

**The ladder** (the dashless pass, `tools/rp.mjs`; the full pass is the same at 1265):
- t0, rung `avoid` (climb 1): *"no admissible corridor with the danger map's 21 volume(s) forbidden — no walkable tile path in level 72 from tile (1,16) to (11,0)"*.
- t0, rung `dodge` (climb 1): `phase: lavachain@128,160`, `stall: {at: 227, ticks: 6}`, `previews: 207`, `vias: [(40,248)]`, **`partial: [lavarunner@216,240]`**.
- The drive plays the stall. At **t229** the live run leaves the preview:
  - the preview has (229.25,199.47), and the run is at (229.45,204.25);
  - the ledger holds `{t:229, source:'lavachain', id:'lavachain@224,160', hits:1, knockback:{dx:0, dy:4.97}}`.
- The drive guard (`previewBeamTowerDrift`, ON) returns. The next `walkTo`'s gate (`refuseDanger`, WAIT mode, horizon 0) prices the chain by its **union volume**, x 224–240, y 160–224. The player stands inside it, so the walk refuses.

### What the lava chain is, in the model

L72 holds 9 chains:
- dir 3 (+y), on the row-11/12 corridor: `@128,160`, `@160,160`, `@192,160`, `@224,160`;
- dir 1 (−y), on the row-7 corridor: `@224,144`, `@192,144`, `@160,144`, `@128,144`;
- dir 0 (+x), across the col-17/18 passage: `@240,152`.

Every route from the arrival (24,264) to the door (176,0) crosses arms (`census/l72-grid.txt`).

**Its clock and its arm.** All the chains run on one clock. `LavaChain.as:53` starts `extend` where `Game.time % 90 < 1.5`. The arm's real rect is 4 × 48 px; for `@224,160` it is x 230–234, y 176–224. The player box is 4 × 5.

`dangerMap.phaseHazardHit` (the visit clock `v = 0`, Game.time at update 1 = 104732) has the arm out on **updates 209–230** (22 of every 90, Game.time 104940–104961). `DBG tl`, the preview's pre-move boxes for `@224,160`:

| update | box x | arm out | hit |
|---|---|---|---|
| 226 | 223.10–227.10 | yes | no |
| 227 | 224.51–228.51 | yes | no |
| 228 | 225.67–229.67 | yes | no |
| **229** | 226.58–**230.58** | yes | **HIT** (the probe: `out on its update 229 … Game.time 104960`) |
| **230** | 227.25–231.25 | yes | **HIT** |
| 231 | 227.66–231.66 | no | no |

**What the danger map refuses.** The danger map does not refuse the crossing:
- in TRANSIT it prices the arm exactly, and `probeSamples` flags updates 229 and 230;
- the WAIT gate keeps the phase-band union volume (`hazards.js` `lavachain`: the arm widened to the body's 16 px), which is correct where no clock is asked.

The PHASE arm's acceptance is what lets the drive walk into the arm:
- `phaseStall`'s doorstep (`door = 227`) is read on the **base** walk: at that sample the box (right edge 229.67) is outside every rect the chain can reach.
- The stall, entered at walking speed, glides 2.15 px on (`stallHere` releases the keys, and velocity decays; centre x 227.67 → 229.82) into the arm.
- `previewWalk` asks `stopWhen` only in its main loop (`solverBot.js` `if (stopWhen && stopWhen(sample))`), never in `stallHere`. So the stall's samples 229 and 230 are not stopped on.
- The walk runs on to the lavarunner at sample 288.
- `certified`'s `partial` arm probes `walk.samples.slice(-1)` alone, and its `i - ticks > lastReach` test reads the base walk, so the stall is accepted.

A clean candidate is certified by `probeSamples(walk.samples)` over the whole walk, so only the `partial` arm has this hole.

### The game witness of the defect

I played the OFF prefix's 229 keys on a fresh p4h page (`witness/witness-39-4-off-prefix.txt`):
- at t229 the game reads **`hits 1`**, as the model does;
- the player matches the model on t1–t228.

(The position after the hit differs on that tick: game (230.27,208.78), model (229.45,204.25). That is §9's residue.)

### The arms

Each arm is one `solveFromTape` dashless pass (`tools/rp.mjs`), then the budgeted replay of 39:4.

| arm | dashless (unbudgeted) | 39:4 budgeted replay |
|---|---|---|
| base / ALL+ | refusal, WAIT gate at (229.45,204.25) | `ef8f6b452631` |
| + `PARTIAL_DODGE_REPROBE` only | the same refusal: the hit is inside the stall, before any re-probe | `ef8f6b452631` |
| + `PHASE_PARTIAL_PREFIX` only | the hit stall is refused (instrument: asked 2, refused 1, `{at 227, ticks 6, met t229 lavachain@224,160}`). A clean stall (223/10) drives to t233. The rest of the corridor is then walked **unprobed**: the model bills `lavachain@240,152` at t318, a lava death at t354 and six more at L72's arrival, and the ladder is exhausted at `lavachain@128,160` (127,200) | `5dae9a46dd1e`, refusal, 2562 work |
| **+ both** | **SOLVED 803 t, 0 hits / 0 deaths**, verbs `dodge`, `walk` | **`99928382f622` ×3**, dashless 803 t (2454 work), full cut at `phase-dodge` (108) |

## 4. Design and change; OFF identity

**`frontend/modules/seedlingDemo/phasePartialPrefix.js`** (a new family file, `walkBladeArm.js`'s shape) holds:
- `PHASE_PARTIAL_PREFIX` (`SEEDLING_PHASE_PARTIAL_PREFIX=1`) and `PHASE_PARTIAL_PREFIX_DEFAULT = false`;
- `withPhasePartialPrefix(enabled, fn)`;
- the instrument `PHASE_PARTIAL_PREFIX_COUNTS {asked, refused, rows≤64}`;
- the pure-but-for-the-instrument `phasePartialPrefixClean(samples, probe, ctx)`: the probe over `samples.slice(0, -1)`, where `null` keeps the partial.

**`solverBot.js`** changes in two places:
- the import;
- one conjunct on the `partial` condition in `phaseStall`'s `certified`:
  ```js
  && (!PHASE_PARTIAL_PREFIX.enabled || phasePartialPrefixClean(walk.samples,
      (sms) => probeSamples(sms, dangerExcept), { t: run.ticksCompleted, level: run.level, at, ticks }))
  ```

**`solverEnvChannel.js`** gains `SEEDLING_PHASE_PARTIAL_PREFIX` in `SOLVER_ENV_NAMES`.

No single-game constant: the rule reads the walk's own samples and the segment's own probe.

**Why at the acceptance and not in `stallHere`.** Asking `stopWhen` inside `stallHere` would change every stall caller: the turret DODGE rung, the AXE arm and the PHASE arm's clean path. The acceptance is the one site that trusts `stopWhen` to have stopped at the first danger.

**OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` (`acceptance-md5.txt`):
- base `edcc82d8f5`: **`391322d681b7aa0229d94b3f6906d024`**;
- this branch OFF: **`391322d681b7aa0229d94b3f6906d024`**;
- this branch with `SEEDLING_PHASE_PARTIAL_PREFIX=1`: `391322d681b7aa0229d94b3f6906d024` (the batch never reaches a phase `partial`).

**Regenerated with `--check` green:**
- `census-seedling-solver-surface.mjs --write`: 375 rows, GREEN;
- `generate-procgen-reference.mjs`: all 7 modules and 5 regions match;
- `generate-docs-index.mjs`: current.

No doc under `docs/json/developer/procgen/` was edited.

## 5. Rows and bounded vitest runs

| file | tier | tests | result |
|---|---|---|---|
| `frontend/modules/seedlingDemo/phasePartialPrefix.test.js` | default | 8: OFF default and env-table membership; the wrapper restores (sync, throw, promise); the instrument resets; the prefix probe is asked on samples 1..n−1 and never on the stop; L72's shape (stop 287, met t229) refused with its row; an empty prefix is kept; the 64-row cap | ✅ |
| `frontend/modules/seedlingDemo/solverEnvChannel.test.js` | default | 12 | ✅ (20/20 with the file above, 4.3 s) |
| `frontend/modules/seedlingDemo/phasePartialPrefix.train.test.js` | **train** | 5 on the committed 39:4 request: the request's shape; OFF refuses (work 2530, the WAIT-gate message); reprobe alone gives the same refusal; the prefix alone refuses, with the instrument row `{t0, L72, at 227, ticks 6, stop 287, met t229 lavachain@224,160}`; **both: dashless, 803 t, `{hits 0, deaths 0}`, sha `99928382f622`, asked 2 / refused 1, a fresh replay with no hit, ending `{level 73, x 40, y 136}`** | ✅ 5/5, 39.6 s |
| `movedEvidenceFixtures`, `seedlingSolverSurface`, `noHistoryInMain`, `noNulBytesInTrackedText`, `trainShardPlan` | default | 85 + 21 | ✅ |

**Fixture:** `fixtures/whole-game-wasm-remeasure-14-evidence/A5.request-39-4.jsonl.gz` (88 KB). It is that one request, cut from `Archipelago-CC-history@7d98b1d`'s `A5.requests-37-38-39.jsonl.gz`, which is already public.

`train-shard-costs.json` gains a local row: 39,584 ms, 40 s.

Per ruling 52 I ran no unfiltered vitest. The suite numbers come from CI at the pushed SHA.

## 6. Game witness (p4h, fresh page, headless logic-only)

The tool is `tools/p4h-witness.mjs`, adapted from entry38-step2's `p4g-block.mjs`. It plays a request's prefix plus keys through `botLoadTape` on `seedling_bot_ap_p4h/game.html`, then compares the game with the model per tick.

- **ON plan** (ALL+ + both, `witness/keys-39-4-on.json.gz`, 803 ticks): `status {level 73, x 40, y 136, finished, tick 803, hits 0}`. **compared 803 of 803, first player diff null.**
  - Across the stall that replaced the bad one, the player waits at (226.19,199.35) on t228–t233, outside the arm, in both the game and the model.
- **OFF prefix** (229 ticks): game `hits 1` at t229, matching the model's hit. The first position difference is the hit tick itself (§9).

I ran no whole-game page walk; the brief did not ask for one.

## 7. Census: which legs carry a lava chain, and what the switch can move

The chain rooms (atlas): **L72 (9 chains), L75 (3), L76 (1), L78 (1), L79 (1), L99 (1)**.

**The divergence-sweep legs in chain rooms**, by key (`census/chain-room-legs.txt`; ids are list positions, given only for orientation):
- `level_72__r0c11 <- in_L73_32_144 -> exit:out_teleporter_176_0`
- `level_72__r16c0 <- in_L71_304_96 -> exit:out_teleporter_0_256`
- `level_75__r0c4 <- in_L74_16_144 -> exit:out_teleporter_64_0`
- `level_75__r13c3 <- in_L71_96_0 -> exit:out_teleporter_64_224`
- `level_76 <- in_L71_304_256 -> exit:out_teleporter_0_80` / `-> exit:out_teleporter_304_112`
- `level_76 <- in_L77_0_32 -> exit:out_teleporter_0_80` / `-> exit:out_teleporter_304_112`
- `level_78__r0c2 <- in_L79_64_224 -> exit:out_teleporter_32_0`
- `level_78__r0c16 <- in_L77_96_304 -> exit:out_teleporter_256_0`
- `level_79__r0c4 <- in_L80_32_304 -> exit:out_teleporter_64_0`
- `level_79__r8c4 <- in_L78_32_0 -> exit:out_teleporter_64_224` / `-> location:Level 079 - Darksuit`
- `level_99__r2c4 <- in_L100_48_96 -> exit:out_stairsup_48_96`
- `level_99__r7c5 <- in_L98_112_112 -> exit:out_stairsdown_112_112` / `-> location:L99 flag 0: lock@80,96 cleared`

⚠ **The whole-game crossing this slice solves is not a sweep leg.** L72's arrival region `r16c0` lists only the L71 door as its goal. The L73 door belongs to `r0c11`, whose leg arrives from L73. A divergence sweep cannot see this wall; only the walk's captured requests (and the route survey's step 193) can.

**What the switch can move.** It acts only where the PHASE arm forms a `partial` whose prefix bills a danger: a room with a lava chain or a beam tower, a corridor the chain's clock cuts, and a second, non-phase danger past the chain's reach. Every chain room above holds lavarunners, which can be that second danger.

**The measured census:** the route survey (`survey-seedling-route.mjs --through=end`) on every step in a chain room, four arms (`survey/*.steps.txt`):

| step | room | base | `PHASE_PARTIAL_PREFIX` | `PARTIAL_DODGE_REPROBE` | both |
|---|---|---|---|---|---|
| 193 | L72 → L73 | refused: no corridor, `solid:lavachain@192,160` (the survey's own staged boot) | = base | exhausted at `chaser:lavarunner@216,240` (277.9,199.4) | = reprobe |
| 196 | L75 → L71 | refused: WAIT gate in `lavachain@96,32`'s arm (78.24,35.25) — **the same shape as 39:4** | = base | exhausted at `spinningaxe@80,144` (81.4,135.8), the known L75 axe wall | = reprobe |
| 198 | L76 → L77 | SOLVED 496 t, 0 hits | = | = | = |
| 200 | L78 → L79 | refused, `lavatrap@144,48` (a planner obstacle) | = | = | = |
| 201 | L79 Darksuit → L78 | SOLVED 97 t, 0 hits | = | = | = |
| 202 | L78 → L77 | SOLVED 392 t, 0 hits | = | = | = |
| 204 | L76 → L71 | SOLVED 434 t, 0 hits | = | = | = |
| 232 | L99 → L100 | refused by `levelRun` at t586 (`lavarunner@176,64` on screen inside `Game.shake`'s jiggle band) | **moved**: exhausted at `lavachain@80,64` (88.4,114.4) | exhausted at `lavachain@80,64` (91.9,125.1) | exhausted at (88.4,114.4) |

In short, the switch moves **step 232**, from a shake-band model refusal to an honest ladder exhaustion. It turns no solve into a refusal and adds no hit. Step 196's same-shaped wall is moved by the re-probe, not by the prefix: its hit is in the unprobed rest of the corridor, the case `partialDodgeReprobe`'s own documentation names. 39:4 needs both.

## 8. What the brief got wrong (measured)

- **"Refused at 2530 units by the danger map on `hazard:lavachain@224,160`"** describes the symptom, not the cause. The danger map's transit pricing is right, and the game confirms the hit.
  - The first cause is a **model hit at t229**, which the solver walked into through its own `partial` acceptance.
  - The refusal is the WAIT gate after the drive guard handed back. Decision (a), with one existing fidelity switch needed beside it (§9).
- **39:3 is not a separate wall.** It is the same request at 640 units; it trips the `phase-dodge` deadline at 643 in every arm, including ON. The page's held retry is 39:4.
- The census as briefed ("which seed-1 divergence-sweep legs") cannot include the crossing itself: it is not a sweep leg (§7).

## 9. Residue and hand-overs

1. **Fidelity: license `partialDodgeReprobe`, or say why not.**
   - 39:4 solves only with it ON beside this switch.
   - With this switch alone the drive walks the post-stall corridor unprobed (t318 chain hit, t354 lava death). The segment still ends in a refusal, so no plan ships the hit.
   - Rows: `phasePartialPrefix.train.test.js` (all four arms) and survey steps 193, 196 and 232.
2. **Fidelity: the knockback on a lava-chain hit.**
   - On 39:4's OFF prefix at t229, the game puts the player at (230.27,208.78) and the model at (229.45,204.25). From the pre-move state (228.58,199.47) the game moves +1.69 x and +9.31 y on that tick; the model moves +0.87 x and +4.78 y (its ledger knockback is `dx 0, dy +4.97`).
   - Hitless plans never meet it. A plan that takes this hit would leave the model's position wrong from that tick. Row: `witness/witness-39-4-off-prefix.txt`.
3. **The root sits in `previewWalk`, not at the acceptance.** `stallHere` never asks `stopWhen`. Asking it there would change every stall caller (DODGE, AXE, PHASE). This switch fixes only the `partial` arm, which is the one site that trusts `stopWhen`. A broader change needs its own census.
4. **The next wall.** L73 → L74 has never been asked on the walk, so step 195 (L74, re-measure-14 Q3) is next once a re-measure walks this leg with both switches ON. ⚠ Re-measure-14 found the page's `--capture-requests` broken under solve-ahead; `capture-under-solve-ahead.patch` is js-31's, and this slice did not use it.
5. **The budget.** ON, 39:4 spends 2562 of 2560 units. The dashless plan lands at 2454 and the full pass is cut at `phase-dodge`, so the plan ships with the full pass's budget cut.
