# Cloud report: rules-l72-chain-witness

Can a player with no Dark Suit get from the dry side into L72's r9c14 by going past the two LavaChains, and what really stops the
r6c17→r0c11 Shield×2 / Wand lines at (240,116)?

- Base: `origin/main` = `871ff3aad9a5f2795c968ee0953fabbee1328d40`.
- Game page: `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`watchWasm.js:162`), wasm submodule at `51e1e57`.
  Headless logic-only channel, one fresh page per line (`wl.mjs --play`).
- Prior report: `cloud-report-rules-l72-weapon-witness.md`, read from a read-only clone of the history repo at `2fa9b378`
  (§3, §5.3, §5.4, §6.2(c)). Its tapes and runs are cited as `PRIOR/rows/…`. PRIOR is
  `CC/docs/cloud-reports/rules-l72-weapon-witness-evidence/` in that repo.
- Evidence: `CC/docs/cloud-reports/rules-l72-chain-witness-evidence/`, written `E/` below.
- This slice reports only. No rule, preset, atlas, table, solver or `CONTACT_FIDELITY` change was made.
- "L32": level 32 has no LavaChain at all. Its entities are tree, stairsdown, fallrocklarge, control, burnabletree and watcher.
  LavaChains exist only on L72 (9), L75 (3), L76, L78, L79 and L99. So this report answers for **L72**.
- The planner's two addenda (Robert: *"the lava chains appear and disappear on a cycle"*, then *"I didn't mean to imply that the
  base is ever passable. Only the chains, on a cycle."*) are covered in §1.1, §2.3 and §4.

## Answer

**No. Without the Dark Suit, r9c14 cannot be entered, in any phase of the chain cycle.** The arms are not what blocks it. The two
chain **bases** (Solid at all times, as Robert says) and the **lava** around them leave no dry gap a player box fits through. In the
game, the free floor of r9c14 is a 14 × 6 px pocket of player-origin positions, at the top of cell (15,9). Its sides are:
- chain@224,144's base on the left;
- chain@240,152's base below;
- lava (16,9) on the right;
- lava (15,8) above.

The arms only matter on other lanes. Robert is right that the arms are timed and passable (§2.3, and §3: a Shield×2 line crosses
four of them on row 7). Here, though, the wall is the bases plus the lava.

### Answer table

| Question | Holding (no Dark Suit) | GAME | Evidence | vs current rule |
|---|---|---|---|---|
| r0c11→r9c14 | Sword ×1 | **GAME NO** | 9 lines here: 5 stop at the chain bases with 0 contacts (one held 200 ticks), and 4 that go round them enter lava and drown. Plus 8 prior lines held ~390 ticks at the box. Plus the pixel proof (§2) | rule `And(ARM, Dark Suit)`: **EQUAL** |
| r0c11→r9c14 | Ghost Spear | **GAME NO** | 5 lines here: 2 stop with 0 contacts, 3 drown. Plus prior lines and §2 | **EQUAL** |
| r0c11→r9c14 | Shield ×2 | **GAME NO** | 4 lines here: 2 stop with 0 contacts, 2 drown. Plus prior lines and §2 | **EQUAL** |
| r0c11→r9c14 | Wand | GAME NO (prior: the runner at (11,2), prior §4) | not replayed | EQUAL |
| r11c11→r9c14 | any arm | **GAME NO** | the same lines (they start in r11c11) and §2 | rule `ARM`: **RULE LOOSER** |
| r9c14→r11c11 | any arm | GAME NO (by §2's symmetry: the same seal) | geometric | rule `ARM`: **RULE LOOSER** |
| r9c14, Dark Suit held | any | reachable only through lava (16,10)→(16,9), or (14..16,8)/(15,8) from row 7 | pixel flood with the suit: (15,9) reached; not played | — |
| r6c17→r0c11 (240,116) | Shield ×2 | **GAME YES** (2 fresh pages, 539 / 541 ticks, 0 hits, 0 contact ticks) | `E/rows/r6c17-r0c11/sh2-moves-of-{sword,spear}` | rule `Has(Dark Suit)`: **RULE STRICTER** |
| r6c17→r0c11 | Wand | **NO signal** (2/2 unshifted lines touch runner@136,88; short of the 4-line bar) | `E/rows/r6c17-r0c11/wand-*` | EQUAL (the rule says NO) |
| What stops the player at (240,116)? | — | **Nothing in the game.** Those prior tapes have no inputs after t46, so the player stands still until the tape ends | §3 | — |
| Fix (c), chains as walls | — | **right for the bases; it needs the off-grid case** (chain@240,152 covers no whole tile) | §5 | — |

Bar used: GAME NO = at least 4 distinct lines that each stop or are hit, plus the geometric reason. Every r0c11→r9c14 arm meets it.
All lines start in r11c11 after the arm has killed the runners on the way (§2.2), so the same lines decide r11c11→r9c14.

## 1. Source facts

### 1.1 The chain: what is Solid and what is drawn

- **Position and box.** `LavaChain(_x, _y, _d)` calls `super(_x + Tile.w/2, _y + Tile.h/2)` (`Puzzlements/LavaChain.as:30`),
  sets `type = "Solid"` (`:44`) and calls `setHitbox(16, 16, 8, 8)` (`:45`). The Solid box is therefore exactly
  **[_x, _x+16) × [_y, _y+16)**, the level-data rectangle.
  - chain@224,144 (dir 1, arm up): [224,240) × [144,160), cell (14,9).
  - chain@240,152 (dir 0, arm right): [240,256) × [152,168). This one is off the grid: it covers the lower half of (15,9) and the
    upper half of (15,10).
  - chain@224,160 (dir 3, arm down): [224,240) × [160,176), cell (14,10).
- **Nothing ever changes it.**
  - `update()` (`:49-61`) only plays animations and calls `reach()`. `LavaChain.as` sets `type` and the hitbox only in the
    constructor.
  - Across the whole `src/` tree, the only other reference to `LavaChain` is its construction (`Game.as:2366`).
  - No file assigns `collidable` or `active` on it. The only `collidable =` writers are NPC, LavaRunner, BossTotem and Grenade.
  - No `FP.world.remove` targets it.
  - FlashPunk collision tests only `collidable` and the box (`net/flashpunk/Entity.as:149-229`), not `active` or `visible`.
- **What the player sees** (`assets/graphics/LavaChain.png`, 832×16 = 13 frames of 64×16; `E/` has no copy, measured with PIL):

  | frame (anim) | base: opaque px of 16×16 | arm: opaque px of 48×16 |
  |---|---|---|
  | 0 (sit) | 252 / 256 | 10 (a nub) |
  | 1–2 (extend) | 252 | 112, 164 |
  | 3–5 (hit) | 252 | 242 (full 48 px) |
  | 6–12 (retract) | 252 | 216 → 34 |

  The base is drawn, fully opaque except its 4 corner pixels, in **every** frame. It is Solid in every frame too. The rotation
  (`angle = 90*direction`, `:52`) turns about the origin (8,8), so the base never moves. Only the arm appears and disappears.
  That matches Robert's correction exactly.
- **The arm.** `reach()` (`:75-94`) runs while the anim is `extend` or `hit` (`:57-60`). It hurts a Player or Enemy touching
  `getRect(dir)` (`:96-119`): a 4 × 48 px rect beyond the base (force 5, damage 1). The animation restarts when
  `Game.worldFrame(Main.FPS, 2) == 0` (`:53`). The period is `timePerFrame 45 × loops 2 = 90` ticks.
  - `E/arm-windows.txt` (`E/tools/armwindows.mjs`, which steps the repo's verbatim `seedlingDemo/lavaChain.js`): the arm is
    **live at Game.time % 90 ∈ [0, 21] (22 ticks) and clear for the other 68**.
  - All chains read the same `Game.time`, so all 9 arms on L72 are live together.

### 1.2 The player

- **Box.** `normalHitbox = Rectangle(2, 2, 4, 5)` (`Player.as:295,432`), so the box is **[x−2, x+2) × [y−2, y+3)**.
  FlashPunk overlap is strict on all four sides.
- **Movement** is `moveX` then `moveY`, in sub-steps of at most 1 px, each step checked against `solids` (which includes "Solid";
  `Player.as:1723-1780`, `Mobile.as:17`). A step that would overlap is refused. So a diagonal or a slide is just two axis moves,
  and it cannot cut a corner.
- **Terrain.** The state is the Tile entity nearest, by centre distance, to **(x, y+1)**:
  - `checkOffsetY = −originY + height − 2 = 1` (`Player.as:434`), `getState` (`:677-689`), `World.nearestToPoint` (`:659-669`).
  - On a tie, the **last-added** tile wins: `World.addType` inserts at the front (`World.as:1016-1024`).
- **Lava (t=17) without the suit** (`Player.as:1446-1480`):
  - `hit(null, 0, null, 0)` sets `hitsTimer = 20` (`:1374-1395`), and input is ignored while `hitsTimer > 0` (`:1525-1527`).
  - The drown timer is 10 ticks (`:312`), then `drowning` → `die()` → `restartLevel`.
  - On the game, every lava entry below restarts the player at the landing (184,24) **30 ticks** after entry.

### 1.3 The tiles

L72 = `assets/levels/Dungeon7/1.oel`. Its `tx/16 → t` mapping is `Game.as:2120-2207`; the dry floor is t16 and lava is t17. Around
the target:

```
        x: 13  14  15  16  17         (cells, 16 px)
 row  7:  .   .   .   .   .           dry corridor r5c4 -> r6c17 (arms of the dir-1 chains cross it)
 row  8:  L   L   L   L   .
 row  9:  L   C1  .   L   .           C1 = chain@224,144 base fills (14,9); (15,9) dry
 row 10:  L   C3  .   L   .           C3 = chain@224,160 base fills (14,10); (15,10) dry
 row 11:  .   .   .   L   .           r11c11's floor (y 176-191)
          chain@240,152 base = x 240-255, y 152-167: the lower half of (15,9) + the upper half of (15,10)
