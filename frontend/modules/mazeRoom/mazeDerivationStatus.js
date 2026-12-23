/**
 * mazeRoom/mazeDerivationStatus — **CAN THE MAZE DERIVE A FEATURE'S ACCESS RULE, IN THIS KIND OF ROOM?**
 * (content sets C0; ⚖ the user 2026-12-05 R6: "There might be some features that this doesn't work for.")
 *
 * ONE table of verdicts, per feature concept (`procgenCore/featureConcepts.js`, plus the coloured key door
 * `CONCEPTS.door`) and per ROOM CONTEXT. It is DATA for the lab's rules export (which refuses by name what must not
 * be exported) and for the F-slices. It is never a rule, and nothing reads it at play time.
 *
 * The context matters because the maze's rule extractor (`extractPathsAndObstacles`) has TWO branches: PATH mode,
 * and ENGINE-PRICED mode, taken when the room has blocks, buttons or item actions (a "priced" room). Which branch a
 * room takes is asked OF THE ENGINE (`derivationContext`), never re-implemented here.
 *
 * Verdicts (`DERIVATION_VERDICTS`):
 *   derives        the derived rule matches the engine exactly
 *   stricter       the derived rule may demand MORE than the engine needs (never less) — safe, maybe unbeatable
 *   refuse         the derived rule may be LOOSER than the room, or cannot be trusted: an export must refuse it
 *   not_applicable the context cannot occur (the feature itself makes every room it is in priced)
 *   not_derivable  the maze does not model the feature at all
 *
 * Source: the tile derivability census (tile-primitives design, 2026-12-05) and its review by the tile designer, with
 * the corrections content sets C0 measured (arrow traps derive in a priced room whatever the silencer; one-sided
 * locks are stricter in both branches; pulls are stricter in both branches and refused outright for now; a moving
 * hazard can block the runtime that `step` ignores). ⛔ EVERY VERDICT IS PINNED to the engine by
 * `mazeDerivationStatus.test.js`: a hand-made room per (feature × context), the derived rules against exhaustive
 * `step` reachability. The pin's law is "never looser than the label". An engine change that moves a verdict fails
 * the pin, and this table is updated in that slice.
 *
 * ⛔ Imports the engine's exports (it is OUTSIDE the engine closure; the closure never imports it).
 */

import { actionItems, deserializeMazeWorld, hasItemActions, latchCells, ropeLatch, sidedOpeners } from './mazeRoomEngine.js';
import { featuresInPayload, featuresOfRecord } from '../procgenCore/editHalf.js';
import { MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';

export class DerivationStatusError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DerivationStatusError';
    }
}
const fail = (m) => { throw new DerivationStatusError(m); };

export const DERIVATION_VERDICTS = Object.freeze(['derives', 'stricter', 'refuse', 'not_applicable', 'not_derivable']);

/** ⛓ The census every row cites (by name and date; its files are not part of this repo). */
export const DERIVATION_CENSUS = 'tile derivability census, 2026-12-05 (with content sets C0\'s measured corrections)';

const row = (verdict, why) => Object.freeze({ verdict, why });
const on = (condition, whenTrue, whenFalse) => Object.freeze({ condition, true: whenTrue, false: whenFalse });
/** ⛓ P14: what a person reads after `lava_pull (1 — unpriced room: refuse — ` (⚖ the maintainer 2817a95a, 2026-12-20). */
export const PULL_NEEDS_HAND_RULE = 'being pulled in can leave the player stuck, and the exported rules cannot work that out. Give the trap a hand rule';

const ALWAYS_PRICED = (what) => row('not_applicable', `${what} makes every room it is in priced (the engine's own branch choice)`);

