/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — a lava trap's tongue ride in Levels 108, 77, 78 and 80, recorded in the game (⚖ the maintainer
 * 2026-12-27), and the model's replay of each (`CONTACT_FIDELITY.lavaTrapTongue`, OFF).
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=lavatongue` on the delivered vanilla set with real damage. Level 108 has beam towers, so each tape declares the
 * game clock (`time`). `trap`: the centre of the trap a shape is about first.
 *
 *   ride         the Dark Suit over the first pit, from before the grab to past the release
 *   beam-order   two pulls. Second trap: the beam comes on where ONE tick of update order (tower before trap, or trap
 *                before tower) decides hit or no hit. Third trap: the beam hits the player while the tongue holds them
 *   no-suit      the same grab as `ride` without the suit
 *   crossing     from the room's door over all three pits to the other door
 *   held-keys    `ride` with up and right held from before the grab until just before the release
 *   kill-held    the wand kills the first trap while it holds the player, who then stands on a pit, rides the second trap and
 *                steps onto a pit; after that death the same kill again, over pits to the door, and a pit in the next room
 *   menu-held    Level 80, the V menu twice: opened in mid-pull and kept up past the release, and opened in reach of the trap
 *                before it grabs. `menus`: the tick V is let go on, and how many frozen frames the menu stays up
 *   l*-ride      one trap of Levels 77, 78 and 80 with the suit; the key is let go before the release
 *   l*-no-suit   the same tape without it
 */
import { withContactFidelity } from './contactFidelity.js';
import { PODTRAP_PAGE, tapeShape } from './fidelityPodTrap.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const LAVATONGUE_KEY = 'lavaTrapTongue';

export const LAVATONGUE_PAGE = PODTRAP_PAGE;
export const LAVATONGUE_WITNESS_DIR = 'lavatongue-witness';
export const LAVATONGUE_CLASSES = Object.freeze(['LavaTrap', 'LavaRunner']);

const shape = (name, spec) => tapeShape(name, null, { time: 1000, ...spec }, 'lavatongue');
const wait = (n) => [[], n];
const down = (n) => [['down'], n];
const SUIT = ['darksuit'];
const up = (n) => [['up'], n];
const ABOVE_FIRST = { level: 108, x: 128, y: 32 };
const ON_FIRST = { level: 108, x: 128, y: 80 };
const FIRST = { x: 136, y: 88 };
const SECOND = { x: 136, y: 136 };
/** Six wand shots at the first trap from above it; the sixth lands while its tongue holds the player. */
const killHeld = [down(2), wait(20), ...Array(5).fill([[['primary'], 1], [[], 32]]).flat(), down(9), [['down', 'primary'], 1]];

export const LAVATONGUE_SHAPES = Object.freeze([
    shape('ride', { trap: FIRST, boot: ABOVE_FIRST, items: SUIT, runs: [wait(30), down(28), wait(25)] }),
    shape('beam-order', { trap: SECOND, boot: ON_FIRST, items: SUIT, runs: [wait(62), down(26), wait(91), down(34), wait(20)] }),
    shape('no-suit', { trap: FIRST, boot: ABOVE_FIRST, runs: [wait(30), down(28), wait(60)] }),
    shape('crossing', { trap: FIRST, boot: { level: 108, x: 16, y: 32 }, items: SUIT,
        runs: [wait(10), [['right'], 85], down(125), [['right'], 80], wait(5)] }),
    ...[['l77', { x: 104, y: 200 }, { level: 77, x: 96, y: 240 }, 'up'], ['l78', { x: 152, y: 56 }, { level: 78, x: 192, y: 48 }, 'left'],
        ['l80', { x: 40, y: 232 }, { level: 80, x: 32, y: 272 }, 'up']].flatMap(([room, trap, boot, key]) => [['ride', SUIT], ['no-suit', []]]
        .map(([end, items]) => shape(`${room}-${end}`, { trap, boot, items, runs: [wait(4), [[key], 20], wait(20)] }))),
    shape('held-keys', { trap: FIRST, boot: ABOVE_FIRST, items: SUIT,
        runs: [wait(30), down(15), [['left'], 3], [['up', 'right'], 6], wait(30)] }),
    shape('kill-held', { trap: FIRST, boot: ABOVE_FIRST, time: 1040, items: ['wand', ...SUIT],
        runs: [...killHeld, wait(44), [['left'], 8], wait(4), [['right'], 8], down(50), wait(16), [['left'], 18], wait(39),
            ...killHeld, wait(12), [['left'], 70], up(26), wait(6), up(12), wait(6), down(22), [['left'], 46], wait(6), up(30), wait(12)] }),
    shape('menu-held', { trap: { x: 40, y: 232 }, boot: { level: 80, x: 32, y: 272 }, items: ['sword', 'fire', ...SUIT],
        menus: [{ at: 21, frames: 30 }, { at: 80, frames: 40 }],
        runs: [up(19), [['up', 'inventory'], 2], up(1), wait(4), down(26), wait(10), up(16), [['up', 'inventory'], 2], up(1), wait(25)] }),
]);
export const lavaTongueShape = (name) => LAVATONGUE_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no LAVATONGUE shape ${name}`); })();

