/**
 * ⛓⛓ F3 lab-maze-exits-entry-gates — **THE LAB'S EXIT AND ENTRY-GATE TOOLS** (⚖ the maintainer dabab599 Q4: the labels #8).
 *
 * Two tools beside the room palette, in the lab (`mazeLabView` mounts them in their OWN box: the browser rows enumerate
 * `#labPalette` one button per `PALETTE_ENTRIES` row):
 *
 *  · **Exit (interior)** — click an empty floor cell to place a new interior exit; click an interior exit to select it;
 *    with one selected, click an empty floor cell to MOVE it (its `exit_id` kept, so the set's links follow it).
 *    **Delete exit** deletes the selected one.
 *  · **Entry gate** — a direction (entering this cell moving N/E/S/W) and a gate (one of the room's `obstacleLib` ids,
 *    or "one-way (no entry)" = `gate: null`); a click sets that cell's gate for that direction, and a click on a cell
 *    already holding exactly that gate removes it.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE. Every edit is `mazeRoomEditor.applyEditOp`'s (`setExit`, `clearExit`,
 *   `setEntryGate`, `clearEntryGate`), reached through the page's edit session like any palette press — so a replay,
 *   an undo and a refusal are the editor's, verbatim. The tool's only state is what is armed and selected.
 * ⛔ THE OP IS CLOSED HERE: a new exit's id is resolved off the world (`nextFreeExitId`) before the op is built, so the
 *   tool can select what it placed and a replay places the same exit.
 */
import { EDIT_OPS, nextFreeExitId } from './mazeRoomEditor.js';
import { getExitAt } from './mazeRoomEngine.js';
import { exitPocketSentence, exitPocketsOf } from './mazeExitPocket.js';
import { nameWithId } from './mazeLabNames.js';
import { createLabHazardTool } from './mazeLabHazardTools.js';
import { createLabMovingHazardTool } from './mazeLabMovingHazardTool.js';
import { createLabMechanismTool } from './mazeLabMechanismTools.js';
import { createLabStrikeTool } from './mazeLabStrikeTools.js';
import { createLabRuleLockTool } from './mazeLabRuleLockTools.js';
import { ownGateIds } from './mazeMechanisms.js';

/** ⛓ The labels (⚖ the maintainer dabab599 Q4, § 6 #8), pinned by exact text. */
export const FEATURE_TOOL_LABELS = Object.freeze({
    exit: 'Exit (interior)',
    gate: 'Entry gate',
    deleteExit: 'Delete exit',
    oneWay: 'one-way (no entry)',
    dirHint: 'entering this cell moving',
});

/** ⛓ The two tools, in their box's order. */
export const FEATURE_TOOLS = Object.freeze([
    Object.freeze({ kind: 'exit', label: FEATURE_TOOL_LABELS.exit, glyph: '⊚' }),
    Object.freeze({ kind: 'gate', label: FEATURE_TOOL_LABELS.gate, glyph: '⇥' }),
]);

export const GATE_DIRS = Object.freeze(['N', 'E', 'S', 'W']);

/** The ops this file builds — each one is in the editor's `EDIT_OPS` (pinned by the test). */
export const FEATURE_OPS = Object.freeze(['setExit', 'clearExit', 'setEntryGate', 'clearEntryGate']);

/** The gate choices a room offers: its `obstacleLib` ids (⛓ F5: less a lab-made lock's own gate), then one-way (`null`). */
export function gateChoicesOf(world) {
    const own = ownGateIds(world?.obstacleLib);
    return [...Object.keys(world?.obstacleLib ?? {}).filter((id) => !own.has(id)).sort().map((id) => ({ value: id, label: nameWithId(world.obstacleLib, id) })),
        { value: null, label: FEATURE_TOOL_LABELS.oneWay }];
}

/** The interior exit `id` of `world`, or null (an edge exit, or none). */
const interiorExit = (world, id) => {
    const e = id === null ? undefined : world?.exits?.get(id);
    return e && e.side === null ? e : null;
};

/**
 * One tool state for one room editor (the EDIT arm's, and the SET arm's open room). Not a session: it holds no edit.
 */
