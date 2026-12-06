# Cloud report: rules-k-too-strict-witness

**Question:** which Rule K rows can a player with NO weapon pass on the game, and is there a general condition that says so?

- **Base:** `origin/main` = `72beaf4af1951528e8e03261e08ac3dec3aeb799` (train 315, "tile-k-arm-prime"; ARM' is on it).
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`frontend/modules/seedlingDemo/watchWasm.js:162`). The brief named p4g; the base's default is p4h, and every tape here ran on p4h.
- **Game runs:** one fresh page per tape (`tools/wl.mjs`, headless, box lock held), staged from the fresh page's slot array (`inventorySlotsFor`). Holdings `naked` = no item flag at all; `naked-suit` = the Dark Suit only, used where the row's shape is `And(Dark Suit, ARM…)`.
- **GAME YES** = at least one line with 0 hits and 0 contact ticks, ending in the destination, on 2 fresh pages. **GAME NO** = at least 4 game lines, every one with a contact, plus the body that made it (`tools/contacts.py`).
- **Evidence:** `CC/docs/cloud-reports/rules-k-too-strict-witness-evidence/`, cited as `E/`. The three earlier reports were read from a read-only clone of the public history repo; nothing was pushed there.
- **Scope:** report only. No rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY` change; no CI dispatch; no vitest; no submodule pointer moved.

## Lead

**1. The 11 rows, re-confirmed on 72beaf4af1: all 11 directions are GAME YES with no arm** (table below). But a Rule K row is **one rule for both directions** unless the analyzer split it, so I also taped the reverses:

- **10 of the 11 rows are GAME YES in every direction the rule covers.**
- **L74 r2c11↔r8c18 is NOT.** r8c18→r2c11 is YES, but r2c11→r8c18 is GAME NO with no arm (4/4 lines, LavaRunner@208,96 at t38–43; the same as wand-rows-witness). Dropping its arm term would make the row LOOSER than the game.
- Two **ARM' (pinch) rows** also pass with the suit and no arm, both directions: **L72 r11c6↔r5c4** and **L74 r2c11↔r2c2** (`And(Dark Suit, ARM')`). K is stricter than the game there too.

**2. The chosen condition: `NotC2 and D* ≥ 24 px`.** D* is computed for each row from class data and the grid, with no level literal. For each direction, the naked walk (`tools/exposure.mjs`, the production model, `NAKED=1`) is run from each arrival. D* is the closest any live chaser comes to the player before arrival, on the best arrival of each direction, taking the worse direction. A walk with a hit from any source, a model refusal, or no arrival scores 0. NotC2 is production's own pinch term.

| Condition | Witnessed YES rows (T / F) | Witnessed NO rows (T / F) | Wrong-YES |
|---|---|---|---|
| **NotC2 and D* ≥ 24 px (chosen)** | 5 / 7 | **0 / 17** | **none** |

- **Margin:** every witnessed NO row scores D* = 0, except one pinch row (L78 r8c8→r6c9) at 10.7 px. The threshold is 24 px, which is 13 px above the highest NO and about 8 px beyond contact range.
- **Without NotC2:** D* ≥ 24 alone also has 0 wrong-YES. It adds only L74 r2c11↔r2c2 (D* = 45.1, witnessed YES).
- **It is conservative:** it misses 7 witnessed YES rows. Those are rows whose straight naked walk passes a body that the game player avoided by timing or by a different line.

**3. The loosen: 19 atlas rows, and all 19 are now GAME YES in both directions.** Before this slice's sample, 5 were witnessed YES and 14 unwitnessed. I witnessed **all 14 unwitnessed rows, in both directions (28 directions): 28/28 GAME YES, 0 NO.**

**4. Seeds: nothing moves.** I ran an AP sphere sweep on the committed AP_1 rules of `seedling_playthrough_maze` and `seedling_er`, with K as committed against the 19 rows' arm terms dropped. The result on both arms:

- 0 locations change sphere;
- 0 regions change first sphere;
- all 92 locations stay reachable.

In the armless closure (every item except Sword, Spear, Wand and Shield), 0 new locations appear. ER gains 3 L99 sub-regions (r2c7, r6c12, r8c10), and those hold no location. Even dropping K from **all 162 rows** moves no location on either arm.

## §1 The 11 rows on 72beaf4af1 (task 1)

**Rules at the base.** The census's `shape` column (`E/census/census.txt`) is taken from the producer's own atlas (`buildPlaythroughAtlas`, ARM' applied). In the committed AP_1 rules of both arms, ARM is `Or(Sword, Ghost Spear, Wand, Shield×2)` and ARM' is the same without the Wand. Every one of the 11 rows is still shape **`ARM`** (no pinch).

**What the columns hold:**

- **Holdings:** `naked` on all 11 rows. No row's shape needs anything besides the arm.
- **Line:** the first GAME YES line. A name `…B<x>-<y>.…W<w>…` boots at tile (x,y) and waits w ticks.
- **Stand reach:** `E/census`'s production stand. The player boots on a lane cell holding nothing and stands still. The column gives the earliest guard contact, in ticks over 300.
- **D\*:** the closest any chaser comes on the best naked walk (px).

| Row (direction witnessed) | GAME | Line (2 pages, 0 hits, 0 contact ticks) | Ticks | Reverse direction | Why the chaser never touches the player |
|---|---|---|---|---|---|
| L72 r0c11→r2c10 | **YES** | `naked.g.B11-0.w0A.W0.o0.t0.75` (+1) | 38 | **YES** (25 t) | **Outrun.** LavaRunner@136,88 is LAVA class and reaches a still player at t21. The walk is over in 25–38 t and never comes within 53.9 px (D*) |
| L72 r11c11→r11c6 | **YES** | `ctl.naked…s.B11-11.k0…S60h` (+2; the earlier slice's no-Wand retapes, re-played on 2 fresh pages here) | 111–122 | **YES** (96 t) | **Timing.** The passing lines stand 20–60 t at the boot and then go. The go-at-once naked family meets LavaRunner@216,240 or the LavaChain (0/72 model-clean; 4 game lines contacted at t124) |
| L73 r0c4→r2c3 | **YES** | `naked.g.B4-0.w0A.W0.o0.t0.75` (+1) | 38 | **YES** (25 t) | **Corner pin.** LavaRunner@32,24 touches a still player on no lane cell in 300 t (stand: none) |
| L73 r3c7→r4c4 | **YES** | `naked.g.B7-3.w0A.W0.o0.t0.75` (+1) | 25 | **YES** (38 t) | **Corner pin.** Same body; stand: none |
| L74 r1c7→r2c11 | **YES** | `naked.g.B7-2.w0A.W0.o0.t0.75` (+1) | 52 | **YES** (40 t) | **Outrun.** LavaRunner@208,96 reaches a still player at t20, but the walk keeps ≥ 55 px away |
| L74 r1c7→r2c2 | **YES** | `naked.g.B7-2.w0A.W0.o0.t0.75` (+1) | 25 | **YES** (40 t) | **Outrun.** LavaRunner@24,56 stand reach is t29; the walk keeps ≥ 57.8 px away |
| L74 r8c18→r2c11 | **YES** | `naked.g.B18-8.w0A.W0.o0.t0.75` (+1) | 25 | **NO** (4/4, LavaRunner@208,96 at t38–43) | **Leash start** from the door strip (25 t). **The row is not loosenable**: its other direction is refused |
| L75 r11c3→r13c3 | **YES** | `naked.g.B3-11.w0A.W0.o0.t0.75` (+1) | 25 | **YES** (25 t) | **Outrun.** LavaRunner@8,112 stand reach is t95, and the walk is 25 t |
| L75 r3c3→r11c3 | **YES** | `naked.g.B4-5.w0A.W0.o4.t3` (1 of 54 lines) | 150 | separate row (split): r11c3→r3c3, `And(Dark Suit, ARM)`, **NO** with the suit (4/4, LavaRunner@8,112) | **Narrow pass.** CORNER-PIN class; LavaRunner@8,112 stand reach is t44. Only one of 54 naked lines is clean, so the row stands on one line |
| L78 r0c16→r3c12 | **YES** | `naked.g.B15-4.w0A.W0.o0.t0.75` (+1) | 38 | **YES** (54 t) | **Outrun.** LavaRunner@144,72 stand reach is t40; @192,144 is OUT. D* 46.1 |
| L99 r2c7→r8c10 | **YES** | `naked.g.B10-6.w0A.W0.o0.t0.75` (+1) | 25 | **YES** (39 t) | **Corner pin plus outrun.** LavaRunner@160,32 is pinned; @176,64 reaches part of the lane at t27, but the walk is over in 25 t |

- **Lines:** every line is under `E/rows/L<l>.<pair>/naked/` (`summary.json`, tapes, gzipped game runs).
- **Per-direction listing:** `E/summary/verdicts.txt`.
- **Search effort:** the model search was family g (waits 0/30/90, offsets ±4, two tolerances) from every arrival (`tools/nakeddrive.py`).

**Other no-arm verdicts from this slice** (all in `E/summary/verdicts.txt`):

- **Pinch rows with the suit, both directions:**
  - L72 r11c6↔r5c4 is **GAME YES**;
  - L74 r2c11↔r2c2 is **GAME YES**;
  - L78 r8c8→r8c10 (naked) is **GAME YES**.
- **Pinch rows taped directly: GAME NO, LavaRunner contacts, 4/4 each:**
  - L77 r15c6↔r18c6 (both directions);
  - L78 r8c10→r8c8;
  - L78 r4c2→r8c10, r5c12→r8c8, r6c11→r8c8 and r8c8→r6c9 (with the suit).
- **Pinch rows not taped directly:** the 8 L78 trap-leg pinch rows. On six of them the model refuses a boot on a LavaTrap ("the player is standing inside lavatrap@…"). On the two r0c2 rows the naked lines leave the level. Their label is **inferred NO**: rules-k-arms-witness found the Wand holder GAME NO on them, and a Wand holder can play every naked line.
- **L74 r2c2→r8c1** is **GAME NO** (4/4). The body is a **Bulb** at (4,7), not a K guard. Dropping K there would still be LOOSER.
- **L80 r8c4→r9c5** (the earlier trap NO) **is no longer a K row on this base.** The census has 4 L80 rows, and that pair is not one of them.

## §2 The general condition (task 2)

**Labels.** The unit is the atlas row: 162 distinct rows, from 165 entries with 3 duplicated. A bidirectional row is labelled YES only when both directions are GAME YES, and NO when any direction is NO. The labels come before this slice's sample: 12 YES rows and 17 NO rows (10 taped NO, 7 inferred from the Wand NO).

**The candidates** (`tools/fit.py`; output `E/summary/fit.txt`). T = condition true (loosen), F = false.

| Candidate | Rows loosened | YES T / F | NO T / F | Unwitnessed T / F | Wrong-YES |
|---|---|---|---|---|---|
| NotC2 (production's pinch term alone) | 146 | 10 / 2 | 3 / 14 | 133 / 0 | L74 r2c11↔r8c18, L74 r2c2↔r8c1, L75 r11c3→r3c3 |
| Classifier stand: no body touches a still player on the lane in 300 t (PINNED/OUT everywhere) | 26 | 2 / 10 | 1 / 16 | 23 / 110 | **L74 r2c2↔r8c1** (Bulb, on the walk) |
| Lane off the cut: no standable lane cell is a K cut (leash) cell | 34 | 4 / 8 | 1 / 16 | 29 / 104 | **L74 r2c11↔r8c18** |
| Stand reach > 30 / > 60 / > 90 t (the pursuit race against a still player) | 89 / 50 / 31 | 5/7 · 3/9 · 3/9 | 3/14 · 1/16 · 1/16 | – | > 30: 3 rows; > 60 and > 90: L74 r2c2↔r8c1 |
| Exposure 0, best arrival per direction | 34 | 11 / 1 | 1 / 16 | 22 / 111 | **L78 r8c8→r6c9** (pinch) |
| Exposure 0, every arrival | 15 | 4 / 8 | 1 / 16 | 10 / 123 | L78 r8c8→r6c9 |
| Exposure 0, every arrival, no hit of any source | 14 | 4 / 8 | 1 / 16 | 9 / 124 | L78 r8c8→r6c9 |
| No chaser within 24 px, every arrival | 9 | 2 / 10 | 0 / 17 | 7 / 126 | none |
| Exposure 0, every arrival, and stand > 30 | 13 | 3 / 9 | 0 / 17 | 10 / 123 | none |
| NotC2 and exposure 0, best arrival | 31 | 9 / 3 | 0 / 17 | 22 / 111 | none, but margin 0 px |
| NotC2 and no chaser within 24 px, best arrival | 20 | 6 / 6 | 0 / 17 | 14 / 119 | none |
| **NotC2 and D* ≥ 24 (best arrival, no hit of any source, closest chaser ≥ 24 px)** | **19** | **5 / 7** | **0 / 17** | **14 / 119** | **none** |

**What the candidates show:**

- **Stand tests cannot separate the classes.**
  - A still player is pinned-safe on L74 r2c2→r8c1's lane, but the walking player is hit by the Bulb.
  - On the YES rows, a still player is reached at t18–29 (L72 ×2, L74 ×2, L99), but the walk is over first.
  - So no stand window separates YES from NO.
- **Exposure separates better.** The naked walk on the production chaser port comes within one row of separating the classes: the pinch row L78 r8c8→r6c9, which the model walks clean and the game refuses. NotC2, or the 24 px margin, removes it.
- **`runRange 80` against lane distance** separates poorly. The K cut cells are leash cells by construction: `chaserGuardCells` takes them from the zone, and a zone cell is within `runRange` of the spawn centre. So the testable form is "no standable lane cell is a cut cell".
  - It holds on 34 rows: their cut sits on lava or on cells the lane drops as unstandable.
  - It admits **L74 r2c11↔r8c18** (GAME NO), so it has a wrong-YES (table row "Lane off the cut"). So "lane outside runRange" is false on all 162 rows.
- **Why the chosen form wins.** I chose `NotC2 and D* ≥ 24` for robustness, not coverage:
  - it is the only form with both 0 wrong-YES and a stated px margin;
  - it never loosens a row the model refuses to measure;
  - NotC2 is already production's term, so it adds no new input.
- **Its inputs:** the production chaser port (`createRunForStaging`, `chasers.chaserStep`), the production lane arrivals (armline's `rowGeometry`), the grid, and the row's shape (the suit is held when the shape asks for it). There is no level literal.

**The margin** (`tools/dstar.py`, `E/summary/dstar24.txt`):

| Class | D* values (px) |
|---|---|
| Witnessed NO | 0 on all 17, except L78 r8c8→r6c9 at 10.7 (pinch) |
| Witnessed YES, sorted | 0, 0, 15.4 (pinch), 18.6, 20.4, 23.2, 45.1 (pinch), 46.1, 53.9, 55.2, 57.8, 76.1 |

- Any θ in (10.7, 15.4] would separate the classes. θ = 24 gives up 4 YES rows to keep a 13 px gap over the highest NO.
- With θ > 0 instead of 24, the loosen grows to 27 rows (`E/summary/dstar-gt0.txt`). The 8 extra rows are unwitnessed and have no margin.

## §3 The loosen list and the sample (task 3)

**Under `NotC2 and D* ≥ 24`:** 19 atlas rows, all bidirectional.

| Level | Rows | Shape | Before this slice | This slice, naked (both directions, 2 pages) |
|---|---|---|---|---|
| L72 | r0c11↔r2c10 | ARM | witnessed YES | YES |
| L72 | r11c11↔r5c4 | **And(Dark Suit, ARM)** | unwitnessed | **YES / YES** (with the suit; 115 t / 112 t) |
| L72 | r11c11↔r6c17 | ARM | unwitnessed | **YES / YES** (106 / 106) |
| L72 | r2c10↔r5c4 | ARM | unwitnessed | **YES / YES** (25 / 133) |
| L72 | r5c4↔r6c17 | ARM | unwitnessed | **YES / YES** (52 / 25) |
| L73 | r0c4↔r1c6 | ARM | unwitnessed | **YES / YES** (39 / 25) |
| L73 | r0c4↔r2c5 | ARM | unwitnessed | **YES / YES** (40 / 25) |
| L73 | r1c6↔r2c5 | ARM | unwitnessed | **YES / YES** (25 / 25) |
| L73 | r3c7↔r5c7 | ARM | unwitnessed | **YES / YES** (25 / 110) |
| L74 | r1c7↔r2c11 | ARM | witnessed YES | YES / YES |
| L74 | r1c7↔r2c2 | ARM | witnessed YES | YES / YES |
| L75 | r0c4↔r2c5 | ARM | unwitnessed | **YES / YES** (25 / 39) |
| L75 | r11c3↔r11c5 | ARM | unwitnessed | **YES / YES** (25 / 25) |
| L75 | r11c3↔r13c3 | ARM | witnessed YES | YES / YES |
| L78 | r0c16↔r3c12 | ARM | witnessed YES | YES / YES |
| L78 | r0c16↔r5c12 | ARM | unwitnessed | **YES / YES** (38 / 52) |
| L78 | r3c12↔r5c12 | ARM | unwitnessed | **YES / YES** (25 / 25) |
| L99 | r2c7↔r7c5 | ARM | unwitnessed | **YES / YES** (52 / 52) |
| L99 | r7c5↔r8c10 | ARM | unwitnessed | **YES / YES** (39 / 39) |

**The sample:**

- **Every unwitnessed row was witnessed.** That is 14 rows, both directions, 28 directions. All 28 are **GAME YES**: at least 1 line (usually 2) × 2 fresh pages, 0 hits, 0 contact ticks.
- **Per-line detail:** `E/summary/verdicts.txt` and `E/rows/L<l>.<pair>/naked[-suit]/summary.json`. The batch log is `E/logs/sample-verdicts.txt`.
- **No NO was found**, so nothing in the sample makes the condition unsafe.
- **Coverage:** 5 levels among the 14 sampled rows (72, 73, 75, 78, 99). With the 5 rows witnessed earlier, all 6 levels of the list are covered (74 included).
  - **Geometry classes of the 14** (`E/classify/classify.txt`, rerun at the base): MIXED 6, LAVA 4, CORNER-PIN 2, OUT 1, and 1 row with no guard on its crossing.
  - **OPEN-KITE** rows are covered by the earlier-witnessed L74 r1c7 pair.
  - **Suit:** one sampled row is `And(Dark Suit, ARM)`.

**What the condition leaves strict.** Seven rows are witnessed YES but stay strict under the condition. The game shows K stricter than it on each, but the condition cannot see it from the model:

- L72 r11c11↔r11c6 (a wait line);
- L75 r3c3→r11c3 (one line of 54);
- L73 r0c4↔r2c3 and r3c7↔r4c4 (D* 18.6 and 23.2: corner pins the walk brushes past);
- L99 r2c7↔r8c10 (D* 20.4);
- the pinch rows L72 r11c6↔r5c4 and L74 r2c11↔r2c2.

If Robert wants them, they would be hand rulings with this evidence, or a θ below 24 with a smaller margin.

## §4 What moves for seeds (task 4)

**The diff.** `tools/reach.mjs` (outputs in `E/reach/`) loads each arm's committed AP_1 rules. In each of the condition's rows, both directions (38 exits), it replaces every arm Or (ARM or ARM') with `True_`, then runs AP's sphere sweep (`seedlingDarkTrapGateCensus.sphereSweep`) on both versions. It also runs the **armless closure**: the regions and locations reachable while holding every item except Progressive Sword, Ghost Spear, Wand and Progressive Shield.

| Loosen applied | Arm | Sphere moves (locations / regions) | Reachable locations | Armless closure: new regions / new locations |
|---|---|---|---|---|
| the condition's 19 rows | `seedling_playthrough_maze` | 0 / 0 | 92 → 92 | 0 / 0 |
| the condition's 19 rows | `seedling_er` | 0 / 0 | 92 → 92 | **3** (L99 r2c7, r6c12, r8c10) / 0 |
| Robert's 11 rows as listed | maze | 0 / 0 | 92 → 92 | 0 / 0 |
| Robert's 11 rows as listed | ER | 0 / 0 | 92 → 92 | 0 / 0 |
| upper bound: K dropped from all 162 rows | maze | 0 / 0 | 92 → 92 | 0 / 0 |
| upper bound: K dropped from all 162 rows | ER | 0 / 0 | 92 → 92 | 3 (the same L99 regions) / 0 |

**What this means:**

- **No location and no door becomes reachable earlier, on either arm.** That holds even for the upper bound.
- On these AP_1 placements, an arm is always collected before the Rule K levels are reachable for other reasons: the armless closure stops at 151 regions on the maze arm and 160 on ER.
- The loosen would matter only to a **fill** that places the arms elsewhere. ER's three L99 sub-regions are the one place where the armless graph grows, and they hold no location.

## §5 Limits

- **Search depth.** The naked search is family g only (straight lane walks with waits and offsets). A NO label is "every played line contacted", not a proof.
  - Every NO in the matrix is either a pinch row or L74 r2c11→r8c18, r2c2→r8c1 or L75 r11c3→r3c3.
  - Each of those is NO on two independent searches (here, and an earlier slice), or has a Wand NO.
- **Inferred labels.** The 8 L78 trap-leg pinch rows are labelled NO from the Wand verdict, not from a naked tape. The chosen condition is false on all of them in any case (NotC2, and D* = 0).
- **D\* is a model quantity.** It is measured on the production chaser port, which cannot place a LavaTrap and refuses a boot inside one. Those walks score 0, so a trap row is never loosened by this condition.
- **Arrivals are static boots** with the level freshly loaded, as in the earlier slices. A player arriving mid-chase from a neighbouring row is not modelled.
- **The brief's 11 rows were not all sampled under the condition.** Only 5 of the 11 satisfy it. The other 6 are listed in §3 as left strict.

## Reproduce

Run from `E/`. The dev server must be on :8000, and `wl.mjs` takes the box lock.

```bash
node tools/census.mjs /tmp/census.json                                   # 165 K rows: lane, stand reach, pinch, bidir (≈ 15 s)
python3 -c "import json;c=json.load(open('/tmp/census.json'));json.dump({'rows':[{'level':r['level'],'pair':r['pair'].replace('-','->'),'shape':r['shape'],'bidir':r['bidir'],'reachAll':{}} for r in c['rows']]},open('/tmp/rows-in.json','w'))"
NAKED=1 node tools/exposure.mjs /tmp/rows-in.json /tmp/exposure.json     # 319 directional naked walks (≈ 25 s)
python3 tools/fit.py census/census.json.gz exposure/exposure.json.gz     # the candidates' matrices
python3 tools/dstar.py census/census.json.gz exposure/exposure.json.gz 24   # D*, margin, the loosen list
python3 tools/nakeddrive.py 73 r0c4-r2c3 [--suit=1]                      # one row: naked model search -> 2 lines x 2 fresh pages
node tools/wl.mjs --play=rows/L72.r11c11-r11c6/retape --tapes=<name> --repeat=2   # replay a committed tape
node tools/reach.mjs ../../../../frontend/presets/seedling_er/AP_1/AP_1_rules.json summary/dstar24.txt   # Q4
python3 tools/verdicts.py                                                # per-direction table (needs the game runs gunzipped)
```

**Notes:**

- **What was kept:** only the tapes that were played (with their `meta.json`). Every game run is gzipped (`*.game{1,2}.json.gz`).
- **History repo:** the earlier reports and tools are from a read-only clone of `PeerInfinity/Archipelago-CC-history` at its default branch.
- **Host settings:** `update_host_settings.py minimal-spoilers` was not run, because this slice generated no seed.
