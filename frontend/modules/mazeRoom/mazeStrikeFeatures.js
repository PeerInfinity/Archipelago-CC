/**
 * ⛓⛓ F4 lab-maze-strike-family — **THE STRIKE FAMILY'S EDITOR OPS AND ITS ONE CHECK** (breakable rock, light pole,
 * rope, strike item, block kind). `mazeRoomEditor.applyEditOp` runs the ops; the tools that build them are
 * `mazeLabStrikeTools.js`. Every text a person sees is in `STRIKE_TEXTS`, approved exactly as written (⚖ the
 * maintainer 3e17f274-d2f4-4f83-b3bd-a7f900c4da6a, 2026-12-16, Q2; the last six 0a8311ba-1e08-483f-9487-9e9420825bd4).
 *
 * ⛔ COPY-ON-WRITE: `cloneWorld` shares `obstacleLib`, `actionLib` and `blockLib` by reference, and the engine caches
 *   stances and ropes per library OBJECT. So every write here REPLACES the library and the record, never into them.
 * ⛔ A record belongs to ONE placed feature (`rock_N`, `pole_N`, `rope_N`): made by the op that places it, removed by
 *   the op that removes its last cell (kept while an entry gate names it). A record a loaded room already held unused is
 *   left alone. A strike item is shared on purpose, and goes with the last record naming it.
 * ⛔ No op writes `event`, `opened_by` or `events` (⚖ 3e17f274 Q1: what the lab makes resets on every visit); a copy
 *   keeps the ones it has.
 */
import { actionItems, TILE_WALL, getTile, getItem, getObstacle, getBlock, getButton, isExit } from './mazeRoomEngine.js';

export const STRIKE_OPS = Object.freeze(['setStruck', 'setStance', 'clearStance', 'setStrikeItem', 'setBlockKind', 'setStruckBy']);

/** What each struck feature writes. `said` is how a person reads it. */
export const STRUCK_FEATURES = Object.freeze({
    rock: Object.freeze({ said: 'rock', color: '#7a6a55', signal: null }),
    pole: Object.freeze({ said: 'light pole', color: '#d8c84a', signal: 'lit' }),
    rope: Object.freeze({ said: 'rope', color: '#b08a4a', signal: 'cut' }),
});

/** ⛓ T12–T29 (⚖ the maintainer 3e17f274, 2026-12-16), pinned by exact text in `mazeStrikeFeatures.test.js`. */
export const STRIKE_TEXTS = Object.freeze({
    chooseItem: () => 'Choose a strike item first.', // T12
    placed: (feature, x, y, item) => `Placed a ${feature} at (${x},${y}), opened by ${item}.`, // T14
    itemNow: (item, key, names) => `The strike item is now ${item}, on key ${key}. It is used by: ${names}.`, // T15
    anySide: (thing, item) => `The ${thing} can now be struck from any side with ${item}.`, // T16
    stanceOnWall: () => 'A strike stance must be on a floor tile.', // T20
    occupied: () => 'Tile already holds an exit, the entrance or an entity; erase it first.', // T21
    keyTaken: (key, item) => `Key ${key} is already used by ${item}.`, // T22
    itemIsSignal: (item) => `"${item}" is already the name of a signal in this room, so it cannot be a strike item.`, // T23
    ruleLocked: (items) => `This strike needs ${items}, and this tool cannot change that.`, // T24
    notInRoom: (feature) => `The ${feature} you copied is not in this room, so it cannot be pasted here.`, // T26
    noStrikeItem: (thing) => `The ${thing} has no strike item that can open it.`, // T27
    noItemName: (names) => `The strike item used by ${names} has no item name.`, // T28
    wrongTile: (thing) => `The ${thing} is stored under a tile it does not cover.`, // T29
    // ⛓ ⚖ the maintainer 4efacdbf-609e-43ef-94df-20d97875b4dd, 2026-12-19
    pulserOnStrike: () => 'A pulser cannot listen to a rope or a light pole.',
    // ⛓ ⚖ the maintainer 0a8311ba, 2026-12-16: said by the press that made the change, never by one that changed nothing
    stanceAdded: (thing, x, y, dir, item) => `The ${thing} can now be struck from (${x},${y}) facing ${dir} with ${item}.`,
    stanceRemoved: (thing, x, y, dir, item) => `The ${thing} can no longer be struck from (${x},${y}) facing ${dir} with ${item}.`,
    blockWalked: (x, y) => `The block at (${x},${y}) is now pushed by walking.`,
    blockStruck: (x, y, item) => `The block at (${x},${y}) is now pushed by a strike with ${item}.`,
    itemAdded: (thing, item) => `The ${thing} can now also be opened with ${item}.`,
    itemRemoved: (thing, item) => `The ${thing} can no longer be opened with ${item}.`,
});

