/**
 * ⛓ SEEDLING SWIM S2 D2 — the atlas door census, pinned to the COMMITTED
 * playthrough atlas and tape roster. A restamped atlas (the analyzer re-run, a
 * sub-region split) or a new water-armed swim tape moves these rows: re-measure
 * with `node scripts/procgen/census-seedling-atlas-doors.mjs` and re-pin by name.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import { censusAtlasDoors, swimWitnesses, ruleLabel, SWIM_ITEM } from './seedlingAtlasDoorCensus.js';
import { ITEM_FOR_TAG } from '../../frontend/modules/seedlingDemo/seedlingAtlasDerivation.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const readJson = (rel) => JSON.parse(readFileSync(ROOT + rel, 'utf8'));
const ATLAS = readJson('frontend/modules/flashPanel/atlases/seedling-playthrough.json');
const TAPE_DIR = 'frontend/modules/seedlingDemo/fixtures/tapes/';
const TAPES = readdirSync(ROOT + TAPE_DIR).filter((f) => f.endsWith('.json') && f !== 'index.json')
    .map((file) => ({ file, tape: readJson(TAPE_DIR + file) }));
const SWIM_TAGS = Object.entries(ITEM_FOR_TAG).filter(([, item]) => item === SWIM_ITEM).map(([tag]) => tag);

describe('census-seedling-atlas-doors — the committed playthrough atlas', () => {
    const { witness, noSwim } = swimWitnesses(TAPES, SWIM_TAGS);
    const c = censusAtlasDoors(ATLAS, { witness, noSwim });

    it('the swim tags are read off ITEM_FOR_TAG, not typed', () => {
        expect(SWIM_TAGS.sort()).toEqual(['conch', 'feather']);
    });

    // ⛓ SWIM T4 D4 — the one-sided locks restamped the atlas (ae833c1e -> 0faa7fee): L12's two-way
    // `Or(Swim, Red Key)` row split into two one-way rows, so +1 internal exit and +1 swim row.
    // ⛓ RULES (A) — restamped again (0faa7fee -> e5d9f89e): +9 return rows through the OPENED
    // one-sided locks (286 -> 295). None of them is a swim row, so 217 holds — but L12's
    // r0c37 -> r0c19 is now Or(Swim, And(Red Key, reached r0c19)), so plain Has(Swim) is 180 -> 179.
    // ⛓ RULES logical-links — restamped (bbddca3d -> aeb590c4): the physics model SEALED the five True_
    // hand rows (L0, L12, L66, L93 x2), and three pockets they alone reached were pruned (L66 r1c2, L93
    // r1c0/r1c13): 189 -> 186 sub-regions, 295 -> 289 internal exits. L93's r1c0 <-> r1c13 Has(Swim) row
    // joined two of those pockets, so swim 217 -> 216, plain Has(Swim) 179 -> 178, and L93 is no swim level.
    // ⛓ RULES burnable-trees — restamped (aeb590c4 -> 0cdaf2c2): the burnable tree claims its 2x2 hitbox, so
    // L12 (r42c29), L37 (r12c6), L40 (r48c54) and L44 (r6c4) split along their trees: 186 -> 190 sub-regions,
    // 289 -> 295 internal exits. Swim 216 -> 218: L12's r0c19 <-> r42c29 Has(Swim) is new (+2) and L12's
    // r0c19 -> r0c37 loses its Swim half (its water way now runs past the tree); plain Has(Swim) 178 -> 179.
    // ⛓ RULES patched-set — restamped (0cdaf2c2 -> 78d22cb4): L110's pit CHAINS (its fall fires L0's
    // stairs mid-descent) and now exits to level_2 (3,2), not level_0. Boundary exits only; every count holds.
    // ⛓ RULES re-closing locks — restamped (78d22cb4 -> b3ac708a): a grouped lock only a plain Button opens is
    // entered only from a side that can work the button this visit, so L15/L16/L28/L39/L41/L71 split at theirs:
    // 52 -> 54 regions with a subgraph, 190 -> 198 sub-regions, 295 -> 304 internal exits. L15's arrival column
    // reaches its button only by swimming: plain Has(Swim) 179 -> 181, swim 218 -> 220.
    // ⛓ RULES footprints — restamped (b3ac708a -> 5af7f784): every footprint is the model's hitbox. TreeLarge's
    // (L94) became its mask's 10x12 bounding box, the model seals the way past it, and the five water pockets behind
    // it (no members) are pruned with their 20 swim rows; L43's BossTotem splits r13c7 off (+1 sub-region, +1 row):
    // 198 -> 195 sub-regions, 304 -> 286 internal exits, swim 220 -> 200 (Has(Swim) 181 -> 166, Has(Swim, 2)
    // 33 -> 28), and L94 is no swim level.
    // ⛓ RULES obstacle-events — restamped (5af7f784 -> ae491163): L0's door to L1 is charged the rock its model
    // pocket opens through (one boundary exit rule); every count holds.
    // ⛓ RULES kill-locks — restamped (ae491163 -> 5c55890f): a decided kill-lock's rule is its room's bodies'
    // (L18/L26/L53/L60 widen to Wand | Dark Shield; L98's stairs under the lock are charged); every count holds.
    it('the regions, the ones with a subgraph, their sub-regions, internal exits and Swim rows (counts pinned in the body)', () => {
        // ⛓ RULES game-truth-gaps — restamped (5c55890f -> db0a4f7f): L57 is lifted from never-enter (⚖ 2026-10-06),
        //   so 113 -> 114 regions (L57 is all water, no subgraph); every other count holds. The landing gates are rules-only.
        // ⛓ R4b (rules-boss-locations) — restamped (db0a4f7f -> db4c2681): L69 is lifted from never-enter (the Lights
        //   kill is a location, ⚖ 2026-10-19 "All 7 bosses"), so 114 -> 115 regions (L69 has no subgraph); the seven
        //   boss locations and the Wand-priced totem crossing move no other count.
        // ⛓ rules-l32-rock-move — restamped (db4c2681 -> 0c2152f7): the delivered set moves L32's Bob-arena rock
        //   (64,128) -> (88,128), and Bob's two locations stand on its tile ([4,8] -> [5,8]); no count moves.
        // ⛓ rules-r4b-followup — restamped (0c2152f7 -> 832cd44f): a pit's landing is read off the pit tile's CENTRE
        //   (`Tile.as:103`; witnessed on p4g), so L70's pit lands on L69 (3,8), not (3,7); no count moves.
        // ⛓ rules-block-path — restamped (832cd44f -> 7660a339): a re-closing lock's entry is priced by the
        // block paths that hold its button (L15/L16/L41), so three analyzer rows gain a rule.
        // ⛓ rules-rope-events — restamped (7660a339 -> 78124631): a rope cut is an event, and L16's rope-silenced
        // arrow lanes charge it, so L16 splits (+3 sub-regions: r1c9, r3c7, r6c8) and its crossings, with L28's lock
        // now entered from r1c18 too, give +6 internal exits; no swim count moves.
        // ⛓ rules-l39 — restamped (78124631 -> 9570dca8): a rope's whole RUN is solid until cut, so L39 splits at its
        // corridor (r25c9, +1 sub-region, +1 internal exit); a Pulser is a static Solid, so the empty pocket each
        // pulser tile made behind its fire block is gone (L38 and L107 2 -> 0 sub-regions, -1 exit each; L40 6 -> 5
        // sub-regions, 9 -> 6 exits): 54 -> 52 with a subgraph, 198 -> 194, 292 -> 288; no swim count moves.
        // ⛓ rules-location-crossing — restamped (9570dca8 -> 80dfce70): L19's Boss Key 0 is charged the Sword (it lies
        // inside the ShieldBoss body) and L113's annotation reads `manual`; no door, sub-region or exit count moves.
        // ⛓ rules-l55-waterfall — restamped (80dfce70 -> 65de70ba): all-water L52 is floored by its entry gate (Swim) and
        // splits into its three pools (+1 with a subgraph, +3 sub-regions r0c7/r2c2/r5c10, +6 internal exits: the three
        // falls True_, the three climbs Has(Progressive Swim, 2)), so swim 201 -> 204, Has(Swim, 2) 28 -> 31, and L52
        // joins the swim levels (21 -> 22, uncertified 16 -> 17).
        // ⛓ rules-l66-l57-probe — restamped (65de70ba -> 756a2066): L66's door into Dungeon 6 is charged the off-grid
        // Yellow-Key lock it stands under (a boundary exit rule); no door, sub-region or internal-exit count moves.
        // ⛓ tile-primitives-pixelmask-l86 — restamped (756a2066 -> d6f8f007): a building's footprint is its Pixelmask, so
        //   L0's house door and L93's door into L98 are their own sub-regions (r6c5, r5c7): 197 -> 199 sub-regions, 294 -> 297
        //   internal exits; L93's door is up its waterfall pool, so r10c7 <-> r5c7 is Has(Swim, 2) / Has(Swim): swim 204 -> 206,
        //   Has(Swim) 165 -> 166, Has(Swim, 2) 31 -> 32, and L93 is a swim level again (22 -> 23). Renames: level_0__r8c0 -> r7c6,
        //   level_12__r42c29 -> r42c28, level_12__r44c19 -> r43c21.
        // ⛓ rules-waterfall-door — restamped (d6f8f007 -> 665fd3dc): L89's door to L91 is charged the Feather (a boundary
        //   exit rule); no door, sub-region or internal-exit count moves.
        // ⛓ rules-collider-mismatch — restamped (665fd3dc -> 203feafc): a pixel-mask WALL seals its mask's opaque tiles,
        //   not its bounding rect, so L47's notch and the open trees' doorways are floor. One rename (level_65__r4c13 ->
        //   r4c11: the doorway tile [11,4] is now the sub-region's first); no door, sub-region or internal-exit count moves.
        // ⛓ rules-l112-owl-rocklock — restamped (203feafc -> 1973beee): L112's rock is priced at the Owl's kill rule
        //   (`SCRIPT_GROUP_OPENERS`), so L112 splits at it into r0c7 (the L113 landing) and r2c2 (the arena): 53 -> 54 with
        //   a subgraph, 199 -> 201 sub-regions, 297 -> 298 internal exits (r0c7 <-> r2c2, Or(Sword, Ghost Spear)). No swim row moves.
        // ⛓ rules-sided-openers — restamped (1973beee -> 07d995bd): the ShieldLock is one-sided (ShieldLock.as:32, a WEST
        //   probe) and latching, so its two-way rows split: L12 r0c19 -> r43c21, L20 r1c4 -> r1c12, L71 r0c6 -> r16c19 plus one
        //   return each (298 -> 301 internal exits). No sub-region or swim row moves.
        // ⛓ rules-certifier-tail — restamped (07d995bd -> ecbd44ee): thirteen doors are charged what every way onto their
        //   tile pays (L3's door to L111 the Swim of the water before it), boundary exit rules only; no door, sub-region or
        //   internal-exit count moves.
        // ⛓ tile-rules-automation-r-a3 — restamped (ecbd44ee -> a05c56ce): the derived-rule table overrides 4 boundary exit
        //   rows; 2 re-spelled, truth-table equal (L34 out_teleporter_128_0 -> Wand, L98 out_stairsup_112_112 child order). No
        //   door, sub-region or internal-exit count moves.
        // ⛓ tile-rules-automation-r-a4 — restamped (a05c56ce -> f60d4a58): ONE internal row re-spells, L20 r1c4 <-> r3c1
        //   Has(Shield) -> Has(L20 flag 4) (lock@32,80 costs its own press). No door, sub-region or internal-exit count moves.
        // ⛓ tile-l89-feather-swim — restamped (f60d4a58 -> 9c051b83): ONE location moves sub-region, L89's Feather r9c6 -> r1c10
        //   and is charged Has(Progressive Swim) (bound to its cheapest way). No door, sub-region or internal-exit count moves.
        // ⛓ rules-l26-rocklock-pocket — restamped (9c051b83 -> eff9e209): an encounter lock one side cannot clear (L18, L26,
        //   L53: the door pocket behind a kill-lock) is a latch from that side, so each two-way internal row splits into the
        //   room's weapon row and the pocket's return (301 -> 304 internal exits). No door, sub-region or swim row moves.
        // ⛓ rules-l60-l71-killlock — restamped (eff9e209 -> b06ae22d): a kill-lock side that reaches its room's bodies only
        //   ACROSS a Solid pays the arms that pass one (the Spear; game-witnessed). L60's L61 pocket return splits off its
        //   two-way row as Or(the lock's event, Ghost Spear) (304 -> 305 internal exits); L71's lock row re-spells in place
        //   (And(Ghost Spear, …), both ways). No door, sub-region or swim row moves.
        // ⛓ tile-rules-automation-r-a5 — restamped (b06ae22d -> e3ae176e): a grouped lock whose only opener is one in-room
        //   press costs it, so L40's wand locks gate: L40 gains r4c4 (out of r0c53) and r26c13 (its body; r23c29 keeps the
        //   t2-button column).
        // ⛓ rules-no-hit-directional — restamped (e3ae176e -> 3a6a7579): L22 and L25 each split in two at their directional
        //   no-hit gate (⚖ the user 2026-11-11, a per-room table for now). No door or swim row moves.
        // ⛓ tile-fire-breaks-rocks — restamped (e3ae176e -> 32298df9): an ordinary rock also breaks to Fire from a side with a
        //   clean flame stance (rules-6's rule), so four two-way internal rows split into one-way pairs (L0 r6c5<->r7c6 and
        //   r11c19<->r7c6, L100 r2c3<->r4c10, L16 r3c7<->r6c8: one side keeps the swing). No door or sub-region moves.
        // ⛓ merged (rules-no-hit-directional + tile-fire-breaks-rocks): 308 -> 316 internal exits (no-hit's 4 + this slice's 4); atlas 88e3788c.
        // ⛓ rules-l99-sided-killlock — restamped (88e3788c -> 2ac275e8): L99's lock@80,96 is cleared only from the lower floor
        //   (the west pocket wakes one lavarunner of three), so its two-way internal row splits. No door or sub-region moves.
        // ⛓ rules-fire-arm-chaser-guard: 317 -> 316 internal exits (L100's rock row is two-way again: the flyer guards its Fire
        // arm, so both halves are the swing's); L73's two rows lose Fire in place. Atlas 2ac275e8 -> 630fbc4c. Swim unmoved.
        // ⛓ rules-nohit-wand-crosscheck: the Wand joins L22 south-to-north's arms (game witness l22-25-21-wand); one internal
        //   row's rule widens, no exit or door moves; atlas 88e3788c -> df2a42ee.
        // ⛓ rules-remerge-wand-nohit: both slices merged (L99 sided kill-lock + L22 Wand); re-recorded from the producers
        //   (2ac275e8 -> 77a4c0ea; one internal row's rule widens, no exit or door moves).
        // ⛓ land/rules-move-fireguard: the Fire guard re-merged onto train 140 (L22 Wand); re-recorded from the producers (77a4c0ea -> 5ca88dfe; 316 internal exits).
        // ⛓ rules-lavatrap-neck: rule T gates L77's and L78's lavatrap discs.
        // ⛓ rules-remerge-lavatrap: rule T re-merged onto main (train 146); re-recorded from the producers (5ca88dfe -> ea1ef5ba).
        // ⛓ rules-k-pursuit-resume: rule K + (b) on the line-cut pull disc; re-recorded from the producers (ea1ef5ba -> b856f0fc).
        // ⛓ rules-l25-wand-arm: L25 west->east's no-hit gate gains the witnessed Wand arm; one internal row's rule widens, no
        //   exit or door moves; re-recorded from the producers (b856f0fc -> 4586de3a).
        // ⛓ rules-k-exempt-fix (re-merged onto 07787a892c, after rules-l25-wand-arm): rule K charges the step off an exempt cell into a leash; re-recorded from the producers (4586de3a -> 176214bd).
        // ⛓ tile-pixel-pull-disc (re-merged onto 89af6d7559, k-exempt): the pixel pull disc + the hybrid passes; re-recorded from the producers (176214bd -> 9a1b10db).
        // ⛓ rules-ap-chest-solid: an AP chest opens only from below (probe S); re-recorded from the producers (b856f0fc -> b156d8a1).
        // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): re-recorded from the producers (9a1b10db -> 41ff82ac).
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): re-recorded from the producers (41ff82ac -> 71fd35e4).
        // ⛓ tile-t-every-trap (⚖ the maintainer 2026-12-05 "Build: gate every trap"): rule T gates L80's and L108's discs; re-recorded from the producers (71fd35e4 -> b22a7784).
        // ⛓ tile-k-arm-prime (⚖ the maintainer 2026-12-06 "Build + witness in parallel"): ARM' drops the Wand on Rule K's 16 two-body
        //   pinch rows; re-recorded from the producers (b22a7784 -> b5341b18).
        // ⛓ tile-k-bprime-main (K-b′ on main: the moving lure's enter gates split L40 r35c20/r51c46 and L98 r3c3): b5341b18 -> b8b02b00, re-recorded from the producers.
        // ⛓ tile-dead-prune (59 dead sub-regions pruned: empty, and they add no path; 8 dead members kept because the maze would project differently without them): b0493f5c -> 69f8ecdd,
        //   re-recorded from the producers.
        // ⛓ tile-weapon-effect (a LavaRunner's cut costs no Wand arm; the leash followed into lava):
        //   69f8ecdd -> 02902c68, re-recorded from the producers.
        // ⛓ tile-base-walls (the LavaChain and BombPusher BASES are walls): 02902c68 -> 90cd68d6, re-recorded from the producers.
        // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): 90cd68d6 -> dde5fd62, re-recorded from the producers.
        // ⛓ the L3 + L37 level tiles (⚖ the maintainer 2026-12-20): dde5fd62 -> 26b2a4a2, re-recorded from the producers.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): 26b2a4a2 -> 570f47e8, re-recorded from the producers.
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 570f47e8 -> ee892e00 — L0's r11c19 re-keys to r11c18 and L12's landing
        //   there is no longer gated by the rock.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): ee892e00 -> 2fdbeddb — L3's west exit is a region of its own (r4c0), free to and
        //   from L111, behind the ghost rock and the water; re-recorded from the producers.
        // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 2fdbeddb -> 1cc982bb — L89's Feather is a sub-region of its own (r6c10).
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): ecd367d9 -> c802a7df — L8 splits at its upper sand trap; rules-l88-drill: -> 4cbde60b.
        // ⛓ rules-l110-fall (⚖ the maintainer 2027-01-02): 4cbde60b -> 471385ec — L110's pit exits to level_0 (16,15), two tiles north of the stairs. Boundary exits only.
        expect(c.atlasId).toBe('seedling-471385ec');
        // ⛓ rules-block-path — swim 200 -> 201: L15 r1c5 -> r1c9 was True_ and is now Or(Sword, Spear, Swim)
        // (the block path's weapon OR the swim round the lock). Bare Has(Swim) 166 -> 165: the return
        // r1c9 -> r1c5 is now Or(Swim, And(weapon, Swim)) — the same condition, unabsorbed by the analyzer.
        // ⛓ rules-l26-rocklock-pocket: 301 -> 304 internal exits (L18/L26/L53's two-way rows split at their latch).
        // ⛓ rules-l60-l71-killlock: 304 -> 305 internal exits (L60's two-way row splits at its latch); swim 206 -> 207 (both
        // halves of that row carry Progressive Swim).
        // ⛓ tile-rules-automation-r-a5: L40 +2 sub-regions (r4c4, r26c13) and 305 -> 308 internal exits: + r0c53 <-> r4c4 (one
        //   two-way row), + r26c13 -> r23c29 (flag 12) and r23c29 -> r26c13 (one-way each); the body's three rows re-key
        //   r23c29 -> r26c13. Swim rows unmoved.
        // ⛓ rules-no-hit-directional: 54 -> 56 regions with a subgraph, 203 -> 207 sub-regions, 308 -> 312 internal exits
        //   (per room, L22 and L25: the priced crossing and its free reverse). Swim rows unmoved.
        // ⛓ tile-fire-breaks-rocks: 308 -> 312 internal exits (four two-way rock rows split into one-way pairs).
        // ⛓ rules-l99-sided-killlock: 316 -> 317 internal exits (L99's lock row splits into the floor's weapon row and the
        //   pocket's latch return). Swim rows unmoved.
        // ⛓ rules-lavatrap-neck: 56 -> 57 regions with a subgraph (L77), 207 -> 216 sub-regions (L77 +3, L78 +6), 316 -> 355
        //   internal exits (rule T's gated discs split both rooms). Swim rows unmoved.
        // ⛓ rules-k-pursuit-resume: 57 -> 60 regions with a subgraph (L72, L74, L75), 216 -> 251 sub-regions, 355 -> 489
        //   internal exits (rule K + (b): the lavarunners' leash cuts; sub-regions/rows L72 +9/+36, L73 +3/+6, L74 +4/+6, L75 +9/+36, L78 +4/+36, L80 +3/+8, L99 +3/+6). Swim rows unmoved.
        // ⛓ rules-k-exempt-fix: the step off an exempt cell into a leash splits the doorways off: 251 -> 259 sub-regions
        // (L72 9->11, L73 5->8, L74 4->5, L75 9->10, L77 3->4), 489 -> 532 internal exits (L72 +19, L73 +8, L74 +4, L75 +9, L77 +3).
        // ⛓ tile-pixel-pull-disc (re-merged onto 89af6d7559, k-exempt): the pixel pull disc absorbs L78 r1c10 (12 -> 11 L78
        //   sub-regions): 259 -> 258 sub-regions, 532 -> 523 internal exits (L78's re-cut). Swim rows unmoved.
        // ⛓ rules-ap-chest-solid: 60 -> 62 regions with a subgraph (L11, L38), 251 -> 254 sub-regions (L11 +2, L38 +2, L25 +1,
        //   L63 -1, L80 -1: a chest cell is a one-sided crossing, never a sub-region), internal exits 489 unmoved, Swim rows 207 -> 208
        //   (L11's way round its chest from above costs the Swim).
        // ⛓ rules-ap-chest-solid, the LATCH: internal exits 489 -> 491 — the far side of L25's and L38's chests re-enters on the
        //   latch (RULES (A) `CanReachRegion` rows, r2c7 -> r7c6 and r0c9 -> r8c9; the compiler swaps each for the chest's event).
        // ⛓ rules-ap-chest-solid: 23 -> 24, L11 (its way round the one-sided chest from L3's side is a swim row).
        // ⛓ rules-ap-chest-solid: Swim 166 -> 167 (L11's way round its chest); K's row 75 -> 73 (L80's two rows into the chest's
        //   one-tile sub-region r8c1, which is a one-sided crossing now; the chest's own price is unmoved, routeWalk).
        // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): the chest's deltas on main's counts: 60 -> 62 with a subgraph, 258 -> 261 sub-regions, 523 -> 525 internal
        //   exits, Swim rows 207 -> 208, Swim levels 23 -> 24.
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 261 -> 260 sub-regions,
        //   525 -> 505 internal exits (sub-regions/rows L61 3/1 -> 5/7, L71 5/5 -> 6/7, L75 10/45 -> 6/17: its four in-arc sub-regions
        //   dissolve). Swim rows unmoved.
        // ⛓ tile-t-every-trap: 260 -> 259 sub-regions, 505 -> 501 internal exits (L80: r8c4 and r13c3 dissolve into the gated
        //   discs, r16c1 -> r17c2; L108: r11c8 splits off r14c8). Swim rows unmoved.
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): 62 -> 63 with a subgraph (L98 splits: r2c4 + r3c3), 259 -> 267 sub-regions
        //   (L40 7 -> 12: + r30c10, r31c8, r35c20, r48c46, r51c46; L54 + r20c6; L98 + 2), 501 -> 524 internal exits, Swim rows
        //   208 -> 218 (all L54: 36 -> 46, r20c6's swim rows to its pool's sub-regions). Swim levels unmoved.
        // ⛓ tile-door-sink (door sinks): 524 -> 522 internal exits — L73 r0c4 <-> r8c2 is gone (its only way ran over a door
        //   tile, now an exit sink; r8c2 is still reached by its other rows). Sub-regions unmoved (stable ids).
        // ⛓ tile-dead-prune (59 dead sub-regions pruned: empty, and they add no path; 8 dead members kept because the maze would project differently without them):
        //   267 -> 208 sub-regions, 522 -> 240 internal exits and 218 -> 64 swim rows, every row gone naming a pruned
        //   sub-region. Regions and the ones with a subgraph hold (a level left with one sub-region keeps its subgraph).
        // ⛓ tile-base-walls (the LavaChain and BombPusher BASES are walls): 208 -> 210 sub-regions (L40 + r8c10, r8c12), 240 -> 238
        //   internal exits (L40 +2, L72 -4). Swim rows unmoved.
        // ⛓ tile-dead-kept-cleanup: 210 -> 202 sub-regions, 238 -> 216 internal exits, 64 -> 45 swim rows, every row gone
        //   naming one of the 8. Regions and the ones with a subgraph hold.
        // ⛓ the L3 + L37 level tiles (⚖ the maintainer 2026-12-20): 216 -> 217 internal exits, L3 r0c4 <-> r8c6 is two one-way rows.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): 202 -> 201 sub-regions and 217 -> 215 internal exits — L16's r3c7 (the stairs in
        //   the arrow lane) is gone with its two rope rows, r1c1 <-> r3c7 and r1c9 <-> r3c7; the stairs stand in r1c1.
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 215 -> 214 internal exits, L0 r7c6 <-> r11c18 is one two-way row.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): 201 -> 202 sub-regions, 214 -> 216 internal exits, L3 r4c0 and its two rows; both cost the Swim,
        //   45 -> 47 swim rows.
        // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 202 -> 203 sub-regions, 216 -> 222 internal exits, 47 -> 53 swim rows — L89's r6c10 (the Feather's
        //   place) and its six rows, a way to and from each of the three others.
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): 203 -> 202 sub-regions, 222 -> 221 internal exits — L94's strip r3c4 is pruned with its one row.
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): 63 -> 64 with a subgraph, 202 -> 204 sub-regions, 221 -> 223 internal exits — L8 splits at its upper
        //   sand trap: south free, north a weapon.
        // ⛓ rules-l88-drill (⚖ the maintainer 2027-01-01): 64 -> 66 with a subgraph, 204 -> 209 sub-regions, 223 -> 226 internal exits — L88 and L91
        //   split at their drills, and L28's top left part in two.
        expect([c.regions, c.regionsWithSubgraph, c.subRegions, c.internalExits, c.swim]).toEqual([115, 66, 209, 226, 53]);
        // ⛓ tile-dead-prune: 24 -> 22, L30 and L45 have no swim row left (every one named a pruned sub-region).
        // ⛓ tile-dead-kept-cleanup: 22 -> 21, L47's one swim row led to its pruned islet.
        // ⛓ rules-l3-west-shift: 21 -> 22, L3 had no swim row inside it before.
        expect(c.swimLevels).toHaveLength(22);
        // ⛓ rules-k-pursuit-resume: the second most common internal rule is now K's lava crossing, the Dark Suit AND the
        //   kill-lock arm (75 rows: a leash cut over lava, mostly L72's and L75's), above Has(Swim, 2) (32, unmoved).
        // ⛓ rules-k-exempt-fix: 75 -> 106 (the new doorway members' rows on L72-L75, L77: the step off an exempt cell into the leash).
        expect(c.byRule.slice(0, 2)).toEqual([
            // ⛓ rules-ap-chest-solid, the LATCH: 167 -> 166, L11's way round its chest is Or(Swim, the latch) now
            // ⛓ tile-k-bprime-lure (measured at the tip): 166 -> 174, L54 r20c6's Swim rows (K-b′ cuts the jellyfish cell off r18c15).
            // ⛓ tile-dead-prune: 174 -> 43 (the rows naming a pruned sub-region go with it).
            // ⛓ tile-dead-kept-cleanup: 43 -> 27.
            // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 27 -> 30, down onto L89's r6c10 (two) and on down from it.
            { rule: 'Has(Progressive Swim)', count: 30 },
            // ⛓ tile-pixel-pull-disc (re-merged onto 89af6d7559, k-exempt): 106 -> 105. -4: L77 r2c0 -> r12c6 (the witnessed
            //   (4,11) sliver reel prices it the suit alone), L78 r0c2 -> r1c10 and r1c10 -> r8c10 (r1c10 absorbed), L80 r8c4 ->
            //   r6c5 (re-cut on the pixel disc); +2: L78 r5c6 <-> r6c9 (the new pull exits' pair).
            // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): 105 -> 103, the chest's -2 (L80's two rows into r8c1) on main's count.
            // ⛓ rules-remerge-axe (rules-axe-arc-build re-merged onto main 88a2e6bd7a): 103 -> 82 (L75's in-arc sub-regions
            //   dissolve: their Dark-Suit-and-arm rows go with them).
            // ⛓ tile-t-every-trap: 82 -> 80, both on L80 (rule T's re-cut: r12c4 -> r14c2 is the Suit alone now, the way it
            //   already cost through r13c3, which the gated disc absorbs).
            // ⛓ tile-k-arm-prime (ARM', ⚖ the maintainer 2026-12-06 "Build + witness in parallel"): 80 -> 71, the 9 And(Suit, arm) rows of
            //   Rule K's 16 two-body pinch rows lose the Wand (L72 r11c6 -> r5c4, L74 r2c11 -> r2c2, L78 r0c2 -> r6c9 / r8c10,
            //   r3c9 / r4c2 / r5c6 / r6c9 -> r8c10, r8c8 -> r6c9); they are And(Suit, Or(Sword, Spear, Shield x2)) now (9 rows).
            // ⛓ tile-door-sink (door sinks): 71 -> 58. +1 L72 r0c11 <-> r6c17 (Dark Suit -> this rule: the door (11,0) is a
            //   sink, so the row is priced from the landing (11,1)); -1 L73 r0c4 <-> r8c2 (gone, its only way ran over a door);
            //   -13 SPELLING ONLY (L73 r2c3/r4c4 <-> r8c2, L75 ×9, L80 r0c2 <-> r6c5 and r14c2 <-> r9c5): the same And with its
            //   children in the other order (the sinks change the crossing search order); each AP row is truth-table EQUAL.
            // ⛓ tile-dead-prune: 58 -> 21 (the rows naming a pruned sub-region go with it).
            // ⛓ tile-weapon-effect: the Wand leaves the arm (a LavaRunner's); 21 -> 24: the 2 pinch rows already
            //   without it (L72 r11c6 -> r5c4, L74 r2c11 -> r2c2) and L74 r1c7 -> r8c18 (the leash followed into lava).
            // ⛓ tile-base-walls: 24 -> 20, L72's four two-way rows past the chain bases (gone, each still composed through others).
            { rule: 'And(Has(Dark Suit), Or(Has(Progressive Sword), Has(Ghost Spear), Has(Progressive Shield, 2)))', count: 20 },
        ]);
        // ⛓ tile-dead-prune: 32 -> 11 (the rows naming a pruned sub-region go with it).
        expect(c.byRule.find((r) => r.rule === 'Has(Progressive Swim, 2)').count).toBe(11); // ⛓ tile-dead-kept-cleanup: 11 -> 8; ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 8 -> 11, up onto L89's r6c10 and up from it (two)
    });

    // ⛓ RULES logical-links: 18 -> 17, L93 has no swim row left (above). ⛓ RULES footprints: 17 -> 16, L94 neither.
    // ⛓ tile-dead-prune: 19 -> 17 uncertified (L30 and L45 have no swim row left).
    it('the witnessed levels are derived from the tapes: 0, 37, 87, 115 — the other 18 are BOT-UNCERTIFIED', () => {
        expect([...c.witnessedLevels].sort((a, b) => a - b)).toEqual([0, 37, 87, 115]); // ⛓ tile-dead-kept-cleanup: L47 has no swim row left to witness
        // ⛓ rules-l55-waterfall: 16 -> 17, L52's pools are swim rows now (uncertified: probe-seedling-l55-waterfall.mjs is a probe, not a tape).
        // ⛓ tile-primitives-pixelmask-l86: 17 -> 18, L93's door climb is a swim row again (witnessed by probe-seedling-l93-door.mjs, a probe).
        // ⛓ rules-ap-chest-solid: 18 -> 19, L11's new swim row (no tape crosses it).
        // ⛓ rules-l3-west-shift: 17 -> 18, L3's rows to its west exit (played on the game: `fidelityL3West.test.js`, no tape of the census's kind).
        expect(c.uncertifiedLevels).toHaveLength(18);
        // (until tile-dead-kept-cleanup this read L47: two witnesses, and two armed-less tapes that only drown there)
        expect(c.swimLevels.find((r) => r.level === 87).witnesses).toEqual(['r5-feather.json']);
        expect(c.swimLevels.find((r) => r.level === 87).noSwimTapes).toEqual(['frontier3-l87-pocket.json']);
    });

    it('ruleLabel spells nested rules in one line', () => {
        expect(ruleLabel({ rule: 'Has', args: { item_name: SWIM_ITEM, count: 2 } })).toBe('Has(Progressive Swim, 2)');
        expect(ruleLabel(null)).toBe('(none)');
    });
});
