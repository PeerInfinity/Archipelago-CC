/**
 * ⛓ SEEDLING FIDELITY FIREWAND — the Fire Wand (`Player.useItem` case 5) recorded in the game (⚖ the maintainer 2026-12-30).
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=firewand` on the delivered vanilla set with real damage. X is `primary`, C is `secondary`. "T" is a press.
 *
 *   open            one press in each direction with nothing in the way
 *   ends-*          one press, then the Sword on the last tick a window is open, or on the first tick both are closed
 *   again-*         a second (third) press at the named ticks after the first, then the Sword the same way (`-e`: on the last
 *                   closed tick and two later; `-f`: on the first open one)
 *   xc-*            X and C on one tick, Fire Wand and Sword or Spear, in both orders; the Spear is aimed at a light pole
 *   held-*          the Fire Wand pressed while the Sword or the Spear is still out
 *   tree-*          a burnable tree: in reach of the fire, in reach of the shot alone, and without the plain Fire in hand
 *   lock-*          a magical lock and a fire lock
 *   trap-*          a lava trap: four shots, one of them inside the hit timer; and the fire area on it
 *   bob-*           an enemy that walks into the fire and the shot
 *   pickup-*        the Fire Wand in Level 109, which puts X back on the Sword; then X on the Fire Wand and three presses.
 *                   `-loop`: the plain Wand was used in this room before
 *   door, death     a press right before the room ends
 */
