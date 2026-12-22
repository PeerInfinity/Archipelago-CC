/**
 * ⛓ SEEDLING FIDELITY PULSERSEAL — a Pulser through a SEAL PIECE's dead frames: the staged room and its control
 * (`pulserDeadFrameUpdate`'s one unwitnessed span; wave 69's mutant list named it: "no witness pairs a Pulser with a
 * seal piece"). Built on DEADFRAME2's staging (`fidelityDeadFrame2.js`): L38 stripped to its two teleporters and
 * `lightalpha`, plus the shape's entities.
 *
 * `pulser@112,48` is latched from the boot by the ButtonRoom under the player. The player walks up into `chest@64,32`
 * (its seal piece meets the player; 331 dead frames), back down and right into the ring, so the tick of each knockback
 * is the Pulser's phase. The control is the same tape in the same room without the chest: the same walk, no dead frame.
 */
import { df2ShapeTape, df2StagedRecord, replayDeadFrame2 } from './fidelityDeadFrame2.js';

const LATCHED = [
    { type: 'buttonroom', x: 64, y: 48, attrs: { tset: '5', tag: '21', flip: '0', room: '-1' } },
    { type: 'pulser', x: 112, y: 48, attrs: { tset: '5' } },
];
const CHEST = { type: 'chest', x: 64, y: 32, attrs: { tag: '24' } };
const boot = { x: 64, y: 48 };
const steps = () => [[['up'], 12], [['down'], 14], [['right'], 140], [[], 160]];

export const PULSER_SEAL_SHAPES = Object.freeze([
    { name: 'p-seal', base: { boot, entities: [...LATCHED, CHEST] }, steps },
    { name: 'p-seal-ctl', base: { boot, entities: LATCHED }, steps },
]);
export const pulserSealShape = (name) => PULSER_SEAL_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no PULSERSEAL shape ${name}`); })();

/** The model's replay of one shape on `levelSource` (the set the game mounted), under the switches in force. */
export const replayPulserSeal = (root, shape, levelSource) =>
    replayDeadFrame2(df2ShapeTape(root, shape), (n) => df2StagedRecord(levelSource(n), shape));

/**
 * The game's player stream against the model's rows, every tick: `{compared, bad: [t…], worstPx}`. `stream[t]` and
 * `rows[t]` are both the player after `t` advances.
 */
export function comparePulserSeal(stream, rows) {
    const bad = [];
    let worst = 0;
    const n = Math.min(stream.length, rows.length);
    for (let t = 0; t < n; t += 1) {
        const d = Math.max(Math.abs(stream[t].x - rows[t].x), Math.abs(stream[t].y - rows[t].y));
        if (d > 0) bad.push(t);
        worst = Math.max(worst, d);
    }
    return { compared: n, bad, worstPx: Math.round(worst * 100) / 100 };
}

/** The first tick of each knockback: the walk right never moves the player left, so a leftward start is a pulse hit. */
export function knockTicks(stream) {
    const left = (t) => t > 0 && t < stream.length && stream[t].x < stream[t - 1].x;
    return stream.map((_, t) => t).filter((t) => left(t) && !left(t - 1));
}
