# seedling-fidelity-l54axe — the spinning axe at the L54 (128,448) landing

Slice `seedling-fidelity-l54axe`, planner `seedling-fidelity-planning-35`, wave 77. MEASURE ONLY. ⚖ the maintainer
2026-12-14 (answer 1577d661, *"Probe the L54 conch death"*). Nothing here is meant to land as it is.

## 1. SHAs

- Start: `233abc0b40` (origin/main, "train: nes-rom-s8 af56609ee0"). Main had not moved at the start.
- Head: this report's commit. The evidence commits under it are `9348628d` (axe witness + model), `80d8cd22` (routes at
  main), `f22a12ea` (solver at wbarm2), `08ab6b75` (sweep grid + PNG), `acad72f1` (the scratch probes' `--help` door),
  and `59f30751` (the instruments index regenerated for those probes; drop it with the scripts on harvest).
- Branch: `claude/l54-conch-death-probe-i0vnzw`.
- Follow-ups followed: one, from `seedling-fidelity-planning-35` (it came as a cross-session message, not a scheduled
  trigger). It asked, for any exit rated (c): the exit rows by name, the held-direction outcomes with the conch, and a
  PNG of the landing with the axe's sweep. No exit is rated (c), but all three are supplied anyway (§3, §5, §7).

## 2. The answer

| exit of `level_54__r27c8` (rules name) | verdict |
|---|---|
| `level_54__r27c8 -> level_52__r0c7` (the L52 door) | **(b) NO DEFECT** |
| `level_54__r27c8 -> level_54__r18c15` | **(b) NO DEFECT** |
| `level_54__r27c8 -> level_54__r18c19` | **(b) NO DEFECT** |
| `level_54__r27c8 -> level_54__r20c6` | **(b) NO DEFECT** |

- **The model knows the axe exactly.** On 13 game tapes (idle, four held directions, five neighbour tiles, two real
  crossings from L52), the model's x/y stream equals the game's on every tick, byte for byte. Hit ticks, knockback and
  death ticks are all the same. The verdict is MATCH, with no gap in the knockback either.
- **Every exit leaves hitless in the game, with the edge's own inventory** (Progressive Swim only) and with the route's.
- **The one thing to know first:** the idle death is real but it is not a drowning and not a "freeze". The axe hits at
  t41 and t68. The **third** hit, at t88, reaches `hitsMax` 3 and calls `die()`. The axe restarts at angle 0 with
  every new `Game`, so the cycle repeats every 88 ticks. Its phase is fixed by level entry and carried from nothing.
  The escape window is wide: a hitless way out exists even after **36 idle ticks** on arrival (game-confirmed). At 40
  idle ticks the search finds none.
- No verdict is (a) or (c), so there is no OFF key and no stricter rule to propose (§6).

## 3. The axe witness (game)

Instrument: `scripts/procgen/probe-l54axe-witness.mjs --part=game` (measure-only). It uses the bare wasm game
(`seedling_bot_ap_p4h`, headless logic-only, channel proved on each page) and **one fresh page per tape**. A tape whose
tick 0 is not at `spawnFromBoot(boot)` is refused, and none was. A MessageChannel sampler keeps the last `botStatus` /
`botMobiles` sample of every game tick, and it sampled 201/201 ticks on each tape. `botDrain` supplies x/y. Pins:
`sound` and `dead_frames`. RNG `{seed 1, split true}`. The cosmetic RNG is never read.

**The sweep.** `spinningaxe@128,432`, `rate -2`. The hub is at (136,440), with an 8×8 `Solid` and a 12×12 hit rect.
The blade is 32 px long. The blade angle is `2u°` clockwise from +x on screen: right at u0, down at u45, left at u90,
up at u135, a 180-update period. `u` counts the axe's own updates since its constructor. These are live frames only:
the load fade does not turn it.

**The clock (fixed by level entry).** `SpinningAxe` is rebuilt with `angle 0` by every `new Game` (a door or a death).

| tape (fresh page, with the conch) | arrival tick | hits (game) | restarts (game) |
|---|---|---|---|
| boot at (128,448), idle (`idle-conch`) | 0 | 41, 68 (3rd hit → death) | 88, 176 |
| real crossing from L52, `up` at t0 (`cross-d0-conch`) | 8 | 49, 76 = arrival+41, +68 | 96, 184 = arrival+88 |
| real crossing after 37 idle ticks in L52 (`cross-d37-conch`) | 45 | 86, 113 = arrival+41, +68 | 133, 221 = arrival+88 |
| route seam (sword, **shield**, fire, torch, swim, `hits_max` 3), idle | 0 | 41, 68 | 88, 176 |

The hit lands relative to the arrival, not to the page or to `Game.time`. The shield does not stop it (the call is
`hit(null, …)`). The game's `hits` counter never shows the 3rd hit, because `die()` rebuilds the world in the same
frame. The restart (`dead_frames` 20→40) is that hit.

**The idle sequence, per tick** (`game-idle-conch.json`):
- t41: knocked from (136,456) with vx −4.39; it comes to rest at (114.48,456) at t50.
- t68: knocked up-left; it comes to rest at (110.77,440.94) at t77.
- t88: the 3rd hit, then `die()` and `restartLevel()`: the player is back at (136,456) and `dead_frames` reads 40.

**The earliest hit per neighbour tile**, for a player standing on the tile (a `new Game` boot there, idle):

| tile | (8,28) landing | (9,28) | (7,28) | (7,27) | (9,27) | (8,29) door | (8,27) |
|---|---|---|---|---|---|---|---|
| game, first hit (update = tick) | 41 | 20 | 64 | 84 | 1 | 43 | the hub's own Solid tile (not a stand) |

The model's per-tile geometry (`zz-l54axe-sweep-grid.mjs` → `sweep-grid.json`) gives the same six numbers.

Evidence, in `frontend/modules/seedlingDemo/fixtures/l54axe-evidence/`:
- `game-<tape>.json`: 13 files, each with the tape, the drained ticks and the per-tick samples.
- `sweep-grid.json`.
- **`l54axe-sweep.png`**: rows 18–29 with the reach, the blade every 5 updates, the first-hit tick per tile (`*` = the
  game measured the same tick), the idle death path, the solver's escape, a Swim-only escape into r18c15, and the
  sub-regions.

## 4. The model's view (main's defaults)

`probe-l54axe-witness.mjs --part=model` runs the same 13 tapes on `createRunForStaging`. `--part=compare` then writes
`compare.json`.

| tape | game hits / restarts | model hits / deaths | x/y |
|---|---|---|---|
| idle-conch | 41, 68 / 88, 176 | 41, 68, **88**, 129, 156, **176** / 88, 176 | equal t0–t200 |
| idle-route | same | same | equal t0–t200 |
| held-left | 68, 88 / 173 | 68, 88, 173 / 173 | equal |
| held-up | 10, 49, 93, 140, 178 / 128 (+ door fades 16, 30, 145, 159) | 10, 49, 93, 128, 140, 178 / 128 | equal |
| held-right, held-down, nb-×5 | as the game | as the game | equal |
| cross-d0, cross-d37 | arrival+41, +68 / arrival+88 | same | equal |

- The model's lethal hit (88, 128, 173, …) is the game's restart tick in every case.
- **Verdict: MATCH.** The model's clock, body and contact all agree, and so does the knockback: x/y are byte-identical
  through both knockbacks and the respawn.
- `levelRun.stepSpinningAxesNow` is ON by default: `CONTACT_FIDELITY.spinningAxePlayerHit`, the user's axe flip of
  2026-10-18.

## 5. Routes out

Inventory: the seed-1 sweep's, for leg 435 (sphere 5.7: sword, shield, fire, torch, swim, `hits_max` 3,
`seam.time` 5293). Every plan and tape below is replayed on a fresh game page.

