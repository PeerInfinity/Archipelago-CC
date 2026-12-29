/**
 * ⛓ SEEDLING FIDELITY TRAPHITS — weapons against a lava trap, recorded in the game (⚖ the maintainer 2026-12-29), for the
 * model's trap damage with `CONTACT_FIDELITY.lavaTrapTongue` ON.
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=traphits` on the delivered vanilla set with real damage. `trap`: the centre of the trap the shape is about.
 * `LavaTrap` takes `Enemy.hit` unchanged (`Enemies/Enemy.as:141-181`): three hits kill, 30 ticks apart.
 *
 *   sword            carried onto the trap (Dark Suit), then the Sword: a hit, a swing inside its 30 ticks, one that starts
 *                    inside them and ends outside, and the kill
 *   darksword        the same ride, two Dark Sword hits
 *   ghostsword       the same ride, two Ghost Sword hits
 *   sword-dash       from farther away than a plain swing reaches: the plain swing, and the dash that follows it, three times
 *   darkshield       the ride with the Dark Shield, then bumps (half a hit) and a sword that lands right after one
 *   darkshield-kill  bump and sword, a sword whose bump falls inside the hit timer, and the kill by the bump itself
 *   spear-held       the Spear hits while the tongue holds the player and does not kill; it kills on the trap
 *   spear-pull       hit once from out of reach, then killed by the Spear while its tongue holds the player
 *   darksword-pull   hit once before it has woken, then killed by the Dark Sword while its tongue holds the player
 */
import { PODTRAP_PAGE, tapeShape } from './fidelityPodTrap.js';

export const TRAPHITS_PAGE = PODTRAP_PAGE;
export const TRAPHITS_WITNESS_DIR = 'traphits-witness';
export const TRAPHITS_CLASSES = Object.freeze(['LavaTrap', 'LavaRunner']);

const wait = (n) => [[], n];
const up = (n) => [['up'], n];
const down = (n) => [['down'], n];
const press = [['primary'], 1];

const T80 = { x: 40, y: 232 };
const SOUTH_OF_80 = { level: 80, x: 32, y: 272 };
/** Up from there into the tongue's reach: grabbed on tick 23, let go on the trap on tick 29. */
const ride = [wait(4), up(20), wait(12)];

const shape = (name, spec) => tapeShape(name, null, { time: 1000, trap: T80, boot: SOUTH_OF_80, ...spec }, 'traphits');

export const TRAPHITS_SHAPES = Object.freeze([
    shape('sword', { items: ['sword', 'darksuit'],
        runs: [...ride, press, wait(14), press, wait(12), press, wait(36), press, wait(50)] }),
    shape('darksword', { items: ['sword', 'darksword', 'darksuit'], runs: [...ride, press, wait(35), press, wait(50)] }),
    shape('ghostsword', { items: ['sword', 'ghostsword', 'darksuit'], runs: [...ride, press, wait(35), press, wait(50)] }),
    shape('sword-dash', { boot: { level: 80, x: 32, y: 256 }, items: ['sword'],
        runs: [up(5), wait(8), ...Array(3).fill([press, wait(6), press, wait(34)]).flat(), wait(20)] }),
    shape('darkshield', { items: ['sword', 'shield', 'darkshield', 'darksuit'],
        runs: [...ride, wait(20), up(2), press, wait(9), press, wait(34), up(2), press, wait(34), down(2), press, wait(50)] }),
    shape('darkshield-kill', { items: ['sword', 'shield', 'darkshield', 'darksuit'],
        runs: [...ride, wait(20), up(2), press, wait(30), press, wait(44), up(2), press, wait(40)] }),
    shape('spear-held', { items: ['spear', 'darksuit'], runs: [wait(4), up(20), press, wait(40), press, wait(50)] }),
    shape('spear-pull', { items: ['spear', 'darksuit'],
        runs: [wait(4), up(9), wait(5), press, wait(40), up(8), press, wait(45), down(10), wait(4), up(25), wait(6)] }),
    shape('darksword-pull', { trap: { x: 104, y: 200 }, boot: { level: 77, x: 96, y: 208 }, items: ['sword', 'darksword', 'darksuit'],
        runs: [up(1), press, wait(4), down(24), wait(3), up(14), wait(1), press, wait(45), up(20)] }),
]);
export const trapHitsShape = (name) => TRAPHITS_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no TRAPHITS shape ${name}`); })();

/**
 * Three crossings with the Spear alone, recorded once each before this table (their files say by what): the room a kill
 * opens is walked to its end. `clear`: a kill lock's clear the model's staging declares; the game's tape has none.
 */
export const TRAPHITS_CROSSINGS = Object.freeze([
    { name: 'l77-fwd-spear', clear: [] },
    { name: 'l77-rev-spear', clear: [] },
    { name: 'l78-fwd-spear', clear: [{ level: 78, tag: 0, at: 581 }] },
]);

/** What `botMobiles()` says of a trap, from the run: null once it has left the room. */
export function trapDamageNow(run, trap) {
    const row = run.lavaTrapDamage.find((b) => b.id === `lavatrap@${trap.x - 8},${trap.y - 8}`);
    if (!row) return { hits: 0, timer: 0, dark: false, die: null };
    return row.removed ? null : { hits: row.hits, timer: row.hitsTimer, dark: row.dark, die: row.dieIndex };
}
/** The same from a recorded sample; "die" is the sprite's frames 3 to 8 (`LavaTrap.as:35`). */
export function trapDamageRecorded(sample, trap) {
    const b = sample.bodies.find((r) => r.cls === 'LavaTrap' && r.x === trap.x && r.y === trap.y);
    return b ? { hits: b.hits, timer: b.timer, dark: b.dark, die: b.anim === 'die' ? b.frame - 3 : null } : null;
}
