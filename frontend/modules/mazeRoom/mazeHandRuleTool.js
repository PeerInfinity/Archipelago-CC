/**
 * mazeRoom/mazeHandRuleTool — **THE LAB'S HAND RULE TOOL, ITS LIST AND ITS WORKER CLIENT** (lab slice F7,
 * `lab-maze-hand-rules`; ⚖ the maintainer 9696ab76 S1–S16).
 *
 * A hand rule is SET-entry data (`mazeHandRule`): it lives in a maze-native room's payload, is written by ONE
 * `replace-room` of the set session, and rides every capture (`mazeLabCapture.carryHandRules`). This file holds what the
 * page needs and nothing it draws:
 *
 *  · which records a click at a cell covers (`handRuleCoversAt`): an arrow trap whose cell or lane it is (its `traps`
 *    row + its `trapLib` entry), a lava pull whose cell or disc it is (its `pulls` row + its `obstacleLib` gate entry),
 *    a rule gate placed there (its `obstacleLib` entry: the placements go with it);
 *  · the draft a click opens (`handRuleDraftAt`): the hand rule already at that cell (or covering one of its records),
 *    else a new one, else a refusal (S6 on a Seedling-derived room);
 *  · the payload a save or a delete writes (`withHandRule` / `withoutHandRule`);
 *  · the list rows and their badges (`handRuleRowsOf`, `handRuleBadgeOf`), read off the worker's answer;
 *  · the worker client (`runHandRuleCheck`): every verdict is computed OFF the main thread, in
 *    `mazeHandRuleWorker.js`, by the export's own path (`deriveExportAtlasOf`).
 *
 * ⛔ No verdict is computed here, and no string the slice approved is retyped where `mazeHandRule` already holds it.
 */
import {
    HAND_RULES_FIELD, HAND_RULE_BADGE, HAND_RULE_SIDES, HAND_RULE_UNUSED_BADGE, handRulesOf, keptResultOf, unverifiedText,
} from './mazeHandRule.js';
import { partsAsChildren } from './mazeRuleParts.js';

/** ⛓ S1: the tool's label. */
export const HAND_RULE_TOOL_LABEL = 'Hand rule';
/** ⛓ S2: the tool's hint. */
export const HAND_RULE_TOOL_HINT = 'Click a lock, trap or pull that blocks the rules export, then type what crossing it needs. The export checks your rule against the room.';
/** ⛓ S3: the side picker — `Opens from: any side / N / E / S / W`. */
export const HAND_RULE_SIDE_LABEL = 'Opens from:';
export const HAND_RULE_ANY_SIDE = 'any side';
/** ⛓ S3's choices, in order: `null` is any side. */
export const HAND_RULE_SIDE_CHOICES = Object.freeze([
    Object.freeze({ value: null, label: HAND_RULE_ANY_SIDE }),
    ...HAND_RULE_SIDES.map((s) => Object.freeze({ value: s, label: s })),
]);
/** ⛓ S6: a Seedling-derived room (its payload has `level`) refuses the tool. */
export const HAND_RULE_SEEDLING_REFUSAL = 'Seedling-derived rooms cannot carry hand rules. Make an editable copy first.';
/** ⛓ S16: the list's heading, its button and the button's hint. */
export const HAND_RULES_HEADING = 'Hand rules';
export const FULL_CHECK_LABEL = 'Full check';
/** ⛓ ⚖ the maintainer f452a2bf Q-A "Reword it" (lab-maze-export-worker: the time limit is gone). */
export const FULL_CHECK_HINT = 'Full check re-checks every hand rule from scratch, ignoring saved results, in the background.';
/** ⛓ The Full check's options: the export's own path with no trusted stamp (`verify-hand-rules`); the export has no clock. */
export const FULL_CHECK_OPTIONS = Object.freeze({ ignoreStamps: true });
/** The rule a new hand rule starts with: the strictest one (nothing crosses until the author says what does). */
export const NEW_HAND_RULE_RULE = Object.freeze({ rule: 'False_' });

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const refKey = (ref) => JSON.stringify(ref);

/**
 * ⛓ The `covers` refs of the refused-feature records a click at (x, y) names, deduplicated, in a fixed order (traps,
 * pulls, rule gates). `[]` when the cell holds none.
 */
