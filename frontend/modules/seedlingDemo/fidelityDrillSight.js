/**
 * ⛓ SEEDLING FIDELITY DRILLSIGHT — a drill on a room's first update, recorded in the game and replayed in the model with
 * `CONTACT_FIDELITY.drillSightLineGame` on each arm (⚖ the maintainer 2026-12-27).
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, shared by its probe (`scripts/procgen/probe-seedling-podtrap.mjs
 * --table=drillsight`) and the node rows. Every shape is played on the delivered vanilla set with real damage.
 *
 *   door-*    an arrival: the player starts where a door of the game puts them (`playerx`, `playery` of that door)
 *   cross-*   the door itself is walked through, from the room before
 *   placed-*  the player starts where NO door leads: beside a drill, with a wall between them
 *   death-*   the drill kills the player, who starts the room again at its door
 */
import { withContactFidelity } from './contactFidelity.js';
import { PODTRAP_PAGE, tapeShape } from './fidelityPodTrap.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const DRILLSIGHT_PAGE = PODTRAP_PAGE;
export const DRILLSIGHT_WITNESS_DIR = 'drillsight-witness';
export const DRILLSIGHT_KEY = 'drillSightLineGame';
export const DRILLSIGHT_CLASSES = Object.freeze(['Drill', 'Bob', 'BobSoldier']);

const shape = (name, spec) => tapeShape(name, DRILLSIGHT_KEY, spec, 'drillsight');
const wait = (n) => [[], n];
const door = (name, level, x, y) => shape(`door-${name}`, { boot: { level, x, y }, runs: [wait(40)] });

export const DRILLSIGHT_SHAPES = Object.freeze([
    door('l12-l88', 88, 96, 288),
    door('l87-l88-west', 88, 32, 16),
    door('l87-l88-east', 88, 192, 16),
    door('l25-l28', 28, 96, 16),
    door('l26-l28', 28, 16, 96),
    door('l27-l28', 28, 128, 288),
    door('l30-l28', 28, 288, 16),
    door('l89-l91', 91, 16, 128),
    door('l92-l91', 91, 240, 64),
    shape('cross-l12-l88', { boot: { level: 12, x: 304, y: 24 }, runs: [[['up'], 40], wait(20)] }),
    shape('cross-l89-l91', { boot: { level: 89, x: 208, y: 24 }, items: ['feather'], runs: [[['up'], 60], wait(10)] }),
    // below the Cliff, which hides the player: the drill hops down beside them, then sees them and comes on
    shape('placed-l88-se', { boot: { level: 88, x: 166, y: 170 }, runs: [wait(60)] }),
    shape('placed-l88-ne', { boot: { level: 88, x: 144, y: 116 }, runs: [wait(60)] }),
    // the drill hops INTO the Cliff above it, and stays there with the player walking about in its range
    shape('placed-l91-east', { boot: { level: 91, x: 109, y: 64 }, runs: [wait(20), [['down'], 18], [['left'], 30], wait(20)] }),
    shape('placed-l91-north', { boot: { level: 91, x: 80, y: 40 }, runs: [wait(20), [['right'], 45], [['down'], 40], [['left'], 30], wait(40)] }),
    shape('death-l88', { boot: { level: 88, x: 96, y: 288 }, health: 0, runs: [[['up'], 110], [['up', 'right'], 30], wait(120)] }),
]);
export const drillSightShape = (name) => DRILLSIGHT_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no DRILLSIGHT shape ${name}`); })();

/** The model's replay with `over` set: `rows[t]` = the player and the drills after `t` advances, and `error` with its tick. */
export function replayDrillSight(s, levelSource, over) {
    const tape = s.tape();
    return withContactFidelity(over, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities: P4G_CAPABILITIES });
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits,
            drills: (run.drills?.bodies ?? []).filter((d) => !d.removed).map((d) => ({ x: d.x, y: d.y, anim: d.anim })) });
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

const at = (d) => `${d.x},${d.y},${d.anim}`;
export const drillsIn = (sample) => sample.bodies.filter((b) => b.cls === 'Drill');

/** The game against the model's rows, tick for tick: the ticks where the player, the damage or a drill differs. */
export function compareDrillSight(rec, rows) {
    const out = { compared: 0, player: [], hits: [], drills: [] };
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    for (const g of rec.samples) {
        const p = stream.get(g.t);
        const r = rows[g.t] ?? null;
        out.compared += 1;
        if (!r || !p || p.level !== r.level || p.x !== r.x || p.y !== r.y) out.player.push(g.t);
        if (!r || r.hits !== g.hits) out.hits.push(g.t);
        if (!r || String(r.drills.map(at).sort()) !== String(drillsIn(g).map(at).sort())) out.drills.push(g.t);
    }
    return out;
}
