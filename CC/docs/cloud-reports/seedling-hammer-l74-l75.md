# Seedling hammer-phase: the L74/L75 pair ON (`seedling-hammer-l74-l75`)

Slice `seedling-hammer-l74-l75`, an Opus cloud build slice. Planner: `seedling-hammer-phase-planning-33`.
Branch: `claude/seedling-hammer-l74-l75-09t6ng` (the harness's branch), reset to the brief's base `2be3e7c859`
(`hammer-l72`). Evidence: `seedling-hammer-l74-l75-evidence/`.

## Answer

**Status: blocked.** `BULB_SHOVE` fails the maintainer's landing condition. It loses routes. `AXE_HUB_HUG` met it
in every measure I ran.

- ⛔ **`BULB_SHOVE` loses 4 of 12 recorded L40 page requests at full defaults (§ 7).** All 4 solve OFF.
  - Legs 367, 387 and 388 (L40 → L43 pit) lose to a crash. A shove preview walks through a door into level 39. The
    request's atlas holds only 2 levels, so `advance` throws "seedling atlas has no level 39", and the whole solve
    aborts. The page sends trimmed atlases like this one. The surveys use the full atlas, so they never see it.
  - Chest from L39 at clock 5233 loses to work. 75 shove previews, none kept, use up the 2560 budget that OFF solves
    within (work 1899). Then `fork()` returns null at the deadline and `previewProgram` crashes on it.
  - Leg 871 and 4 of 9 chest clocks get 44–91 t longer, still hitless. Same cause: work spent on previews.
  - In scratch, catching the preview's throw restores leg 367 exactly (955 t). Catching the null fork does not save
    5233: that loss is the work. I did not commit either change.
- **4 train files (5 rows) are red at the new defaults, all from `BULB_SHOVE`** (§ 6): `hammerShovedLookahead` (the 5233
  control), `hammerChooserPair` (leg 367), `hammerPitWest` (387, 388), and `hammerBodyGate` (work only). I wrapped
  BodyGate as a BEFORE row. I left the three that lose a solve red on purpose: wrapping them would hide the miss.
- **Elsewhere no route was lost and no new hit appeared.** That covers the 13 recorded asks, 124 built L74 arrivals,
  66 L75 chain arrivals, 52 staged L75 clocks, the 4.2 survey (identical) and the end survey (231 → 233, nothing
  lost). The acceptance md5 is the same OFF and ON.
- **L74:** `BULB_SHOVE` takes the 8 recorded asks from 0 solved to 7, hitless, at 640 and at 2560. From built
  arrivals with the Dark Shield it takes 7 of 62 to 43 of 62 (§ 1).
- **L75:** `AXE_HUB_HUG` still earns its place. From L75 arrivals that follow solved L74 plans, it takes 0 of 66 to
  53 of 66, hitless, into L71. Staged in L75 the page's way at 52 clocks, it takes 0 to 46. OFF, every one of these
  refuses. The fixture request that already solves OFF (365 t) is one clock that happens to work.
- **The whole chain, both ON, at page budgets:** 37 of 97 valid arrivals get through L74 and L75 hitless (§ 3).
- **Game witness (p4h wasm, in this session):** 4 L74 plans with the Dark Shield granted and 3 L75 plans. All have 0
  hits, the right arrival, and the player equal to the model on every tick (§ 5).
- **The question:** the branch has both switches ON. The options I see:
  1. Fix the shove's two crash paths (any preview throw, and a null fork, become a refused program) and bound its
     preview work. Then re-measure the L40 requests. This is new work, so it needs the maintainer's word.
  2. Land `AXE_HUB_HUG` ON and keep `BULB_SHOVE` OFF. Without the shove, L74 still stalls, so the hug gains nothing
     in the game until L74 passes.
  3. Land both as they are and accept the L40 losses.
  Leaving a switch OFF is the maintainer's call, not mine.
- **Left to the planner:** that decision, the CI surveys and sweeps, a dispatched train-tier run, the browser game,
  and the landing. Also a second raw `slashRect` path (§ What I could not check) and the refusals that remain (ask 206; the B tape in L75).

## Build

1. `1d5921fd` — two reporting fixes, no default changed.
   - The shove rung now calls `rowFor('shove-hazard', refused)` on its refusing path before it replaces `refused`.
     The time rung's refusal stays in the decision row and in the error text. The wand rung is untouched.
   - `solveSegment`'s view over the run remembers a press held on a tick that starts with no facing
     (`!isFacing(direction)`). That advance goes through `refuseNoFacing(SolverRefusal, …, caller 'drive')`, so the
     run's raw `slashRect: direction -1 is not 0..3` becomes `PRESS_NO_FACING: the press at tN (drive) …`. The model in
     `levelRun.js` and the plan search are unchanged.
   - Proof that nothing else moves: all 13 asks (5 L72→L73, 8 L74→L75), OFF and SHOVE, at 640 and 2560, base vs this
     commit. Verdict, ticks, hits and work are identical 13 of 13. Only 207 and 208 at 2560 (OFF) change text
     (`asks-13.jsonl.gz`).
   - Test: `hammerL74Shove.train.test.js` with fixture `fixtures/hammer-l74-shove/l74-asks-206-208.jsonl.gz`
     (2.4 KB, asks 206 and 208). 4 rows, about 15 s. Mutant A (wrap removed) turns the 208-OFF row red. Mutant B
     (`rowFor` removed) turns the 206 row red. Cost row: 15 s (measured here, not on CI).
2. `d4994c91` — `BULB_SHOVE` and `AXE_HUB_HUG` ON by default. Each reads `SEEDLING_<NAME> !== '0'`, so `=0` opts out.
   Docblocks, the solver's comments and the two default rows are updated.
3. `dd9798ea` — four default-tier BEFORE rows pinned OFF; `5bf5a2e9` — one train row pinned OFF (next section).
4. Docs: `seedling-bot.md` (the defaults and the named refusal), a build-log entry, and the regenerated reference.
   The solver-surface census was rewritten in commit 1.

## Wrapped rows (BEFORE values kept)

| Row | Wrapped with | What it gives at the new defaults |
|---|---|---|
| `hammerAxePartialHitPlan` "OFF: refused at the axe, the arm never asked" | both OFF | still refused at the axe; text hash `a6c90203bd6b` (was `161e00b1e451`) |
| `hammerAxePartialHitPlan` "ON: no stall … the OFF answer stands" | both OFF | same as above |
| `hammerAxeTurnSide` "OFF: refused on the axe, the arm never asked" | both OFF | still refused on the axe; hash `b941372f52bd` (was `71073139da78`) |
| `hammerDashShape` "the D2 counter-example whole" | `AXE_HUB_HUG` OFF | still 368 t; 5 dash windows instead of 8 |
| `hammerBodyGate.train` "PRESS_KILL_CHASERS … ON: … 1287 t" | `BULB_SHOVE` OFF | the same plan (sha `edaf487e71ac`, 1287 t, 0 hits) at work 3215, not 2715 |

**Not wrapped, left red on purpose** (each loses a solve at the new defaults; see § 7):

| Row | Its pins | What it gives now |
|---|---|---|
| `hammerShovedLookahead.train` "control: clock 5233 … OFF = ON, byte-identical (1317 t)" | PKH, PKH-undo, KSS OFF | refused: "Cannot read properties of null (reading 'ledger')" |
| `hammerChooserPair.train` "the measurement arm that asks triples too: 367 …" | PKC OFF, L40 flip OFF | refused (leg 367 ON) |
| `hammerPitWest.train` "388 CHOOSER_CUT ON …" and "387 CHOOSER_CUT ON …" | CHOOSER_CUT ON | refused |

Each switch alone moves the first three texts too (shove alone: `a7d750b22ed4` / `a6607a1e76bb`), so both are pinned.
Only the hug moves the D2 row. No verdict changes in any of them. The `hammerAxeTurnSide` ON row (318 t, 0 hits) passes
unchanged at the new defaults.

## 0. The gate

The 8 L74 asks at 2560 reproduced exactly. No switch: 0 solved, 207 and 208 end on the raw slashRect. `SHOVE=1`: 7
solved with 0 hits (130, 130, 225, 225, 110, 151, 151 t); 206 refused.

## 1. L74

### The 8 recorded asks

| Arm | 640 | 2560 |
|---|---|---|
| OFF, and hug alone | 0 solved | 0 solved |
| shove alone, and both | 7 solved, 0 hits: 153, 130, 225, 225, 126, 197, 197 t | 7 solved, 0 hits: 130, 130, 225, 225, 110, 151, 151 t |

Ask 206 (the first ask after the forced re-entry) refuses in every arm. The kill rung's press-kill dwell refuses it:
"bulb@48,112 has left the world … never became true inside its 299-tick bound". The shove is asked twice and refuses:
"no stance and held set shoves bulb@48,112 clear". Every hold it tried was hit, crossed a door, or left the body in place.

### Arrival phases: the clock does not reach L74

I shifted `staging.seam.time` 31 times over 0–210. Every shift gives the same L74 room state, because the L74 bodies idle
until the player comes near. All 31 refuse the same way (the kill dwell), OFF and ON, with and without the Dark Shield.
So clock phases are not a real spread of L74 arrivals. I built the spread from tape cuts instead.

### Built arrivals (prefix cuts of recorded L74 tapes)

- **A** = ask 204's request (the first arrival, a 285-tick tape), cut at k0..k279 in steps of 9 (32 cuts).
- **B** = ask 211's request (the re-entry, 270 ticks), cut at k0..k261 in steps of 9 (30 cuts).
- Each cut is solved from the cut tick. The live digest is recomputed by replay. The Dark Shield is forced on (`ds`) or
  off (`nods`).
- ⚠ Ask 204's tape carries an AP delivery of the Dark Shield at tape tick 282. **An** is A with that delivery removed:
  a clean no-shield arrival (Shield ×1).
- ⚠ B without the shield is not a valid arrival. 23 of 30 prefixes are hit, and 10 end in L73.

| Set | OFF solved | Both ON solved | Hits ON |
|---|---|---|---|
| A ds (32) | 3 | 25 | 0 |
| A nods, delivery kept (32) | 2 | 23 | 0 |
| An, clean no-shield (32) | 1 | 7 | see note |
| B ds (30) | 4 | 18 | see note |

- Identical at 640 and 2560. Hug alone equals OFF; shove alone equals both.
- Lost: 0. New hits: 0.
- Note, An k225: it "solves" with a hit and a death and ends in L73. The plan is the same OFF and ON, so it is old.
- Note, B k81: 2 hits OFF and ON, same plan (old). B k54 moves 312 → 267 t, hitless both ways.
- What refuses the rest: for A ds, 5 are the kill dwell (as 206) and 2 are a bait that runs into the kill dwell. For An,
  2 also refuse with "bulb killed and destroyed … not transcribed".
- A second raw slashRect shows on An k225 in every arm (§ What I could not check).

## 2. L75: does `AXE_HUB_HUG` still solve anything? Yes.

### Chain arrivals (from solved L74 plans)

There are 66 L75 arrivals: the end states of the solved L74 plans of § 1 at 2560, from A ds, A nods and B ds. The goal
is reach-exit (64,224) into L71 (end-route step 196). Page order: 640, then a held retry at 2560.

| Arm | Solved | Hitless into L71 | Refusals |
|---|---|---|---|
| OFF, and shove alone | 0 / 66 | 0 | 55 deadline, 10 EXHAUSTED at lavarunner@8,112, 1 lavachain@96,48 |
| hug alone, and both | **53 / 66** | 53 | 10 EXHAUSTED lavarunner@8,112 and 1 lavachain@96,48 (all B), 2 deadline (A k270, both shields) |

- 47 solve at 640 and 6 at the 2560 retry. Ticks: min 322, median 341, max 394. Lost: 0.
- The 16 L74 640-plans that differ from the 2560 ones give 16 more arrivals: 14 solve, 2 refuse ("AXE_HUB_HUG crossing
  not clean", A k216, both shields).
- An (clean no-shield): from the 6 L74 2560-plans, OFF 0 of 6, both 5 of 6. From the page-order plans, 6 of 6.

### Staged in L75 the page's way

The recorded request `fixtures/hammer-axe-l75` was re-staged at `seam.time` = each chain arrival's clock. That is 21
distinct clocks, plus a grid 110180..110500 in steps of 10: 52 clocks. Shove ON.

| Arm | Solved | Refusals |
|---|---|---|
| hug OFF | 0 / 52 | 34 EXHAUSTED spinningaxe@80,144, 16 deadline, 2 lavachain |
| hug ON | **46 / 52**, hitless into L71 (41 at 640) | 2 lavachain, 3 deadline, 1 "no clean pulled crossing" |

Ticks ON: min 312, median 388, max 396. The hug crossed in 51 of 52. The fixture's own clock solving OFF at 365 t is
the exception, not the rule.

## 3. The whole chain, both ON, at page budgets

Each arrival goes L74 (640, then 2560 held) → L75 (640, then 2560 held) → L71. Details: `chain.txt`.

| Set | Valid arrivals | L74 solved | L75 solved | Through both, hitless |
|---|---|---|---|---|
| A ds | 32 | 25 | 24 | **24** |
| An (clean no-shield) | 32 | 7 | 6 | **6** |
| B ds | 26 | 18 (17 hitless) | 7 | **7** |
| B nods | 7 | 0 | 0 | 0 |
| **Total** | **97** | 50 | 37 | **37** |

A nods with the delivery kept gives 22 of 32. I count An instead, because it is the clean no-shield case. OFF, none of
these gets through: L74 is the wall.

## 4. Surveys (OFF = both `=0`, against both ON, same tree)

- `--through=4.2`: 42/42 both arms. The JSON is identical apart from `ms`. No moved step.
- `--through=end`: OFF 231 of 254 solved, ON 233 of 254. Lost: 0. Hits: steps 24, 206 and 224 in both arms,
  byte-identical. 4 steps moved:

| Step | Room | OFF | ON |
|---|---|---|---|
| 56 | L48 → L49 | solved 330 t, 0 hits | solved 357 t, 0 hits (the hug's longer crossing; the axe-l48 corridor of the wrapped D2 row) |
| 152 | L40 | refused (ladder) | refused, same rung; the text gains a `shove-hazard:` line ("no tile within 2 of bob@272,112's tile is terrain that kills its class") |
| 195 | L74 → L75 | refused (darkshield pickup, no corridor) | **solved 403 t, 0 hits, into L75** |
| 196 | L75 → L71 | refused (EXHAUSTED at spinningaxe@80,144) | **solved 365 t, 0 hits, into L71** |

  Step 56 is 27 ticks slower and still hitless. It is a cost, not a miss.

## 5. Game witness (p4h wasm, Playwright, dev server, in this session)

Each plan was played on the real recompiled game from the same staging as the model. `botStatus` (including
`game_time`) was compared with the model on every tick.

| Witness | Room | Shield | Shove/hug driven | Ticks | Hits | Arrival | First player diff |
|---|---|---|---|---|---|---|---|
| A k45 | L74 | granted | shove | 257 plan (302 compared) | 0 | L75 (72,24) | none |
| A k117 | L74 | granted | shove | 231 plan (348 compared) | 0 | L75 (72,24) | none |
| A k225 | L74 | granted | no shove | 89 plan (314 compared) | 0 | L75 (72,24) | none |
| B k54 | L74 | granted | shove | 267 plan (321 compared) | 0 | L75 (72,24) | none |
| A k90 staged | L75 | granted | — | 328 | 0 | L71 | none |
| A k45 staged | L75 | granted | hug ×1 | 394 | 0 | L71 | none |
| A k117 staged | L75 | granted | hug ×1 | 340 | 0 | L71 | none |
| fixture, defaults | L75 | — | — | 365 | 0 | L71 | none |

⚠ **Staging trap.** I first played L75 straight on from the L74 tape (A k90, B k189). The game clock ran 175 ticks ahead
of the model's from tick 1, so the lava chain hit the player (t372, t337) where the model showed none. The cause is the
witness staging, not the model. These asks' seam has no cutscene, `menu_state` or beam fields, and it carries
deliveries. L74 has no clock-driven hazard, so the L74 plays were exact. Staged in L75 itself, the clocks agree to the
tick. B k189 staged in L75 refuses at the lava chain, so it has no witness. Files: `witness/*.json` (the `-clock`
files are the composed plays that show the offset).

## 6. Acceptance and tests

- Acceptance md5: OFF = ON = `391322d681b7aa0229d94b3f6906d024`, the same as the L72 report. (A detached base worktree
  printed `9163af91…`. I did not chase this; the OFF arm on the flipped tree matches the L72 report.)
- Default tier: every file that reads either switch, or names the axe, bulbs or the lava chain (62 files), was run
  bounded. After the wraps they are all green.
- Train tier: all 64 Seedling train files, run locally at the flipped tree (`d4994c91`), one file per process,
  3 at a time. 60 pass and 4 are red. Each red file passes with `SEEDLING_BULB_SHOVE=0` and stays red with
  `SEEDLING_AXE_HUB_HUG=0`, so all 4 are the shove. One is wrapped and three are left red (§ Wrapped rows). The 7
  `mazeRoom` train files were not run: they do not reach the solver.
- The guards: `no*References`, `procgenDocs/generated`, `seedlingSolverSurface`: green.

## 7. L40 at full defaults: what `BULB_SHOVE` loses

I solved the 12 recorded L40 page requests among the fixtures. Each was solved at full defaults, with only
`BULB_SHOVE` changed, in page order (640, then a held 2560 retry), and replayed on a fresh run. A 9-clock grid
around the chest request's 5233 was solved the same way. Files: `l40/*.jsonl`, `tools/fx.mjs`, `tools/l40.mjs`.

| Request | OFF | ON | Shove previews (kept) |
|---|---|---|---|
| leg 367, L40 → L43 (10286) | 955 t, 0 hits, at 640 | **refused both budgets: "seedling atlas has no level 39 (it has 2 levels)"** | 8 (0) |
| leg 387, L40 → L43 (5192) | 1034 t, 0 hits, at 640 | **refused both: the same throw** | 8 (0) |
| leg 388, L40 → L43 (5209) | 1156 t, 0 hits, at 640 | **refused both: the same throw** | 8 (0) |
| chest from L39 (5233) | 1317 t, 0 hits, at 2560 (work 1899) | **refused both: "Cannot read properties of null (reading 'ledger')"** | 75 (0) |
| leg 871, L39 → L40 (5213) | 1346 t, 0 hits, at 2560 | 1437 t, 0 hits, at 2560 (work 2563); 640 crashes on the null fork | 32 (0) |
| leg 403, 356, 377, 857 | solved | the same | 0 |
| leg 853 (5172), 855 | refused | the same | 0 |
| leg 872, L43 → L40 (5211) | 1749 t with 1 hit, at 2560 | the same (old hit, not new) | 0 |

Chest grid, clocks 5221–5245 in steps of 3, all hitless: 5233 lost; 5224, 5230, 5236 and 5242 take 81, 91, 79 and
44 t longer; 5221, 5227, 5239 and 5245 are unchanged. The shove kept a program in none of these.

**Why.** Two defects and one cost, all in the shove rung's previews (`bulbShove.js`):
1. `previewProgram` calls `f.advance` with nothing around it. A preview that walks through a door into a level the
   request's atlas lacks throws, and the throw ends the whole solve. "Crossed a door" was meant to be a refusal of
   that program.
2. `fork()` returns null once the fine deadline trips (`replayOntoFork`'s `stop`). Every other fork caller checks for
   that; `deriveHazardShove` does not.
3. Each preview replays the segment on a fresh fork. In L40, bobs and spinners stand next to killing terrain, so the
   rung is asked often and keeps nothing. The previews take budget from the rungs that solve.

**Scratch experiment** (`tools/experiment-shove-catch.diff`, at the base with both switches ON, not committed): a
preview's throw and a null fork become a refused program. Leg 367 then solves exactly as OFF (955 t, work 425). Chest
5233 then refuses at the deadline instead of crashing. Leg 871 is unchanged (1437 t). So (1) is a plain bug with a
small fix. (3) needs a work bound, which is a design choice.

## What I could not check, and open findings

- **A second raw slashRect path.** It is reached before any advance: `strikePolicy.vetoedInRect` ← `decide` ←
  `botDriverV2.driveStepHeld` ← `drive` ← `walkToUnder`. It shows on An k225 in every arm. I left it: it is outside
  the brief's path, and naming it there could turn into a caught failed try and change verdicts. It needs its own small
  slice.
- **Ask 206** still refuses (the kill dwell). The shove finds no clean hold there.
- **B tape in L75:** 10 refusals, all EXHAUSTED on lavarunner@8,112.
- **Not run here:** a CI train dispatch (refused from cloud), the CI surveys and sweeps, and the browser game on the
  page. These are the planner's.
- I did not sweep L40 more widely than the 12 requests and the 9-clock grid. Other rooms where a shove preview can
  reach a door into a level outside a trimmed atlas would fail the same way. I did not look for them.
- The train cost row (15 s) is a local measurement.

## What the brief got wrong

- "30 clock phases of the L73 → L74 arrival" do not give different L74 arrivals: the clock does not reach L74. I used
  tape cuts.
- Ask 206's refusal is the kill rung's press-kill dwell, not the shove.
- Asks 204 and 205 carry an AP delivery of the Dark Shield at tape tick 282, so "not granted" needs that delivery removed.
- "Run the TRAIN files too": right. All the misses were there, and the surveys could not show the off-atlas crash.
- An L75 witness has to be staged in L75. Played straight on from the L74 tape, the game clock and the model's
  disagree by 175 ticks.
