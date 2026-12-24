/**
 * ⛓⛓ F4 lab-maze-strike-family — **THE LAB'S STRIKE TOOLS**: Breakable rock, Light pole, Rope, Strike stance and Block
 * kind, and the form of the strike item they use. They sit in F3's box and are armed through its tool state
 * (`mazeLabFeatureTools.createLabFeatureTool`), one tool at a time.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeStrikeFeatures.applyStrikeOp`'s, through the page's edit
 *   session. A chosen item, key, facing or signal is tool state until a click, so a room never holds a rock whose
 *   strike item is not chosen yet.
 * ⛔ THE OP IS CLOSED HERE: ids are resolved off the world before the op is built.
 * ⛔ TEXTS: T1–T13 and T17–T19 are here, T12–T29 of the ops in `STRIKE_TEXTS`; all approved exactly as written (⚖ the
 *   maintainer 3e17f274-d2f4-4f83-b3bd-a7f900c4da6a, 2026-12-16; the two button labels 0a8311ba-1e08-483f-9487-9e9420825bd4).
 *   A thing is named by kind and tile, never by its id.
 * ⛓ The Strike stance tool's `Strike item` PICKS which of the thing's items the stances are for; the item and its key are
 *   edited with the Breakable rock, Light pole or Rope tool (⚖ the maintainer fb4e95e6-8280-4ae5-bf4f-adb42f636050, 2026-12-16).
 */
import { isCountedRule, isGatedEntry, isOwnLockGate, mazeFeaturesOfRecord, worldIsPriced } from './mazeDerivationStatus.js';
import { exportVerdictsOf } from './mazeAtlasDerivation.js';
import { knockedBlocks } from './mazeForcedPush.js';
import { TILE_WALL, getBlock, getObstacle, getTile } from './mazeRoomEngine.js';
import { linkGroups } from './mazeLinks.js';
import { MOVING_HAZARD_OPS, MOVING_HAZARD_SAID } from './mazeMovingHazards.js';
import { MECHANISM_OPS, MECHANISM_TEXTS, shutLocks, signalSources } from './mazeMechanisms.js';
import { nameWithId } from './mazeLabNames.js';
import { serializeMazeLevel } from './procgenMaze.js';
import {
    STRIKE_TEXTS, cellsOfObstacle, isStruckRecord, nextActionId, nextStruckId, signalNames, strikeItemText, struckKindOf,
    thingAt, walkKindOf,
} from './mazeStrikeFeatures.js';

/** ⛓ T1–T11, and the two buttons of ⚖ 0a8311ba. */
export const STRIKE_TOOL_LABELS = Object.freeze({
    rock: 'Breakable rock',
    pole: 'Light pole',
    rope: 'Rope',
    stance: 'Strike stance',
    block: 'Block kind',
    item: 'Strike item',
    key: 'Key',
    otherItem: 'Other item…',
    facing: 'Strike facing',
    signal: 'Signal',
    newSignal: 'new signal',
    sameSignal: (names) => `same as ${names}`,
    walked: 'Pushed by walking',
    struck: 'Pushed by a strike',
    addItem: 'Add strike item',
    removeItem: 'Remove strike item',
});

/** ⛓ T13, T17–T19. */
export const STRIKE_TOOL_TEXTS = Object.freeze({
    stanceHint: 'Select a rock or pole, then click the tile the player strikes from.',
    signalGone: (thing, names) => `The ${thing} is gone, and nothing else sends its signal. Still waiting for it: ${names}.`,
    // ⛓ ⚖ the maintainer 2026-12-20 and 2026-12-21: what this press did to the sender, when it was not simply erased
    signalLeft: (thing, names) => `The ${thing} no longer sends its old signal. Still waiting for it: ${names}.`,
    senderReplaced: (said, short, names) => `It replaced the ${said} there, and nothing else sends the ${short}'s signal. Still waiting for it: ${names}.`,
    laneCovers: (thing) => `The ${thing} still covers it.`,
    reachCovers: (thing) => `The ${thing} still reaches it.`,
    stricter: (names) => '⚠ With strike items or blocks in a room, the exported rules can ask for more than the room really '
        + `needs. Here that can happen because of: ${names}.`,
    // ⛓ F5 (M18, ⚖ the maintainer 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17): the press placed the room's first button
    stricterButton: (names) => '⚠ With buttons in a room, the exported rules can ask for more than the room really needs. Here that can '
        + `happen because of: ${names}.`,
    refused: (names) => `⚠ This room cannot be exported as it is now, because of: ${names}. Press REPORT to see why.`,
});

