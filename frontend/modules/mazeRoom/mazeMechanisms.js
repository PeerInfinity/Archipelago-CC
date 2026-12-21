/**
 * ⛓⛓ F5 lab-maze-mechanisms — **THE MECHANISMS' EDITOR OPS AND THEIR ONE CHECK**: buttons held down or staying down, doors
 * opened by a signal, one-sided locks, arrow traps (their lane) and pulsers (their reach). `mazeRoomEditor.applyEditOp` runs the ops; `mazeLabMechanismTools.js` builds them.
 * Every text a person sees is in `MECHANISM_TEXTS`, approved exactly as written (⚖ the maintainer
 * 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17; the two others by 4efacdbf, 2026-12-19), or one of F4's `STRIKE_TEXTS`.
 *
 * ⛔ COPY-ON-WRITE: `cloneWorld` shares `buttonLib`, `obstacleLib`, `entryGates`, `traps`, `trapLib`, `trapLanes` and `pulsers` by
 *   reference, so every write REPLACES them.
 * ⛔ RESETS ON EACH VISIT (⚖ 1f216e17 Q1): a button that stays down gets `latch: {}` and a lock's name the mark `local`, never an
 *   event. A copy of a loaded one keeps the events it has.
 * ⛓ ERASE TAKES THE THING'S OWN DATA (⚖ 1f216e17 Q2): a button or door its record, a lock also its entry gates and their record.
 *   a trap its lane and record, a pulser its reach. Whatever waited for its signal stays. The older button tool's records are left, as before (the export skips unused ones).
 */
import {
    TILE_WALL, TRAP_FIRES, awayDelta, checkButtonLib, checkPulsers, deserializeMazeWorld, getButton, getObstacle, getTile, sidedOpeners,
} from './mazeRoomEngine.js';
import { isOwnLockGate } from './mazeDerivationStatus.js';
import { STRIKE_TEXTS, cellsOfObstacle, isStruckRecord, nextFree, signalNames, standRefusal, takenNames, thingAt } from './mazeStrikeFeatures.js';

export const MECHANISM_OPS = Object.freeze(['setMechButton', 'setSignalDoor', 'setSidedLock', 'setArrowTrap', 'toggleLane', 'setPulser', 'toggleReach']);

/** How a person reads each thing. */
export const MECHANISM_SAID = Object.freeze({ button: 'button', door: 'door', lock: 'one-sided lock', trap: 'arrow trap', pulser: 'pulser' });

/** ⛓ M11–M17, M19–M28, M35–M37, pinned by exact text in `mazeMechanisms.test.js`. */
export const MECHANISM_TEXTS = Object.freeze({
    heldButton: (x, y) => `Placed a button at (${x},${y}). It sends its signal while the player or a block is on it.`,
    latchButton: (x, y) => `Placed a button at (${x},${y}). Once pressed, it stays down until the player leaves the room.`,
    door: (x, y, names) => `Placed a door at (${x},${y}), opened by ${names}.`,
    lock: (x, y, item, side) => `Placed a one-sided lock at (${x},${y}). It opens with ${item} from the ${side} side, and stays open until the player leaves the room.`,
    trap: (x, y, fires, names) => `Placed an arrow trap at (${x},${y}). It fires ${fires === 'unless_active' ? 'unless' : 'while'} the signal from ${names} is on.`,
    pulser: (x, y, names) => `Placed a pulser at (${x},${y}). It pulses while the signal from ${names} is on.`,
    // ⛓ ⚖ the maintainer 2026-12-20: for a trap whose signal nothing sends any more
    arrowsNow: (side) => `The arrows now fly ${side}.`,
    covers: (thing, x, y) => `The ${thing} now covers (${x},${y}).`,
    coversNoMore: (thing, x, y) => `The ${thing} no longer covers (${x},${y}).`,
    nothingToHear: () => 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.',
    chooseItem: () => 'Choose the item that opens the lock first.',
    sideIsWall: (side) => `The player cannot stand on the ${side} side of this lock: that tile is a wall.`,
    pulserOnLatch: () => 'A pulser cannot listen to a button that stays down.',
    itemIsSignal: (item) => `"${item}" is already the name of a signal in this room, so it cannot open a lock.`,
    pulserPlace: () => 'A pulser must be on a wall tile, and can only reach open tiles.',
    reachTaken: (x, y, px, py) => `Tile (${x},${y}) is already in reach of the pulser at (${px},${py}).`,
    reachPushes: () => 'These two tiles cannot both be in reach: the pulser would push a block from one onto the other.',
    // ⛓ ⚖ the maintainer 4efacdbf-609e-43ef-94df-20d97875b4dd, 2026-12-19, with F4's `pulserOnStrike`
    reachMeets: (x, y) => `Two pulsers would push blocks towards the same tile, (${x},${y}).`,
    noReach: () => 'A pulser needs at least one tile to reach.',
    emptyLane: () => 'An arrow trap needs at least one tile to fire over.',
    pulserOnWall: () => 'There is a pulser on this wall. Erase the pulser first.',
    ownGate: (x, y) => `This entry gate belongs to the one-sided lock at (${x},${y}). Erase the lock first.`,
    lockShut: (x, y) => `⚠ The one-sided lock at (${x},${y}) can no longer be opened: the tile it opens from is now a wall.`,
    incomplete: (thing, x, y) => `The ${thing} at (${x},${y}) is incomplete, so this room cannot be saved. Erase it and place it again.`,
});

