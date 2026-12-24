/**
 * mazeRoom/mazeHandRule — **HAND-ENTERED LOCK RULES FOR THE LAB'S EXPORT, CHECKED AGAINST THE ROOM** (lab slice F7,
 * `lab-maze-hand-rules`; ⚖ the maintainer R8 "Yes, as one slice F7", 0a1abd90 Q2 "Check it against the room", 60423bc0 "I want to
 * allow hand rules, but I want to track which rules haven't been automatically verified", 9696ab76 Q1–Q5).
 *
 * A HAND RULE is an annotated lock in a maze-native room's payload (`hand_rules`): *at cell `at`, crossing into it (from
 * side `opens_from`, or from any side) needs `rule`*. It COVERS feature records the export cannot derive a rule for
 * (C0's `refuse` verdicts: an unsilenced arrow trap, a lava pull, a counted rule gate in a priced room, …).
 *
 * ── ⛓⛓⛓ HOW THE EXPORT USES IT: THE TOKEN PROJECTION ──────────────────────────────────────────────────────────────
 *
 *   1. `projectHandRules` removes every covered record and puts, at each hand rule's cell, a rule gate needing a fresh
 *      TOKEN item τ (plus `null` entry gates on the other three sides when `opens_from` names one). The result P is a
 *      plain payload.
 *   2. The export runs its own engine call on P (`mazeAtlasDerivation.engineRulesOf`): the extractor composes each τ
 *      into per-target rules, in whichever branch P takes. A token is uncounted, so a priced P prices it.
 *   3. `substituteTokens` replaces `Has(τ)` with the hand rule's own rule. A τ never leaves this module's callers.
 *   4. `checkHandRuleRoom` checks the result against the REAL room. The projection only decides the SHAPE of the rule;
 *      what the check finds is what the export says about it.
 *
 * ── ⛓⛓ THE CHECK (design-16 E1/E2, Q-D1/Q-D3; js-39 Q-D2) ──────────────────────────────────────────────────────
 *
 * The oracle is `mazeHazardRule.hazardReachCells` (`step()` plus WAIT, the room's readable hazards moving), with its
 * bounds, and `{graph: true}` for the stranding check (one search). Over EVERY inventory of the axis (the room's items
 * as `mazeHazardLaw.hazardLawAxis` reads them, the hand rules' items and every item an exported rule names; a counted
 * item contributes 0..k), from EVERY start (the entrance and each linked arrival as `mazeArrival.resolveMazeArrival`
 * lands play, imported):
 *   · a target whose exported rule holds and the room does not reach from every start → LOOSER (a witness);
 *   · from any state the search accepts, an exit the room reaches at that inventory can no longer be reached →
 *     LOOSER (a stranding witness; Reset Player is not a move, design-16's stricter call), when the covered records
 *     cause it (`STRANDING_QUESTIONS`).
 * Verdicts (`HAND_RULE_VERDICTS`):
 *   verified    every inventory checked, from every start, every start known, stranding checked — and no witness
 *   unverified  the check could not settle it: a bound (axis, inventories, states), a rule it cannot read, or an unknown start
 *   looser      a witness was found
 * ⚖ the maintainer 9696ab76 Q1 (a) / Q2 (b): unverified AND looser hand rules both EXPORT, marked and tracked (the lab, the
 * report, the rules file's `provenance`). ⚠ So a proven-looser hand rule reaches the exported AP rules: a maintainer-made
 * exception to stricter-never-looser for HAND rules only. Derived rules are unchanged.
 *
 * Never looser when VERIFIED: the engine's reach depends only on the axis items (every name the engine reads off what the
 * player carries, `askedItems`, and every item the hand rules and the exported rules name), so for any whole inventory J, reach(J) = reach(J ∩ A) and every exported rule's
 * truth on J is its truth on J ∩ A; the check visits every J ∩ A.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only CALLS `step` (through the oracle); nothing in the closure imports it. Monotone rule kinds only (S9): AP's fill assumes monotone access.
 */