/**
 * ⛓ F4 lab-maze-strike-family — a rope or pole that is already open when the player arrives (it carries an `event`, or
 * an `opened_by` made elsewhere). The priced search keeps MINIMAL item sets, which assumes that holding more never
 * closes a way. A carried name that ARMS a trap or a pulser breaks that, so the rule would be LOOSER: refused
 * (tile-primitives design, 2026-12-15). Otherwise a name the rules never ask for is only not counted on: stricter.
 * Both reasons are texts a person reads (T25, T30; ⚖ the maintainer 3e17f274-d2f4-4f83-b3bd-a7f900c4da6a, 2026-12-16).
 */
const CARRIED_PRICED = on('arms',
    row('refuse', 'it may already be open from an earlier visit, and would then set off an arrow trap or a pulser; the exported rules cannot describe that'),
    on('uncredited',
        row('stricter', 'it may already be open from an earlier visit, and the exported rules do not count on that'),
        row('derives', 'it carries no name, or only an `opened_by` name the rules already ask for')));

/**
 * ⛓ tile-carried-arms (⚖ the maintainer 2026-12-16): a `while_active` arrow trap or a pulser whose signal the player can hold
 * on arrival. The rules cannot say "and not holding X", and the priced search assumes more items never close a way, so
 * the rule would be LOOSER: refused. Both lines are texts a person reads, approved word for word.
 */
const CARRIED_TRAP = row('refuse', 'something the player brings into the room could set it off, and the exported rules cannot describe that');
const CARRIED_PULSER = row('refuse', 'something the player brings into the room could start it, and the exported rules cannot describe that');

/**
 * ⛓ F5 lab-maze-mechanisms (M30, M31, M34; ⚖ the maintainer 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17): texts a person reads.
 *   - NO_SOURCE_ROOM: in an unpriced room path mode never reads an arrow lane (LOOSER), and it prices a door's signal as
 *     if it were an AP item.
 *   - LOCK_NOT_COUNTED: an unpriced room charges a lock's event as an item when the lock is stood beside at arrival; a priced
 *     one does not always have it on its axis (the come-back shape), nor tries waiting a turn for a lock without an event.
 */
const NO_SOURCE_ROOM = (what) => `the room has no button, block or strike item, and the exported rules cannot describe ${what} without one`;
const LOCK_NOT_COUNTED = row('stricter', 'the exported rules do not always count on it being open already');

/**
 * ⛓⛓⛓ **THE TABLE.** `{unpriced, priced}`, each a verdict row, or `{condition, true, false}` when the verdict
 * depends on a fact of the feature the caller supplies (`derivationStatus(id, {priced, [condition]: bool})`). Either
 * side of a condition may be another condition.
 */
