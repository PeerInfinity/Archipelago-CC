/**
 * ⛓ SEEDLING FIDELITY PLAINWEAPONS — the ordinary Fire (`Player.useItem` case 1) and the ordinary Wand (case 2) recorded in the
 * game (⚖ the maintainer 2026-12-30): beside an enemy, through a freeze, and over a door or a death.
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=plainweapons` on the delivered vanilla set with real damage. X is `primary`, C is `secondary`. "T" is a press.
 *
 *   fire-<class>-*      one Fire press beside an enemy of that class, in reach on all five hit ticks unless the name says so
 *   fire-bob-timer      the Bob was hit by a Wand shot first, so his hit timer runs
 *   fire-l73-plan      a route of the solver's in which the push keeps a Bulb off the player (⚖ the maintainer 2026-12-31)
 *   <weapon>-text-<n>   a pickup with a text is touched `n` ticks after the press (Level 10)
 *   <weapon>-notext-<n> the same with a pickup without one (Level 41)
 *   <weapon>-sign       X both presses the weapon and opens a sign's text (Level 19)
 *   <weapon>-chest      a chest opens inside the window (Level 11)
 *   *-menu-*            the V menu opens inside the window, beside something the weapon would reach
 *   fire-*boss*        the Fire beside a boss's body; `bobboss-last-nofire` is the last BobBoss's walk without the press
 *   *-door, *-death     the room ends inside the window; `-shot`: with the shot in the air. C is the Sword
 */
import { ARENA } from './bobBoss.js';
import { CHASERS } from './chasers.js';
import { withContactFidelity } from './contactFidelity.js';
import { fireWandGameRow, fireWandModelRow } from './fidelityFireWand.js';
import { menuHolds } from './fidelityLavaTongue.js';
import { tapeShape } from './fidelityPodTrap.js';
import { P4H_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const PLAINWEAPONS_PAGE = 'seedling_bot_ap_p4h';
export const PLAINWEAPONS_WITNESS_DIR = 'plainweapons-witness';
export const PLAINWEAPONS_CLASSES = Object.freeze(['WandShot', 'Bob', 'BobSoldier', 'Jellyfish', 'LavaRunner', 'Bulb', 'Flyer',
    'WallFlyer', 'Puncher', 'Drill', 'Turret', 'SandTrap', 'IceTrap', 'Grenade', 'DarkTrap', 'LavaTrap', 'BobBoss', 'LightBoss', 'FinalBoss']);

const wait = (n) => [[], n];
const X = [['primary'], 1];
const C = [['secondary'], 1];
const tap = (key) => [[key], 1];
const go = (key, n) => [[key], n];
/** `n` ticks of walking `key`, with X pressed at the given ticks of the walk. */
const walk = (key, n, ...presses) => Array.from({ length: n }, (_, t) => [presses.includes(t) ? [key, 'primary'] : [key], 1]);
/** Ticks `from`..`to` with `key` held from tick `start` on: the walk goes on over the press before it. */
const pressedInto = (key, start, from, to) => Array.from({ length: to - from }, (_, i) => [from + i >= start ? [key] : [], 1]);
const shape = (name, spec) => tapeShape(name, null, { time: 1000, equips: [{ t: 1, slot: 0 }], ...spec }, 'plainweapons');
const at = (level, x, y) => ({ level, x, y });
/** Six ticks of waiting, one press of the item in hand, and what follows. */
const beside = (name, items, boot, { before = 3, after = 60, ...more } = {}) => shape(name, { boot, items,
    runs: [wait(before), X, wait(after)], ...more });
/** The Sword on every other tick after a press: which of them swing says when the window is closed. */
const swords = (n, tail) => [...Array.from({ length: n }, () => [C, wait(1)]).flat(), wait(tail)];
/** A press, and V let go `k` ticks after it (the menu opens then), and `n` ticks more. */
const menuAfter = (k, n) => [X, ...(k > 3 ? [wait(k - 3)] : []), [['inventory'], 2], wait(n)];
/** Taps that turn a text's pages. */
const pages = (n) => Array.from({ length: n }, () => [wait(10), X]).flat();

const ITEM = { fire: ['fire'], wand: ['wand'] };
const ON_X = { equips: [{ t: 1, slot: 1 }] }; // slot 0 is the Sword, or Fire beside the Wand
const BOTH_ITEMS = ['fire', 'wand']; // the V menu opens with two items or more
const both = (f) => ['wand', 'fire'].flatMap(f);

/** `[key, from, to]` rows with one press of C at tick `t` (unless `fire` is false) and no X from there on; the tape ends `after` ticks later. */
const keyed = (name, spec, rows, t, after, fire = true) => shape(name, { ...spec, equips: [], secondaries: [{ t: 1, slot: 1 }],
    runs: Array.from({ length: t + after }, (_, i) => [[...rows.filter(([k, a, b]) => i >= a && i < b && (i < t || k !== 'primary')).map(([k]) => k),
        ...(i === t && fire ? ['secondary'] : [])], 1]) });
const taps = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => ['primary', from + i * step, from + i * step + 1]);
const BOB_BOSS_KEYS = [['up', 0, 9], ...taps(10, 55, 9), ['up', 57, 69], ['primary', 63, 64], ['right', 64, 69], ['primary', 93, 94],
    ...taps(221, 338, 9), ['up', 340, 352], ['primary', 348, 349], ['left', 349, 352], ['primary', 376, 377], ['right', 377, 382],
    ['up', 377, 382], ['primary', 420, 421], ['right', 421, 426], ['up', 421, 426], ...taps(548, 611, 9), ['up', 613, 627]];
