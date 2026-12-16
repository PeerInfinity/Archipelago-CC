/**
 * ⛓⛓ tile-k-arm-prime — ARM', RULE K's PINCH TERM (`seedlingChaserPursuitGuard.js` § ARM'; the producer's
 * `applyChaserPinch`). ⚖ the maintainer 2026-12-06: "Build + witness in parallel (Recommended)".
 *
 * Unit rows on the pure half (each with a mutant that reds it), then the delivered set through the producer: exactly the 16
 * rows the report slices rules-k-wand-rows-witness / rules-k-arms-witness priced as C2 (≥ 2 LavaRunners reach the lane
 * within `hitsTimerMax`) are pinches, among the 165 that carry K's arm. Since tile-weapon-effect K stamps a LavaRunner's arm
 * without the Wand, so every one of the 165 lacks it, pinch or not.
 */
import { describe, expect, it } from 'vitest';

import {
    ARM_DELIVERY, PINCH_LANE_RADIUS, PINCH_WINDOW, STAND_UNSAFE_TILES, laneOf, pinchArmOf, pinchLimited, pinchOfLane,
} from './seedlingChaserPursuitGuard.js';
import { KILL_ARM_CONDITION, KILL_ARM_ITEMS } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { ENEMY_DAMAGE_DEFAULTS } from '../../frontend/modules/seedlingDemo/enemyDamage.js';
import { WAND_WINDOW } from '../../frontend/modules/seedlingDemo/wandVerb.js';
import DSTAR_EXPECTED from './seedling-rule-k-dstar-on-expected.json' with { type: 'json' };

describe('ARM\' — the arm table and the pinch arm', () => {
    it('classifies every kill-arm flag, and only the Wand is pinch-limited (single target, delayed)', () => {
        expect(Object.keys(ARM_DELIVERY).sort()).toEqual(Object.keys(KILL_ARM_ITEMS).sort());
        expect(Object.entries(ARM_DELIVERY).filter(([, d]) => pinchLimited(d)).map(([f]) => f)).toEqual(['hasWand', 'hasFireWand']);
        expect(ARM_DELIVERY.hasWand.delay).toBe(WAND_WINDOW.fireTick);
        expect(WAND_WINDOW.fireTick).toBe(7);
        // mutant: a delay of 0 (the shot taken as instant) makes the Wand a contact arm
        expect(pinchLimited({ ...ARM_DELIVERY.hasWand, delay: 0 })).toBe(false);
        // mutant: a multi-body shot (`'all'`) makes it one too
        expect(pinchLimited({ ...ARM_DELIVERY.hasWand, bodies: 'all' })).toBe(false);
    });
    it('the window is Enemy.hitsTimerMax (30)', () => {
        expect(PINCH_WINDOW).toBe(ENEMY_DAMAGE_DEFAULTS.hitsTimerMax);
        expect(PINCH_WINDOW).toBe(30);
    });
    it('pinchArmOf drops the Wand and keeps the other three; refuses an unclassified flag and an emptied arm', () => {
        expect(pinchArmOf({ any: [...KILL_ARM_CONDITION.any, { flag: 'hasWand' }] })).toEqual({ any: [{ flag: 'hasSword' }, { flag: 'hasSpear' }, { flag: 'hasDarkShield' }] });
        expect(() => pinchArmOf({ any: [{ flag: 'hasSword' }, { flag: 'hasBoots' }] })).toThrow(/no ARM_DELIVERY row/);
        expect(() => pinchArmOf({ flag: 'hasWand' })).toThrow(/no disjunct left/);
        expect(pinchArmOf({ any: [{ flag: 'hasSword' }, { flag: 'hasSpear' }] })).toEqual({ any: [{ flag: 'hasSword' }, { flag: 'hasSpear' }] });
    });
});

describe('ARM\' — the lane and NotC2', () => {
    const crossing = [[5, 5], [6, 5]];
    const around = [[3, 5], [4, 5], [7, 5], [8, 5], [9, 5], [5, 2], [5, 8]];
    const unsafe = new Set(['8,5']);
    const standable = (x, y) => !unsafe.has(`${x},${y}`);
    it('the lane is the crossing plus its sub-regions\' standable tiles within the radius', () => {
        const lane = laneOf(crossing, around, standable).map((t) => t.join(','));
        expect(PINCH_LANE_RADIUS).toBe(2);
        expect(lane).toEqual(['5,5', '6,5', '3,5', '4,5', '7,5']); // 9,5 is 3 away; 8,5 unsafe; 5,2 / 5,8 are 3 away
        // mutant: radius 3 widens it
        expect(laneOf(crossing, around, standable, { radius: 3 }).length).toBeGreaterThan(lane.length);
        expect(STAND_UNSAFE_TILES).toContain(17);
    });
    const reach = { '5,5': { body: 'a', tick: 11 }, '7,5': { body: 'b', tick: 30 }, '3,5': { body: 'a', tick: 2 }, '4,5': { body: 'b', tick: 31 } };
    const reachOf = ([x, y]) => reach[`${x},${y}`] ?? null;
    it('two distinct bodies inside the window are a pinch; one body twice is not; a reach at window+1 does not count', () => {
        const lane = laneOf(crossing, around, standable);
        expect(pinchOfLane(lane, reachOf).pinch).toBe(true); // a@11, b@30
        expect(pinchOfLane(lane.filter(([x]) => x !== 7), reachOf).pinch).toBe(false); // a twice, b only at 31
        // mutant: the window one tick short drops b@30
        expect(pinchOfLane(lane, reachOf, { window: 29 }).pinch).toBe(false);
    });
});

