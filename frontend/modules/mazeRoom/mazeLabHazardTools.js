/**
 * ⛓⛓ F6 lab-maze-hazards — **THE LAB'S HAZARD TOOLS**: Place where blocks sink, and (lab-maze-pull-tool) Trap that pulls you in.
 * They sit in F3's box after the mechanism tools and are armed through its tool state (`mazeLabFeatureTools.createLabFeatureTool`),
 * one tool at a time.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeHazardFeatures.applyHazardOp`'s, through the page's edit session.
 * ⛔ TEXTS: approved exactly as written (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20): S1, P1, P2 and P13
 *   here, the others in `HAZARD_TEXTS`.
 */
import { HAZARD_TEXTS, pullAt, pullItemOf } from './mazeHazardFeatures.js';

export const HAZARD_TOOL_LABELS = Object.freeze({
    sink: 'Place where blocks sink',
    pull: 'Trap that pulls you in',
    pullsWith: 'Pulls you in with',
    pullHint: 'Click a tile to add it to the trap, or to take it out.',
});

export const HAZARD_TOOLS = Object.freeze([
    Object.freeze({ kind: 'hazardSink', label: HAZARD_TOOL_LABELS.sink, glyph: '▾' }),
    Object.freeze({ kind: 'hazardPull', label: HAZARD_TOOL_LABELS.pull, glyph: '◍' }),
]);

/** One hazard tool state. `armed` is one of `HAZARD_TOOLS`' kinds, or null. */
export function createLabHazardTool() {
    const t = {
        armed: null,
        /** the item the next trap that pulls you in works with; null: none chosen yet */
        item: null,
        /** the selected trap's tile, "x,y" */
        selected: null,

        arm(kind) {
            t.armed = HAZARD_TOOLS.some((h) => h.kind === kind) ? kind : null;
            t.selected = null;
        },

        /** The selected trap `{x, y, item}`, if it is still there. */
        selectedIn(world) {
            if (t.armed !== 'hazardPull' || t.selected === null || !world) return null;
            const [x, y] = t.selected.split(',').map(Number);
            const p = pullAt(world, x, y);
            return p ? { x, y, item: pullItemOf(world, p) } : null;
        },

        /**
         * The op a click at (x, y) builds; `{refused}` with the sentence when the form is not ready for one; null when no hazard tool
         * is armed. With a trap selected, a click on any other tile but a trap's own adds it to the trap or takes it out; a click on a
         * trap selects it.
         */
        opAt(world, x, y) {
            if (t.armed === 'hazardSink') return { op: 'toggleSink', x, y };
            if (t.armed !== 'hazardPull') return null;
            const on = t.selectedIn(world);
            const here = pullAt(world, x, y);
            if (on && !here) return { op: 'togglePull', x, y, of: t.selected };
            if (here) {
                t.selected = `${x},${y}`;
                return { op: 'setPull', x, y, item: pullItemOf(world, here) };
            }
            t.selected = null;
            if (!t.item) return { refused: HAZARD_TEXTS.pullChooseItem() };
            // ⛓ the placed trap is selected, so its tiles can be changed at once
            t.selected = `${x},${y}`;
            return { op: 'setPull', x, y, item: t.item };
        },

        /** The form's change of the selected trap's item, or null with none selected. */
        changeOp(world, item) {
            const on = t.selectedIn(world);
            return on ? { op: 'setPull', x: on.x, y: on.y, item } : null;
        },
    };
    return t;
}
