/**
 * F8 lab-maze-rule-locks — **LOCKS WITH THEIR OWN RULE: THE EDITOR OP AND ITS CHECKS.** `mazeRoomEditor.applyEditOp` runs the
 * op; `mazeLabRuleLockTools.js` builds it. Every text a person sees is in `RULE_LOCK_TEXTS`, approved exactly as written (⚖ the
 * maintainer 2026-12-22, 21ddceee, items 1 and 3), or one of the older tools'.
 *
 * A rule lock is an `obstacleLib` record with `clear_set_type: 'rule'` and no `kind`. One record can stand on many tiles, and
 * other parts of the room can depend on it, so a change is for ONE tile (which then gets a record of its own) or for all.
 *
 * ⛔ COPY-ON-WRITE: `cloneWorld` shares `obstacleLib` by reference, so every write replaces it.
 * ⛔ REFUSED BY PROPERTY (`ruleLockRefusal`), never by a level's or a record's name.
 * ⛔ TWO RECORDS NEVER CARRY ONE EVENT: a lock with `events` on several tiles is only changed on all of them.
 * ⛓ A record this tool made (`rule_lock_N`) goes with its last tile, as a door's does: a leftover with a counted rule would
 *   still stop the export. Any other record is left as it was found.
 */
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { getObstacle } from './mazeRoomEngine.js';
import { MECHANISM_TEXTS, isLocalLock } from './mazeMechanisms.js';
import { STRIKE_TEXTS, cellsOfObstacle, nextFree, signalNames, standRefusal } from './mazeStrikeFeatures.js';
import { tileKindGateId } from './mazeSerializer.js';

export const RULE_LOCK_OPS = Object.freeze(['setRuleLock']);

/** The kinds of rule a lock can use: those the export's search knows in every room. */
export const RULE_LOCK_KINDS = Object.freeze(['Has', 'And', 'Or', 'True_', 'False_']);

export const RULE_LOCK_TEXTS = Object.freeze({
    placed: (x, y, rule) => `Placed a lock at (${x},${y}), opened by ${rule}.`,
    changed: (x, y, rule) => `The lock at (${x},${y}) now opens with ${rule}.`,
    changedAll: (n, rule) => `${n} locks now open with ${rule}.`,
    always: 'nothing (always open)',
    never: 'nothing at all (never opens)',
    emptyGroup: () => 'Add at least one item to every "And" and "Or".',
    badCount: () => 'A count must be a whole number, 1 or more.',
    otherKind: () => 'A lock can only use Has, And, Or, True and False.',
    isRemembered: (name) => `"${name}" is already the name of something this room remembers, so it cannot open a lock.`,
    dependedOn: () => "Something else in this room depends on this lock's rule, so it can't be changed here.",
    oneSided: () => 'This is a one-sided lock. Erase it and place it again to change its item.',
    ofTile: () => 'This lock belongs to its tile. Erase the tile to remove it.',
    onlyTogether: () => 'These tiles share something the room remembers, so they can only be changed together.',
});

/** How much of a rule the status line shows. */
export const RULE_TEXT_LIMIT = 80;

const keyOf = (x, y) => `${x},${y}`;
const ok = (description, op) => ({ ok: true, type: 'obstacle', description, op: Object.freeze({ ...op }) });
const refuse = (reason, description) => ({ ok: false, type: 'noop', reason, description, op: null });
const isObject = (v) => v !== null && typeof v === 'object';

/* ── rules ──────────────────────────────────────────────────────────── */

const childrenOf = (rule) => (Array.isArray(rule?.children) ? rule.children : []);

/** Every item a rule names, in the older kinds too. */
export function namesInRule(rule) {
    if (!isObject(rule)) return [];
    const { item_name: one, item_names: list, item_counts: counts } = rule.args ?? {};
    return [...(typeof one === 'string' ? [one] : []), ...(Array.isArray(list) ? list : []), ...Object.keys(counts ?? {}),
        ...childrenOf(rule).flatMap(namesInRule)];
}

/** A rule as this tool stores it: the five kinds in one spelling (a count of 1 is left out); any other node as it is. */
export function plainRule(rule) {
    if (rule?.rule === 'Has') {
        const { item_name, count = 1 } = rule.args ?? {};
        return { rule: 'Has', args: { item_name, ...(count === 1 ? {} : { count }) } };
    }
    if (rule?.rule === 'And' || rule?.rule === 'Or') return { rule: rule.rule, children: childrenOf(rule).map(plainRule) };
    return rule?.rule === 'True_' || rule?.rule === 'False_' ? { rule: rule.rule } : rule;
}
export const sameRule = (a, b) => JSON.stringify(plainRule(a)) === JSON.stringify(plainRule(b));

