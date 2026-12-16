# Cloud report: rules-lava-chain-measure

Does any rule need to charge a LavaChain's swinging arm?

- Base: `origin/main` = `74e53e386da6ec2312bfdcf2fab0d394ef70c539`. It contains e0f37502be, so the chain bases are walls.
- Game page: `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`watchWasm.js:162`). The wasm submodule is at
  `51e1e57`. Every game run used a fresh page on the headless logic-only channel (`E/tools/wl.mjs --play`).
- Prior report: `cloud-report-rules-l72-chain-witness.md`, history repo `77607a5`. It was read from a read-only blob-less clone,
  and its §§ are cited as PRIOR.
- Evidence: `CC/docs/cloud-reports/rules-lava-chain-measure-evidence/`, written `E/` below.
- This slice reports only. It made no rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY` change.
- No pointer moved. `PERSONAL_INFO_GUARD` was not used; the hook is not installed in this container.

## Answer: (a) no change needed

**Every crossing that an arm forces can be crossed without a hit, in every one of the 90 phases, by waiting on safe ground first.**
The game agrees.

- **Which crossings are forced.** Without the Dark Suit, arms are forced on:
  - L72: 8 sub-region crossings;
  - L75: 3 sub-region crossings;
  - L76: west ↔ east (the whole level is one region).

  With the suit, no crossing is forced: every arm has a lava detour. On L78, L79 and L99 nothing is forced.
- **No idle hit.** No location, arrival tile or exit tile lies inside an arm's rect.
- **Timing.** The arm is live for 22 ticks of every 90. The player's box touches it for 7–8 updates per arm. That leaves about 60
  spare ticks.
- **Game result.** Every forced crossing not already played by PRIOR was played on 2 fresh pages: **13/13 GAME YES** (26 runs,
  0 hits).
  - 9 control lines, timed into the live window as the model predicted, were all hit (GAME NO).
  - Model and game agree on all 35 runs: the same verdict, the same first-contact tick, and the same end position to 0.01 px.
- **What binds is the LavaRunner, not the arm.** The current rules already price it with a weapon gate.

### Answer table

The holding is the one played on the game. "Model, arm-only" uses `--drop=lavarunner`. "Model, with runners" is the best of the
auto-arm and clear-first drivers. Each count is the safe starting phases out of 90.