export const STRIKE_TOOLS = Object.freeze([
    Object.freeze({ kind: 'rock', label: STRIKE_TOOL_LABELS.rock, glyph: '⬟' }),
    Object.freeze({ kind: 'pole', label: STRIKE_TOOL_LABELS.pole, glyph: '✶' }),
    Object.freeze({ kind: 'rope', label: STRIKE_TOOL_LABELS.rope, glyph: '≀' }),
    Object.freeze({ kind: 'stance', label: STRIKE_TOOL_LABELS.stance, glyph: '➹' }),
    Object.freeze({ kind: 'block', label: STRIKE_TOOL_LABELS.block, glyph: '▣' }),
]);

/** T7's choices: a key, or `null` = the first free one (the engine's own rule). */
export const STRIKE_KEYS = Object.freeze([
    ...['z', 'x', 'c', 'v'].map((k) => Object.freeze({ value: k, label: k.toUpperCase() })),
    Object.freeze({ value: null, label: 'automatic' }),
]);
export const STRIKE_FACINGS = Object.freeze(['N', 'E', 'S', 'W']);

const xyOf = (key) => key.split(',').map(Number);
const LINK_KINDS = Object.freeze({
    trap: 'arrow trap', pulser: 'pulser', door: 'door', pole: 'light pole', rope: 'rope', rock: 'rock', button: 'button', latch: 'button', lock: 'one-sided lock',
});

/** The members of a wire group by name, one per thing (a rope of three tiles is one rope). */
function memberNames(world, members) {
    const out = new Set();
    for (const m of members) {
        const entry = world.obstacleLib?.[m.id];
        out.add(thingAt(LINK_KINDS[m.kind] ?? m.kind, isStruckRecord(entry) && entry.at !== undefined ? entry.at : `${m.x},${m.y}`));
    }
    return [...out];
}

/** A strike's items as a list shows them. */
export const strikeItemLabel = (world, action) => strikeItemText(action, (item) => nameWithId(world?.itemLib, item));

/**
 * The strike items a person may pick: the room's own first, then its item names. ⛔ A name that is already a signal is
 * not offered (T23 refuses it typed).
 * @returns {{action: string|null, item: string|null, label: string}[]}
 */
export function strikeItemChoices(world) {
    const own = Object.entries(world?.actionLib ?? {}).sort(([a], [b]) => a.localeCompare(b))
        .map(([action, e]) => ({ action, item: e.item ?? null, label: strikeItemLabel(world, e) }));
    const signals = world ? signalNames(world) : new Set();
    const names = Object.keys(world?.itemLib ?? {}).sort().filter((n) => !signals.has(n) && !own.some((o) => o.item === n));
    return [...own, ...names.map((n) => ({ action: null, item: n, label: nameWithId(world.itemLib, n) }))];
}

/** The strike items a thing struck by `actions` can be given: those of the room, less the items it already has. */
export function addedItemChoices(world, actions) {
    const has = new Set(actions.map((a) => world.actionLib?.[a]?.item).filter(Boolean));
    return strikeItemChoices(world).filter((c) => !actions.includes(c.action) && !has.has(c.item));
}

/**
 * T10's choices: a new signal, or one the room already has. ⛔ A pulser's signal is not offered: the engine refuses a
 * pulser lit by a rope or pole (`checkPulsers`), and the room could then not be saved.
 */
export function signalChoices(world) {
    const pulsed = new Set((world?.pulsers ?? []).map((p) => p.token));
    return [{ value: null, label: STRIKE_TOOL_LABELS.newSignal }, ...linkGroups(world).filter((g) => !pulsed.has(g.token))
        // ⛓ F5: nor a lab-made lock's own name, which opens the lock from every side
        .filter((g) => !g.pressers.some((p) => p.kind === 'lock'))
        .map((g) => ({ value: g.token, label: STRIKE_TOOL_LABELS.sameSignal(memberNames(world, [...g.responders, ...g.pressers]).join(', ')) }))];
}