export const MAZE_DERIVATION_STATUS = Object.freeze({
    interior_exit: Object.freeze({
        unpriced: row('derives', 'an exit is a dead-end target in both branches'),
        priced: row('derives', 'an exit is a dead-end target in both branches'),
    }),
    door: Object.freeze({
        unpriced: row('derives', 'a key door is a combo obstacle; both branches price it'),
        priced: row('derives', 'a key door is a combo obstacle; both branches price it'),
    }),
    rule_gate: Object.freeze({
        unpriced: row('derives', 'path mode compiles the rule, a counted Has included'),
        priced: on('counted',
            row('refuse', 'the priced search holds a SET inventory and refuses a counted rule by name'),
            row('derives', 'the rule\'s items are on the priced axis')),
    }),
    entry_gate: Object.freeze({
        unpriced: row('derives', 'path mode reads entry gates'),
        priced: on('gated',
            row('stricter', 'a gated entry\'s items are not on the priced axis, so the room may price them as unmet'),
            row('derives', 'a one-way (null) entry gate carries no item')),
    }),
    held_door: Object.freeze({
        unpriced: row('refuse', NO_SOURCE_ROOM('a door opened by a signal')),
        priced: row('derives', 'the priced search holds the signal while a presser does'),
    }),
    button: Object.freeze({ unpriced: ALWAYS_PRICED('a button'), priced: row('derives', 'held signals are priced by the engine search') }),
    latching_button: Object.freeze({ unpriced: ALWAYS_PRICED('a latching button'), priced: row('derives', 'its event is on the priced axis') }),
    block_kind: Object.freeze({
        unpriced: ALWAYS_PRICED('a block'),
        // ⛓ tile-forced-push (⚖ the maintainer 2026-12-16): the line is a text a person reads, approved word for word
        priced: on('knocked',
            row('refuse', 'it could be knocked through a door the player has opened, and the exported rules cannot describe that'),
            row('derives', 'the engine search pushes, strikes and wakes blocks')),
    }),
    strike_action: Object.freeze({ unpriced: ALWAYS_PRICED('an item action'), priced: row('derives', 'its item is on the priced axis') }),
    block_sink: Object.freeze({
        unpriced: row('derives', 'with no block in the room, nothing can sink'),
        priced: row('derives', 'the engine search sinks blocks'),
    }),
    breakable_rock: Object.freeze({
        unpriced: row('derives', 'with no item action in the room the rock never breaks: a wall both ways'),
        priced: row('derives', 'its striking items are on the priced axis'),
    }),
    light_pole: Object.freeze({
        unpriced: row('refuse', 'a pole needs an item action to light; in a room without one its signal is never held and path mode never reads it'),
        priced: CARRIED_PRICED,
    }),
    rope: Object.freeze({
        unpriced: row('refuse', 'a rope needs an item action to cut; in a room without one its signal is never held and path mode never reads it'),
        priced: CARRIED_PRICED,
    }),
    arrow_trap: Object.freeze({
        unpriced: row('refuse', NO_SOURCE_ROOM('an arrow trap')),
        priced: on('carried',
            CARRIED_TRAP,
            row('derives', 'the engine search reads the lane, silenced or not')),
    }),
    one_sided_lock: Object.freeze({
        unpriced: LOCK_NOT_COUNTED,
        priced: LOCK_NOT_COUNTED,
    }),
    // ⛓ P14 (lab-maze-pull-tool; ⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20, exactly as written): a pull can
    //   take a way away for good (the Suit can remove a target), which the derived rules can't express, so only a hand rule exports it.
    lava_pull: Object.freeze({
        unpriced: row('refuse', PULL_NEEDS_HAND_RULE),
        priced: row('refuse', PULL_NEEDS_HAND_RULE),
    }),
    pulser: Object.freeze({
        unpriced: on('carried', CARRIED_PULSER,
            on('byLock',
                row('refuse', NO_SOURCE_ROOM('a pulser started by a one-sided lock')), // ⚖ the maintainer 83a24c8a, 2026-12-19
                row('derives', 'with nothing that sends its signal, a pulser never arms (mazeMechanismExport.test.js; 0 corpus)'))),
        priced: on('carried', CARRIED_PULSER,
            row('derives', 'the engine prices it; the rule is checked against the engine\'s walk for tool-made pulser rooms (mazeMechanismExport.test.js), from every open tile; 0 corpus')),
    }),
    moving_hazard: Object.freeze({
        unpriced: row('derives', 'verified per export: the hazard rule (mazeHazardRule.hazardReachRule) is the native reach, `step` plus `hazardRuntime` time-expanded, phase 0 on entry, waits bounded by the LCM, ANDed onto the engine rule and checked over every inventory of the room\'s axis; a condition the axis cannot read counts as one item; past a bound (an unreadable hazard, an axis over 10, a search over its state cap) the export refuses by name'),
        priced: row('refuse', 'the runtime refuses an item-action world with hazards by name (`planItemActions`)'),
    }),
    /* ── Seedling features the maze does not model (fidelity fences); no maze edit half declares them. ── */
    enemy: Object.freeze({ unpriced: row('not_derivable', 'the maze does not model enemies'), priced: row('not_derivable', 'the maze does not model enemies') }),
    boss: Object.freeze({ unpriced: row('not_derivable', 'the maze does not model bosses'), priced: row('not_derivable', 'the maze does not model bosses') }),
    crusher: Object.freeze({ unpriced: row('not_derivable', 'the maze does not model the Crusher'), priced: row('not_derivable', 'the maze does not model the Crusher') }),
    fallrock: Object.freeze({ unpriced: row('not_derivable', 'the maze does not model falling rocks'), priced: row('not_derivable', 'the maze does not model falling rocks') }),
    chaser: Object.freeze({ unpriced: row('not_derivable', 'the maze has no chaser entity'), priced: row('not_derivable', 'the maze has no chaser entity') }),
});

