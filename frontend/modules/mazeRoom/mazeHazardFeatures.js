/**
 * ⛓⛓ F6 lab-maze-hazards — **THE HAZARD OPS**: places where blocks sink (the payload's `block_sinks`, the engine's
 * `world.blockSinks`). A block pushed onto such a tile is gone until the player leaves the room or restarts it.
 * ⛓ lab-maze-pull-tool (F6, landing 2) — and traps that pull you in (the payload's `pulls`, the engine's `world.pulls`,
 * `checkPulls`): see the second half of this file.
 *
 * One op, `{op: 'toggleSink', x, y}`: it makes the tile a place where blocks sink, or takes that back. A paste and a replay say
 * which they mean (`on`), so neither depends on what the tile was; the op that is recorded always carries it.
 * A sink is a fact of the TILE: it can lie under a floor, a wall or an obstacle (water, lava, a door), and other things placed
 * later stand on it. It is not placed on a tile that already holds an exit, the entrance, an item, a button, a block or a trap.
 *
 * ⛔ COPY-ON-WRITE: `world.blockSinks` is REPLACED, never written into (`cloneWorld` shares it by reference), and it goes with
 *   its last tile, so a room that never had one and a room that lost it are the same bytes.
 * ⛔ TEXTS: approved exactly as written (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20); the refusal is F4's T21.
 */
import { getBlock, getButton, getItem, isExit, isFloor, sinksBlock } from './mazeRoomEngine.js';
import { pulserAt, trapAt } from './mazeMechanisms.js';
import { STRIKE_TEXTS, nextFree, signalNames, standRefusal, takenNames } from './mazeStrikeFeatures.js';

export const HAZARD_OPS = Object.freeze(['toggleSink', 'setPull', 'togglePull']);

/** ⛓ S2, S3 and P3–P12, pinned by exact text in `mazeHazardFeatures.test.js` (P1, P2 and P13 are the tool's). */
export const HAZARD_TEXTS = Object.freeze({
    sinks: (x, y) => `Blocks now sink at (${x},${y}).`,
    sinksNoMore: (x, y) => `Blocks no longer sink at (${x},${y}).`,
    pullChooseItem: () => 'Choose the item that lets the trap pull you in first.',
    pullPlaced: (x, y, item) => `Placed a trap that pulls you in at (${x},${y}). It works while you have ${item}. The room's rules can only be exported with a hand rule for this trap.`,
    pullItem: (x, y, item) => `The trap that pulls you in at (${x},${y}) now works with ${item}.`,
    pullsFrom: (x, y) => `The trap now pulls you in from (${x},${y}).`,
    pullsFromNoMore: (x, y) => `The trap no longer pulls you in from (${x},${y}).`,
    pullTileTaken: (x, y, px, py) => `Tile (${x},${y}) already belongs to the trap that pulls you in at (${px},${py}).`,
    pullNoTile: () => 'A trap that pulls you in needs at least one tile to pull you in from.',
    pullOnWall: () => 'A trap that pulls you in must be on an open tile, and can only pull you in from open tiles.',
    pullFromExit: () => "A trap can't pull you in from an exit.",
    pullItemIsSignal: (item) => `"${item}" is already the name of a signal in this room, so it cannot be the item for this trap.`,
    pullNotInRoom: () => 'The trap you copied is not in this room, so it cannot be pasted here.',
});

/** How Erase names a trap that pulls you in ("Erased trap that pulls you in at (6,3)."), as it names an arrow trap. */
export const PULL_SAID = 'trap that pulls you in';

const ok = (description, op) => ({ ok: true, type: 'sink', description, op: Object.freeze({ ...op }) });

/** Does (x, y) hold something a new sink may not lie under? */
const taken = (world, x, y) => isExit(world, x, y) || (world.entrance.x === x && world.entrance.y === y)
    || Boolean(getItem(world, x, y) || getButton(world, x, y) || getBlock(world, x, y))
    || trapAt(world, x, y) !== null || pulserAt(world, x, y) !== null || (world.pulls ?? []).some((p) => p.x === x && p.y === y);