/** A run of a shape's tape under the key's value, at tick 0. ⚠ Advance it under the same value (`withContactFidelity`). */
export const lavaTongueRun = (s, levelSource, over = {}) => createRunForStaging({ ...stagingFromTape(s.tape()), ...over },
    levelSource, { capabilities: P4G_CAPABILITIES });

/**
 * The model's replay with the key `on` or off: `rows[t]` after `t` advances, and `error` with the tick it was thrown on.
 * `holds`: the frozen frames of each of the shape's `menus` as the game spent them. The game writes a tick's place down
 * after the menu it opens has closed, so that row's `x`/`y` are read after the hold and the rest before it.
 */
export function replayLavaTongue(s, levelSource, on, holds = []) {
    const tape = s.tape();
    return withContactFidelity({ [LAVATONGUE_KEY]: on }, () => {
        const run = lavaTongueRun(s, levelSource);
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits,
            timer: run.damage.hitsTimer, traps: run.entities('lavaTraps') });
        let error = null;
        snap();
        try {
            for (let t = 0; t < tape.tick_count; t += 1) {
                run.advance(heldKeysAt(tape, t));
                snap();
                const menu = (s.menus ?? []).findIndex((m) => m.at === t);
                if (menu < 0) continue;
                run.inventoryHold(holds[menu]);
                Object.assign(rows.at(-1), { x: run.state.x, y: run.state.y });
            }
        } catch (e) {
            error = { t: rows.length, message: String(e?.message ?? e) };
        }
        return { rows, error, events: run.tongueEvents };
    });
}
/** The frozen frames the game spent behind each menu of a recording. */
export const menuHolds = (rec) => (rec.menus ?? []).map((m) => rec.frozen.filter((f) => f.t === m.at + 1).at(-1).k);

/**
 * The game against the model's rows, every tick from the first advance: the ticks where the player's room, exact place,
 * damage or hit timer differs; and as `held` those where a trap holds the player with its mouth open in the game, or keeps
 * it shut into the next tick with no hold in the model (a launch that misses shuts it for one). A tick the model has no row for differs in all of them.
 */
export function compareLavaTongue(rec, rows) {
    const out = { compared: 0, player: [], hits: [], timer: [], held: [] };
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    const shut = (g) => new Set((g?.bodies ?? []).filter((b) => b.cls === 'LavaTrap' && b.anim === 'chomp').map((b) => `${b.x},${b.y}`));
    rec.samples.forEach((g, i) => {
        const p = stream.get(g.t);
        const r = rows[g.t] ?? null;
        out.compared += 1;
        if (!r || !p || p.level !== r.level || p.x !== r.x || p.y !== r.y) out.player.push(g.t);
        if (!r || r.hits !== g.hits) out.hits.push(g.t);
        if (!r || r.timer !== g.timer) out.timer.push(g.t);
        const next = shut(rec.samples[i + 1]);
        const now = shut(g);
        const model = new Set((r?.traps ?? []).filter((t) => t.holds).map((t) => `${t.x},${t.y}`));
        if ([...model].some((k) => !now.has(k)) || [...now].some((k) => next.has(k) && !model.has(k))) out.held.push(g.t);
    });
    return out;
}
