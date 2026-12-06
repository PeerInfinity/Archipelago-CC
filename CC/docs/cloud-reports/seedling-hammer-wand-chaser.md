# seedling-hammer-wand-chaser — the `wand-window` rung (`SEEDLING_WAND_CHASER_WINDOW`, OFF)

Slice `seedling-hammer-wand-chaser`; planner `seedling-hammer-phase-planning-23`; approved ⚖ 2026-12-05 *"Wand-vs-chaser pair"*.
Landing waits on the user's own SHA-bound OK, which the planner asks for.

## 1. Start SHA, head, branch

| | |
|---|---|
| Branch | `claude/wand-chaser-timing-j2w0vw` |
| Start | `hammer-base-wandchaser` @ `bb3824b0350c42b9ef8e922ad071b21fa7174f6b` (= `hammer-stack-off6` @074da15fa6 + fidelity W74 merge `claude/wandshot-chaser-hit-6gtvdw` @4f83545f8c), branched, not rebased |
| Code commits | `57305bd7` the rung (OFF) + the surface/doc regenerations; `98d3b306` rows + GAME witness + a header-wording fix |
| Head | the report commit on top of `98d3b306` (this file) |

## 2. The answer first

- **The switch:** `SEEDLING_WAND_CHASER_WINDOW` (`withWandChaserWindow(enabled, fn)`, default OFF). It is a new ladder rung,
  `wand-window`, asked **after shove-hazard and before bait** on a corridor whose danger names a chaser. It runs on the
  **solve worker** (and in node), and nothing on the main thread reads it. Page wiring:
  `?seedlingSolverEnv=SEEDLING_WAND_SHOT_CHASER_HIT=1;SEEDLING_WAND_CHASER_WINDOW=1`.
