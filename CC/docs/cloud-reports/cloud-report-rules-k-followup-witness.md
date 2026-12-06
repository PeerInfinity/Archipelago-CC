# Cloud report: rules-k-followup-witness

- **Slice:** `rules-k-followup-witness` (REPORT ONLY). Branch `claude/rules-k-followup-witness-b8xqgk`.
- **Base:** `origin/main` = `6490c56768c57fc18d52d2d889ade490268144bf`.
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`watchWasm.js:162`). Every verdict below is a game verdict on that page; the model only searches.
- **Evidence:** `CC/docs/cloud-reports/rules-k-followup-witness-evidence/`, holding `tools/`, `rows/<run>/` (tape, meta and gzipped game runs), `logs/`, `summary/`, `classify/` and `exposure/`.
- **No change:** no rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY` change. Nothing is wired.

## Answer table

| Q | Row | Arm (holder) | Verdict | Was (rules-k-arms-witness) | Evidence |
|---|---|---|---|---|---|
| 1 | L74 r2c11→r8c18 (ARM) | Sword ×1 | **GAME YES**: 12 lines × 2 fresh pages, 0 hits, 0 contact ticks. Arrival (12,6) only; (10,3) unwitnessed | N (search-limited) | `rows/sd74/` |
| 1 | L78 r0c2→r6c9 (DS·ARM), first leg r0c2→r5c6 trap | Sword ×1 + Dark Suit | **GAME YES**: 8 lines × 2 pages, 0/0 (1 further line GAME NO) | N (search-limited) | `rows/sd78-r0c2-r6c9/` |
| 1 | L78 r0c2→r8c10 (DS·ARM), same first leg | Sword ×1 + Dark Suit | **GAME YES**: 8 lines × 2 pages, 0/0 (same 1 line GAME NO) | N (search-limited) | `rows/sd78-r0c2-r8c10/` |
| 2 | L78 r3c9→r8c8 `And(ARM, Or(Dark Suit, Ghost Spear))` | Ghost Spear, no suit | **GAME YES**: 16 landing-to-destination lines × 2 pages, plus 9 crossing-faithful lines × 2 pages, all 0/0 | N, "trap not K" | `rows/k-r3c9-r8c8/`, `rows/kp-r3c9/` |
| 2 | L78 r5c6→r8c8 (same shape) | Ghost Spear, no suit | **GAME YES**: 6 lines × 2 pages, 0/0 | N, "trap not K" | `rows/kp3-r5c6/` |
| 3 | all classifier rows | — | Computed exposure term (tool). A threshold with **0 wrong YES exists (89 < θ ≤ 104 on ELR min-over-arrivals)**, but it catches only 4/16 witnessed NO and moves 42 atlas rows, 36 of them unwitnessed. **Recommendation: do not wire.** No LOOSEN | — | `exposure/` |

**GAME NO in the lead:**

- **No question has a GAME NO row verdict.**
- **Three earlier GAME NOs are overturned.**
  - All three earlier Sword ×1 NOs (L74 r2c11→r8c18 and the L78 r0c2 first leg ×2) were marked search-limited in rules-k-arms-witness, and they now have kill-first GAME YES lines.
  - Both earlier Ghost Spear NOs ("trap not K") now have stab-first GAME YES lines.
  - So the atlas rule stays correct for these arms. Rule K's ARM admitting Sword ×1, and the `Or(…, Ghost Spear)` disjunct, are both confirmed by the game.
- **Line-level GAME NOs (not row verdicts):**
  - L78 r0c2 line `B2-0.c7.W0.A14.P16.H0.BK32`: hit 1, 4 contact ticks, from a third LavaRunner after both first-leg kills.
  - Q2 lines: 3 of the 12 `kp-r3c9` lines and 2 of the 8 `kp3-r5c6` lines.
  - The 12/12 `kx-r3c9` "inert trap" lines, which are a control: they leave lavatrap (9,3) alive, and it reels the player.

## Q1. Sword ×1, kill first

**What the Sword does** (`Player.as:899-952`):

- The slash rect is 16 px ahead × 32 wide. A body is hit when `distanceRectPoint ≤ 16`, for damage 1.
- A LavaRunner has `hitsMax = 2` (`LavaRunner.as:41`) and `hitsTimerMax 30` (`Enemy.as:22-24,153-156`). So a kill takes two hits at least 30 t apart, and the runner's own body is lethal in between.
- The earlier search walked the lane and swung on contact. Every game line it played was a model line that already had a contact.

**The new tool, `tools/swordduel.mjs`, fights first and walks second.**

- **Duel rule:** strike when the body is in the slash window (along −4..A, perp ≤ P, height ≤ H) and the cooldown has passed.
- **Back-off:** while the body is between hits (harmless) and closer than BK, step away. The step is the best of 8 directions, staying on walkable, preferably firm cells: crumble (type 31) is excluded, and lava is excluded without the suit.
- **Otherwise** align on the minor axis (`.al`), or stand still.
- **Then the lane walk**, with the strike rule still active.
- **Grid searched:**
  - duel cell: the boot plus up to 8 firm lane cells
  - W ∈ {0, 30, 60}, a wait at the landing
  - A ∈ {14, 20}
  - P ∈ {10, 16}
  - H ∈ {0..3}
  - BK ∈ {0, 20, 32}
  - ±align
- **This covers** duel windows, lure-then-strike (back-off then re-approach), waits at the landing, strike timing on the approach axis, and two-hit kills ≥ 30 t apart.

### L74 r2c11→r8c18: GAME YES

- **Model:** 130 clean of 4,320 lines (`logs/sd74.log.gz`, `TALLY`): lava 1,440, chaser 2,750.
- **(12,6) arrival:** every clean line starts here.
- **(10,3) arrival:** gives 0 clean lines. It stands on crumble (the source room is mostly type 31), and the firm floor (13,3)/(12–13,4) is inside LavaRunner@208,96's reach. This arrival is **UNWITNESSED**, not NO: no game line was played from it.
- **Game:** 12 diverse clean lines, each on 2 fresh p4h pages, all **GAME YES, maxHits 0, contactTicks 0**. They end on the r8c18 door strip, about (295,131).
- **The runner dies for real in the game samples** (`summary/q1-lrcheck.txt`), for example:
  - `B12-6.c1.W0.A20.P10.H0.BK32`: hits (2,1) and (34,2), die@34.
  - `B12-6.c0.W0.A14.P10.H1.BK20.al`: hits (5,1) and (46,2), die@46.
- **Example tape:** `rows/sd74/L74.r2c11-r8c18.sword1.kf.B12-6.c1.W0.A20.P10.H0.BK32.tape.json`.

### L78 r0c2 → r5c6 trap (first leg of r0c2→r6c9 and r0c2→r8c10): GAME YES

- **Model:** `--suit=1 --pullstop=1`, where the leg ends at the trap's pull. 283 clean of 4,896 per row: arrival (2,1) 167, (2,0) 116.
  - The arrivals are the west door landings. The (2,2) kill-lock (`any(sword,spear)`) closes the way south, so the leg runs east along rows 0–1.
- **Game:** 9 diverse lines per row on page 1.
  - **8 were GAME YES, 0/0, on page 2 as well.**
  - 1, `B2-0.c7.W0.A14.P16.H0.BK32`, was GAME NO (hit 1, 4 contact ticks).
  - The two rows' tapes are the same inputs, and their game results agree line for line.
- **Kills in the game** (`summary/q1-lrcheck.txt`):
  - LavaRunner@96,32: hits at t38–67, then die at t73–394, depending on the duel.
  - LavaRunner@144,72: two hits about 35 t apart.
- **Where the lines end:** 7 of the 8 YES lines reach the r5c6 trap's pull at (104, 85–94). `B2-0.c5.W0.A14.P16.H0.BK32.al` ends at the (9,3) trap, (153,56).
- **The rest of the row:** per rules-k-arms-witness, the remaining legs are the suit-release legs already witnessed (Y(legs)). This slice witnessed only the leg that was N.

**Q1 verdict:** GAME YES on all three rows. The earlier N was the search's, not the game's.

## Q2. Ghost Spear vs LavaTrap with no Dark Suit

### Source

- **The trap's trigger.** `chompRange = 32` (`LavaTrap.as:21`), and `wait` starts `true` (:26).
  - The tongue launches only when `d <= chompRange && !wait` (:82).
  - `wait` clears only once the player is beyond range, `d > chompRange` (:101-103).
  - So a player who arrives inside 32 px is safe until they leave and re-enter.
- **The tongue.** Without the suit it ends in `attached.die()` (:72). With the suit it releases the player and sets `wait = true` (:64-68).
  - `hitPlayer` is empty (:159). The trap's body never deals contact damage.
  - Death plays "die", and `update` returns while it does (:119-122).
- **The Spear** (`Player.as:960-990`): a 32 × 5 rect from the spear point in the facing direction, with `spearDamage = 2` (:144).
  - The trap uses the Enemy default `hitsMax 3` and `hitsTimerMax 30` (`Enemy.as:22-24`), so it takes **two stabs ≥ 31 t apart**.
  - The 32 px rect plus the trap's box reaches the trap from **33–37 px (E/W/S) and 33–39 px (N)**, which is outside `chompRange`. Rule T's `cardinalKillSpots` already derives exactly these windows.
  - A stab can also land from inside 32 px while `wait` still holds, the "prekill" from the arrival.
  - Direction follows velocity (`Player.as:1625-1645`), so each stab must follow a step toward the trap.
- **Answer:** yes, the Ghost Spear kills a LavaTrap without the suit, from just outside chompRange (33–37/39 px), or from inside it while `wait` holds.

### Rules at the base

Quoted from `classify/classify.txt` at 6490c56768:

```
L78 r3c9->r8c8 | And(ARM, Or(Dark Suit, Ghost Spear)) | tiles 6 (lava 0)
L78 r5c6->r8c8 | And(ARM, Or(Dark Suit, Ghost Spear)) | tiles 5 (lava 0)
```

- **The `Or(Dark Suit, Ghost Spear)` disjunct is still there.**
- Rule T (`scripts/procgen/seedlingTrapTongueGuard.js`, `trapKillArms`) grants `hasSpear` on all three L78 traps: (6,5), (9,3) and (9,6).

### Witness

The tool is `tools/stabline.mjs`, "stab first":

- Kill the traps whose disc meets the route, with the shortest prefix of kills that keeps the survivors' discs off the route.
- Approach the kill spot, press toward the trap to set the facing, then make 2 stabs ≥ 31 t apart.
- Runners are handled with the auto-arm, and the trap-free model searches the line. The game judges, with the traps live.

**L78 r3c9→r8c8: GAME YES.**

- **Landing lines, `rows/k-r3c9-r8c8/`** (`--hold=ghostspear`, minimal kill): **16 lines × 2 fresh pages, all GAME YES 0/0.**
  - The lines come from landings (16,0)/(16,1). They kill lavatrap@144,48 (9,3) from the east spot (stabs t225/t257 → die@257), then walk col 12 and row 8 to (8,8).
  - One case to note: `chomp@199` fires at d = 32.8 (`int(d) = 32`), but the tongue misses. 0 hits. See `summary/q2-trapcheck.txt`.
- **Crossing-faithful lines, `rows/kp-r3c9/`** (`--bootpx=136,48 --prekill=9,3 --strict=1`, which keeps the walk inside the classified crossing tiles): **9 of 12 lines × 2 pages GAME YES 0/0.**
  - All three traps die in the game: (152,56) t14/t47, (152,104) t208/t239, (104,88) t369/t400. There is no chomp and no reel.
  - The 3 failing lines took contacts (1–2 hits, 25–53 contact ticks; `summary/tally.txt`).

**L78 r5c6→r8c8: GAME YES.**

- **`rows/kp3-r5c6/`** (same boot, `--perm=1` kill orders): 18 model-clean; **6 of 8 played lines × 2 pages GAME YES 0/0.**
  - Every trap dies, and the walk ends (6,5)→(7,5)→(8,5)→(8,6)→(8,7)→(8,8).
  - One YES line shows trap (104,88) `chomp@415` at a minimum of 32.4 px with no attach. That is a near miss, and it is recorded.

**What did not reach YES:**

- Full r5c6 routes from the landings, strict: 0 of 3,456 model-clean (runners plus lavachain).
- A plain r5c6 boot with prekill (6,5): 0 of 864 (three runners converge on the island).
- The west landings: the kill-lock at (2,2) blocks them.
- **Control `rows/kx-r3c9/`:** the (9,3) trap left alive ("inert" boot). **12 of 12 lines GAME NO** (reel, then death).
  - This shows the trap is lethal without the suit, and that the stab-first kill is what makes the rows pass.

**Q2 verdict:** GAME YES for both rows. The disjunct `Or(Dark Suit, Ghost Spear)` is right.

## Q3. A computed exposure term

The tool is `tools/exposure.mjs`. It has no level literal.

- **Rows and lanes.** It takes every classifier row in both directions (314 directional entries) and every arrival (armline's `rowGeometry` boots). The lane is a BFS for a Wand holder, adding the Dark Suit when the shape contains it.
- **Run A, damage on:**
  - `tFirst`: the first chaser contact, per chaser tag (`firstBy`).
  - `t24`: the first tick any chaser is within 24 px.
- **Run B, `noDamage`** (the model places no chasers then): `tEnd`, the unobstructed arrival.
- **Exposure:** `E = tEnd − tFirst` (0 with no contact), plus `E24`, `ELR` and `E24LR`, the LavaRunner-only forms.

The fit is `tools/expfit.py`, output in `exposure/expfit.txt`. It tests against all 33 witnessed Wand verdicts from both earlier reports, 17 YES and 16 NO, with L80 r8c4→r9c5 left out as not-K.

**Results:**

- **ELR, min over arrivals:**
  - Every witnessed YES scores 0, except L74 r2c2→r8c1 at 89 (the Bulb row, Wand YES through an i-frame pass).
  - Witnessed NO: C2 rows 0–63, L74 r2c11→r8c18 105, r4c2→r8c10 119, r0c2→r6c9 213, r0c2→r8c10 258.
  - **Separating threshold: 89 < θ ≤ 104, with 0 wrong YES. It catches 4 of 16 NO**: L74 r2c11→r8c18, r4c2→r8c10, r0c2→r6c9 and r0c2→r8c10.
  - Together with C2 it catches every witnessed NO.
  - **Misses (12):** all C2 rows, already caught by C2.
- **The margin is 16 ticks.** It is fitted on one NO (L74 r2c11→r8c18, 105) against one YES (89).
- **Rows moved (TIGHTEN only, no LOOSEN):**

  | θ | Atlas rows moved | Already C2 |
  |---|---|---|
  | > 89 | 42 | 6 |
  | > 95 | 39 | 5 |
  | > 104 | 37 | 4 |

  - Lists: `exposure/rows-ELRmin-gt{89,95,104}.txt`.
  - The moved rows are all unwitnessed, mostly long `And(Dark Suit, ARM)` lanes.
- **Max over arrivals:** contradicts 5–7 witnessed YES at every threshold that catches anything.
- **E, E24LR:** no better. E24LR has 1–2 wrong YES below 104.

**Recommendation: do not wire it.**

- The only witnessed NO it adds beyond C2 is L74 r2c11→r8c18, at a 16 t margin.
- It would TIGHTEN about 36 unwitnessed rows.
- If L74 needs pricing, price it by hand, or witness the moved rows first.
- Note that Q1 finds L74 r2c11→r8c18 is GAME YES for Sword ×1. This question concerns only the no-arm (Wand) walk.

## Reproduce

Run from the evidence dir. The dev server should be on :8000, and `wl.mjs` takes the box lock.

```
node tools/classify.mjs <rules.json>                                                       # classify/
node tools/exposure.mjs classify.json exposure/exposure.json; python3 tools/expfit.py      # Q3
node tools/swordduel.mjs --level=74 --pair=r2c11-r8c18 --hold=sword1 --out=<d>            # Q1 L74
node tools/swordduel.mjs --level=78 --pair=r0c2-r6c9 --hold=sword1 --suit=1 --pullstop=1 --out=<d>
node tools/stabline.mjs --level=78 --pair=r3c9-r8c8 --hold=ghostspear --out=<d>           # Q2 landing lines
node tools/stabline.mjs --level=78 --pair=r3c9-r8c8 --hold=ghostspear --bootpx=136,48 --prekill=9,3 --strict=1 --out=<d>
node tools/stabline.mjs --level=78 --pair=r5c6-r8c8 --hold=ghostspear --bootpx=136,48 --prekill=9,3 --strict=1 --perm=1 --out=<d>
node tools/wl.mjs --play=<d> --tapes=a,b --repeat=1 --par=3 [--rep-base=1]                # game, page 1 / page 2
python3 tools/lrcheck.py <d>/*.game*.json; python3 tools/trapcheck.py <d>/*.game*.json     # kills / chomps
```

To replay a committed line, gunzip its `*.game*.json.gz` (that is only for reading). To re-run the game, use `wl.mjs --play=rows/<run> --tapes=<name>`.
