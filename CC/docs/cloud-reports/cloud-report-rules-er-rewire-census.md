# Cloud report — `rules-er-rewire-census`: which Seedling staircase rules stay correct when the staircase leads somewhere else?

Slice `rules-er-rewire-census` (cloud, REPORT ONLY). Base `origin/main` = `2abf3412b7ff280651622ae3cf077e1c1236578a`
(`e0f37502be` is an ancestor). No rule, preset, atlas, table, world or producer change; no submodule pointer moved.
Tools and data: `CC/docs/cloud-reports/rules-er-rewire-census-evidence/` (`tools/`, `data/`, `runs/`; index at the end).
The GAME YES / GAME NO wording does not apply to this slice (brief); the two points that turn on what the game does are
marked UNWITNESSED. No game tape was played.

## Verdict

**Small rule moves, not a redesign.** Of the 52 pool stairs, 44 carry `True` and 2 are the pinned start pair. Only **three
stairs have a landing-owned rule**: their arrival cost sits on the exit that lands on them, so it would stay behind on the
wrong exit when the generic randomizer rewires the stairs. These are the L5 water landing (Swim), the L16 rope landing (rope
cut) and the L101 pole landing (Ghost Spear or the pole). Three more stairs carry a departure-owned rule, which already
travels correctly. No rule is MIXED or PAIR-dependent, and nothing outside the pool exits changes with the layout
(internal exits, locations, regions, events: 0 differences across 74 layouts).

The fix this report recommends adds one *landing-node* region per landing-owned stair: `Q~land~Y` holds stair Y's arrival.
The edge into Q's room carries Y's landing part; the departure keeps only its departure part. A static graph built that
way, then rewired per layout the way `randomize_entrances` rewires, reproduces the JavaScript producer's full recompile
exactly on 74/74 layouts. The comparison covered every location sphere, every region sphere, and region reach with each
of 64 items and events withheld (22 116 comparisons per layout, 0 differences). The same check with the landing parts
deleted differs on 35/74 layouts, so it can see the landing parts.

The fallback needs zero rule changes: take the three landing pairs out of the pool, which leaves 44 shuffled exits.

The generic randomizer also needs plumbing around those rules, measured in Q5:
- Coupled groups and the pinned pair kept out.
- A fill that survives non-randomized items: GER with vanilla item placement failed 12/12 seeds; with randomized items it
  failed 1/12.
- The certifier's maze projection has to lay a moved landing gate on the arrival side. Seed 3 shows a false problem
  without it.

### Answer table

| Q | Answer | Evidence |
|---|---|---|
| 1. Every pool stair's rule | free 44, pinned 2, **DEPARTURE 3**, **LANDING 3**, MIXED 0, PAIR 0; every exit's rule over all 25 partners = dep ∧ land(partner), 0 fit mismatches over 1 250 directed pairings | `data/stair-table.{json,md}`, `tools/analyze.mjs` |
| 2. Checked by measurement | 74 layouts compiled (25 cyclic incl. vanilla, 25 uniform-random, 24 pipeline seeds `seedling_er` 1–24); held-out prediction on 49 layouts: **2 548 observations, 0 mismatches**; held-out cover 1 064/1 250 directed pairings, the 24 seeds alone 706/1 250; 17 stairs never met a new partner class in the seeds | `data/q2-mismatches.json`, `runs/run-layouts-*.log` |
| 3. What else moves | Nothing in the rules: 0 internal exits, 0 location rules, 0 regions, 0 event locations vary across 74 layouts. What varies: the pool exits' AP *names* (they embed the destination) and the lethal-landing *report* list. Cost of layout independence for the rules: 0 checks | `data/q3-variants.json`, `data/layouts-condensed.json` |
| 4. Vanilla-layout assumptions | The certifier's accepted rows (L39 flag 8, L57, the L63 pocket, L82 Dark Suit) hold in seeds 1–8 (the L82 excuse widens to `Dark Suit \| Ghost Spear` in seeds 2, 5). L37 r8c36 *is* reached without the Dark Suit in 24/24 seeds, but its only onward exits carry the Dark Suit in AP, so the logic grants nothing there; arriving suitless is UNWITNESSED. Seed 3's 3 new certifier problems are a maze-projection artifact (a landing gate drawn on the departure). The real logic-yes/game-no risk is **GER on today's rules**: it drops the 3 landing gates (prototype seed 2 lands on the L5 water landing without Swim) | `data/certify-condensed.json`, `data/withheld-reach.json`, `runs/ger_*.txt` |
| 5. Python side | `explicit_indirect_conditions` is already **True** for `seedling_playthrough` (AutoWorld default; the template's `False` line is emitted only for `use_auto_indirect_conditions`); the brief's fact is stale. Forcing it False and True gives byte-identical seed 1 output (rules, sphere log, spoiler, `.archipelago`). A GER prototype (coupled, groups down↔up, 50 exits, PIN-CHAIN kept) generates; vanilla items fail 12/12 (FillError), random items 11/12 OK | `runs/flag-*`, `runs/ger_*.txt`, `tools/ger_prototype_patch.py` |
| 6. Verdict | Small rule moves: slices A–E below; fallback 44-exit pool; 5 maintainer questions | below |

## Counts per class

The classifier fits each pool exit's rule over all 25 partners (the 25 cyclic layouts pair every stairsdown with every
stairsup exactly once, in both directions). Its *departure part* is the conjunction that holds for every partner. Each
landing's *landing part* is what the arrival adds on top of that departure part.