/** ⛓ Every key the table covers (feature concept ids, `door`, and the unmodelled five). */
export const DERIVATION_FEATURES = Object.freeze(Object.keys(MAZE_DERIVATION_STATUS));

/** ⛓ The rows for features the maze does not model at all. */
export const UNMODELLED_FEATURES = Object.freeze(['enemy', 'boss', 'crusher', 'fallrock', 'chaser']);

/** ⛓ Does a deserialized world take the engine-priced branch? (the engine's own pieces) */
export function worldIsPriced(world) {
    return (world?.blocks?.size ?? 0) > 0 || (world?.buttons?.size ?? 0) > 0 || hasItemActions(world);
}

/**
 * ⛓⛓ **THE ROOM CONTEXT** of a serialized maze room: `{priced}`, read through the engine's deserializer.
 *
 * @param {object} payload a serialized maze room (`playable_payload`)
 * @returns {{priced: boolean}}
 */
export function derivationContext(payload) {
    return { priced: worldIsPriced(deserializeMazeWorld(payload)) };
}

/** ⛓ Is a rule COUNTED (some `Has` with a count above 1)? The `counted` condition of `rule_gate`. */
export function isCountedRule(rule) {
    if (!rule || typeof rule !== 'object') return false;
    if (rule.rule === 'Has' && (rule.args?.count ?? 1) > 1) return true;
    return (rule.children ?? []).some(isCountedRule)
        || Object.values(rule.args ?? {}).some((v) => v && typeof v === 'object' && isCountedRule(v));
}

/**
 * ⛓ Is an entry gate GATED (names a gate, rather than `null`: one-way)? The `gated` condition of `entry_gate`, less a
 * lab-made lock's own gates (`isOwnLockGate`).
 */
export const isGatedEntry = (entryGate) => entryGate?.gate !== null && entryGate?.gate !== undefined;

/** The payload's obstacle records of `kind` (`'rope'` or `'pole'`). */
const recordsOfKind = (payload, kind) => Object.values(payload?.obstacleLib ?? {}).filter((e) => e?.kind === kind);

/**
 * ⛓ The `arms` condition of `rope` and `light_pole`: some record of `kind` carries a name (`event` or `opened_by`), and
 * its signal, its `event` OR its `opened_by` is what a `while_active` arrow trap or a pulser waits for.
 * ⛔ Each name on its own, never `event ?? opened_by`: a record with both, and a trap named after `opened_by`, is looser.
 */
export function carriedEventArms(payload, kind) {
    const armed = new Set([
        ...Object.values(payload?.trapLib ?? {}).filter((t) => t?.fires === 'while_active').map((t) => t.active),
        ...(payload?.pulsers ?? []).map((p) => p?.token),
    ].filter((n) => typeof n === 'string'));
    return recordsOfKind(payload, kind).some((e) => (typeof e.event === 'string' || typeof e.opened_by === 'string')
        && [e.activates, e.event, e.opened_by].some((n) => armed.has(n)));
}

/**
 * ⛓ The `uncredited` condition of `rope` and `light_pole`: some record of `kind` carries a name the rules never ask for.
 * That is its own `event`, or an `opened_by` equal to an in-room signal (a button's `holds`, any record's `activates`),
 * which the engine takes off the priced axis (`blockWorldAccessRules`' `held`).
 */
export function carriesUncredited(payload, kind) {
    const held = new Set([
        ...Object.values(payload?.buttonLib ?? {}).map((b) => b?.holds),
        ...Object.values(payload?.obstacleLib ?? {}).map((e) => e?.activates),
    ].filter((n) => typeof n === 'string'));
    return recordsOfKind(payload, kind).some((e) => typeof e.event === 'string' || held.has(e.opened_by));
}