const DIRS = ['N', 'E', 'S', 'W'];
const keyOf = (x, y) => `${x},${y}`;
const xyOf = (key) => key.split(',').map(Number);
const rowMajor = (a, b) => { const [ax, ay] = xyOf(a); const [bx, by] = xyOf(b); return (ay - by) || (ax - bx); };
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([id]) => id !== k));
const ok = (type, description, op) => ({ ok: true, type, description, op: Object.freeze({ ...op }) });
const refuse = (reason, description) => ({ ok: false, type: 'noop', reason, description, op: null });

/* ── reading a room ─────────────────────────────────────────────────── */

export const isStruckRecord = (entry) => Object.hasOwn(STRUCK_FEATURES, entry?.kind ?? '');

/** The cells holding obstacle `id`, row-major. */
export const cellsOfObstacle = (world, id) => [...(world?.obstacles ?? [])].filter(([, v]) => v === id).map(([k]) => k).sort(rowMajor);

/** "rock at (4,1)": a thing is named by its kind and its tile, never by its internal id. */
export const thingAt = (said, key) => `${said} at (${key})`;
const struckThing = (world, id) => {
    const entry = world.obstacleLib[id];
    const cells = cellsOfObstacle(world, id);
    return thingAt(STRUCK_FEATURES[entry.kind].said, cells.includes(entry.at) ? entry.at : cells[0] ?? entry.at);
};

