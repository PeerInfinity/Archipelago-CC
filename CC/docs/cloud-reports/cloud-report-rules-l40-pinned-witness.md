# Cloud report: rules-l40-pinned-witness (L40's four pin-only bodies, witnessed on the game)

Base `origin/main` = `33726e4888a4609c28bff81a6c79067555f19600`. Branch `claude/l40-pinned-witness-slice-tuxtvr`. Every
game row was played on the default build, `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'`
(`frontend/modules/seedlingDemo/watchWasm.js:162`), one fresh page per tape per rep, under the box lock. This slice
changes no rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY`: it is a report with evidence and tools only.
The prototype is variant **P2** of [`k-b-prime-d.patch`](rules-l40-pinned-witness-evidence/k-b-prime-d.patch), a byte copy
of `Archipelago-CC-history:CC/docs/cloud-reports/rules-bulb-gate-witness-evidence/k-b-prime-d.patch`. It applied cleanly to
this base. Evidence: [`rules-l40-pinned-witness-evidence/`](rules-l40-pinned-witness-evidence/).

Holdings:
- `naked` (∅) = no arm, no Shield, no Fire.
- `shf` = Shield ×1 + Fire, no arm.
- `sword` = Sword ×1 + Shield ×1 + Fire. This is the arm control, and it is the route's own holding at L40.

Every staging starts from the hammer fixture `hammer-bk2-approach-order/leg873-l39-l40-bk2-request.json.gz`. Its arm flags
are cleared, then the holding is applied (`tools/l40w.mjs` `stagingFor`).

- **GAME YES** = 0 hits **and** 0 contact ticks, ending at the destination, on 2 fresh pages.
- **GAME NO** = a contact on every page. NO lines played once are marked "1 page".

**Model vs game:** 138 game pages. On every page, the engine model's own verdict for the same tape (`tools/remodel.mjs`)
equals the game's: 30 CLEAN→YES, 108 NO→NO, 0 disagreements (`tally.txt`).

## ⚠ Read first

1. **P2 is never loose. It is over-tight on 5 of the 14 (gated side × holding) cells, and the game passes all 5:**
   - **puncher@128,624, side 2 ((11,42) W, k → the Totem room m): GAME YES with no arm, for ∅ and for Shield ×1.** The
     puncher wakes only at its `runRange` of 80 and pursues at ~0.74 px/t. A player walking in reaches the Totem with
     the puncher still ~22 px away. P2's standing lure gives it 600 ticks to walk up, and that is what over-tightens
     the side.
   - **Three Bob sides with Shield ×1 (P2 charges only Shield ×2).**
     - The Shield ×1 knockback (`Player.as:1691-1705`: `shieldBump` → `Enemy.knockback(shieldForce 5)`) shoves a Bob off
       the path.
     - bob@192,480 side 2 (i → g → the pit to L43): 3 lines × 2 pages, plus the whole L39 → L43 chain, 3 lines × 2 pages.
     - bob@736,752 side 2 (north) and bob@736,800 side 1 (south): one dash each, 2 pages.
   - **Honest (GAME NO on both holdings):**
     - puncher side 1 ((8,39) S, i → m);
     - bob@736,752 side 1 (south, k → n);
     - bob@736,800 side 2 (north, q → n);
     - bob@192,480 side 2, for ∅ only.
2. **Pair verdicts** (detail in § Pair verdicts). The three Shield-free Bob sides move pairs only at bob192. Southbound,
   bob752 shoves into bob800 and the two jam, so k → Chest stays honest. Nothing starts in n or q.
   - **AP_1, 22 pairs:** **2 OVER-TIGHTEN** (L39 → Totem, L43 → Totem) and **20 HONEST TIGHTEN**.
   - **ER, 30 pairs:** **2 OVER-TIGHTEN** (L39 → Totem, L19 → Totem); **2 MIXED** (L39 → L43 and L19 → L43, which are
     honest for the states without a Shield and over-tight for the Shield ×1 states); **26 HONEST TIGHTEN**.
3. **Route impact: none.** 0 of 92 locations change sphere on either arm. Every L40 leg (6.3–11.2) enters armed:
   Sword ×1 + Shield ×1 + Fire, plus Ghost Spear from 8.1 and the Wand at 11.2.
4. **A general refinement matches all 14 cells.** It replaces P2's standing lure with a **moving lure**: the player
   crosses at walk speed, once per holding class, with **every** body live. P2 scores 9 TP / 5 FP; the moving lure
   scores 9 TP / 5 TN (§ Refinement). It is not wired. Its one trap: bodies in series. bob752 is Shield-free on its
   own but not with bob800 behind it, so the lure must not judge a body in isolation.
5. **L54 and L98 jellyfish:** P2 re-partitions both levels but moves **0 closure pairs**, so there is nothing to witness
   (§ L54/L98).

## Per body × per side

The sides are P2's gate cells and the move entering each one. They come from `census/kb-census.P2.txt`; the direction is
the move INTO the cell. P2 charges every GATED side `Or(Sword, Ghost Spear, Wand, Shield ×2)`. Times are in ticks.
"Contact" names the body nearest the player at the first contact (`tools/summarize.mjs`).

| Body | Side (P2) | ∅ (naked) | Shield ×1 + Fire | Sword (control) | Verdict |
|---|---|---|---|---|---|
| **puncher@128,624** | side 2: (11,42) enter W from (12,42), k → m | **GAME YES**: `tot-e` 83 t; `tot-door` (from the L39 arrival) 449 t; `tot-rt` door → Totem → back out to L39, 893 t (tag 25 cleared, ends on L39); `k-i` k → m → i, 217 t | **GAME YES**: `tot-e` 83 t, `tot-door` 449 t. The 3 `door-l43.shf.c2.*` chains (732–746 t) also cross this side | GAME YES: `tot-e` 74 t, `tot-door` 494 t | **OVER-TIGHT** (∅ and Shield ×1) |
| puncher@128,624 | side 1: (8,39) enter S from (8,38), i → m | **GAME NO**: 4 lines (`tot-n.naked.av.*`), Puncher contact at d 6.7–9.1, t218–289. Model: 96/96 sweep lines hit, every one by the puncher | **GAME NO**: 4 lines (`tot-n.shf.av.*`), contact t218–349. Model: 94/96 hit (93 by the puncher, 1 by bob192); the other 2 fell through a g pit to L43 | GAME YES: `tot-n` 77 t | **HONEST** |
| puncher@128,624 | (8,39) enter N and W; (11,42) enter S and E | `k-i` leaves m northward through (8,39), GAME YES | — | — | matches P2's FREE |
| **bob@192,480** | side 2: (8,30) enter N from (8,31), (9,30) E, (12,30) E; i → g along row 30 | **GAME NO**, every contact the Bob: `b192.dash` 55 t, `b192.topbot` 119 t, `b192.bottop` 124 t, `b192.wait` 175 t, `b192pit.dash.naked` 55 t (2 pages each); `b192-e.naked.av.*` 2 lines (d 6.2 / 7.4, 1 page); the 4 whole-chain `door-l43.naked.c2.*` lines (t672–689, d 7.6–9.3, 1 page) | **GAME YES**: `b192pit.dash.shf` 111 t, `b192pit.dash2.shf` 111 t, `b192pit.wait.shf` 255 t, all ending at L43 (72,294); the 3 `door-l43.shf.c2.*` chains from the L39 arrival, 732–746 t, ending at L43 | GAME YES: `b192pit.sword` 111 t | **∅ HONEST; Shield ×1 OVER-TIGHT** |
| bob@192,480 | (12,30), (8,30), (9,30) enter W; g → i | `g-l39.naked.av.H8.R10.w40.s0.3.p14` passes it westward along row 30 and dies to the puncher at (135,491), t1311 | — | — | matches P2's FREE |
| **bob@736,752** | side 1: (46,47) enter S from (46,46); k → n, southward | **GAME NO**: `c752-s.dash` 43 t, `sideL` 205 t, `sideR` 213 t (Bob d 7.9–8.8); 3 `c752-s.naked.av.*` (the Bob, lured north into k, catches the player at y 578–586, t797–834); 4 `cq-s.naked.bay2.*` (Bob); plus 1 avoider line and `c752-s.bay`/`bay2` lost to a spinner. Model: side-pass sweep 108/108 hit by this Bob | **GAME NO**: `c752-s.dash.shf` 77 t (the shove drives the Bob into bob800, they jam, contact at (744,784)); `sideL.shf` 205 t; 3 `c752-s.shf.av.*` (Bob) plus 1 (spinner); 4 `cq-s.shf.bay2.*` (Bob). Model: side-pass 108/108; 144 bay-shove lines (`tools/shovebay.mjs`), all hit by spinners | `chest-k` (k → the Chest through both corridor Bobs) 1691 t, GAME YES (tags 13 + 16 cleared) | **HONEST** |
| bob@736,752 | side 2: (46,47) enter N from (46,48); n → k, northward | **GAME NO**: `c752-n.dash` 20 t (this Bob, d 7.4); 2 `c752-n.naked.av.*` 57/76 t (this Bob, d 7.5–8.0); `c752-n.sideL`, `c752-n.wait` 42–45 t (bob800 from behind, d 9.8) | **GAME YES**: `c752-n.dash.shf` 62 t, ends at (744,720) north of the Bob | (no control line) | **∅ HONEST; Shield ×1 OVER-TIGHT** (no pair moves: § Pair verdicts) |
| **bob@736,800** | side 1: (46,50) enter S from (46,49); n → q (the Chest), southward | **GAME NO**: `c800-s.dash` 20 t (this Bob, d 7.4); 2 `c800-s.naked.av.*` 56/76 t (this Bob, d 7.5–8.9); `c800-s.sideL`, `c800-s.wait` 47–50 t (bob752 from behind, d 8.6–8.7) | **GAME YES**: `c800-s.dash.shf` 34 t, ends at (744,815) south of the Bob | `chest-k` as above | **∅ HONEST; Shield ×1 OVER-TIGHT** (no pair moves) |
| bob@736,800 | side 2: (46,50) enter N from (46,51); q → n, northward | **GAME NO**: `c800-n.dash` 174 t, `c800-n.sideL` 208 t, `c800-n.naked.av.H4*` 216 t (this Bob, d 5.7–9.6); 2 avoider lines lost to a spinner | **GAME NO**: `c800-n.dash.shf` 174 t, `c800-n.sideL.shf` 215 t, `c800-n.shf.av.H4*` 216 t (this Bob, d 7.1–10.0); 3 avoider lines lost to a spinner | (no control line) | **HONEST** |

Unless the row says otherwise, NO rows have 1 page for the avoider, `bay2`, `c752-n`/`c800-*` scripted and `door-l43`
lines, and 2 pages for the rest. Every YES row has 2 pages. Every played tape, with its pages, hits, contact ticks and
model verdict, is in `tally.txt` (regenerate it with `node tools/tally.mjs`). The Sword controls are in `solve/play-sword.log`.

### Class data

| Body | Class (source) | Speed | Wake | Hitbox | Contact | Measured on L40 |
|---|---|---|---|---|---|---|
| bob@736,752, bob@736,800, bob@192,480 | `Bob` (`vendor/seedling/src/Enemies/Bob.as`) | `moveSpeed` 0.5, bang-bang steering (`v.x += sign(toV.x−v.x)*moveSpeed`, `Bob.as:62-65`) | `runRange` 80 (`Bob.as:21`) | 8×8 (`setHitbox(8,8,4,4)`, `Bob.as:41`) | body touch, `damage` 1. `solids` include `Enemy` (`Bob.as:39`), so two Bobs block each other | net pursuit ~0.22 px/t in the 1-wide corridor, lateral drift ~0, centred at x 744.0–744.2 |
| puncher@128,624 | `Puncher` (`Puncher.as`) | `moveSpeed` 1 | `runRange` 80, `attackRange` 10 (`Puncher.as:22-23`) | 12×12 (`setHitbox(12,12,6,4)`, `Puncher.as:46`) | body touch, plus a punch (`punchForce` 5, reach 8 px, 11-update wind-up), `damage` 1 | pursuit ~0.74 px/t. Its spawn (8,39) is the i/m cut cell |
| Player | `Player.as` | ≈1.2 px/t walking | — | 4×5 (`Rectangle(2,2,4,5)`, `Player.as:295`) | With Shield ×1 and moving: `shieldBump` → `knockback(5)`. Shield ×2 also hits for 0.5 (`Player.as:1691-1705`) | corridor x-span 738.5–750 |

**Why a corridor Bob cannot be side-passed.** Col 46 is 1 tile wide. To pass a centred Bob (x 744.0–744.2), the player
needs |px − bx| ≥ 6, which is half of 8 plus half of 4. The player's x-span is 738.5–750, so the best clearance is
5.7–6.0 px, about 0.3 px short. The Bob's lateral drift is ~0, so it never steps aside.

`tools/sweep752.mjs` pulls the Bob to one wall, switches, and passes along the other. It covers 2 sides × 9 pull
distances × 3 switch lengths × 2 diagonals. Result: **108/108 hit by bob@736,752**, both naked and shf
(`no/sweep752.c752-s.{naked,shf}.log`).

With Shield ×1, a single Bob is shoved clear (`c752-n.dash.shf`, `c800-s.dash.shf`). Southbound from k, the shove drives
bob752 into bob800, the two jam, and the player touches them anyway.

## Census at current main

`tools/census-run.sh` is adapted from the history repo, with `SCRATCH` guarded. It ran the producer
(`make-seedling-playthrough-rules.mjs --quiet` + `make-seedling-er-preset.mjs`, no derived-rule table) on a scratch
worktree at the base, once without the patch and once with it (`BULB_PROTO=P2`). `tools/closurediff.mjs` then diffed the
closures. Outputs: `census/base-to-P2.{AP_1,ER}.txt`. The counts match the bulb report:

- **L40: 22 pairs on AP_1 and 30 on ER, all TIGHTEN.** Every pair is lost only in states with no arm.
- The L39/L43/L93/L99/L16/L19 lines in the diff are region renames (a TIGHTEN paired with an equal LOOSEN), not moves.
- L74: 5 pairs (the Bulb, out of scope here). **L54 and L98: 0 pairs** (§ L54/L98).

**Per-body attribution.** `tools/attrib.mjs` relaxes every other body's P2 edges and keeps one body's. Output:
`census/attrib.*.txt`.

| Body | P2 edges | AP_1 pairs | ER pairs |
|---|---|---|---|
| puncher@128,624 | r31c8 → r39c9 (side 1), r35c20 → r39c9 (side 2) | 20 | 28 |
| bob@736,752 | r35c20 ↔ r48c46 | 8 (Chest) | 8 (Chest) |
| bob@736,800 | r48c46 ↔ r51c46 | 8 (Chest) | 8 (Chest) |
| bob@192,480 | r31c8 → r30c10, r30c10 → r26c13 | 0 | 2 (L39 → L43, L19 → L43) |
| all four | — | 22 | 30 |

Sub-regions in P2:
- **k** = r35c20, the hub. It holds the L39 door, the L43 stairs (AP_1) and L19's door (ER).
- **m** = r39c9, the puncher's room, with the Totem at (10,40).
- **i** = r31c8.
- **g** = r26c13, with the pits to L43.
- **n** = r48c46, between the corridor Bobs.
- **q** = r51c46, the Chest at (55,51).

Map: `node tools/l40map.mjs <rules root> 40`.

## Pair verdicts

A start in **k** (L39; L43 on AP_1; L19 on ER) reaches m only through side 2 of the puncher. Every other tightened start
(r26c13, r23c29, L42, L41 r4c3, r0c53, r4c4) cannot reach k in P2, because its own L39 pair is tightened. So it reaches
m, k and the Chest only through puncher side 1 (i → m). No door or start lies in n or q.

| Start(s) | Destination | Arm | P2 gate(s) on the only way | Verdict |
|---|---|---|---|---|
| L39 r0c9; L43 r13c7 (AP_1); L19 r1c1 (ER) | Totem Part 160,640 | both | puncher side 2 | **OVER-TIGHTEN**. ∅ and Shield ×1 + Fire are both GAME YES. The other no-arm states (Fire alone, Shield ×1 alone, flags) lie between them |
| L39; L43 (AP_1); L19 (ER) | Chest | both | bob752 side 1, then bob800 side 1 | **HONEST TIGHTEN**. bob752 side 1 is GAME NO for ∅ and for Shield ×1 |
| L39; L19 | L43 r13c7 | ER | puncher side 2 → m → i → bob192 side 2 → a g pit | **MIXED**. ∅ is HONEST (bob192 GAME NO, whole chain GAME NO 4/4). The Shield ×1 states are OVER-TIGHT: the whole chain is GAME YES from the L39 arrival, 3 lines × 2 pages |
| r26c13, r23c29, L42, L41 r4c3, r0c53, r4c4 | L39 (and L19 on ER) | both | puncher side 1 | **HONEST TIGHTEN** |
| same six | Totem Part 160,640 | both | puncher side 1 | **HONEST TIGHTEN** |
| same six | Chest | both | puncher side 1, plus the corridor Bobs | **HONEST TIGHTEN** |

Counts: AP_1 = 2 + 2 + 18 (6 starts × L39/Totem/Chest) = 22. ER = 2 + 2 + 2 + 24 (6 starts × L19/L39/Totem/Chest) = 30.

## P2 honesty call

**P2 is never loose, but it over-tightens wherever the body is not already waiting on the path.** A standing-still lure
lets every chaser reach the cut cell. So P2 cannot tell two kinds of body apart:
- A body that **sits** on the only path is honestly gated: the puncher at its own spawn (8,39), or a corridor Bob centred
  in a 1-wide corridor.
- A body that has to **walk** there first is not: the puncher reached from (11,42), behind an 80 px leash.

P2 also ignores the Shield ×1 knockback, which clears a single Bob on a 1-wide path.

Seed 1's route does not use the over-tightened pairs, so there is no route impact. Built as-is, though, P2 would publish
pairs stricter than the game:
- 2 Totem pairs on AP_1;
- 2 Totem pairs on ER, plus 2 ER L43 pairs that are stricter for the Shield ×1 states.

**Recommendation: do not build P2's pin-only charge as-is.** Either scope K-b′ to bodies with a `dropDeath` tile (the bulb
report's option), or replace the lure as below.

## Refinement sketch (GENERAL; not wired)

**Moving lure.** It runs for each body on a cut vertex, each gated side s, and each far-side target t. A target t is
each crossing cell of the bottleneck, plus each location tile behind it.

1. Pick a holding class H ∈ {∅, Shield ×1}. These are the classes whose contact physics differ; Fire does not touch
   chasers.
2. Run the engine **with every body on the level live**. The player starts at s's entry cell and walks the BFS-shortest
   path to t at walk speed. Use a small family of variants: start delays {0, ½ the wake time} and the two wall-hugging
   offsets.
3. If any variant reaches t with 0 hits, the side is FREE for (H, t).
4. Charge the side only for the (H, t) pairs that are not free. When Shield ×1 is free, the charge becomes
   `Or(arms, Shield ×1)`.

No level literals: every input comes from the cut-vertex census, the class's own `runRange`, and the grid.

**Bodies in series.** Judge a side with all bodies live, never one body at a time, as `attrib.mjs` does. On its own,
bob752 side 1 would be Shield-free, like its two single-Bob siblings. With bob800 behind it, the shove jams and the
side is gated (`c752-s.dash.shf`).

Confusion matrix against the game. Positive = GATED. The cells are 7 gated sides × 2 holding classes = 14:

| | game GATED | game FREE |
|---|---|---|
| **P2 (standing lure)** says GATED | 9 | **5** (puncher side 2 for ∅ and Shield ×1; bob192 side 2, bob752 side 2 and bob800 side 1 for Shield ×1) |
| P2 says FREE | 0 | 0 |
| **Moving lure** says GATED | 9 | 0 |
| Moving lure says FREE | 0 | 5 |

The moving-lure prediction for each cell is the engine model's verdict on the plain walk/dash lines. Each of the 5 FREE
cells has a plain dash that is MODEL-CLEAN and GAME YES: `tot-e`, `b192pit.dash.shf`, `c752-n.dash.shf` and
`c800-s.dash.shf`. None needed the potential-field avoider. Each of the 9 GATED cells has its dash MODEL-NO and
GAME NO, and so does every richer line tried. The model and the game agree on all 138 pages.

**Margins.**

| Cell | Margin |
|---|---|
| puncher side 2, ∅ / Shield ×1 | +~14 px. At the Totem pickup the puncher is ~22 px away, and contact needs ~8. It wakes at 80 px and closes at 0.74 px/t against the player's 1.2 |
| bob192, bob752 N, bob800 S, Shield ×1 | the shove (force 5) clears the Bob before contact. A 255-tick wait variant (`b192pit.wait.shf`) is also clean |
| bob192 side 2, ∅ | contact at d 6.2–9.3 px; no shove on a 1-tall row |
| puncher side 1 | the player must enter the puncher's resting cell. Every contact is at d 6.7–9.1 px |
| corridor Bobs, ∅; bob752 S and bob800 N, Shield ×1 | −0.3 px. The best side-pass clearance is 5.7–6.0 px against the 6 px needed, and equality fails. Southbound, the two Bobs jam |

The thinnest margin is the corridor's −0.3 px. A moving lure must use the engine's own contact test there, not a
tile-level clearance.

## L54 / L98 jellyfish

`census/kb-census.P2.txt` lists two jellyfish on cut vertices:
- jellyfish@136,360 on L54, gated sides (7,22) E and (6,22) S;
- jellyfish@56,48 on L98, gated side (4,3) S.

P2 re-partitions both levels' sub-regions, but the closure diff moves **0 pairs** on either arm: no start loses any
destination. Neither is in scope for a game witness.

## Route impact

- **Spheres** (`tools/spheres.mjs`, `census/spheres.base-to-P2.txt`): AP_1 has 16 spheres and ER 13. Both collect 92/92
  before and after, and **0 locations change sphere**. These are the producer's `seedling_playthrough` AP_1 and
  `seedling_er` outputs. The maze preset was not regenerated; its partition step refuses, as in the bulb report.
- **`--derive-only` survey** (`route/survey-derive-only.out.txt`; `tools/l40legs.py` parses the legs into
  `route/l40-legs.txt`): every L40 leg enters armed.

| Leg | Target | Arm entering | L40 regions |
|---|---|---|---|
| 6.3 | Level 040 - Chest | Sword ×1, Shield ×1, Fire | r26c13 |
| 6.4 | Level 040 - Totem Part 160,640 | Sword ×1, Shield ×1, Fire | r26c13 |
| 6.5 | Level 046 - Chest | Sword ×1, Shield ×1, Fire | r26c13 |
| 7.1 | flag 12 wandlock@480,560; Level 040 - Boss Key 2 | Sword ×1, Shield ×1, Fire | r26c13 → r48c54 → r32c36 |
| 7.2 | Level 057 - Tentacled Beast | Sword ×1, Shield ×1, Fire | r32c36 |
| 8.1 | Level 041 - Totem Part 240,144 | + Ghost Spear | r26c13 → r23c29 → r0c53 |
| 8.2 | Level 042 - Totem Part 184,152 | + Ghost Spear | r0c53 |
| 9.1 | flag 7 wandlock@208,128; Level 040 - Totem Part 64,144 | + Ghost Spear | r0c53 → r4c4 |
| 9.2 | Level 069 - Lights | + Ghost Spear | r4c4 |
| 10.1 | Level 043 - Wand | + Ghost Spear | r26c13 |
| 11.2 | Level 043 - Totem of Lacste | + Ghost Spear, Wand | r26c13 |

## Notes

- **Line identity.** Some tapes count once, not twice:
  - `tot-n.*` and `i-l39.*` share a boot (i (8,31)) and an avoider prefix up to the puncher. They hit at the same tick
    and point.
  - So do `c752-s.bay`/`bay2`, and the `naked`/`shf` copies of some `c752-s` avoider lines. Their contact comes before
    any Shield-relevant moment.
  
  Each gate's "4 lines" counts distinct contacts only.
- **`b192.dash.shf` is not a NO line.** It was authored as a bob192 NO line, with destination g, and its game row reads
  NO because it never stood in g. Instead it fell through g's pit to L43 with 0 hits. That makes it a fourth Shield ×1 YES
  for the i → L43 crossing.
- **Two chain sweeps.** The first, `chain.mjs` (`no/door-l43.*.av.*`, no hand tail), lost every line to the puncher. The
  second, `chain2.mjs`, uses k-i's clean avoider parameters plus the `b192pit` hand tail, and it passes.
- **`k-i.naked.av.H4.R6.w5.s0.3.p6`** is a model-NO line (the puncher hits at t126), kept beside the clean one as a
  control. The game agrees: NO on both pages.
- **Old `cq-s.late*` tapes.** The `no/cq-s.late*` tapes were written by an earlier `lines-late.json`. They are the ones
  that were played, and `remodel.mjs` re-checks exactly those files.
- **Cut short.** The first long NO batch (`no/play-rest.log`) was stopped after its 58th row: its remaining `cq-s.late*`
  pages run ~4000 ticks each. `no/play-rest2.log` played the rest once each.
- **History guard.** This branch tracks files under `CC/docs/cloud-reports/`, which main's history guard refuses. Per
  that directory's README, the planner moves them to the history repo at harvest.
- Nothing was dispatched to CI (B1). No vitest was run.

## Tools (`rules-l40-pinned-witness-evidence/tools/`)

| Tool | What |
|---|---|
| `census-run.sh`, `closurediff.mjs`, `rulediff.mjs`, `spheres.mjs`, `trace.mjs`, `geom.mjs` | the census. The last five are copied from the bulb-gate evidence |
| `kb-census.mjs` | every body on a cut vertex, with its full gate coordinates |
| `attrib.mjs` | per-body closure attribution (relaxes the other bodies' P2 edges) |
| `l40map.mjs` | the level grid, with sub-region letters and the bottleneck cells |
| `l40w.mjs` | scenarios, holdings, `--solve` (twoPassSolve) and `--play` (one fresh page per tape per rep, under the box lock) |
| `author.mjs` + `lines-*.json` | scripted closed-loop lines (`{keys,n}`, `{keys,until}`, `{to}`) |
| `avoid.mjs` | a generic potential-field avoider (phases, per-phase radius, a `then` hand tail) and its 96-set sweep |
| `chain.mjs`, `chain2.mjs` | the door → L43 chain sweeps |
| `sweep752.mjs`, `shovebay.mjs` | the corridor side-pass sweep, and the Shield bay-shove sweep |
| `chestbay.mjs`, `chestbay2.mjs`, `rt.mjs` | the bay-lure sweeps and the Totem round-trip sweep |
| `remodel.mjs` | replays any written tape through the engine model |
| `tally.mjs`, `summarize.mjs` | game-row summaries: per tape with the model verdict, and per page with the contact body |
| `probe.mjs`, `l40legs.py` | the model probe, and the route-leg parser |