import { withContactFidelity } from './contactFidelity.js';
import { tapeShape } from './fidelityPodTrap.js';
import { P4H_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const FIREWAND_KEY = 'fireWandUse';
export const FIREWAND_PAGE = 'seedling_bot_ap_p4h';
export const FIREWAND_WITNESS_DIR = 'firewand-witness';
export const FIREWAND_CLASSES = Object.freeze(['WandShot', 'LavaTrap', 'Bob']);

const wait = (n) => [[], n];
const go = (key, n) => [[key], n];
const X = [['primary'], 1];
const C = [['secondary'], 1];
const XC = [['primary', 'secondary'], 1];
const tap = (key) => [[key], 1];
/** Presses at the given ticks of a stretch of `len` ticks: `at([[0, X], [8, X]], 40)`. */
const at = (list, len) => {
    const runs = [];
    let t = 0;
    for (const [when, press] of list) {
        if (when > t) runs.push(wait(when - t));
        runs.push(press);
        t = when + 1;
    }
    return [...runs, wait(len - t)];
};

const WANDS = ['fire', 'wand', 'firewand'];
/** Level 109 without its pickup: an open floor with walls around it. */
const ROOM = { level: 109, x: 128, y: 112 };
const NO_PICKUP = [{ level: 109, tag: 0 }];
/** The Sword is slot 0 and the Fire Wand slot 1. */
const FW_ON_X = { equips: [{ t: 1, slot: 1 }] };
const shape = (name, spec) => tapeShape(name, null, { time: 1000, ...spec }, 'firewand');
const inRoom = (name, spec) => shape(name, { boot: ROOM, cleared: NO_PICKUP, ...spec });

/** Presses of the Fire Wand at `presses`; both windows are closed from tick `free` on. */
const again = (name, presses, free) => [
    [`${name}-e`, [[free - 1, C], [free + 1, C]]],
    [`${name}-f`, [[free, C]]],
].map(([n, swords]) => inRoom(n, { items: ['sword', ...WANDS], ...FW_ON_X,
    runs: [wait(3), tap('right'), wait(2), ...at([...presses.map((t) => [t, X]), ...swords], free + 40)] }));

const POLE = { level: 109, x: 128, y: 80 };
const both = (name, other, primary, secondary, extra = {}) => inRoom(name, { boot: POLE, items: [other, ...WANDS],
    equips: [{ t: 1, slot: primary }], secondaries: [{ t: 1, slot: secondary }],
    runs: [wait(3), tap('up'), wait(4), XC, wait(50)], ...extra });

const TREE = { level: 44, x: 48, y: 40 };
const TREE_FAR = { level: 44, x: 48, y: 28 };
const T80 = { x: 40, y: 232 };
const PICKUP = { level: 109, x: 160, y: 96 };

export const FIREWAND_SHAPES = Object.freeze([
    inRoom('open', { items: WANDS, runs: [wait(3), tap('right'), wait(2), X, wait(45), tap('up'), wait(2), X, wait(45),
        go('right', 45), wait(5), tap('left'), wait(2), X, wait(45), go('up', 34), wait(5), tap('down'), wait(2), X, wait(45)] }),
    ...again('ends', [0], 11),
    ...again('again-7', [0, 7], 11),
    ...again('again-8', [0, 8], 16),
    ...again('again-10', [0, 10], 18),
    ...again('again-11', [0, 11], 22),
    ...again('again-8-11', [0, 8, 11], 22),
    ...again('again-8-11-16', [0, 8, 11, 16], 24),
    both('xc-firewand-sword', 'sword', 1, 0),
    both('xc-sword-firewand', 'sword', 0, 1),
    both('xc-firewand-spear', 'spear', 0, 1),
    both('xc-spear-firewand', 'spear', 1, 0),
    inRoom('held-sword', { items: ['sword', ...WANDS], ...FW_ON_X, runs: [wait(3), tap('right'), wait(2), ...at([[0, C], [2, X], [4, X], [6, X]], 60)] }),
    inRoom('held-spear', { items: ['spear', ...WANDS], equips: [{ t: 1, slot: 0 }], secondaries: [{ t: 1, slot: 1 }],
        runs: [wait(3), tap('right'), wait(2), ...at([[0, C], [2, X], [6, X], [10, X], [14, X]], 60)] }),
    shape('tree-near', { boot: TREE, items: WANDS, runs: [wait(3), go('down', 12), wait(8), X, wait(70)] }),
    shape('tree-shot', { boot: TREE_FAR, items: WANDS, runs: [wait(3), tap('down'), wait(4), X, wait(70)] }),
    shape('tree-no-fire', { boot: TREE, items: ['wand', 'firewand'], runs: [wait(3), go('down', 12), wait(8), X, wait(70)] }),
    shape('lock-plain', { boot: { level: 34, x: 128, y: 32 }, items: WANDS, runs: [wait(3), tap('up'), wait(4), X, wait(50)] }),
    shape('lock-fire', { boot: { level: 101, x: 96, y: 80 }, items: WANDS, runs: [wait(3), tap('up'), wait(4), X, wait(50)] }),
    shape('trap-shots', { trap: T80, boot: { level: 80, x: 32, y: 272 }, items: WANDS,
        runs: [wait(4), tap('up'), wait(3), ...at([[0, X], [15, X], [40, X], [80, X]], 150)] }),
    shape('trap-fire', { trap: T80, boot: { level: 80, x: 32, y: 272 }, items: ['darksuit', ...WANDS],
        runs: [wait(4), go('up', 20), wait(12), X, wait(60)] }),
    ...[12, 54, 68, 82].map((t) => shape(`bob-${t}`, { boot: { level: 4, x: 64, y: 32 }, items: WANDS, runs: [wait(2), tap('down'), wait(t), X, wait(60)] })),
    ...[['pickup', []], ['pickup-loop', [X]]].map(([name, before]) => shape(name, { boot: PICKUP, items: ['sword', 'fire', 'wand'],
        equips: [{ t: 1, slot: 2 }, { t: 110, slot: 1 }], secondaries: [{ t: 1, slot: 1 }],
        runs: [wait(4), ...before, wait(before.length ? 2 : 3), go('up', 20), ...Array(6).fill([wait(10), X]).flat(),
            wait(25), X, wait(40), X, wait(43), X, wait(40)] })),
    shape('door', { boot: { level: 68, x: 16, y: 64 }, items: ['sword', ...WANDS], ...FW_ON_X,
        runs: [wait(3), tap('down'), wait(2), X, go('down', 6), ...at([[0, C], [2, C], [4, C], [6, C], [8, C]], 50)] }),
    shape('death', { boot: { level: 80, x: 32, y: 272 }, items: ['sword', ...WANDS], ...FW_ON_X,
        runs: [wait(4), go('up', 20), wait(2), X, ...at([[1, C], [3, C], [5, C], [7, C], [9, C]], 60)] }),
]);
export const fireWandShape = (name) => FIREWAND_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no FIREWAND shape ${name}`); })();

/** Pushed by the fire or hit by a shot, the bodies are the game's to this many pixels (`atan2` and `cos` are not AS3's to the bit). */
const NEAR = 1e-9;
const round = (n) => Math.round(n / NEAR) * NEAR;
const byPlace = (a, b) => a.x - b.x || a.y - b.y;

/** What a recorded sample says, in `fireWandModelRow`'s shape. `at` is its row of the position stream. */
export function fireWandGameRow(sample, at) {
    const of = (cls) => sample.bodies.filter((b) => b.cls === cls);
    return { level: at[1], x: at[2], y: at[3], slots: sample.slots, primary: sample.x, secondary: sample.c, swings: sample.swings,
        playerHits: sample.hits,
        shots: of('WandShot').map((b) => ({ x: b.x, y: b.y, dying: b.anim === 'die' })).sort(byPlace),
        bobs: of('Bob').map((b) => ({ x: round(b.x), y: round(b.y), vx: round(b.vx), vy: round(b.vy), hits: b.hits, timer: b.timer })).sort(byPlace),
        traps: of('LavaTrap').map((b) => ({ x: b.x, y: b.y, hits: b.hits, timer: b.timer })).sort(byPlace) };
}
/** The same from the run. */
export function fireWandModelRow(run) {
    const damage = new Map(run.lavaTrapDamage.map((d) => [d.id, d]));
    return { level: run.level, x: run.state.x, y: run.state.y, slots: run.inventorySlots.join(), primary: run.primary, secondary: run.secondary,
        swings: run.presses.filter((p) => p.weapon === 'sword').length, playerHits: run.playerHits.length,
        shots: run.wandShotsLive.map((s) => ({ x: s.x, y: s.y, dying: s.anim === 'die' })).sort(byPlace),
        bobs: run.entities('chasers').filter((c) => c.tag === 'bob' && !c.removed)
            .map((c) => ({ x: round(c.x), y: round(c.y), vx: round(c.vx), vy: round(c.vy), hits: c.hits, timer: c.hitsTimer })).sort(byPlace),
        traps: (run.world.combat?.enemies ?? []).filter((e) => e.as3 === 'LavaTrap').map((e) => ({ e, d: damage.get(`${e.tag}@${e.x},${e.y}`) }))
            .filter(({ d }) => !d?.removed).map(({ e, d }) => ({ x: e.cx, y: e.cy, hits: d?.hits ?? 0, timer: d?.hitsTimer ?? 0 })).sort(byPlace) };
}
/** A run of a recording's tape on its own build, with the key `on`; `each(run)` after every tick, to tick `to`. */
export function walkFireWand(rec, src, on, each = () => {}, to = rec.tape.tick_count) {
    return withContactFidelity({ [FIREWAND_KEY]: on }, () => {
        const run = createRunForStaging(stagingFromTape(rec.tape), src, { capabilities: P4H_CAPABILITIES });
        for (let t = 0; t < to; t += 1) {
            for (const e of rec.tape.secondaries ?? []) if (e.t === t) run.secondaryNow(e.slot); // the staging carries X's slot only
            run.advance(heldKeysAt(rec.tape, t));
            each(run);
        }
        return run;
    });
}
/** `{compared, differ: {field: [ticks]}, first}`: every tick the model walked against the game's. `error`: where it threw. */
export function compareFireWand(rec, src, on = true) {
    const out = { compared: 0, differ: {}, first: {}, error: null, run: null };
    try {
        out.run = walkFireWand(rec, src, on, (run) => {
            const t = run.ticksCompleted;
            const game = fireWandGameRow(rec.samples[t - 1], rec.stream[t]);
            const model = fireWandModelRow(run);
            out.compared += 1;
            for (const k of Object.keys(game)) {
                if (JSON.stringify(game[k]) === JSON.stringify(model[k])) continue;
                (out.differ[k] ??= []).push(t);
                out.first[k] ??= `t${t} game ${JSON.stringify(game[k])} model ${JSON.stringify(model[k])}`;
            }
        });
    } catch (e) {
        out.error = e;
    }
    return out;
}