export const LOCK_SIDES = Object.freeze(['N', 'E', 'S', 'W']);
const STEP = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const OPPOSITE = Object.freeze({ N: 'S', E: 'W', S: 'N', W: 'E' });
const COLORS = Object.freeze({ door: '#b07f3f', lock: '#b06eb8' });

const keyOf = (x, y) => `${x},${y}`;
const xyOf = (key) => key.split(',').map(Number);
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([id]) => id !== k));
const ok = (type, description, op) => ({ ok: true, type, description, op: Object.freeze({ ...op }) });
const refuse = (reason, description) => ({ ok: false, type: 'noop', reason, description, op: null });
const occupied = () => refuse('occupied', STRIKE_TEXTS.occupied());
const has = (name) => ({ rule: 'Has', args: { item_name: name } });

/* ── reading a room ─────────────────────────────────────────────────── */

/** The names a one-sided lock's record is opened by during the visit: its entries with a `probe`. */
const lockEventsOf = (entry) => (entry && !entry.struck_by && Array.isArray(entry.events) ? entry.events.filter((v) => v?.probe) : []);
export const isLockRecord = (entry) => lockEventsOf(entry).length > 0;
/** A lock whose name is the room's own, no AP event: what the lab makes (and a placed library room's). */
export const isLocalLock = (entry) => lockEventsOf(entry).some((v) => v.local === true);
const isDoorRecord = (entry) => entry?.kind === 'door' && !entry.struck_by;

/** Does `rule` name `item` in some leaf? */
const namesItem = (rule, item) => !!rule && typeof rule === 'object'
    && (rule.args?.item_name === item || (rule.children ?? []).some((c) => namesItem(c, item)));

/** A lock's entry gates on (x, y), `{dir: gate id}`: those whose rule asks for the lock's own name. */
export function lockGatesAt(world, x, y) {
    const events = lockEventsOf(world.obstacleLib?.[getObstacle(world, x, y)]);
    const out = {};
    if (events.length === 0) return out;
    for (const dir of LOCK_SIDES) {
        const id = world.entryGates?.get(`${x},${y},${dir}`);
        if (id && events.some((v) => namesItem(world.obstacleLib[id]?.clear_rule, v.name))) out[dir] = id;
    }
    return out;
}

/** The ids of a library that belong to lab-made locks' own gates. No tool offers one. */
export function ownGateIds(lib) {
    const locks = Object.keys(lib ?? {}).filter((id) => isLocalLock(lib[id]));
    return new Set(Object.keys(lib ?? {}).filter((id) => locks.some((lock) => isOwnLockGate(lib, lock, id))));
}
/** The library the lab's Obstacle brush picks from: without lab-made locks (a lock is placed with its tool) and their gates. */
export function brushObstacles(lib) {
    const own = ownGateIds(lib);
    return Object.fromEntries(Object.entries(lib ?? {}).filter(([id, e]) => !own.has(id) && !isLocalLock(e)));
}

/** The tile a lock on (x, y) is opened from, "x,y". */
export function lockStand(x, y, side) {
    const [dx, dy] = STEP[side];
    return keyOf(x + dx, y + dy);
}
const isWallAt = (world, key) => {
    const [x, y] = xyOf(key);
    return x < 0 || y < 0 || x >= world.width || y >= world.height || getTile(world, x, y) === TILE_WALL;
};

/** The lab-made locks of a room whose opening tile is a wall, as their own tiles "x,y". */
export function shutLocks(world) {
    return [...(world.obstacles ?? [])].filter(([key, id]) => {
        const ev = lockEventsOf(world.obstacleLib?.[id]).find((v) => v.local === true);
        return ev !== undefined && isWallAt(world, lockStand(...xyOf(key), ev.probe));
    }).map(([key]) => key);
}

/**
 * ⛓ Everything in the room that sends a signal: `[{signal, kind, key, name}]`, `kind` `button`, `lock`, or the record's own (rope, pole).
 */
export function signalSources(world) {
    const out = [];
    const add = (signal, kind, said, key) => { if (typeof signal === 'string' && signal !== '') out.push({ signal, kind, key, name: thingAt(said, key) }); };
    for (const [key, id] of world?.buttons ?? []) add(world.buttonLib?.[id]?.holds, 'button', MECHANISM_SAID.button, key);
    for (const [key, id] of world?.obstacles ?? []) {
        const e = world.obstacleLib?.[id];
        if (e?.activates) add(e.activates, e.kind, e.kind === 'pole' ? 'light pole' : e.kind ?? 'obstacle', isStruckRecord(e) && e.at !== undefined ? e.at : key);
        for (const v of lockEventsOf(e)) if (v.local === true) add(v.name, 'lock', MECHANISM_SAID.lock, key);
    }
    return out;
}
/** The senders of `signal` by name, one per thing: "button at (2,1), rope at (4,3)". */
export const senderNames = (world, signal) => [...new Set(signalSources(world).filter((s) => s.signal === signal).map((s) => s.name))].join(', ');

/** The trap standing on (x, y), or null. (Two on one tile can only come from a hand-edited file: `mechanismProblems`.) */
export const trapAt = (world, x, y) => (world?.traps ?? []).find((t) => t.x === x && t.y === y) ?? null;
/** The pulser on (x, y), or null. */
export const pulserAt = (world, x, y) => (world?.pulsers ?? []).find((p) => p.x === x && p.y === y) ?? null;