/** Every item a clear rule's leaves name. */
function ruleNames(rule, out) {
    if (!rule || typeof rule !== 'object') return out;
    for (const n of [rule.args?.item_name, ...(rule.args?.item_names ?? []), ...Object.keys(rule.args?.item_counts ?? {})]) if (typeof n === 'string') out.add(n);
    for (const c of rule.children ?? []) ruleNames(c, out);
    return out;
}

/** The signals that close a way when they come on: what the world's pulsers, or its `while_active` arrow traps, wait for. */
const closingSignals = (world, feature) => new Set(feature === 'pulser' ? (world.pulsers ?? []).map((p) => p.token)
    : (world.traps ?? []).map((t) => world.trapLib?.[t.id]).filter((t) => t?.fires === 'while_active').map((t) => t.active));

/**
 * ⛓ The CARRIED names that turn a closing signal on: for each `while_active` arrow trap (`'arrow_trap'`) or pulser
 * (`'pulser'`) of the world, every name a player could already hold on arrival that holds its signal.
 *   - an earlier visit: the `event` of a latching button, or the `event`/`opened_by` of a struck record, that holds it;
 *   - the signal's own name, when the room or the game (`gameItems`) gives an item or an event so called.
 * `strikeFamily: false` leaves out what only a rope or a pole carries: their own rows refuse that (`carriedEventArms`).
 */
export function carriedSignalNames(world, feature, { gameItems = [], strikeFamily = true } = {}) {
    const signals = closingSignals(world, feature);
    if (signals.size === 0) return [];
    const { given, own } = carriedNames(world, { gameItems, strikeFamily });
    const out = new Set();
    for (const t of signals) {
        if (given.has(t)) out.add(t);
        for (const { entry } of latchCells(world)) if (entry.holds === t && entry.latch.event) out.add(entry.latch.event);
        for (const e of own) if (e.activates === t && ropeLatch(e)) out.add(ropeLatch(e));
    }
    return [...out].sort();
}

/**
 * ⛓ EVERY NAME A PLAYER COULD ALREADY HOLD ON ARRIVAL (`given`): the items of the game, the room and its actions, every event a placed
 * record gives, and the keys its obstacles ask for that the room does not make itself. One list for `carriedSignalNames` and
 * `lockOpeningNames`. `own`: the placed records it read events from (`strikeFamily: false`: without ropes and poles).
 */
function carriedNames(world, { gameItems = [], strikeFamily = true } = {}) {
    const lib = world.obstacleLib ?? {};
    const placed = [...new Set([...(world.obstacles?.values() ?? []), ...(world.entryGates?.values() ?? [])])].map((id) => lib[id]).filter(Boolean);
    const own = placed.filter((e) => strikeFamily || !(e.kind === 'rope' || e.kind === 'pole'));
    const inRoom = new Set([...(world.buttons?.values() ?? [])].map((id) => world.buttonLib?.[id]?.holds));
    for (const e of placed) if (e.activates) inRoom.add(e.activates);
    // a placed library room's own name (`withoutEventNames`): no item or event, though its lock's gate asks for it
    for (const e of placed) for (const v of e.events ?? []) if (v?.local) inRoom.add(v.name);
    const given = new Set([...gameItems, ...(world.items?.values() ?? [])]);
    for (const a of Object.values(world.actionLib ?? {})) for (const i of actionItems(a)) given.add(i);
    for (const { entry } of latchCells(world)) if (entry.latch.event) given.add(entry.latch.event);
    for (const e of own) for (const n of [e.event, e.opened_by, ...(e.events ?? []).filter((v) => !v?.local).map((v) => v?.name)]) if (n) given.add(n);
    // a key's name; not a signal the room makes itself, which a held door asks for in the same place
    const keys = new Set();
    for (const e of placed) {
        if ((e.clear_set_type ?? 'combo_list') === 'rule') ruleNames(e.clear_rule, keys);
        else for (const combo of e.clear_set ?? []) for (const i of combo) keys.add(i);
    }
    for (const k of keys) if (!inRoom.has(k)) given.add(k);
    return { given, own };
}