/** Make (x, y) a place where blocks sink, or take it back. */
export function setSink(world, x, y, on) {
    const sinks = new Set(world.blockSinks ?? []);
    if (on) sinks.add(`${x},${y}`); else sinks.delete(`${x},${y}`);
    if (sinks.size > 0) world.blockSinks = sinks; else delete world.blockSinks;
}

/** ⛓ ONE HAZARD OP on `world`. A press that changes nothing says nothing. */
export function applyHazardOp(world, op) {
    if (op.op === 'setPull') return setPull(world, op);
    if (op.op === 'togglePull') return togglePull(world, op);
    return toggleSink(world, op);
}

function toggleSink(world, { x, y, on }) {
    const was = sinksBlock(world, x, y);
    const want = on ?? !was;
    const op = { op: 'toggleSink', x, y, on: want };
    if (want === was) return ok('', op);
    if (want && taken(world, x, y)) return { ok: false, type: 'noop', reason: 'occupied', description: STRIKE_TEXTS.occupied(), op: null };
    setSink(world, x, y, want);
    return ok(HAZARD_TEXTS[want ? 'sinks' : 'sinksNoMore'](x, y), op);
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ lab-maze-pull-tool — TRAPS THAT PULL YOU IN (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20:
 *   question 2 (a), the first tiles; question 3 (a), the texts exactly as written)
 * ══════════════════════════════════════════════════════════════════════
 * A trap is `{x, y, gate, disc: Set<"x,y">, yields: Set<"from>to">, passes: Set<"from>to">, range: Set|null}` in the engine's
 * world (`checkPulls`): its disc holds its own tile and the tiles it pulls you in from. While you have its item, a step from
 * outside the disc into it ends on the trap's tile.
 *
 * Two ops:
 *  · `{op: 'setPull', x, y, item, from?}` places a trap with its own gate record `pull_N`
 *    (`{id, kind: 'pull', clear_set_type: 'rule', clear_rule: Has(item)}`), or gives the trap on (x, y) another item. `from` is
 *    the tiles ("x,y") it pulls you in from; without it the first tiles are derived (`pullReachFrom`), and the resolved op carries them.
 *    `{op: 'setPull', x, y, copy, from}` pastes the trap whose record is `copy`, its tiles already moved along.
 *  · `{op: 'togglePull', x, y, of}`: the trap on tile `of` pulls you in from (x, y) from now on, or no longer.
 *
 * ⛔ ONE TRAP PER TILE (design-25 P4): no trap on a tile another trap pulls from or stands on, and no tile in two traps. A tile of a
 *   copied Seedling trap shared with another trap stays as it was loaded; the tools never add a second one.
 * ⛔ COPY-ON-WRITE: `world.pulls`, each trap's sets and `world.obstacleLib` are REPLACED, never written into (`cloneWorld` shares
 *   them by reference). A Seedling trap's three lists (`passes`, `yields`, `range`) follow its tiles: a tile taken out leaves
 *   `passes` and `yields`, a tile added joins `range` and leaves the origins of `yields`.
 * ⛔ THE OP REFUSES BEFORE THE PRESS CHECK where the tool has a sentence of its own (P7–P10), so the person reads it and not the
 *   general one (`mazePressRefusal`). The press check still runs on every finished press.
 * ⛔ A PASTED TRAP's record is built from its rule alone: no `event`, `events` or other field of the record it came from travels.
 * ⛓ Walls painted later do not take tiles away (the engine loads a wall in the disc; nobody stands there), as with an arrow lane.
 */
const keyOf = (x, y) => `${x},${y}`;
const xyOf = (key) => key.split(',').map(Number);
const pullOk = (description, op) => ({ ok: true, type: 'pull', description, op: Object.freeze({ ...op }) });
const pullRefuse = (reason, description) => ({ ok: false, type: 'noop', reason, description, op: null });
const has = (item) => ({ rule: 'Has', args: { item_name: item } });
/** The plain item a gate record asks for (`Has` with no count), or null. */
const itemOfRecord = (entry) => (entry?.clear_rule?.rule === 'Has' && !entry.clear_rule.args?.count ? entry.clear_rule.args?.item_name ?? null : null);