/** The lane of a trap on (x, y) firing `side`: from its own tile when that is open, else from the next one, to the first wall. */
export function laneFrom(world, x, y, side) {
    const [dx, dy] = STEP[side];
    const out = [];
    let [cx, cy] = getTile(world, x, y) === TILE_WALL ? [x + dx, y + dy] : [x, y];
    while (!isWallAt(world, keyOf(cx, cy))) { out.push(keyOf(cx, cy)); cx += dx; cy += dy; }
    return out;
}
/** The tiles a new pulser on (x, y) reaches: the open ones beside it. */
export const reachFrom = (world, x, y) => LOCK_SIDES.map((side) => lockStand(x, y, side)).filter((key) => !isWallAt(world, key));

/** Does a button that stays down send `signal`? (a pulser cannot listen to it: the engine does not load the room) */
const latched = (world, signal) => [...(world.buttons?.values() ?? [])].some((id) => world.buttonLib?.[id]?.holds === signal && world.buttonLib[id].latch !== undefined);
/** Does a rope or pole of the room's library send `signal`? The engine refuses a pulser on it, so no tool offers it. */
export const strikeSends = (world, signal) => Object.values(world?.obstacleLib ?? {}).some((e) => e?.activates === signal);

const pulsed = (world, signal) => (world.pulsers ?? []).some((p) => p?.token === signal);

const cut = (world, id) => world._cut?.mechanisms?.[id] ?? null;
/** ⛔ An id a cut took away stays taken: its record may still be pasted back (`mazeStrikeFeatures.nextStruckId`'s rule). */
export const nextTrapId = (world) => nextFree('trap', (id) => Object.hasOwn(world.trapLib ?? {}, id) || cut(world, id) !== null);
export const nextButtonId = (world) => nextFree('button', (id) => Object.hasOwn(world.buttonLib ?? {}, id) || cut(world, id) !== null);
const nextObstacleId = (prefix) => (world) => nextFree(prefix, (id) => [id, `${id}_side`].some((n) => Object.hasOwn(world.obstacleLib ?? {}, n)) || cut(world, id) !== null);
export const nextDoorId = nextObstacleId('door');
export const nextLockId = nextObstacleId('lock');
/** A signal name no item, signal, event or record of the room has. */
export function freshName(world, base) {
    const taken = takenNames(world);
    return taken.has(base) ? nextFree(base, (n) => taken.has(n)) : base;
}

/* ── the check ──────────────────────────────────────────────────────── */

/**
 * ⛓⛓ **EVERY HALF-BUILT BUTTON, DOOR, LAB-MADE LOCK, ARROW TRAP AND PULSER OF A ROOM, BY NAME** (M37), `[]` for none. The engine's loader accepts all of
 * them silently. Run after each op here and when the lab closes a room, against the list the room had when it was opened: an
 * old problem never blocks a save, and never hides a new one.
 */
export function mechanismProblems(world) {
    const out = [];
    const bad = (said, key) => out.push(MECHANISM_TEXTS.incomplete(said, ...xyOf(key)));
    const filled = (n) => typeof n === 'string' && n !== '';
    for (const [key, id] of world?.buttons ?? []) {
        if (!filled(world.buttonLib?.[id]?.holds) || isWallAt(world, key)) bad(MECHANISM_SAID.button, key);
    }
    for (const [key, id] of world?.obstacles ?? []) {
        const e = world.obstacleLib?.[id];
        if (isDoorRecord(e) && !e.clear_rule && !(e.clear_set?.length > 0 && e.clear_set.every((set) => set.length > 0 && set.every(filled)))) {
            bad(MECHANISM_SAID.door, key);
        }
        if (!isLocalLock(e)) continue;
        const gates = lockGatesAt(world, ...xyOf(key));
        const shut = lockEventsOf(e).filter((v) => v.local === true);
        const whole = shut.length === 1 && filled(shut[0].name) && !ruleHasEmptyItem(e.clear_rule)
            && LOCK_SIDES.every((dir) => dir === OPPOSITE[shut[0].probe] || gates[dir] !== undefined);
        if (!whole) bad(MECHANISM_SAID.lock, key);
    }
    // ⛓ a lane or reach tile that became a wall is no problem: the room loads, and nobody can stand there
    const seen = new Set();
    for (const t of world?.traps ?? []) {
        const key = keyOf(t.x, t.y);
        const onGrid = t.x >= 0 && t.y >= 0 && t.x < world.width && t.y < world.height;
        if (!onGrid || seen.has(key) || !filled(world.trapLib?.[t.id]?.active) || !(t.lane?.length > 0) || new Set(t.lane).size !== t.lane.length) {
            bad(MECHANISM_SAID.trap, key);
        }
        seen.add(key);
    }
    for (const p of world?.pulsers ?? []) {
        if (!filled(p.token) || !(p.reach?.length > 0) || !isWallAt(world, keyOf(p.x, p.y))) bad(MECHANISM_SAID.pulser, keyOf(p.x, p.y));
    }
    return out;
}
const ruleHasEmptyItem = (rule) => !rule || (rule.rule === 'Has' && !rule.args?.item_name) || (rule.children ?? []).some(ruleHasEmptyItem);