import { actionItems, createState, deserializeMazeWorld, isFloor, latchCells, ropeLatch, sidedOpeners } from './mazeRoomEngine.js';
import { HAZARD_RULE_MAX_STATES, hazardReachCells, readableHazards } from './mazeHazardRule.js';
import { HAZARD_LAW_MAX_AXIS, HAZARD_ROOM_SKIPS, hazardLawAxis, lawHeldSignals } from './mazeHazardLaw.js';
import { carriedClosingNames, mazeFeaturesOfRecord } from './mazeDerivationStatus.js';
import { knockingItems } from './mazeForcedPush.js';
import { MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { fnv1a32, stableStringify } from '../procgenCore/contentIdentity.js';

/**
 * ⛓ BUMPED BY HAND on any change to this check, the oracle or the bounds (⚖ design-16 E-a). A stamp from another
 * version is stale. `mazeHandRule.test.js` holds the source md5 of the check's modules against the version: a source
 * change without a bump is a red row.
 */
export const HAND_RULE_VERIFIER_VERSION = 8;
// ⛓ 8 (maze-finished-promises, 2026-12-23): the check is unchanged; the rules it judges also ask for the item gates in the way.
// ⛓ 7 (lab-hand-rule-landing, 2026-12-22; ⚖ the maintainer 70d9b1cb): the check starts where the FINISHED world puts the player (a linked
//   exit's own tile, the tiles the export's search starts from), and a saved result counts only for the starts it was checked from.
// ⛓ 6 (lab-maze-older-issues, 2026-12-21): a rule the check cannot read is its own reason (`rule`); before, it was said to be too many
//   items (`axis`). No verdict changes; the bump makes a saved result say the true reason too.
// ⛓ 5 (hand-rule-check-pulls, 2026-12-20): two ways to a wrong "verified" are closed. The check tries every item the engine can ask
//   for (`askedItems`: before, it left out the gate of a pull no hand rule covers, what stands on a rule's own tile, and strike
//   items); and a stranding is held against the room without the covered records, not the room with the rule's
//   tile shut (`STRANDING_QUESTIONS`: a tile that shut the only way hid a stranding, and charged rooms that strand by themselves).
// ⛓ 4 (F5 lab-maze-mechanisms, 2026-12-19): `carriedClosingNames` also lists what opens a one-sided lock an arrow trap or a pulser
//   waits for; before, the check called a rule "verified" that a carried SIGNAL opening that lock makes looser.
// ⛓ 3 (tile-forced-push, 2026-12-16): the check also tries the items that open a door a block could be knocked through
//   (`knockingItems`); before, it left out an item of the set named like a signal the room makes.
// ⛓ 2 (tile-carried-arms, 2026-12-16): the check also tries the CARRIED names that set an arrow trap off or start a
//   pulser (`carriedClosingNames`); before, it called a rule "verified" that such a name makes looser.
// ⛓ lab-maze-export-worker (⚖ design-16 C2, 2026-12-13): the clock left this check WITHOUT a bump. The premise: a stamp
//   is written only by the Full check (the export path never writes one), and the Full check always ran with no budget,
//   so `checkHandRuleRoom` with no budget — the only form left — gives byte-equal verdicts before and after (both pinned
//   in `mazeHandRule.test.js`). If either premise ever breaks, the bump is owed.

/**
 * ⛓ The engine closure's md5 (`node scripts/procgen/seedlingDerivedRuleTable.js --print-engine-closure`) this check was
 * last measured against; part of every stamp key (design-16 E-a). `mazeHandRule.test.js` holds it equal to the live
 * `engineMd5()`, so an engine change re-records it here and every stamp made before goes stale.
 */
// ⛓ rules-near-side-fixes (2026-12-21): 8934cb32… → bed98efe…, `tileSpike/deriveTileLogic.js` reads an event's `raised_from` (the AP
//   chest's one opening side). No verdict can change on a payload that was checked before: no stored room carries the key, and a
//   payload that does is a new payload (its stamp key differs anyway), so HAND_RULE_VERIFIER_VERSION stays.
// ⛓ rules-near-side-fixes Part 2: bed98efe… → c3d08d8e…, `tileSpike/certifyPlaythroughMaze.js` judges an event's row at any of its
//   places (an event's CREDIT, `credit_of`). The hand-rule check does not call the certifier, so no stored verdict can move.
// ⛓ rules-pole-credits (2026-12-22): c3d08d8e… → d0aa3581…, `tileSpike/certifyPlaythroughMaze.js` reads a CREDIT as the place a struck
//   pole's event is earned at, and one comment in `mazeRoomEngine.js` changed. The same: no stored verdict can move.
// ⛓ maze-exit-free-tile (2026-12-22): d0aa3581… → ab05d5c8…, the placer in `mazeRoomEngine.js` keeps a locked check off the last free
//   tile beside an exit. The hand-rule check never places anything, so no stored verdict can move.
// ⛓ seedling-maze-mana1 (2026-12-24): ab05d5c8… → 95e3d9ba…, `mazeRoomEngine.js` copies `loopModeMana` (steps cost mana in Loop mode
//   only) into the world. No file of the closure reads it, so no stored verdict can move.
export const HAND_RULE_ENGINE_MD5 = '95e3d9bad0ebd01a6103b6805cfe786e';

/** ⛓ The payload field. */
export const HAND_RULES_FIELD = 'hand_rules';

/** ⛓ The three verdicts, in the order the tracking names them. */
export const HAND_RULE_VERDICTS = Object.freeze(['verified', 'unverified', 'looser']);

/** ⛓ The rule kinds a hand rule may use (monotone; S9). */
export const HAND_RULE_KINDS = Object.freeze(['True_', 'False_', 'Has', 'HasAll', 'HasAny', 'And', 'Or']);

/** ⛓ The sides a hand rule may open from (`null` = any side). */
export const HAND_RULE_SIDES = Object.freeze(['N', 'E', 'S', 'W']);

/** ⛓ The most inventories one check may visit: the plain axis bound's 2^10 (counted items included). */
export const HAND_RULE_MAX_INVENTORIES = 2 ** HAZARD_LAW_MAX_AXIS;

/**
 * ⛓ The unverified reasons (S8's, in its order). ⛔ No "time" (lab-maze-export-worker, ⚖ the maintainer 49d38b7b): the
 * check has no clock; it runs to its counted bounds, and a bound it hits is named.
 */
export const HAND_RULE_UNVERIFIED_REASONS = Object.freeze(['axis', 'rule', 'inventories', 'states', 'arrival']);

/** The token-item prefix. A room item spelt with it refuses by name. */
const TOKEN_PREFIX = '__hand_rule__:';

export class HandRuleError extends Error {
    constructor(message) {
        super(message);
        this.name = 'HandRuleError';
    }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cellKey = (x, y) => `${x},${y}`;

/** The room's hand rules (an array; `[]` when it carries none). */
export function handRulesOf(payload) {
    const v = payload?.[HAND_RULES_FIELD];
    return Array.isArray(v) ? v : [];
}

/** The kinds a rule uses outside `HAND_RULE_KINDS`, sorted, distinct (empty ⇔ monotone). */
export function foreignRuleKinds(rule, out = new Set()) {
    if (!isPlainObject(rule)) {
        out.add('<not a rule>');
        return [...out].sort();
    }
    if (!HAND_RULE_KINDS.includes(rule.rule)) out.add(String(rule.rule));
    for (const c of rule.children ?? []) foreignRuleKinds(c, out);
    return [...out].sort();
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ COVERAGE — which records a hand rule names, and which features it covers
 * ══════════════════════════════════════════════════════════════════════ */

/** A `covers` ref's container: `{kind: 'field'|'lib', name}`, or null. */
const containerOf = (ref) => (typeof ref?.field === 'string' ? { kind: 'field', name: ref.field }
    : typeof ref?.lib === 'string' ? { kind: 'lib', name: ref.lib } : null);

/** The record a `covers` ref names in `payload`: `{container, key, record}`, or null. */
function recordOf(payload, ref) {
    const c = containerOf(ref);
    if (!c) return null;
    const box = payload?.[c.name];
    if (c.kind === 'lib') {
        if (!isPlainObject(box) || typeof ref.id !== 'string' || !Object.hasOwn(box, ref.id)) return null;
        return { container: c, key: ref.id, record: box[ref.id] };
    }
    if (!Array.isArray(box)) return null;
    const at = typeof ref.id === 'string' ? box.findIndex((r) => r?.id === ref.id)
        : Number.isInteger(ref.x) && Number.isInteger(ref.y) ? box.findIndex((r) => r?.x === ref.x && r?.y === ref.y) : -1;
    return at < 0 ? null : { container: c, key: at, record: box[at] };
}

/** Every record of every container the edit halves declare: `[{container, key, record, features}]`. */
function featureRecordsOf(payload) {
    const containers = new Map();
    for (const half of Object.values(MAZE_FEATURE_REALISATIONS)) {
        for (const f of half.fields) {
            const c = f.field ? { kind: 'field', name: f.field } : { kind: 'lib', name: f.lib };
            containers.set(`${c.kind}:${c.name}`, c);
        }
    }
    const out = [];
    for (const c of containers.values()) {
        const box = payload?.[c.name];
        const entries = c.kind === 'lib' ? (isPlainObject(box) ? Object.entries(box) : [])
            : (Array.isArray(box) ? box.map((r, i) => [i, r]) : []);
        for (const [key, record] of entries) {
            const features = mazeFeaturesOfRecord(c, record);
            if (features.length > 0) out.push({ container: c, key, record, features });
        }
    }
    return out;
}

const refKey = (c, key) => `${c.kind}:${c.name}:${key}`;

/**
 * ⛓⛓ **THE STRUCTURAL CHECK** of a room's hand rules: the sentences of everything wrong with them, `[]` when none.
 * Not a verdict: a room with any of these refuses its export by name (there is nothing to check).
 */
export function handRuleShapeErrors(payload) {
    const rules = payload?.[HAND_RULES_FIELD];
    if (rules === undefined) return [];
    const errors = [];
    if (!Array.isArray(rules) || rules.length === 0) return [`"${HAND_RULES_FIELD}" must be a non-empty list`];
    if (payload.level !== undefined) {
        errors.push('Seedling-derived rooms cannot carry hand rules. Make an editable copy first.');
    }
    const ids = new Set();
    for (const [i, h] of rules.entries()) {
        const id = typeof h?.id === 'string' && h.id.length > 0 ? h.id : null;
        const who = id === null ? `hand rule #${i}` : `hand rule "${id}"`;
        if (id === null) errors.push(`${who} has no id`);
        else if (ids.has(id)) errors.push(`${who} is listed twice`);
        else ids.add(id);
        const { width, height } = payload;
        if (!Number.isInteger(h?.at?.x) || !Number.isInteger(h?.at?.y) || h.at.x < 0 || h.at.y < 0
            || h.at.x >= width || h.at.y >= height) {
            errors.push(`${who} is not at a cell of the ${width}x${height} grid`);
        }
        if (!(h?.opens_from === null || HAND_RULE_SIDES.includes(h?.opens_from))) {
            errors.push(`${who} opens from "${h?.opens_from}", not one of N/E/S/W or any side (null)`);
        }
        const kinds = foreignRuleKinds(h?.rule);
        if (kinds.length > 0) {
            errors.push(`${who} uses ${kinds.join(', ')}; a hand rule may only use Has, HasAll, HasAny, And, Or, True_ and False_`);
        }
        if (!Array.isArray(h?.covers) || h.covers.length === 0) errors.push(`${who} covers no feature the export refuses`);
        else {
            for (const ref of h.covers) {
                const r = recordOf(payload, ref);
                if (!r) errors.push(`${who} covers ${JSON.stringify(ref)}, which the room does not hold`);
                else if (mazeFeaturesOfRecord(r.container, r.record).length === 0) {
                    errors.push(`${who} covers ${JSON.stringify(ref)}, which is no feature's record`);
                }
            }
        }
    }
    return errors;
}

/**
 * ⛓ The derivation features whose EVERY record in the room some hand rule covers (a feature with one uncovered record
 * is not covered: the export still refuses it). A Set of derivation keys.
 */
export function coveredFeaturesOf(payload) {
    const covered = new Set();
    for (const h of handRulesOf(payload)) {
        for (const ref of h?.covers ?? []) {
            const r = recordOf(payload, ref);
            if (r) covered.add(refKey(r.container, r.key));
        }
    }
    const byFeature = new Map();
    for (const r of featureRecordsOf(payload)) {
        for (const f of r.features) {
            const all = byFeature.get(f) ?? { total: 0, covered: 0 };
            all.total += 1;
            if (covered.has(refKey(r.container, r.key))) all.covered += 1;
            byFeature.set(f, all);
        }
    }
    return new Set([...byFeature].filter(([, n]) => n.total > 0 && n.total === n.covered).map(([f]) => f));
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE TOKEN PROJECTION
 * ══════════════════════════════════════════════════════════════════════ */

/** The token item of hand rule `id`. */
export const tokenOf = (id) => `${TOKEN_PREFIX}${id}`;

/** Is `name` a token item? */
export const isToken = (name) => typeof name === 'string' && name.startsWith(TOKEN_PREFIX);

const OTHER_SIDES = Object.freeze({ N: ['S', 'E', 'W'], S: ['N', 'E', 'W'], E: ['N', 'S', 'W'], W: ['N', 'S', 'E'] });
/** The move direction that ENTERS a cell from `side` (from the W side the player moves E). */
const MOVE_FROM = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });

/**
 * ⛓ The payload with every covered record removed (a removed `obstacleLib` entry takes its placements and the entry gates
 * naming it) and `hand_rules` dropped. Nothing else changes: what nobody covers on a hand rule's tile stays there.
 */
export function withoutCoveredRecords(payload) {
    const p = structuredClone(payload);
    delete p[HAND_RULES_FIELD];
    const removed = new Map();
    for (const h of handRulesOf(payload)) {
        for (const ref of h.covers ?? []) {
            const r = recordOf(payload, ref);
            if (!r) continue;
            const k = `${r.container.kind}:${r.container.name}`;
            if (!removed.has(k)) removed.set(k, { container: r.container, keys: new Set() });
            removed.get(k).keys.add(r.key);
        }
    }
    const goneLib = new Set();
    for (const { container, keys } of removed.values()) {
        if (container.kind === 'lib') {
            for (const id of keys) delete p[container.name][id];
            if (container.name === 'obstacleLib') for (const id of keys) goneLib.add(id);
        } else {
            p[container.name] = p[container.name].filter((_, i) => !keys.has(i));
        }
    }
    if (goneLib.size > 0) {
        if (Array.isArray(p.obstacles)) p.obstacles = p.obstacles.filter((o) => !goneLib.has(o?.id));
        if (Array.isArray(p.entry_gates)) p.entry_gates = p.entry_gates.filter((g) => !goneLib.has(g?.gate));
    }
    return p;
}

/**
 * ⛓⛓⛓ **P**: the payload without its covered records (`withoutCoveredRecords`) and, at each hand rule's cell, a rule gate `Has(τ)` (one-sided: `null` entry gates on the
 * three other sides when `opens_from` names one). What stood on the rule's own tile is replaced. `{payload, tokens}` with `tokens` a
 * Map τ → the hand rule.
 */
export function projectHandRules(payload) {
    const p = withoutCoveredRecords(payload);
    const tokens = new Map();
    p.obstacleLib = isPlainObject(p.obstacleLib) ? p.obstacleLib : {};
    p.obstacles = Array.isArray(p.obstacles) ? p.obstacles : [];
    for (const h of handRulesOf(payload)) {
        const tau = tokenOf(h.id);
        tokens.set(tau, h);
        p.obstacleLib[tau] = {
            id: tau, name: tau, color: '#000000', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: tau } },
        };
        p.obstacles = p.obstacles.filter((o) => o?.x !== h.at.x || o?.y !== h.at.y);
        p.obstacles.push({ x: h.at.x, y: h.at.y, id: tau });
        if (h.opens_from) {
            p.entry_gates = (Array.isArray(p.entry_gates) ? p.entry_gates : [])
                .filter((g) => g?.x !== h.at.x || g?.y !== h.at.y);
            for (const side of OTHER_SIDES[h.opens_from]) p.entry_gates.push({ x: h.at.x, y: h.at.y, dir: MOVE_FROM[side], gate: null });
        }
    }
    return { payload: p, tokens };
}

