# seedling-hammer-axe-next — the next axe-wall legs (census at off7)

Slice `seedling-hammer-axe-next` (planner `seedling-hammer-phase-planning-24`). ⚖ The user approved it on 2026-12-08:
*"Another axe leg"*. The brief: measure first; if an axe leg still refuses **at its axe** in the ON arm, build behind a new
OFF switch; if none does, stop after the census.

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `2ed5df5475`. The branch was cut from it and has not been rebased.
- **Branch:** `claude/seedling-hammer-axe-census-yjbjig`.
- **Commits:**
  - `ed3a65f0`: step 1, the census evidence;
  - then this report.
- **Head:** this report's commit. The chat message names its SHA.
- **Code:** none changed. `git diff 2ed5df5475 HEAD` touches only `CC/docs/cloud-reports/`.
- **Planner follow-ups:** none arrived during the session.

## 2. The answer first

**No new switch.** This slice stops after step 1, as the brief provides. Once the existing partial switches can actually
run, no axe leg refuses at its axe at the page's arrival.

**The one thing to know first:** the brief's ON set leaves out **`SEEDLING_PARTIAL_DODGE_REPROBE`**.
- Two switches in that set, `AXE_PARTIAL_STALL` and `PHASE_SERIES_PARTIAL`, are asked only when the re-probe is on
  (`solverBot.js:33348`, `:34051`).
- Without it they never run, and one leg still refuses at its axe:
  `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`, at `spinningaxe@112,144`.
  - That is 158 of 180 arrival phases.
  - It is the l103-axe wall, which is already solved.
- Add the re-probe and that leg never refuses at the axe:
  - the axe partial is driven at all 158 of those phases;
  - 90/180 solve, all hitless and ending in L102;
  - the other 90 refuse at `beamtower@208,248`.
  These are the beam-tower report's numbers, re-measured at this base.

**Census, by arm, over the 87 sweep legs whose room holds a spinning axe** (page `seedling_bot_ap_p4h`, mode bare):