| class | count | stairs |
|---|---:|---|
| free (`True` with every partner) | 44 | 22 stairsdown + 22 stairsup |
| pinned (PIN-CHAIN, out of the shuffle) | 2 | `L0:out_stairsdown_256_272` ↔ `L2:out_stairsup_48_16` |
| DEPARTURE | 3 | `L16:out_stairsdown_112_64`, `L98:out_stairsup_112_112`, `L101:out_stairsup_144_96` |
| LANDING | 3 | `L12:out_stairsdown_96_240`, `L17:out_stairsup_32_48`, `L102:out_stairsdown_160_96` |
| MIXED | 0 | — |
| PAIR-dependent | 0 | — |

A LANDING-class exit is `True` once its landing part is removed. The landing part belongs to its vanilla partner, the
stair it lands on. Three stairs give a part to every exit that lands on them:

| landing stair (land(Y)) | part every arrival pays | writer | game reason (as the producer models it) |
|---|---|---|---|
| `L5:out_stairsup_16_16` (AP `level_5__r1c1 -> level_12__r13c6`) | `Progressive Swim` | `playthroughLandingGates` (make-seedling-playthrough-rules.mjs:3850) | the stair lands in water: the landing is lethal / unswimmable without Swim |
| `L16:out_stairsdown_112_64` (AP `level_16__r3c7 -> level_17`) | `L16 flag 0: rope@32,16 cleared` | `playthroughRopeEvents` :3661 via `departuresLandingAt` :522 (layout-aware, already ER-ready) | the rope at 32,16 walls the landing off from the room |
| `L101:out_stairsup_144_96` (AP `level_101__r4c9 -> level_102__r5c9`) | `Or(Ghost Spear, L101 flag 0: lightpole@144,64 cleared)` | `playthroughInRoomPoleEvents` :3120 | the landing sits in a dark pocket shut until the pole is lit (or the Spear crosses) |

The departure-class rules stay with their exit, whatever it is joined to:

| departure stair | departure part | writer | game reason |
|---|---|---|---|
| `L16:out_stairsdown_112_64` | `L16 flag 0: rope@32,16 cleared` | `playthroughRopeEvents` → `doorwaysBesideLanding` :539 (a tile fact about the doorway) | the stair is behind the same rope |
| `L98:out_stairsup_112_112` | `Or(Ghost Spear, Progressive Shield×2, Progressive Sword, Wand)` | atlas exit row from `chargeSealedDoor` :2199 (`buildPlaythroughAtlas` :1853) + the derived-rule table row (`applyDerivedRuleTable`, seedlingDerivedRuleTable.js) | the stair sits behind a sealed door that opens on a kill |
| `L101:out_stairsup_144_96` | `L101 flag 0: lightpole@144,64 cleared` | `playthroughInRoomPoleEvents` :3120 (pole gate) | the stair is inside the dark pocket |

The departure parts of `L16:out_stairsdown_112_64` and `L101:out_stairsup_144_96` imply their own landing parts: the
rope gate and the pole gate guard both directions. So in vanilla those two pairs need no landing gate, while a moved
partner does.

The searches for `necessaryDoorsCharged`, `pocketDoorsCharged`, directional and permissive rows found none on any stair.
Permissive bindings: 0, so `PIN-PERMISSIVE` pins nothing.

## Full stair table (52 pool exits)

Columns: the vanilla partner, the class, the vanilla rule, the departure part [writer], the landing part the vanilla
landing gives [writer], land(this stair) (what every arrival beside this stair pays [writer]), and the number of distinct
rules seen over the partners in the fit. Generated by `tools/render-table.mjs` from `data/stair-table.json`.

