/**
 * tile-weapon-effect: the weapon-effect table is applied ONLY WHERE A GAME WITNESS AGREES (⚖ the maintainer 2026-12-12
 * "Keep 4 rules; fix table later"). The LavaRunner loses the Wand (L72, GAME NO); the Puncher and the Jellyfish keep the full
 * arm, since the game passes the rows the old table would have narrowed (history repo,
 * `CC/docs/cloud-reports/cloud-report-rules-enemy-weapon-witness.md`). rules-weapon-table corrected the formula (per-class
 * knockback, the farthest landing, the hit-by-hit cadence, a punch class judged by its attack); the corrected table agrees
 * with the game on every witnessed row but the Puncher with the Wand, where it is STRICTER. Each pin has the mutant that
 * reds it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
    ARM_EFFECT, STRICTER_THAN_GAME, WITNESSED, WITNESS_COUNTEREXAMPLES, clearsClass, effectiveArmOf, landingBand, weaponArmOf,
    weaponEffect,
} from './seedlingWeaponEffect.js';
import { CHASERS, chaserKnocksBack } from '../../frontend/modules/seedlingDemo/chasers.js';
import { ENEMY_CLASSES } from '../../frontend/modules/seedlingDemo/combat.js';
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
        // the game says YES on every one; the corrected table agrees on all but the Puncher with the Wand (STRICTER_THAN_GAME)
        for (const c of WITNESS_COUNTEREXAMPLES) expect(clearsClass(c.flag, c.body.split('@')[0]), `${c.body} ${c.flag}`).toBe(c.table);
        expect(WITNESS_COUNTEREXAMPLES.filter((c) => !c.table).map((c) => `${c.body.split('@')[0]} ${c.flag}`))
            .toEqual(STRICTER_THAN_GAME.map((s) => `${s.tag} ${s.flag}`));
        expect(lost(weaponArmOf(killArmOf))).toEqual([]);
        // MUTANT: the table applied to the Puncher takes the Wand alone; applied to the Jellyfish, nothing
        const mutant = (...tags) => lost(weaponArmOf(killArmOf, { witnessed: widened(...tags) }));
        expect(mutant('puncher')).toEqual(['L40 r31c8->r35c20 puncher@128,624 hasWand']);
        expect(mutant('jellyfish')).toEqual([]);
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

// rules-weapon-table: each corrected term, and the mutant that restores the old one.
describe('the corrected formula: per-class knockback, the farthest landing, the cadence, a punch judged by its attack', () => {
    const TAGS = Object.keys(CHASERS);
    /** The verdicts for a (flag, tag) list under the formula's mutant `terms`. */
    const verdicts = (pairs, terms) => Object.fromEntries(pairs.map(([f, t]) => [`${t} ${f}`, weaponEffect(f, t, { terms }).clears]));
    const NEAREST = (f, t) => { const n = landingBand(f, t).near; return { near: n, far: n === null ? null : n + 1 }; };
    const MOVED = [['hasSpear', 'puncher'], ['hasWand', 'jellyfish']];

    it('the target verdicts: the LavaRunner row is the witness, the Puncher x Ghost Spear and the Jellyfish x Wand clear, the Puncher x Wand does not', () => {
        expect(Object.fromEntries(FLAGS.map((f) => [f, clearsClass(f, 'lavarunner')]))).toEqual(WITNESSED.lavarunner.verdicts);
        expect(verdicts(MOVED, {})).toEqual({ 'puncher hasSpear': true, 'jellyfish hasWand': true });
        expect(clearsClass('hasWand', 'puncher')).toBe(false);
        expect(STRICTER_THAN_GAME.map((s) => `${s.tag} ${s.flag}`)).toEqual(['puncher hasWand']);
    });
    it('no term is a class special case: every transcribed chaser with a kill count gets a verdict for every arm', () => {
        for (const t of TAGS) for (const f of FLAGS) expect(typeof weaponEffect(f, t).clears, `${t} ${f}`).toBe('boolean');
        expect(TAGS.every((t) => ENEMY_CLASSES[t].kill.hits > 0)).toBe(true);
    });
    it('KNOCKBACK only where the class takes it; MUTANT knockback for every class changes the Puncher\'s terms', () => {
        for (const t of TAGS) expect(weaponEffect('hasSword', t).knocksBack, t).toBe(chaserKnocksBack(t));
        expect(chaserKnocksBack('puncher')).toBe(false);
        // the Puncher with the Sword clears on-body ONLY: a standing cadence is punched (no shove keeps it off)
        const sword = weaponEffect('hasSword', 'puncher');
        expect(sword.why).toBe('on-body');
        expect(sword.cadence.walk.at).toMatch(/^punch /);
        const knocked = weaponEffect('hasSword', 'puncher', { terms: { knocksBack: () => true } });
        expect(knocked.why).not.toBe('on-body'); // MUTANT: the shove keeps the body off and the cadence clears too
        // and the Wand's cadence gains a landing it cannot have
        const wand = (terms) => weaponEffect('hasWand', 'puncher', { terms }).cadence.walk.landings.length;
        expect(wand({ knocksBack: () => true })).toBeGreaterThan(wand({}));
    });
    it('THE FARTHEST LANDING: the first landing is at the band\'s far edge (the Wand\'s past its spawn); MUTANT the nearest landing loses both moved rows', () => {
        for (const t of TAGS) {
            for (const f of FLAGS) {
                const { band, cadence } = weaponEffect(f, t);
                if (band.near === null) continue;
                expect(band.far, `${t} ${f}`).toBeGreaterThanOrEqual(band.near);
                const first = cadence.walk.landings[0];
                if (first) expect(Number(first.split('@')[1]), `${t} ${f}`).toBe(band.far);
            }
        }
        // the shot's travel carries the Wand past every melee arm
        for (const t of TAGS) if (landingBand('hasWand', t).far !== null) expect(landingBand('hasWand', t).far).toBeGreaterThan(landingBand('hasSpear', t).far);
        expect(verdicts(MOVED, { band: NEAREST })).toEqual({ 'puncher hasSpear': false, 'jellyfish hasWand': false });
    });
    it('THE CADENCE: every delivery lands, one per i-frame window; MUTANT one closing time flips the LavaRunner x Wand to YES', () => {
        for (const t of TAGS) {
            for (const f of FLAGS) {
                const r = weaponEffect(f, t);
                for (const c of Object.values(r.cadence)) {
                    if (c.clears) expect(c.landings.length, `${t} ${f}`).toBe(r.deliveries);
                    const ticks = c.landings.map((l) => Number(l.slice(1).split('@')[0]));
                    for (let i = 1; i < ticks.length; i += 1) expect(ticks[i] - ticks[i - 1], `${t} ${f}`).toBeGreaterThanOrEqual(r.iframes);
                }
            }
        }
        // the LavaRunner outwalks the Wand's knockback: on dry land it closes after two of its four deliveries
        const lr = weaponEffect('hasWand', 'lavarunner');
        expect(lr.deliveries).toBeGreaterThan(lr.cadence.walk.landings.length);
        expect(weaponEffect('hasWand', 'lavarunner', { terms: { deliveries: 1 } }).clears).toBe(true);
        expect(() => effectiveArmOf(KILL_ARM_CONDITION, 'lavarunner', { clears: (f, t) => weaponEffect(f, t, { terms: { deliveries: 1 } }).clears }))
            .toThrow(/disagree on lavarunner x hasWand/);
    });
    it('A PUNCH CLASS is judged by its attack, not by body overlap: the Puncher x Wand ends on a punch', () => {
        expect(weaponEffect('hasWand', 'puncher').cadence.walk.at).toMatch(/^punch /);
        for (const t of TAGS.filter((x) => !CHASERS[x].attack)) {
            for (const f of FLAGS) for (const c of Object.values(weaponEffect(f, t).cadence)) expect(c.at ?? '', `${t} ${f}`).not.toMatch(/^punch /);
        }
    });
    it('MUTANT: the LavaRunner x Wand witness flipped to YES is refused, the table says NO', () => {
        const flipped = { lavarunner: { verdicts: { ...WITNESSED.lavarunner.verdicts, hasWand: true } } };
        expect(() => effectiveArmOf(KILL_ARM_CONDITION, 'lavarunner', { witnessed: flipped })).toThrow(/disagree on lavarunner x hasWand/);
    });
});
