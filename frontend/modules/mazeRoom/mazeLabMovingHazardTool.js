/**
 * mazeRoom/mazeLabMovingHazardTool — **THE LAB'S "Moving hazard" TOOL** (lab-moving-hazards; ⚖ the maintainer 2026-12-24,
 * a76df6fc: the labels, the list and the note exactly as written). Choose a path, click the tile where it starts. It sits in F3's
 * box after the tools for sinks and pulls and is armed through its tool state (`mazeLabFeatureTools`).
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeMovingHazards.applyMovingHazardOp`'s, through the page's session.
 * ⛔ THE LIST IS DERIVED from `hazardPathGen`: its lengths, and for a circle every rectangle whose edge has that many tiles.
 */
import { HAZARD_SHAPE_LINEAR, HAZARD_SHAPE_LOOP, LINEAR_LENGTHS, LOOP_LENGTHS } from '../shared/procgen/contentModules/hazardPathGen.js';
import { HAZARD_DIRS, loopHeight } from './mazeMovingHazards.js';

export const MOVING_HAZARD_LABELS = Object.freeze({
    tool: 'Moving hazard',
    path: 'Path',
    goes: 'Goes',
    line: (length) => `${length} tiles, back and forth`,
    circle: (length, width, height) => `${length} tiles in a circle (${width} × ${height})`,
    note: 'Hazards stand still when you walk here in the lab. They move when you play the room.',
});

export const MOVING_HAZARD_TOOL = Object.freeze({ kind: 'movingHazard', label: MOVING_HAZARD_LABELS.tool, glyph: '◈' });

/** The widths a circle of `length` tiles can have: the squarest first, then the widest. */
const widthsOf = (length) => {
    const off = (w) => Math.abs(w - loopHeight(length, w));
    return Array.from({ length }, (_, w) => w).filter((w) => w >= 2 && loopHeight(length, w) >= 2).sort((a, b) => off(a) - off(b) || b - a);
};

/** The paths offered, in the list's order: `{value: {shape, length, width?}, label}`. */
export const HAZARD_PATHS = Object.freeze([
    ...LINEAR_LENGTHS.map((length) => ({ value: { shape: HAZARD_SHAPE_LINEAR, length }, label: MOVING_HAZARD_LABELS.line(length) })),
    ...LOOP_LENGTHS.flatMap((length) => widthsOf(length).map((width) => ({
        value: { shape: HAZARD_SHAPE_LOOP, length, width }, label: MOVING_HAZARD_LABELS.circle(length, width, loopHeight(length, width)),
    }))),
]);

export function createLabMovingHazardTool() {
    const t = {
        /** `'movingHazard'` or null */
        armed: null,
        /** one of `HAZARD_PATHS`' values */
        path: HAZARD_PATHS[0].value,
        /** the way a path back and forth goes */
        dir: 'E',

        arm(kind) { t.armed = kind === MOVING_HAZARD_TOOL.kind ? kind : null; },

        /** Does the chosen path need a direction? A circle has none. */
        hasDir: () => t.path.shape === HAZARD_SHAPE_LINEAR,

        /** The op a click at (x, y) builds, or null when the tool is not armed. */
        opAt(_world, x, y) {
            return t.armed === null ? null : { op: 'setMovingHazard', x, y, ...t.path, ...(t.hasDir() ? { dir: t.dir } : {}) };
        },
    };
    return t;
}

/** What `Goes` offers. */
export const HAZARD_DIR_CHOICES = Object.freeze(HAZARD_DIRS.map((d) => ({ value: d, label: d })));
