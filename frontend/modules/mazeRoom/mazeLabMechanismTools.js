/**
 * ⛓⛓ F5 lab-maze-mechanisms — **THE LAB'S MECHANISM TOOLS**: Button, Door, One-sided lock, Arrow trap and Pulser. They sit in F3's box beside the
 * strike tools and are armed through its tool state (`mazeLabFeatureTools.createLabFeatureTool`), one tool at a time.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeMechanisms.applyMechanismOp`'s, through the page's edit session.
 * ⛔ THE OP IS CLOSED HERE: ids are resolved off the world before the op is built.
 * ⛔ TEXTS: M1–M10 are here, the ops' in `MECHANISM_TEXTS`; all approved exactly as written (⚖ the maintainer
 *   51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17). `Signal`, `new signal`, `same as …` and `Other item…` are F4's.
 * ⛓ The Button tool replaces the older Button brush in the lab's two palettes (⚖ 1f216e17 Q3): `LAB_PALETTE_ENTRIES`. The Maze Room
 *   panel keeps the brush, and its op replays as before.
 */
import { actionItems, getButton, isFloor } from './mazeRoomEngine.js';
import { PALETTE_ENTRIES, PALETTE_TYPES, indexOfGuardId } from './mazeRoomEditor.js';
import {
    LOCK_SIDES, MECHANISM_SAID, MECHANISM_TEXTS, freshName, laneFrom, nextButtonId, nextDoorId, nextLockId, nextTrapId, pulserAt, reachFrom, senderNames,
    signalSources, strikeSends, trapAt,
} from './mazeMechanisms.js';
import { signalNames, thingAt } from './mazeStrikeFeatures.js';
import { STRIKE_TOOL_LABELS, waitingFor } from './mazeLabStrikeTools.js';

/** ⛓ M1–M10. */
export const MECHANISM_TOOL_LABELS = Object.freeze({
    button: 'Button',
    held: 'Held down',
    latched: 'Stays down',
    door: 'Door',
    lock: 'One-sided lock',
    opensFrom: 'Opens from',
    openedBy: 'Opened by',
    trap: 'Arrow trap',
    fires: 'Fires',
    whileOn: 'while the signal is on',
    unlessOn: 'unless the signal is on',
    arrowsFly: 'Arrows fly',
    pulser: 'Pulser',
    listensTo: 'Listens to',
});