/**
 * ⛓ F5 lab-maze-mechanisms (⚖ the maintainer 2026-12-17, 1f216e17 Q5): the CARRIED names that open a ONE-SIDED LOCK a `while_active`
 * arrow trap (`'arrow_trap'`) or a pulser (`'pulser'`) waits for, directly or through another lock. Standing beside the lock with
 * its item opens it without a press, so the item forces the signal on, and the rule would be LOOSER. The lock's name is no item
 * (`local`), so `carriedSignalNames` cannot say this.
 * It reads the links, not the player's route, so it errs STRICTER. A name only the room makes opens nothing for an item; but the
 * event that keeps such a signal on does (it is the name listed), and so does the signal itself when a player can carry something so
 * called (`carriedNames`): an item, or an event from an earlier visit.
 */
export function lockOpeningNames(world, feature, { gameItems = [] } = {}) {
    const signals = closingSignals(world, feature);
    const locks = signals.size > 0 ? sidedOpeners(world) : [];
    const out = new Set();
    if (locks.length === 0) return [];
    const { given } = carriedNames(world, { gameItems });
    /** signal the room makes → the carried names that keep it on (none for most) */
    const made = new Map();
    const makes = (name, carried) => {
        if (!name) return;
        if (!made.has(name)) made.set(name, new Set());
        if (carried) made.get(name).add(carried);
    };
    for (const id of new Set(world.buttons?.values() ?? [])) {
        const b = world.buttonLib?.[id];
        makes(b?.holds, b?.latch?.event);
    }
    for (const id of new Set(world.obstacles?.values() ?? [])) {
        const e = world.obstacleLib?.[id];
        if (e?.activates) makes(e.activates, ropeLatch(e));
    }
    const seen = new Set();
    const follow = (lock) => {
        if (seen.has(lock)) return;
        seen.add(lock);
        const e = world.obstacleLib[lock.id];
        const names = lock.rule ? ruleNames(lock.rule, new Set())
            : (e.clear_set_type ?? 'combo_list') === 'rule' ? ruleNames(e.clear_rule, new Set()) : new Set((e.clear_set ?? []).flat());
        for (const n of names) {
            const before = locks.filter((l) => l.event === n);
            before.forEach(follow);
            for (const c of made.get(n) ?? []) out.add(c);
            if (given.has(n) || (before.length === 0 && !made.has(n))) out.add(n);
        }
    };
    for (const l of locks) if (signals.has(l.event)) follow(l);
    return [...out].sort();
}

/** ⛓ Does something carried open a lock that a trap or pulser waits for? The export ORs it into `carried`. */
export const lockArmsSignal = (world, feature, opts) => lockOpeningNames(world, feature, opts).length > 0;

/**
 * ⛓ Does a pulser wait for a ONE-SIDED LOCK, whatever opens the lock? In an unpriced room the rule does not see the pulser, and a lock
 * that needs nothing (or only another such lock) opens for everybody, so the rule would be LOOSER with nothing carried. It asks for no
 * more than the link: a lock that can never open counts too. (A trap never exports there; a priced room's search sees the lock open.)
 */
export function pulserWaitsForLock(world) {
    const signals = closingSignals(world, 'pulser');
    return signals.size > 0 && sidedOpeners(world).some((l) => signals.has(l.event));
}

/**
 * ⛓ F5 — is entry gate `gateId`, on the tile of obstacle `obstacleId`, one of a one-sided lock's OWN gates? Only one that asks for
 * that lock's private (`local`) name and nothing else: the lock opens it during the visit, so the rules are exact there.
 */