const LIGHTS_KEYS = [['up', 0, 28], ['right', 28, 40], ['primary', 30, 31], ...taps(36, 60, 6)];
const OWL_KEYS = [['left', 0, 5], ['up', 0, 7], ['primary', 2, 3], ['right', 6, 16], ['right', 22, 30], ['up', 22, 33]];

export const PLAINWEAPONS_SHAPES = Object.freeze([
    // ── the push
    ...[54, 68, 82].map((t) => shape(`fire-bob-${t}`, { boot: at(4, 64, 32), items: ITEM.fire,
        runs: [wait(2), tap('down'), wait(t), X, wait(60)] })),
    beside('fire-bob-pit', ITEM.fire, at(4, 56, 60)),
    beside('fire-bob-water', ITEM.fire, at(40, 756, 750)),
    // his hit timer runs out just before the first hit tick; and it still runs on the first ones
    shape('fire-bob-timer', { boot: at(4, 64, 32), items: ['fire', 'wand'], equips: [{ t: 1, slot: 1 }, { t: 70, slot: 0 }],
        runs: [wait(2), tap('down'), wait(45), X, wait(32), X, wait(60)] }),
    shape('fire-bob-timer-on', { boot: at(4, 64, 32), items: ['fire', 'wand'], equips: [{ t: 1, slot: 1 }, { t: 70, slot: 0 }],
        runs: [wait(2), tap('down'), wait(45), X, wait(30), X, wait(60)] }),
    beside('fire-bobsoldier', ITEM.fire, at(28, 279, 183)),
    beside('fire-jellyfish', ITEM.fire, at(45, 239, 191)),
    beside('fire-jellyfish-wall', ITEM.fire, at(100, 106, 96)),
    beside('fire-lavarunner', ITEM.fire, at(73, 47, 39)),
    beside('fire-bulb', ITEM.fire, at(74, 66, 120)),
    beside('fire-flyer', ITEM.fire, at(100, 246, 90)),
    beside('fire-flyer-fall', ITEM.fire, at(100, 219, 104)),
    // at rest on its wall; then in flight at the player, in reach on all five hit ticks, and on the last three
    beside('fire-wallflyer-rest', ITEM.fire, at(22, 66, 120)),
    beside('fire-wallflyer-flight', ITEM.fire, at(22, 104, 80), { before: 2 }),
    beside('fire-wallflyer-late', ITEM.fire, at(27, 136, 48), { before: 4 }),
    beside('fire-puncher', ITEM.fire, at(26, 50, 216)),
    beside('fire-drill', ITEM.fire, at(28, 98, 104)),
    beside('fire-turret', ITEM.fire, at(29, 98, 184)),
    beside('fire-sandtrap', ITEM.fire, at(8, 104, 146)),
    beside('fire-icetrap', ITEM.fire, at(45, 82, 72)),
    beside('fire-grenade', ITEM.fire, at(59, 130, 120)),
    beside('fire-darktrap', ITEM.fire, at(65, 162, 152)),
    // the solver's own route to the rock at (64, 48), which needs the push (`fidelityFireBreak.test.js`), then idle ticks
    shape('fire-l73-plan', { boot: at(73, 32, 128), items: ['fire', 'conch', 'shield', 'torch', 'feather'],
        runs: [[['up'], 11], [['down'], 1], [['up'], 2], [[], 2], [['down'], 3], [[], 1], [['up'], 2], [[], 4], [['right'], 11], [['left'], 1], [['right'], 2], [[], 2], [['left'], 3], [[], 1], [['right'], 2], [[], 4], [['right', 'up'], 11], [['left', 'up'], 1], [['right', 'up'], 1], [['left', 'up'], 1], [['right', 'up'], 1], [['up'], 2], [['left', 'up'], 1], [['up'], 20], [['down'], 1], [['up'], 2], [[], 2], [['down'], 2], [[], 4], [['primary'], 1], [[], 62]] }),
    // ── a freeze
    ...both((w) => [8, 7, 4, 1].map((n) => shape(`${w}-text-${n}`, { boot: at(10, 48, 72), items: ITEM[w],
        runs: [wait(3), ...walk('up', 18, 16 - n), ...pages(6), wait(40)] }))),
    ...both((w) => [7, 4, 1].map((n) => shape(`${w}-notext-${n}`, { boot: at(41, 224, 152), items: ITEM[w],
        // the walk starts on tick 10 and touches the part on tick 16
        runs: [...pressedInto('right', 10, 0, 16 - n), 16 - n >= 10 ? [['right', 'primary'], 1] : X, ...pressedInto('right', 10, 17 - n, 26), wait(40)] }))),
    ...both((w) => [shape(`${w}-sign`, { boot: at(19, 72, 144), items: ITEM[w], runs: [wait(6), X, ...pages(8), wait(40)] })]),
    ...both((w) => [shape(`${w}-chest`, { boot: at(11, 32, 76), items: ITEM[w], runs: [wait(3), ...walk('up', 14, 2), wait(40)] })]),
    ...[['before', 3], ['on', 6]].map(([n, k]) => shape(`fire-menu-tree-${n}`, { boot: at(44, 48, 40), items: BOTH_ITEMS,
        runs: [wait(3), go('down', 12), wait(8), ...menuAfter(k, 70)], menus: [{ at: 23 + k, frames: 30 }] })),
    shape('fire-menu-bob', { boot: at(14, 84, 64), items: BOTH_ITEMS,
        runs: [wait(3), ...menuAfter(6, 60)], menus: [{ at: 3 + 6, frames: 30 }] }),
    shape('wand-menu-lock', { boot: at(34, 128, 32), items: BOTH_ITEMS, ...ON_X,
        runs: [wait(3), tap('up'), wait(4), ...menuAfter(3, 50)], menus: [{ at: 8 + 3, frames: 40 }] }),
    // ── a door and a death
    ...both((w) => [shape(`${w}-door`, { boot: at(68, 16, 64), items: ['sword', w], ...ON_X,
        runs: [wait(3), tap('down'), wait(2), X, go('down', 6), ...swords(6, 40)] })]),
    shape('wand-door-shot', { boot: at(68, 16, 64), items: ['sword', 'wand'], ...ON_X,
        runs: [wait(3), tap('down'), wait(2), X, wait(6), go('down', 8), ...swords(4, 40)] }),
    ...both((w) => [shape(`${w}-death`, { boot: at(80, 32, 272), items: ['sword', w], ...ON_X,
        runs: [wait(4), go('up', 20), wait(2), X, ...swords(6, 50)] })]),
    shape('wand-death-shot', { boot: at(80, 32, 272), items: ['sword', 'wand'], ...ON_X,
        runs: [wait(4), go('up', 16), X, go('up', 4), ...swords(8, 50)] }),
    // ── the bosses: Fire on C, the Sword on X. The keys of their fights are older recordings' (r9-solve-32, lights-stand, owl-ctl)
    ...[['bobboss-first', 63], ['bobboss-last', 621]].map(([n, t]) => keyed(`fire-${n}`, { boot: at(32, 72, 120), items: ['sword', 'fire', 'shield'] },
        BOB_BOSS_KEYS, t, 80)),
    keyed('bobboss-last-nofire', { boot: at(32, 72, 120), items: ['sword', 'fire', 'shield'] }, BOB_BOSS_KEYS, 621, 80, false),
    keyed('fire-lightboss', { boot: at(69, 48, 128), items: ['sword', 'fire'] }, LIGHTS_KEYS, 160, 60),
    keyed('fire-finalboss', { boot: at(112, 55, 101), items: ['sword', 'fire'] }, OWL_KEYS, 24, 60),
]);
export const plainWeaponsShape = (name) => PLAINWEAPONS_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no PLAINWEAPONS shape ${name}`); })();

/** The enemy classes the model steps as chasers, wall flyers or bosses; the rest stand still in it. */
const STEPPED = new Set([...Object.values(CHASERS).map((c) => c.as3), 'WallFlyer', 'BobBoss', 'LightBoss', 'FinalBoss']);
const NEAR = 1e-9;
const round = (n) => Math.round(n / NEAR) * NEAR;
const byPlace = (a, b) => (a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : a.x - b.x || a.y - b.y || a.vx - b.vx);

/**
 * The BobBoss. On the tick a next form is added the model keeps it as `pending` until its first update. The first form comes
 * out of the rock in the arm tick's dead frames, after that tick was read, so the recording shows it a tick later.
 */
const bobBossBodies = (arena) => [arena.get('boss'), arena.get('pending')?.form > 0
    ? { ...ARENA.bossAt, vx: 0, vy: 0, hits: 0, hitsTimer: 0 } : null].filter(Boolean);
/** The bosses' own bodies in the run, under the game's class names. */
const bosses = (run) => [
    ...bobBossBodies(run.entities('bobBoss')).map((b) => ({ ...b, cls: 'BobBoss' })),
    ...(run.entities('lightsFight')?.[0]?.bodies ?? []).filter((f) => !f.removed).map((f) => ({ ...f, cls: 'LightBoss' })),
    ...(run.finalBosses).map((b) => ({ ...b, cls: 'FinalBoss' }))];
/** A recorded sample and the run after the same tick, in one shape: the Fire Wand's row and every stepped enemy. */
export const plainWeaponsGameRow = (sample, at) => ({ ...fireWandGameRow(sample, at), bobs: undefined,
    bodies: sample.bodies.filter((b) => STEPPED.has(b.cls)).map((b) => ({ cls: b.cls, x: round(b.x), y: round(b.y), vx: round(b.vx), vy: round(b.vy),
        hits: b.hits, timer: b.timer })).sort(byPlace) });
export const plainWeaponsModelRow = (run) => ({ ...fireWandModelRow(run), playerHits: run.damage.hits, bobs: undefined,
    bodies: [...run.entities('chasers').filter((c) => !c.removed).map((c) => ({ ...c, cls: CHASERS[c.tag].as3, timer: c.hitsTimer })),
        ...(run.entities('wallFlyerBodies') ?? []).map((c) => ({ ...c, cls: 'WallFlyer', timer: c.hitsTimer })),
        ...bosses(run).map((c) => ({ ...c, timer: c.hitsTimer }))]
        .map((c) => ({ cls: c.cls, x: round(c.x), y: round(c.y), vx: round(c.vx ?? c.v?.x), vy: round(c.vy ?? c.v?.y), hits: c.hits, timer: c.timer })).sort(byPlace) });

/**
 * The tick a recording is compared up to, where the game does something this slice does not model: the Sword's text is
 * followed by a help page, which the recorder closes with an X of its own, and that X fires the weapon in hand.
 */
export const comparedUntil = (name) => (/-text-/.test(name) ? 65 : Infinity);
/** A sample whose shots are those of the last frame read of its tick, when a freeze other than a menu's fills it with dead frames. */
const atTickEnd = (rec, sample) => {
    const last = rec.menus?.some((m) => m.at + 1 === sample.t) ? undefined : (rec.frozen ?? []).filter((f) => f.t === sample.t).at(-1);
    return last === undefined ? sample : { ...sample, bodies: [...sample.bodies.filter((b) => b.cls !== 'WandShot'), ...last.bodies.filter((b) => b.cls === 'WandShot')] };
};

/** The slice's three keys, all ON. */
export const PLAINWEAPONS_ON = Object.freeze({ plainFirePush: true, plainWeaponFreeze: true, plainWeaponRoomEnd: true });
/**
 * What a recording shows that has nothing to do with these weapons, the same with the keys OFF: in `fire-lightboss` the game
 * counts one sword test more, just before the intro's freeze; in `fire-finalboss` it shows no slots on its first ticks.
 */
export const PLAINWEAPONS_NAMED = Object.freeze({ 'fire-lightboss': 'swings', 'fire-finalboss': 'slots' });

/**
 * In `*-text-1` X is let go on the tick of the touch, which `pickupTouchRelease` is about (`fidelityPickupTouch.js`): ON here
 * whatever its default, so these comparisons ask about the weapons alone.
 */
const TOUCH = Object.freeze({ pickupTouchRelease: true });
/** The run of a recording's tape under `keys`, a menu's dead frames spent as the game spent them; `each(run)` after a tick. */
export function walkPlainWeapons(rec, src, keys = {}, each = () => {}, to = rec.tape.tick_count) {
    const holds = rec.menus?.length ? menuHolds(rec) : [];
    return withContactFidelity({ ...TOUCH, ...keys }, () => {
        const run = createRunForStaging(stagingFromTape(rec.tape), src, { capabilities: P4H_CAPABILITIES });
        for (let t = 0; t < to; t += 1) {
            for (const e of rec.tape.secondaries ?? []) if (e.t === t) run.secondaryNow(e.slot);
            run.advance(heldKeysAt(rec.tape, t));
            each(run);
            const menu = (rec.menus ?? []).findIndex((m) => m.at === t);
            if (menu >= 0) run.inventoryHold(holds[menu]);
        }
        return run;
    });
}

/**
 * `{compared, differ: {field: [ticks]}, first, error}`: every tick of a recording up to `comparedUntil` against the model
 * under `keys`. A menu's dead frames are spent as the game spent them (`menuHolds`), after that tick's row is read.
 */
export function comparePlainWeapons(rec, src, keys = {}) {
    const out = { compared: 0, differ: {}, first: {}, error: null, run: null };
    const samples = new Map(rec.samples.map((s) => [s.t, atTickEnd(rec, s)]));
    try {
        out.run = walkPlainWeapons(rec, src, keys, (run) => {
            const n = run.ticksCompleted;
            const sample = samples.get(n);
            if (!sample) return;
            const game = plainWeaponsGameRow(sample, rec.stream[n]);
            const model = plainWeaponsModelRow(run);
            out.compared += 1;
            for (const k of Object.keys(game)) {
                if (JSON.stringify(game[k]) === JSON.stringify(model[k])) continue;
                (out.differ[k] ??= []).push(n);
                out.first[k] ??= `t${n} game ${JSON.stringify(game[k])} model ${JSON.stringify(model[k])}`;
            }
        }, Math.min(rec.tape.tick_count, comparedUntil(rec.shape)));
    } catch (e) {
        out.error = e;
    }
    return out;
}
