# Cloud report: rules-k-arms-witness

**Question:** which arms of Rule K's `ARM = Or(Has('Progressive Shield', 2), HasAny('Progressive Sword', 'Ghost Spear', 'Wand'))` really pass on the
16 C2 rows plus L74 r2c11→r8c18 on the GAME?

- **Base:** `130747acb68853c6c1634e0044482fd82ea47d9a` (`git rev-parse origin/main` at slice start).
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`frontend/modules/seedlingDemo/watchWasm.js:162`).
- **Game runs:** one fresh p4h page per tape, staged from the fresh page's slot array (`inventorySlotsFor`). Headless, logic-only channel, box lock held throughout.
- **Holdings, one arm each, nothing else:**
  - `sword1`: Progressive Sword ×1 = `hasSword`.
  - `ghostspear`: `hasSpear`, equip id 3.
  - `shield2`: Progressive Shield ×2 = `hasShield` + `hasDarkShield`.
  - `wandonly`: the Wand alone.
  - **Dark Suit:** held only where the row's shape asks for it: always for `And(Dark Suit, ARM)`; for `And(ARM, Or(Dark Suit, Ghost Spear))` and its `Or(…)` form, for every arm except `ghostspear`; never for `ARM`.
- **Boot:** the previous slice's step-195 boot (`E/staging/survey-step-195-boot.json`), moved to each row's level and tile.
- **Evidence:** `CC/docs/cloud-reports/rules-k-arms-witness-evidence/`, cited as `E/`. The previous slice is `rules-k-wand-rows-witness`, read from a read-only clone of the history repo; nothing was pushed there.
- **Scope:** report only. No rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY` change was made. No CI dispatch and no vitest were run.

## Lead

**The row × arm matrix (GAME verdicts).**

- **Y** = GAME YES: one line with 0 hits and 0 contact ticks, ending at the destination, on 2 fresh pages.
- **N** = GAME NO: at least 4 distinct game lines with contacts, plus the cause.
- **Y(legs) / N(legs)** = the row's lane crosses a LavaTrap's always-pull tile, so the game reels the player into that trap. With the Dark Suit the trap releases the player on its tile (`LavaTrap.as:64-72`). The row is then the conjunction of its legs, and each leg is witnessed on its own (§3).
- **(p)** = from the previous slice.

| # | Row (shape) | C2 reach (t) | Sword ×1 | Ghost Spear | Shield ×2 | Wand |
|---|---|---|---|---|---|---|
| 1 | L72 r11c6→r5c4 (DS) | 14, 23 | Y | Y | Y | **Y** |
| 2 | L74 r2c11→r2c2 (DS) | 24, 29 | Y | Y | Y | **Y** |
| 3 | L77 r15c6→r18c6 (ARM) | 11, 12 | Y | Y | Y | N (p) |
| 4 | L78 r0c2→r6c9 (DS) | 0, 16 | **N** | Y(legs) | Y(legs) | N |
| 5 | L78 r0c2→r8c10 (DS) | 16, 26 | **N** | Y(legs) | Y(legs) | N |
| 6 | L78 r3c9→r8c10 (DS) | 0, 16, 25 | Y(legs) | Y(legs) | Y(legs) | N |
| 7 | L78 r3c9→r8c8 (Or·GS) | 0, 11 | Y(legs) | **N, trap not K** | Y(legs) | N |
| 8 | L78 r4c2→r8c10 (DS) | 16, 26 | Y(legs) | Y(legs) | Y(legs) | N(legs) |
| 9 | L78 r5c12→r8c8 (Or) | 9, 11 | Y | Y | Y | N |
| 10 | L78 r5c6→r8c10 (DS) | 16, 22, 26 | Y(legs) | Y(legs) | Y(legs) | N(legs) |
| 11 | L78 r5c6→r8c8 (Or·GS) | 8, 11 | Y(legs) | **N, trap not K** | Y(legs) | N(legs) |
| 12 | L78 r6c11→r8c8 (Or) | 9, 11 | Y | Y | Y | N |
| 13 | L78 r6c9→r8c10 (DS) | 16, 24, 25 | Y | Y | Y | N |
| 14 | L78 r6c9→r8c8 (Or·GS) | 11, 24 | Y | Y | Y | N |
| 15 | L78 r8c10→r8c8 (ARM) | 11, 16 | Y | Y | Y | N (p) |
| 16 | L78 r8c8→r6c9 (DS) | 11, 24 | Y | Y | Y | N |
| 17 | L74 r2c11→r8c18 (ARM) | single body, 43 | **N** | Y | Y | N (p) |
| 3r | L77 r18c6→r15c6 | 11, 12 | Y | Y | Y | N (p) |
| 15r | L78 r8c8→r8c10 | 11, 16 | Y | Y | Y | **Y** |
| 1r | L72 r5c4→r11c6 | – | Y | Y | Y | Y |
| 2r | L74 r2c2→r2c11 | – | Y | Y | Y | Y |
| 17r | L74 r8c18→r2c11 | – | Y | Y | Y | Y (p) |

**The findings the brief asked to put in the lead:**

1. **No row is one that no arm passes.** Every row of the 17 has at least the Ghost Spear or Shield ×2 passing (Y or Y(legs)).
2. **Arms other than the Wand that are GAME NO:**
   - **Sword ×1 on L74 r2c11→r8c18:** N from both entries, (10,3) and (12,6).
     - Model search: 0 clean of 1,536 lines over three windows (default, duel, wide).
     - Game: 24 lines, all contacted by LavaRunner@208,96 at (12–13, 3–5).
     - The Shield and the Spear pass the same row.
   - **Sword ×1 on L78 r0c2→r6c9 and r0c2→r8c10:** N at the first leg (r0c2 to the r5c6 trap).
     - Model search: 0 clean of 2,016 lines per row (plain, pull, pull + wide).
     - Game: 8 lines per variant (24 per row), of which 5 per variant have contacts. The contacts come from LavaRunner@96,32 and @144,72 next to the landing.
     - The Spear and the Shield pass this leg.
     - These three Sword NOs are **search-limited**. Every game line is a model line that already had a contact, because the model found no clean Sword line to play (§2).
   - **Ghost Spear without the Dark Suit on L78 r3c9→r8c8 and r5c6→r8c8:** N, but **not because of K**.
     - The lanes cross always-pull tiles of lavatrap@144,96 (and @144,48).
     - Without the suit, a reel ends in `attached.die()` (`LavaTrap.as:72`). The game lines end at the trap or in lava.
     - The rule's `Or(Dark Suit, Ghost Spear)` disjunct lets the Spear stand in for the suit there. Whether stabbing the trap first saves the player was not searched. This is a rule T question, like L80 in the previous slice.
3. **The Wand on the C2 rows:**
   - **14 of 16 are GAME NO** (with the previous slice's L77 and L78 r8c10→r8c8).
   - **2 are GAME YES:**
     - **L72 r11c6→r5c4** and **L74 r2c11→r2c2**. Both are `And(Dark Suit, ARM)` rows, so the Wand holder also wears the suit. C2's stand test is run without the suit, which is why it misjudges them (§4).
     - **The reverse L78 r8c8→r8c10 is also Wand YES** (blind line `k15`, 2 pages). So the L78 r8c10↔r8c8 row is Wand-NO in one direction only.

**Generalisation in one line:** C2 is a **Wand-only** term.

- **Sword ×1, Ghost Spear and Shield ×2 pass every C2 row** whose cause is LavaRunners (both directions of L77, L78 r8c10↔r8c8, and the rest).
- **Why** (§1): all three strike at contact range with no delay, and the Sword and Spear hit every body in their rect on one press. The Shield bumps on every moving tick.
- **The Wand** delivers 7 ticks late, one body per shot, at most once per ~9 ticks.
- **The sketch** (§4):
  - drop the Wand disjunct on C2 rows: **16 rows TIGHTEN, 0 LOOSEN**, of which 14 are witnessed NO and 2 YES (safe-side over-tightening);
  - change no other arm.
- **The brief's exposure term** (lane tiles in reach ÷ speed vs `hitsTimerMax − 7`) catches L74 r2c11→r8c18 but moves 103 more Wand rows. It contradicts 7 witnessed Wand-YES rows of the previous slice, so it is **rejected as sized**.

## §1 What each arm does (source: `vendor/seedling` @169247c)

| Arm (flag) | Damage | Hits to kill a LavaRunner (`hitsMax 2`, `LavaRunner.as:41`) | Reach | Bodies per use | Delay | Source |
|---|---|---|---|---|---|---|
| Sword ×1 (`hasSword`) | 1 (`swordDamage`) | 2, ≥ 30 t apart | slash rect 16 ahead × 32 wide, `distanceRectPoint ≤ 16`, line of sight past `Solid` | every body in the rect | 0 (the slash is tested every tick while it plays, 5 frames) | `Player.as:113-116,131,392,899-952` |
| Ghost Spear (`hasSpear`, item 3) | 2 (`spearDamage`) | **1** | 32 × 5 line ahead, no sight gate | every body on the line | 0 (tested every 2nd tick, `spearDelayMax 1`; 8 frames at 45 fps) | `Player.as:144-146,410,954-991` |
| Shield ×2 (`hasShield` + `hasDarkShield`) | 0.5 (`darkShieldDamage`), force 5 | 4, ≥ 30 t apart (it hits only a body with `hitsTimer <= 0`, otherwise knockback) | the shield box: 7 × 7 in front when moving up or down, 3 × 7 at the side when moving left or right | the body the box touches | 0 (every moving tick, `v.length > 0`) | `Player.as:211,240-244,529-530,1182-1250,1691-1709` |
| Wand (`hasWand`) | 0.5 | 4, ≥ 30 t apart | a shot on the facing axis | 1 (the shot stops on an Enemy) | +7 t after the press; next press ≥ 8 t | `WandShot.as:29,116`; `Player.as:1056-1059,1593-1601` |
| Dark Suit (`hasDarkSuit`) | 1 back to the body | – | only **after** the player is hit | – | – | `Player.as:255-256,1384-1387` |

**`Enemy.hit` is what makes every arm work** (`Enemy.as:141-181`):

- A landed hit sets `hitsTimer = hitsTimerMax = 30` (`:24,155-156`).
- `hitPlayer` is gated on `hitsTimer <= 0` (`:211-221`). So **every landed hit makes that body harmless for 30 ticks**, and the knockback (force 5 for Sword and Shield, 7 for Spear) pushes it off.
- `t == "Shield"` sets `hitByDarkStuff` (`:157`), which would let the next hit through the timer. `shieldBump` never uses that, because it calls `hit` only when `hitsTimer <= 0` (`Player.as:1699`).

**The LavaTrap** (`Enemies/LavaTrap.as`):

- `hitPlayer` is empty (`:159`). It reels the player in by its tongue (`chompRange 32`, `:21`).
- With the Dark Suit it releases the player on its tile (`:64-69`); without the suit it kills (`:72`).
- `wait` starts true and clears once the player is more than 32 px away (`:26,103`).

## §2 How the rows were witnessed

**Tools** (`E/tools/`):

- `armline.mjs` is the previous slice's `rowline.mjs`, generalised to one arm per holding.
- **Lane:** a BFS over the cells a holder can enter, from the source sub-region's entry points (door landings, location tiles, tiles beside another crossing) to the destination.
- **Families:**
  - **g:** walk, waiting 0, 30 or 90 ticks first, at offsets of ±4 px and two tolerances;
  - **s:** stand at each lane cell for 20, 60 or 150 ticks and strike at whatever lines up, then walk on;
  - **d (duel, new):** while walking, any live chaser with no i-frames within D = 32, 48 or 72 px stops the walk. The player stands and strikes until the body is out of range, harmless or dead (cap 90 or 240 ticks). Option `.al` steps on the minor axis to line the body up.
- **Auto-arm:**
  - Sword and Spear face the lined-up body and press `primary` in the same tick.
  - The Shield steps toward a body that comes within reach.
  - The Wand is unchanged.
  - Windows: Sword along ≤ 22 px, perp ≤ 14; Spear 38 / 8; `.wide` is Spear 48 / 18 and Sword 30 / 20.
- `armdrive.py`:
  - plays up to 6 diverse model-clean lines on one fresh page each, re-plays every GAME YES on a 2nd fresh page, then tries up to 12 more lines;
  - with no model-clean line, it plays the 8 furthest-going lines, so a line the model refuses or calls a contact can still be clean on the game.
- **The Wand on L78** (`blindrow.sh`):
  - levelRun still refuses every WandShot on L78 ("would collide with … lavatrap@96,80, lavatrap@144,48, lavatrap@144,96, grenade@232,72").
  - So the previous slice's blind game search was used: naked model lanes (family g, with the suit where the shape asks it), plus 1–2 aimed Wand bursts inserted every 3 ticks.
  - Every line is judged **on the game only**, and each GAME YES is replayed on a 2nd fresh page.

**Search space per (row, arm).** The model lines tried and found clean, and the game lines played, are listed per variant in `E/matrix-detail.txt`. The headline sizes:

- **Model, non-Wand arms:** 192–900 lines per variant, 3–6 variants per cell.
- **Wand on L72 / L74 (model):** 4,278–7,980 lines.
- **Wand on L78 (blind, game):** 40–531 game lines per row, 3,154 in total.

| Wand blind set | Game lines | Contact lines | YES (2 pages) |
|---|---|---|---|
| L78 r5c12→r8c8 | 471 | 452 | 0 |
| L78 r6c11→r8c8 | 510 | 502 | 0 |
| L78 r8c8→r6c9 | 48 | 48 | 0 |
| L78 r6c9→r8c10 | 90 | 90 | 0 |
| L78 r6c9→r8c8 | 83 | 83 | 0 |
| L78 r0c2→r6c9, leg 1 | 531 | 499 | 0 |
| L78 r0c2→r8c10, leg 1 | 531 | 501 | 0 |
| L78 r3c9→r8c10 (release boot) | 381 | 375 | 0 |
| L78 r3c9→r8c8 (release boot) | 381 | 375 | 0 |
| L78 r4c2→r8c10, leg 1 | 393 | 372 | **1** (`blind.g.B2-4.w0A.W0.o4.t3.k12`) |
| L78 r5c6→r8c10 / r8c8, pull leg | 54 | 24 | 30 lines clean to the r6c9 trap (2 pages for 2) |
| L78 r8c8→r8c10 (reverse) | 40 | 37 | **1** (`blind.g.B8-8.w0A.W0.o-4.t0.75.k15`) |

**What a NO means here:**

- For the Wand on L78, it means hundreds of game lines, essentially all contacted, with the cause the previous slice found: two LavaRunners reach the lane within 30 ticks, and one Wand hit shields one body.
- For the three Sword NOs, it means the model's lanes and windows found no clean line, and the furthest 8 per variant all have contacts on the game. A cleverer line may exist.

## §3 The trap-pull rows (L78 r0c2, r3c9, r4c2, r5c6)

**Why these rows need legs.** L78 has three LavaTraps: @96,80 = r5c6, @144,48 = r3c9 and @144,96 = r6c9. Each trap's own tile is a one-tile sub-region of the atlas. The lanes of rows 4–8, 10 and 11 cross another trap's **always**-pull tiles (`playthroughLavaTrapPulls`). Two things follow:

1. **The model refuses a player inside a trap body** ("standing inside lavatrap@… prices it as mover"), so it cannot play the reel.
2. **On the game, those lines are reeled.** Every "model-clean" r5c6 line ended on (9,6), trap r6c9's tile, with 0 contacts.

**So each such row was witnessed in legs:**

- **leg A**, from the source to the first trap that reels it (`--pullstop`: the lane ends on that trap's always-pull tiles):
  - r0c2 and r4c2 end on r5c6 (6,5);
  - r5c6 and r3c9 end on r6c9 (9,6);
- **then the trap-source rows:**
  - booted **beside** the trap on the lane's first tile (r5c6 at (7,5), r6c9 at (8,6)). The trap's `wait` is true at load, as it is after a release.
  - For **r3c9**, the first try booted on (9,4) and every arm failed at t0, because (9,4) is LavaRunner@144,72's spawn tile (`tMin 0`).
  - The re-run (`.rel`) boots at the release point the model accepts, 8 px west of the trap centre on its tile (`--bootpx=136,48`).

**Pull legs clean on 2 fresh pages** (`E/pulllegs.txt`, reeled onto (9,6) with 0 hits):

| Leg | Sword | Spear | Shield | Wand |
|---|---|---|---|---|
| r3c9 → r8c10 | 1 line | 2 | 2 | 0 / 381 |
| r3c9 → r8c8 | 1 line | 0 (no suit: the reel kills) | 2 | 0 / 381 |
| r5c6 → r8c10 | 2 | 2 | 2 | 2 |
| r5c6 → r8c8 | 2 | 0 (no suit) | 2 | 2 |

**Leg A** (r0c2 and r4c2 to r5c6) is Y for the Spear and Shield on both, Y for the Sword only from r4c2, and Y for the Wand only from r4c2 (1 line). The **r6c9 legs** are the matrix rows 13 and 14.

**Limit of the composition:** the legs are separate fresh boots. A real arrival carries chaser state from the previous leg, and that is not tested.

## §4 Generalisation and the per-arm sketch (NOT wired; TIGHTEN only)

**Tool:** `E/tools/perarm.py`, from `classify/classify.json.gz` (`classify.mjs` re-run on this base: the same 165 rows and the same 16 C2 rows as the previous slice).

**What the data says per arm:**

- **Wand.** C2 predicts 14 of the 16 rows right. The two misses are L72 r11c6→r5c4 and L74 r2c11→r2c2, both YES.
  - Both are `And(Dark Suit, ARM)` rows: the holder wears the suit, the stand test does not, and the clean Wand lines walk through.
  - That is over-tightening on the safe side.
  - The other DS rows (L78 ×9) are NO even with the suit.
- **Sword ×1, Ghost Spear, Shield ×2.** C2 does **not** apply.
  - The sample has 13 C2 rows (both directions of L77 and L78 r8c10↔r8c8, plus r5c12, r6c11, r6c9 ×2, r8c8→r6c9, and the legs). There is **no** C2 row where a LavaRunner pair beats all three; each one is beaten by every arm with clean lines or legs, except the search-limited Sword r0c2 NO.
  - **The class reason:** a contact-range arm with no delivery delay protects at the moment of contact.
  - The **Sword** slash (32 wide) and the **Spear** line hit both bodies of a pinch in one press. At L77, one slash at t12 landed on both LavaRunners (`hit@1` ×2) and the walk ended clean.
  - The **Shield** re-checks every moving tick.
  - The **Wand's** 7-tick shot, its single target and its ≥ 8-tick re-press are what C2 captures.
- **The per-arm K term (sketch):**

  `ARM' = Or(Has(Shield, 2), HasAny(Sword, Ghost Spear), And(Has(Wand), NotC2(row)))`

  - `NotC2` holds when fewer than 2 chasers reach the row's lane within `hitsTimerMax` in the stand test. It is derived from the class data: `hitsTimerMax` (`Enemy.as:24`), the Wand's delay and single target (`WandShot.as`), and the chasers' reach from the production chaser port.
  - **Rows moved:** the same 16 rows as the previous slice, `reprice.py --rows`:
    - L77 r15c6→r18c6;
    - L72 r11c6→r5c4;
    - L74 r2c11→r2c2;
    - L78 r0c2→r6c9, r0c2→r8c10, r3c9→r8c10, r3c9→r8c8, r4c2→r8c10, r5c12→r8c8, r5c6→r8c10, r5c6→r8c8, r6c11→r8c8, r6c9→r8c10, r6c9→r8c8, r8c10→r8c8, r8c8→r6c9.
  - All TIGHTEN, **no LOOSEN**.
  - **Direction:** the L78 r8c10↔r8c8 atlas row is bidirectional and its reverse is Wand YES. Dropping the Wand there is safe-side for the reverse.