/** The first problem of `world` that `before` (its list when the room was opened) does not have, or null. */
export function newMechanismProblem(world, before = []) {
    return mechanismProblems(world).find((p) => !before.includes(p)) ?? null;
}

/** The problems a library entry's room already had, as it was opened; `[]` for a room that cannot be read. */
export function openedMechanismProblems(entry) {
    try { return mechanismProblems(deserializeMazeWorld(entry.payload)); } catch { return []; }
}

/* ── writing: libraries and gates are replaced, never written into ───── */

const putButton = (world, id, entry) => { world.buttonLib = { ...world.buttonLib, [id]: entry }; };
const putObstacle = (world, id, entry) => { world.obstacleLib = { ...world.obstacleLib, [id]: entry }; };
function putGates(world, changes) {
    const gates = new Map(world.entryGates ?? []);
    for (const [key, id] of changes) if (id === null) gates.delete(key); else gates.set(key, id);
    if (gates.size > 0) world.entryGates = gates; else delete world.entryGates;
}

/** ⛓ What an erase removed, kept on the world and never saved, so that a MOVE (a cut, then a paste) finds it again. */
function remember(world, id, entry) {
    const was = world._cut ?? {};
    world._cut = { ...was, mechanisms: { ...was.mechanisms, [id]: entry } };
}
const isNamed = (world, id) => cellsOfObstacle(world, id).length > 0 || [...(world.entryGates?.values() ?? [])].includes(id)
    || (world.pulls ?? []).some((p) => p?.gate === id);

/** After a cell stopped holding button `id`: its record goes with its last cell. */
export function releaseButton(world, id) {
    const entry = world.buttonLib?.[id];
    if (!entry || [...(world.buttons?.values() ?? [])].includes(id)) return;
    remember(world, id, entry);
    world.buttonLib = without(world.buttonLib, id);
    if (Object.keys(world.buttonLib).length === 0) delete world.buttonLib;
}

/** After (x, y) stopped holding obstacle `id`, with the own gates it had there: a door's or lock's records go with its last cell. */
export function releaseMechanism(world, x, y, id, gates) {
    const entry = world.obstacleLib?.[id];
    if (!isDoorRecord(entry) && !isLockRecord(entry)) return;
    if (Object.keys(gates).length > 0) putGates(world, Object.keys(gates).map((dir) => [`${x},${y},${dir}`, null]));
    for (const gone of new Set([id, ...Object.values(gates)])) {
        if (isNamed(world, gone)) continue;
        remember(world, gone, world.obstacleLib[gone]);
        world.obstacleLib = without(world.obstacleLib, gone);
    }
}

/** The room's traps, with the lane index the engine asks; a room without one has none of the three fields. */
function putTraps(world, traps, lib = world.trapLib) {
    if (traps.length === 0) { delete world.traps; delete world.trapLib; delete world.trapLanes; return; }
    const lanes = new Map();
    traps.forEach((t, i) => t.lane.forEach((key) => lanes.set(key, [...(lanes.get(key) ?? []), i])));
    Object.assign(world, { traps, trapLib: lib, trapLanes: lanes });
}
const putPulsers = (world, pulsers) => { if (pulsers.length > 0) world.pulsers = pulsers; else delete world.pulsers; };

/** ⛓ Erase's part for the traps and the pulser on (x, y) (⚖ 1f216e17 Q2): what each is called, `[]` for none. */
export function releaseTrapsAndPulsers(world, x, y) {
    const here = (t) => t.x === x && t.y === y;
    const gone = (world.traps ?? []).filter(here);
    if (gone.length > 0) {
        const left = world.traps.filter((t) => !here(t));
        let lib = world.trapLib;
        for (const id of new Set(gone.map((t) => t.id))) {
            if (left.some((t) => t.id === id)) continue;
            remember(world, id, lib[id]);
            lib = without(lib, id);
        }
        putTraps(world, left, lib);
    }
    const pulser = pulserAt(world, x, y);
    if (pulser) {
        remember(world, `pulser of ${pulser.token}`, { token: pulser.token });
        putPulsers(world, world.pulsers.filter((p) => !here(p)));
    }
    return [...gone.map(() => MECHANISM_SAID.trap), ...(pulser ? [MECHANISM_SAID.pulser] : [])];
}

/** Why the wall on (x, y) cannot be opened: a pulser stands in it (M28), and the engine would not load the room. Null: it can. */
export const pulserWallRefusal = (world, x, y) => (pulserAt(world, x, y) ? refuse('pulser-on-wall', MECHANISM_TEXTS.pulserOnWall()) : null);

/* ── the ops ────────────────────────────────────────────────────────── */

/** A list of tiles an op names, as "x,y" of the grid, each once; null when it is not one. */
function tilesOf(world, list) {
    if (!Array.isArray(list) || new Set(list).size !== list.length) return null;
    const onGrid = (key) => /^\d+,\d+$/.test(key) && xyOf(key)[0] < world.width && xyOf(key)[1] < world.height;
    return list.every(onGrid) ? list : null;
}
const sameTiles = (a, b) => a.length === b.length && a.every((key) => b.includes(key));

/** Why pulser `i` of `pulsers` cannot reach what it does beside the others (what `checkPulsers` throws on): M25, M26, two pushes
 *  towards one tile, or null. */
