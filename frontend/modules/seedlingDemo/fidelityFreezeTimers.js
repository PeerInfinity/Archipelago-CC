/**
 * ⛓ SEEDLING FIDELITY FREEZETIMERS — do three timers of the player run down through the frames of a freeze?
 * (⚖ the maintainer 2026-12-27: record them, then model them, OFF.)
 *
 *   · the hit timer through a pickup WITHOUT a text (`Player.hitUpdate`, `Player.as:1403-1428`);
 *   · the ice freeze (`Player.freezeStep`, `:591-601`);
 *   · the window in which a second sword press is a dash (`Player.slash`, `:892-897`).
 *
 * Shapes in `fidelityFreezeGroup.js`'s form, recorded by the same probe (`--group=timers`). The recordings hold the hit
 * timer; the other two are read off the player's position. A shape with `slash` keeps the game's own count of sword hit
 * tests too (`botStatus().slash`: one per frame of a swing, frozen or not). ⚠ The ice freeze through a ROCK's fall is not recorded: the
 * model refuses a room with a falling rock and an ice turret, so that part rests on the source alone.
 */
import { compareFreezeGap } from './fidelityFreezeGaps.js';
import { freezeTape } from './fidelityFreezeGroup.js';

export const FREEZETIMERS_WITNESS_DIR = 'freezetimers-witness';
export const FREEZETIMERS_KEYS = Object.freeze(['pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow']);
/** The three keys, all set to `on` (`except`: one key the other way). */
export const timerKeys = (on, except = null) => Object.fromEntries(FREEZETIMERS_KEYS.map((k) => [k, k === except ? !on : on]));

const BOSS_KEY = (x, y) => ({ type: 'bosskey', x, y, attrs: { keyType: '1' } });
/** L29's own button and rock (the delivered set drops the pair). */
const ROCK = [{ type: 'fallrock', x: 112, y: 112, attrs: { tset: '0', tag: '0' } }, { type: 'button', x: 112, y: 128, attrs: { tset: '0' } }];
const bare29 = (...add) => ({ level: 29, drop: ['turret'], add });
const shape = (name, spec) => ({ name, ...spec, tape: () => freezeTape(spec, name) });
/** A swing, nine ticks on, then a second press: inside the dash window if the freeze between them does not run it down. */
const TWO_PRESSES = [[['up'], 10], [['up', 'primary'], 1], [['up'], 9], [['up', 'primary'], 1], [['up'], 25]];

export const FREEZETIMERS_SHAPES = Object.freeze([
    // a Puncher's hit, the key touched on the next tick, then an arrow key held
    shape('timer-hit-textless', { boot: { level: 29, x: 112, y: 150 }, stage: bare29(BOSS_KEY(112, 124), { type: 'puncher', x: 120, y: 140 }),
        runs: [[['up'], 14], [['right'], 40]] }),
    // an ice blast's hit (the freeze and the hit timer), the key touched on the next tick, one arrow key held throughout
    shape('timer-ice-textless', { boot: { level: 29, x: 128, y: 160 }, stage: bare29({ type: 'iceturret', x: 64, y: 160 }, BOSS_KEY(128, 180)),
        runs: [[['down'], 60]] }),
    shape('timer-sword-textless', { boot: { level: 29, x: 112, y: 150 }, items: ['sword'], stage: bare29(BOSS_KEY(112, 128)), runs: TWO_PRESSES }),
    // the key touched two ticks into a swing. The second press, two ticks later, is a new swing if the freeze has ended the
    // first one (`slashEnd`), and swallowed if it is still up. Neither moves the player: the third press tells them
    // apart, a dash inside the second swing's window or else a new swing
    shape('timer-swing-inflight', { slash: true, boot: { level: 29, x: 112, y: 150 }, items: ['sword'], stage: bare29(BOSS_KEY(112, 128)),
        runs: [[['up'], 12], [['up', 'primary'], 1], [['up'], 3], [['up', 'primary'], 1], [['up'], 9], [['up', 'primary'], 1], [['up'], 25]] }),
    shape('timer-sword-rock', { boot: { level: 29, x: 112, y: 150 }, items: ['sword'], stage: bare29(...ROCK), runs: TWO_PRESSES }),
    // L25 as shipped: its chest opens between the two presses, and stands in nobody's way once open
    shape('timer-sword-chest', { embedded: true, boot: { level: 25, x: 96, y: 118 }, items: ['sword'], runs: TWO_PRESSES }),
]);
export const freezeTimerShape = (name) => FREEZETIMERS_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no FREEZETIMERS shape ${name}`); })();

/**
 * What each recording shows: `off` = the lists of `compareFreezeGap` that differ with `key` alone OFF, `on` = those that
 * differ with all three ON. ⚠ The one that is left is no timer: a Puncher's chase has no freeze test (`Enemies/Puncher.as`),
 * so it steers on through a pickup without a text, and the model steps no chaser there. It stands blocked: its velocity
 * differs, its position and the hits do not (`fidelityFreezeTimers.test.js` asks those).
 */
export const FREEZETIMERS_WITNESSES = Object.freeze([
    { name: 'timer-hit-textless', key: 'pickupTextlessHitTimer', off: ['Puncher', 'player', 'timer'], on: ['Puncher'] },
    { name: 'timer-ice-textless', key: 'pickupTextlessHitTimer', off: ['IceTurret', 'IceTurretBlast', 'player', 'timer'], on: [] },
    { name: 'timer-ice-textless', key: 'freezeIceTimer', off: ['IceTurret', 'IceTurretBlast', 'player'], on: [] },
    { name: 'timer-sword-textless', key: 'freezeSwordWindow', off: ['player'], on: [] },
    { name: 'timer-swing-inflight', key: 'freezeSwordWindow', off: ['player'], on: [] },
    { name: 'timer-sword-rock', key: 'freezeSwordWindow', off: ['player'], on: [] },
    { name: 'timer-sword-chest', key: 'freezeSwordWindow', off: ['Bob', 'player'], on: [] },
].map((w) => Object.freeze({ ...w, shape: freezeTimerShape(w.name) })));

/** `compareFreezeGap`'s lists that are not empty, sorted. */
export const freezeTimerDiffers = (w, rec, rows) => Object.keys(compareFreezeGap(w.shape, rec, rows)).filter((k) => k !== 'compared').sort();