export function createLabFeatureTool() {
    const t = {
        /** `'exit' | 'gate'`, one of F4's `STRIKE_TOOLS`, F5's `MECHANISM_TOOLS`, F6's `HAZARD_TOOLS`, `MOVING_HAZARD_TOOL` or F8's `RULE_LOCK_TOOL` kinds, or null */
        armed: null,
        /** ⛓ F4 — the strike tools' own state (`mazeLabStrikeTools`), armed through this one: one tool at a time */
        strike: createLabStrikeTool(),
        /** ⛓ F5 — the mechanism tools' own state (`mazeLabMechanismTools`), armed the same way */
        mechanism: createLabMechanismTool(),
        /** ⛓ F6 — the hazard tools' own state (`mazeLabHazardTools`), armed the same way */
        hazard: createLabHazardTool(),
        /** the state of "Moving hazard" (`mazeLabMovingHazardTool`), armed the same way */
        movingHazard: createLabMovingHazardTool(),
        /** ⛓ F8 — the state of "Lock with a rule" (`mazeLabRuleLockTools`), armed the same way */
        ruleLock: createLabRuleLockTool(),
        /** the selected interior exit's id */
        selectedExit: null,
        dir: 'N',
        /** an `obstacleLib` id, or null = one-way */
        gate: null,

        arm(kind) {
            t.strike.arm(kind);
            t.mechanism.arm(kind);
            t.hazard.arm(kind);
            t.movingHazard.arm(kind);
            t.ruleLock.arm(kind);
            t.armed = kind === 'exit' || kind === 'gate' ? kind : t.strike.armed ?? t.mechanism.armed ?? t.hazard.armed ?? t.movingHazard.armed ?? t.ruleLock.armed;
            if (t.armed !== 'exit') t.selectedExit = null;
        },

        /** The selected exit, if it still is an interior exit of `world` (an undo may have removed it). */
        selectedIn(world) {
            return interiorExit(world, t.selectedExit);
        },

        /**
         * ⛓ The op a click at (x, y) builds, or null when no tool is armed. The exit tool SELECTS as it builds: a click
         * on an interior exit selects it (its op names its own cell: the editor reports it already there), and a
         * placed exit is selected.
         */
        opAt(world, x, y) {
            if (t.armed === 'exit') {
                const at = getExitAt(world, x, y);
                if (at) {
                    if (at.side === null) t.selectedExit = at.exit_id;
                    return { op: 'setExit', x, y, exit_id: at.exit_id };
                }
                const id = t.selectedIn(world)?.exit_id ?? nextFreeExitId(world);
                t.selectedExit = id;
                return { op: 'setExit', x, y, exit_id: id };
            }
            if (t.armed === 'gate') {
                const key = `${x},${y},${t.dir}`;
                if (world?.entryGates?.has(key) && world.entryGates.get(key) === t.gate) {
                    return { op: 'clearEntryGate', x, y, dir: t.dir };
                }
                return { op: 'setEntryGate', x, y, dir: t.dir, gate: t.gate };
            }
            return t.strike.opAt(world, x, y) ?? t.mechanism.opAt(world, x, y) ?? t.hazard.opAt(world, x, y) ?? t.movingHazard.opAt(world, x, y) ?? t.ruleLock.opAt(world, x, y);
        },

        /** ⛓ Delete exit: the op that deletes the selected interior exit, or null when none is selected. */
        deleteOp(world) {
            const e = t.selectedIn(world);
            if (!e) return null;
            t.selectedExit = null;
            return { op: 'clearExit', x: e.x, y: e.y };
        },
    };
    return t;
}

/**
 * ⛓ D3 after an exit or gate op (design-14 #5): the room's first exit pocket, in `exitPocketSentence`'s words with
 * the ⚠ prefix, or null. Read-only; saves and play keep D3's own won't-play gate.
 */
export function featurePocketWarning(world, op) {
    if (!op || !FEATURE_OPS.includes(op.op)) return null;
    const p = exitPocketsOf(world)[0];
    return p ? `⚠ ${exitPocketSentence(p)}` : null;
}

/** ⛓ Every op this file builds is the editor's (asserted at load, so a renamed op fails here, not at a click). */
for (const op of FEATURE_OPS) {
    if (!EDIT_OPS.includes(op)) throw new Error(`mazeLabFeatureTools: "${op}" is not one of the editor's EDIT_OPS`);
}
