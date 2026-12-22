/**
 * UNDO AND REDO ACROSS AN ATTEMPT, on the maze lab's single-room page (⚖ the maintainer 2026-12-22): UNDO takes back the
 * ATTEMPT first, then the edits made before it.
 *
 * The page holds three things together, `at = {state, session, takenBack}`, and every function here answers a new `at`:
 * the room's state, the edit session opened on it, and the ATTEMPT that UNDO took back last (null when REDO has none).
 * The states before the ATTEMPTs hang on `state` itself (`mazeLab.applyDirective`'s `beforeAttempt`).
 */
import { applyDirective, openEditSession, projectSession, stateBeforeAttempt } from './mazeLab.js';

const nameOf = ({ instance, at }) => `${instance} at (${at.tx},${at.ty})`;

/** Every sentence of this, in one place. */
export const ATTEMPT_UNDO_TEXTS = Object.freeze({
    undone: (attempt) => `took back the ATTEMPT ${nameOf(attempt)}: the room is as it was before it`,
    redone: (attempt) => `brought back the ATTEMPT ${nameOf(attempt)}`,
    noEdits: 'no manual edits yet.',
    noEditsSince: 'no manual edits since the last ATTEMPT.',
});

/** What the EDIT panel says when the edit list is empty. */
export const noEditsText = (state) => (state.beforeAttempt ? ATTEMPT_UNDO_TEXTS.noEditsSince : ATTEMPT_UNDO_TEXTS.noEdits);

/** A state arrives on the page: a new session on it, and nothing to redo. */
export function arrive(state, options) {
    const session = openEditSession(state, options);
    return { state: projectSession(state, session), session, takenBack: null };
}

/** Is the taken-back ATTEMPT still what comes after this session's edits? An edit made since is another history. */
function stillNext(session, takenBack) {
    if (takenBack === null) return null;
    const ops = [...session.ops(), ...[...session.undoneOps()].reverse()];
    return ops.length === takenBack.on.length && ops.every((op, i) => op === takenBack.on[i]) ? takenBack : null;
}

/** How many times REDO can be pressed: undone edits and taken-back ATTEMPTs. */
export function redoCountOf({ session, takenBack }) {
    let n = session.redoCount();
    for (let back = stillNext(session, takenBack); back; back = back.then) n += 1 + back.undone.length;
    return n;
}

/** ATTEMPT. A refused one leaves the session alone, so UNDO and REDO of the edits go on; a taken-back ATTEMPT is dropped. */
export function attemptOn(at, spec, options) {
    const next = applyDirective(at.state, spec, (at.state.directives ?? []).length);
    return next.beforeAttempt === at.state.beforeAttempt
        ? { state: next, session: at.session, takenBack: null } : arrive(next, options);
}

/** UNDO: the last edit, else the last kept ATTEMPT. `null` when there is neither; `attempt` is the one taken back. */
export function undoOn(at, options) {
    const { state, session } = at;
    if (session.undo()) return { at: { ...at, state: projectSession(state, session) }, attempt: null };
    const before = stateBeforeAttempt(state);
    if (before === null) return null;
    const { attempt } = state.beforeAttempt;
    const next = arrive(before, options);
    const takenBack = {
        state, attempt, undone: session.undoneOps(), on: next.session.ops(), then: stillNext(session, at.takenBack),
    };
    return { at: { ...next, takenBack }, attempt };
}

/** REDO: the last undone edit, else the ATTEMPT taken back there: the remembered room, not a second try. */
export function redoOn(at, options) {
    const { state, session } = at;
    if (session.redo()) return { at: { ...at, state: projectSession(state, session) }, attempt: null };
    const back = stillNext(session, at.takenBack);
    if (back === null) return null;
    const next = arrive(back.state, options);
    if (back.undone.length) next.session.rebase(next.session.baseRecord(), { undone: back.undone });
    return { at: { ...next, takenBack: back.then }, attempt: back.attempt };
}