| arm | done | refused | refused AT an axe (ladder) |
|---|---|---|---|
| defaults | 51 | 35 (+1 skipped) | **2**: L101 `spinningaxe@80,224`; L103-from-L104 `spinningaxe@112,144` |
| ON (the brief's 20) | 52 | 34 | **1**: L103-from-L104 `spinningaxe@112,144` |
| ON + WBA | 52 | 34 | **1**: the same leg, the same axe |
| ON + WBA + `PARTIAL_DODGE_REPROBE` | **53** | 33 | **0** |

**The next axe candidate is small.** It is the other L103 leg, `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`.
With the re-probe on, its outcomes over 180 arrival phases are:

| outcome | phases | notes |
|---|---|---|
| refused at `beamtower@208,248` | 114 | the bigger wall |
| refused at `spinningaxe@112,144` | **6** | 3 distinct phases (the period is 90); not a budget question: the same at 10240 and 40960 |
| solved, hitless | 58 | |
| solved with a model-known axe hit | **2** | `modelHits 1`; the solver knows about the hit |

The leg's own page arrival is `done`, 661 t, with 0 hits. The beam is 19× the axe on this leg, so building an axe switch
for 3% of its arrivals is not the next step. See §9.

## 3. The reproduction (measured)

**Leg list.** `node scripts/procgen/seedling-divergence-legs.mjs --presets=seedling_playthrough` gave 896 legs (seed 1).
`tools/axelegs.mjs` keeps the legs whose level holds a `spinningaxe`. That leaves **87 legs** in 9 levels:

| level | axes |
|---|---|
| 48 | `@208,224` |
| 54 | `@128,432` |
| 61 | `@64,144`, `@160,80` |
| 63 | `@128,80` |
| 71 | `@256,144` |
| 75 | `@80,144` |
| 98 | `@96,64`, `@128,64` |
| 101 | `@80,224` |
| 103 | `@112,144` |

The keys are in `axe-legs.txt`. The l103-axe static census (`tools/leg-census.mjs`, re-run here) gives the same 87 and
the same classes (`leg-census.txt`, byte-identical to l103's):

| class | legs |
|---|---|
| REACH+after | 5 |
| reach-only | 2 |
| clear | 42 |
| loc | 22 |
| noplan | 16 |

**"Or whose refusal text names an axe."** A refusal names the dangers of the leg's own room, so only a leg in an axe room
can name an axe. The 87 legs are therefore the whole set.

**Page sweep** (`sweep/sweep.sh`): `probe-seedling-divergence-sweep.mjs --legs=<the 87> --page=seedling_bot_ap_p4h`,
mode bare, one arm after another under the box lock. The ON arms also captured their requests.
- **The arms** (`sweep/env-*.txt`):
  - defaults (no `--solver-env`);
  - **ON**: the brief's 20 names, each `=1`;
  - **ON + WBA**: adds `AXE_TIMING_SWORD_SWAP`, `PRESS_GLIDE_FOLLOW`, `SPEAR_PRESS_GATE_WAIT` and `PRESS_KILL_BOMBS`;
  - **ON + WBA + `PARTIAL_DODGE_REPROBE`**: a fourth arm I added, for the reason in §2.
- **Results:** every arm has 87 rows (`sweep/sw-*.jsonl.gz`), and the comparison is `sweep/census-4arms.txt`
  (`tools/cmp.mjs`).
  - Every `done` row in every arm has `roomHits.max` 0 and no divergences.

**Every leg that is not `done` in the fourth arm**, by its obstacle:

| obstacle (by id) | legs | why it is not an axe question |
|---|---|---|
| `beamtower@208,248` (ladder) | 1: `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | the axe is passed (partial driven); the beam is the beam-tower slice's |
| `darktrap@80,64`, `darktrap@32,272` (ladder) | 6: `level_63__r0c1 <- in_L62_240_304 -> …` ×4, `level_63__r10c2 <- in_L61_224_208 -> exit:out_teleporter_32_304`, `level_63__r10c2 <- in_L65_32_0 -> exit:out_teleporter_0_208` | a static Enemy body; the axe `@128,80` is not on the refusal |
| `buttonroom@32,64` (hold, no cross-room write) | 3: `level_63__r0c1 <- in_L61_224_96 -> …` ×2, `level_63__r0c1 <- in_L62_192_304 -> exit:out_teleporter_0_96` | a cross-room button |
| `button@112,176` (no reachable stance) | 3: `level_71__r14c12 <- … ~> level_71__r0c6 -> exit:out_pit_10_17` | a stance question |
| bag (mode bare): `lightpole@…` (no spear), `shieldlock@288,256` (no Dark Shield), `bosslock@48,144` (no key), `magicallockfire@96,48` (no Fire Wand), `pushableblockspear@112,96` (no spear) | 13 | item gates |
| `level_98 <- in_L93_112_80 / in_L99_112_112 -> exit:out_stairsup_112_112` (kill order: no weapon, no live spinner) | 2 | a kill order |
| no corridor: start tile is water (`level_48__r7c0 <- in_L53_208_64 -> exit:out_teleporter_0_112`, `level_54__r1c8 <- in_L53_144_240 -> exit:out_teleporter_144_0`) | 2 | the arrival tile |
| no corridor: `karlore@112,272` solid (`level_48__r11c9 … -> location:Level 048 - Chest`, `level_48__r2c10 … -> exit:out_pit_2_2`) | 2 | a solid body |
| no corridor, **named `solid:spinningaxe (spinningaxe@128,432)`**: `level_54__r27c8 <- in_L52_112_0 -> exit:out_teleporter_128_464` | 1 | **not the axe**: the planner says *"A\* start tile (8,28) … is not walkable: lethal-terrain Water"*, and the leg's rule is `Has Progressive Swim`, which a bare run lacks. The axe is only the obstacle label |
| skipped | 1: `level_71__r0c6 <- in_L76_0_80 -> location:L71 flag 2: shieldlock@288,256 cleared` | |

**Phase sweeps** (`tools/phase.mjs`, adapted from l103's `phasesweep.mjs` to select a request by key).
- **Method:** each arm's own captured request has its arrival's `staging.seam.time` shifted by d = 0…179 (two periods).
  It is solved as the page solves it (640, then 2560) and replayed for its hits.
- **Outputs:** rows in `phase/*.jsonl`, the summary in `phase/summary.txt`, recipes in `phase/run-*.sh`.

| leg (key) | arm | solved (hitless) | refused at the axe | refused elsewhere |
|---|---|---|---|---|
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | ON + WBA | 22 (22) | **158** | 0 |
| the same | + REPROBE | **90 (90)**, L102; the axe partial driven at 158 | **0** | 90 at `beamtower@208,248` |
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | ON + WBA | **180 (180)**, 318 t | 0 | 0 |
| the same | + REPROBE | 180 (180) | 0 | 0 |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | ON + WBA | 0 | 0 | 178 at `beamtower@208,248`; 2 no-corridor (§9) |
| the same | + REPROBE | 60 (**58**), L104 | **6** (d 15–17, 105–107) | 114 at `beamtower@208,248` |

**The L102 leg's six axe refusals** (`replay/l102-rp-d15.txt`, `replay/l102-rp-d15-17-big-budget.txt`):
- The PHASE series partial has already driven **two** beam stalls (`series.kept 2, driven 2`) before the ladder exhausts
  at `spinningaxe@112,144`, at (104.2,160.0).
- The AXE arm found no stall at the doorstep or at 7 earlier walk offsets (107 previews).
- `AXE_TURN_SIDE` certified none of 3 corridors round the other side.
- The AXE partial was asked but kept nothing.
- At budget 10240 and at 40960 the refusal is the same, at work 3032–3058. It is not a budget refusal.

**The L102 leg's two hit plans** (d 9 and 99; the same answer `9aa72f25243c`; `replay/l102-rp-d9-hit.txt`):
- The dashless pass returns ok with `modelHits {hits 1, deaths 0}`. The `hit-avoid` pass fails after 86 work.
- The AXE partial kept `{t 396, at 0, ticks 3, partial ['beamtower@144,200']}`.
- The hit is `spinningaxe@112,144` at t397, inside that 3-tick stall, with knockback dy +5. The plan still ends in L104,
  624 t.

## 4. Design and change, OFF identity

- **No change:** no code, rows or switch.
- **Acceptance md5** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):
  - base `2ed5df5475`: `391322d681b7aa0229d94b3f6906d024`;
  - head (the evidence commit `ed3a65f0`): `391322d681b7aa0229d94b3f6906d024`.
- No regeneration was owed. The solver surface, procgen reference and docs index are untouched, and no docs under
  `docs/json/developer/procgen/` were edited.

## 5. Rows and bounded vitest runs

None. No code changed, so no rows were owed and no vitest was run (by path or unfiltered). No pytest was run.

## 6. Page play / game witness

- **Page play:** the four census arms in §3. They are 4 × 87 legs on `seedling_bot_ap_p4h` (wasm playback engine,
  headless logic-only, mode bare), under the box lock. A dev server (`serve-nocache.py 8000`) was started for them and
  killed by its PID at the end.
- **The first launch** ran before the server was up, so every page boot failed. Those rows were discarded and the four
  arms were re-run from scratch.
- **No wasm game witness:** no plan of this slice's own was produced. The L103 legs' witnesses are the l103-axe and
  beam-tower reports'.

## 7. Census: which sweep legs this slice can move

None: it changes nothing.

What the census says about the existing switches on the 87 axe-room legs:

| leg (key) | defaults | ON / ON+WBA | + REPROBE | moved by |
|---|---|---|---|---|
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | refused, `spinningaxe@80,224` | **done 318 t** (180/180 phases) | done | `AXE_TURN_SIDE` |
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | refused, `beamtower@208,248` | the same | **done 661 t** (60/180 phases) | `PHASE_SERIES_PARTIAL` + `AXE_TURN_SIDE`, needs the re-probe |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | refused, `spinningaxe@112,144` | the same (158/180 at the axe) | refused at `beamtower@208,248` (90/180 solved) | `AXE_PARTIAL_STALL` + `PHASE_SERIES_PARTIAL`, needs the re-probe |

Every other one of the 87 legs has the same outcome in all four arms.

## 8. What the brief got wrong (measured)

- **"The off6+off7 ON set" is missing the prerequisite of two of its own switches.**
  - `AXE_PARTIAL_STALL` and `PHASE_SERIES_PARTIAL` are gated on `CONTACT_FIDELITY.partialDodgeReprobe`
    (`SEEDLING_PARTIAL_DODGE_REPROBE`), and that name is not in the set. Their own reports name it (set A carries it).
  - In the brief's ON and ON+WBA arms both switches are therefore inert. The leg they solve refuses at its axe at
    158/180 arrivals, and at the page arrival in both arms.
  - Read literally, step 2's condition holds. But the fix already exists: it is one more `=1` in the set, not new code.
    The smallest correct change is that, and this slice makes no other.
- **"The next axe-wall legs from the l101/l103 censuses" do not exist at this base.**
  - With the re-probe on, every leg in an axe room is `done` at its page arrival or refuses at something that is not an
    axe.
  - The one leg still labelled with an axe (`level_54__r27c8 <- in_L52_112_0 -> exit:out_teleporter_128_464`,
    `solid:spinningaxe`) is a water arrival without Swim.
- **The census arms differ only on the three axe-reach legs.** WBA moves none of the 87 legs.

## 9. Residue / hand-overs

- **For the planner: add `SEEDLING_PARTIAL_DODGE_REPROBE=1` to the off6+off7 ON set** wherever it is used to measure
  `AXE_PARTIAL_STALL` or `PHASE_SERIES_PARTIAL`. Without it both switches read as no-ops.
- **The next axe candidate, if one is wanted:** `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` under ON + WBA +
  REPROBE.
  - **6/180 arrivals refuse at `spinningaxe@112,144`.** This is after the PHASE series partial has crossed the beams. The
    stall search, `AXE_TURN_SIDE` and the axe partial all come up empty, and the refusal is the same at 40960.
  - **2/180 return a plan with one model-known axe hit**, taken inside the axe partial's 3-tick stall.
  - **114/180 refuse at `beamtower@208,248`.** The beam is the bigger wall on this leg, and it belongs to the beam-tower
    line.
  - The hit plan (d 9) is the sharper defect. `axePartialOf` keeps a stall whose driven plan is hit by the same axe one
    tick into the stall. It is worth a look before any new axe arm.
  - Witnesses: `capture/req-rp-axe3.jsonl.gz` (key-selected request) and `replay/l102-rp-d9-hit.txt`.
- **ON + WBA without the re-probe has 2/180 no-corridor rows on the L102 leg** (d 2, 92; `replay/l102-onwba-d2.txt`).
  The solve's own start lands on a pit tile at (286.5,142.5), so the planner refuses (*"A\* start tile (17,8) … pit"*).
  The label names the axe, but this is not an axe question. It is unexplained here and disappears with the re-probe.
- **Train-tier dispatch:** none owed. No solver code changed.
- **Landing:** there is nothing to land but this report and its evidence (the planner moves them to the history repo).
- No whole-game walk was run.
- **Cleanup:** the dev server (PID 8049) was killed by its PID. The other files are in the scratchpad.