function inner(rule) {
    if (rule.rule === 'Has') return `${rule.args.item_name}${(rule.args.count ?? 1) > 1 ? ` x${rule.args.count}` : ''}`;
    if (rule.rule === 'True_') return 'always';
    if (rule.rule === 'False_') return 'never';
    const parts = rule.children.map((c) => (c.children?.length > 1 ? `(${inner(c)})` : inner(c)));
    return parts.join(rule.rule === 'And' ? ' and ' : ' or ');
}
/** A rule the checks passed, as the status line says it: "Sword and (Shield x2 or Wand)". */
export function ruleText(rule) {
    const all = rule.rule === 'True_' ? RULE_LOCK_TEXTS.always : rule.rule === 'False_' ? RULE_LOCK_TEXTS.never : inner(rule);
    const chars = [...all];
    return chars.length > RULE_TEXT_LIMIT ? `${chars.slice(0, RULE_TEXT_LIMIT - 1).join('')}…` : all;
}

/** The names of what the room remembers: its events, whoever gives them. */
export function rememberedNames(world) {
    const out = new Set();
    const add = (n) => { if (typeof n === 'string' && n !== '') out.add(n); };
    for (const e of Object.values(world?.obstacleLib ?? {})) {
        add(e?.event);
        add(e?.opened_by);
        for (const v of Array.isArray(e?.events) ? e.events : []) if (v?.local !== true) add(typeof v === 'string' ? v : v?.event ?? v?.name);
    }
    for (const e of Object.values(world?.buttonLib ?? {})) add(e?.latch?.event);
    return out;
}

/**
 * Why `rule` can't open a lock of `world`, or null. `had`: the rule the lock has now. Names it already uses stay allowed; an
 * added name must not be a signal's or an event's.
 */
export function ruleProblem(world, rule, had = null) {
    const kept = new Set(namesInRule(had));
    const signals = signalNames(world);
    const remembered = rememberedNames(world);
    const look = (r) => {
        if (!RULE_LOCK_KINDS.includes(r?.rule)) return refuse('rule-kind', RULE_LOCK_TEXTS.otherKind());
        if (r.rule === 'And' || r.rule === 'Or') {
            const kids = childrenOf(r);
            if (kids.length === 0) return refuse('empty-group', RULE_LOCK_TEXTS.emptyGroup());
            for (const c of kids) { const no = look(c); if (no) return no; }
            return null;
        }
        if (r.rule !== 'Has') return null;
        const { item_name: name, count = 1 } = r.args ?? {};
        if (typeof name !== 'string' || name.trim() === '') return refuse('no-lock-item', MECHANISM_TEXTS.chooseItem());
        if (!Number.isInteger(count) || count < 1) return refuse('bad-count', RULE_LOCK_TEXTS.badCount());
        if (kept.has(name)) return null;
        if (signals.has(name)) return refuse('item-is-signal', MECHANISM_TEXTS.itemIsSignal(name));
        return remembered.has(name) ? refuse('item-is-remembered', RULE_LOCK_TEXTS.isRemembered(name)) : null;
    };
    return look(rule);
}

/* ── locks ──────────────────────────────────────────────────────────── */

const isRuleLock = (entry) => entry?.clear_set_type === 'rule' && entry.kind === undefined;
/** The rule lock on (x, y), `{id, entry, tiles}`, or null. `tiles`: how many share it. */
export function ruleLockAt(world, x, y) {
    const id = getObstacle(world, x, y);
    const entry = world.obstacleLib?.[id];
    return isRuleLock(entry) ? { id, entry, tiles: cellsOfObstacle(world, id).length } : null;
}
export const isTileKindLock = (world, x, y) => world.tileKinds?.has(keyOf(x, y)) === true && getObstacle(world, x, y) === tileKindGateId(x, y);
/** Is it on several tiles, with an event they give together? */
export const onlyTogether = ({ entry, tiles }) => tiles > 1 && Array.isArray(entry.events) && entry.events.length > 0;
/** Does it have a picture of its own (a concept's gate)? A changed rule makes it a plain lock. */
export const hasPicture = (entry) => typeof entry.concept === 'string';

const opensByRule = (sides) => isObject(sides) && Object.values(sides).some(isObject);
/** Does an entry gate or a trap that pulls you in use this record? */
const namedElsewhere = (world, id) => [...(world.entryGates?.values() ?? [])].includes(id) || (world.pulls ?? []).some((p) => p?.gate === id);
/** Does something else in the room depend on this record's rule? */
function isDependedOn(world, id, entry) {
    const events = (Array.isArray(entry.events) ? entry.events : []).map((v) => (typeof v === 'string' ? { name: v } : v ?? {}));
    const names = namesInRule(entry.clear_rule);
    return entry.memory !== undefined || entry.opened_by !== undefined || opensByRule(entry.opens_from)
        || events.some((v) => v.rule !== undefined || opensByRule(v.opens_from) || names.includes(v.name) || names.includes(v.event))
        || namedElsewhere(world, id);
}