```

## 2. r9c14 without the suit

### 2.1 The pixel proof (`E/tools/pixreach.mjs`, `E/geo-*.txt`)

`pixreach.mjs` floods the player ORIGIN over the level on a 0.25 px lattice. It moves in x then y, and every move checks the box
against every Solid (tiles + chain bases) and the state point against lava.

- The lattice is finer than any game step, so it **over-approximates** the game: any diagonal, any slide and any sub-pixel position
  are included.
- No level literal: everything is read from the `.oel` and the AS3 rules quoted above.

Origin map at x 236–263, y 140–179 (`E/geo-nosuit.txt`). `C` means the box overlaps a chain base, `~` means the state is lava,
`o` is reached from r11c11, and `-` is legal but never reached:

```
      6789012345678901234567890123   (x = 236 + column)
  144 CCCCCC---------------~~~~~~~    <- the r9c14 pocket: x 242..255.75, y 144..149
  149 CCCCCC---------------~~~~~~~
  150 CCCCCCCCCCCCCCCCCCCCCC~~~~~~    <- y 150..169: every x <= 257 overlaps a base,
  169 CCCCCCCCCCCCCCCCCCCCCC~~~~~~       and every x >= 256 has its state in lava (16,9)/(16,10)
  170 CCCCCCoooooooooooooo~~~~~~~~    <- (15,10)'s free strip, reached from r11c11
  179 oooooooooooooooooooo~~~~~~~~