/** The trap standing on (x, y), or null. */
export const pullAt = (world, x, y) => (world?.pulls ?? []).find((p) => p.x === x && p.y === y) ?? null;
/** The item that lets the trap on (x, y) pull you in, or null. */
export const pullItemOf = (world, p) => itemOfRecord(world?.obstacleLib?.[p?.gate]);
/** The trap other than `self` whose tile, or one of whose tiles, (x, y) is; or null. */
function ownerOf(world, x, y, self = null) {
    const key = keyOf(x, y);
    return (world.pulls ?? []).find((p) => p !== self && p.disc.has(key)) ?? null;
}

/** ⛓ A step along the straight line from (x0, y0) to (x1, y1), four samples a tile: does it cross no wall? (Phase 0's measured rule.) */
function lineClear(world, x0, y0, x1, y1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 4;
    for (let i = 1; i < n; i += 1) {
        if (!isFloor(world, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n))) return false;
    }
    return true;
}

/**
 * ⛓ How far a new trap reaches (⚖ 2817a95a, question 2 (a)): 2.5 tiles, as far as Seedling's own traps (32 px), so at most 20 tiles.
 * Measured against the 9 committed traps (the Phase 0 note, § 3.2): it finds no tile one of them lacks, and all 20 of the one in
 * the open. A Seedling trap's reach is measured in pixels from a partly covered tile, which a tile grid can't see; hence the literal.
 */
export const PULL_REACH = 2.5;

/**
 * The tiles a new trap on (x, y) pulls you in from: every open tile within `PULL_REACH` whose line to the trap crosses no wall,
 * less exits and the tiles of other traps. ⛔ Read when the trap is placed, never again.
 */
export function pullReachFrom(world, x, y) {
    const out = [];
    const n = Math.ceil(PULL_REACH);
    for (let b = y - n; b <= y + n; b += 1) {
        for (let a = x - n; a <= x + n; a += 1) {
            if ((a === x && b === y) || (a - x) ** 2 + (b - y) ** 2 > PULL_REACH ** 2) continue;
            if (!isFloor(world, a, b) || isExit(world, a, b) || ownerOf(world, a, b) || !lineClear(world, a, b, x, y)) continue;
            out.push(keyOf(a, b));
        }
    }
    return out;
}

/** The room's traps, `list`; a room without one has no `pulls`. */
const putPulls = (world, list) => { if (list.length > 0) world.pulls = list; else delete world.pulls; };
const putRecord = (world, id, entry) => { world.obstacleLib = { ...world.obstacleLib, [id]: entry }; };
const cutPull = (world, id) => world._cut?.pulls?.[id] ?? null;
/** ⛔ An id a cut took away stays taken: a move pastes its record back under it. */
const nextPullId = (world) => {
    const taken = takenNames(world);
    return nextFree('pull', (id) => taken.has(id) || cutPull(world, id) !== null);
};
/** ⛓ The record a new or pasted trap gets: its rule and nothing else (no event or events name travels). */
const pullRecord = (id, rule) => ({ id, kind: 'pull', clear_set_type: 'rule', clear_rule: rule });

/** Why the trap `self` (null: a new one) may not pull you in from tile `key`: P9, P10, P7; or null. */
function tileRefusal(world, key, self = null) {
    const [x, y] = xyOf(key);
    if (!isFloor(world, x, y)) return pullRefuse('pull-wall', HAZARD_TEXTS.pullOnWall());
    if (isExit(world, x, y)) return pullRefuse('pull-exit', HAZARD_TEXTS.pullFromExit());
    const other = ownerOf(world, x, y, self);
    return other ? pullRefuse('pull-taken', HAZARD_TEXTS.pullTileTaken(x, y, other.x, other.y)) : null;
}

