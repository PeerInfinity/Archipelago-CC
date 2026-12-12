# seedling-fidelity-crusherjam — a crusher whose charge is jammed by a Solid

Wave 76, build session `seedling-fidelity-crusherjam`, planner `seedling-fidelity-planning-33`.

⚖ **GO.** Robert, 2026-12-12 (planning-33's session), on the L107 hand-over: *"Model the jam: W76 slice
(Recommended)"*. The option text: one OFF key; conservative on both open questions; game witnesses; the hammer leg's rows
reused as its test.

## 1. Start SHA, head, branch

- **Base:** `5cf647f094170ee50c643ae53d90d5792ace9a38` (main at the GO). The branch was cut there and has not been
  merged or rebased.
- **Harness branch:** `claude/crusher-jam-charge-detection-x23ypa` (the local branch is `seedling-fidelity-crusherjam`).
- **Head:** this report's commit. The chat message names its SHA. The last CODE commit is `24781461` (the docs index; the last commit touching `frontend/**`).
- **Commits:** `c2ba110c` (the key, the jam logic, the leg fixture), `14c418e9` (the key-order pins), `907e9a67` (the D1
  game witnesses and their probe), `03252f40` (the rows), `62aac371` (the solver-surface census and the instruments
  reference), `6222df09` (`FAMILY_BLOCKS` + the surface doc, `boxLock`'s list, the shipped-defaults skip, the doc
  block), `24781461` (the docs index), then this report.

## 2. The answer first

**PASS, with one case STOPPED (partial reach).** The new key is `CONTACT_FIDELITY.crusherJamAware`, default OFF, placed
LAST. With it ON, `crusherSightDanger` (and the rects arm of `crusherDanger`) asks one more question: can the scanned
charge take its first 1 px step? A lane is no trigger when that step meets a blocker that is **pinned** for the danger's
window:
- a plain tile is pinned for any window;
- a pushable block is pinned when every pusher that can act in the window moves it less than its overlap with the step.

**The one thing to know first:** the key closes the hammer's L107 hand-over, and only that, on every surface measured:
- **The leg:** with `partialDodgeReprobe` ON, the leg goes from refused at every arrival phase (180/180, at
  `crusher@32,0` lane S) to solved at every phase. Each solve is hitless, never touches the crusher, and gives **the
  defaults' own plan** (slow row).
- **Node census (115 legs):** the key moves nothing with the defaults. With the re-probe ON it moves exactly L107, back
  to the defaults' answer.
- **Inertia:** the acceptance md5 is unchanged in all four arms, the 643 tape pairs are unchanged, and OFF is
  byte-inert.
- **Hits:** no leg, tape or route turns hit-taking.

## 3. D1 — the census, the witnesses, the map

### 3.1 The census: every crusher, every charge path (static load, `levelWorld` + `crusher.crusherRect`)

There are four crushers in the game. "Reach" is the number of 1 px steps before the first step whose rect meets a
Solid. 0 is a jam; 640 means no Solid in the room.

| level | crusher | E | N | W | S |
|---|---|---|---|---|---|
| 41 | `crusher@240,64` | 0, tile | 0, tile (dark wall) | **0, `breakablerock@224,64`** | 0, tile |
| 42 | `crusher@96,144` | **0, `crusher@128,144`** | 0, tile | **32**, tile | 0, tile |
| 42 | `crusher@128,144` | **48**, tile | 0, tile | **0, `crusher@96,144`** | 0, tile |
| 107 | `crusher@32,0` | 0, tile | 640 | 640 | **112** to a tile; **0 while `pushableblockfire` sits at x 48** |

The movable blockers, and who can move them:
- **L41 W: `breakablerock@224,64`.** The player's swing breaks it, and a crusher's own rock shield is the SEARCHGAPS
  D-A case. ON: **not pinned** ("anything else can leave"), so the full lane is kept (stricter).
- **L42 E/W: the other crusher.** It moves when it charges. ON: not pinned, full lane.
- **L107 S: `pushableblockfire@64,32`.**
  - The only pushers of a fire block in the model are the room's `pulser@80,32` ('Pulse', away from the pulser's
    point; it pushes the block **W**) and the player's Fire press.
  - Enemies and falling rocks push no block in the model. L107 has neither.
  - The pulser is armed only after the player presses `buttonroom@288,176`, which is latched. It shoves the block from
    x 64 to x 48 over t3–t34. Its next pulse cannot reach the block (ring radius 22), but the key does not require the
    reach (stricter).
  - From x 48, a W push would clear the step after 32 px, which is 64 ticks at `PUSHABLE_SPEED` 0.5 px/tick.