function reachRefusal(pulsers, i) {
    const p = pulsers[i];
    const owner = new Map();
    const target = new Map();
    pulsers.forEach((q) => q.reach.forEach((key) => {
        const [x, y] = xyOf(key);
        if (!owner.has(key) || q !== p) owner.set(key, q);
        const d = awayDelta(q, { x, y });
        if (d !== null) target.set(`${q.x},${q.y}>${key}`, keyOf(x + d.dx, y + d.dy));
    }));
    for (const key of p.reach) if (owner.get(key) !== p) return refuse('reach-taken', MECHANISM_TEXTS.reachTaken(...xyOf(key), owner.get(key).x, owner.get(key).y));
    const onto = [...target.values()];
    if (onto.some((key) => owner.has(key))) return refuse('reach-pushes', MECHANISM_TEXTS.reachPushes());
    const meet = onto.find((key, n) => onto.indexOf(key) !== n);
    return meet === undefined ? null : refuse('reach-meets', MECHANISM_TEXTS.reachMeets(...xyOf(meet)));
}

/** Pulser `next` in the place of the one on its tile, or as a new one: a refusal, or null and it is written. */
function putPulser(world, next) {
    if (next.reach.length === 0) return refuse('no-reach', MECHANISM_TEXTS.noReach());
    const list = [...(world.pulsers ?? [])];
    const i = list.findIndex((p) => p.x === next.x && p.y === next.y);
    if (i < 0) list.push(next); else list[i] = next;
    const no = reachRefusal(list, i < 0 ? list.length - 1 : i);
    if (no) return no;
    putPulsers(world, list);
    return null;
}

/** Is `signal` a name of this room's signals, or of one a cut just took out of it? */
const knowsSignal = (world, signal) => signalNames(world).has(signal) || Object.values(world._cut?.mechanisms ?? {})
    .some((e) => [e?.holds, e?.active, e?.token, ...lockEventsOf(e).map((v) => v.name)].includes(signal));