// ONE producer build for ARM' and D* (the D* rows need the term ON: SEEDLING_RULE_K_DSTAR=on, the nightly check's build).
const built = import('./make-seedling-playthrough-rules.mjs').then((P) => ({ P, doc: P.buildPlaythroughAtlas() }));

describe('ARM\' on the delivered set (the producer)', async () => {
    const { P, doc } = await built;
    const rows = P.playthroughChaserPinch;
    const pinch = rows.filter((r) => r.pinch).map((r) => `${r.region.split('__')[0]} ${r.pair}`).sort();
    // ⛓ tile-door-sink 165 -> 164: door sinks drop L73 r0c4 -> r8c2 (the GONE pair) and r0c4 -> r4c4 (now Sword|Spear, no arm
    // term), and L72 r0c11 -> r6c17 now carries the arm (Dark Suit AND a weapon, STRICTER than Dark Suit alone). No pinch moves.
    // ⛓ tile-weapon-effect 164 -> 165: L74 r1c7 -> r8c18 now carries the arm (the leash follows the body into lava). The arm is
    // matched as K stamped it (a LavaRunner's has no Wand), so a pinch row has nothing left to lose; the 16 verdicts stand.
    // ⛓ tile-base-walls 165 -> 134, all L72: the rows are counted BEFORE the dead prune, and with the chain bases walled the pockets
    // between them (r9c10, r9c12, r9c14, r10c8) are gone (-34 rows, +3 to the one pocket left, r9c15). The 16 pinches stand.
    it('prices the 134 rows that carry K\'s arm; the 16 C2 rows the witnesses priced are the pinches', () => {
        expect(rows.length).toBe(134);
        expect(pinch).toEqual([
            'level_72 r11c6->r5c4', 'level_74 r2c11->r2c2', 'level_77 r15c6->r18c6',
            'level_78 r0c2->r6c9', 'level_78 r0c2->r8c10', 'level_78 r3c9->r8c10', 'level_78 r3c9->r8c8', 'level_78 r4c2->r8c10',
            'level_78 r5c12->r8c8', 'level_78 r5c6->r8c10', 'level_78 r5c6->r8c8', 'level_78 r6c11->r8c8', 'level_78 r6c9->r8c10',
            'level_78 r6c9->r8c8', 'level_78 r8c10->r8c8', 'level_78 r8c8->r6c9',
        ]);
    });
    it('L74 r2c11 -> r8c18 (the single-body exposure row) is NOT a pinch: it keeps the arm, less the Wand', () => {
        const r = rows.find((x) => x.region.startsWith('level_74') && x.pair === 'r2c11->r8c18');
        expect(r?.pinch).toBe(false);
    });
    it('no row that carries K\'s arm names the Wand', () => {
        // the rows still in the atlas (the dead prune removed some after the pinch pass): all LavaRunner levels
        const left = rows.map((x) => [x, doc.regions.find((g) => g.region_id === x.region)?.subgraph.internal_exits
            .find((e) => `${e.from}->${e.to}` === x.pair)]).filter(([, e]) => e);
        expect(left.length).toBeGreaterThan(0);
        expect(left.filter(([, e]) => /"Wand"/.test(JSON.stringify(e.access_rule))).map(([x]) => `${x.region} ${x.pair}`)).toEqual([]);
    });
    it('a narrowed row keeps the other three arms and loses only the Wand', () => {
        const ex = doc.regions.find((g) => g.region_id === 'level_77').subgraph.internal_exits.find((e) => e.from === 'r15c6' && e.to === 'r18c6');
        const names = JSON.stringify(ex.access_rule);
        expect(names).not.toMatch(/"Wand"/);
        for (const n of ['Progressive Sword', 'Ghost Spear', 'Progressive Shield']) expect(names).toContain(n);
    });
});

/**
 * ⛓⛓ tile-k-dstar-loosen — the no-weapon term NotC2 ∧ D* ≥ θ on the delivered set (⚖ the maintainer 2026-12-07 "A: clock-robust,
 * 18 rows"): exactly these 18 rows drop K's arm, every one bidirectional; L74 r2c11 → r8c18 (GAME NO) stays strict; the
 * three rows that need timing around a LavaChain fail at some clock phase. The pure rows are in `seedlingChaserDStar.test.js`.
 * ⛓ tile-dead-prune: 11 of the 18 (and one LavaChain row) lost an endpoint to the dead prune; 7 remain, read off the probe's list.
 * ⛓ tile-k-dstar-flag: OFF by default (⚖ the maintainer 2026-12-08 "Flag, off; nightly check on"), so these rows run only with
 * `SEEDLING_RULE_K_DSTAR=on` (the nightly `probe-rule-k-dstar-on.mjs`); OFF, the build records no D* row at all.
 */
