/**
 * ⛓⛓ F5 lab-maze-mechanisms — **THE MECHANISMS' EDITOR OPS AND THEIR ONE CHECK**: buttons held down or staying down, doors
 * opened by a signal, and one-sided locks. `mazeRoomEditor.applyEditOp` runs the ops; `mazeLabMechanismTools.js` builds them.
 * Every text a person sees is in `MECHANISM_TEXTS`, approved exactly as written (⚖ the maintainer
 * 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17), or one of F4's `STRIKE_TEXTS`.
 *
 * ⛔ COPY-ON-WRITE: `cloneWorld` shares `buttonLib`, `obstacleLib` and `entryGates` by reference, so every write REPLACES them.
 * ⛔ RESETS ON EACH VISIT (⚖ 1f216e17 Q1): a button that stays down gets `latch: {}` and a lock's name the mark `local`, never an
 *   event. A copy of a loaded one keeps the events it has.
 * ⛓ ERASE TAKES THE THING'S OWN DATA (⚖ 1f216e17 Q2): a button or door its record, a lock also its entry gates and their record.
 *   Whatever waited for its signal stays. The older button tool's records are left, as before (the export skips unused ones).
 */
import {
    TILE_WALL, checkButtonLib, deserializeMazeWorld, getButton, getObstacle, getTile, sidedOpeners,
} from './mazeRoomEngine.js';
import { isOwnLockGate } from './mazeDerivationStatus.js';
import { STRIKE_TEXTS, cellsOfObstacle, isStruckRecord, nextFree, signalNames, standRefusal, takenNames, thingAt } from './mazeStrikeFeatures.js';

export const MECHANISM_OPS = Object.freeze(['setMechButton', 'setSignalDoor', 'setSidedLock']);

/** How a person reads each thing. */
export const MECHANISM_SAID = Object.freeze({ button: 'button', door: 'door', lock: 'one-sided lock' });

/** ⛓ M11–M14, M20–M23, M35–M37, pinned by exact text in `mazeMechanisms.test.js`. */
export const MECHANISM_TEXTS = Object.freeze({
    heldButton: (x, y) => `Placed a button at (${x},${y}). It sends its signal while the player or a block is on it.`,
    latchButton: (x, y) => `Placed a button at (${x},${y}). Once pressed, it stays down until the player leaves the room.`,
    door: (x, y, names) => `Placed a door at (${x},${y}), opened by ${names}.`,
    lock: (x, y, item, side) => `Placed a one-sided lock at (${x},${y}). It opens with ${item} from the ${side} side, and stays open until the player leaves the room.`,
    nothingToHear: () => 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.',
    chooseItem: () => 'Choose the item that opens the lock first.',
    sideIsWall: (side) => `The player cannot stand on the ${side} side of this lock: that tile is a wall.`,
    pulserOnLatch: () => 'A pulser cannot listen to a button that stays down.',
    itemIsSignal: (item) => `"${item}" is already the name of a signal in this room, so it cannot open a lock.`,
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

const pulsed = (world, signal) => (world.pulsers ?? []).some((p) => p?.token === signal);

const cut = (world, id) => world._cut?.mechanisms?.[id] ?? null;
/** ⛔ An id a cut took away stays taken: its record may still be pasted back (`mazeStrikeFeatures.nextStruckId`'s rule). */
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
 * ⛓⛓ **EVERY HALF-BUILT BUTTON, DOOR AND LAB-MADE LOCK OF A ROOM, BY NAME** (M37), `[]` for none. The engine's loader accepts all of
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

/* ── the ops ────────────────────────────────────────────────────────── */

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
};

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

/** Does this room load with its latching buttons and locks as they are? (what `checkButtonLib` and `sidedOpeners` throw on) */
function engineTakes(world) {
    try { checkButtonLib(world, 'mazeMechanisms'); sidedOpeners(world); return true; } catch { return false; }
}

const WRITTEN = ['obstacles', 'obstacleLib', 'buttons', 'buttonLib', 'entryGates', '_cut'];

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