/** Why a trap may not stand on (x, y): P9, P7, T21; or null. */
function standPullRefusal(world, x, y) {
    if (!isFloor(world, x, y)) return pullRefuse('pull-wall', HAZARD_TEXTS.pullOnWall());
    const other = ownerOf(world, x, y);
    if (other) return pullRefuse('pull-taken', HAZARD_TEXTS.pullTileTaken(x, y, other.x, other.y));
    if (trapAt(world, x, y) || pulserAt(world, x, y)) return pullRefuse('occupied', STRIKE_TEXTS.occupied());
    const no = standRefusal(world, x, y);
    return no ? pullRefuse(no.reason, no.description) : null;
}

const onGrid = (world, key) => /^\d+,\d+$/.test(key) && xyOf(key)[0] < world.width && xyOf(key)[1] < world.height;

function setPull(world, op) {
    const { x, y } = op;
    if (op.copy !== undefined) return pastePull(world, op);
    const item = op.item;
    if (typeof item !== 'string' || item === '') return pullRefuse('pull-no-item', HAZARD_TEXTS.pullChooseItem());
    const held = pullAt(world, x, y);
    if (held) return changePullItem(world, held, item);
    const no = standPullRefusal(world, x, y);
    if (no) return no;
    if (signalNames(world).has(item)) return pullRefuse('pull-item-is-signal', HAZARD_TEXTS.pullItemIsSignal(item));
    if (op.from !== undefined && (!Array.isArray(op.from) || new Set(op.from).size !== op.from.length || !op.from.every((k) => onGrid(world, k)))) return null;
    const from = op.from ?? pullReachFrom(world, x, y);
    if (from.includes(keyOf(x, y))) return null;
    for (const key of from) {
        const why = tileRefusal(world, key);
        if (why) return why;
    }
    if (from.length === 0) return pullRefuse('pull-no-tile', HAZARD_TEXTS.pullNoTile());
    const gate = typeof op.gate === 'string' && !Object.hasOwn(world.obstacleLib ?? {}, op.gate) ? op.gate : nextPullId(world);
    putRecord(world, gate, pullRecord(gate, has(item)));
    putPulls(world, [...(world.pulls ?? []), { x, y, gate, disc: new Set([keyOf(x, y), ...from]), yields: new Set(), passes: new Set(), range: null }]);
    return pullOk(HAZARD_TEXTS.pullPlaced(x, y, item), { op: 'setPull', x, y, item, from, gate });
}

/** ⛔ A record several traps share is split before one of them is changed. */
function changePullItem(world, held, item) {
    const done = { op: 'setPull', x: held.x, y: held.y, item };
    if (pullItemOf(world, held) === item) return pullOk('', done);
    if (signalNames(world).has(item)) return pullRefuse('pull-item-is-signal', HAZARD_TEXTS.pullItemIsSignal(item));
    const shared = world.pulls.filter((p) => p.gate === held.gate).length > 1
        || [...(world.obstacles?.values() ?? []), ...(world.entryGates?.values() ?? [])].includes(held.gate);
    const gate = shared ? nextPullId(world) : held.gate;
    putRecord(world, gate, shared ? pullRecord(gate, has(item)) : { ...world.obstacleLib[gate], clear_set_type: 'rule', clear_rule: has(item) });
    if (shared) putPulls(world, world.pulls.map((p) => (p === held ? { ...p, gate } : p)));
    return pullOk(HAZARD_TEXTS.pullItem(held.x, held.y, item), done);
}

/**
 * ⛓ A move's own record comes back under its own id; a copy of a trap that is still in the room gets a record of its own, with the
 * same rule. Tiles off the grid, on an exit or of another trap are left out (a wall stays: the rest of the paste may open it).
 */