/** Why the obstacle on (x, y) can't be changed by this tool, or null. Asked of a tile that holds one. */
export function ruleLockRefusal(world, x, y) {
    if (isTileKindLock(world, x, y)) return refuse('tile-kind-lock', RULE_LOCK_TEXTS.ofTile());
    const lock = ruleLockAt(world, x, y);
    if (!lock) return refuse('occupied', STRIKE_TEXTS.occupied());
    if (isLocalLock(lock.entry)) return refuse('one-sided-lock', RULE_LOCK_TEXTS.oneSided());
    return isDependedOn(world, lock.id, lock.entry) ? refuse('lock-depended-on', RULE_LOCK_TEXTS.dependedOn()) : null;
}

const PREFIX = 'rule_lock';
const OWN_ID = /^rule_lock_\d+$/;
const recall = (world, id) => world._cut?.ruleLocks?.[id] ?? null;
/** ⛔ An id an erase took away stays taken: its record may still be pasted back. */
export const nextRuleLockId = (world) => nextFree(PREFIX, (id) => Object.hasOwn(world.obstacleLib ?? {}, id) || recall(world, id) !== null);
const putRecord = (world, id, entry) => { world.obstacleLib = { ...world.obstacleLib, [id]: { ...entry, id } }; };

const PLAIN = DEFAULT_OBSTACLES.logic_gate;
/** `entry` with another rule. All it had stays, but for a picture of its own. */
function withRule(entry, rule) {
    if (!hasPicture(entry)) return { ...entry, clear_rule: rule };
    const { concept: _concept, placement: _placement, symbol: _symbol, ...rest } = entry;
    return { ...rest, name: PLAIN.name, color: PLAIN.color, display: PLAIN.display, feature: PLAIN.feature, clear_rule: rule };
}

/** After a tile stopped holding `id`: a record this tool made goes with its last tile, remembered for a move's paste. */
export function releaseRuleLock(world, id) {
    if (!OWN_ID.test(id ?? '') || !isRuleLock(world.obstacleLib?.[id]) || cellsOfObstacle(world, id).length > 0) return;
    if (namedElsewhere(world, id)) return;
    const { [id]: gone, ...rest } = world.obstacleLib;
    world._cut = { ...world._cut, ruleLocks: { ...world._cut?.ruleLocks, [id]: gone } };
    world.obstacleLib = rest;
}
/** Before `id` is pasted: a record an erase took comes back. */
export function recallRuleLock(world, id) {
    const entry = Object.hasOwn(world.obstacleLib ?? {}, id) ? null : recall(world, id);
    if (entry) putRecord(world, id, entry);
}

/**
 * `{op: 'setRuleLock', x, y, rule, id, all}`: a free floor tile gets a new lock; a lock there gets `rule`, on this tile only or,
 * with `all`, on every tile that shares it. The op that is recorded carries the id the tile's lock has afterwards.
 */
export function applyRuleLockOp(world, { x, y, rule: asked, id: wanted, all = false }) {
    const held = getObstacle(world, x, y);
    const no = held ? ruleLockRefusal(world, x, y) : standRefusal(world, x, y);
    if (no) return no;
    const lock = held ? ruleLockAt(world, x, y) : null;
    // ⛓ a press that changes nothing (a click selects a lock with its own rule) says nothing, whatever kinds that rule has
    if (lock !== null && sameRule(asked, lock.entry.clear_rule)) return ok('', { op: 'setRuleLock', x, y, rule: lock.entry.clear_rule, id: lock.id, all: all === true });
    const problem = ruleProblem(world, asked, lock?.entry.clear_rule);
    if (problem) return problem;
    const rule = plainRule(asked);
    const own = () => (typeof wanted === 'string' && !Object.hasOwn(world.obstacleLib ?? {}, wanted) ? wanted : nextRuleLockId(world));
    const done = (id) => ({ op: 'setRuleLock', x, y, rule, id, all: all === true });
    if (!lock) {
        const id = own();
        putRecord(world, id, { ...PLAIN, clear_rule: rule });
        world.obstacles.set(keyOf(x, y), id);
        return ok(RULE_LOCK_TEXTS.placed(x, y, ruleText(rule)), done(id));
    }
    if (all !== true && onlyTogether(lock)) return refuse('only-together', RULE_LOCK_TEXTS.onlyTogether());
    const said = all === true && lock.tiles > 1 ? RULE_LOCK_TEXTS.changedAll(lock.tiles, ruleText(rule)) : RULE_LOCK_TEXTS.changed(x, y, ruleText(rule));
    // ⛓ on every tile, or on the only one, the record itself changes: no old one is left behind, and what covers it still does
    const id = all === true || lock.tiles === 1 ? lock.id : own();
    putRecord(world, id, withRule(lock.entry, rule));
    world.obstacles.set(keyOf(x, y), id);
    return ok(said, done(id));
}