```

The decisive inequality, for y ∈ [150, 169]:

- **Clear of chain@240,152.** The box must satisfy x − 2 ≥ 256 or x + 2 ≤ 240.
  - x ≤ 238 puts the box inside chain@224,144 / chain@224,160 ([224,240) × [144,176)).
  - So **x ≥ 258**.
- **Dry state.** x ≥ 258 puts the state point nearer the (16,·) lava centre (264) than the (15,·) dry centre (248).
- The overlap of the "blocked by a base" band (x ≤ 257.99…) and the "in lava" band (x ≥ 256) is 2 px. **There is no gap.**

Above the pocket, row 8 is lava: an origin at y ≤ 142 has its state in (15,8). From the r6c17 side, row 7's dry band ends at
y ≈ 126 and the pocket begins at 143, so 16 px of lava lie between.

Flood results (`E/geo-nosuit.txt`, `E/geo-nosuit-from-landing.txt`, `E/geo-suit.txt`):

| seed | suit | (15,9) pocket reached? | (15,10) strip reached? |
|---|---|---|---|
| r11c11 (248,184) | no | **no** (1176 legal origins exist there, none connected) | yes, y 170..175.75 |
| landing r0c11 (184,24) | no | **no** | yes |
| r11c11 (248,184) | **yes** | **yes**, x 242..255.75 y 144..149 | yes |

So r9c14 is a **lava-only** pocket. With the suit, the way in is right from (15,10) into lava (16,10), up through (16,9), and left
into the pocket; or down from row 7 through (15,8)/(14..16,8). Both are lava tiles. The current atlas already gates them
`hasDarkSuit` (`E/atlas-cells.txt`).

### 2.2 The game lines

**Prefixes.**
- Sword lines start from the prior slice's GAME-YES r0c11→r11c11 tape (`E/lines/prefix-sword1.tape.json`). It is staged from the
  fresh page's slot array (prior §2), so there is no slot trap.
- The "post-kill" lines start from three prior r0c11→r9c14 tapes (Sword, Ghost Spear and Shield ×2; `E/lines/prior-r9c14-*.tape.json`),
  cut at the tick where each first reaches the chain box: 930, 640 and 735. The arm has killed the runners by then.
- Hand-authored suffixes are built with `E/tools/mkline.py`. Every line has a `.meta.json` naming its suffix.

Runs: `E/rows/{sword1,postkill}/*.game1.json.gz`. Summary: `E/rows/postkill/lava-entries.txt`.

| line | suffix after the prefix | end (x, y) | hits | contact ticks | outcome |
|---|---|---|---|---|---|
| s1-A-up-x248 | left 28, up 45 | 242.83, 170.33 | 0 | 0 | **stops**: box top 168.33 against chain@240,152's bottom (168) |
| s1-B-up-x252 | left 24, up 45 | 246.49, 170.29 | 0 | 0 | **stops**, same |
| s1-C-up-x244 | left 31, up 45 | 238.86, 178.63 | 0 | 0 | **stops** against chain@224,160's bottom (176) |
| s1-E-upleft-slide | left 26, up 22, up+left 30 | 242.03, 170.27 | 0 | 0 | **stops** in the corner of the two bases |
| s1-D-upright-slide | left 28, up 22, up+right 30 | lava at x 258.01 | 0 | 17 | **lava** (drown timer 10, hitsTimer 19) |
| sw-G-hold-up-200 | up 200 (2.2 cycles of 90) | 247.97, 170.01 | 0 | 0 | **stops**, through every arm phase |
| sw-H-upleft-100 | up+left 100 | 242.35, 170.00 | 0 | 0 | **stops** |
| sw-I-right6-up-100 | right 5, up 100 | lava at x 256.91 (t938), restart at t968 | 0 | 27 | **lava, dies** |
| sw-J-upright-slide | up+right 40 | lava at x 257.49, restart at t968 | 0 | 30 | **lava, dies** |
| sw-K-lava-col16-to-pocket | right 10, up 22, left 12 | lava at x 256.70, restart at t968 | 0 | 30 | **lava, dies** before reaching (16,9) |
| gs-G-hold-up-200 | up 200 | 246.52, 170.34 | 0 | 0 | **stops** |
| gs-H-upleft-100 | up+left 100 | 242.55, 170.34 | 0 | 0 | **stops** |
| gs-I / gs-J / gs-K | as sw-I/J/K | lava at x 257.05 / 256.88 / 258.14, restart at t680 / t679 / t679 | 0 | 29 / 30 / 22 | **lava, dies** |
| sh-G-hold-up-200 | up 200 | 246.37, 170.29 | 0 | 0 | **stops** |
| sh-H-upleft-100 | up+left 100 | 242.10, 170.29 | 0 | 0 | **stops** |
| sh-J / sh-K | as sw-J/K | lava at (258,169) / (258,170), restart | 0 | 29 / 30 | **lava, dies** |

Also played: s1-F-lava-col16, which stopped at 242.1,170.0 (its `right 3` was too short to reach lava, so it is another stop), and
s1-A-phase22/45/68 (the same line after a 22/45/68-tick wait). Runner@216,240 caught those three on the way (hits at t630, t609,
t614), so they are not counted as base evidence.

- **The arm phases.** Each G line pushes up against the bases for 200 ticks, more than 2 full 90-tick cycles. The prior slice's 16
  r0c11→r9c14 lines pushed for ~390 ticks each with 0 contacts (`PRIOR/rows/L72.r0c11-r9c14/fight-*-nofound/`, the box at
  t635–1372). The stop point does not move with the phase, because the thing in the way is not on a cycle.
- **What the lines measure.**
  - Every stop is within 0.4 px of the pixel model's boundary: y = 170 (chain@240,152) or x = 242 (chain@224,144/224,160).
  - Every lava entry falls between x = 256.70 and 258.14, at the model's state boundary at 256.
  - None entered r9c14's cells.

### 2.3 The arm windows (Robert's addendum)

From `E/arm-windows.txt`. Every L72 arm is live at Game.time % 90 ∈ [0, 21] and clear for the other 68 ticks. The player is hit if
its box touches the rect on a live tick; the edges are inclusive (`seedlingDemo/lavaChain.js:rectTouchesBox`).

| chain | arm rect (inclusive) | cells it crosses | on which lane |
|---|---|---|---|
| @224,144 dir 1 | x 230–234, y 96–144 | (14,6) (14,7) (14,8) | **row 7, r5c4↔r6c17** |
| @192,144 / @160,144 / @128,144 dir 1 | x 198–202 / 166–170 / 134–138, y 96–144 | (12,7), (10,7), (8,7) | **row 7** (three more arms) |
| @224,160 dir 3 | x 230–234, y 176–224 | (14,11) (14,12) (14,13) | r11c11's floor west of the pocket |
| @192/160/128,160 dir 3 | x 198–202 / 166–170 / 134–138, y 176–224 | (12,11..13), (10,11..13), (8,11..13) | r11c11 / r9c10 / r9c12 floors |
| @240,152 dir 0 | x 256–304, y 158–162 | (16,9) (16,10) (17,9) (17,10) (18,…) | the r6c17 corridor (17,9..10) |

**No arm rect covers any pixel of the r9c14 pocket or its approach.**
- The (15,10) strip is x 240–256, y 168–176.
- The nearest arms are chain@224,160's, at x 230–234, which is outside the strip, and chain@240,152's, at x ≥ 256, which is over
  lava.

So retracting arms open nothing here. A route timed to the 68 clear ticks still meets the bases and the lava. The arm windows
*do* matter on row 7 and on r11c11's floor; §3's Shield ×2 line crosses all four row-7 arms on the game.

⚠ The tape tick ↔ Game.time offset rides on dead frames (`levelWorld.js:644-650`, `phaseUncertain`). The windows above are in
Game.time. A line's tape-tick timing is fitted per page clock, which is why every YES line here is replayed on 2 fresh pages.

## 3. r6c17→r0c11 at (240,116)

**What stopped the lines.** Nothing in the game did.
- The six prior Shield ×2 and Wand lines that "stop at (240,116)" are the `E24` variants.
- Their tapes (for example `PRIOR/rows/L72.r6c17-r0c11/fight-shield2-nofound/…E24.R0.P0.W0.o0.tape.json`) have their last input at
  `up 43–46`, with `tick_count 441`. The player arrives at t46 and stands still until the tape ends (396 ticks at (239.71,115.88),
  0 contacts).
- The fight policy's model search had marked every continuation MODEL-NO: `TALLY … lavachain 33, chaser 39, stuck 6`
  (`fight-shield2.log`), and the driver played the furthest stub.
- Source reason: **the tape ends.** (240,116) is cell (15,7) of the dry row-7 corridor. No Solid is within 20 px. Chain@224,144's arm
  (x 230–234) touches the box only when x ≤ 236.

**Played past it** (`E/rows/r6c17-r0c11/`). Each line combines the prior Shield ×2 / Wand holdings (staging, slot array and seam
items) with the input stream of the prior GAME-YES Sword / Ghost Spear lines for this row. Primary presses are dropped for the
shield. Meta files name both sources.

| line | page 1 | page 2 | ticks | hits / contact ticks | runner@136,88 |
|---|---|---|---|---|---|
| sh2-moves-of-sword | **GAME YES** at (184.5,28.4) | **GAME YES** | 539 / 539 | 0 / 0 | bumped t259 (1.5), t308 (2.5): **dead t308** |
| sh2-moves-of-spear | **GAME YES** at (183.9,27.9) | **GAME YES** | 541 / 541 | 0 / 0 | bumped t271, t306: **dead t306** |
| wand-moves-of-sword | GAME NO | — | — | contact t262 at (177,122) | **LavaRunner at (170,113), d 11.2** |
| wand-moves-of-spear | GAME NO | — | — | contact t277 at (157,123) | **LavaRunner at (166,113), d 13.2** |
| wand-…-shift45 (2 lines) | GAME NO | — | — | contacts at (234,117) / (202,116) | no runner near: the row-7 **arms** of @224,144 / @192,144 (the shift moved the walk into a live window) |

- **Shield ×2: GAME YES** on 2 fresh pages, crossing all four row-7 arms in their clear windows. Against `Has(Dark Suit)` this is
  RULE STRICTER (allowed).
- **Wand: NO signal.** Both unshifted lines meet runner@136,88, as in the prior §4 mechanism (no on-body strike). The bar of 4
  runner lines is not met: the two shifted lines died on arms instead. The rule (`Has(Dark Suit)`) says NO for a Wand holder
  without the suit, so whether the Wand passes or not does not change the verdict: **EQUAL**.

## 4. What the solver and the maze/atlas model

| | the base (16×16 Solid) | the arm (48×4 rect, live 22/90) |
|---|---|---|
| **game** | Solid in every frame, never changes (§1.1) | hurts Player + Enemy at Game.time % 90 ∈ [0,21] |
| **solver** (`seedlingDemo/levelWorld.js:1702-1711`, `lavaChain.js`) | `lavachain: { collider: 'rect', type: 'Solid', w: 16, h: 16 }`: **Solid, matches** | `stepLavaChain` / `lavaChainRect` / `rectTouchesBox`, the verbatim clock: **matches**. `levelRun` steps it on chasers; the `dangerMap` volume is a phase-band union (`entityBlocks.js:361-363`) |
| **atlas / maze grid** (`flashPanel/seedlingSemantics.js:429`, the producer's grid, `E/atlas-cells.txt`) | semantics `lavachain: M('moving hazard — LavaChain')` (kind `manual`). In the producer's L72 grid both base cells come out walkable: **(14,9) `open`, (14,10) `gated` [ARM]** (the K cut), and (15,9)/(15,10) `open`/`gated` (chain@240,152 is off the grid, and `entitySealedTiles` claims only tiles it covers whole: none) | not modelled in the grid. Rule K's pursuit guard reads `SCHEDULE_PERIOD.LavaChain = 90` (`seedlingChaserPursuitGuard.js:319-324`) for chaser phase only |

**The gap.** The atlas row r11c11→r9c14 has crossing `[(14,10), (14,9)]` (`E/geo-atlas-L72.txt`): **straight through two Solid
bases**. That crossing and its K gate are why the rule is ARM-only.

Two side notes:
- The solver's comment at `levelWorld.js:1707` ("Damages ENEMIES only — no Player branch") is stale; `lavaChain.js:58-62` and
  `LavaChain.as:88-91` show it hurts the player. The code there does not use the comment.
- The off-grid census (`seedlingOffGridBlockersCensus` tier) reads this pocket as "no longer splits a component" because rule K's
  cut cells now gate the cells round it. The ARM-only r11c11↔r9c14 rows are the cost of that reading.

## 5. Verdicts, and fix (c)

| Row | Holding, no Dark Suit | GAME | Current rule | Verdict |
|---|---|---|---|---|
| r0c11→r9c14 | Sword / Ghost Spear / Shield ×2 | NO | `And(ARM, Dark Suit)` | **EQUAL** |
| r0c11→r9c14 | Wand | NO | same | EQUAL |
| r11c11→r9c14 | any arm | NO | `ARM` | **RULE LOOSER** |
| r9c14→r11c11 | any arm | NO (same seal) | `ARM` | **RULE LOOSER** |
| r6c17→r0c11 | Shield ×2 | **YES** | `Has(Dark Suit)` | RULE STRICTER |
| r6c17→r0c11 | Wand | NO signal | `Has(Dark Suit)` | EQUAL |

**Route impact of the LOOSER rows** (`E/route/`, unwired patch `patch-r11c11-r9c14-suit.json` setting both rows to
`And(Dark Suit, ARM)`, run with `E/tools/reach.mjs`):

| arm | location sphere moves | region sphere moves | locations | regions | arm-less closure |
|---|---|---|---|---|---|
| seedling_playthrough | 0 | r9c14: 11 → 13 | 92 → 92 | 318 → 318 | unchanged |
| seedling_er | 0 | r9c14: 9 → 11 | 92 → 92 | 318 → 318 | unchanged |
| seedling_playthrough_maze | 0 | r9c14: 11 → 13 | 92 → 92 | 318 → 318 | unchanged |

r9c14 holds no location, and every exit from it except r11c11 already needs the suit. So the looseness costs no location, but the
region sphere is wrong by two.

**Fix (c), "LavaChain bodies as walls": right for the base, never for the arm, and incomplete as a whole-cell rule.**
- **Right.** The base is Solid in every phase (§1.1). Robert's correction agrees. As a wall, chain@224,144 and chain@224,160 fill
  (14,9) and (14,10) whole. That removes the crossing through them.
- **Incomplete.** chain@240,152 covers no whole cell. Under the current rounding law (`entitySealedTiles`) a whole-cell wall model
  leaves (15,9) and (15,10) open and joined. That is exactly the wrong join: in the game, (15,9)'s free half and (15,10)'s free half
  are separated by the base and the lava (§2.1).
- **The correct grid model: a partial cell.** A Solid entity rect that covers part of a cell should split the cell's free space by a
  **player-box pixel flood**, as `E/tools/pixreach.mjs` does and as the census's `modelFloodTiles` already does for the split check.
  - Each free fragment is a sub-cell.
  - A fragment joins a neighbour only if the box can move between them on dry state.
  - Here, (15,9)'s top fragment borders only lava ((15,8), (16,9)). It becomes a component whose only crossings are lava, so the
    producer prices r11c11↔r9c14 as `And(Dark Suit, …)` with no level literal.
- **General.** Every entity whose `ENTITY_COLLIDERS` row is a Solid rect that never changes type: bases of LavaChain and BeamTower,
  for example, but not the arms. The arm stays a timed hazard, as the solver already models it.
- A sketch only. Nothing is wired.

## Limits

- **The suit route was not played.** It rests on the pixel flood with the suit (`E/geo-suit.txt`), not on a game line.
- **Wand r6c17→r0c11 is short of the 4-line bar.** It has 2 runner lines. The other 2 lines died on arms because of the shift.
- **r9c14→r11c11 was not played from inside the pocket.** No valid no-suit start exists there (the prior report says boots land
  inside chain@224,144). The verdict rests on the seal being symmetric.
- **Tools copied from the prior slice.** `wl.mjs`, `armline.mjs`, `geo.mjs`, `reach.mjs`, `gamekills.py`, `contactbody.py` and
  `show.mjs` are copied unchanged. The new tools are `pixreach.mjs`, `armwindows.mjs`, `cellsof.mjs` and `mkline.py`.
- **The sprite pixel counts** in §1.1 were measured on `vendor/seedling/assets/graphics/LavaChain.png` with PIL. That script is not
  saved as a tool.

## Reproduce

```
E=CC/docs/cloud-reports/rules-l72-chain-witness-evidence; O=vendor/seedling/assets/levels/Dungeon7/1.oel
node $E/tools/pixreach.mjs $O 248,184 --cells="14,9;15,9;14,10;15,10" --dump=236,140,264,180     # add --suit for the control
node $E/tools/armwindows.mjs $O
node $E/tools/cellsof.mjs 72 r11c11-r9c14 "14,9;15,9;14,10;15,10"
python3 $E/tools/mkline.py $E/lines/prior-r9c14-sword1.tape.json /tmp/x sw-G-hold-up-200 "up:200" --cut=930
node $E/tools/wl.mjs --play=$E/rows/postkill --tapes=ALL --repeat=1     # dev server on :8000; takes the box lock
node $E/tools/reach.mjs frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json $E/route/patch-r11c11-r9c14-suit.json
```