- **What it does:** it searches on forks, predicting nothing. Each candidate is a (branch tick on the corridor walk, target body,
  direction, stance, track length) choice. The fork walks the first k ticks, tracks the body's line, and presses the wand
  with the facing key held on the tick before the shot leaves. It then walks the rest of the corridor with the
  solver's own planner and drive. A candidate is kept **only** if three things hold on the fork: no hit and no death,
  a shot of this press landed on the target (the model's `run.wandChaserHits`, `landed`), and the walk reached the aim
  (or crossed, for a crossing). The live run then replays the kept keys and re-checks the same three facts.
- **L74 r2c2 → L75** (fidelity W74's Wand-alone staging):
  - OFF: refused, "the combat ladder is EXHAUSTED … chaser:bulb@48,112".
  - ON with the model key: **solved, 104 ticks, 0 model hits**, verbs `['wand-window']`, end L75 (72,24). The kept
    candidate presses at t29 facing down, the shot lands on the Bulb at t38, and the body walks *through* the Bulb's
    window.
  - **GAME YES on 4/4 fresh p4h pages** (2 tapes × 2 pages): 0 hits, 0 contact ticks.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` OFF, and the same value with switch + model key ON.
- **Census (78 legs, by key):** the rung is asked on **2** legs, both L74 Darkshield link legs, keeps nothing, and
  **moves no leg** (see §7).
- **The one thing to know first:** the rung **requires the Wand to be the selected weapon and plans no equip**. On a
  route leg where the sword is selected it refuses by name ("the selected weapon is sword, not the wand"). The win shown
  here is on fidelity's Wand-selected staging. Making it reach route legs needs an equip arm: that is residue, not
  in this slice (§9).

## 3. The reproduction

### Step 1 — the L74 r2c2 → L75 request

- **The request is not a seed-1 sweep leg.** r2c2 is reached only by the link legs 888
  `level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield` and 889
  `level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield`. Both go **to** the Darkshield,
  not to L75. L74's own L75 leg is 591 `level_74__r8c1 <- in_L75_64_0 -> exit:out_teleporter_16_144`, which solves in
  6 ticks with no chaser on it. I therefore built the request from fidelity's fixture staging (W74's
  `fixtures/wandchaserhit-witness/l74-*.json`: rules-15 step-195 boot at L74 (64,64), the Wand selected), with the goal
  reach-exit (16,144) → L75.
- **Replayed four ways** with the same staging:

  | arm | result |
  |---|---|
  | base (both OFF) | REFUSED: `reach-exit (16,144)->L75 -> bait (bulb@48,112) stance: the combat ladder is EXHAUSTED … chaser:bulb@48,112` — `avoid: different connected components; time: 80 px > MOVER_RANGE 48; bait: BAIT_REENTRY; kill: no presser / chaser arm: no sword (SF3); detour: …; forced-hit: no forced hit proven` |
  | model key ON (`SEEDLING_WAND_SHOT_CHASER_HIT=1`) | the same refusal: no rung plans a shot |
  | `SEEDLING_BULB_SHOVE=1` (± key) | the same, plus `shove-hazard: the player holds no shield` |
  | `SEEDLING_CHASER_PASS=1` | stalls/hits: no hitless pass |

- **Which rung should own it:** a pass/dodge-family rung (no kill, no bait) placed **before bait**. Bait walks to its
  stance through `walkTo`, which re-enters the ladder; the inner refusal propagates out (`BAIT_REENTRY`). A rung placed
  last would therefore only ever be asked about the *bait stance's* corridor, never the original one. The shove-hazard
  rung is the nearest neighbour: it also turns the chaser's own mechanics into a pass.

### Step 2 — the L63 hit (`spearPressGateWait.test.js` witness)

- **The reproduction:** with `SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_WAND_SHOT_CHASER_HIT=1` the solve gives 497 ticks,
  verbs kill/shove/walk, `modelHits {hits:1}`.
- **The hit** is at **t168**: `jellyfish@160,64` contact, knockback dx −2.6.
- **How it happens:**
  - The jellyfish's window was opened at **t138** by `wand@63#130`, pressed at t130, direction right.
  - That press came from the **walk**, not from any rung: the walk at trace row t43 (3 waypoints, a swordDash planned
    with prefix presses) presses `primary` while the Wand is the selected weapon, so the dash presses fire the wand.
  - The SHOVE verb's route then stood still at (118.47,103.52) from t162 to t166.
  - The contact fired on the tick the window closed (138 + 30 = 168).
  - Later `wandChaserHits` rows: t194 jellyfish@160,64 (hits 1); t204 jellyfish@192,56; t472 jellyfish@160,64 (hits 1.5).
- **Does the plan ship it?** **Yes.** `HIT_AWARE_ANSWER` only *ranks* plans, and there is no hitless alternative, so the
  1-hit plan is the answer.
  - Without the model key the solve refuses at t138 (the levelRun throw on the shot meeting the chaser).
  - With my switch ON it is unchanged (497 t, 1 hit), and the rung is **never asked** (`WAND_CHASER_WINDOW_COUNTS.asked`
    0). The hit lands inside the shove verb's route, which the combat ladder never sees as a corridor danger.
- **Owner:** the walk's dash presses firing the wand, and the shove's waits not seeing an expiring window, are hammer-side
  residue (§9). Neither is fidelity's model.

## 4. Design + change, OFF identity

**Files** (every `solverBot.js` hunk is additive: one import block, one call-site block):

- `frontend/modules/seedlingDemo/wandChaserWindow.js` (new family module):
  - `WAND_CHASER_WINDOW {enabled, branchTicks 64, alignMargin 2, tracks [0..32 step 4], forks 48}`
  - `WAND_CHASER_WINDOW_DEFAULT = false`
  - the counts instrument
  - `withWandChaserWindow`
  - `deriveWandWindowPass` (the fork search) and `driveWandWindowPass` (the live drive, re-checked)
- `solverBot.js` +46 lines, 0 removed:
  - the import;
  - the rung block before `let baitWhy = null;`. It builds `finish(f, keys)` from the solver's own `planWaypoints` +
    `drive` (same tolerance, `maxTicksPerTarget`, `avoidVolumes`, `contacts: senseContacts(f)`, `crossTo`), calls
    the derive and then the drive, and records `strategy: 'wand-window'`.
- `solverEnvChannel.js`: `SEEDLING_WAND_CHASER_WINDOW` in `SOLVER_ENV_NAMES` (sorted).
- `solverView.js`: the door re-exports `WAND_DIRECTIONS`, `WAND_SHOT`, `wandShotLifeMax`. The census door rule holds
  family files to the door.
- `entityBlocks.js` (`chasers.solverReads` + `wandChaserWindow`), the surface doc table row, and the surface json
  (4 rows classified: run `wandChaserHits` event-ledger; imports `WAND_SHOT` / `WAND_DIRECTIONS` constant,
  `wandShotLifeMax` function).
- Regenerated: `docs/json/developer/procgen/README.md`, `frontend/modules/procgenDocs/generated/docsIndex.js`.

**The candidate order is fixed:** track length ascending, branch tick k **descending**, direction index, stance, body id.
- The first ordering tried ranked by cross-axis offset; it needed 526 forks on L74.
- The current order keeps the 20th fork tried there.
- The 48-fork cap bounds every ask (L74 ON solves in ~0.2 s in node; an exhausted ask, 48 forks, ~1 s).

**Gates on the rung, each refused by name:**
- the model must stage a wand hit on a chaser (`CONTACT_FIDELITY.wandShotChaserHit`);
- the selected weapon must be the wand;
- there must be a target, a fork and a corridor.

A `levelRun:` refusal thrown on a fork refuses that candidate by its first line. Any other error propagates.

**No single-game constants:** the module reads the run's bodies, the shot's constants and the census hitboxes. No level
ids, coordinates or class names appear outside comments; a row checks this.

**Thread:** the solve worker, plus node; nothing on the main thread reads the switch.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| arm | md5 |
|---|---|
| base `bb3824b0` | `391322d681b7aa0229d94b3f6906d024` |
| head, all OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_WAND_CHASER_WINDOW=1 SEEDLING_WAND_SHOT_CHASER_HIT=1` | `391322d681b7aa0229d94b3f6906d024` |

## 5. Rows + bounded vitest runs

`frontend/modules/seedlingDemo/hammerWandChaserWindow.test.js` (default tier, **9/9 green**, ~7 s):

| row | pins |
|---|---|
| the switch | in `SOLVER_ENV_NAMES`; default false; `withWandChaserWindow` restores, including after a throw |
| no single-game names | the family file, comments stripped, names no enemy class and no level id |
| placement | exactly one `deriveWandWindowPass(` call, after `rung: 'shove-hazard'`, before `let baitWhy = null;` |
| L74 OFF | refused, `the combat ladder is EXHAUSTED`, `chaser:bulb@48,112`; `asked` 0 |
| L74 ON, key off | refused by name: `wand-window: the model does not stage a wand hit on a chaser` |
| L74 ON, other weapon | `l74-wand-noshield-x72` with slot 0 selected: `wand-window: the selected weapon is <w>, not the wand` |
| L74 ON + key ×2 | `l74-wandonly-x66` and `l74-wand-noshield-x72`: 104 ticks, verbs `['wand-window']`, `modelHits {0,0}`, kept `{branch 29, track 0, stance centre, direction down, pressAt 29, landedAt 38}`, driven 1, **the solution's per-tick keys equal the committed GAME tape's inputs**, and the committed game rows are 2× finished/0 hits/0 contact ticks/L75 |
| control | `l74-control-naked` (no Wand): refused |

**Bounded runs (path-scoped only):**
- `npx vitest run` on `hammerWandChaserWindow.test.js`, `entityBlocks.test.js`, `fidelityWandChaserHit.test.js`,
  `spearPressGateWait.test.js`, `solverEnvChannel.test.js`, `scripts/procgen/seedlingSolverSurface.test.js` and
  `frontend/modules/procgenDocs/`: **14 files, 625 tests, all passed.**
- `census-seedling-solver-surface.mjs --check`: GREEN, 380 rows.
- `generate-procgen-reference.mjs --check`: all 7 modules and 5 regions match.
- `generate-docs-index.mjs --check`: current.

The suite number is CI's at the pushed SHA, per ruling 52; I did not run the unfiltered suite here.

## 6. Page play / game witness

**The fixture:** `frontend/modules/seedlingDemo/fixtures/wandwindow-witness/`. It holds the two ON solutions as tapes
(`l74-wandonly-x66`, `l74-wand-noshield-x72`; tape v8, 105 ticks, fidelity's staging) and `game-rows.json` (each tape
played twice).

**How they were played:** fresh `seedling_bot_ap_p4h` pages, the wasm game with the probe sampler. The play harness
(`tools/play.mjs`) is adapted from rules-15's `wl.mjs` and ran under the box lock.

| tape | page | finished | end | hits | contact ticks | slots | Bulb window (samples) | Bulb `hits` seen |
|---|---|---|---|---|---|---|---|---|
| l74-wandonly-x66 | 1 | yes | L75 (72,24) | 0 | 0 | [2] | t39–t67 | 0, 0.5 |
| l74-wandonly-x66 | 2 | yes | L75 (72,24) | 0 | 0 | [2] | t39–t67 | 0, 0.5 |
| l74-wand-noshield-x72 | 1 | yes | L75 (72,24) | 0 | 0 | [1,2] | t39–t67 | 0, 0.5 |
| l74-wand-noshield-x72 | 2 | yes | L75 (72,24) | 0 | 0 | [1,2] | t39–t67 | 0, 0.5 |

**Reading the table:**
- The WandShot is first sampled at t38, as the model predicted (`landedAt` 38).
- The game's body rows lead the player row by one tick, so the Bulb's `hits_timer` 29 shows at sample t39.
- The Bulb takes 0.5 of its `hits_max` 1. It is **passed, not killed**.
- The player's box overlaps the Bulb's inside the window (approximate gap −11.4 px), and the game registers no contact:
  that is the harmless window doing the work.

## 7. Census

**The 78 legs.** Fidelity's legs (`102,113,124,135,146,157,168,180,182,573–594,599–602,606–608,707–721,730–741,879,882–893`)
from the seed-1 sweep's `legs.jsonl`, replayed in node.
- **Staging** follows `seedling-divergence-bare.mjs`'s `oneLeg`: the delivered set and the goals come from one sweep
  page boot's `--dump`, and event and boss goals resolve as there. The leg's sphere inventory is mapped to seam items
  (Progressive Sword/Shield/Swim ×1/×2, Wand, Fire, Fire Wand Fusion, Ghost Spear, Ghost Sword, Dark Suit, Light).
- **Arms:** model key ON, 90 s deadline per solve (none tripped), switch OFF vs ON, and two weapon selections:
  - **A:** the Wand selected (the arm where the rung can act);
  - **B:** the route's default selection.
- **Evidence:** `seedling-hammer-wand-chaser-evidence/census-wand-selected.jsonl` and `census-default.jsonl`, one row per
  leg × arm, with `ww.{asked,forks,kept,driven,last}` from `WAND_CHASER_WINDOW_COUNTS`. The tool is
  `…-evidence/tools/census.mjs` (`tools/l63.mjs` is the L63 trace, `tools/play.mjs` the page player).

**Arm A (Wand selected):**

| bucket | legs |
|---|---|
| solved OFF and ON, identical (ticks, model hits) | 43 |
| refused OFF and ON, identical text | 33 |
| no Wand slot (the route holds Fire Wand Fusion, which takes the Wand's slot) | 2: 892 and 893 (`level_101__r0c6 <- in_L102_64_96 ~> level_101__r4c2 -> exit:out_teleporter_104_24`) |
| **switch asked** | **2** (below) |
| **moved by the switch** | **0** |

**The two asks:**
- **888** `level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield`:
  - asked 2×, 96 forks, kept 0;
  - the tally is all `hit after the press … by chaser:lavarunner@24,56`;
  - the leg's own refusal (both arms) is the apitem kill-by-press dwell on `lavarunner@24,56`.
- **889** `level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield`:
  - asked 1×, 48 forks, kept 0;
  - the tally is `hit after the press (t72/t87/… by chaser:lavarunner@208,96)`;
  - the leg's own refusal (both arms) is `the dwell was HIT at tick 46`.

Both are LavaRunners (hitsMax 2), which re-catch the player after one 30-tick window on the long walk to the
Darkshield. One window is not enough there.

**What the 33 refusals are:** none comes from the rung, which was never asked on them except 888/889. By leg id:
- **16** fidelity-model refusals `a WandShot in level N would collide with … Enemy-typed bod(ies)`:
  593, 594, 599–602, 606–608, 717–721, 879, 890;
- **6** level 98's IceTurret + WandShot model refusal: 707–712;
- **4** ladder EXHAUSTED on **hazards** (730, 733, 737, 741: beamtower ×3, spinningaxe ×1), with no chaser source, so
  the rung is correctly not asked;
- **2** arrival-inside-solid: 182, 580;
- **1** wand KILL of a lavarunner refused by the model (`KILLS … WANDCHASERHIT`): 715;
- **1** flyer drop column refused before the ladder (`the danger map forbids … chaser:flyer@104,8`, the slice-2
  sensing refusal): 738;
- **1** breakablerock not breakable by the run's weapon: 891;
- **2** the Darkshield legs above: 888, 889.

**Arm B (route default selection):** the sword is selected on all 76 legs that hold a Wand.

| bucket | legs |
|---|---|
| solved OFF and ON, identical | 71 (888 and 889 among them: the sword's kill rung carries them) |
| refused OFF and ON, identical | 5: 182, 580 (arrival-inside-solid); 730, 733 (EXHAUSTED on hazards); 738 (no corridor past a beamtower) |
| no Wand slot | 2: 892, 893 |
| **switch asked** | **2**: 888 (2×), 889 (1×), each refused at the gate: `the selected weapon is sword, not the wand (this rung plans no equip)`, 0 forks |
| **moved** | **0** |

On the route as staged, the rung is a no-op: it is asked only where the sword already solves, and refuses there at
the weapon gate.

**The keyed page sweep is the planner's.** Name it:
`node scripts/procgen/probe-seedling-divergence-sweep.mjs --mode=inv --keys=<the 78 keys> --solver-env='SEEDLING_WAND_SHOT_CHASER_HIT=1;SEEDLING_WAND_CHASER_WINDOW=1'`.
The node census predicts it moves nothing.

## 8. What the brief got wrong

- **"The L74 r2c2 → L75 request" is not a sweep leg.** At seed 1, r2c2 appears only as the *link* origin of 888/889,
  which go to the Darkshield. L74's L75 leg (591) starts at r8c1 and has no chaser on it. The request exists only as
  fidelity's fixture staging, with the Wand selected and no other weapon, and that is where it was solved. On the route
  the same room is reached holding the sword (re-measure-15 A1/S1 step 39 holds Darkshield, step 40 Darksuit).
- **"The L63 first ON solve's hit"** was not taken by any combat rung. A **walk** (dash presses) fired the wand while the
  Wand was selected. The chaser's window opened as a side effect, and the shove's route stood still until it closed. The
  plan ships it under `HIT_AWARE_ANSWER`, because a hit-taking plan with no hitless alternative still ships. That is the
  brief's own no-hit rule meeting the shipped ranking: the rule is not enforced at the plan level.

## 9. Residue / hand-overs

1. **Equip arm (hammer).** The rung needs the wand selected. To act on route legs it needs an arm that equips the wand
   on the fork (`solverEquips` / fork-replay equips plumbing), presses, and re-equips. This was not in this slice; it is
   the next step if the planner wants route coverage.
2. **Repeat window (hammer).** On 888/889 a LavaRunner (hitsMax 2) catches up after the 30-tick window. A second press
   per pass (re-arm when `hitsTimer` nears 0) is the natural extension. Note that two wand shots on a LavaRunner are a
   kill, which the model refuses by name today (`WANDCHASERHIT`), so that extension meets fidelity's line.
3. **L63 (hammer):**
   - the walk's dash presses fire a selected wand (should a walk ever press `primary` with the wand selected?);
   - the shove verb's waits do not see a window expiring under them;
   - neither is the model's.
4. **Plan-level no-hit (planner/user):** `HIT_AWARE_ANSWER` ships a 1-hit plan when it is the only plan. The brief's
   "a plan that tanks a hit does not ship" is stricter than the shipped behaviour. Whether to enforce it is a ruling,
   not this slice.
5. **Fidelity:** no hand-over. The model half did not need to change. Every fork used the shipped
   `wandShotChaserHit` key as-is.
6. **Model refusals seen in the census (fidelity's queue, FYI):** 14 legs refuse on `a WandShot … would collide with
   … Enemy-typed bod(ies)` (L63/75/77/78/80/101) and 6 on L98's IceTurret+WandShot, with the Wand selected. These are
   existing keys of the model, which are OFF, not this slice's.
7. **Cleanup:** the dev server I started on :8000 was stopped by PID. Scratch probes live in the session scratchpad
   only; the census and play tools are copied under `…-evidence/tools/`.