const OPS = {
    /**
     * `{x, y, id, latch, signal}`: place button `id`, or change it when the tile already holds it. `signal` null: a new one, or the one
     * it has. A tile with any other button is taken.
     * `{x, y, copy}`: paste the button `copy`. A move's own record comes back as it was; a copy gets a record and a signal of its own.
     */
    setMechButton(world, op) {
        const { x, y } = op;
        const key = keyOf(x, y);
        if (getTile(world, x, y) === TILE_WALL) return refuse('wall-tile', 'A button must be on a floor tile.');
        if (op.copy !== undefined) return pasteButton(world, x, y, op.copy);
        if (typeof op.latch !== 'boolean') return null;
        const held = getButton(world, x, y);
        const no = held ? null : standRefusal(world, x, y);
        if (no) return no;
        const entry = held ? world.buttonLib?.[held] : null;
        if (held && (!entry || op.id !== held)) return occupied();
        const id = held ? ownButtonAt(world, key) : typeof op.id === 'string' && !Object.hasOwn(world.buttonLib ?? {}, op.id) ? op.id : nextButtonId(world);
        const signal = op.signal ?? entry?.holds ?? freshName(world, `${id}_held`);
        if (op.latch && pulsed(world, signal)) return refuse('pulser-on-latch', MECHANISM_TEXTS.pulserOnLatch());
        if (op.latch && world.obstacles?.has(key)) return occupied();
        const done = { op: 'setMechButton', x, y, id, latch: op.latch, signal };
        if (held) done.id = held; // ⛓ the replay changes the same button, and splits a shared record the same way
        if (entry && entry.holds === signal && (entry.latch !== undefined) === op.latch) return ok('button', '', done);
        const { latch, ...rest } = entry ?? { kind: 'button' };
        putButton(world, id, { ...rest, holds: signal, ...(op.latch ? { latch: latch ?? {} } : {}) });
        world.buttons.set(key, id);
        return ok('button', (op.latch ? MECHANISM_TEXTS.latchButton : MECHANISM_TEXTS.heldButton)(x, y), done);
    },

    /** `{x, y, id, signal}`: a door that is open while `signal` is on. */
    setSignalDoor(world, op) {
        const { x, y, signal } = op;
        const no = standRefusal(world, x, y);
        if (no) return no;
        const names = senderNames(world, signal);
        if (names === '') return refuse('no-source', MECHANISM_TEXTS.nothingToHear());
        const id = typeof op.id === 'string' && !Object.hasOwn(world.obstacleLib ?? {}, op.id) ? op.id : nextDoorId(world);
        putObstacle(world, id, { id, name: MECHANISM_SAID.door, color: COLORS.door, kind: 'door', clear_set: [[signal]] });
        world.obstacles.set(keyOf(x, y), id);
        return ok('obstacle', MECHANISM_TEXTS.door(x, y, names), { op: 'setSignalDoor', x, y, id, signal });
    },

    /**
     * `{x, y, id, side, item, signal}`: a lock the player opens with `item` from its `side`. The three other ways in are entry gates
     * that ask for the lock's own name, written next to a wall too, so that opening that wall later does not open the lock's back.
     */
    setSidedLock(world, op) {
        const { x, y, side, item } = op;
        if (!LOCK_SIDES.includes(side)) return null;
        const no = standRefusal(world, x, y);
        if (no) return no;
        if (typeof item !== 'string' || item === '') return refuse('no-lock-item', MECHANISM_TEXTS.chooseItem());
        if (signalNames(world).has(item)) return refuse('item-is-signal', MECHANISM_TEXTS.itemIsSignal(item));
        if (isWallAt(world, lockStand(x, y, side))) return refuse('side-is-wall', MECHANISM_TEXTS.sideIsWall(side));
        const shut = LOCK_SIDES.filter((dir) => dir !== OPPOSITE[side]);
        if (shut.some((dir) => world.entryGates?.has(`${x},${y},${dir}`))) return occupied();
        const id = typeof op.id === 'string' && !Object.hasOwn(world.obstacleLib ?? {}, op.id) ? op.id : nextLockId(world);
        const signal = op.signal ?? freshName(world, `${id}_open`);
        const base = { name: MECHANISM_SAID.lock, color: COLORS.lock, clear_set_type: 'rule' };
        putObstacle(world, id, { id, ...base, clear_rule: has(item), events: [{ name: signal, probe: side, local: true }] });
        putObstacle(world, `${id}_side`, { id: `${id}_side`, ...base, clear_rule: has(signal) });
        world.obstacles.set(keyOf(x, y), id);
        putGates(world, shut.map((dir) => [`${x},${y},${dir}`, `${id}_side`]));
        return ok('obstacle', MECHANISM_TEXTS.lock(x, y, item, side), { op: 'setSidedLock', x, y, id, side, item, signal });
    },

    /**
     * `{x, y, id, signal, fires, lane}`: place an arrow trap on a wall or a free floor tile, or change the one there. `lane` is every tile
     * it fires over, kept as it is when walls change later (the engine reads the stored tiles).
     * `{x, y, copy, label, lane}`: paste trap `copy`, its lane already moved along (tiles off the grid are left out).
     */
    setArrowTrap(world, op) {
        const { x, y, signal, fires } = op;
        if (op.copy !== undefined) return pasteTrap(world, op);
        const lane = tilesOf(world, op.lane);
        if (lane === null || !TRAP_FIRES.includes(fires)) return null;
        const held = trapAt(world, x, y);
        if (held && op.id !== held.id) return occupied();
        const no = held ? null : trapStandRefusal(world, x, y);
        if (no) return no;
        const entry = held ? world.trapLib[held.id] : null;
        const names = senderNames(world, signal);
        if (names === '' && entry?.active !== signal) return refuse('no-source', MECHANISM_TEXTS.nothingToHear());
        if (lane.length === 0) return refuse('empty-lane', MECHANISM_TEXTS.emptyLane());
        const done = { op: 'setArrowTrap', x, y, id: held?.id ?? null, signal, fires, lane };
        const sameRecord = entry !== null && entry.active === signal && entry.fires === fires;
        if (sameRecord && sameTiles(lane, held.lane)) return ok('trap', '', done);
        let id = held?.id;
        let lib = world.trapLib ?? {};
        if (!sameRecord) {
            // ⛔ a record several traps share is split before one of them is changed
            if (!held) id = typeof op.id === 'string' && !Object.hasOwn(lib, op.id) ? op.id : nextTrapId(world);
            else if (world.traps.filter((t) => t.id === held.id).length > 1) id = nextTrapId(world);
            lib = { ...lib, [id]: { ...(entry ?? { kind: 'arrow_trap', name: MECHANISM_SAID.trap }), active: signal, fires } };
        }
        const row = { x, y, id, label: held && held.label !== held.id ? held.label : id, lane };
        putTraps(world, held ? world.traps.map((t) => (t === held ? row : t)) : [...(world.traps ?? []), row], lib);
        // ⛔ when nothing sends the signal any more the sentence could name no sender: only a new way to fly is said, if the lane is one
        const ways = held && !sameTiles(lane, held.lane) ? LOCK_SIDES.filter((side) => sameTiles(laneFrom(world, x, y, side), lane)) : [];
        return ok('trap', names === '' ? (ways.length === 1 ? MECHANISM_TEXTS.arrowsNow(ways[0]) : '') : MECHANISM_TEXTS.trap(x, y, fires, names), { ...done, id: done.id ?? id });
    },

    /** `{x, y, of}`: the trap on tile `of` fires over (x, y) from now on, or no longer. */
    toggleLane(world, op) {
        const { x, y } = op;
        const trap = typeof op.of === 'string' ? trapAt(world, ...xyOf(op.of)) : null;
        if (!trap) return null;
        const key = keyOf(x, y);
        const covers = !trap.lane.includes(key);
        const lane = covers ? [...trap.lane, key] : trap.lane.filter((k) => k !== key);
        if (lane.length === 0) return refuse('empty-lane', MECHANISM_TEXTS.emptyLane());
        putTraps(world, world.traps.map((t) => (t === trap ? { ...t, lane } : t)));
        return ok('trap', MECHANISM_TEXTS[covers ? 'covers' : 'coversNoMore'](MECHANISM_SAID.trap, x, y), { op: 'toggleLane', x, y, of: op.of });
    },

    /**
     * `{x, y, signal, reach}`: place a pulser in a wall, or change the one there. `{…, copy: true}`: paste one, its reach already moved
     * along; whether a reach tile is open is not asked then, because the rest of the paste may still open it.
     */
    setPulser(world, op) {
        const { x, y, signal } = op;
        const copy = op.copy === true;
        const held = pulserAt(world, x, y);
        const reach = copy ? (op.reach ?? []).filter((key) => tilesOf(world, [key]) !== null) : tilesOf(world, op.reach);
        if (reach === null || typeof signal !== 'string' || reach.includes(keyOf(x, y))) return null;
        if (getTile(world, x, y) !== TILE_WALL) return refuse('not-wall', MECHANISM_TEXTS.pulserPlace());
        if (trapAt(world, x, y) || (copy && held)) return occupied();
        if (latched(world, signal)) return refuse('pulser-on-latch', MECHANISM_TEXTS.pulserOnLatch());
        if (strikeSends(world, signal)) return refuse('pulser-on-strike', STRIKE_TEXTS.pulserOnStrike());
        const names = senderNames(world, signal);
        if (copy && !knowsSignal(world, signal)) return refuse('not-in-room', STRIKE_TEXTS.notInRoom(MECHANISM_SAID.pulser));
        if (!copy && names === '' && held?.token !== signal) return refuse('no-source', MECHANISM_TEXTS.nothingToHear());
        const done = { op: 'setPulser', x, y, signal, reach, ...(copy ? { copy } : {}) };
        if (held && held.token === signal && sameTiles(reach, held.reach)) return ok('pulser', '', done);
        if (!copy && reach.some((key) => isWallAt(world, key) && !held?.reach.includes(key))) return refuse('reach-wall', MECHANISM_TEXTS.pulserPlace());
        return putPulser(world, { x, y, token: signal, reach }) ?? ok('pulser', names === '' ? '' : MECHANISM_TEXTS.pulser(x, y, names), done);
    },

    /** `{x, y, of}`: the pulser on tile `of` reaches (x, y) from now on, or no longer. */
    toggleReach(world, op) {
        const { x, y } = op;
        const pulser = typeof op.of === 'string' ? pulserAt(world, ...xyOf(op.of)) : null;
        const key = keyOf(x, y);
        if (!pulser || key === op.of) return null;
        const covers = !pulser.reach.includes(key);
        if (covers && isWallAt(world, key)) return refuse('reach-wall', MECHANISM_TEXTS.pulserPlace());
        const reach = covers ? [...pulser.reach, key] : pulser.reach.filter((k) => k !== key);
        return putPulser(world, { ...pulser, reach })
            ?? ok('pulser', MECHANISM_TEXTS[covers ? 'covers' : 'coversNoMore'](MECHANISM_SAID.pulser, x, y), { op: 'toggleReach', x, y, of: op.of });
    },
};