| exit (rules name) | how asked | solver / search (model) | game | ticks |
|---|---|---|---|---|
| `level_54__r27c8 -> level_52__r0c7` (key `level_54__r27c8 <- in_L52_112_0 -> exit:out_teleporter_128_464`, leg 435) | production sweep, `--page-legs=1` | solved, `walk`, dashless + full, 0 model hits | done, 0 room hits | 7 |
| same leg, node replay of the captured request | `solveAnytime` | solved, 0 model hits | 0 hits, 0 restarts, crosses at t7 | 7 |
| through `r20c6` to the L53 door (`level_54__r27c8 <- in_L52_112_0 -> exit:out_teleporter_144_0`, not a sweep leg) | same request, goal `reach-exit (144,0)` | solved; sub-regions `r20c6@168 > r10c5@408 > r1c8@543 > L53@608`; 0 model hits | 0 hits, 0 restarts, crosses to L53 at t608 | 608 |
| `-> level_54__r18c15` | model beam search (no solver goal kind for it, §9) | route: enters at t71; Swim-only: t74; 0 hits | 0 hits, both | 71 / 74 |
| `-> level_54__r18c19` | same | route t187; Swim-only t189; 0 hits | 0 hits, both | 187 / 189 |
| `-> level_54__r20c6` | same, plus the solver's L53 plan above | route t115; Swim-only t124; 0 hits | 0 hits, both | 115 / 124 |
| `-> r18c15` / `-> r20c6` after 36 idle ticks, Swim only | search, `--idle-prefix=36` | t126 / t157; 0 hits | 0 hits, both | 126 / 157 |