export const MECHANISM_TOOLS = Object.freeze([
    Object.freeze({ kind: 'mechButton', label: MECHANISM_TOOL_LABELS.button, glyph: '◉' }),
    Object.freeze({ kind: 'mechDoor', label: MECHANISM_TOOL_LABELS.door, glyph: '▯' }),
    Object.freeze({ kind: 'mechLock', label: MECHANISM_TOOL_LABELS.lock, glyph: '◧' }),
    Object.freeze({ kind: 'mechTrap', label: MECHANISM_TOOL_LABELS.trap, glyph: '➳' }),
    Object.freeze({ kind: 'mechPulser', label: MECHANISM_TOOL_LABELS.pulser, glyph: '◎' }),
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

/** What a door may be opened by, and what an arrow trap may listen to: each signal something in the room sends, named by its senders. */
export function doorSourceChoices(world) {
    const seen = new Set();
    return signalSources(world).filter((s) => !seen.has(s.signal) && seen.add(s.signal))
        .map((s) => ({ value: s.signal, label: senderNames(world, s.signal) }));
}

/**
 * What a pulser may listen to: the same, less a rope's or pole's signal (the engine refuses it). ⛓ A button that stays down is offered,
 * and refused by name at the press (M22).
 */
export const pulserSourceChoices = (world) => doorSourceChoices(world).filter((c) => !strikeSends(world, c.value));
const staysDown = (world, signal) => Object.values(world?.buttonLib ?? {}).some((e) => e?.holds === signal && e.latch !== undefined);

const sameTiles = (a, b) => a.length === b.length && a.every((key) => b.includes(key));
/** The facing whose run from its tile is the trap's lane, or null for a lane changed by hand. */
export const trapSideIn = (world, trap) => LOCK_SIDES.find((side) => sameTiles(laneFrom(world, trap.x, trap.y, side), trap.lane)) ?? null;

/** The items a lock may be opened by: the room's own, less the names that are signals. */
export function lockItemChoices(world) {
    const signals = world ? signalNames(world) : new Set();
    return [...new Set([...Object.keys(world?.itemLib ?? {}), ...Object.values(world?.actionLib ?? {}).flatMap((a) => actionItems(a))])]
        .filter((n) => !signals.has(n)).sort();
}

const trapOp = ({ x, y, id, signal, fires, lane }) => ({ op: 'setArrowTrap', x, y, id, signal, fires, lane });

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
        /** when the next trap fires, and where its arrows fly */
        fires: 'while_active',
        facing: 'N',
        /** the signal the next trap or pulser listens to */
        hears: null,
        /** the selected button's, trap's or pulser's tile, "x,y" (of the armed tool's kind) */
        selected: null,

        arm(kind) {
            t.armed = MECHANISM_TOOLS.some((m) => m.kind === kind) ? kind : null;
            t.selected = null;
        },

        /**
         * The selected thing, if it is still there: a button `{x, y, id, latch, signal}`, a trap `{x, y, id, signal, fires, lane, side}`,
         * a pulser `{x, y, signal, reach}`.
         */
        selectedIn(world) {
            if (t.selected === null || !world) return null;
            const [x, y] = t.selected.split(',').map(Number);
            if (t.armed === 'mechTrap') {
                const trap = trapAt(world, x, y);
                const { active: signal, fires } = world.trapLib?.[trap?.id] ?? {};
                return trap ? { x, y, id: trap.id, signal, fires, lane: trap.lane, side: trapSideIn(world, trap) } : null;
            }
            if (t.armed === 'mechPulser') {
                const pulser = pulserAt(world, x, y);
                return pulser ? { x, y, signal: pulser.token, reach: pulser.reach } : null;
            }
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

        /** The signal the next trap or pulser listens to: the chosen one while it is offered, else the first a pulser can have. */
        hearsIn(world) {
            const choices = t.armed === 'mechPulser' ? pulserSourceChoices(world) : doorSourceChoices(world);
            return (choices.find((c) => c.value === t.hears) ?? (t.armed === 'mechPulser' ? choices.find((c) => !staysDown(world, c.value)) : null)
                ?? choices[0])?.value ?? null;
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
            if (t.armed === 'mechTrap') {
                const on = t.selectedIn(world);
                const here = trapAt(world, x, y);
                // ⛓ with a trap selected, a floor tile (its own too) goes into its lane or out of it; another trap is selected instead
                if (on && isFloor(world, x, y) && (here === null || here.id === on.id && here.x === on.x && here.y === on.y)) {
                    return { op: 'toggleLane', x, y, of: t.selected };
                }
                t.selected = here ? `${x},${y}` : null;
                if (here) return trapOp(t.selectedIn(world));
                const signal = t.hearsIn(world);
                if (signal === null) return { refused: MECHANISM_TEXTS.nothingToHear() };
                return { op: 'setArrowTrap', x, y, id: nextTrapId(world), signal, fires: t.fires, lane: laneFrom(world, x, y, t.facing) };
            }
            if (t.armed === 'mechPulser') {
                if (t.selectedIn(world) && isFloor(world, x, y)) return { op: 'toggleReach', x, y, of: t.selected };
                t.selected = pulserAt(world, x, y) ? `${x},${y}` : null;
                const on = t.selectedIn(world);
                if (on) return { op: 'setPulser', ...on };
                const signal = t.hearsIn(world);
                return signal === null ? { refused: MECHANISM_TEXTS.nothingToHear() } : { op: 'setPulser', x, y, signal, reach: reachFrom(world, x, y) };
            }
            return null;
        },

        /** The form's change of the selected thing: a button's `{latch}` or `{signal}` (null: a new one), a trap's `{fires}`, `{signal}` or
         *  `{side}` (a new lane that way), a pulser's `{signal}`. */
        changeOp(world, change) {
            const on = t.selectedIn(world);
            if (!on) return null;
            if (t.armed === 'mechTrap') {
                return trapOp({ ...on, ...change, ...(change.side ? { lane: laneFrom(world, on.x, on.y, change.side) } : {}) });
            }
            if (t.armed === 'mechPulser') return { op: 'setPulser', ...on, ...change };
            const { x, y, id, latch, signal } = on;
            const op = { op: 'setMechButton', x, y, id, latch, signal, ...change };
            return op.signal === null ? { ...op, signal: freshName(world, `${id}_held`) } : op;
        },
    };
    return t;
}