| # | Level | Crossing (rule edge) | Arms on the walk | Forced? | Model, arm-only (stands / one wait) | Model, with runners: Sword · Spear · Shield×2 | GAME (holding, 2 pages) | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | L72 | r5c4 → r6c17 | @128,144 @160,144 @192,144 @224,144 (row 7) | yes, every piece of r5c4 but the east one | 90/90 | 0 · 1 · 79 | **GAME YES** Shield×2, 443 t, 0 hits | EQUAL |
| 2 | L72 | r6c17 → r5c4 | the same four, east→west | from r6c17's main piece | 90/90 | 90 · 90 · 90 | **GAME YES** in PRIOR §3 (Shield×2, 539/541 t); not replayed | EQUAL |
| 3 | L72 | r6c17 → r11c11 | @240,152 (dir 0, over x 256–304) | yes, from r6c17's main piece | 90/90 (one wait: 62/90) | 90 · 90 · 90 | **GAME YES** Sword, 184 t | EQUAL |
| 4 | L72 | r11c11 → r6c17 | @240,152 (from below); from r11c11's west pieces also @192,160 / @224,160 | yes | 90/90 | 90 · 90 · 90 (from the east piece) | **GAME YES** Sword, 186 t | EQUAL |
| 5 | L72 | r11c6 → r11c11 | @128,160 @160,160 | **yes, always** | 90/90 (one wait, both arms in one go: 34/90) | 0 · 1 · 0 | **GAME YES** Ghost Spear, 172 t (the model's only safe phase) | EQUAL |
| 6 | L72 | r11c11 → r11c6 | @160,160 @128,160 | **yes, always** | 90/90 | 66 · 0 · 48 | **GAME YES** Sword, 177 t | EQUAL |
| 7 | L72 | r11c11 west → east (inside r11c11, then on to r6c17) | @192,160 @224,160 | yes, from the west pieces | 90/90 | 41 · 5 · 0 | **GAME YES** Sword, 262 t | EQUAL |
| 8 | L72 | r11c11 east → west | @224,160 @192,160 | yes, to the west pieces | 90/90 | 84 · 7 · 0 | **GAME YES** Sword, 259 t | EQUAL |
| 9 | L75 | r0c4 → r3c3 | @96,32 @96,48 (6 px stand between them) | **yes, always** | 90/90 (one wait, both arms: 48/90) | 0 · 1 · 0 | **GAME YES** Ghost Spear, 256 t (the model's only safe phase) | EQUAL |
| 10 | L75 | r3c3 → r0c4 | @96,48 @96,32 | **yes, always** | 90/90 | 18 · 0 · 0 | **GAME YES** Sword, 164 t | EQUAL |
| 11 | L75 | r3c3 (upper) → r11c3 / r13c3 | @80,80 | yes, from r3c3's upper pieces | 90/90 (one wait: 61/90) | 0 · 0 · 43 | **GAME YES** Shield×2, 92 t | EQUAL |
| 12 | L75 | r3c3 (lower) → upper r3c3 | @80,80 (from below) | yes | 90/90 | 13 · 17 · 4 | **GAME YES** Ghost Spear, 74 t | EQUAL |
| 13 | L76 | west (in/out L71) → east (in/out L77) | @128,64 (dir 3, down column 8) | **yes, always** (inter-level) | 62/90 with one wait on floor (7,5) | — (no chaser) | **GAME YES**, no arm item needed, 134 t | EQUAL |
| 14 | L76 | east → west | @128,64 | **yes, always** (inter-level) | 62/90. There is no stand near the arm: the rest of the walk is igneous, so the wait is at (18,6..7), ~360 ticks before the arm | — | **GAME YES**, 398 t | EQUAL |
| — | L72 | r11c6 → r16c0, r5c4 → r2c10 | only from a sliver piece with no port (47 px², or r5c4's in-arm pieces) | part only | — | — | not needed: the main piece is arm-free | EQUAL |
| — | L78, L79, L99 | every crossing (24 rows) | — | no | — | — | — | EQUAL |
| — | all six | arrivals, exits, locations inside an arm rect | none | — | — | — | — | — |

"Forced: yes, always" means every arm-free piece of the source is cut off from the destination. "Yes, from X" means only some
source pieces are cut off. The rule treats a sub-region as one place, so those pieces are reachable for free in the logic. A
**FORCED-PART** row is therefore just as real as a FORCED one, and the table plays both.

## 1. The window

- **Source.**
  - `LavaChain.update()` calls `play("extend")` when `Game.worldFrame(Main.FPS, 2) == 0` (`LavaChain.as:49-61`).
  - `worldFrame` is `int((time % 90) / 1.5)` (`Game.as:1962-1965`, `timePerFrame = 45` at `:488`). It fires at
    `Game.time % 90` ∈ {0, 1}, and the second `play` is a no-op.
  - `reach()` runs while the anim is `extend` or `hit`, before the graphic steps.
  - `Game.time += timeRate` once per frame (`Game.as:890`; `timeRate = 1`, `:498`).
  - Every chain reads the same static `time`, so all arms on a level are live together.
- **Per direction.** The direction changes only the rect (`getRect`, `:96-119`). The clock is the same for all four.
  - `E/arm-windows.txt` (`E/tools/armwindows.mjs`, which steps the verbatim transcription `seedlingDemo/lavaChain.js` for 3
    cycles) gives, for all 16 chains: **LIVE at Game.time % 90 ∈ [0, 21] (22 ticks), CLEAR for the other 68**.
  - The 16 chains match the brief's list exactly.
- **Checked against game tapes** (`E/game-armtouch.txt`, `E/tools/armtouch.mjs`). The phase of each played sample is
  `(boot Game.time 8607 + t + 1) % 90`.
  - On every GAME YES run, the box touches an arm only at phases **25–59**, with 0 samples in [0, 21].
  - The control `L76-W2E.naked.W30` is first hit at t42, at phase 9. That is the tick the model predicted
    (`rows/game/*.meta.json` `model.chainHits`).
  - The other 8 controls also fail at the model's tick.

**Speeds** (`Player.as:73,78,86-89,1525-1547`, `Mobile.as:14-15`).

| Terrain | Source | Measured (game) |
|---|---|---|
| Floor | `moveSpeed = dMS = 0.8`. `v += accel` (= moveSpeed) only while `v < moveSpeed`, then `DEFAULT_FRICTION 0.25` | **1.17 px/t mean**; per-tick steps 0.8 → 1.56 (`L76-W2E…W66`, `L72-A240-down…W44`, `L75-A80-down…W16`) |
| Lava (t17), suit only | `dMSwater 0.45`, +0.25 while the Swim sound is under 0.1 (`Player.as:546-548`), `WATER_FRICTION 0.5` | not measured: no forced crossing is over lava |
| Water (t1) | the same 0.45 | no arm crosses water on these levels |

**Widths to cross.** These are origin positions whose box touches the arm, with `rectTouchesBox` inclusive and the box
`[x−2, x+2) × [y−2, y+3)`. The scan in `E/tools/scan.mjs` confirms each one.

| Arm | Crossing it (across) | Along it |
|---|---|---|
| Vertical (dir 1/3, 4 × 48) | x ∈ [a.x−2, a.x+6]: **8 px** (`scan 72 y=184`: A0 at 132..140 for the arm at 134–138) | y ∈ [a.y−3, a.y+50]: 53 px |
| Horizontal (dir 0/2, 48 × 4) | y ∈ [a.y−3, a.y+6]: **9 px** (`scan 75 x=60`: A0 at 35..44 for 38–42) | 52 px |

- On the game, a single arm crossing touches it on **7–8 samples** (`game-armtouch.txt`). That leaves ~60 of the 68 clear ticks.
- On lava, a 9 px span fits in the 68 clear ticks at any speed above 0.14 px/t.

## 2. Which crossings meet an arm (`E/chainx.txt`, `E/chainx.json`, `E/tools/chainx.mjs`)

**Method.**
- The tool floods the player ORIGIN on a 0.5 px lattice.
  - The box must be clear of every Solid tile, every grid `wall` and every chain BASE (off-grid chain@240,152 included).
  - The state tile (nearest Tile to (x, y+1)) must be one the holding may enter in the producer's own grid.
- It does this for every intra-level exit of the committed `seedling_playthrough/AP_1/AP_1_rules.json` and every minimal holding
  of its access rule. That is the rule's DNF; items map to flags through `flashPanel/games/seedling.json`.
- Sub-regions are taken from the committed `seedling-subregion-partition.json`.
- It computes the **arm-free pieces**: connected components with every arm rect as an obstacle. It then lists each piece's ports:
  landings, exit doors, locations, and the other sub-regions it reaches without crossing an arm.

**The pixel test is exact, not tile-level.** A tile-level "touches a tile an arm sweeps" test would mark more walks. It would not
change the answer, because every pixel-forced crossing is crossable (§3, §4).

**Forced, without the suit** (pieces listed in `chainx.txt` under `PIECES [no-suit]`; drawn in `E/L72-arms.png`, `E/L75-arms.png`,
`E/L76-arms.png`):

- **L72:**
  - r5c4 splits into 4 pieces at the row-7 arms @128,144 / @160,144 / @192,144. The west piece has the ports r0c11 and r2c10; the
    one east of @192,144 has the port r6c17.
  - r6c17 splits into 3 pieces:
    - the main piece (no port without an arm);
    - (14,7), which reaches r5c4;
    - (17..18,10), below @240,152's arm, which reaches r11c11.
  - r11c11 splits into 3 pieces at @192,160 / @224,160; only the east piece reaches r6c17.
  - r11c6 → r11c11 is cut by @128,160 and @160,160, and the reverse is cut too.
  - So every rule edge that leaves L72's middle band crosses at least one arm.
- **L75:** r0c4 ↔ r3c3 is cut by @96,32 and @96,48. r3c3 splits at @80,80 into upper and lower parts; the lower part holds the ports
  r11c3 and r13c3.
- **L76:** there is one region and no internal rule. The arm @128,64 runs down column 8 and splits the level:
  - the west piece holds `in_L71_304_256` and `out_teleporter_0_80`;
  - the east piece holds `in_L77_0_32` and `out_teleporter_304_112`.

  L71 ↔ L77 travel through L76 must therefore cross it.
- **L78, L79, L99:** no crossing is forced.
  - L79's arm cuts a 133 px² strip of r0c4 with no port.
  - L78's arm and L99's arm run down corridors with a free lane, or touch no walk.
- **With the suit:** every sub-region on all six levels is one piece. Every arm has a lava detour, so nothing is forced.
- **Idle hits:** none. No location tile (the L79 Dark Suit at (2,9) and L99's lock flag), arrival tile or exit tile has any origin
  whose box touches an arm rect (`chainx.txt` prints `ARM:` for such a tile; it never does).

In total there are 164 (crossing × minimal holding) rows on the six levels. 33 are not FREE: 11 crossings × 3 holdings (Sword,
Ghost Spear, Shield ×2). L76 adds 2 inter-level crossings.

## 3. Forced crossings on the JS model (`E/tools/phases.mjs`, `E/rows/phases*.txt`)

**Setup.**
- The engine is `tapeRunner.createRunForStaging`, with `CONTACT_FIDELITY.lavaChainPlayerHit` on (the default). This is the
  `"Player"` arm of `LavaChain.reach`, tested against the pre-move box.
- The staging is PRIOR's step-195 boot. Every arm flag is cleared, then the minimal holding is set, and the weapon is equipped from
  the run's own slot array.
- The boot is a stand next to the arm.
- For each start wait W = 0..89 (every phase of the cycle) a closed-loop driver walks the line. A path point marked `{phase: 22}`
  is a **stand**: the player holds still on arm-free ground until the next update's `Game.time % 90 == 22`, the first clear tick.
  Each line is therefore an open-loop tape.

| Run | What it shows |
|---|---|
| `phases-norunner.txt` (`--drop=lavarunner`: a model-only view with the runners removed) | **Every forced crossing is hitless from all 90 start phases** with stands: 36/36 lines at 90/90, both L76 directions at 62/90. Without stands: one arm crossed at once is safe from **61–62/90** phases (the hit band is 28 wide = 22 live + 6 for the box's 8–9 px). Two arms crossed in one go with no stop are safe from 34/90 (L72 r11c6→r11c11, arms 32 px apart) and 48/90 (L75 r0c4→r3c3, arms 16 px apart) |
| `phases.txt` (runners live, no weapon use) | the runners hit almost every line: the weapon is what is missing |
| `phases-autoarm.txt` / `phases-autoarm-clear.txt` (`--auto-arm`: PRIOR armline.mjs's reach table, swing or bump at a lined-up runner; *clear* = also stand at the first stand until no live runner is within 48 px, cap 300) | per crossing, at least one holding has a hitless phase (the "with runners" column). The failures are **runner contacts**; a chain hit appears only after a runner knockback or a broken wait |

**What a single-arm view misses**, measured:

- **Several arms in a row.**
  - L72 row 7 and rows 11–13 have a stand between every pair of arms: an arm-free piece of at least 360 px².
  - L75's two arms leave a **6 px stand**: y 44.5–50.5, x 48–94 (`scan 75 x=60`: p1). The game line `L75-r0c4-r3c3…W89`
    stands there.
  - Both pairs can also be crossed in one window (34/90 and 48/90).
- **No stand near the arm (L76 east→west).** Every tile east of the arm is igneous (t31, Igneous-to-Lava).
  - A tile within 11.3 px of the player breaks after 9 frames and is lava 27 frames later (`Tile.as:390-422`).
  - The only safe wait is the floor at (18,6..7), about 360 ticks of walking before the arm.
  - The start phase alone sets the arrival phase: 62/90 start phases are safe, and `L76-E2W…W38` played them.
  - West→east waits on the floor at (7,5), 12 px from the arm.
- **A chaser that stops the wait.**
  - L72's runners @136,88, @80,216 and @216,240 and L75's @104,64 and @8,112 all reach the stands.
  - With the weapon used they are killed or kept off. The arm also hits them (`LavaChain.as:84-86`; `levelRun.stepLavaChainsNow`).
  - Where the crude driver finds 0/90 for a holding, the cause is the driver's fight, not the arm. Those cells are
    **UNWITNESSED** (model only, and driver-limited), not GAME NO.

## 4. Game check (`E/rows/game/`, `E/rows/game-summary.txt`, `E/tools/gamesummary.py`)

- 14 forced crossings exist. #2 is covered by PRIOR §3 (`sh2-moves-of-sword` / `-of-spear`: GAME YES on 2 fresh pages each, all
  four row-7 arms crossed, 0 hits). That leaves 13 new crossings.
- That is above 12, but all 13 were played on 2 fresh pages, so no crossing is left as "model only" for its played holding.
- The tight ones are #5 and #9: one safe phase each with runners live. Both were played and both are GAME YES.

| Line (tape `rows/game/<name>.tape.json`) | Page 1 | Page 2 | Ticks | Hits | Box-on-arm samples / phases |
|---|---|---|---|---|---|
| L72-row7-W2E.shield2.W72 | GAME YES | GAME YES | 443 | 0 | 27 / 30..39 (all four row-7 arms) |
| L72-A240-down.sword1.W44 | GAME YES | GAME YES | 184 | 0 | 7 / 28..34 |
| L72-A240-up.sword1.W44 | GAME YES | GAME YES | 186 | 0 | 8 / 27..34 |
| L72-r11c6-r11c11.ghostspear.W16 | GAME YES | GAME YES | 172 | 0 | 13 / 28..38 |
| L72-r11c11-r11c6.sword1.W23 | GAME YES | GAME YES | 177 | 0 | 14 / 27..38 |
| L72-r11c11-W2E.sword1.W81 | GAME YES | GAME YES | 262 | 0 | 14 / 27..38 |
| L72-r11c11-E2W.clear.sword1.W30 | GAME YES | GAME YES | 259 | 0 | 14 / 27..38 |
| L75-r0c4-r3c3.ghostspear.W89 | GAME YES | GAME YES | 256 | 0 | 16 / 26..34 |
| L75-r3c3-r0c4.sword1.W36 | GAME YES | GAME YES | 164 | 0 | 16 / 25..35 |
| L75-A80-down.shield2.W16 | GAME YES | GAME YES | 92 | 0 | 7 / 28..34 |
| L75-A80-up.ghostspear.W25 | GAME YES | GAME YES | 74 | 0 | 7 / 27..33 |
| L76-W2E.naked.W66 | GAME YES | GAME YES | 134 | 0 | 7 / 45..51 |
| L76-E2W.naked.W38 | GAME YES | GAME YES | 398 | 0 | 7 / 53..59 |

**Controls** (1 page each). Each is the same line at a wait the model calls a hit. All 9 are **GAME NO**, first contact at the
model's tick:

| Control | First contact |
|---|---|
| L72-r11c11-W2E W25 | t78 |
| L72-r11c11-r11c6 W65 | t85 |
| L72-row7-W2E W29 | t64 |
| L75-A80-down W67 | t113 |
| L75-A80-up W5 | t48 |
| L75-r0c4-r3c3 W65 | t91 |
| L75-r3c3-r0c4 W30 | t104 |
| L76-E2W W80 | t398 |
| L76-W2E W30 | t42, an arm hit at phase 9 |

No crossing is GAME NO. The bar for one (4 hit lines plus a source reason) is not met anywhere, and the source gives the reason
none exists: a 68-tick clear window against 7–8 touching updates, with stands available or (L76 east→west) a start-phase choice.

## 5. Verdicts against the current rule

Every forced crossing is **EQUAL**.

- The current rules do not charge the arm.
- The game crosses every one hitless, by waiting on safe ground for the clear window. That is the play the brief counts as
  hitless.
- None is RULE LOOSER, so there is no route cost and no stricter rule to sketch.
- The holdings the rules ask for are the ones played: Sword / Ghost Spear / Shield ×2 for the runners, and nothing for L76
  (`level_76 ↔ level_77__r2c0` are `True_`).

## 6. Recommendation

**(a) No change needed: the arm is always crossable in time.** A cycle primitive (c) is not needed for correctness.

- Should the maintainer still want the solver or maze to see the cycle (for route timing, not logic), the window is the
  shared-clock interval above. The JS model already reproduces the game's arm hits tick for tick.
- PRIOR's LOOSER rows (L72 r11c11 ↔ r9c14, caused by the bases and lava, PRIOR §5) have no row here: r9c14 is in neither the
  committed partition nor the preset after the base-walls slice. It is not re-measured.

## 7. Pictures

The brief requires PNGs only for LOOSER or disputed levels; there are none. The three levels with forced arms are committed
anyway:

- `E/L72-arms.png`
- `E/L75-arms.png`
- `E/L76-arms.png`

Legend:

| Colour | Meaning |
|---|---|
| dark grey | Solid |
| black | chain base |
| white outline | arm rect |
| magenta | origins whose box touches an arm |
| dark red | not enterable without the suit |
| one colour per arm-free piece | piece |
| coloured cell border | committed sub-region |
| cyan | a played GAME YES line (game samples) |

## Limits

- **Holdings not played.** On the game, each crossing was played with one holding. The other two are model only, and where the
  crude auto-arm finds 0/90 (Sword on #1, #5, #9 and #11; Ghost Spear on #6, #10 and #11; Shield ×2 on #5, #7, #8, #9 and #10) they are **UNWITNESSED**. The 0 comes from the driver's fight with the runners; it is not an arm result.
- **The lines start at staged stands next to the arms**, not at the level's landings. The runners start from a fresh level's
  spawn. A full route arrives with other runner states. PRIOR's full-route lines (row 7) and the K slices cover that part.
- **Model-only views.** `--drop=lavarunner` is used only to time the arms alone. No played tape used it.
- **The partition differs from the live producer.** The committed partition lacks components the current producer's analyzer
  emits (L72 r9c15; L75 r2c5 and r11c5). This report uses the committed partition, as the brief asks. Those components hold no
  port in the arm analysis.
- **Copied tools.** `wl.mjs`, `armwindows.mjs` and `staging/survey-step-195-boot.json` are copied unchanged from PRIOR's evidence.
  The new tools are `chainx.mjs`, `scan.mjs`, `chainmap.mjs`, `phases.mjs`, `armtouch.mjs` and `gamesummary.py`.

## Reproduce

```
E=CC/docs/cloud-reports/rules-lava-chain-measure-evidence
node $E/tools/chainx.mjs --json=$E/chainx.json > $E/chainx.txt               # §2 (~30 s)
node $E/tools/armwindows.mjs vendor/seedling/assets/levels/Dungeon7/1.oel 3   # §1, one level
node $E/tools/phases.mjs $E/lines/lines.json --drop=lavarunner --write=none   # §3 arm-only
node $E/tools/phases.mjs $E/lines/lines.json --auto-arm --write=none          # §3 with runners
node $E/tools/phases.mjs $E/lines/game-lines.json --auto-arm --out=$E/rows/game   # the played tapes
node $E/tools/wl.mjs --play=$E/rows/game --tapes=<names> --repeat=2           # dev server on :8000; takes the box lock
python3 $E/tools/gamesummary.py $E/rows/game; node $E/tools/armtouch.mjs $E/rows/game
node $E/tools/chainmap.mjs 72 $E/L72-arms.png --line=<game1.json,…>
```