| # | stair (departure) | vanilla partner | class | vanilla rule | departure part [writer] | landing part of the vanilla landing [writer] | land(this stair): what every arrival beside it pays [writer] | rules seen in the fit |
|---|---|---|---|---|---|---|---|---|
| 1 | `L0:out_stairsdown_256_272` | `L2:out_stairsup_48_16` | pinned | True | — | — | — | 1 over 1 partner(s) |
| 2 | `L0:out_stairsdown_32_192` | `L13:out_stairsup_64_144` | free | True | — | — | — | 3 over 25 partner(s) |
| 3 | `L2:out_stairsup_48_16` | `L0:out_stairsdown_256_272` | pinned | True | — | — | — | 1 over 1 partner(s) |
| 4 | `L4:out_stairsdown_64_16` | `L5:out_stairsup_80_16` | free | True | — | — | — | 3 over 25 partner(s) |
| 5 | `L5:out_stairsup_16_16` | `L12:out_stairsdown_96_240` | free | True | — | — | Progressive Swim [playthroughLandingGates] | 2 over 25 partner(s) |
| 6 | `L5:out_stairsup_80_16` | `L4:out_stairsdown_64_16` | free | True | — | — | — | 2 over 25 partner(s) |
| 7 | `L6:out_stairsup_224_32` | `L7:out_stairsdown_16_32` | free | True | — | — | — | 2 over 25 partner(s) |
| 8 | `L7:out_stairsdown_16_32` | `L6:out_stairsup_224_32` | free | True | — | — | — | 3 over 25 partner(s) |
| 9 | `L7:out_stairsdown_192_32` | `L8:out_stairsup_144_32` | free | True | — | — | — | 3 over 25 partner(s) |
| 10 | `L8:out_stairsup_144_32` | `L7:out_stairsdown_192_32` | free | True | — | — | — | 2 over 25 partner(s) |
| 11 | `L10:out_stairsup_48_16` | `L11:out_stairsdown_32_80` | free | True | — | — | — | 2 over 25 partner(s) |
| 12 | `L11:out_stairsdown_32_80` | `L10:out_stairsup_48_16` | free | True | — | — | — | 3 over 25 partner(s) |
| 13 | `L12:out_stairsdown_96_240` | `L5:out_stairsup_16_16` | LANDING | Progressive Swim | — | Progressive Swim [playthroughLandingGates] | — | 3 over 25 partner(s) |
| 14 | `L13:out_stairsdown_32_32` | `L14:out_stairsup_176_64` | free | True | — | — | — | 3 over 25 partner(s) |
| 15 | `L13:out_stairsdown_96_32` | `L20:out_stairsup_16_48` | free | True | — | — | — | 3 over 25 partner(s) |
| 16 | `L13:out_stairsup_64_144` | `L0:out_stairsdown_32_192` | free | True | — | — | — | 2 over 25 partner(s) |
| 17 | `L14:out_stairsdown_32_64` | `L15:out_stairsup_32_64` | free | True | — | — | — | 3 over 25 partner(s) |
| 18 | `L14:out_stairsup_176_64` | `L13:out_stairsdown_32_32` | free | True | — | — | — | 2 over 25 partner(s) |
| 19 | `L15:out_stairsdown_144_16` | `L16:out_stairsup_16_64` | free | True | — | — | — | 3 over 25 partner(s) |
| 20 | `L15:out_stairsup_32_64` | `L14:out_stairsdown_32_64` | free | True | — | — | — | 2 over 25 partner(s) |
| 21 | `L16:out_stairsdown_112_64` | `L17:out_stairsup_32_48` | DEPARTURE | L16 flag 0: rope@32,16 cleared | L16 flag 0: rope@32,16 cleared [playthroughRopeEvents] | — | L16 flag 0: rope@32,16 cleared [playthroughRopeEvents] | 3 over 25 partner(s) |
| 22 | `L16:out_stairsup_16_64` | `L15:out_stairsdown_144_16` | free | True | — | — | — | 2 over 25 partner(s) |
| 23 | `L16:out_stairsup_352_80` | `L18:out_stairsdown_16_16` | free | True | — | — | — | 2 over 25 partner(s) |
| 24 | `L17:out_stairsup_32_48` | `L16:out_stairsdown_112_64` | LANDING | L16 flag 0: rope@32,16 cleared | — | L16 flag 0: rope@32,16 cleared [playthroughRopeEvents] | — | 2 over 25 partner(s) |
| 25 | `L18:out_stairsdown_16_16` | `L16:out_stairsup_352_80` | free | True | — | — | — | 3 over 25 partner(s) |
| 26 | `L19:out_stairsup_16_96` | `L20:out_stairsdown_192_48` | free | True | — | — | — | 2 over 25 partner(s) |
| 27 | `L20:out_stairsdown_192_48` | `L19:out_stairsup_16_96` | free | True | — | — | — | 3 over 25 partner(s) |
| 28 | `L20:out_stairsup_16_48` | `L13:out_stairsdown_96_32` | free | True | — | — | — | 2 over 25 partner(s) |
| 29 | `L23:out_stairsup_32_32` | `L24:out_stairsdown_96_96` | free | True | — | — | — | 2 over 25 partner(s) |
| 30 | `L24:out_stairsdown_96_96` | `L23:out_stairsup_32_32` | free | True | — | — | — | 3 over 25 partner(s) |
| 31 | `L29:out_stairsdown_112_32` | `L31:out_stairsup_384_96` | free | True | — | — | — | 3 over 25 partner(s) |
| 32 | `L30:out_stairsdown_192_48` | `L31:out_stairsup_160_384` | free | True | — | — | — | 3 over 25 partner(s) |
| 33 | `L30:out_stairsup_224_160` | `L32:out_stairsdown_72_136` | free | True | — | — | — | 2 over 25 partner(s) |
| 34 | `L31:out_stairsup_160_384` | `L30:out_stairsdown_192_48` | free | True | — | — | — | 2 over 25 partner(s) |
| 35 | `L31:out_stairsup_384_96` | `L29:out_stairsdown_112_32` | free | True | — | — | — | 2 over 25 partner(s) |
| 36 | `L32:out_stairsdown_72_136` | `L30:out_stairsup_224_160` | free | True | — | — | — | 3 over 25 partner(s) |
| 37 | `L37:out_stairsdown_576_144` | `L97:out_stairsup_32_16` | free | True | — | — | — | 3 over 25 partner(s) |
| 38 | `L40:out_stairsdown_320_576` | `L43:out_stairsup_176_464` | free | True | — | — | — | 3 over 25 partner(s) |
| 39 | `L43:out_stairsup_176_464` | `L40:out_stairsdown_320_576` | free | True | — | — | — | 2 over 25 partner(s) |
| 40 | `L51:out_stairsup_176_144` | `L53:out_stairsdown_32_144` | free | True | — | — | — | 2 over 25 partner(s) |
| 41 | `L53:out_stairsdown_32_144` | `L51:out_stairsup_176_144` | free | True | — | — | — | 3 over 25 partner(s) |
| 42 | `L96:out_stairsup_32_32` | `L97:out_stairsdown_32_48` | free | True | — | — | — | 2 over 25 partner(s) |
| 43 | `L97:out_stairsdown_32_48` | `L96:out_stairsup_32_32` | free | True | — | — | — | 3 over 25 partner(s) |
| 44 | `L97:out_stairsup_32_16` | `L37:out_stairsdown_576_144` | free | True | — | — | — | 2 over 25 partner(s) |
| 45 | `L98:out_stairsup_112_112` | `L99:out_stairsdown_112_112` | DEPARTURE | Or(Ghost Spear, Progressive Shield×2, Progressive Sword, Wand) | Or(Ghost Spear, Progressive Shield×2, Progressive Sword, Wand) [buildPlaythroughAtlas (atlas exit row), applyDerivedRuleTable (derived-rule table)] | — | — | 2 over 25 partner(s) |
| 46 | `L99:out_stairsdown_112_112` | `L98:out_stairsup_112_112` | free | True | — | — | — | 3 over 25 partner(s) |
| 47 | `L99:out_stairsup_48_96` | `L100:out_stairsdown_48_96` | free | True | — | — | — | 2 over 25 partner(s) |
| 48 | `L100:out_stairsdown_48_96` | `L99:out_stairsup_48_96` | free | True | — | — | — | 3 over 25 partner(s) |
| 49 | `L101:out_stairsup_144_96` | `L102:out_stairsdown_160_96` | DEPARTURE | L101 flag 0: lightpole@144,64 cleared | L101 flag 0: lightpole@144,64 cleared [playthroughInRoomPoleEvents] | — | Or(Ghost Spear, L101 flag 0: lightpole@144,64 cleared) [playthroughInRoomPoleEvents] | 2 over 25 partner(s) |
| 50 | `L101:out_stairsup_48_96` | `L102:out_stairsdown_64_96` | free | True | — | — | — | 2 over 25 partner(s) |
| 51 | `L102:out_stairsdown_160_96` | `L101:out_stairsup_144_96` | LANDING | Or(Ghost Spear, L101 flag 0: lightpole@144,64 cleared) | — | Or(Ghost Spear, L101 flag 0: lightpole@144,64 cleared) [playthroughInRoomPoleEvents] | — | 3 over 25 partner(s) |
| 52 | `L102:out_stairsdown_64_96` | `L101:out_stairsup_48_96` | free | True | — | — | — | 3 over 25 partner(s) |

