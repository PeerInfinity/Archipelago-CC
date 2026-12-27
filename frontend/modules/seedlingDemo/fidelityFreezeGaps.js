/**
 * ⛓ SEEDLING FIDELITY FREEZEGAPS — three things the freeze group's recordings showed that none of its keys covers
 * (⚖ the maintainer 2026-12-27: model them; then "Turn all 3 ON", so they ship ON).
 *
 * More shapes in `fidelityFreezeGroup.js`'s form, recorded by the same probe (`--group=gaps`) into their own fixture
 * directory. Here the player's own hit timer is asked too: the first gap is that timer.
 */
import { FREEZEGROUP_WITNESS_DIR, compareFreeze, freezeKeys, freezeShape, freezeTape } from './fidelityFreezeGroup.js';

export const FREEZEGAPS_WITNESS_DIR = 'freezegaps-witness';
export const FREEZEGAPS_KEYS = Object.freeze(['rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock']);
/** The three keys, all set to `on`. */
export const gapKeys = (on) => Object.fromEntries(FREEZEGAPS_KEYS.map((k) => [k, on]));
/** The seven freeze keys ON, and this slice's three set to `on` (`except`: one key the other way). */
export const freezeGapKeys = (on, except = null) => ({ ...freezeKeys(true),
    ...Object.fromEntries(FREEZEGAPS_KEYS.map((k) => [k, k === except ? !on : on])) });

const wait = (n) => [[], n];
const taps = (n) => Array.from({ length: n }, () => [[['primary'], 1], wait(1)]).flat();
/** L29's own button and rock (the delivered set drops the pair). */
const ROCK = [{ type: 'fallrock', x: 112, y: 112, attrs: { tset: '0', tag: '0' } }, { type: 'button', x: 112, y: 128, attrs: { tset: '0' } }];
const bare29 = (...add) => ({ level: 29, drop: ['turret'], add });
const shape = (name, spec) => ({ name, ...spec, tape: () => freezeTape(spec, name) });

export const FREEZEGAPS_SHAPES = Object.freeze([
    // a Puncher's hit on the tick before the button drops the rock; then an arrow key held from before the fall
    shape('rock-puncher-hit', { boot: { level: 29, x: 112, y: 150 }, stage: bare29(...ROCK, { type: 'puncher', x: 120, y: 140 }),
        runs: [[['up'], 14], [['right'], 40]] }),
    // the pickup met while the ice turret is about to shoot: its shots leave inside the dead frames
    shape('pickup-iceturret-startshot', { boot: { level: 29, x: 128, y: 160 },
        stage: bare29({ type: 'iceturret', x: 64, y: 160 }, { type: 'feather', x: 128, y: 178, attrs: { tag: '5' } }),
        runs: [wait(36), [['down'], 12], wait(6), ...taps(9), wait(56)] }),
    // a pickup without a text, beside a drill in mid-hop
    shape('pickup-drill-textless', { boot: { level: 29, x: 128, y: 160 },
        stage: bare29({ type: 'drill', x: 112, y: 208 }, { type: 'bosskey', x: 128, y: 178, attrs: { keyType: '1' } }),
        runs: [wait(20), [['down'], 12], wait(50)] }),
]);
export const freezeGapShape = (name) => FREEZEGAPS_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no FREEZEGAPS shape ${name}`); })();

/** `compareFreeze`, with the ticks on which the player's hit timer differs as `timer`. */
export function compareFreezeGap(s, rec, rows) {
    const timer = rec.samples.filter((g) => rows[g.t] && rows[g.t].timer !== g.timer).map((g) => g.t);
    return { ...compareFreeze(s, rec, rows), ...(timer.length > 0 ? { timer } : {}) };
}

/**
 * Every recording a key answers: `off` = the lists of `compareFreezeGap` that differ with that key alone OFF. The older
 * six are the freeze group's shapes that had a gap. `release-iceblast` keeps one timer reading in both arms, and it is no gap:
 * a hit one tick before a texted pickup. The pickup's dead frames fall inside one observed tick, whose first poll in the
 * game reads 18 and last 0 (both kept in `chaser-witness/ceremonyshove-l30-player-iframe`); the freeze recordings keep the
 * last poll and the model's row is the first.
 */
export const FREEZEGAPS_WITNESSES = Object.freeze([
    { name: 'rock-bob', key: 'rockFallPlayerHitTimer', off: ['Turret', 'TurretSpit', 'player', 'timer'] },
    { name: 'rock-puncher-hit', key: 'rockFallPlayerHitTimer', off: ['Puncher', 'player', 'timer'] },
    { name: 'release-drill', key: 'pickupSpanDrillIceTurret', off: ['Drill'] },
    { name: 'release-iceblast', key: 'pickupSpanDrillIceTurret', off: ['IceTurret', 'timer'], on: ['timer'] },
    { name: 'pickup-iceturret-startshot', key: 'pickupSpanDrillIceTurret', off: ['IceTurret', 'IceTurretBlast'] },
    { name: 'pickup-drill-textless', key: 'pickupSpanDrillIceTurret', off: ['Drill', 'hits', 'player', 'timer'] },
    { name: 'span-tower', key: 'pickupTextClock', off: ['time'] },
    { name: 'span-tower-release', key: 'pickupTextClock', off: ['time'] },
    { name: 'nested-texted', key: 'pickupTextClock', off: ['time'] },
].map((w) => {
    const own = FREEZEGAPS_SHAPES.find((s) => s.name === w.name);
    return Object.freeze({ on: [], ...w, shape: own ?? freezeShape(w.name), dir: own ? FREEZEGAPS_WITNESS_DIR : FREEZEGROUP_WITNESS_DIR });
}));