- **At `hammer-flip-wbarm2`** (tip `a36727b921`, which contains `9fb8cfc14b`): the solver and model were imported from
  a detached scratch worktree. Both goals give plans whose inputs and pass rows equal main's (`solve-wbarm2-*.json`).
- The game streams equal the model paths: the L53 plan at every sampled tick, and each search tape's end x/y equals the
  model's exactly.
- **How the escapes work.** Every hitless way out goes round the hub's **west and north** side, behind the blade: the
  player is up-left of the hub by t15, over its top at t30, and out of the 32 px reach by about t40–60. Going east is
  into the blade (u0–u45 sweeps east to south), and `held-right` is hit at t22.

**Legs that start at this landing.**
- Divergence sweep: only leg 435, `level_54__r27c8 <- in_L52_112_0 -> exit:out_teleporter_128_464`. r18c15, r18c19
  and r20c6 are goal-less door-less rooms, so no leg walks into them.
- END survey: none. Its L54 step (leg 6.7, Boss Key 3) starts at the L53 arrival (144,16) and goes
  `r1c8 > r18c15 > r27c8 > level_52__r0c7`. It ends at this landing's door; it does not start here.

**The follow-up's held directions, with the conch** (200 ticks each, fresh page each):

| input | outcome (game = model) |
|---|---|
| idle | dies at t88 (3rd hit), again at t176 |
| up | hit at t10 into the L52 door (crosses at t16). The held `up` brings it straight back to (128,448) at t30. Hit t49 and t93, **dies at t128** |
| down | leaves to L52 at t7, no hit, alive |
| left | stuck against the wall at (119,456): hit t68 and t88, **dies at t173** |
| right | hit at t22, knocked into the L52 door at t26, alive in L52 |

Evidence: `l54axe-evidence/routes/`.
- `leg435-request.json`: the captured production request.
- `sweep-leg435-main-row.jsonl`.
- `solve-{main,wbarm2}-{L52door,L53door}.json`: plans with their tapes.
- `candidates-*.json` and `search-*.json`: the search inputs.
- `game-l54axe-*.json`: the game streams and samples.

## 6. Proposals

None. No exit needs an OFF key (no (a)) or a stricter rule (no (c)).

## 7. The held-direction aside

**No.** No rule or model claim depends on "dies" there today:
- Since 2026-10-06 the generator charges a landing on IDLE lethality only (`seedlingLethalArrivals.js`). L54 (144,16)
  and L58 (48,96) are idle-lethal and charged either way.
- The lethal-landings probe's `walksOff` is evidence that no check reads.
- The model agrees with the fixed probe's game: held `left` stays alive at L54 (144,16), ending at (130.4,24), the
  game's end position. It also stays alive at L58 (48,96), ending at (34.0,104.0). Idle dies 5 times at each.
- **The docblock of `frontend/modules/seedlingDemo/seedlingLethalArrivals.js` (lines 16–20) is now false.** It says the
  wasm game drowns both under a held `left`, and that the model's walk-off was "a model-fidelity gap". The game was
  measured on a reused page; the model was right. This is a hand-over to rules (§10). No rule changes.

## 8. Acceptance md5

`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`: **`391322d681b7aa0229d94b3f6906d024`** at
base `233abc0b40` and again at head `59f30751`, which is the tree this report adds only a markdown file to. This
matches the brief's expectation. `shakeExactSplit` was untouched.