/** A strike's items, as a person reads them: "A", "A and B", "A, B and C". `label`: how one item is written. */
export function strikeItemText(action, label = (item) => item) {
    const items = actionItems(action).map((item) => label(item));
    return items.length < 2 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Does this block kind move by being walked into, and nothing else? (what a block without a kind does) */
const isPlainWalk = (e) => e?.walk === true && e.struckBy.length === 0 && !e.pulsed && !e.wake;
const kindNames = (e, action) => e.struckBy.includes(action) || (e.wake?.struckBy.includes(action) ?? false);

/**
 * What a block that became one of kind `e` is now pushed by. ⛔ '' for a kind both walked and struck, or that a pulse
 * moves or wakes: there are no approved words for those.
 */
function blockKindLine(world, x, y, e) {
    if (isPlainWalk(e)) return STRIKE_TEXTS.blockWalked(x, y);
    if (!e || e.walk || e.pulsed || e.wake || e.struckBy.length === 0) return '';
    return STRIKE_TEXTS.blockStruck(x, y, e.struckBy.map((a) => strikeItemText(world.actionLib?.[a])).join(', '));
}

/** The things in the room a strike item opens or moves, by name. */
export function usersOfAction(world, action) {
    const out = [];
    for (const id of new Set(world.obstacles?.values() ?? [])) {
        const entry = world.obstacleLib?.[id];
        if (isStruckRecord(entry) && (entry.struck_by ?? []).includes(action)) out.push(struckThing(world, id));
    }
    for (const [key, kind] of world.blocks ?? []) {
        const e = world.blockLib?.[kind];
        if (e && kindNames(e, action)) out.push(thingAt('block', key));
    }
    return out;
}

/** Every in-room signal: what a button holds, a pole or rope sends, a lab-made lock's own name, and what a trap or pulser waits for. */
export function signalNames(world) {
    return new Set([
        ...Object.values(world.buttonLib ?? {}).map((e) => e?.holds),
        ...Object.values(world.obstacleLib ?? {}).map((e) => e?.activates),
        ...Object.values(world.obstacleLib ?? {}).flatMap((e) => (Array.isArray(e?.events) ? e.events : []).filter((v) => v?.local === true).map((v) => v.name)),
        ...Object.values(world.trapLib ?? {}).map((e) => e?.active),
        ...(world.pulsers ?? []).map((p) => p?.token),
    ].filter((n) => typeof n === 'string' && n !== ''));
}

/** Every name a new signal must not take. */
export function takenNames(world) {
    const out = signalNames(world);
    const add = (n) => { if (typeof n === 'string') out.add(n); };
    for (const lib of [world.itemLib, world.obstacleLib, world.buttonLib, world.trapLib]) Object.keys(lib ?? {}).forEach(add);
    for (const a of Object.values(world.actionLib ?? {})) actionItems(a).forEach(add);
    for (const e of Object.values(world.buttonLib ?? {})) add(e?.latch?.event);
    for (const e of Object.values(world.obstacleLib ?? {})) {
        add(e?.event);
        add(e?.opened_by);
        for (const ev of Array.isArray(e?.events) ? e.events : []) add(typeof ev === 'string' ? ev : ev?.event ?? ev?.name);
        for (const set of e?.clear_set ?? []) for (const n of set) add(n);
    }
    return out;
}

export const nextFree = (prefix, taken) => { for (let n = 1; ; n += 1) if (!taken(`${prefix}_${n}`)) return `${prefix}_${n}`; };
/** ⛔ An id a cut took away stays taken: its record may still be pasted back, and must not find another one there. */
export const nextStruckId = (world, feature) => nextFree(feature,
    (id) => Object.hasOwn(world.obstacleLib ?? {}, id) || recall(world, 'obstacles', id) !== null);
export const nextActionId = (world) => nextFree('strike',
    (id) => Object.hasOwn(world.actionLib ?? {}, id) || recall(world, 'actions', id) !== null);
function freshSignal(world, id, feature) {
    const taken = takenNames(world);
    const base = `${id}_${STRUCK_FEATURES[feature].signal}`;
    return taken.has(base) ? nextFree(base, (n) => taken.has(n)) : base;
}

/** The block kind (its id) that is only walk-pushed, or a free id for a new one. */
export function walkKindOf(world) {
    const lib = world.blockLib ?? {};
    const found = Object.keys(lib).find((k) => isPlainWalk(lib[k]));
    if (found) return found;
    return Object.hasOwn(lib, 'walk') ? nextFree('walk', (k) => Object.hasOwn(lib, k)) : 'walk';
}
/** The block kind that only `action` moves, or a free id for a new one. */
export function struckKindOf(world, action) {
    const lib = world.blockLib ?? {};
    return Object.keys(lib).find((k) => !lib[k].walk && !lib[k].pulsed && !lib[k].wake
        && lib[k].struckBy.length === 1 && lib[k].struckBy[0] === action) ?? nextFree('struck', (k) => Object.hasOwn(lib, k) || recall(world, 'kinds', k) !== null);
}

/* ── the check ──────────────────────────────────────────────────────── */

/**
 * ⛓⛓ **THE FIRST HALF-BUILT STRIKE FEATURE IN A ROOM, BY NAME, OR NULL** (T27–T29). The engine's loader accepts all
 * three silently, so this runs after each op here and when the lab closes a room. Not run when a room is opened.
 */
export function strikeFeatureProblem(world) {
    const lib = world?.obstacleLib ?? {};
    for (const id of new Set(world?.obstacles?.values() ?? [])) {
        const entry = lib[id];
        if (!isStruckRecord(entry)) continue;
        const by = entry.struck_by ?? [];
        if (by.length === 0 || by.some((a) => !world.actionLib?.[a])) return STRIKE_TEXTS.noStrikeItem(struckThing(world, id));
        if (entry.at !== undefined && !cellsOfObstacle(world, id).includes(entry.at)) return STRIKE_TEXTS.wrongTile(struckThing(world, id));
    }
    for (const [action, entry] of Object.entries(world?.actionLib ?? {})) {
        if (actionItems(entry).length > 0) continue;
        const users = usersOfAction(world, action);
        if (users.length > 0) return STRIKE_TEXTS.noItemName(users.join(', '));
    }
    return null;
}

/* ── writing: libraries are replaced, never written into ────────────── */

const putObstacle = (world, id, entry) => { world.obstacleLib = { ...world.obstacleLib, [id]: entry }; };
const putAction = (world, id, entry) => { world.actionLib = { ...world.actionLib, [id]: entry }; };

/**
 * ⛓ What an erase removed, kept on the world (never serialized, like `_exitsByPos`): a MOVE is a cut then a paste, and
 * the paste must find the record the cut took away. `setObstacle`/`setBlockKind` of an id this room never held is refused.
 */
function remember(world, what, id, entry) {
    const cut = world._cut ?? {};
    world._cut = { ...cut, [what]: { ...cut[what], [id]: entry } };
}
const recall = (world, what, id) => world._cut?.[what]?.[id] ?? null;

/** Drop each action of `ids` that no record of the room names any more. */
function releaseActions(world, ids) {
    for (const id of new Set(ids)) {
        if (!Object.hasOwn(world.actionLib ?? {}, id)) continue;
        const named = Object.values(world.obstacleLib ?? {}).some((e) => (e?.struck_by ?? []).includes(id))
            || Object.values(world.blockLib ?? {}).some((e) => kindNames(e, id));
        if (named) continue;
        remember(world, 'actions', id, world.actionLib[id]);
        world.actionLib = without(world.actionLib, id);
    }
}

/** ⛓ After a cell stopped holding struck obstacle `id`: its canonical cell moves, or its record and strike items go. */
export function releaseObstacle(world, x, y, id) {
    const entry = world.obstacleLib?.[id];
    if (!isStruckRecord(entry)) return;
    const gone = keyOf(x, y);
    const left = cellsOfObstacle(world, id);
    const before = recall(world, 'obstacles', id);
    remember(world, 'obstacles', id, { entry, cells: [...new Set([...(before?.cells ?? []), ...left, gone])] });
    if (left.length > 0) {
        if (entry.at === gone) putObstacle(world, id, { ...entry, at: left[0] });
        return;
    }
    // ⛓ F6 (lab-maze-pull-tool) — nor while a trap that pulls you in names it as its gate: the room would not load without it.
    if ([...(world.entryGates?.values() ?? [])].includes(id) || (world.pulls ?? []).some((p) => p?.gate === id)) return;
    world.obstacleLib = without(world.obstacleLib, id);
    releaseActions(world, entry.struck_by ?? []);
}

/** ⛓ After a block of `kind` went: the kind goes with its last block, and a room left with only walked blocks has none. */
export function releaseBlockKind(world, kind) {
    const entry = world.blockLib?.[kind];
    if (!entry || [...(world.blocks?.values() ?? [])].includes(kind)) return;
    if (Object.values(world.blockLib).some((e) => e.wake?.becomes === kind)) return;
    remember(world, 'kinds', kind, entry);
    world.blockLib = without(world.blockLib, kind);
    releaseActions(world, [...entry.struckBy, ...(entry.wake?.struckBy ?? [])]);
    if (entry.wake) releaseBlockKind(world, entry.wake.becomes);
    const rest = Object.values(world.blockLib ?? {});
    if (world.blockLib && (rest.length === 0 || (rest.length === 1 && isPlainWalk(rest[0])))) {
        world.blocks = new Map([...(world.blocks ?? [])].map(([k]) => [k, true]));
        delete world.blockLib;
    }
}

/** Hold block kind `kind`; the room's plain blocks become walked ones with the first kind (⚖ 3e17f274 Q4). */
function ensureBlockKind(world, kind, entry) {
    if (Object.hasOwn(world.blockLib ?? {}, kind)) return;
    world.blockLib = { ...world.blockLib, [kind]: entry };
    if ([...(world.blocks?.values() ?? [])].every((k) => typeof k === 'string')) return;
    const walk = walkKindOf(world);
    if (!Object.hasOwn(world.blockLib, walk)) world.blockLib = { ...world.blockLib, [walk]: WALK_KIND };
    world.blocks = new Map([...world.blocks].map(([k, v]) => [k, typeof v === 'string' ? v : walk]));
}
const WALK_KIND = Object.freeze({ walk: true, struckBy: Object.freeze([]), pulsed: false, wake: null });

/** The plain Block brush: the kind it writes — none in a room without kinds, else the walked one (⚖ 3e17f274 Q4). */
export function plainBlockKind(world) {
    if (!world.blockLib) return true;
    const walk = walkKindOf(world);
    ensureBlockKind(world, walk, WALK_KIND);
    return walk;
}

/** Why `item` on `key` cannot be strike item `action`'s, or null. `key` null: the engine picks a free one. */
function strikeItemRefusal(world, action, item, key) {
    if (signalNames(world).has(item)) return refuse('item-is-signal', STRIKE_TEXTS.itemIsSignal(item));
    if (key !== null) {
        const other = Object.entries(world.actionLib ?? {}).find(([id, e]) => id !== action && String(e?.key ?? '').toLowerCase() === key);
        if (other) return refuse('key-taken', STRIKE_TEXTS.keyTaken(key.toUpperCase(), strikeItemText(other[1])));
    }
    return null;
}

/** The room's strike item `action`, added from `{item, key}` when it lacks it. Returns a refusal or null. */
function ensureAction(world, { action, item, key = null }) {
    if (typeof action === 'string' && Object.hasOwn(world.actionLib ?? {}, action)) return null;
    if (!action || typeof item !== 'string' || item === '') return refuse('no-strike-item', STRIKE_TEXTS.chooseItem());
    const k = key === null ? null : String(key).toLowerCase();
    const no = strikeItemRefusal(world, action, item, k);
    if (no) return no;
    putAction(world, action, { item, primitive: 'strike', condition: 'strikes', ...(k === null ? {} : { key: k }) });
    return null;
}

/** ⛔ An obstacle without `at` keeps one state PER CELL; a stance or a strike item for one of several cells splits it off. */
function ownRecordAt(world, key) {
    const id = world.obstacles.get(key);
    const entry = world.obstacleLib[id];
    if (entry.at !== undefined) return id;
    if (cellsOfObstacle(world, id).length === 1) return id;
    const own = nextStruckId(world, entry.kind);
    putObstacle(world, own, { ...entry, id: own });
    world.obstacles.set(key, own);
    return own;
}

const pulserHears = (world, signal) => signal !== undefined && (world.pulsers ?? []).some((p) => p?.token === signal);

/** Can anything new stand on (x, y)? A refusal, or null. */
export function standRefusal(world, x, y) {
    if (getTile(world, x, y) === TILE_WALL) return refuse('wall-tile', 'Obstacle must be on a floor tile.');
    if (isExit(world, x, y) || (world.entrance.x === x && world.entrance.y === y)
        || getItem(world, x, y) || getObstacle(world, x, y) || getBlock(world, x, y) || getButton(world, x, y)) {
        return refuse('occupied', STRIKE_TEXTS.occupied());
    }
    return null;
}

/* ── the ops ────────────────────────────────────────────────────────── */

const struckAt = (world, x, y) => {
    const id = getObstacle(world, x, y);
    return isStruckRecord(world.obstacleLib?.[id]) ? id : null;
};

const OPS = {
    /** `{x, y, feature, action, item, key, id, signal}`: place one, or (a rope, with the id it has) extend it. */
    setStruck(world, op) {
        const { x, y, feature, action } = op;
        if (!Object.hasOwn(STRUCK_FEATURES, feature)) return null;
        const { said, color, signal } = STRUCK_FEATURES[feature];
        const held = op.id === undefined ? undefined : world.obstacleLib?.[op.id];
        const extends_ = feature === 'rope' && held?.kind === 'rope' && cellsOfObstacle(world, op.id).length > 0;
        const no = standRefusal(world, x, y) ?? (extends_ ? null : ensureAction(world, op));
        if (no) return no;
        if (extends_) {
            world.obstacles.set(keyOf(x, y), op.id);
            const by = (held.struck_by ?? []).map((a) => strikeItemText(world.actionLib?.[a])).join(', ');
            return ok('strike', STRIKE_TEXTS.placed(said, x, y, by), { op: 'setStruck', x, y, feature, id: op.id });
        }
        const id = held === undefined && typeof op.id === 'string' ? op.id : nextStruckId(world, feature);
        const token = signal === null ? null : op.signal ?? freshSignal(world, id, feature);
        if (token !== null && pulserHears(world, token)) return refuse('pulser-on-strike', STRIKE_TEXTS.pulserOnStrike());
        putObstacle(world, id, {
            id, name: said, kind: feature, clear_set: token === null ? [] : [[token]], struck_by: [action],
            ...(token === null ? {} : { activates: token }), at: keyOf(x, y), color,
        });
        world.obstacles.set(keyOf(x, y), id);
        return ok('strike', STRIKE_TEXTS.placed(said, x, y, strikeItemText(world.actionLib[action])), {
            op: 'setStruck', x, y, feature, action, item: op.item ?? null, key: op.key ?? null, id, ...(token === null ? {} : { signal: token }),
        });
    },

    /** `{x, y, dir, of, action}`: the player at (x, y) facing `dir` strikes the rock or pole on tile `of`. */
    setStance(world, op) {
        const at = stanceTarget(world, op);
        if (!at) return null;
        if (getTile(world, op.x, op.y) === TILE_WALL) return refuse('wall-tile', STRIKE_TEXTS.stanceOnWall());
        const { struck_from: from = {} } = world.obstacleLib[world.obstacles.get(op.of)];
        const stance = `${op.x},${op.y},${op.dir}`;
        const list = from[op.action] ?? [];
        // ⛔ before `ownRecordAt`: a press that changes nothing must not split a shared record either
        if (list.includes(stance)) return ok('strike', '', op);
        const id = ownRecordAt(world, op.of);
        const entry = world.obstacleLib[id];
        putObstacle(world, id, { ...entry, at: entry.at ?? op.of, struck_from: { ...from, [op.action]: [...list, stance] } });
        return ok('strike', STRIKE_TEXTS.stanceAdded(struckThing(world, id), op.x, op.y, op.dir, strikeItemText(world.actionLib[op.action])), op);
    },

    clearStance(world, op) {
        const at = stanceTarget(world, op);
        if (!at) return null;
        const id = world.obstacles.get(op.of);
        const { struck_from: from = {}, ...entry } = world.obstacleLib[id];
        const had = from[op.action] ?? [];
        const list = had.filter((s) => s !== `${op.x},${op.y},${op.dir}`);
        if (list.length === had.length) return ok('strike', '', op);
        const next = list.length > 0 ? { ...from, [op.action]: list } : without(from, op.action);
        putObstacle(world, id, Object.keys(next).length > 0 ? { ...world.obstacleLib[id], struck_from: next } : entry);
        const said = [struckThing(world, id), strikeItemText(world.actionLib[op.action])];
        return ok('strike', list.length > 0 ? STRIKE_TEXTS.stanceRemoved(said[0], op.x, op.y, op.dir, said[1])
            : STRIKE_TEXTS.anySide(...said), op);
    },

    /** `{x, y, action, item, key}`: a strike item's item and key, for everything that uses it. Nothing else of it moves. */
    setStrikeItem(world, op) {
        const entry = world.actionLib?.[op.action];
        if (!entry) return null;
        if (entry.rule !== undefined) return refuse('strike-rule', STRIKE_TEXTS.ruleLocked(strikeItemText(entry)));
        const users = usersOfAction(world, op.action).join(', ');
        if (typeof op.item !== 'string' || op.item === '') return refuse('no-item-name', STRIKE_TEXTS.noItemName(users));
        const key = op.key === null || op.key === undefined ? null : String(op.key).toLowerCase();
        const same = entry.item === op.item && (entry.key === undefined ? null : String(entry.key).toLowerCase()) === key;
        if (!same) {
            const no = strikeItemRefusal(world, op.action, op.item, key);
            if (no) return no;
            const { key: _key, ...rest } = entry;
            putAction(world, op.action, key === null ? { ...rest, item: op.item } : { ...entry, item: op.item, key });
        }
        return ok('strike', STRIKE_TEXTS.itemNow(op.item, key === null ? 'automatic' : key.toUpperCase(), users), { ...op, key });
    },

    /** `{x, y, kind, action?, item?, key?}`: the block here is of `kind`; with an action, the kind that action moves. */
    setBlockKind(world, op) {
        const { x, y } = op;
        if (getTile(world, x, y) === TILE_WALL) return refuse('wall-tile', 'A block must stand on a floor tile.');
        const key = keyOf(x, y);
        const before = world.blocks?.get(key);
        let { kind } = op;
        if (op.action !== undefined) {
            const no = ensureAction(world, op);
            if (no) return no;
            kind = struckKindOf(world, op.action);
            ensureBlockKind(world, kind, { walk: false, struckBy: [op.action], pulsed: false, wake: null });
        } else if (!Object.hasOwn(world.blockLib ?? {}, kind)) {
            const cut = recall(world, 'kinds', kind);
            if (kind === 'walk' || isPlainWalk(cut)) {
                kind = plainBlockKind(world);
            } else {
                if (!cut) return refuse('not-in-room', STRIKE_TEXTS.notInRoom('block'));
                const no = restoreActions(world, [...cut.struckBy, ...(cut.wake?.struckBy ?? [])]);
                if (no) return no;
                if (cut.wake) ensureBlockKind(world, cut.wake.becomes, recall(world, 'kinds', cut.wake.becomes) ?? WALK_KIND);
                ensureBlockKind(world, kind, cut);
            }
        }
        // ⛓ plain blocks may just have become walked ones: read the cell again
        const now = world.blocks?.get(key);
        const same = before !== undefined && now === kind;
        // ⛓ before the release: with its last struck kind gone a room drops `blockLib`, and its walked blocks are plain again
        const becomes = world.blockLib?.[kind];
        if (!same) {
            world.blocks = new Map(world.blocks ?? []).set(key, kind);
            if (typeof now === 'string') releaseBlockKind(world, now);
        }
        return ok('block', same ? `A block is already at (${x},${y}).`
            : before === undefined ? `Placed a pushable block at (${x},${y}).` : blockKindLine(world, x, y, becomes), { ...op });
    },

    /** `{x, y, action, on, item?, key?}`: a further strike item that opens the feature here (`on`), or one fewer. */
    setStruckBy(world, op) {
        if (struckAt(world, op.x, op.y) === null) return null;
        if (op.on) {
            const no = ensureAction(world, op);
            if (no) return no;
        }
        const by = world.obstacleLib[struckAt(world, op.x, op.y)].struck_by ?? [];
        // ⛔ before `ownRecordAt`: a press that changes nothing must not split a shared record either
        if (op.on === by.includes(op.action)) return ok('strike', '', op);
        const id = ownRecordAt(world, keyOf(op.x, op.y));
        const entry = world.obstacleLib[id];
        const item = strikeItemText(world.actionLib?.[op.action]);
        if (op.on) {
            putObstacle(world, id, { ...entry, struck_by: [...by, op.action] });
            return ok('strike', STRIKE_TEXTS.itemAdded(struckThing(world, id), item), op);
        }
        if (by.length === 1) return refuse('no-strike-item', STRIKE_TEXTS.noStrikeItem(struckThing(world, id)));
        const { struck_from: from, ...rest } = entry;
        const stances = from === undefined ? {} : without(from, op.action);
        putObstacle(world, id, {
            ...(Object.keys(stances).length > 0 ? { ...entry, struck_from: stances } : rest), struck_by: by.filter((a) => a !== op.action),
        });
        releaseActions(world, [op.action]);
        return ok('strike', STRIKE_TEXTS.itemRemoved(struckThing(world, id), item), op);
    },
};

/** The stance ops' target: a rock or pole on tile `of` that `action` strikes. */
function stanceTarget(world, { dir, of, action }) {
    const entry = world.obstacleLib?.[world.obstacles?.get(of)];
    return DIRS.includes(dir) && (entry?.kind === 'rock' || entry?.kind === 'pole') && (entry.struck_by ?? []).includes(action);
}

/** Bring back the strike items a cut took with the record being pasted; a refusal when its key or name is taken now. */
function restoreActions(world, ids) {
    for (const id of ids) {
        const entry = Object.hasOwn(world.actionLib ?? {}, id) ? null : recall(world, 'actions', id);
        if (!entry) continue;
        const no = strikeItemRefusal(world, id, entry.item, entry.key ? String(entry.key).toLowerCase() : null);
        if (no) return no;
        putAction(world, id, entry);
    }
    return null;
}

/**
 * ⛓⛓ **PLACE OBSTACLE `id` BY ITS ID** (a paste, a move, the Obstacle brush) when it is a rock, pole or rope: the cell
 * gets a record of its own, so two placed features never share a state or a stance. The cells of one pasted rope share
 * one. `from` is the tile it was copied from (stances move with it). A record whose cells are all gone (a move's cut) is
 * re-used, signal and all; a copy gets a new signal.
 */
export function placeStruckCopy(world, x, y, id, from = null) {
    const cut = recall(world, 'obstacles', id);
    const entry = world.obstacleLib?.[id] ?? cut?.entry;
    const here = keyOf(x, y);
    const op = { op: 'setObstacle', x, y, id, ...(from ? { from } : {}) };
    const said = STRUCK_FEATURES[entry.kind].said;
    const placed = (as) => {
        world.obstacles.set(here, as);
        const by = (world.obstacleLib[as].struck_by ?? []).map((a) => strikeItemText(world.actionLib?.[a])).join(', ');
        return ok('obstacle', STRIKE_TEXTS.placed(said, x, y, by), op);
    };
    const [sx, sy] = xyOf(from ?? entry.at ?? here);
    const [dx, dy] = [x - sx, y - sy];
    const shift = (key) => { const [cx, cy] = xyOf(key); return keyOf(cx + dx, cy + dy); };
    const sourceCells = cellsOfObstacle(world, id);
    if (entry.at !== undefined) {
        const siblings = new Set([...(cut?.cells ?? []), ...sourceCells].map(shift));
        for (const key of siblings) {
            const as = world.obstacles.get(key);
            if (key === here || as === undefined || !sameFeature(world.obstacleLib?.[as], entry)) continue;
            if (cellsOfObstacle(world, as).every((c) => siblings.has(c))) return placed(as);
        }
    }
    let stances;
    if (entry.struck_from !== undefined && (dx !== 0 || dy !== 0)) {
        stances = {};
        for (const [action, list] of Object.entries(entry.struck_from)) {
            stances[action] = list.map((s) => `${shift(s)},${s.slice(-1)}`).filter((s) => {
                const [cx, cy] = xyOf(s);
                return cx >= 0 && cy >= 0 && cx < world.width && cy < world.height;
            });
            // ⛔ none left would mean "from any side", which is more than the copied one allows
            if (stances[action].length === 0) return refuse('wall-tile', STRIKE_TEXTS.stanceOnWall());
        }
    }
    // ⛓ F5 — its signal may have got a pulser since the cut, and the engine does not load a pulser a rope or pole lights
    if (sourceCells.length === 0 && pulserHears(world, entry.activates)) return refuse('pulser-on-strike', STRIKE_TEXTS.pulserOnStrike());
    const no = restoreActions(world, entry.struck_by ?? []);
    if (no) return no;
    const as = sourceCells.length === 0 ? id : nextStruckId(world, entry.kind);
    const token = entry.activates !== undefined && as !== id ? freshSignal(world, as, entry.kind) : entry.activates;
    putObstacle(world, as, {
        ...entry, id: as,
        ...(token === entry.activates ? {} : {
            activates: token, clear_set: (entry.clear_set ?? []).map((set) => set.map((n) => (n === entry.activates ? token : n))),
        }),
        ...(stances ? { struck_from: stances } : {}),
        ...(entry.at === undefined ? {} : { at: here }),
    });
    return placed(as);
}

/** One feature's records, whatever their id, tile, signal and stances. */
const sameFeature = (a, b) => {
    const bare = ({ id, at, activates, clear_set: clear, struck_from: from, ...e }) => JSON.stringify(Object.entries(e).sort());
    return isStruckRecord(a) && bare(a) === bare(b);
};

/** Is `id` a rock, pole or rope of this room (or one a cut just took out of it)? */
export const isStruckId = (world, id) => isStruckRecord(world.obstacleLib?.[id] ?? recall(world, 'obstacles', id)?.entry);

const WRITTEN = ['obstacles', 'obstacleLib', 'actionLib', 'blocks', 'blockLib', '_cut'];

/**
 * ⛓ ONE STRIKE OP on `world`, all or nothing: it runs on a draft, and the world takes the draft's fields only when the
 * op was accepted and left no half-built feature that was not there before. `null`: not an op this file can read.
 */
export function applyStrikeOp(world, op) {
    const draft = { ...world, obstacles: new Map(world.obstacles), blocks: world.blocks && new Map(world.blocks) };
    const res = OPS[op.op](draft, op);
    if (!res?.ok) return res;
    const problem = strikeFeatureProblem(draft);
    if (problem !== null && problem !== strikeFeatureProblem(world)) return refuse('strike-feature', problem);
    for (const f of WRITTEN) if (draft[f] === undefined) delete world[f]; else world[f] = draft[f];
    return res;
}