- **Partial reach (L42 W 32, L42 E 48, L107 S 112 with the block away):** the crusher MOVES. Not priced (§4.3).

Whether the walk sees the crusher with the blocker in or out: L107 is the one room where it does both.
- **Out:** at the arrival the block is at x 64; the step is clear and the lane is a trigger, correctly.
- **In:** from t34 the block is under the step and the player walks lane S (the hammer's §3).
- In L41 and L42 the static jams (tiles) sit in lanes the player cannot stand in with a clear sight line: walls on
  that side. One exception is L42's crusher@96,144 S lane under the **rects** arm (`CRUSHER_BAIT` off), §6.4.

### 3.2 The witnesses (p4g, `seedling_bot_ap_p4g`, delivered set `seedling-vanilla-record-23510f80`)

Each shape ran on a fresh page with its own `set_id` (`botLoadLevels`, `botLoadTape`, `botStart`).
- Instrument: `scripts/procgen/probe-seedling-crusherjam.mjs` (box lock; `--record` writes the fixtures).
- Staging: L107 is booted at the hammer leg's arrival (288,176), with the leg's seam (time 4884, `hasFire`) and RNG
  (seed 83904714, split). Then the defaults plan's first 355 ticks replay, so the button arms the pulser exactly as on
  the leg.
- Every sampled tick compares the player, the block and the hits; deaths are compared from the `dead_frames` steps.
- **ALL CHECKS PASSED: game = model on every sample of every shape.**

| shape | what | game | model | GAP? |
|---|---|---|---|---|
| (i) `jam` (520 t) | the block settles under the crusher at t34; the player stands in lane S from t319 to the end | never hit, no death | the same; the crusher stays at its park (48,16); danger OFF = trigger lane S on t319–520, **ON = none** | **NO GAP** (ON = game; OFF over-prices) |
| (ii) `unjam` (520 t) | the jam prefix, then up t356–372, right t380–381, **Fire t386–387** beside the block | the block glides E from t392 and reaches x 64 at t423. **The charge resumes and kills on t423** | the same death tick; ON names lane S from t392 (the block is gliding: not pinned) through t422 | **NO GAP** |
| (iii) partial reach | — | not run | — | **STOPPED** (§4.3): full lane kept, stricter |
| (iv) `control` (120 t) | boot at (40,72), the pulser never armed, the block stays at x 64 | the crusher charges at once; deaths at t47 and t94 | the same; OFF and ON both name the lane | **NO GAP** |

The cosmetic RNG moves no hit or body here: the streams agree tick for tick under the split RNG.

### 3.3 The map (read)

- **`crusher.stepCrusher` / `levelRun.stepCrushersNow`** (the run's `Crusher.update`, `Crusher.as:63-90`):
  - at rest, snap to the grid, then `scanCrusher` (sight line first, then the inclusive lanes; the last match wins);
  - set `v`, then step 1 px; the first step whose rect meets a `"Solid"` zeroes `v`.
  - Crushers update after the pushables and the pulser, and before the player.
- **`levelRun.crusherCtx` / `solidsFor`:** `world.solidBoxesForMover(liveOpts, selfId)`, the Solid type only. It
  includes tiles, pushable blocks (live rect), rocks, the other crushers, locks and covers.
- **`crusherBait.crusherSightDanger`:** CRUSHER_BAIT's reader (ON since wave 9). Body contact, "a crusher is CHARGING",
  then the scan.
- **`dangerMap.crusherDanger`:** the CRUSHER_BAIT arm (above), else the rects arm (`crusherVolumesAt`: body + 4 lanes
  through walls).
- **`dangerAt(run, tick, box)`:** `horizon = max(0, tick − run.ticksCompleted)`, from a snapshot run. It is called with
  the transit ETAs and with wait untils.
- **`axePartialStall` / `partialDodgeReprobe`:** the hammer's re-probe of a partial's rest from the stall's end. It asks
  `dangerAt` per sample at its ETA, which is where L107's refusal came from.
- **Every reader of crusher danger:**
  - `dangerAt` (transit/wait), its callers in `solverBot` (`dangerNow`, the wait probes, the stance admits) and the
    hammer's forecast views (all through `dangerAt`; read-only);
  - `dangerVolumes` (the AVOID rung's static rects: **not touched**, it keeps the full lanes, which is stricter);
  - `solverBot.js:1251`, the bait alignment's `safe(p)`: it calls `crusherSightDanger` **without a window**, so it is
    unchanged under the key (hand-over §8).

## 4. The key

### 4.1 `CONTACT_FIDELITY.crusherJamAware` (OFF, LAST)

- **Place:** after `wandShotKill` (the base's last key).
- **Counts:** the base has 164 keys (129 ON) and 301 `SOLVER_ENV_NAMES`. The head has 165 keys (129 ON) and 302 names.
- **Env:** `SEEDLING_CRUSHER_JAM_AWARE=0|1` (the env lines after `WAND_SHOT_KILL`'s), and `SOLVER_ENV_NAMES` gains
  `SEEDLING_CRUSHER_JAM_AWARE`, sorted and unique.
- **Doc block:** in `contactFidelity.js`. It holds the game, the witness, the rule, the window, the pushers, the stricter
  choices and the hand-overs.
- **Code:**
  - `crusherBait.crusherChargeJam(run, c, dir, solids, window)`, which holds the rule;
  - `crusherBait.pushableHeld` (the pushers);
  - `crusherBait.crusherLaneJammedNoSight` (the rects arm's scan, with no shield);
  - `crusherSightDanger`'s fifth argument `jam`, which only `dangerMap` hands;
  - `crusherDanger(run, box, horizon)`, which `dangerAt` passes its horizon to;
  - `solverView` re-exports `PUSHABLE_SPEED`.

### 4.2 The window bound

- **The window** is the crusher updates from the danger's snapshot to the one that scans the asked box:
  **`horizon + 1`**.
  - The box stands at `run.ticksCompleted + horizon`, and the crusher updates before the player, so the update that
    scans it is that tick's.
  - A direct `crusherDanger(run, box)` is horizon 0, window 1.
- **The bound:** over the window, a block moves at most `PUSHABLE_SPEED × window` px along any direction a pusher can
  give it (`pushables.stepPushable`'s glide, whatever pushed it).
  - The jam holds iff that bound is less than the block's overlap with the step in every such direction.
  - L107: the pulser can push only W, and the W overlap is 32, so the jam holds for windows 1–63 and not for 64 or more
    (row). The re-probe's transit asks on this leg use horizons from 1 to about 7.
- **The question is asked from the snapshot's state:**
  - a block **gliding** at the snapshot (`pushesSettled` false) is never pinned;
  - a block that is sinking (`destroy`) or rests on a destroying tile is never pinned;
  - so no future glide is missed.

### 4.3 The stricter choices (⚖ Robert's standing preference)

1. **Partial reach is STOPPED.** If the first step is clear, the crusher moves (k px, then its first Solid), so the full
   lane stays a trigger.
   - No game witness was taken for a partial charge, and the swept body is not priced.
   - The census's partial reaches are L42 W 32 / E 48 and L107 S 112. There the full lane is what the model prices
     today.
2. **Pushers:** every pulser in the room pushes, whether or not its ring reaches. A spear block (a weapon press) or a
   walk block (the walk's own lean) is pushed in all four directions.
3. **Anything that is not a tile or a pushable can leave:** a rock (the swing breaks it), another crusher (it charges),
   a fallen rock, a lock, a cover. Full lane.
4. A crusher off its grid snap: full lane. A tile at a bridge's cell: full lane.
5. `dangerVolumes` (AVOID) is not changed: full lanes.
6. **The one looser reading, named:** the player's own Fire press is NOT counted as a pusher in the window.
   - The window is a walk's or a wait's (`dangerAt`'s two modes), and a walk presses nothing.
   - `swordTick` is a sword swing at horizon 0 (window 1, ≤ 0.5 px of glide; L107's smallest overlap is 1 px).
   - A caller that asks `dangerAt` across a Fire press is a hand-over (§8).
   - An earlier draft counted it with a reach disc. It unpinned L107 at window 4 (a press from the north pushes the
     block S, and the S overlap is 1 px), which is a press no walk makes.

### 4.4 The rows

**`fidelityCrusherJam.test.js` (fast tier, about 5 s):**

| group | rows |
|---|---|
| the key | ships OFF and LAST; its env name is in the solver channel, sorted and unique |
| the witnesses replay on the model | jam / unjam / control: every sampled tick's player, block and hits equal the game's, and the deaths (from `dead_frames`) equal the model's; jam never hit, the block x 64 → 48 over t3–t34, then still, the crusher parked; unjam kills on t423; control kills at t47, t94 |
| the danger OFF vs ON, per witness | jam: OFF lane S on t319–520, ON none; unjam: OFF t319–422, ON t392–422; control: ON = OFF |
| `crusherChargeJam` at the jam state (t360) | jammed at windows 1, 7, 63; NOT at 64 ("can be pushed W by pulser@80,32"); partial reach (the block 1 px lower) → "the first step is clear" → full lane; a tile jams any window; off-snap never; window 0 throws; the rects arm (`withCrusherBait(false)`) reads the same jam, and a far horizon (200) keeps the lane |
| the L107 leg, re-probe ON | key OFF refuses at `crusher:crusher@32,0 (trigger lane S…` under 640 work; key ON solves under 640 with the defaults' plan; key ON alone leaves the defaults plan and work unchanged |

**`fidelityCrusherJam.slow.test.js`:** the leg over arrival phases d 0–179 with the re-probe ON.
- Key OFF refuses at the crusher's lane S at every phase.
- Key ON solves every phase with 0 hits, 0 deaths and 0 crusher contacts, leaves the room, and gives the defaults'
  answer.
- Measured locally: 1 passed, 107 s.

**Fixtures** (`frontend/modules/seedlingDemo/fixtures/crusherjam-witness/`, ADDED):
- `jam.json`, `unjam.json`, `control.json`: the game's samples and the tapes;
- `l107-leg-request.json.gz`: copied byte for byte from `63e203f0…:…/hammer-l107-reprobe/l107-leg-request.json.gz`.

The hammer's test file is untouched.

### 4.5 The mutants (copy + restore; `crusherBait.js` restored from a scratch copy, tree clean after each)

| mutant | predicted | shown |
|---|---|---|
| **M1** ignore the blocker (every scanned lane is jammed) | control, unjam, window bound, partial, rects arm red | **5 failed** / 15: unjam, control, window bound, partial reach, rects arm |
| **M2** ignore the pushers (the snapshot-only prototype: a present block is always pinned) | unjam (gliding block) and window bound red; the leg rows still green (the prototype solved it) | **3 failed**: unjam, window bound, rects arm (its far-horizon row); the leg rows green |
| **M3** full reach on a partial (a Solid anywhere in the lane jams) | partial-reach row red | **1 failed**: partial reach |

## 5. D3 — the ON measurement

### 5.1 Byte-inertia OFF

- `git diff --name-only --diff-filter=MD 5cf647f094 HEAD | grep -aE 'fixtures/|golden|tapes/'` is **EMPTY**.
- Added: the four witness fixtures above.

### 5.2 `batch-seedling-acceptance.mjs | md5sum`

| arm | md5 |
|---|---|
| base `5cf647f094` | `391322d681b7aa0229d94b3f6906d024` |
| head, OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_CRUSHER_JAM_AWARE=1` | `391322d681b7aa0229d94b3f6906d024` |
| head, + `SEEDLING_PARTIAL_DODGE_REPROBE=1` | `391322d681b7aa0229d94b3f6906d024` |

No seed or field moved (the standing OFF value, in all four arms).

### 5.3 Every committed tape, OFF vs ON

`tapeRunner.test.js`'s pairs (the APFLIP `pairs.py` method):
- OFF: **643 `34d77a82c4e3a491f821095b4c543ada`, 0 non-pass**.
- ON: **643 `34d77a82…`, 0 non-pass**.

No tape moves a field. The run never reads the danger model: the key changes a solver reader, not the simulation.

### 5.4 The subject-word tests with the key ON

**The fast files** that name a subject word:
- 196 files, 5515 rows, with `SEEDLING_CRUSHER_JAM_AWARE=1`, measured at `62aac371`
  (`-evidence/d3/subject-fast-on-nonpass.txt`): **6 non-pass**.
- Re-run at the head, the ON movers are the last two rows below. The first four were the slice's own gate defects,
  each red OFF as well, and are fixed in `6222df09`.

| file:row | class | what |
|---|---|---|
| `scripts/procgen/boxLock.test.js:386` | **slice defect, fixed** (red OFF too) | the new probe takes the box inside `main`, so it belongs in the guarded list (added last) |
| `frontend/modules/seedlingDemo/entityBlocks.test.js:155` and `:162` | **slice defect, fixed** (red OFF too) | `FAMILY_BLOCKS` and the surface doc's table now name `crusherBait` for `pushables`, `pushesSettled` and `openBridges`, and `dangerMap` for `crushersParked` |
| `frontend/modules/seedlingDemo/contactFidelity.test.js:126` | **OFF-contract** (now skips under the env, like every key's) | the shipped-defaults row |
| `frontend/modules/seedlingDemo/dangerMap.test.js:289` | **OFF-contract** | a stub run (no world, no `crushersParked`) pinning the rects arm's lane reading; ON asks the room and the stub has none (TypeError) |
| `frontend/modules/seedlingDemo/fidelityCrusher.test.js:110` | **OFF-contract, game-derived** | L42 `crusher@96,144`'s south lane under the rects arm (`CRUSHER_BAIT` off). Its first S step meets a tile (census reach 0), so `stepCrusher` cannot move it and ON drops the lane. The row's own claim ("the game's scan does not") is what ON now says of the rects too |

**Every `.slow.`/`.train.` file** that names a subject word, ON, one at a time (`-evidence/d3/heavy-on.txt`):
- 15 files, **0 non-pass**: `deriveLevelWorldLogic.slow`, `fidelityCorpseBump2.train`, `fidelityDeadFrame2.slow`,
  `fidelityL40Bk2Solver.train`, `fidelityL40Latch.train`, `fidelityWandChaserHit.slow`, and the hammer train rows
  `hammerApitemStartWait`, `hammerApproachOrder`, `hammerAxeHubHug`, `hammerBombPhase`, `hammerKeylockTurretEdgeBait`,
  `hammerLatchWeigh`, `hammerWallFlyerGaps`, `jsRuntimeSolverForkRun.slow`, `phasePartialPrefix.train`.
- My own `.slow.` passes ON by construction.

**The hammer's `hammerL107Reprobe.test.js`** (at `63e203f0`, not on this base, untouched): two of its rows read the
module's key, the re-probe's refusal ("refuses at the crusher's trigger lane") and THE DISAGREEMENT ("the danger names
lane S"). Both are by construction what the key closes, so a flip turns them red and the hammer must re-pin them
(hand-over §8).

### 5.5 The 115-leg census

**Method:** the hammer's `census/sweep.sh`, on this tree.
- The 115 keys of `census/legs-keys.txt`, taken from `seedling-divergence-legs.mjs --presets=seedling_playthrough
  --carry-route-flags --stage-edge-events` (920 legs; all 115 matched).
- The page: `seedling_bot_ap_p4h`, mode bare, under the box lock, one arm after another.
- The node solves: the defaults arm's captured first requests, with `nodecensus.mjs` (budgets 640 → 2560, hits
  replayed). Evidence is in `-evidence/census/`.

**Node (deterministic; 104 requests):**

| arm | ok | hits > 0 | movers vs |
|---|---|---|---|
| base `5cf647f0`, defaults | 73 | 1 (L105) | — |
| head, defaults | 73 | 1 (L105) | **= base, byte for byte** |
| head, + key | 73 | 1 (L105) | defaults: **0 movers** |
| head, + re-probe | 72 | 1 (L105) | defaults: L107 (done → refused at `crusher:crusher@32,0`), L104 (refused both, reason only); = base + re-probe, byte for byte |
| head, + re-probe + key | 73 | 1 (L105) | re-probe: **1 mover, L107** → ok, 389 t, 0 hits, answer `8de2ac2a9113` = the defaults' answer |

**Page (one run per arm):**

| arm | done | failed | skipped | crossed | roomHits > 0 |
|---|---|---|---|---|---|
| defaults | 73 | 32 | 10 | 0 | 1 (715, L105) |
| + re-probe | 72 | 33 | 10 | 0 | 0 |
| + key | 72 | 32 | 10 | 1 | 0 |
| + re-probe + key | 73 | 32 | 10 | 0 | 0 |

- **re-probe → re-probe + key: exactly one end mover, L107 (721) failed → done.**
- The other page movers (L79 577, L103 707, L105 715, L108 724) all fall in rooms with **no crusher**. Some move
  between the two key-free arms too. Each is explained:
  - **The seam:** the page arms arrive at different clocks (`seamTime`; L103 11361 vs ~10319, an axe phase).
  - **L79's `crossed`:** a harness race, the same 7-tick `walk` plan in every arm (`seedlingDivergenceLab.js:252`:
    the player is out of the room before the engine's `done` counter, polled every 200 ms).
  - **Proof:** I re-ran those four legs on the page, defaults and + key, capturing each arm's requests. Then I solved
    **each arm's requests in node with the key OFF and ON. Each set is identical under both**
    (`census/mvnc-*.jsonl`).
  - L105 solves at the key arm's seam (5045) and refuses at the defaults arm's seam (5054), whatever the key.
- **The crusher rooms outside the 115** (L41 364 and 864; L42 365 and 366), page, all four arms: **0 movers**.
  - Node over their requests, OFF = ON = re-probe + ON, byte for byte.
  - That includes L42's totem `bait, walk` 1558 t (the bait alignment reads no window) and L41's totem refusal at
    `crusher@240,64` (its W lane is shielded by a rock, which is not a pinned jam).

### 5.6 The hitless → hit gate

**PASS: nothing turns hit-taking ON.**
- **Tapes:** 643 pairs identical.
- **Acceptance:** md5 identical in all four arms.
- **The six solve `--check`s:** identical md5s OFF and ON (`7486f32e 93f75467 88e33db7 35456fbc 6cd35fe1 be9c19c8`,
  all exit 0).
- **Node census:** hits identical in every arm. The one hit-taking row (L105, 1 hit) is the same at the base and in
  all four arms.
- **Page census:** `roomHits` went up in 0 legs in every pairwise comparison, and ON took none.
- **The L107 leg:** ON is hitless at all 180 phases (0 hits, 0 deaths, 0 crusher contacts).
- **The game:** the jam witness is hitless in the game and the model. Where the game kills (unjam, control), ON prices
  the lane.

## 6. Gates

**Bounded vitest:** the brief's list, plus every file `grep -a -l` finds for the touched functions and the key, the
key-order pins, `entityBlocks` and `boxLock`.
- Head `24781461`: **58 files, 1735 passed**.
- Base `5cf647f0`: **57 files, 1714 passed** (the same list minus the new file).
- The difference is `fidelityCrusherJam` (20 rows) and `contactFidelityHook` (+1, one generated row per key).

| check | head |
|---|---|
| `ci-producer-checks.mjs --jobs=3` | 101 run, 2 red, 2 skipped. **`action-nodes-compile`**: the `mystery-clue-game` submodule is not checked out here (environmental; the same red before any of my files). **TREE-MOVED**: my evidence folder appeared mid-run, not written by a `--check`. Every Seedling producer is green |
| `check-procgen-docs.mjs` | ALL CHECKS PASSED |
| `generate-procgen-reference.mjs --check` | ALL 7 MODULES AND 5 REGIONS MATCH (regenerated twice: the new probe; the surface doc's table) |
| `census-seedling-solver-surface.mjs --check` | GREEN, 383 rows (`--write` added `crusherBait`'s reaches; `PUSHABLE_SPEED` classified `seedling`/`constant`) |
| `census-seedling-constants.mjs --check` | PASS (7352 literals, 0 new or vanished) |
| `refresh-seedling-derived-rules.mjs --check` | OK, fresh and on count |
| `check-procgen-help.mjs` | ALL PASS (570 instruments) |
| six `solve-seedling-*.mjs --check` | all green, exit 0, OFF and ON identical |
| `node scripts/procgen/ci-vitest-summary.mjs 24781461` | run 49021671768 **success**: vitest (unfiltered) 1728/34674, **34674 passed, 0 failed**; slow battery 60/539, 539 passed; every other job in the run (Producer `--check`s, headless procgen gates, browser gate shards) success; the train tier skipped on a slice push |

- **The train tier** was not dispatched (403 from here). For the planner:
  `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/crusher-jam-charge-detection-x23ypa -f train_only=true`.
- **CI at `03252f40`** (the rows commit) was red: 31 failed. Every one is a slice defect fixed in a later commit:
  - the solver-surface contract and its mutants, and the instruments index (`62aac371`);
  - `boxLock` and `entityBlocks` (`6222df09`);
  - the docs index (`24781461`).

## 7. What the brief got wrong (measured)

- **"Enemies that push, falling rocks":** nothing in the model moves a pushable block except a pulser's pulse, the
  player's Fire press (fire blocks), a weapon press (spear blocks) and the walk's lean (walk blocks). There are no
  enemy pushers and no rock pushers. L107 has neither.
- **The census scope:** the game has four crushers. L107 is the only room where a pushable can jam one. L41's
  rock-shielded W lane and L42's crusher-against-crusher lanes are blockers that can leave (full lane, stricter).
- **Witness (iii), partial reach:** I could not stage one inside this slice's licence (a crusher charging k px into a
  Solid with the player in the lane). It is STOPPED, as the brief allows.
- **The OFF-contract reds the brief did not foresee:** `dangerMap.test.js:289`'s stub and `fidelityCrusher.test.js:110`'s
  rects pin (both above).
- **The gate list missed two files:** `entityBlocks.test.js` and `boxLock.test.js`, which CI caught at `03252f40`. I
  have added them to my own gate set.

## 8. Hand-overs

1. **Hammer (`seedling-hammer-phase-planning-26`): the bait alignment.**
   - `solverBot.js:1251`'s `safe(p)` calls `crusherSightDanger` without a window, so it reads the full lanes whatever
     the key.
   - If the hammer wants bait stances to use the jam, it hands `{ window }` (its horizon + 1). That is its solver view;
     I have not edited it.
2. **Hammer: `hammerL107Reprobe.test.js`** (at `63e203f0`).
   - Its re-probe refusal row and its disagreement row pin the danger at the module defaults.
   - Under `SEEDLING_CRUSHER_JAM_AWARE=1` both no longer hold: the key exists to close that refusal and that
     disagreement.
   - A flip needs them re-pinned. The rows here hold the ON answer.
3. **Any `dangerAt` asked across a Fire press.** The jam does not count the player's own press as a pusher (a walk or
   wait presses nothing). A caller that plans a Fire press inside the window must ask without the key, or hand the
   press in. None exists today; `swordTick` is a sword at horizon 0.
4. **Partial reach** (a swept body up to the first Solid) is open, not priced. It needs a game witness first (L42 W 32
   / E 48 are the candidates).
5. **The flip** is the planner's: there is no flip licence here. The evidence for one: the 180-phase slow row, the
   node and page censuses, the hit gate, and the witnesses.

## 9. Residue

- **L105** (`level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`) is not this slice: its room has no crusher,
  and it is identical at the base and in every arm.
  - Its node replay of the defaults plan takes **1 hit**.
  - The page defaults arm took `roomHits.max 1`.
  - This is a no-hit concern for the hammer.
- **L104** (node): refused in all arms. Only the reason changes under the re-probe (no corridor → `chaser:jellyfish`),
  the hammer's known row.
- **L108 (724) on the page:** the defaults arm refused to build the level from the arrival ("the tape clears tag(s)
  1"). The other arms built it at later seams. This is page-history staging, independent of the key.
- **The page census ran with an uncommitted comment edit on disk for about 2 minutes** during the defaults arm. It was
  `contactFidelity.js`'s doc block, comments only, parked as a patch once the lock refused the commit. The defaults
  arm's rows may carry `treeMoved`. The node census is byte-identical to the base's, which bounds it.
- **`ci-producer-checks`' ActionNodes row:** 6 of 8 presets differ because the `mystery-clue-game` submodule is not
  checked out in this container. This is environmental.
- The dev server (port 9798) was killed by its PID. The base worktree in the scratchpad is detached and untouched.