Bounded checks:
- `node --check` passes on the three scratch scripts.
- `check-procgen-help.mjs --only=<each>` passes, after `acad72f1`.
- `npx vitest run --maxWorkers=3 scripts/test/no*References.test.js`: 2/2.
- `frontend/modules/procgenDocs/generated.test.js`: 55/55 after the regen.

## 9. What the brief got wrong (measured)

1. **"knocked back at t45–53 (left) and t72–80 (up), then freezes and restarts at about t88".** With a correct boot,
   the hits are at **t41 and t68**. The restart at t88 is a **third hit** reaching `hitsMax`, not a freeze after the
   second. The hammer report's ticks came from its debug run `dbg2`, whose boot fade landed late at tick 4: 41+4 = 45,
   68+4 = 72, and 88+4 = 92, its "restart at tick 92".
2. **"the solver's answer per exit".** The solver cannot be asked for r18c15, r18c19 or r20c6.
   - `assertGoal` knows `reach-exit`, `reach-pit`, `collect-placement`, `encounter`, and so on, but no sub-region or
     cell goal. `reach-cell` is listed in `decisionTrace.KNOWN_GOAL_KINDS` only.
   - In production a logical link is never solved on its own; it is crossed on the way to a door or location goal.
   - So the solver half is the one door goal beyond the links (the L53 door, which went via r20c6). The three
     sub-regions were answered by a model search plus a game replay.
3. **The region is not what the name suggests.**
   - `level_54__r27c8` is a single tile: (8,27), the ground under the axe's hub.
   - The landing (8,28) is water, which the partition treats as crossing material, not as part of any sub-region.
   - r18c19 is the single ice tile (19,18) at the far top-right. r20c6 is two ground tiles, (6,20) and (6,21).
4. **"which seed-1 divergence-sweep / END-survey legs start at this landing".** Only sweep leg 435 does. The END
   survey passes through `r27c8` in the other direction (§5).
5. **"tip 9fb8cfc14b or later".** The tip was `a36727b921`, a merge of main into the branch; `9fb8cfc14b` is its
   ancestor. Its solver answers here are main's.

## 10. Residue and hand-overs

- **To rules (`seedling-rules-planning-18`):** nothing to decide for L54 (128,448). The edge's Swim-only charge is
  honest: every exit has a hitless way out in the game. One docblock is stale: `seedlingLethalArrivals.js` lines
  16–20 (§7). Row: `game-held-left` from the fixed probe, plus the model replay in §7.
- **To hammer:** none needed. One fact for whoever touches arrival timing: the escape needs the player moving by
  about **t36–39 after arrival**.
  - Production holds the room frozen while it solves (`wasm-hold-54`; the load fade does not turn the axe), so leg 435
    and the L53 plan start at u0.
  - A change that let the room run unheld for 40 or more live ticks before the first input would leave no hitless way
    out (search family: 4-tick macro steps × 9 held sets, beam 120).
  - Rows: `search-main-idle{10,20,30,36,40}.json`, `game-l54axe-main-edge-to-*-idle36.json`.
- **To js / the lethal-landings probe owner:** the probe's conch control at L54 (128,448) passes only through its ratio
  arm. Its "the conch saves it" premise holds for drowning, but the axe kills, by the third hit, every 88 ticks.
  Nothing is wrong with the probe's check. Its docblock's CONTROL line ("no restart past the boot's own fade") is false
  at this landing.
- **CI runs I could not dispatch (403 expected), optional:**
  `gh workflow run seedling-probe.yml -R PeerInfinity/Archipelago-CC --ref claude/l54-conch-death-probe-i0vnzw -f probes=probe-l54axe-witness.mjs -f args='--part=game'`
  - It re-witnesses the 13 tapes on a CI runner.
  - It writes the evidence files on the runner and asserts nothing; compare its `GAME` lines with §3.
- **Residue:**
  - All the evidence is under `frontend/modules/seedlingDemo/fixtures/l54axe-evidence/`, about 1.8 MB.
  - Scratch scripts: `scripts/procgen/probe-l54axe-witness.mjs`, `probe-l54axe-routes.mjs`,
    `zz-l54axe-sweep-grid.mjs` and `zz-l54axe-draw.py`, plus the instruments-index regen commit `59f30751`. All
    measure-only, all for the planner to harvest or drop.
  - The dev server on port 9801 was stopped by its PID. The scratch worktree of `hammer-flip-wbarm2` was removed.
    Nothing was pushed anywhere but this branch.