function pastePull(world, op) {
    const { x, y, copy } = op;
    const entry = world.obstacleLib?.[copy] ?? cutPull(world, copy);
    if (!entry || entry.kind !== 'pull') return pullRefuse('not-in-room', HAZARD_TEXTS.pullNotInRoom());
    if (pullAt(world, x, y)) {
        const p = pullAt(world, x, y);
        return pullRefuse('pull-taken', HAZARD_TEXTS.pullTileTaken(x, y, p.x, p.y));
    }
    const no = standPullRefusal(world, x, y);
    if (no) return no;
    const from = (Array.isArray(op.from) ? op.from : []).filter((k) => onGrid(world, k) && k !== keyOf(x, y)
        && !isExit(world, ...xyOf(k)) && !ownerOf(world, ...xyOf(k)));
    if (from.length === 0) return pullRefuse('pull-no-tile', HAZARD_TEXTS.pullNoTile());
    if (!entry.clear_rule) return pullRefuse('not-in-room', HAZARD_TEXTS.pullNotInRoom());
    const named = (world.pulls ?? []).some((p) => p.gate === copy) || Object.hasOwn(world.obstacleLib ?? {}, copy);
    const gate = named ? nextPullId(world) : copy;
    putRecord(world, gate, pullRecord(gate, entry.clear_rule));
    putPulls(world, [...(world.pulls ?? []), { x, y, gate, disc: new Set([keyOf(x, y), ...new Set(from)]), yields: new Set(), passes: new Set(), range: null }]);
    const item = itemOfRecord(entry);
    return pullOk(item === null ? '' : HAZARD_TEXTS.pullPlaced(x, y, item), { op: 'setPull', x, y, copy, from: op.from });
}

const stepTo = (step) => step.split('>')[1];
const stepFrom = (step) => step.split('>')[0];

function togglePull(world, op) {
    const { x, y } = op;
    const trap = typeof op.of === 'string' ? pullAt(world, ...xyOf(op.of)) : null;
    const key = keyOf(x, y);
    if (!trap || key === op.of) return null;
    const adds = !trap.disc.has(key);
    const done = { op: 'togglePull', x, y, of: op.of };
    let next;
    if (adds) {
        const why = tileRefusal(world, key, trap);
        if (why) return why;
        next = {
            ...trap,
            disc: new Set([...trap.disc, key]),
            yields: new Set([...trap.yields].filter((s) => stepFrom(s) !== key)),
            range: trap.range ? new Set([...trap.range, key]) : null,
        };
    } else {
        if (trap.disc.size <= 2) return pullRefuse('pull-no-tile', HAZARD_TEXTS.pullNoTile());
        next = {
            ...trap,
            disc: new Set([...trap.disc].filter((k) => k !== key)),
            yields: new Set([...trap.yields].filter((s) => stepTo(s) !== key)),
            passes: new Set([...(trap.passes ?? [])].filter((s) => stepTo(s) !== key)),
        };
    }
    putPulls(world, world.pulls.map((p) => (p === trap ? next : p)));
    return pullOk(HAZARD_TEXTS[adds ? 'pullsFrom' : 'pullsFromNoMore'](x, y), done);
}

/**
 * ⛓ Erase's part for the trap on (x, y): it goes, and its record with it unless something else in the room still names that record.
 * What it is called, `[]` for none.
 */
export function releasePull(world, x, y) {
    const trap = pullAt(world, x, y);
    if (!trap) return [];
    const left = world.pulls.filter((p) => p !== trap);
    putPulls(world, left);
    const id = trap.gate;
    const named = left.some((p) => p.gate === id) || [...(world.obstacles?.values() ?? []), ...(world.entryGates?.values() ?? [])].includes(id);
    if (!named && Object.hasOwn(world.obstacleLib ?? {}, id)) {
        const was = world._cut ?? {};
        world._cut = { ...was, pulls: { ...was.pulls, [id]: world.obstacleLib[id] } };
        world.obstacleLib = Object.fromEntries(Object.entries(world.obstacleLib).filter(([k]) => k !== id));
    }
    return [PULL_SAID];
}

/** The descriptor part of a trap on (x, y), for copy and paste: its record and its tiles, measured from its own tile. Null: none. */
export function pullPartAt(world, x, y) {
    const trap = pullAt(world, x, y);
    return trap ? { gate: trap.gate, from: keyOf(x, y), tiles: [...trap.disc].filter((k) => k !== keyOf(x, y)) } : null;
}
