/**
 * ⛓ SEEDLING FIDELITY BLOCKENEMIES — a pushed block against the "Enemy" bodies no key covered before: a WallFlyer
 * (L22, L25), a DarkTrap (L63, L65), a placed Grenade (L63) and a Turret (L65), recorded in the game and replayed in the
 * model (⚖ the maintainer 2026-12-25).
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, shared by its probe (`scripts/procgen/probe-seedling-podtrap.mjs
 * --table=blockenemies`) and the node rows. A shape with `stage` is played on the vanilla set with that room's entities
 * changed (level DATA, its own `set_id`); one without is the room as shipped.
 */
import { levelSourceFromAtlas } from './atlasSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { PODTRAP_PAGE, tapeShape } from './fidelityPodTrap.js';
import { stampLevelSetIdentity } from './levelSetValidator.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { mountedRecordsOf } from './wasmWalkTape.js';

export const BLOCKENEMIES_PAGE = PODTRAP_PAGE;
export const BLOCKENEMIES_WITNESS_DIR = 'blockenemies-witness';
/** The classes a recording keeps, besides the player: the blocks and the four enemies. */
export const BLOCKENEMIES_CLASSES = Object.freeze(['PushableBlock', 'PushableBlockSpear', 'WallFlyer', 'DarkTrap', 'Grenade', 'Turret']);

const shape = (name, cls, spec) => ({ cls, ...tapeShape(name, null, spec, 'blockenemies') });
const wait = (n) => [[], n];
const press = (n, key = 'primary') => [[[key], 1], wait(n)];
/** L22: the block two cells west, then the player round to its north side, over `wallflyer@64,80`. */
const overTheFlyer = [[['left'], 66], wait(10), [['right'], 13], wait(6), [['up'], 13], wait(6), [['left'], 24], wait(6)];
/** L63: one thrust west from across the pit, then the player round by the south to the cell the block left. */
const CALM = ['jellyfish', 'spinningaxe'];
const L63_EAST = { level: 63, x: 144, y: 96 };
const roundTheSouth = [[['left'], 1], wait(4), ...press(40), [['down'], 27], wait(6), [['left'], 25], wait(6), [['up'], 29], wait(6)];