/** One strike tool state. `armed` is one of `STRIKE_TOOLS`' kinds, or null. */
export function createLabStrikeTool() {
    const t = {
        armed: null,
        /** the picked strike item, `{action, item}` as `strikeItemChoices` gives it, or null */
        strike: null,
        key: null,
        dir: 'N',
        signal: null,
        struckBlock: false,
        /** the selected thing's tile, "x,y" */
        selected: null,
        /** the last tile of the rope being laid */
        laying: null,
        /** the item (as `strike`) and key `Add strike item` would give the selected thing */
        added: null,
        addedKey: null,
        /** which of the selected thing's strikes the Strike stance tool is for; null = its first */
        stanceItem: null,

        arm(kind) {
            t.armed = STRIKE_TOOLS.some((s) => s.kind === kind) ? kind : null;
            t.selected = null;
            t.laying = null;
            t.pickAdded(null, null);
            t.stanceItem = null;
        },

        pick(strike) {
            t.strike = strike;
            t.laying = null;
        },

        /** The selected thing, if it is still there: `{x, y, kind, id, actions}`, `actions` the strikes on it. */
        selectedIn(world) {
            if (t.selected === null || !world) return null;
            const [x, y] = xyOf(t.selected);
            const id = getObstacle(world, x, y);
            const entry = world.obstacleLib?.[id];
            if (isStruckRecord(entry)) return { x, y, id, kind: entry.kind, actions: [...(entry.struck_by ?? [])] };
            const kind = world.blockLib?.[getBlock(world, x, y)];
            return kind && kind.struckBy.length > 0 ? { x, y, id: null, kind: 'block', actions: [...kind.struckBy] } : null;
        },

        /** The strike the next click uses, its id resolved: an item the room already strikes with is that strike. */
        strikeFor: (world) => resolveStrike(world, t.strike, t.key),

        /** Hold what `Add strike item` will add. A name the thing, or the room, already strikes with is that strike. */
        pickAdded(world, strike) {
            const on = t.selectedIn(world);
            const same = strike?.action === null ? resolveStrike(world, strike, null, on?.actions) : null;
            t.added = same && same.item === undefined ? { ...strike, action: same.action } : strike;
            t.addedKey = null;
        },

        /** `Add strike item`: the op; `{refused}` (T12) with no item chosen; null when no rock, pole or rope is selected. */
        addItemOp(world) {
            const on = t.selectedIn(world);
            if (!on || on.kind === 'block') return null;
            const strike = resolveStrike(world, t.added, t.addedKey, on.actions);
            return strike ? { op: 'setStruckBy', x: on.x, y: on.y, ...strike, on: true } : { refused: STRIKE_TEXTS.chooseItem() };
        },

        /** `Remove strike item`, beside the strike item it removes. */
        removeItemOp(world, action) {
            const on = t.selectedIn(world);
            return on && on.kind !== 'block' ? { op: 'setStruckBy', x: on.x, y: on.y, action, on: false } : null;
        },

        /** While the Strike stance tool is armed: the strike its stances are for. Null otherwise. */
        stanceActionIn(world) {
            const on = t.armed === 'stance' ? t.selectedIn(world) : null;
            return on ? (on.actions.includes(t.stanceItem) ? t.stanceItem : on.actions[0]) : null;
        },

        /** Select the thing on (x, y): its op changes nothing, and its line says the strike item and what uses it (T15). */
        select(world, x, y) {
            t.selected = `${x},${y}`;
            t.laying = null;
            t.pickAdded(null, null);
            t.stanceItem = null;
            const action = t.selectedIn(world)?.actions[0];
            const entry = world.actionLib?.[action];
            t.strike = { action, item: entry?.item ?? null };
            return { op: 'setStrikeItem', x, y, action, item: entry?.item ?? null, key: entry?.key ?? null };
        },

        /** The op a click at (x, y) builds; `{refused}` with the sentence when the form is not ready for one; null unarmed. */
        opAt(world, x, y) {
            if (t.armed === null) return null;
            const held = world.obstacleLib?.[getObstacle(world, x, y)];
            if (t.armed !== 'block' && isStruckRecord(held) && (held.struck_by ?? []).length > 0
                && (t.armed !== 'stance' || held.kind !== 'rope')) return t.select(world, x, y);
            if (t.armed === 'stance') {
                const on = t.selectedIn(world);
                if (!on || (on.kind !== 'rock' && on.kind !== 'pole')) return { refused: STRIKE_TOOL_TEXTS.stanceHint };
                const action = t.stanceActionIn(world);
                const has = (world.obstacleLib[on.id].struck_from?.[action] ?? []).includes(`${x},${y},${t.dir}`);
                return { op: has ? 'clearStance' : 'setStance', x, y, dir: t.dir, of: t.selected, action };
            }
            if (t.armed === 'block') return t.blockOp(world, x, y);
            if (t.armed === 'rope') {
                const rope = [t.laying, t.selected].filter(Boolean).map((k) => getObstacle(world, ...xyOf(k)))
                    .find((id) => world.obstacleLib?.[id]?.kind === 'rope' && cellsOfObstacle(world, id)
                        .some((c) => { const [cx, cy] = xyOf(c); return Math.abs(cx - x) + Math.abs(cy - y) === 1; }));
                if (rope !== undefined) {
                    t.laying = `${x},${y}`;
                    return { op: 'setStruck', x, y, feature: 'rope', id: rope };
                }
            }
            const strike = t.strikeFor(world);
            if (!strike) return { refused: STRIKE_TEXTS.chooseItem() };
            t.selected = null;
            t.laying = t.armed === 'rope' ? `${x},${y}` : null;
            return {
                op: 'setStruck', x, y, feature: t.armed, ...strike, id: nextStruckId(world, t.armed),
                ...(t.armed !== 'rock' && t.signal !== null ? { signal: t.signal } : {}),
            };
        },

        blockOp(world, x, y) {
            if (!t.struckBlock) {
                t.selected = null;
                return { op: 'setBlockKind', x, y, kind: walkKindOf(world) };
            }
            const on = getBlock(world, x, y);
            const struck = world.blockLib?.[on]?.struckBy ?? [];
            const strike = t.strikeFor(world);
            if (!strike && struck.length === 0) return { refused: STRIKE_TEXTS.chooseItem() };
            if (struck.length > 0 && (!strike || struck.includes(strike.action))) return t.select(world, x, y);
            t.selected = null;
            return { op: 'setBlockKind', x, y, kind: struckKindOf(world, strike.action), ...strike };
        },

        /** The form's change of the selected thing's strike item: `{item}` or `{key}`. */
        strikeItemOp(world, action, change) {
            const on = t.selectedIn(world);
            const entry = world?.actionLib?.[action];
            if (!on || !entry) return null;
            return { op: 'setStrikeItem', x: on.x, y: on.y, action, item: entry.item ?? null, key: entry.key ?? null, ...change };
        },
    };
    return t;
}