/** Can a new arrow trap stand on (x, y), a wall or a free floor tile? A refusal, or null. */
function trapStandRefusal(world, x, y) {
    if (getTile(world, x, y) === TILE_WALL) return pulserAt(world, x, y) ? occupied() : null;
    return standRefusal(world, x, y);
}

/** ⛓ A move's own record comes back as it was; a copy of a trap that is still there gets a record of its own, with the same signal. */
function pasteTrap(world, op) {
    const { x, y, copy, label } = op;
    const entry = world.trapLib?.[copy] ?? cut(world, copy);
    if (!entry) return refuse('not-in-room', STRIKE_TEXTS.notInRoom(MECHANISM_SAID.trap));
    if (trapAt(world, x, y) || (getTile(world, x, y) === TILE_WALL && pulserAt(world, x, y))) return occupied();
    const lane = (op.lane ?? []).filter((key) => tilesOf(world, [key]) !== null);
    if (lane.length === 0) return refuse('empty-lane', MECHANISM_TEXTS.emptyLane());
    const id = (world.traps ?? []).some((t) => t.id === copy) ? nextTrapId(world) : copy;
    putTraps(world, [...(world.traps ?? []), { x, y, id, label: label === undefined || label === copy ? id : label, lane }], { ...world.trapLib, [id]: entry });
    const names = senderNames(world, entry.active);
    return ok('trap', names === '' ? '' : MECHANISM_TEXTS.trap(x, y, entry.fires, names), { op: 'setArrowTrap', x, y, copy, ...(label === undefined ? {} : { label }), lane });
}

/** ⛔ A record several tiles share is split before one of them is changed. */
function ownButtonAt(world, key) {
    const id = world.buttons.get(key);
    return [...world.buttons.values()].filter((v) => v === id).length === 1 ? id : nextButtonId(world);
}

function pasteButton(world, x, y, id) {
    const entry = world.buttonLib?.[id] ?? cut(world, id);
    if (!entry) return refuse('not-in-room', STRIKE_TEXTS.notInRoom(MECHANISM_SAID.button));
    const key = keyOf(x, y);
    if (entry.latch !== undefined && world.obstacles?.has(key)) return occupied();
    if (entry.latch !== undefined && pulsed(world, entry.holds) && ![...world.buttons.values()].includes(id)) {
        return refuse('pulser-on-latch', MECHANISM_TEXTS.pulserOnLatch());
    }
    const as = [...world.buttons.values()].includes(id) ? nextButtonId(world) : id;
    putButton(world, as, as === id ? entry : { ...entry, holds: freshName(world, `${as}_held`) });
    world.buttons.set(key, as);
    return ok('button', (entry.latch === undefined ? MECHANISM_TEXTS.heldButton : MECHANISM_TEXTS.latchButton)(x, y), { op: 'setMechButton', x, y, copy: id });
}