The last column explains why a free exit shows "3 over 25". A stairsdown exit sees `True` and the landing parts of its
landing-giving stairsup partners: Swim from L5 16_16 and Or(Spear, pole) from L101 144_96. A stairsup exit sees `True`
and the rope part from L16 112_64. A free exit has no departure part, so every rule it carries is a partner's landing part.

### Old facts re-measured

- "63 cross-level exits had a gate, 20 name an event of the room they land in": that count covers every cross-level exit,
  and most of them are teleporters, edges and pits outside the pool. The classifier puts 229 doorways out of scope (pits 13,
  teleporter doors 23, teleporter edges 191, warps 2), against 52 stairs. Inside the pool, only **6 exits carry any gate**, and 3 of those gates belong to the landing.
- "Producer readers price arrivals from the vanilla departure (`gameLandings(MAP)`, `doorTilesOf`)": whatever they read,
  their output did not move. No internal exit, location rule or region changed in 74 layouts (Q3). The only
  arrival-priced rules that end up on pool exits come from the three writers named above. `departuresLandingAt` is
  already layout-aware (ER E4a).
- "L37 is never reached without the Dark Suit holds only in the shipped layouts": confirmed and sharpened in Q4. Region
  `level_37__r8c36` is reached without the Dark Suit in 24/24 seeds, not only in seeds 2, 3, 5 and 6.