/** A picked `{action, item}` as a strike of `world`, or a new one with `key`; `first`: the strikes to look through first. */
function resolveStrike(world, strike, key, first = []) {
    if (!strike) return null;
    const lib = world.actionLib ?? {};
    if (strike.action !== null && Object.hasOwn(lib, strike.action)) return { action: strike.action };
    if (!strike.item) return null;
    const same = [...first, ...Object.keys(lib).sort()].find((id) => lib[id]?.item === strike.item);
    return same ? { action: same } : { action: nextActionId(world), item: strike.item, key };
}

/* ── the lines after a press ────────────────────────────────────────── */

/** What each refused feature is called, and where it stands. */
const fieldThings = (field, said) => (w) => (w[field] ?? []).map((r) => thingAt(said, `${r.x},${r.y}`));
const obstacleThings = (feature, said, match = () => true) => (world) => [...new Set(world.obstacles?.values() ?? [])].filter((id) => {
    const e = world.obstacleLib?.[id];
    return e && mazeFeaturesOfRecord({ kind: 'lib', name: 'obstacleLib' }, e).includes(feature) && match(e);
}).map((id) => thingAt(said, world.obstacleLib[id].at ?? cellsOfObstacle(world, id)[0]));
const REFUSED_THINGS = Object.freeze({
    moving_hazard: (w) => (w.hazards ?? []).map((h) => thingAt(MOVING_HAZARD_SAID, `${h.tiles[0].x},${h.tiles[0].y}`)),
    rule_gate: obstacleThings('rule_gate', 'rule gate', (e) => isCountedRule(e.clear_rule)),
    rope: obstacleThings('rope', 'rope'),
    light_pole: obstacleThings('light_pole', 'light pole'),
    held_door: obstacleThings('held_door', 'door'),
    arrow_trap: fieldThings('traps', 'arrow trap'),
    pulser: fieldThings('pulsers', 'pulser'),
    block_kind: (w) => knockedBlocks(w).map((key) => thingAt('block', key)),
});

