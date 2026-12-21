/**
 * ⛓⛓ F6 lab-maze-hazards — **THE LAB'S HAZARD TOOLS**: Place where blocks sink. It sits in F3's box after the mechanism tools and
 * is armed through its tool state (`mazeLabFeatureTools.createLabFeatureTool`), one tool at a time.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeHazardFeatures.applyHazardOp`'s, through the page's edit session.
 * ⛔ TEXTS: approved exactly as written (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20).
 */
export const HAZARD_TOOL_LABELS = Object.freeze({ sink: 'Place where blocks sink' });

export const HAZARD_TOOLS = Object.freeze([
    Object.freeze({ kind: 'hazardSink', label: HAZARD_TOOL_LABELS.sink, glyph: '▾' }),
]);

/** One hazard tool state. `armed` is one of `HAZARD_TOOLS`' kinds, or null. */
export function createLabHazardTool() {
    const t = {
        armed: null,
        arm(kind) { t.armed = HAZARD_TOOLS.some((h) => h.kind === kind) ? kind : null; },
        /** The op a click at (x, y) builds, or null when no hazard tool is armed. */
        opAt(_world, x, y) { return t.armed === 'hazardSink' ? { op: 'toggleSink', x, y } : null; },
    };
    return t;
}
