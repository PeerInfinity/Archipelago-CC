/**
 * actionNodes/mysteryNames — **WHEN A MYSTERY'S NAMES MAY SHOW** (AN-REVEAL-1). Pure functions over the runtime model.
 *
 * ⚖ the maintainer 2026-12-24 (11bdc014, question 2 A): in a world whose goal is a question (`model.questions`), a
 * visit stays "???" until what it needs is there, because the names point at the answer. Its card says what KIND of
 * thing is missing and never which one. ⚖ (bf1b5245, 1 A): a question of the case shows once one of the visits whose
 * paper belongs to it can be made, or once the question can be solved. ⚖ (abd9e41e, A): a paper not held and a hidden
 * question are not named in the rule and item lines either.
 *
 * A visit's NEEDS here are papers (a stat or resource an item gives) and solved questions; both stay over loops. A
 * visit is SHOWN when its needs are met AND an opener (a member of one of its `after` sets) was made once, so a paper
 * that arrives early names nothing by itself. Every other world has no questions: no need, nothing held.
 *
 * ⛔ NOT LOGIC: `actionModel.whyNot`, the compiled rules and the plans never read this.
 */

import { questionReady } from './actionModel.js';
import { mysterySolvedNameOf } from './actionGraph.js';
import { HELD_NAME } from '../discovery/nameGate.js';

/** The kinds of need a "???" may name. */
export const NEED_KINDS = Object.freeze({ PAPER: 'paper', QUESTION: 'question', BOTH: 'both' });

const NEED_TEXTS = Object.freeze({
    [NEED_KINDS.PAPER]: 'needs a paper',
    [NEED_KINDS.QUESTION]: 'needs a question solved',
    [NEED_KINDS.BOTH]: 'needs a paper and a question solved',
});

/** The words after "???" for a kind of need; '' for none. */
export const needKindText = (kind) => NEED_TEXTS[kind] ?? '';

/** What a text says for a paper not held, and for a question still hidden. */
export const A_PAPER = 'a paper';
export const A_QUESTION_SOLVED = 'a question solved';

/** Does this world keep names back: is its goal a question? */
export const isMystery = (model) => (model?.questions?.length ?? 0) > 0;

const givenByItem = (model, field, ix) => model.boons.some((b) => (b[field] ?? []).some(([k]) => k === ix));

/**
 * The kind of need of node `i` not met in `state`, or null: none, the start, or a world without questions.
 * @param {object} model - the runtime model
 * @param {object} state - its live LoopState
 */
export function needKindIn(model, state, i) {
    if (!isMystery(model) || i === undefined || i === model.startIndex || !model.nodes[i]) return null;
    const node = model.nodes[i];
    const paper = node.reqStats.some(([s, n]) => state.stats[s] < n && givenByItem(model, 'stats', s))
        || node.reqRes.some(([r, n]) => state.resources[r] < n && givenByItem(model, 'resources', r));
    const question = (node.reqKnow ?? []).some((k) => model.knowledge[k].solves && !state.known?.[k]);
    if (paper) return question ? NEED_KINDS.BOTH : NEED_KINDS.PAPER;
    return question ? NEED_KINDS.QUESTION : null;
}

/**
 * What may show now, and what showed before (`shown`): a name never goes away again.
 * @param {object} model
 * @param {object} state                        the live LoopState
 * @param {object} now
 * @param {(i: number) => boolean} now.wasMade  node `i` was cleared once (its check is taken, or this session saw it)
 * @param {(item: string) => boolean} now.isHeld
 * @param {(location: string) => boolean} now.isChecked
 * @param {Map<string, string>} now.paperOfItem  item name → paper id. A paper's id is its visit's id (the case format's
 *   rule), and a visit's id its node's; a paper of no node belongs to no visit
 * @param {{nodes: Set<string>, questions: Set<string>}} shown  grown in place
 * @returns {boolean} whether anything new shows
 */
export function growShown(model, state, { wasMade, isHeld, isChecked, paperOfItem }, shown) {
    if (!isMystery(model)) return false;
    const before = shown.nodes.size + shown.questions.size;
    const met = (i) => needKindIn(model, state, i) === null;
    model.nodes.forEach((node, i) => {
        if (i === model.startIndex || (met(i) && node.after.some((set) => set.some((m) => m === model.startIndex || wasMade(m))))
            || wasMade(i)) shown.nodes.add(node.id);
    });
    const solved = new Set(model.questions.filter((q) => isChecked(q.location)
        || model.knowledge.some((f, k) => f.solves === q.id && state.known?.[k])).map((q) => q.id));
    const items = Object.fromEntries(model.boons.map((b) => [b.id, isHeld(b.name) ? 1 : 0]));
    const itemOfBoon = new Map(model.boons.map((b) => [b.id, b.name]));
    const visitOf = (boon) => model.nodeIx.get(paperOfItem.get(itemOfBoon.get(boon)));
    for (const q of model.questions) {
        if (q.goal || solved.has(q.id) || questionReady(q, items, solved)
            || q.ways.some((w) => w.boons.some((b) => visitOf(b) !== undefined && met(visitOf(b))))) shown.questions.add(q.id);
    }
    return shown.nodes.size + shown.questions.size > before;
}

/** Location name → the question it belongs to: the question's own, and its "Solved: …" event's. */
export function questionLocations(model) {
    return new Map((model?.questions ?? []).flatMap((q) => [[q.location, q.id], [mysterySolvedNameOf(q.location), q.id]]));
}

/**
 * The model as a text may read it: the same rules, with the held visits, papers and questions unnamed. For words only;
 * computing with it gives the same answers (no rule reads a name).
 */
export function toldModelOf(model, { nodeShown, paperNamed, questionShown }) {
    if (!isMystery(model)) return model;
    const named = (table, field, ids) => Object.fromEntries(Object.entries(table).map(([id, row]) => {
        const ix = ids.indexOf(id);
        const giver = model.boons.filter((b) => (b[field] ?? []).some(([k]) => k === ix));
        return [id, giver.length && !giver.some((b) => paperNamed(b.name)) ? { ...row, name: A_PAPER, held: true } : row];
    }));
    return Object.freeze({
        ...model,
        graph: { ...model.graph, stats: named(model.graph.stats, 'stats', model.statIds), resources: named(model.graph.resources, 'resources', model.resourceIds) },
        nodes: model.nodes.map((n) => (nodeShown(n.id) ? n : Object.freeze({ ...n, name: HELD_NAME }))),
        knowledge: model.knowledge.map((f) => (f.solves && !questionShown(f.solves) ? Object.freeze({ ...f, name: HELD_NAME }) : f)),
    });
}