/** The features the export refuses in `world`, each with the things it stands for. */
function refusedThings(world) {
    const { refusals } = exportVerdictsOf(serializeMazeLevel(world));
    return new Map(refusals.filter((r) => Object.hasOwn(REFUSED_THINGS, r.feature))
        .map((r) => [r.feature, REFUSED_THINGS[r.feature](world)]).filter(([, names]) => names.length > 0));
}

/** Who still waits for `token`: traps, pulsers, doors, and entry gates whose obstacle opens on it. */
export function waitingFor(world, token) {
    const group = linkGroups(world).find((g) => g.token === token);
    const names = memberNames(world, group?.responders ?? []);
    // a door whose signal nothing presses is in no wire group
    for (const [key, id] of world.obstacles ?? []) {
        const e = world.obstacleLib?.[id];
        if (!isStruckRecord(e) && opensOn(e, token)) names.push(thingAt('door', key));
    }
    for (const [key, id] of world.entryGates ?? []) {
        if (id !== null && opensOn(world.obstacleLib?.[id], token)) names.push(thingAt('entry gate', key.split(',').slice(0, 2).join(',')));
    }
    return [...new Set(names)];
}
const opensOn = (e, token) => (e?.clear_set ?? []).some((set) => Array.isArray(set) && set.includes(token));
const sends = (world, token) => signalSources(world).some((s) => s.signal === token);

/** The ops that can add or remove a strike feature, a mechanism, a block, a signal or a moving hazard. */
const WATCHED = new Set(['setStruck', 'setStrikeItem', 'setBlockKind', 'setStruckBy', 'setStance', 'clearStance',
    'setBlock', 'setButton', 'setObstacle', 'clearEntity', ...MECHANISM_OPS, ...MOVING_HAZARD_OPS]);

/** What an obstacle that sends a signal is called when another is placed over it: in full, and in "the …'s signal". */
const REPLACED = Object.freeze({
    rope: Object.freeze(['rope', 'rope']), pole: Object.freeze(['light pole', 'light pole']), lock: Object.freeze(['one-sided lock', 'lock']),
});

/**
 * Why nothing sends `source`'s signal after `op`. ⛔ Only a press of its own (no move, no paste) can have changed the button's signal
 * or put an obstacle over the sender. The sender is looked up on the PRESSED tile: a rope of several tiles is named by one of them.
 */
function lostSignalText({ signal, kind, key, name }, before, after, op, names) {
    const pressed = `${op?.x},${op?.y}`;
    if (op?.op === 'setMechButton' && op.copy === undefined && kind === 'button' && key === pressed && after.buttons?.has(key)) {
        return STRIKE_TOOL_TEXTS.signalLeft(name, names);
    }
    if (op?.op === 'setObstacle' && after.obstacles?.has(pressed)) {
        const under = signalSources({ obstacles: new Map([[pressed, before.obstacles?.get(pressed)]]), obstacleLib: before.obstacleLib })
            .find((s) => s.signal === signal);
        if (Object.hasOwn(REPLACED, under?.kind)) return STRIKE_TOOL_TEXTS.senderReplaced(...REPLACED[under.kind], names);
    }
    return STRIKE_TOOL_TEXTS.signalGone(name, names);
}