export function handRuleCoversAt(payload, x, y) {
    const at = (c) => c?.x === x && c?.y === y;
    const out = [];
    const seen = new Set();
    const push = (ref) => {
        const k = refKey(ref);
        if (!seen.has(k)) { seen.add(k); out.push(ref); }
    };
    const trapLib = isPlainObject(payload?.trapLib) ? payload.trapLib : {};
    for (const t of Array.isArray(payload?.traps) ? payload.traps : []) {
        if (!(at(t) || (Array.isArray(t?.lane) && t.lane.some(at)))) continue;
        push(typeof t.id === 'string' ? { field: 'traps', id: t.id } : { field: 'traps', x: t.x, y: t.y });
        if (typeof t.id === 'string' && Object.hasOwn(trapLib, t.id)) push({ lib: 'trapLib', id: t.id });
    }
    const obstacleLib = isPlainObject(payload?.obstacleLib) ? payload.obstacleLib : {};
    for (const p of Array.isArray(payload?.pulls) ? payload.pulls : []) {
        if (!(at(p) || (Array.isArray(p?.from) && p.from.some(at)))) continue;
        push({ field: 'pulls', x: p.x, y: p.y });
        if (typeof p.gate === 'string' && Object.hasOwn(obstacleLib, p.gate)) push({ lib: 'obstacleLib', id: p.gate });
    }
    for (const o of Array.isArray(payload?.obstacles) ? payload.obstacles : []) {
        if (!at(o) || typeof o?.id !== 'string' || !Object.hasOwn(obstacleLib, o.id)) continue;
        if (obstacleLib[o.id]?.clear_set_type === 'rule') push({ lib: 'obstacleLib', id: o.id });
    }
    return out;
}

/** A fresh hand rule id for `payload`: `hand_rule_<n>`, the smallest n not taken. */
export function nextHandRuleId(payload) {
    const taken = new Set(handRulesOf(payload).map((h) => h?.id));
    let n = 1;
    while (taken.has(`hand_rule_${n}`)) n += 1;
    return `hand_rule_${n}`;
}

/** The hand rule at (x, y), else one covering a record the cell names, else null. */
export function handRuleAt(payload, x, y) {
    const rules = handRulesOf(payload);
    const here = rules.find((h) => h?.at?.x === x && h?.at?.y === y);
    if (here) return here;
    const keys = new Set(handRuleCoversAt(payload, x, y).map(refKey));
    if (keys.size === 0) return null;
    return rules.find((h) => (h?.covers ?? []).some((c) => keys.has(refKey(c)))) ?? null;
}

/** A hand rule without its Full-check stamp (an edited rule is a different rule). */
const unstampedRule = ({ checked, ...rest }) => rest;

/**
 * ⛓ What a click at (x, y) opens: `{draft, isNew}` (a working copy — the payload is untouched until a save), or
 * `{refusal}` — S6 on a Seedling-derived room, or a sentence naming the cell when it holds no record to cover.
 */
export function handRuleDraftAt(payload, x, y) {
    if (payload?.level !== undefined) return { refusal: HAND_RULE_SEEDLING_REFUSAL };
    const existing = handRuleAt(payload, x, y);
    if (existing) return { draft: partsAsChildren(structuredClone(unstampedRule(existing))), isNew: false }; // the form draws only `children`
    const covers = handRuleCoversAt(payload, x, y);
    if (covers.length === 0) {
        return { refusal: `no arrow trap, lava pull or rule gate at (${x},${y}): a hand rule covers one of those` };
    }
    return {
        draft: { id: nextHandRuleId(payload), at: { x, y }, opens_from: null, covers, rule: structuredClone(NEW_HAND_RULE_RULE) },
        isNew: true,
    };
}

/** ⛓ The payload with `handRule` saved (replacing the one with its id, else appended), its stamp dropped, its And and Or parts under `children`. */
export function withHandRule(payload, handRule) {
    const rules = handRulesOf(payload);
    const clean = partsAsChildren(unstampedRule(structuredClone(handRule)));
    const at = rules.findIndex((h) => h?.id === clean.id);
    const next = at < 0 ? [...rules, clean] : rules.map((h, i) => (i === at ? clean : h));
    return { ...payload, [HAND_RULES_FIELD]: next };
}

/** ⛓ The payload without hand rule `id`; with none left the field is dropped (an empty list is a shape error). */
export function withoutHandRule(payload, id) {
    const next = handRulesOf(payload).filter((h) => h?.id !== id);
    const out = { ...payload };
    if (next.length === 0) delete out[HAND_RULES_FIELD];
    else out[HAND_RULES_FIELD] = next;
    return out;
}