describe('D* is OFF by default: the build walks nothing and records no row', async () => {
    const { P } = await built;
    it.runIf(process.env.SEEDLING_RULE_K_DSTAR !== 'on')('no D* row is recorded (no naked walk ran)', () => {
        expect(P.ruleKDStarOn()).toBe(false);
        expect(P.playthroughChaserDStar).toEqual([]);
    });
});
describe.runIf(process.env.SEEDLING_RULE_K_DSTAR === 'on')('D* on the delivered set (the producer, flag ON only)', async () => {
    const { P, doc } = await built;
    const rows = P.playthroughChaserDStar;
    const key = (r) => `${r.region} ${r.pair}`;
    // ⛓ tile-dead-prune: the loosened rows are the probe's hand-kept list (seedling-rule-k-dstar-on-expected.json), 18 → 7;
    // the other 11 lost an endpoint to the dead prune (its `prunedRows`), so the build records no D* row for them
    const LOOSE = [...DSTAR_EXPECTED.rows].sort();
    const PRUNED = DSTAR_EXPECTED.prunedRows;
    it('loosens exactly the listed rows, all bidirectional, each at θ = 25 over its level\'s clock phases', () => {
        const lo = rows.filter((r) => r.loosen);
        expect([...new Set(lo.map(key))].sort()).toEqual(LOOSE);
        expect(rows.filter((r) => PRUNED.includes(key(r))).map(key)).toEqual([]);
        for (const r of lo) {
            expect(r.bidirectional).toBe(true);
            expect(r.theta).toBe(25);
            expect(r.dstar).toBeGreaterThanOrEqual(25);
        }
        // the chain levels are swept over a full LavaChain period; the chain-free ones take one phase
        const phases = Object.fromEntries(lo.map((r) => [r.region, r.clocks]));
        expect(phases).toEqual({ level_72: 90, level_73: 1, level_74: 1, level_75: 90 });
    });
    it('a loosened row\'s rule has no arm left; L74 r2c11 -> r8c18 (GAME NO) keeps it', () => {
        const exits = (lv) => doc.regions.find((g) => g.region_id === lv).subgraph.internal_exits;
        const armless = exits('level_73').find((e) => e.from === 'r4c4' && e.to === 'r5c7');
        expect(JSON.stringify(armless.access_rule ?? null)).not.toMatch(/Ghost Spear/);
        const strict = exits('level_74').find((e) => e.from === 'r2c11' && e.to === 'r8c18');
        expect(JSON.stringify(strict.access_rule)).toMatch(/Ghost Spear/);
        expect(rows.find((r) => key(r) === 'level_74 r2c11->r8c18')?.loosen).toBe(false);
    });
    it('the walk holds the suit only where the row still asks for it once the arm is dropped', () => {
        // Or(Dark Suit, ARM): the suit is the arm's alternative, so the armless rule is True and the walk is naked
        expect(rows.find((r) => key(r) === 'level_72 r2c10->r5c4').suit).toBe(false);
        // And(Dark Suit, ARM): the armless rule is the suit, so the walk wears it
        expect(rows.find((r) => key(r) === 'level_72 r11c11->r5c4').suit).toBe(true);
    });
    it('tile-base-walls: no suit row is loosened, whatever its walk scored (the guard), and none is swept', () => {
        const suited = rows.filter((r) => r.suit);
        expect(suited.length).toBeGreaterThan(0);
        for (const r of suited) expect([key(r), r.loosen, r.suitKept, r.failPhase]).toEqual([key(r), false, true, null]);
        // the row the guard holds: with the bases walled its weaponless walk in the suit is clean at the base phase
        const held = rows.find((r) => key(r) === 'level_72 r11c11->r5c4');
        expect(held.dstar).toBeGreaterThanOrEqual(25);
    });
    it('the rows that need timing around a LavaChain pass the base phase and fail a later one', () => {
        // tile-dead-prune: the third, level_75 r0c4 -> r2c5, went with the pruned r2c5
        expect(rows.find((x) => key(x) === 'level_75 r0c4->r2c5')).toBeUndefined();
        // tile-base-walls: L72 r11c11 -> r5c4 is a suit row, held by the guard and never swept; r11c11 -> r11c6 walks naked
        for (const k of ['level_72 r11c11->r11c6', 'level_72 r11c11->r6c17']) {
            const r = rows.find((x) => key(x) === k);
            expect(r.dstar).toBeGreaterThanOrEqual(25);
            expect(r.loosen).toBe(false);
            expect(r.failPhase).toBeGreaterThan(r.clocks > 1 ? 4800 : Infinity);
        }
    });
});