- **The exposure term, sized as the brief asked:**
  - `E_b = (lane cells in body b's stand-test reach) × 16 / 1.15 px/t` (floor speed from `E/tools/speed.mjs`: a 1.35 / 1.10 / 0.85 cycle).
  - The test is against `hitsTimerMax − delay` (23 for the Wand), for bodies with `tMin ≤ 30 + E_b`.
  - **L74 r2c11→r8c18:** 2 crossing cells, E = 28 > 23, so it is **caught**.
  - **It also moves 103 more Wand rows** (119 in all) and wrongly tightens 7 rows the previous slice witnessed Wand YES: L72 r0c11→r2c10 and r11c11→r11c6, L74 r1c7→r2c11 and r1c7→r2c2, L75 r3c3→r11c3, L78 r0c16→r3c12, L99 r2c7→r8c10.
  - Applied to the Sword or Shield (4 hits, but no delay) it moves 99 and 103 rows. Both pass rows it would cut, for example L77 (E = 56).
  - **Verdict:** the stand-test cell count is not the walk's exposure, so this term is **not usable**.
  - A usable single-body term needs the exposure of the **no-arm walk** (the ticks from the first contact of a naked lane walk to the lane's end), which the classifier does not compute. L74 r2c11→r8c18 stays as the one Wand NO outside C2. Whether the Wand should be dropped there can be priced by hand, since it is a single row.

## §5 Limits

- **Static boots.** Arrivals are fresh-level boots, so chasers start at their spawns. The leg compositions (§3) carry this limit.
- **No Wand model lines on L78.** The L78 Wand lines are blind: they are not model-validated, and each GAME YES was confirmed on a 2nd page.
- **The Sword NOs are search-limited** (§2).
- **Ghost Spear vs LavaTrap.** Without the suit, a Spear stab at the trap before its reel was not searched (rule T).
- **A summary written early.** One blind summary (`L78.r3c9-r8c10/wandonly-blind.rel`) was written before its play finished. It was recomputed from its game files (381 lines, 375 contacts), and its JSON says so.
- **Packing:**
  - every played tape is kept; unplayed model tapes are dropped (`armline.mjs` re-creates them deterministically);
  - the seven largest blind tars keep game traces only for the first 40 lines and every GAME YES (`TRIMMED.txt`), and every line's verdict row stays in `play.log`.

## Reproduce

```bash
E=CC/docs/cloud-reports/rules-k-arms-witness-evidence; cd $E
node tools/classify.mjs /tmp/c.json && gzip -c /tmp/c.json > classify/classify.json.gz; python3 tools/reprice.py --rows   # 165 rows, C2 16
python3 tools/armdrive.py 77 r15c6-r18c6 sword1                     # model -> game, 2 pages per YES (dev server :8000; box lock)
python3 tools/armdrive.py 78 r0c2-r8c10 ghostspear --suit=1 --pullstop=1 --fam=g,s,d --sfx=.pull
python3 tools/armdrive.py 78 r3c9-r8c10 shield2 --suit=1 --boots=9,3 --bootpx=136,48 --fam=g,s,d --sfx=.rel
tools/blindrow.sh 78 r5c12-r8c8 "" --suit=1                         # the Wand on L78 (blind, game only)
python3 tools/matrix.py --detail; python3 tools/pulleg.py 9,6 rows/L78.r5c6-r8c8/<dir>; python3 tools/perarm.py --rows
tar xzf rows/L77.r15c6-r18c6/sword1.tar.gz -C /tmp/x && node tools/wl.mjs --play=/tmp/x/sword1 --tapes=ALL --repeat=1   # replay
```

`tools/runall.sh`, `runtrap.sh` and `phase2.sh`–`phase6.sh` are the exact queues that ran (`runlogs/*.log.gz`).