- "`explicit_indirect_conditions = False`": not true of the generated `seedling_playthrough` world (Q5).

## Q2 — check by measurement

**Layouts.** `tools/run-layouts.mjs` (runs A–D in `runs/run-layouts-*.log`) compiled **74 layouts**, 0 failed, and no
producer guard fired:
- 25 cyclic matchings `cyclic-0..24`. Stairsdown *i* lands on stairsup *(i+k) mod 25*; k=0 is vanilla.
- 25 uniform-random matchings `random-1..25`.
- 24 production seeds `seed-1..24`. These run the real `seedlingErState()` pipeline: pool → classify → shuffle → compile.
  For every seed, the census recompile equals the pipeline's rules document (`recompileEqualsPipeline` 24/24). The seeds
  move 44–50 of 50 exits (seed draws 1–15).

**Control.** Every shuffled layout retargets 44–50 pool exits, and 3–6 pool rules differ from vanilla. `cyclic-0`
(vanilla) shows 0/0/0. The per-layout list is under the table in `data/stair-table.md`. A generator that stopped early
would show 0 here.

**Prediction.** The table is fitted on the 25 cyclic layouts, which together cover all 625 down×up pairings in both
directions (1 250 directed). For each of the 49 other layouts (random + seeds), every pool exit's rule was predicted as
`dep(exit) ∧ land(landing stair)` and compared with the producer's rule by truth table
(`derivedRuleRows.compareRules`):

- **2 548 observations, 0 mismatches** (`data/q2-mismatches.json`).
- The fit itself, each of the 1 250 directed pairings decomposed as dep ∧ land: 0 mismatches.

What the held-out check adds: a pool exit's rule depends only on its own pairing, and never on how the other 48 stairs
are joined. The cyclic fit had already seen every pairing once. The held-out layouts see the same pairings inside
different global layouts.

**Coverage.** The held-out layouts saw **1 064 / 1 250** directed pairings, and the 24 production seeds alone saw
706 / 1 250. 33 stairs met a partner of a new class (a different landing part) in the production seeds. **17 never did**:
`L0:out_stairsdown_32_192`, `L102:out_stairsdown_64_96`, `L13:out_stairsup_64_144`, `L14:out_stairsdown_32_64`,
`L14:out_stairsup_176_64`, `L16:out_stairsup_16_64`, `L16:out_stairsup_352_80`, `L31:out_stairsup_160_384`,
`L31:out_stairsup_384_96`, `L32:out_stairsdown_72_136`, `L40:out_stairsdown_320_576`, `L4:out_stairsdown_64_16`,
`L5:out_stairsup_80_16`, `L7:out_stairsdown_16_32`, `L7:out_stairsdown_192_32`, `L97:out_stairsup_32_16`,
`L99:out_stairsup_48_96`. All 17 meet a new partner class in the cyclic fit, so they are covered by construction.

## Q3 — what else moves with the layout?

`extractLayout` (in `tools/censusLib.mjs`) keyed every exit by endpoint and every location and region by name,
over all 74 layouts. Results in `data/q3-variants.json` and `data/layouts-condensed.json`: the non-pool part of each
layout has one hash across all 74.

| thing | varies? | cause | layout-independent form / cost |
|---|---|---|---|
| internal region→region exit rules | **0 vary** | — | — / 0 checks |
| non-pool cross-level exits (teleporters, edges, pits, warps) | **0 vary** | — | — / 0 |
| location rules | **0 vary** | — | — / 0 |
| region partition and region names | **0 vary** (255 regions every time) | — | — / 0 |
| event locations (rope, pole, buttons, talks) | **0 vary** | — | — / 0 |
| pool exit **rules** | 3–6 per layout | the 3 landing parts (Q1) | landing nodes (slice A) / 0 checks |
| pool exit **names** (AP `<from> -> <to>`) | up to 50 per layout (seed 3: 50 renamed) | the name embeds the destination region | doorway-stable names (`L16:out_stairsdown_112_64` style) in ER mode; cosmetic for GER, which pairs `Entrance` objects |
| lethal-landing **report** list (`landingSetProblems`) | 25 distinct lists | follows the Swim landing gate | a report, not a rule |

The answer to "could one layout-independent form replace it, and at what cost in checks?" is that the rules outside the
pool exits are already layout-independent, and making them so costs 0 checks. The one strictness choice concerns L5's
water landing, and it is owned by the landing node; see the back-out note in Q6.

## Q4 — rules that quietly assume the vanilla layout

**Certifier, ER arm, per seed** (`tools/certify-seed.mjs` runs the whole-game maze certifier's ER arm on one seed's shuffled
atlas; `tools/run-certify-seeds.sh`; condensed in `data/certify-condensed.json`):

