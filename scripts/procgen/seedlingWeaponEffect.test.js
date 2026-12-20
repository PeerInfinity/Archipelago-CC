/**
 * tile-weapon-effect: the weapon-effect table is applied ONLY WHERE A GAME WITNESS AGREES (⚖ the maintainer 2026-12-12
 * "Keep 4 rules; fix table later"). The LavaRunner loses the Wand (L72, GAME NO); the Puncher and the Jellyfish keep the full
 * arm, since the game passes the rows the table would have narrowed (history repo,
 * `CC/docs/cloud-reports/cloud-report-rules-enemy-weapon-witness.md`). Each pin has the mutant that reds it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
    ARM_EFFECT, WITNESSED, WITNESS_COUNTEREXAMPLES, clearsClass, effectiveArmOf, weaponArmOf, weaponEffect,
} from './seedlingWeaponEffect.js';
import { killArmOf } from './seedlingChaserPursuitGuard.js';
import { KILL_ARM_CONDITION, KILL_ARM_ITEMS } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';

const ATLAS = JSON.parse(readFileSync(new URL('../../frontend/modules/flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const flagsOf = (arm) => (arm.any ?? [arm]).map((f) => f.flag).sort();
const FLAGS = Object.keys(KILL_ARM_ITEMS);
/** The counterexample rows whose weapon an arm source takes away (empty = every one kept). */
const lost = (armOf) => WITNESS_COUNTEREXAMPLES.filter((c) => !flagsOf(armOf(c.body.split('@')[0]).arm).includes(c.flag))
    .map((c) => `L${c.level} ${c.pair} ${c.body} ${c.flag}`);
/** MUTANT: the table applied to a class with no witness behind it (its own verdicts taken as the game's). */
const widened = (...tags) => ({ ...WITNESSED, ...Object.fromEntries(tags.map((t) => [t,
    { verdicts: Object.fromEntries(FLAGS.map((f) => [f, clearsClass(f, t)])) }])) });

describe('the table agrees with the game on the LavaRunner', () => {
    it('L72: the Sword, the Ghost Spear and Shield x2 clear it, the Wand does NOT', () => {
        expect(Object.keys(ARM_EFFECT).sort()).toEqual([...FLAGS].sort());
        expect(Object.fromEntries(FLAGS.map((f) => [f, clearsClass(f, 'lavarunner')]))).toEqual(WITNESSED.lavarunner.verdicts);
        expect(clearsClass('hasWand', 'lavarunner')).toBe(false);
        expect(weaponEffect('hasWand', 'lavarunner')).toMatchObject({ onBody: false, why: 'none' });
    });
    it('its arm loses the Wand and nothing else', () => {
        const { arm, src } = weaponArmOf(killArmOf)('lavarunner');
        expect(flagsOf(arm)).toEqual(flagsOf(KILL_ARM_CONDITION).filter((f) => f !== 'hasWand'));
        expect(src).toMatch(/hasWand/);
    });
    it('refuses a table that disagrees with the witness, a flag nobody witnessed, and an emptied arm; passes free and refuse on', () => {
        expect(() => effectiveArmOf(KILL_ARM_CONDITION, 'lavarunner', { clears: () => true })).toThrow(/disagree on lavarunner x hasWand/);
        expect(() => effectiveArmOf({ flag: 'hasBoots' }, 'lavarunner')).toThrow(/no game witness for lavarunner x hasBoots/);
        expect(() => effectiveArmOf({ flag: 'hasWand' }, 'lavarunner')).toThrow(/no arm clears lavarunner/);
        expect(weaponArmOf(killArmOf)('grenade')).toEqual({ free: true });
        expect(weaponArmOf(killArmOf)('iceturret').refuse).toMatch(/corpse/);
    });
});

describe('the weapon table applies only where a game witness agrees', () => {
    it('only the LavaRunner is witnessed; every other class keeps its base arm, the same object', () => {
        expect(Object.keys(WITNESSED)).toEqual(['lavarunner']);
        for (const tag of ['puncher', 'jellyfish', 'bob', 'bobsoldier']) {
            expect(weaponArmOf(killArmOf)(tag).arm, tag).toBe(killArmOf(tag).arm);
        }
    });
    it('the witness\'s counterexamples (L40 Puncher x Ghost Spear, x Wand; Jellyfish x Wand on L54 twice and L98) keep their weapon', () => {
        // the table alone says NO on every one, and the game says YES: the reason it is not applied there
        for (const c of WITNESS_COUNTEREXAMPLES) expect(clearsClass(c.flag, c.body.split('@')[0]), `${c.body} ${c.flag}`).toBe(false);
        expect(lost(weaponArmOf(killArmOf))).toEqual([]);
        // MUTANT: the table applied to the Puncher, then to the Jellyfish, takes exactly their rows' weapons
        const mutant = (...tags) => lost(weaponArmOf(killArmOf, { witnessed: widened(...tags) }));
        expect(mutant('puncher')).toEqual(['L40 r31c8->r35c20 puncher@128,624 hasSpear', 'L40 r31c8->r35c20 puncher@128,624 hasWand']);
        expect(mutant('jellyfish')).toEqual(['L54 r20c6->r18c15 jellyfish@136,360 hasWand', 'L54 r20c6->r27c8 jellyfish@136,360 hasWand',
            'L98 r2c4->r3c3 jellyfish@56,48 hasWand']);
    });
    // tile-dead-prune removed L54 r20c6 and tile-dead-kept-cleanup L98 r2c4, so L54's two rows and L98's one left the atlas;
    // their charge is held on the K-b′ record (seedlingChaserPursuitGuard.test.js), and a row may be missing here only for a
    // pruned endpoint.
    it('the delivered rows hold it: L40 still names the weapon, and the LavaRunner crossing on L72 does not name the Wand', () => {
        const ITEM = { hasSpear: '"Ghost Spear"', hasWand: '"Wand"' };
        const graph = (level) => ATLAS.regions.find((r) => r.region_id === `level_${level}`).subgraph;
        const rule = (level, pair) => {
            const e = graph(level).internal_exits.find((x) => `${x.from}->${x.to}` === pair);
            return e ? JSON.stringify(e.access_rule) : null;
        };
        const missing = WITNESS_COUNTEREXAMPLES.filter((c) => rule(c.level, c.pair) === null);
        for (const c of missing) expect(c.pair.split('->').every((x) => graph(c.level).sub_regions.includes(x)), c.pair).toBe(false);
        expect(WITNESS_COUNTEREXAMPLES.filter((c) => !missing.includes(c)).map((c) => `L${c.level} ${c.flag}`)).toEqual(['L40 hasSpear', 'L40 hasWand']);
        for (const c of WITNESS_COUNTEREXAMPLES) if (!missing.includes(c)) expect(rule(c.level, c.pair), `L${c.level} ${c.pair}`).toContain(ITEM[c.flag]);
        const l72 = rule(72, 'r0c11->r6c17'); // the witnessed crossing: GAME NO for the Wand
        expect(l72).toContain(ITEM.hasSpear);
        expect(l72).not.toContain(ITEM.hasWand);
    });
});