/** Is `id` a signal door or a one-sided lock of this room (or one a cut just took out of it)? */
export const isMechanismId = (world, id) => {
    const entry = world.obstacleLib?.[id] ?? cut(world, id);
    return isDoorRecord(entry) || isLockRecord(entry);
};

/** `value` with every string `from` (an item a rule, a combination or an event names) written `to`. */
const renamed = (value, from, to) => (typeof value === 'string' ? (value === from ? to : value)
    : Array.isArray(value) ? value.map((v) => renamed(v, from, to))
        : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renamed(v, from, to)])) : value);

/**
 * ⛓ PLACE DOOR OR LOCK `id` BY ITS ID (a paste, a move, the Obstacle brush). A door is the same door again: one record, the same
 * signal. A lock comes with its entry gates (`gates`, `{dir: gate id}`, as they were on the tile it was copied from): without them it
 * would open from every side. A copy of a lab-made lock gets records and a name of its own; a loaded lock's name is an AP event, so a
 * copy of it is the same lock on a second tile. A record a cut took away comes back as it was.
 */
export function placeMechanismCopy(world, x, y, id, gates = null) {
    const get = (n) => world.obstacleLib?.[n] ?? cut(world, n);
    const entry = get(id);
    const cells = cellsOfObstacle(world, id);
    const from = isLockRecord(entry) ? gates ?? (cells.length > 0 ? lockGatesAt(world, ...xyOf(cells[0])) : {}) : {};
    const dirs = Object.keys(from);
    if (dirs.some((dir) => !get(from[dir]))) return refuse('not-in-room', STRIKE_TEXTS.notInRoom(MECHANISM_SAID.lock));
    if (dirs.some((dir) => world.entryGates?.has(`${x},${y},${dir}`))) return occupied();
    const op = { op: 'setObstacle', x, y, id, ...(gates ? { gates } : {}) };
    let as = id;
    const gateAs = new Map(dirs.map((dir) => [from[dir], from[dir]]));
    if (cells.length > 0 && isLocalLock(entry)) {
        as = nextLockId(world);
        let mine = entry;
        const own = new Map([...gateAs.keys()].map((g, i) => [g, { to: i === 0 ? `${as}_side` : `${as}_side_${i + 1}`, record: get(g) }]));
        for (const [i, v] of lockEventsOf(entry).entries()) {
            const name = freshName(world, i === 0 ? `${as}_open` : `${as}_open_${i + 1}`);
            mine = renamed(mine, v.name, name);
            for (const o of own.values()) o.record = renamed(o.record, v.name, name);
        }
        putObstacle(world, as, { ...mine, id: as });
        for (const [g, { to, record }] of own) {
            putObstacle(world, to, { ...record, id: to });
            gateAs.set(g, to);
        }
    } else {
        for (const n of [id, ...gateAs.keys()]) if (!Object.hasOwn(world.obstacleLib ?? {}, n)) putObstacle(world, n, get(n));
    }
    world.obstacles.set(keyOf(x, y), as);
    if (dirs.length > 0) putGates(world, dirs.map((dir) => [`${x},${y},${dir}`, gateAs.get(from[dir])]));
    return ok('obstacle', `Placed obstacle ${as} at (${x},${y}).`, op);
}

/** Why the entry gate (x, y, dir) cannot be changed by hand: it is a lab-made lock's own (M35). Null: it can. */
export function ownGateRefusal(world, x, y, dir) {
    return isOwnLockGate(world.obstacleLib, getObstacle(world, x, y), world.entryGates?.get(`${x},${y},${dir}`))
        ? refuse('own-gate', MECHANISM_TEXTS.ownGate(x, y)) : null;
}

/** Does this room load with its latching buttons, locks and pulsers as they are? (what `checkButtonLib`, `sidedOpeners` and `checkPulsers` throw on) */
function engineTakes(world) {
    try {
        checkButtonLib(world, 'mazeMechanisms');
        sidedOpeners(world);
        const cell = (key) => { const [x, y] = xyOf(key); return { x, y }; };
        checkPulsers((world.pulsers ?? []).map((p) => ({ ...p, reach: p.reach.map(cell) })), world, 'mazeMechanisms');
        return true;
    } catch { return false; }
}

const WRITTEN = ['obstacles', 'obstacleLib', 'buttons', 'buttonLib', 'entryGates', 'traps', 'trapLib', 'trapLanes', 'pulsers', '_cut'];

/**
 * ⛓ ONE MECHANISM OP on `world`, all or nothing, as `applyStrikeOp`: on a draft, whose fields the world takes only when the op was
 * accepted, left nothing half-built that was not there before, and the engine still takes the room. `null`: not an op it can read.
 */
export function applyMechanismOp(world, op, run = OPS[op.op]) {
    const draft = { ...world, obstacles: new Map(world.obstacles), buttons: new Map(world.buttons ?? []) };
    const res = run(draft, op);
    if (!res?.ok) return res;
    const problem = newMechanismProblem(draft, mechanismProblems(world));
    if (problem !== null) return refuse('mechanism', problem);
    if (!engineTakes(draft) && engineTakes(world)) return occupied();
    for (const f of WRITTEN) if (draft[f] === undefined) delete world[f]; else world[f] = draft[f];
    return res;
}
