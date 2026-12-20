/**
 * ⛓⛓ F5 lab-maze-mechanisms — **THE LAB'S MECHANISM TOOLS**: Button, Door and One-sided lock. They sit in F3's box beside the
 * strike tools and are armed through its tool state (`mazeLabFeatureTools.createLabFeatureTool`), one tool at a time.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeMechanisms.applyMechanismOp`'s, through the page's edit session.
 * ⛔ THE OP IS CLOSED HERE: ids are resolved off the world before the op is built.
 * ⛔ TEXTS: M1–M5 and M18 are here, the ops' in `MECHANISM_TEXTS`; all approved exactly as written (⚖ the maintainer
 *   51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17). `Signal`, `new signal`, `same as …` and `Other item…` are F4's.
 * ⛓ The Button tool replaces the older Button brush in the lab's two palettes (⚖ 1f216e17 Q3): `LAB_PALETTE_ENTRIES`. The Maze Room
 *   panel keeps the brush, and its op replays as before.
 */
import { actionItems, getButton } from './mazeRoomEngine.js';
import { PALETTE_ENTRIES, PALETTE_TYPES, indexOfGuardId } from './mazeRoomEditor.js';
import {
    MECHANISM_SAID, MECHANISM_TEXTS, freshName, nextButtonId, nextDoorId, nextLockId, senderNames, signalSources,
} from './mazeMechanisms.js';
import { signalNames, thingAt } from './mazeStrikeFeatures.js';
import { STRIKE_TOOL_LABELS, waitingFor } from './mazeLabStrikeTools.js';

/** ⛓ M1–M5. */
export const MECHANISM_TOOL_LABELS = Object.freeze({
    button: 'Button',
    held: 'Held down',
    latched: 'Stays down',
    door: 'Door',
    lock: 'One-sided lock',
    opensFrom: 'Opens from',
    openedBy: 'Opened by',
});

export const MECHANISM_TOOLS = Object.freeze([
    Object.freeze({ kind: 'mechButton', label: MECHANISM_TOOL_LABELS.button, glyph: '◉' }),
    Object.freeze({ kind: 'mechDoor', label: MECHANISM_TOOL_LABELS.door, glyph: '▯' }),
    Object.freeze({ kind: 'mechLock', label: MECHANISM_TOOL_LABELS.lock, glyph: '◧' }),
]);

/** ⛓ The lab's palette: the room palette without the older Button brush. */
export const LAB_PALETTE_ENTRIES = Object.freeze(PALETTE_ENTRIES.filter((e) => e.type !== PALETTE_TYPES.BUTTON));

/**
 * What a button may send: a new signal, or one the room already has, less a lab-made lock's own name (its lock would then open
 * from anywhere) and, for a button that stays down, a pulser's (the engine refuses it). `on`, the selected button, is not named
 * as a sender of its own signal; with nothing else on that signal, its first choice is the signal it has. While something waits
 * for its signal and nothing else sends it, that signal is the only choice: to rewire, erase the button and place it again.
 */
export function buttonSignalChoices(world, latch, on = null) {
    const pulsers = new Set((world?.pulsers ?? []).map((p) => p?.token));
    const signals = [];
    for (const s of signalSources(world)) if (s.kind !== 'lock' && !signals.includes(s.signal)) signals.push(s.signal);
    for (const s of [...Object.values(world?.trapLib ?? {}).map((t) => t?.active), ...pulsers]) if (s && !signals.includes(s)) signals.push(s);
    const self = on ? thingAt(MECHANISM_SAID.button, `${on.x},${on.y}`) : null;
    const shared = signals.filter((s) => !(latch && pulsers.has(s)))
        .map((s) => ({ value: s, names: [...new Set([...waitingFor(world, s), ...signalSources(world).filter((c) => c.signal === s).map((c) => c.name)])].filter((n) => n !== self) }))
        .filter((c) => c.names.length > 0);
    const own = on && !shared.some((c) => c.value === on.signal) ? on.signal : null;
    // ⛓ F4's "is gone" line would be false for a button that is still there, so its signal stays while something waits for it alone
    if (on && waitingFor(world, on.signal).length > 0 && !signalSources(world).some((s) => s.signal === on.signal && s.name !== self)) {
        return [{ value: on.signal, label: STRIKE_TOOL_LABELS.sameSignal(waitingFor(world, on.signal).join(', ')) }];
    }
    return [{ value: own, label: STRIKE_TOOL_LABELS.newSignal },
        ...shared.map(({ value, names }) => ({ value, label: STRIKE_TOOL_LABELS.sameSignal(names.join(', ')) }))];
}