/** A tile just painted to wall: the traps that still fire over it, and the pulsers that still reach it. `[]` for any other press. */
function wallOverLines(before, after, op) {
    if (op?.op !== 'setTile' || getTile(before, op.x, op.y) === TILE_WALL || getTile(after, op.x, op.y) !== TILE_WALL) return [];
    const key = `${op.x},${op.y}`;
    const on = (t) => `${t.x},${t.y}`;
    return [...(after.traps ?? []).filter((t) => t.lane.includes(key)).map((t) => STRIKE_TOOL_TEXTS.laneCovers(thingAt(LINK_KINDS.trap, on(t)))),
        ...(after.pulsers ?? []).filter((p) => p.reach.includes(key)).map((p) => STRIKE_TOOL_TEXTS.reachCovers(thingAt(LINK_KINDS.pulser, on(p))))];
}

/**
 * ⛓ What a person is told after a press that changed `before` into `after` (M36, T17, T18 or M18, T19), in that order; `[]` for most.
 * Before them, for a wall painted over a trap's or pulser's tile, what still covers it: right after the op's own sentence, which "it" means.
 * M36 when a lab-made lock's opening tile became a wall, by any op. T18 (M18 when buttons alone did it) only when the press made the
 * room priced and an entry gate asks for something, a lab-made lock's own gates not counted (the rules get those exactly); T19 only for a reason to refuse
 * the export that was not there before.
 */
export function strikeLinesAfter(before, after, op) {
    const ops = op?.op === 'group' ? op.ops : [op];
    if (!before || !after) return [];
    const wasShut = new Set(shutLocks(before));
    const lines = [...wallOverLines(before, after, op),
        ...shutLocks(after).filter((key) => !wasShut.has(key)).map((key) => MECHANISM_TEXTS.lockShut(...xyOf(key)))];
    if (!ops.some((o) => WATCHED.has(o?.op))) return lines;
    const seen = new Set();
    for (const source of signalSources(before)) {
        const { signal } = source;
        if (seen.has(signal) || sends(after, signal)) continue;
        seen.add(signal);
        const waiting = waitingFor(after, signal);
        if (waiting.length > 0) lines.push(lostSignalText(source, before, after, op, waiting.join(', ')));
    }
    if (!worldIsPriced(before) && worldIsPriced(after)) {
        const gates = [...(after.entryGates ?? [])].filter(([key, gate]) => isGatedEntry({ gate })
            && !isOwnLockGate(after.obstacleLib, after.obstacles?.get(key.split(',').slice(0, 2).join(',')), gate))
            .map(([key]) => thingAt('entry gate', key.split(',').slice(0, 2).join(',')));
        const byButton = !worldIsPriced({ ...after, buttons: new Map() });
        if (gates.length > 0) lines.push(STRIKE_TOOL_TEXTS[byButton ? 'stricterButton' : 'stricter']([...new Set(gates)].join(', ')));
    }
    const was = refusedThings(before);
    const fresh = [...refusedThings(after)].filter(([feature]) => !was.has(feature)).flatMap(([, names]) => names);
    if (fresh.length > 0) lines.push(STRIKE_TOOL_TEXTS.refused(fresh.join(', ')));
    return lines;
}

/* ── drawing ────────────────────────────────────────────────────────── */

const ARROW = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

/**
 * ⛓ The selected rock or pole's strike stances, while a strike tool is armed: in each tile a player strikes from, an
 * arrow the way they face. With `action`, that strike's only. Returns how many were drawn (the readout's number).
 */
export function drawStrikeStances(ctx, world, selected, { tilePx, action = null }) {
    const from = selected?.id ? world.obstacleLib?.[selected.id]?.struck_from ?? {} : {};
    const stances = [...new Set(action === null ? Object.values(from).flat() : from[action] ?? [])];
    if (stances.length === 0) return 0;
    ctx.save();
    ctx.fillStyle = '#f0d040';
    for (const s of stances) {
        const [x, y, dir] = s.split(',');
        const [dx, dy] = ARROW[dir];
        const [cx, cy] = [(Number(x) + 0.5) * tilePx, (Number(y) + 0.5) * tilePx];
        const r = tilePx / 6;
        ctx.beginPath();
        ctx.moveTo(cx + dx * 2.4 * r, cy + dy * 2.4 * r);
        ctx.lineTo(cx + dx * r - dy * r, cy + dy * r + dx * r);
        ctx.lineTo(cx + dx * r + dy * r, cy + dy * r - dx * r);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();
    return stances.length;
}