| seed | moved | problems | accepted | accepted rows | differences from vanilla |
|---|---:|---:|---:|---:|---|
| 0 (vanilla control) | 0 | 7 | 32 | 18 | — |
| 1 | 46 | 7 | 32 | 18 | the L16 rope row renamed with its new target (`level_16__r3c7 → …`) |
| 2 | 48 | 7 | 32 | 18 | L16 row renamed; L82 excuse `Dark Suit` → `Dark Suit \| Ghost Spear` |
| 3 | 50 | **10** | 32 | 18 | L16 row renamed; **+3** (below) |
| 4 | 44 | 7 | 32 | 18 | none (the L16 rope stair is not moved in seed 4) |
| 5 | 48 | 7 | 32 | 18 | L16 row renamed; L82 excuse widened as in seed 2 |
| 6 | 48 | 7 | 32 | 18 | L16 row renamed |
| 7 | 48 | 7 | 32 | 18 | L16 row renamed |
| 8 | 46 | 7 | 32 | 18 | L16 row renamed |

The vanilla control's 7 problems are the standing `derived true, atlas false` rows: L101 pole, L11/L25/L38 chests, the
L16 rope crossing and the L60 lock. All of them predate this slice and appear unchanged in every seed.

**Seed 3's three new problems** come from one pairing. `L37:out_stairsdown_576_144` is joined with
`L101:out_stairsup_144_96`, the pole landing:
- `level_37__r0c18 → level_37__r8c36` holding [Dark Suit, Swim]: derived false, atlas true
- `level_37__r12c6 → level_37__r8c36`: the same
- `level_37__r8c36 → level_101__r4c9` holding []: derived true, atlas false

The maze projection draws in-room pole and talk gates on the door cell of the exit that carries them
(make-seedling-playthrough-maze.mjs ~389–403). After the move, the L37 stair exit carries the L101 pole's landing part, so
the gate is drawn inside **L37**. Walking into the L37 stair cell then costs the pole, which explains the first two rows,
and the AP exit is the producer's dep ∧ land, which explains the third. The AP rules inside L37 are identical to vanilla.
So this is a **certifier artifact**, not a logic error: the projection should draw a moved exit's landing part on the
arrival side (slice D). The landing-node form removes it by construction, because the gate becomes an edge inside L101.

**The certifier's accepted rows** and their excuses ("no AP crossing into R from outside its world admits this
arrival"):
- L39 r25c9/r0c9 by `L39 flag 8`
- L57 by Swim
- the L63 r6c9 pocket by Swim or Ghost Spear
- L82 by Dark Suit

All are re-derived on each seed's shuffled atlas and **still accepted in seeds 1–8**. None of those regions holds a pool
stair. The L63 pocket rows (`level_63__r6c9`, gated by the L63 in-room poles) are the same in every seed; no L65 region
has an accepted row in any seed, and no L63 or L65 region is among the withheld-item footholds below. In seeds 2 and 5, the L82 excuse gets an extra disjunct: `Ghost Spear` now also excuses it, because a
moved stair admits a Spear route there. The result is a wider excuse, not a broken one.

**Where the logic reaches without an item, versus vanilla** (`tools/withheld-reach.mjs`, 24 seeds, `data/withheld-reach.json`):