/**
 * ⛓ The list's rows: one per hand rule in the set, in room order, each with the worker's verdict for it (or null).
 * `result` is `mazeHandRuleWorker.handRuleVerdictsOf`'s answer: `{handRules, unused, rooms, refused}`, where `rooms`
 * maps a region id to its entry index (the derivation's `room` is a region id).
 */
export function handRuleRowsOf(entries, result = null) {
    const indexOfRegion = (region) => (result?.rooms && Object.hasOwn(result.rooms, region) ? result.rooms[region] : null);
    const rows = [];
    (entries ?? []).forEach((entry, room) => {
        for (const h of handRulesOf(entry?.payload)) {
            const v = (result?.handRules ?? []).find((r) => r.id === h?.id && indexOfRegion(r.room) === room) ?? null;
            const unused = (result?.unused ?? []).some((u) => u.id === h?.id && indexOfRegion(u.room) === room);
            rows.push({
                room, entry_id: entry?.entry_id ?? null, id: h?.id ?? null, at: h?.at ?? null,
                verdict: v?.verdict ?? null, reason: v?.reason ?? null, source: v?.source ?? null, unused,
            });
        }
    });
    return rows;
}

/**
 * ⛓ A row's badge: S13 (`Verified` / `Unverified` / `Looser than the room` / `Checking…`), S5 for a rule a derived rule
 * replaces; the title of an unverified one is S8 (`unverifiedText(reason)`). `null` text = no verdict to show.
 */
export function handRuleBadgeOf(row, { checking = false } = {}) {
    if (checking) return { text: HAND_RULE_BADGE.checking, title: '', kind: 'checking' };
    if (row?.unused) return { text: HAND_RULE_UNUSED_BADGE, title: '', kind: 'unused' };
    const v = row?.verdict;
    if (v === 'unverified') return { text: HAND_RULE_BADGE.unverified, title: unverifiedText(row.reason), kind: v };
    if (v === 'verified' || v === 'looser') {
        return { text: HAND_RULE_BADGE[v], title: v === 'looser' && row.reason ? `looser: ${row.reason}` : '', kind: v };
    }
    return { text: null, title: '', kind: null };
}

/** The reason column of a list row: S8 for unverified, the reason word for looser, else ''. */
export function handRuleReasonText(row) {
    if (row?.verdict === 'unverified') return unverifiedText(row.reason);
    if (row?.verdict === 'looser') return row.reason ?? '';
    return '';
}

/** ⛓ The check result ONE room got (every hand rule a room uses shares its room's check), as a stamp keeps it, or null. */
export function roomVerdictOf(result, room) {
    const mine = (result?.handRules ?? []).filter((h) => result?.rooms?.[h.room] === room);
    if (mine.length === 0) return null;
    const [first] = mine;
    return keptResultOf(result.results?.[first.room] ?? first);
}

/** The hand rules an export carried: `rules.provenance[p].hand_rules`, every player's, in one list. */
export function provenanceHandRulesOf(rules) {
    const prov = isPlainObject(rules?.provenance) ? rules.provenance : {};
    return Object.values(prov).flatMap((p) => (Array.isArray(p?.hand_rules) ? p.hand_rules : []));
}

/**
 * ⛓ Run the check in a MODULE WORKER (`mazeHandRuleWorker.js`): `{promise, cancel}`. The promise resolves to the
 * worker's answer, `{error}` when it fails, or `{cancelled: true}` after `cancel()` (the worker is terminated).
 */
export function runHandRuleCheck(record, options = {}, { workerUrl, WorkerCtor = globalThis.Worker } = {}) {
    let settle = null;
    let done = false;
    const promise = new Promise((resolve) => { settle = resolve; });
    const finish = (worker, value) => {
        if (done) return;
        done = true;
        try { worker?.terminate(); } catch { /* already gone */ }
        settle(value);
    };
    let worker = null;
    try {
        worker = new WorkerCtor(workerUrl, { type: 'module' });
        worker.onmessage = (e) => finish(worker, e.data);
        worker.onerror = (e) => {
            e?.preventDefault?.();
            finish(worker, { error: `the hand-rule worker failed: ${e?.message ?? 'unknown error'}` });
        };
        worker.postMessage({ record, options });
    } catch (e) {
        finish(worker, { error: `the hand-rule worker could not start: ${e?.name ?? 'Error'}: ${e?.message ?? e}` });
    }
    return { promise, cancel: () => finish(worker, { cancelled: true }) };
}