export function isOwnLockGate(lib, obstacleId, gateId) {
    const lock = lib?.[obstacleId];
    const gate = lib?.[gateId];
    if (!Array.isArray(lock?.events) || lock.struck_by || gate?.clear_set_type !== 'rule') return false;
    const { rule, args } = gate.clear_rule ?? {};
    return rule === 'Has' && (args?.count ?? 1) === 1
        && lock.events.some((v) => v?.local === true && v.probe !== undefined && v.name === args?.item_name);
}

/** ⛓ `carriedSignalNames` and `lockOpeningNames` of both features, ropes and poles included: what the hand-rule check must try. */
export const carriedClosingNames = (world, { gameItems = [] } = {}) => [...new Set(['arrow_trap', 'pulser']
    .flatMap((f) => [...carriedSignalNames(world, f, { gameItems }), ...lockOpeningNames(world, f, { gameItems })]))].sort();

/**
 * ⛓⛓⛓ **THE ACCESSOR** (lab rules export, F7). The verdict for one feature in one room context.
 *
 * @param {string} featureId a `DERIVATION_FEATURES` key
 * @param {{priced: boolean, counted?: boolean, gated?: boolean, carried?: boolean, byLock?: boolean, knocked?: boolean, arms?: boolean, uncredited?: boolean}} context
 *        `derivationContext(payload)` plus each condition the feature's priced row reaches (`rule_gate`: `counted`;
 *        `entry_gate`: `gated` (a gated entry that is not a lab lock's own gate: `isGatedEntry` and not `isOwnLockGate`); `arrow_trap` and `pulser`: `carried` (`carriedSignalNames` or `lockArmsSignal`), then an unpriced `pulser`: `byLock` (`pulserWaitsForLock`); `block_kind`: `knocked`; `rope` and `light_pole`: `arms`, then `uncredited`)
 * @returns {{feature: string, context: 'priced'|'unpriced', verdict: string, why: string, census: string}}
 */
export function derivationStatus(featureId, context) {
    const entry = MAZE_DERIVATION_STATUS[featureId];
    if (!entry) fail(`derivationStatus: "${featureId}" is not a feature the table covers — it covers [${DERIVATION_FEATURES.join(', ')}].`);
    if (typeof context?.priced !== 'boolean') {
        fail(`derivationStatus: "${featureId}" needs the room context \`{priced: boolean}\` (derivationContext(payload)).`);
    }
    const ctx = context.priced ? 'priced' : 'unpriced';
    let r = entry[ctx];
    while (r.condition) {
        const v = context[r.condition];
        if (typeof v !== 'boolean') {
            fail(`derivationStatus: "${featureId}" in a ${ctx} room depends on \`${r.condition}\`; pass it as a boolean.`);
        }
        r = r[v];
    }
    return Object.freeze({ feature: featureId, context: ctx, verdict: r.verdict, why: r.why, census: DERIVATION_CENSUS });
}

/**
 * ⛓⛓ **WHICH FEATURES A ROOM CARRIES** (lab rules export) — read off the maze's edit half (`fields` + `match`),
 * never a second list. Each id is a `DERIVATION_FEATURES` key (its half's `derivation`).
 *
 * @param {object} payload a serialized maze room
 * @returns {string[]} derivation keys, in the edit half's order, without duplicates
 */
export function mazeFeaturesOf(payload) {
    return [...new Set(featuresInPayload(MAZE_FEATURE_REALISATIONS, payload)
        .map((cid) => MAZE_FEATURE_REALISATIONS[cid].derivation))];
}

/**
 * ⛓ **WHICH FEATURES ONE RECORD BELONGS TO** — `container` is `{kind: 'field'|'lib', name}` (e.g. `{kind: 'lib',
 * name: 'obstacleLib'}`), `record` one entry of it. Derivation keys; possibly more than one.
 */
export function mazeFeaturesOfRecord(container, record) {
    return [...new Set(featuresOfRecord(MAZE_FEATURE_REALISATIONS, container, record)
        .map((cid) => MAZE_FEATURE_REALISATIONS[cid].derivation))];
}