- **L37 Dark Suit.** `level_37__r8c36` (the area behind L37's pool stair) is reached without the Dark Suit in **24/24**
  seeds. So is the whole L93/L96–L115 cluster (27 regions) behind it, entered by a pool stair from a suitless partner.
  The fact "L37 is never reached without the Dark Suit" is a vanilla-layout fact.
  - In AP, every onward exit of `level_37__r8c36` carries the Dark Suit on its own edge, so the logic grants nothing in
    L37 from a suitless arrival. That half is safe.
  - The L96–L115 cluster is no longer behind the Dark Suit at all in a shuffled layout. That is the point of ER, and every
    rule inside it is unchanged and self-priced.
  - Does a suitless player survive arriving on the L37 landing and step back onto the stair? **UNWITNESSED.** The producer
    and the logic both assume they can. A death there costs a respawn, not a softlock, since the stair back is `True`.
- **L39 flag 8.** 104 regions are newly reached without it, including `level_39__r0c9` through the L40 stairs. The
  accepted L39 rows still pass the certifier because their arrivals are re-checked against the shuffled atlas.
- **Swim.** New footholds without Swim: L96–L108, `level_12__r13c6`, `level_37__r8c36`, `level_51__r3c10`,
  `level_53__r2c2`. No L63 or L65 region is among them.

**Could a shuffled seed be beatable in the logic but not in the game?**
- *With the JavaScript producer's recompile:* not on account of the stairs. Q2 shows the recompile = dep ∧ land for every
  pairing, and the certifier finds no non-artifact problem in seeds 1–8.
- *With the generic randomizer on today's baked rules:* **yes.** GER keeps a landing part on the exit that used to land on
  it, so the 3 landing gates go missing. Prototype seed 2 (`runs/ger_random_items.txt`) paired
  `level_53__r2c2 -> level_51__r3c10` with `level_5__r1c1 -> level_12__r13c6`, the L5 water landing, and that arrival
  carries no Swim. The same happens to the rope and pole landings, which is exactly what slice A fixes.

## Q5 — the Python side (read only; experiments in a scratch worktree)

**What `randomize_entrances` needs** (`entrance_rando.py`):

- `world.explicit_indirect_conditions` must be True (entrance_rando.py:383). For `worlds/seedling_playthrough` it already
  is: `SeedlingPlaythroughWorld` does not override the AutoWorld default (`worlds/AutoWorld.py:322`, `True`). The
  template's `explicit_indirect_conditions: ClassVar[bool] = False` (world_generator/_template_init.py:1084) is emitted
  only inside the `use_auto_indirect_conditions` section. `world_mixin.register_rule_connections`
  (worlds/seedling_playthrough/_ext/world_mixin.py:137, called at :177 and :198) registers the indirect condition for
  every rule that reads a region.
- **Flag experiment.** In a scratch worktree, the class was forced to `explicit_indirect_conditions = False`, and seed 1
  was generated with the flag on and off. The `rules.json`, `sphere_log.jsonl`, Spoiler and `.archipelago` came out
  **byte-identical** (`runs/flag-on-off-sha256.txt`, `runs/flag-gen_*.log`). The world's rules name items and events only,
  with no region-reach conditions, so switching the flag changes nothing. The flag breaks nothing; it only has to stay
  True.
- **Coupled mode preconditions.** Every pool exit departs from the region its reverse lands in (52/52), and the 52 names
  are unique. Regions holding more than one pool stair: `level_0__r7c6` (2), `level_7` (2), `level_13` (3), `level_14`
  (2), `level_97` (2). Coupled GER handles these, because the target entrance carries the exit's name.
- **Calls and groups.** `tools/ger_prototype_patch.py` patches a throwaway world with a `connect_entrances`:
  - It sets `randomization_type = EntranceType.TWO_WAY` on the 50 unpinned exits, with group stairsdown=1 and stairsup=2.
  - It calls `disconnect_entrance_for_randomization` on each of them.
  - It calls `randomize_entrances(self, coupled=True, {1: [2], 2: [1]})` and prints the pairings.
  - The PIN-CHAIN pair stays connected and out of the pool.
  - No `on_connect` is needed.

**GER trials** (`tools/ger_trials.sh`; `runs/ger_*.txt`):

| yaml | seeds | result |
|---|---|---|
| `randomize_items: false` (vanilla items) | 1–12 | **0/12**: FillError (accessibility). GER plans on all-state, so it only checks that the regions are connected, not that the fixed items are reachable |
| `randomize_items: true` | 1–12 | 11/12 OK (seed 1 FillError) |
| control, GER disabled (`CENSUS_GER=0`) | 1 | OK |

Every run placed 50 pairings.

The frontend's `seedling_er` avoids those FillErrors by drawing again (seed draws 1–15) behind its EARLY-SPHERE /
beatability checks. The APWorld would need the same thing: a bounded retry that re-randomizes the entrances on FillError,
or ER allowed only with `randomize_items`.

**One-way stairs and stairs that leave the pool.** All 52 pool doorways are two-way and coupled, and none is one-way.
Out of scope, left connected: pits (12 + 1 chained), teleporter doors (23), teleporter edges (191) and warps (2). They are
not `Entrance`s GER sees, as long as they are not disconnected. The pinned PIN-CHAIN pair keeps the start reachable.
Nothing in the pool needs one-way handling.

## Q6 — verdict and the smallest set of changes

**Small rule moves.** Ordered slices:

1. **A — landing nodes in the producer** (rules; default layout unchanged).
   - *Change:* for each pool stair Y whose arrival writer emits a part, emit a region `Q~land~Y`. The writers are
     `playthroughLandingGates`, `playthroughRopeEvents` via `departuresLandingAt`, and `playthroughInRoomPoleEvents`; the
     node list is derived from them, not a literal list, and comes to 3 stairs today. Y's ER target lands in the node,
     Y's own exit departs from it, `node → Q` costs land(Y), and `Q → node` is free. Strip landing parts from departures.
   - *Proof:*
     - vanilla seed 1 location spheres unchanged, and the certifier vanilla control unchanged (7/32/18);
     - `landing-node-check.mjs`'s property made a test: the static graph rewired equals the recompile on ≥ 74 layouts,
       with the withheld-item sweeps;
     - the mutant without landing parts must be caught.
   - The census tool already measures that property on a model: 74/74 equal, and the mutant caught on 35/74.
2. **B — APWorld entrance shuffle** (`worlds/seedling_playthrough`, generated by world_generator).
   - *Change:* an option, default OFF, behind which `connect_entrances` uses coupled TWO_WAY groups down↔up over the
     derived pool and keeps PIN-CHAIN out.
   - *Proof:* the option off gives byte-identical seed output; the option on generates, and GER's pairings match a
     recompile of the same layout (a dep ∧ land equality check like Q2).
   - Per the standing ruling, this costly improvement comes with a nightly check that keeps it working.
3. **C — fill robustness.**
   - *Change:* a bounded entrance re-randomization on FillError, plus a port of the frontend's EARLY-SPHERE check, or ER
     refused unless items are randomized (maintainer question 2).
   - *Proof:* 12/12 vanilla-items seeds generate.
4. **D — certifier maze projection.**
   - *Change:* a moved exit's in-room pole and talk gate is drawn on the arrival side. This becomes moot after A, which
     makes it an internal edge.
   - *Proof:* seed 3's 3 rows go, and no row appears or disappears in vanilla.
5. **E — play-time layout.**
   - *Change:* slot_data carries the pairings, and the frontend `seedling_er` mode reads AP's layout instead of drawing its
     own. The JavaScript shuffle stays as the test oracle.
   - *Proof:* a GER seed plays through in the browser. That witness is not in this slice.

**Fallback with zero rule changes: leave 3 pairs out of the pool.**
- The pairs: `L12:out_stairsdown_96_240 ↔ L5:out_stairsup_16_16` (Swim), `L16:out_stairsdown_112_64 ↔
  L17:out_stairsup_32_48` (rope), and `L101:out_stairsup_144_96 ↔ L102:out_stairsdown_160_96` (pole).
- That leaves a 44-exit pool (22 + 22) whose rules are all `True` or departure-owned, so it is rewire-safe as baked today.
- Cost: those 3 stairs never shuffle, so three of the more interesting arrivals (water, rope, dark pocket) stay vanilla.
- With slice A they can go back in. A is small and derived, so I recommend A over the cut.

**Back-out note** (the stricter form where they differ). In the landing-node form, Y's own exit departs from the node, so
a player who arrives on the L5 water landing without Swim can still go back up the stair. The producer's recompile models
exactly this, as Q2/A's equality shows. Whether the game lets a swimless player step back from that landing is
**UNWITNESSED**. If it does not, the strict form is `node → Y's exit` costs land(Y) as well. I did not measure that variant; it only
removes the way back out for a player who cannot cross the landing, so it can only make the logic stricter.

### Questions only the maintainer can answer

1. **Landing nodes (slice A) or the 44-exit pool?** *Recommend landing nodes:* 3 derived regions, the full pool, and
   proven equal to the recompile on 74 layouts.
2. **ER with vanilla items: retry loop, or refuse?** GER fails 12/12 seeds there. *Recommend a bounded retry, port of
   EARLY-SPHERE, then a clear option error if it gives up.*
3. **Doorway-stable exit names in ER mode?** The AP names embed the vanilla destination, which misleads the spoiler.
   *Recommend renaming only when the option is on*, so off-mode presets do not churn.
4. **Keep the PIN-CHAIN start pair out of the pool?** *Recommend yes*: it keeps the start reachable; both producer and GER
   already treat it that way.
5. **Should the APWorld's pairing become the source of truth for `seedling_er`** (slice E), with the JavaScript shuffle kept
   as the oracle? *Recommend yes, after B.*

Two game witnesses to schedule (not maintainer questions): a suitless arrival on the L37 landing, and a swimless arrival
on the L5 water landing stepping back onto the stair. Both are UNWITNESSED.

## Evidence index (`CC/docs/cloud-reports/rules-er-rewire-census-evidence/`)

| path | what |
|---|---|
| `tools/censusLib.mjs` | setup (pool, classify, producer), `compileMatching`, `extractLayout`, truth-table helpers |
| `tools/run-layouts.mjs` | compiles cyclic, random and pipeline-seed layouts (`--cyclic= --random= --seeds= --out=`) |
| `tools/analyze.mjs` | fit, classify, Q2 held-out prediction, coverage, Q3 variants |
| `tools/render-table.mjs`, `tools/condense.mjs`, `tools/condense-certify.mjs` | the table, condensed layouts, condensed certifier |
| `tools/certify-seed.mjs`, `tools/run-certify-seeds.sh` | certifier ER arm for one seed (0 = vanilla) |
| `tools/landing-node-check.mjs` | static landing-node graph rewired vs recompile; `--control` mutant |
| `tools/withheld-reach.mjs` | regions newly reached per withheld item or event |
| `tools/ger_prototype_patch.py`, `tools/ger_trials.sh` | GER prototype (throwaway worktree only) and the trial loop |
| `data/stair-table.{json,md}`, `data/q2-mismatches.json`, `data/q3-variants.json` | Q1–Q3 |
| `data/layouts-condensed.json`, `data/pool-names.json` | 74 layouts' pool records; pool AP names |
| `data/certify-condensed.json`, `data/withheld-reach.json`, `data/landing-node-check.json` | Q4 and the slice A property |
| `runs/` | run logs: layouts A–D, withheld reach, landing-node check, flag on/off hashes and logs, GER trials |

Reproduce (repo root, after `bash scripts/cloud/session_bootstrap.sh --seedling`): `node <tools>/run-layouts.mjs
--cyclic=0-24 --random=1-25 --seeds=1-24 --out=.cache/census/layouts`, then `node <tools>/analyze.mjs`. The pool load
takes ~30 s and each layout ~5 s; a pipeline seed takes 60–100 s.