/** ⛓ `rule` with every `Has(τ)` replaced by its hand rule's own rule (a deep copy; a τ never survives). */
export function substituteTokens(rule, tokens) {
    if (!isPlainObject(rule)) return rule;
    if (rule.rule === 'Has' && tokens.has(rule.args?.item_name)) return structuredClone(tokens.get(rule.args.item_name).rule);
    const out = { ...rule };
    if (Array.isArray(rule.children)) out.children = rule.children.map((c) => substituteTokens(c, tokens));
    if (isPlainObject(rule.args)) {
        out.args = Object.fromEntries(Object.entries(rule.args).map(([k, v]) => [k, isPlainObject(v) ? substituteTokens(v, tokens) : v]));
    }
    return out;
}

/** Does any token survive in `rule`? (the export's own guard, and the sweep row's) */
export function hasToken(rule) {
    return JSON.stringify(rule ?? null).includes(TOKEN_PREFIX);
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE CHECK
 * ══════════════════════════════════════════════════════════════════════ */

/** Every item a rule names, at its highest count, into `out` (a Map name → count). */
export function ruleItemCounts(rule, out = new Map()) {
    if (!isPlainObject(rule)) return out;
    const put = (n, c) => { if (typeof n === 'string') out.set(n, Math.max(out.get(n) ?? 0, c)); };
    const a = rule.args ?? {};
    if (typeof a.item_name === 'string') put(a.item_name, a.count ?? 1);
    for (const n of Array.isArray(a.items) ? a.items : a.item_names ?? []) put(n, a.count ?? 1);
    // the two counted lists: `{item: count}`, in either of the evaluator's spellings
    const counts = isPlainObject(a.items) ? a.items : a.item_counts;
    if (isPlainObject(counts)) for (const [n, c] of Object.entries(counts)) put(n, c);
    for (const c of rule.children ?? []) ruleItemCounts(c, out);
    return out;
}

/** Every item a covered record names (its `clear_rule`, at its counts, and its `clear_set` combos), into `out`. */
function coveredRecordItems(payload, handRules, out) {
    for (const h of handRules) {
        for (const ref of h.covers ?? []) {
            const r = recordOf(payload, ref)?.record;
            if (!isPlainObject(r)) continue;
            ruleItemCounts(r.clear_rule, out);
            for (const combo of Array.isArray(r.clear_set) ? r.clear_set : []) {
                for (const i of Array.isArray(combo) ? combo : []) if (typeof i === 'string') out.set(i, Math.max(out.get(i) ?? 0, 1));
            }
        }
    }
    return out;
}

/** ⛓ The rule kinds whose items `ruleItemCounts` reads whole. Any other kind in a gate the engine asks is named, never skipped. */
const READABLE_RULE_KINDS = Object.freeze([...HAND_RULE_KINDS, 'HasAllCounts', 'HasAnyCount']);

/**
 * ⛓⛓ **EVERY NAME THE ENGINE READS OFF WHAT THE PLAYER CARRIES** in this loaded world: `{items: Map name → highest count,
 * unreadable: [sentence]}`. Read off the world, not the payload, so a gate that is a built-in record (`door_red`) counts:
 *   - the gates: each obstacle placed, each entry gate, each pull's gate (`obstacles`, `entryGates` and `pulls` are the
 *     rows that name an `obstacleLib` record by id), and a lock event's own rule;
 *   - the carried name that keeps a rope or a pole cut, and the one that keeps a latching button down;
 *   - the items of every strike action (they break obstacles, push blocks and wake them).
 * A name the room makes itself (a signal, or a lock's own `local` name) is tried only when a player could bring it in: an item
 * of the room or of the whole exported set (`gameItems`) is called so, or an event of the room is, held since an earlier visit.
 */
export function askedItems(world, { gameItems = [] } = {}) {
    const items = new Map();
    const unreadable = [];
    const put = (n) => { if (typeof n === 'string' && !items.has(n)) items.set(n, 1); };
    const readRule = (rule, id) => {
        if (!rule) return; // no rule attached: never clears, whatever is carried
        const kinds = foreignRuleKinds(rule).filter((k) => !READABLE_RULE_KINDS.includes(k));
        if (kinds.length > 0) unreadable.push(`the rule of "${id}" (${kinds.join(', ')})`);
        ruleItemCounts(rule, items);
    };
    const made = lawHeldSignals(world);
    const given = new Set([...gameItems, ...(world.items?.values() ?? [])]);
    const gates = new Set([...(world.obstacles?.values() ?? []), ...(world.entryGates?.values() ?? []), ...(world.pulls ?? []).map((p) => p.gate)]);
    for (const id of gates) {
        const entry = world.obstacleLib?.[id];
        if (!entry) continue;
        if ((entry.clear_set_type ?? 'combo_list') === 'rule') readRule(entry.clear_rule, id);
        else for (const i of (entry.clear_set ?? []).flat()) put(i);
        put(ropeLatch(entry));
        for (const n of [entry.event, entry.opened_by]) if (n) given.add(n);
        for (const e of entry.events ?? []) {
            readRule(e?.rule, id);
            if (e?.name) (e.local ? made : given).add(e.name);
        }
    }
    for (const action of Object.values(world.actionLib ?? {})) actionItems(action).forEach(put);
    for (const { entry } of latchCells(world)) {
        put(entry.latch.event);
        if (entry.latch.event) given.add(entry.latch.event);
    }
    for (const n of made) {
        if (given.has(n)) put(n);
        else items.delete(n);
    }
    return { items, unreadable };
}

/** ⛓ `askedItems`' names alone (the export compares them with and without the set's other rooms). */
export const askedNames = (world, opts) => [...askedItems(world, opts).items.keys()].sort();

/**
 * ⛓ The check's AXIS: `{items: Map name → max count}` or `{unverified: 'axis'|'rule'|'inventories', detail}`. The room's own
 * items as the hazard law reads them on the PROJECTION (whose covered records — a counted rule the law cannot read
 * among them — are gone), plus every item the engine asks for in the REAL room (`askedItems`), every item a covered record
 * names, every hand rule's items and every item an exported rule names; tokens and the real room's own signals (`lawHeldSignals`) are never items, unless the player can bring the
 * signal in (`carriedClosingNames`, `knockingItems`; `gameItems` are the items of the whole exported set).
 */
export function handRuleAxis(world, handRules, exportedRules, { payload, projectedWorld, gameItems = [] } = {}) {
    const law = hazardLawAxis(projectedWorld ?? world);
    // ⛓ by identity: only the skip for a rule it cannot read is that; any other keeps `axis`
    if (law.skip) return { unverified: law.skip === HAZARD_ROOM_SKIPS.axisUnreadable ? 'rule' : 'axis', detail: `${law.skip}${law.size === undefined ? '' : ` (${law.size})`}` };
    const items = new Map(law.items.map((i) => [i, 1]));
    if (payload) coveredRecordItems(payload, handRules, items);
    for (const h of handRules) ruleItemCounts(h.rule, items);
    for (const r of exportedRules) ruleItemCounts(r, items);
    const held = lawHeldSignals(world);
    for (const name of [...items.keys()]) if (isToken(name) || held.has(name)) items.delete(name);
    // …except a signal the player can BRING IN: held on arrival, it sets a trap off, starts a pulser or opens a door a block is knocked through
    for (const n of [...carriedClosingNames(world, { gameItems }), ...knockingItems(world, { gameItems })]) if (!items.has(n)) items.set(n, 1);
    const asked = askedItems(world, { gameItems });
    if (asked.unreadable.length > 0) {
        const [first, ...more] = asked.unreadable;
        return { unverified: 'rule', detail: `cannot read ${first}${more.length > 0 ? ` and ${more.length} more` : ''}` };
    }
    for (const [n, c] of asked.items) items.set(n, Math.max(items.get(n) ?? 0, c));
    if (items.size > HAZARD_LAW_MAX_AXIS) return { unverified: 'axis', detail: `${items.size} items > ${HAZARD_LAW_MAX_AXIS}` };
    let n = 1;
    for (const c of items.values()) n *= c + 1;
    if (n > HAND_RULE_MAX_INVENTORIES) return { unverified: 'inventories', detail: `${n} combinations > ${HAND_RULE_MAX_INVENTORIES}` };
    return { items };
}

/** Every inventory of the axis: Sets when no item is counted (the hazard check's own form), else counted Maps. */
export function handRuleInventories(items) {
    const entries = [...items].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const counted = entries.some(([, c]) => c > 1);
    let out = [[]];
    for (const [name, max] of entries) {
        const next = [];
        for (const partial of out) for (let k = 0; k <= max; k++) next.push(k === 0 ? partial : [...partial, [name, k]]);
        out = next;
    }
    return out.map((pairs) => (counted ? new Map(pairs) : new Set(pairs.map(([n]) => n))));
}

const inventoryText = (inv) => `{${(inv instanceof Map ? [...inv].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)) : [...inv]).sort().join(', ')}}`;

/**
 * ⛓ The STARTS of a room in a set (design-16 E2 / Q-D1: "start exactly where play starts"): its entrance, then every
 * linked arrival's tile. `arrivals` is `[{x, y, exitId}]`, the SAME list the export's own search starts from: in the finished
 * world the player lands on the linked exit's own tile (`regionAtlasCompiler`'s `wiredExit`), whatever landing tile a copy of
 * a Seedling room still carries. A tile play could not stand on (a wall) is UNKNOWN: `{starts, unknown: exitId|null}`.
 */
export function handRuleStartsOf(world, arrivals = []) {
    const starts = new Map([[cellKey(world.entrance.x, world.entrance.y), { x: world.entrance.x, y: world.entrance.y }]]);
    for (const at of arrivals) {
        if (!isFloor(world, at.x, at.y)) return { starts: [...starts.values()], unknown: at.exitId ?? null };
        if (!starts.has(cellKey(at.x, at.y))) starts.set(cellKey(at.x, at.y), { x: at.x, y: at.y });
    }
    return { starts: [...starts.values()], unknown: null };
}

/**
 * ⛓ Every held exit some state LOSES: Map exit cell → the first state that cannot reach it again. `back`: the exits a
 * player who leaves by comes back in at the start.
 */
function strandedExits(graph, heldExits, back) {
    const lost = new Map();
    for (const exit of heldExits) {
        const s = strandingIn(graph, [exit], back);
        if (s) lost.set(exit, s.state);
    }
    return lost;
}

/** The predecessors of every state, leaving by one of `back` counted as a step to the start. */
function predecessorsOf(graph, back) {
    const prev = Array.from({ length: graph.next.length }, () => []);
    graph.next.forEach((succ, i) => { for (const j of succ) prev[j].push(i); });
    // ⛓ LEAVING IS NOT LOSING: a state that takes ANY exit by a move continues, in AP's model, at the start — a region
    //   once reached stays reachable, so the player who left comes back in (as a teleport does). Without this edge a
    //   way back ON the start tile (stepping onto it leaves the room) read every state beyond it as stranded. Reset
    //   Player is still no move: a state that can take no exit at all (a block pushed shut behind the player) strands.
    const exitCells = new Set(back);
    graph.lands.forEach((cells, i) => { if (cells.some((c) => c !== graph.at[i] && exitCells.has(c))) prev[0].push(i); });
    return prev;
}

/** Which states can still take `exit` (1) or not (0), or null when no state takes it. */
function canStillTake(graph, prev, exit) {
    const can = new Uint8Array(graph.next.length);
    const queue = [];
    // ⛓ an exit is TAKEN only by a move onto it from another cell (`at[i] !== exit`): a start ON an exit tile (a
    //   procgen room's way back, often behind a `False_` gate) "reaches" its cell without ever leaving by it. An
    //   exit no move takes is not one the player can lose — the reach step (HAZ-EXPORT's semantics) covers it.
    graph.lands.forEach((cells, i) => { if (graph.at[i] !== exit && cells.includes(exit)) { can[i] = 1; queue.push(i); } });
    if (queue.length === 0) return null;
    for (let q = 0; q < queue.length; q++) for (const p of prev[queue[q]]) if (!can[p]) { can[p] = 1; queue.push(p); }
    return can;
}

/** The first exit of `heldExits` that `graph` strands a state from: `{state, exit}` or null. */
function strandingIn(graph, heldExits, back = heldExits) {
    const prev = predecessorsOf(graph, back);
    for (const exit of heldExits) {
        const can = canStillTake(graph, prev, exit);
        const stuck = can ? can.indexOf(0) : -1;
        if (stuck >= 0) return { state: stuck, exit };
    }
    return null;
}

/**
 * ⛓ A state of the REAL room as states of the room WITHOUT the covered records. What that room does not have is dropped, so
 * a carried state has exactly the fields and marks one of that room's own states would have, and `mazeVisitedKey` tells
 * the two apart by the same things:
 *   - a field a start of that room lacks (`pullArmed` with no pull left that passes, `broken` and `facing` with no
 *     strike action, `latched` with no latch or lock, `blocks`);
 *   - an armed pull that is gone, and the mark of a struck or opened record that is gone;
 *   - the covered blocks. The state does not say which block is which, so each way of taking them out is one state (a file
 *     only: the lab's tool covers no block). ⚠ That errs stricter.
 */
export function carriedInto(without, start, real) {
    const struck = (w) => new Set([...(w.obstacles ?? [])].map(([cell, id]) => w.obstacleLib?.[id]?.at ?? cell));
    const latches = (w) => new Set([...latchCells(w), ...sidedOpeners(w)].map((l) => l.key));
    const goneOf = (was, is) => new Set([...was].filter((k) => !is.has(k)));
    const struckGone = goneOf(struck(real), struck(without));
    const latchGone = goneOf(latches(real), latches(without));
    const pullsLeft = new Set((without.pulls ?? []).map((p) => cellKey(p.x, p.y)));
    const blocksLeft = without.blocks?.size ?? 0;
    const someCovered = (real.blocks?.size ?? 0) > blocksLeft;
    const ways = (blocks, n) => (n <= 0 ? [blocks] : blocks.flatMap((_, i) => ways(blocks.filter((__, k) => k !== i), n - 1)));
    return (state) => {
        const s = { ...state };
        for (const f of ['blocks', 'blockKinds', 'facing', 'broken', 'latched', 'pullArmed']) if (start[f] === undefined) delete s[f];
        if (s.pullArmed) s.pullArmed = s.pullArmed.filter((k) => pullsLeft.has(k));
        if (s.broken) s.broken = s.broken.filter((k) => !struckGone.has(k));
        if (s.latched) s.latched = s.latched.filter((k) => !latchGone.has(k));
        if (!s.blocks || !someCovered) return [s];
        return ways(s.blocks, s.blocks.length - blocksLeft).map((blocks) => ({
            ...s, blocks, ...(s.blockKinds ? { blockKinds: Object.fromEntries(blocks.map((b) => [b, s.blockKinds[b]])) } : {}),
        }));
    };
}

/**
 * ⛓⛓ **WHOSE STRANDING IS IT?** (⚖ the maintainer c0e00b94 "Only if the rule causes it") The questions, asked in order about a real room that
 * strands: each gives `{exit, cell}` (the exit the rules are charged with, the cell the player is stuck on), `{capped}`
 * (a search over its bound) or null. The first charge counts; with none, the stranding is the room's own.
 *
 * Both ask about the room WITHOUT the covered records, with nothing put on the rule's tile, and only about an exit the
 * exported rules PROMISE at this inventory: a rule that says no claims nothing a player could lose.
 * ⛓ 1. THE ROOM WITHOUT THEM holds the exit and does not lose it.
 * ⛓ 2. THE STEP: after some step the real room has lost the exit, and the same step from the same state, in the room without
 * them, leaves it open. This finds a pull behind a block that can lose the same exit by itself.
 * ⛓ Until version 5 the question was asked of the room with the rule's tile SHUT. That tile also kept a block or the player out, so a
 * room that strands by itself was charged.
 */
const STRANDING_QUESTIONS = Object.freeze([roomWithoutCharge, stepCharge]);

/** The promised exits the real room loses (every exit a way back in): `strandedExits`' Map. */
const promisedLost = ({ graph, heldExits, promised, exitTiles }) => strandedExits(graph, heldExits.filter(promised), exitTiles);

function roomWithoutCharge(ctx) {
    const lost = promisedLost(ctx);
    if (lost.size === 0) return null;
    const { world, hazards } = ctx.without();
    const base = hazardReachCells(world, ctx.start, ctx.inventory, hazards, { graph: true });
    if (base.capped) return { capped: base.states };
    const baseHeld = ctx.exitTiles.filter((t) => base.cells.has(t));
    const baseLost = strandedExits(base.graph, baseHeld, ctx.exitTiles);
    const charged = [...lost].find(([exitCell]) => baseHeld.includes(exitCell) && !baseLost.has(exitCell));
    return charged ? { exit: charged[0], cell: ctx.graph.at[charged[1]] } : null;
}

/**
 * The steps after which the real room has lost one of `exits`, and the states they start from as seeds for the room without
 * the covered records: `{losing: [{exit, input, cell, from: [seed number]}], seeds}`. Its own search, the states kept: they are
 * let go on return, before that room is searched (a large room's are over 100 MB).
 */
function losingSteps(ctx, exits, carry) {
    const real = hazardReachCells(ctx.world, ctx.start, ctx.inventory, ctx.hazards, { graph: 'states' }).graph;
    const prev = predecessorsOf(real, ctx.exitTiles);
    const losing = [];
    const seeds = [];
    const seedsOf = new Map();
    const seedsFrom = (i) => {
        if (!seedsOf.has(i)) {
            const [state, phase] = real.states[i];
            seedsOf.set(i, carry(state).map((s) => seeds.push([s, phase]) - 1));
        }
        return seedsOf.get(i);
    };
    for (const exit of exits) {
        const can = canStillTake(real, prev, exit);
        real.moves.forEach((moves, i) => {
            if (can[i]) for (const [input, j] of moves) if (typeof j === 'number' && !can[j]) losing.push({ exit, input, cell: real.at[j], from: seedsFrom(i) });
        });
    }
    return { losing, seeds };
}

function stepCharge(ctx) {
    const exits = [...promisedLost(ctx).keys()];
    if (exits.length === 0) return null;
    const { start, inventory, exitTiles } = ctx;
    const { world, hazards } = ctx.without();
    const { losing, seeds } = losingSteps(ctx, exits, carriedInto(world, createState({ ...world, entrance: start }), ctx.world));
    const other = hazardReachCells(world, start, inventory, hazards, { graph: 'states', seeds });
    if (other.capped) return { capped: other.states };
    const prev = predecessorsOf(other.graph, exitTiles);
    const cans = new Map(exits.map((exit) => [exit, canStillTake(other.graph, prev, exit)]));
    const charged = losing.find(({ exit, input, from }) => from.some((k) => {
        const at = other.graph.seeds[k];
        const to = other.graph.moves[at].get(input) ?? at; // refused: no turn passes
        return to === exit || !!cans.get(exit)?.[typeof to === 'number' ? to : 0]; // left by another exit: back at the start
    }));
    return charged ? { exit: charged.exit, cell: charged.cell } : null;
}

/**
 * ⛓⛓⛓ **THE CHECK OF ONE ROOM** — `payload` the REAL room, `exported` `[[tile "x,y", rule, label]]` the rules the export
 * will write (tokens substituted), `starts` from `handRuleStartsOf`. `{verdict, reason?, detail, states, inventories}`.
 *
 * ⛔ No time limit, for every caller (lab-maze-export-worker): the counted bounds above decide, and a bound hit is
 * UNVERIFIED with its reason, never a pass.
 *
 * ⛓ STRANDING (S10; ⚖ design-16 rulings on the F7 stranding fixes). An exit is TAKEN only by a move onto it from
 * another cell — play's own `detectStepEvents` (mazeRoomEngine) fires `exit_cross` that way and never on a spawn. A
 * state that takes ANY exit continues at its START, in a FRESH room: play rebuilds the room on every region load
 * (`mazeRoomUI._freshState`, the v1 region-reset model: `createState`, so blocks back on `world.blocks`, nothing broken,
 * no latch held), so nothing pushed or pressed survives a leave and a re-entry (C1). Only a room with `memory` marks
 * starts with its remembered rocks open, and no room with hand rules has marks (`mazeObstacleMemory.js`).
 * ⛓ (b) ⚖ the maintainer c0e00b94: the rules are charged with a stranding only when the covered records cause it: `STRANDING_QUESTIONS`.
 * ⚠ Only EXITS are asked about: a player who can no longer reach a LOCATION is not looked for.
 * ⚠ MODEL LIMIT (C2): "continues at the start" is AP's model — a region once reached stays reachable — and not a fact
 * of the room: a ONE-WAY exit out of the room (no way back in the world) still counts as a way back here. A dead end
 * BEYOND an exit is the neighbouring room's own check; a neighbour whose rules are unverified is tracked by its own
 * markers (S13/S14, `provenance`). Reset Player is no move: a state that can take no exit at all strands.
 */
export function checkHandRuleRoom(payload, exported, { starts, unknownArrival = null, onInventory = null, gameItems = [] } = {}) {
    const world = deserializeMazeWorld(payload);
    const unverified = (reason, detail) => ({ verdict: 'unverified', reason, detail });
    if (unknownArrival !== null) return unverified('arrival', `the arrival through "${unknownArrival}" has no known landing tile`);
    const read = readableHazards(world);
    if (read.refusal) return unverified('states', read.refusal.detail);
    const projectedWorld = deserializeMazeWorld(projectHandRules(payload).payload);
    const axis = handRuleAxis(world, handRulesOf(payload), exported.map(([, rule]) => rule), { payload, projectedWorld, gameItems });
    if (axis.unverified) return unverified(axis.unverified, axis.detail);
    const inventories = handRuleInventories(axis.items);
    const exitTiles = [...world.exits.values()].map((e) => cellKey(e.x, e.y));
    let bare = null;
    /** The room without the covered records and its own hazards, built when first asked for. */
    const without = () => {
        if (!bare) {
            const w = deserializeMazeWorld(withoutCoveredRecords(payload));
            bare = { world: w, hazards: readableHazards(w).hazards };
        }
        return bare;
    };
    let states = 0;
    for (const [ii, inventory] of inventories.entries()) {
        // ⛓ lab-maze-export-worker progress: a COUNT, output-only (its return ignored, a throw swallowed; js-40 P2)
        if (typeof onInventory === 'function') {
            try { onInventory(Object.freeze({ i: ii + 1, I: inventories.length })); } catch { /* the listener's */ }
        }
        const reachedFromAll = new Set([...exported.map(([t]) => t), ...exitTiles]);
        const graphs = [];
        for (const from of starts) {
            const r = hazardReachCells(world, from, inventory, read.hazards, { graph: true });
            if (r.capped) return unverified('states', `states ${r.states} > ${HAZARD_RULE_MAX_STATES} from [${from.x},${from.y}]`);
            states = Math.max(states, r.states);
            for (const t of [...reachedFromAll]) if (!r.cells.has(t)) reachedFromAll.delete(t);
            graphs.push(r.graph);
        }
        for (const [tile, rule, label] of exported) {
            if (evaluateRuleAgainstInventory(rule, inventory) && !reachedFromAll.has(tile)) {
                return { verdict: 'looser', reason: 'reach', target: label, items: inventoryText(inventory), detail: `${label} holds under ${inventoryText(inventory)} and the room does not reach it`, states, inventories: inventories.length };
            }
        }
        const heldExits = exitTiles.filter((t) => reachedFromAll.has(t));
        const promised = (tile) => exported.some(([t, rule]) => t === tile && evaluateRuleAgainstInventory(rule, inventory));
        for (const [gi, g] of graphs.entries()) {
            const s = strandingIn(g, heldExits);
            if (s) {
                let charged = null;
                const ctx = { world, without, start: starts[gi], inventory, hazards: read.hazards, exitTiles, heldExits, promised, graph: g };
                for (const question of STRANDING_QUESTIONS) {
                    charged = question(ctx);
                    if (charged?.capped) return unverified('states', `states ${charged.capped} > ${HAZARD_RULE_MAX_STATES} from [${starts[gi].x},${starts[gi].y}] without the hand rules`);
                    if (charged) break;
                }
                if (!charged) continue;
                const exit = [...world.exits.values()].find((e) => cellKey(e.x, e.y) === charged.exit)?.exit_id;
                const target = `[${charged.cell}]`;
                return {
                    verdict: 'looser', reason: 'stranding', target, items: inventoryText(inventory), exit,
                    detail: `after reaching ${target} under ${inventoryText(inventory)} the room's exit "${exit}" can no longer be reached`,
                    states, inventories: inventories.length,
                };
            }
        }
    }
    return { verdict: 'verified', detail: `${inventories.length} inventories × ${starts.length} start(s)`, states, inventories: inventories.length };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE FULL-CHECK STAMP (⚖ the maintainer 9696ab76 Q5 (a); design-16 E-a)
 * ══════════════════════════════════════════════════════════════════════ */

/** The payload with every hand rule's `checked` stamp removed (what a stamp's room hash is over). */
function unstamped(payload) {
    const p = { ...payload };
    if (Array.isArray(payload?.[HAND_RULES_FIELD])) {
        p[HAND_RULES_FIELD] = payload[HAND_RULES_FIELD].map(({ checked, ...rest }) => rest);
    }
    return p;
}

/** ⛓ The key a stamp must carry to be trusted: the room (stamps removed) + the check's version + the engine's md5. */
export function handRuleStampKey(payload) {
    return `v${HAND_RULE_VERIFIER_VERSION}:${HAND_RULE_ENGINE_MD5}:${fnv1a32(stableStringify(unstamped(payload)))}`;
}

/** ⛓ The starts as a saved result keeps them (`handRuleStartsOf`'s answer): the tiles "x,y", sorted; an unknown one is "?<exit id>". */
export function savedStartsOf({ starts, unknown }) {
    return [...starts.map((s) => cellKey(s.x, s.y)).sort(), ...(unknown === null ? [] : [`?${unknown}`])];
}

/** What the report's note says of a check result (`handRuleVerdictNote`): the witness of a looser rule, beside the detail. */
const WITNESS_FIELDS = Object.freeze(['target', 'items', 'exit']);

/** ⛓ What is KEPT of a check result, in a stamp and in the lab worker's answer: all its note says, the starts it was checked from, and no counts. */
export function keptResultOf(result) {
    return {
        verdict: result.verdict, ...(result.reason ? { reason: result.reason } : {}), detail: result.detail ?? '',
        ...Object.fromEntries(WITNESS_FIELDS.filter((f) => result[f] !== undefined).map((f) => [f, result[f]])),
        ...(result.starts ? { starts: result.starts } : {}),
    };
}

/**
 * ⛓ The verdict a room's stamps carry, when EVERY hand rule carries a stamp under the current key, checked from the starts
 * the room has NOW (`startsNow`, `savedStartsOf`: a link made or taken away since moves them), else null (the export
 * re-checks). `{verdict, reason?, detail, target?, items?, exit?, starts}`.
 */
export function trustedStampOf(payload, startsNow) {
    const rules = handRulesOf(payload);
    if (rules.length === 0) return null;
    const key = handRuleStampKey(payload);
    const stamps = rules.map((h) => h?.checked);
    if (!stamps.every((s) => isPlainObject(s) && s.key === key && HAND_RULE_VERDICTS.includes(s.verdict))) return null;
    const now = stableStringify(startsNow);
    if (!stamps.every((s) => stableStringify(s.starts ?? null) === now)) return null;
    const [first] = stamps;
    if (!stamps.every((s) => s.verdict === first.verdict)) return null;
    return keptResultOf(first);
}

/** ⛓ `payload` with every hand rule stamped with `result` under the current key (a new payload). */
export function stampHandRules(payload, result) {
    const base = unstamped(payload);
    const key = handRuleStampKey(base);
    const checked = { key, ...keptResultOf(result) };
    return { ...base, [HAND_RULES_FIELD]: base[HAND_RULES_FIELD].map((h) => ({ ...h, checked })) };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE SENTENCES (⚖ the maintainer 9696ab76: S1–S16 as written, S7b for S7; 3ee37669: S15 two sentences, looser first)
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ S8's reasons. */
export const HAND_RULE_REASON_TEXT = Object.freeze({
    axis: 'too many items to check (more than 10)',
    rule: 'the check can\'t read another rule in this room',
    inventories: 'too many item combinations (more than 1,024)',
    states: 'the room has too many states to search',
    arrival: 'a landing tile is unknown',
});

/** ⛓ S8: the lab badge tooltip and list line of an unverified hand rule. */
export const unverifiedText = (reason) => `Unverified: ${HAND_RULE_REASON_TEXT[reason] ?? String(reason)}`;

/** ⛓ S13: the badge. */
export const HAND_RULE_BADGE = Object.freeze({
    verified: 'Verified', unverified: 'Unverified', looser: 'Looser than the room', checking: 'Checking…',
});

/** ⛓ S5: the badge of a hand rule a derived rule replaces. */
export const HAND_RULE_UNUSED_BADGE = 'Not used: derived rule';

/** ⛓ S4: the export note of a hand rule a derived rule replaces. */
export const handRuleUnusedNote = (id, room) => `hand rule "${id}" in room "${room}" is not used: the feature it covers now has a derived rule (derived replaces hand).`;

/**
 * ⛓ The note a hand rule's NON-verified verdict writes into the report: S7b (looser, reach), S10 (looser, stranding),
 * S14 (unverified). `null` for verified.
 */
export function handRuleVerdictNote(id, room, result) {
    if (result.verdict === 'looser' && result.reason === 'stranding') {
        return `hand rule "${id}": after reaching ${result.target} under ${result.items} the room's exit "${result.exit}" can no longer be reached`;
    }
    if (result.verdict === 'looser') {
        return `hand rule "${id}" is LOOSER than the room (exported, tracked): ${result.target} holds under ${result.items} and the room does not reach it`;
    }
    if (result.verdict === 'unverified') {
        return `hand rule "${id}" in room "${room}" exported UNVERIFIED: ${HAND_RULE_REASON_TEXT[result.reason] ?? result.reason} (${result.detail})`;
    }
    return null;
}

/**
 * ⛓ S15: the download confirm for an export's hand rules — `null` when none is unverified or looser; else the looser
 * sentence first, then the unverified one, each singular or plural (⚖ 3ee37669).
 */
export function handRuleDownloadNote(handRules) {
    const n = (v) => (handRules ?? []).filter((h) => h.verdict === v).length;
    const looser = n('looser');
    const unverified = n('unverified');
    const parts = [];
    if (looser === 1) parts.push('1 hand rule in this export is LOOSER than the room. It is listed in the report.');
    else if (looser > 1) parts.push(`${looser} hand rules in this export are LOOSER than the room. They are listed in the report.`);
    if (unverified === 1) parts.push('1 hand rule in this export is unverified. It is listed in the report.');
    else if (unverified > 1) parts.push(`${unverified} hand rules in this export are unverified. They are listed in the report.`);
    return parts.length === 0 ? null : parts.join(' ');
}
