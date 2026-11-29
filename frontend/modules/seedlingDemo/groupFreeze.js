/**
 * seedlingDemo/groupFreeze — **WHICH GROUP CHOICE FREEZES THE GAME** (lab slice `lab-group-picker`).
 *
 * Two pass-through pressers in one activator group (a `Button`, a `RopeStart`, or a flip-0 `ButtonRoom` beside one of
 * them) re-publish to each other without end: the game throws `Maximum call stack size exceeded` once and runs no
 * later frame. The model's census of those groups is `levelWorld.presserRecursionGroups`, and THIS MODULE ONLY ASKS
 * IT. It names no presser kind and holds no rule of its own: the members, the loop test and the wording are the
 * model's (`presserRecursionGroups`, `presserRecursionMessage`), so a fidelity change to the rule reaches the editor
 * with no edit here.
 *
 * ⛓ THE TEST IS `trueLoops`: "can this group EVER freeze the game" (a press publishes a true). `firstFrame` /
 * `bootBy` say "freezes on entry", which is a narrower question and is not the editor's.
 *
 * ⛓⛓ THE COMPARISON IS BEFORE vs AFTER, never "is the room clean". An edit is refused when it CREATES a freezing
 * group or ADDS a member to one. A room that already freezes (a loaded set, an old draft) stays loadable and
 * editable: an edit that leaves every freezing group no bigger is allowed, and the page shows a warning instead.
 *
 * ⛓ The check ABSTAINS (answers `null`) when the next record does not build: the builder's own refusal is the
 * adjudication there, unchanged.
 *
 * `guardHost` is the editor's ONE chokepoint: it wraps the host `editorView` applies through, so every route that
 * edits a room (brush, LINK, NODE, ATTRS, paste, move, fill, clear, the flags form, resize) is checked by
 * construction. UNDO and REDO are the host's own commands and never pass through `apply`, so they are never refused.
 */
import { ROLES, FORCED_TSET, presserRecursionGroups, presserRecursionMessage } from './levelWorld.js';
import { applyOne } from '../procgenCore/editCore.js';
import { freshGroup, groupContents, groupsInRoom, isLinkable } from './entityLinks.js';

/** ⛓ The refusal's CLASS on the session's result (`reason`), so a page can branch without matching text. */
export const FREEZE_REASON = 'PresserFreeze';

const WHERE = 'this room';

/** Per record, per builder: the room's freezing groups. A record is immutable, so identity is the key. */
const CACHE = new WeakMap();

/**
 * ⛓⛓ THE ROOM'S FREEZING GROUPS: `{groups}` (the model's rows with `trueLoops`, by `t`), or `{groups: null,
 * abstained}` when the record does not build.
 */
export function freezingGroups(record, { buildWorld }) {
    if (!record || typeof buildWorld !== 'function') return { groups: null, abstained: 'no world builder' };
    let byBuilder = CACHE.get(record);
    if (!byBuilder) { byBuilder = new Map(); CACHE.set(record, byBuilder); }
    if (byBuilder.has(buildWorld)) return byBuilder.get(buildWorld);
    let out;
    try {
        const world = buildWorld(record, { roles: ROLES });
        out = Object.freeze({ groups: Object.freeze(presserRecursionGroups(world).filter((g) => g.trueLoops)) });
    } catch (e) {
        out = Object.freeze({ groups: null, abstained: e?.message ?? String(e) });
    }
    byBuilder.set(buildWorld, out);
    return out;
}

/**
 * ⛓⛓⛓ THE ONE FREEZE TEST, for the menu's mark AND the refusal: `null` (allowed, or the check abstains) or
 * `{t, group, added, created, message}`. `prev` is the record before the edit, `next` the record after it.
 */
export function freezeRefusal(prev, next, { buildWorld }) {
    const after = freezingGroups(next, { buildWorld });
    if (after.groups === null) return null;
    const before = freezingGroups(prev, { buildWorld }).groups ?? [];
    const was = new Map(before.map((g) => [g.t, g]));
    for (const g of after.groups) {
        const p = was.get(g.t);
        if (p && g.members.length <= p.members.length) continue;
        const had = new Set((p?.members ?? []).map((m) => m.id));
        const added = g.members.filter((m) => !had.has(m.id)).map((m) => m.id);
        const what = p
            ? `this edit adds ${added.join(', ')} to it, and the group already froze the game`
            : 'this edit would create it';
        return Object.freeze({
            t: g.t, group: g, added: Object.freeze(added), created: !p,
            message: `⛔ not applied: group ${g.t} would freeze the game. ${presserRecursionMessage(WHERE, g, what)}`,
        });
    }
    return null;
}

/** ⛓ What an already-freezing room says when it opens: one line per group, `[]` when it does not freeze. */
export function freezeWarnings(record, { buildWorld }) {
    const { groups } = freezingGroups(record, { buildWorld });
    return (groups ?? []).map((g) => `this room already freezes the game in group ${g.t}. `
        + presserRecursionMessage(WHERE, g, 'it loads as it was saved, and an edit that adds to the group is refused'));
}

/** The place op a menu choice would put at `at`. */
const placeOp = (at, type, attrs, t) => ({ op: 'place', tx: at.tx, ty: at.ty, type, attrs: { ...attrs, tset: String(t) } });

/**
 * ⛓⛓⛓ THE GROUP MENU, as data. `[]` when the type takes no group (the schema declares no `tset` on it, or the
 * constructor fixes it: `FORCED_TSET`). Otherwise "new group" first, then each group the room holds, by `t`:
 * `{value, t, fresh, label, refusal}`. `refusal` is `freezeRefusal` of placing the body with that group at `at`.
 */
export function groupChoices(record, { schema, adapter, buildWorld, type, attrs = {}, at = { tx: 0, ty: 0 } }) {
    if (!record || !type || !isLinkable(schema, type) || FORCED_TSET[type] !== undefined) return [];
    const fresh = freshGroup(record, { schema });
    const rows = [{ value: 'new', t: fresh, fresh: true }, ...groupsInRoom(record, { schema })
        .filter((t) => t !== fresh).map((t) => ({ value: String(t), t, fresh: false }))];
    return rows.map((r) => {
        const tried = adapter ? applyOne(adapter, record, placeOp(at, type, attrs, r.t)) : { ok: false };
        const refusal = tried.ok ? freezeRefusal(record, tried.record, { buildWorld }) : null;
        const head = r.fresh ? `new group (${r.t})` : `group ${r.t}: ${groupContents(record, r.t, { schema })}`;
        return Object.freeze({ ...r, refusal, label: refusal ? `⛔ ${head} — freezes the game` : head });
    });
}

/**
 * ⛓⛓⛓ THE CHOKEPOINT. A host whose `apply` refuses an op that freezes the game, and is otherwise the host itself
 * (every other member, getters included, is read through to it). The next record is the adapter's own fold of the
 * op (`editCore.applyOne`): an op the adapter refuses, or one that changes nothing, goes to the host untouched.
 */
export function guardHost(host, { adapter, buildWorld }) {
    if (typeof buildWorld !== 'function' || !adapter) return host;
    const guarded = Object.create(host);
    guarded.apply = (op) => {
        const prev = host.record();
        const tried = prev ? applyOne(adapter, prev, op) : { ok: false };
        if (tried.ok && !adapter.equal(prev, tried.record)) {
            const why = freezeRefusal(prev, tried.record, { buildWorld });
            if (why) return Object.freeze({ ok: false, applied: false, description: why.message, reason: FREEZE_REASON });
        }
        return host.apply(op);
    };
    return guarded;
}