export const BLOCKENEMIES_SHAPES = Object.freeze([
    // a flyer at rest on its wall, the block pushed down onto it
    shape('flyer-rests', 'WallFlyer', { boot: { level: 22, x: 116, y: 64 }, items: ['spear'],
        runs: [...overTheFlyer, [['down'], 30], wait(10)] }),
    // the same, and the flyer killed by thrusts through the block; the player leans down all the while
    shape('flyer-dies', 'WallFlyer', { boot: { level: 22, x: 116, y: 64 }, items: ['spear'],
        runs: [...overTheFlyer, [['down'], 30], ...[0, 1, 2].flatMap(() => [[['down', 'primary'], 1], [['down'], 34]]), [['down'], 60]] }),
    // two flyers launched along the block's row: one has come to rest on its far side before it is pushed that way
    shape('flyer-flies', 'WallFlyer', { boot: { level: 22, x: 96, y: 40 }, items: ['sword'],
        runs: [[['down'], 50], wait(4), [['right'], 16], wait(6), [['down'], 8], wait(6), [['left'], 80]] }),
    // the same row, entered while leaning on the block: it is gliding when the flyer flies into it
    shape('flyer-hits', 'WallFlyer', { boot: { level: 22, x: 96, y: 40 }, items: ['sword'],
        runs: [[['down'], 50], wait(4), [['right'], 11], wait(6), [['left', 'down'], 34], [['left'], 30]] }),
    // `darktrap@64,96`, three cells west of the block: two thrusts to stand beside it, two more against it
    shape('trap-stops', 'DarkTrap', { boot: L63_EAST, items: ['spear'],
        runs: [[['left'], 1], wait(4), ...press(0).slice(0, 1), [['down'], 27], wait(46), [['left'], 25], wait(6), [['up'], 29], wait(6),
            [['left'], 2], wait(4), ...press(36), ...press(36), ...press(36)] }),
    // a trap beside the block, dying from the first tick by a pole that starts lit
    shape('trap-dies', 'DarkTrap', { boot: L63_EAST, items: ['spear'], runs: [[['left'], 1], wait(4), ...[0, 1, 2, 3].flatMap(() => press(30))],
        stage: { level: 63, drop: CALM, add: [{ type: 'darktrap', x: 96, y: 96, attrs: { tag: '30' } },
            { type: 'lightpole', x: 96, y: 80, attrs: { tag: '31', invert: '1' } }] } }),
    // a turret beside the block: one thrust
    shape('turret-stops', 'Turret', { boot: { level: 65, x: 192, y: 128 }, items: ['spear'], runs: [[['left'], 1], wait(4), ...press(38)],
        stage: { level: 65, drop: [], add: [{ type: 'turret', x: 160, y: 128 }] } }),
    // a turret half beside the block, killed from below; the player is round at the block's far side before it is gone
    // (from behind the block the model's thrust does not reach a turret: its static arm keeps the slash's 16 px)
    shape('turret-dies', 'Turret', { boot: { level: 22, x: 102, y: 80 }, items: ['spear'],
        runs: [[['left'], 1], wait(3), ...press(34), ...press(0).slice(0, 1), [['right'], 7], [['up', 'right'], 2], [['up'], 9], [['left'], 60]],
        stage: { level: 22, drop: ['wallflyer', 'bob', 'rock'], add: [{ type: 'turret', x: 80, y: 72 }] } }),
    // a grenade that has landed in the block's row, until it has gone off
    shape('grenade-lies', 'Grenade', { boot: L63_EAST, items: ['spear'],
        runs: [...roundTheSouth, wait(80), [['left'], 2], wait(4), ...press(140)],
        stage: { level: 63, drop: [...CALM, 'grenade'], add: [{ type: 'grenade', x: 80, y: 96 }] } }),
    // a grenade that falls into the gliding block and lands inside it
    shape('grenade-lands', 'Grenade', { boot: L63_EAST, items: ['spear'],
        runs: [...roundTheSouth, wait(40), [['left'], 2], wait(4), ...press(140)],
        stage: { level: 63, drop: [...CALM, 'grenade'], add: [{ type: 'grenade', x: 80, y: 96 }] } }),
    // a grenade nobody has set off: it hangs in the block's row, three cells above its own
    shape('grenade-hangs', 'Grenade', { boot: L63_EAST, items: ['spear'], runs: [...roundTheSouth, [['left'], 2], wait(4), ...press(40)],
        stage: { level: 63, drop: [...CALM, 'grenade'], add: [{ type: 'grenade', x: 80, y: 144 }] } }),
    // one that falls through the block while it is pushed up
    shape('grenade-falls', 'Grenade', { boot: { level: 22, x: 96, y: 130 }, items: ['sword'], runs: [[['up'], 90], wait(40)],
        stage: { level: 22, drop: ['wallflyer', 'bob', 'rock'], add: [{ type: 'grenade', x: 96, y: 80 }] } }),
    // L63 as shipped, with the Ghost Sword from the west side: the block down two cells and east onto `grenade@128,128`.
    // `gameOnly`: the model refuses a ghost swing at this block by name.
    shape('grenade-shipped', 'Grenade', { gameOnly: true, boot: { level: 63, x: 96, y: 96 }, items: ['sword', 'ghostsword'],
        runs: [[['down'], 1], wait(3), ...press(40), [['right'], 15], wait(6), [['down'], 1], wait(3), ...press(36), [['down'], 14], wait(6),
            [['right'], 1], wait(3), ...press(120)] }),
]);
export const blockEnemiesShape = (name) => BLOCKENEMIES_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no BLOCKENEMIES shape ${name}`); })();

/** The level set a shape is played on: `vanilla` itself, or a copy with its room's entities changed and its own identity. */
export function blockEnemiesSet(vanilla, s) {
    if (!s.stage) return vanilla;
    const set = structuredClone(vanilla);
    const record = set.rooms.find((r) => r.id === s.stage.level).source.record;
    record.entities = [...record.entities.filter((e) => !s.stage.drop.includes(e.type)), ...structuredClone(s.stage.add)];
    return stampLevelSetIdentity(set, 'seedling-staged');
}
/** The model's rooms for a shape. */
export const blockEnemiesSource = (vanilla, s) => levelSourceFromAtlas(mountedRecordsOf(blockEnemiesSet(vanilla, s)));

/** The model's replay with `over` set: `rows[t]` = the player and the blocks after `t` advances, and `error` with its tick. */
export function replayBlockEnemies(s, levelSource, over) {
    const tape = s.tape();
    return withContactFidelity(over, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities: P4G_CAPABILITIES });
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits,
            blocks: [...(run.pushables ?? [])].filter(([, b]) => !b.removed).map(([id, b]) => ({ id, x: b.rect.x, y: b.rect.y })),
            flyers: run.entities('wallFlyerBodies').map((w) => ({ x: w.x, y: w.y })),
            grenades: run.placedGrenades.filter((g) => !g.removed).map((g) => ({ x: g.x, y: g.y })) });
        let error = null;
        snap();
        try {
            for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); snap(); }
        } catch (e) {
            error = { t: rows.length, message: String(e?.message ?? e) };
        }
        return { rows, error };
    });
}

const at = (r) => `${r.x},${r.y}`;
const sorted = (list) => String(list.map(at).sort());
/** The game's bodies of the classes `names` in a sample. */
export const bodiesIn = (sample, ...names) => sample.bodies.filter((b) => names.includes(b.cls));

/** The game against the model's rows, tick for tick: the ticks where the player, the damage, a block, a flyer or a grenade differs. */
export function compareBlockEnemies(rec, rows) {
    const out = { compared: 0, player: [], hits: [], blocks: [], flyers: [], grenades: [] };
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    for (const g of rec.samples) {
        const p = stream.get(g.t);
        const r = rows[g.t] ?? null;
        out.compared += 1;
        if (!r || !p || p.level !== r.level || p.x !== r.x || p.y !== r.y) out.player.push(g.t);
        if (!r || r.hits !== g.hits) out.hits.push(g.t);
        if (!r || sorted(r.blocks) !== sorted(bodiesIn(g, 'PushableBlock', 'PushableBlockSpear'))) out.blocks.push(g.t);
        if (!r || sorted(r.flyers) !== sorted(bodiesIn(g, 'WallFlyer'))) out.flyers.push(g.t);
        if (!r || sorted(r.grenades) !== sorted(bodiesIn(g, 'Grenade'))) out.grenades.push(g.t);
    }
    return out;
}