/** What a door may be opened by: each signal something in the room sends, named by its senders. */
export function doorSourceChoices(world) {
    const seen = new Set();
    return signalSources(world).filter((s) => !seen.has(s.signal) && seen.add(s.signal))
        .map((s) => ({ value: s.signal, label: senderNames(world, s.signal) }));
}

/** The items a lock may be opened by: the room's own, less the names that are signals. */
export function lockItemChoices(world) {
    const signals = world ? signalNames(world) : new Set();
    return [...new Set([...Object.keys(world?.itemLib ?? {}), ...Object.values(world?.actionLib ?? {}).flatMap((a) => actionItems(a))])]
        .filter((n) => !signals.has(n)).sort();
}

/** One mechanism tool state. `armed` is one of `MECHANISM_TOOLS`' kinds, or null. */
export function createLabMechanismTool() {
    const t = {
        armed: null,
        latch: false,
        /** the signal the next button sends; null: a new one */
        signal: null,
        /** the signal the next door opens on */
        source: null,
        item: null,
        side: 'N',
        /** the selected button's tile, "x,y" */
        selected: null,

        arm(kind) {
            t.armed = MECHANISM_TOOLS.some((m) => m.kind === kind) ? kind : null;
            t.selected = null;
        },

        /** The selected button, if it is still there: `{x, y, id, latch, signal}`. */
        selectedIn(world) {
            if (t.selected === null || !world) return null;
            const [x, y] = t.selected.split(',').map(Number);
            const id = getButton(world, x, y);
            const entry = world.buttonLib?.[id];
            if (!entry || indexOfGuardId(id) !== null) return null;
            return { x, y, id, latch: entry.latch !== undefined, signal: entry.holds };
        },

        /** The source the next door opens on: the chosen one while the room has it, else the first. */
        sourceIn(world) {
            const choices = doorSourceChoices(world);
            return (choices.find((c) => c.value === t.source) ?? choices[0])?.value ?? null;
        },

        /** The op a click at (x, y) builds; `{refused}` with the sentence when the form is not ready for one; null unarmed. */
        opAt(world, x, y) {
            if (t.armed === 'mechButton') {
                const on = getButton(world, x, y);
                if (on && world.buttonLib?.[on] && indexOfGuardId(on) === null) {
                    t.selected = `${x},${y}`;
                    const { id, latch, signal } = t.selectedIn(world);
                    return { op: 'setMechButton', x, y, id, latch, signal };
                }
                t.selected = null;
                return { op: 'setMechButton', x, y, id: nextButtonId(world), latch: t.latch, signal: t.signal };
            }
            if (t.armed === 'mechDoor') {
                const signal = t.sourceIn(world);
                return signal === null ? { refused: MECHANISM_TEXTS.nothingToHear() } : { op: 'setSignalDoor', x, y, id: nextDoorId(world), signal };
            }
            if (t.armed === 'mechLock') {
                if (!t.item) return { refused: MECHANISM_TEXTS.chooseItem() };
                return { op: 'setSidedLock', x, y, id: nextLockId(world), side: t.side, item: t.item };
            }
            return null;
        },

        /** The form's change of the selected button: `{latch}`, or `{signal}` (null: a new one). */
        changeOp(world, change) {
            const on = t.selectedIn(world);
            if (!on) return null;
            const { x, y, id, latch, signal } = on;
            const op = { op: 'setMechButton', x, y, id, latch, signal, ...change };
            return op.signal === null ? { ...op, signal: freshName(world, `${id}_held`) } : op;
        },
    };
    return t;
}

