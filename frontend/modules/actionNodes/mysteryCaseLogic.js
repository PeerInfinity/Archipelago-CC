/**
 * actionNodes/mysteryCaseLogic — **THE MYSTERY CASE'S OWN LOGIC, IN WORLD TERMS** (AN-MYST-2).
 *
 * ⚖ Robert 2026-11-26 (Q1 "Page questions only", Q5 "Full: papers + requires"): in an ActionNodes world linked to a
 * mystery case, each question of the case is a location that only the mystery page's solve checks, and the case's
 * final question is the goal. What a question needs comes from the case's own logic (the mystery game's
 * `engine/delivery.js` `caseLogic`), exported into `<case>/visits.json` by the game's `scripts/export-visits.mjs`: per
 * question, its alternative WAYS, each `{papers, requires}` (the papers a way needs held, and the questions it needs
 * solved first). The graph never hand-writes these rules.
 *
 *   - `caseLogicOf(visits)` reads the export, in either shape it has had: `questions: [{id, ways}]` (with `goal.ways`),
 *     or the earlier flat `goal: {question, papers: [[paper…]…]}` (each set a way with no `requires`).
 *   - `questionsOf(graph, logic)` maps it through the graph's `mystery` block: each declared question with its
 *     location name, whether it is the goal, and each way as the paper BOON ids it needs (`mystery.papers`, inverted)
 *     and the question ids it requires. Refused by name when the two do not fit.
 *
 * ⚖ Robert 2026-11-28 (the pool decision, "Real item + hidden marker"; AN-MYST-3): a question other than the goal is a
 * real check holding a pool item, and a question another one `requires` gets an automatic "Solved: <question>" event
 * under its own rule, which is what the `requires` tests (actionGraphCompiler.js). `solvedRequiredOf` names them.
 *
 * AN-REC-1: `presentOf(visits)` reads the export's typed present (`clock`, `day`, the visit ids), and
 * `checkTypedPresent(graph, present)` holds a graph's `mystery.present: true` to it.
 *
 * AN-HOURS-1: `boxOf(visits)` reads what a learnt box keeps back (`box: "learnt"`, `window.told_in`,
 * `after_told_in`), and `toldBoonsOf(graph, box)` maps it to the graph's boons, for the `action_nodes` block's
 * display field `mystery.box` (knownHours.js). Display only: no rule reads it.
 *
 * Pure: no I/O. The compile CLI (`scripts/procgen/action-nodes-compile.mjs`) reads the export and passes it in.
 */

export const MYSTERY_CASE_REFUSALS = Object.freeze({
    NO_LOGIC: 'mystery-logic-missing',
    BAD_EXPORT: 'mystery-bad-export',
    UNDECLARED_QUESTION: 'mystery-undeclared-question',
    NO_WAYS: 'mystery-question-without-ways',
    UNMAPPED_PAPER: 'mystery-unmapped-paper',
    UNKNOWN_REQUIRES: 'mystery-unknown-requires',
    OTHER_GOAL: 'mystery-other-goal',
    // A `requires` chain that comes back to a question: the case could never be solved (the page's validator refuses
    // one too; held here so a hand-made logic cannot loop the fill).
    REQUIRES_LOOP: 'mystery-requires-loop',
    // AN-REC-1: a graph's `mystery.present` checked against the export (`checkTypedPresent`).
    NOT_TYPED: 'mystery-present-not-typed',
    DAY_MISMATCH: 'mystery-present-day-mismatch',
    VISIT_NODE_MISMATCH: 'mystery-present-visit-node-mismatch',
    // AN-HOURS-1: a learnt box's `told_in` / `after_told_in` that the graph cannot carry (`toldBoonsOf`).
    BOX_UNKNOWN_KIND: 'mystery-box-unknown-kind',
    BOX_UNMAPPED_PAPER: 'mystery-box-unmapped-paper',
    BOX_UNKNOWN_VISIT: 'mystery-box-unknown-visit',
});

export class MysteryCaseError extends Error {
    constructor(code, message) {
        super(`[${code}] ${message}`);
        this.name = 'MysteryCaseError';
        this.code = code;
    }
}

const sortedStrings = (xs) => [...new Set(xs.map(String))].sort();
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The case's logic from its export (`<case>/visits.json`), normalised: `{goal, questions: [{id, ways: [{papers,
 * requires}]}]}`, every list sorted, questions in id order.
 * @param {object} visits - the parsed export
 */
export function caseLogicOf(visits) {
    const R = MYSTERY_CASE_REFUSALS;
    if (!isObject(visits)) throw new MysteryCaseError(R.BAD_EXPORT, 'the case export is not an object');
    const goal = visits.goal?.question;
    if (typeof goal !== 'string' || !goal) throw new MysteryCaseError(R.BAD_EXPORT, 'the case export names no goal question');
    const wayOf = (w) => ({ papers: sortedStrings(w?.papers ?? []), requires: sortedStrings(w?.requires ?? []) });
    let questions;
    if (Array.isArray(visits.questions)) {
        questions = visits.questions.map((q) => ({ id: String(q.id), ways: (q.ways ?? []).map(wayOf) }));
    } else if (Array.isArray(visits.goal.papers)) {
        // The earlier flat form: alternative paper sets for the goal alone.
        questions = [{ id: goal, ways: visits.goal.papers.map((papers) => wayOf({ papers, requires: [] })) }];
    } else {
        throw new MysteryCaseError(R.BAD_EXPORT, 'the case export has neither `questions` nor `goal.papers`');
    }
    questions.sort((a, b) => a.id.localeCompare(b.id));
    return { goal, questions };
}

/**
 * The graph's declared questions with their logic, in the graph's `mystery.questions` order:
 * `[{id, name, goal, ways: [{boons: [boonId…], requires: [questionId…]}]}]`.
 * @param {object} graph - an action graph with a `mystery` block that declares `questions` and `goal`
 * @param {{goal: string, questions: Array}} logic - `caseLogicOf(…)`
 */
export function questionsOf(graph, logic) {
    const R = MYSTERY_CASE_REFUSALS;
    const m = graph.mystery;
    if (!logic) throw new MysteryCaseError(R.NO_LOGIC, `graph '${graph.graph_id}' links mystery case '${m.case}' but no case logic was given`);
    if (logic.goal !== m.goal) {
        throw new MysteryCaseError(R.OTHER_GOAL, `the graph's goal question '${m.goal}' is not the case's ('${logic.goal}')`);
    }
    const declared = m.questions;
    const boonOfPaper = new Map(Object.entries(m.papers).map(([boon, paper]) => [paper, boon]));
    const byId = new Map(logic.questions.map((q) => [q.id, q]));
    for (const q of logic.questions) {
        if (!Object.hasOwn(declared, q.id)) {
            throw new MysteryCaseError(R.UNDECLARED_QUESTION, `the case's question '${q.id}' is not declared in mystery.questions`);
        }
    }
    const out = Object.entries(declared).map(([id, def]) => {
        const q = byId.get(id);
        if (!q || q.ways.length === 0) throw new MysteryCaseError(R.NO_WAYS, `question '${id}' has no way to its answer in the case's logic`);
        const ways = q.ways.map((w) => {
            const boons = w.papers.map((paper) => {
                if (!boonOfPaper.has(paper)) {
                    throw new MysteryCaseError(R.UNMAPPED_PAPER, `question '${id}' needs paper '${paper}', which no boon of mystery.papers gives`);
                }
                return boonOfPaper.get(paper);
            });
            for (const r of w.requires) {
                if (!Object.hasOwn(declared, r) || r === id) {
                    throw new MysteryCaseError(R.UNKNOWN_REQUIRES, `question '${id}' requires '${r}', which is not another declared question`);
                }
            }
            return { boons, requires: [...w.requires] };
        });
        return { id, name: def.name, goal: id === m.goal, ways };
    });
    // Every question must be solvable: some way of it whose required questions are all solvable (a least fixpoint).
    const solvable = new Set();
    for (let grew = true; grew;) {
        grew = false;
        for (const q of out) {
            if (!solvable.has(q.id) && q.ways.some((w) => w.requires.every((r) => solvable.has(r)))) { solvable.add(q.id); grew = true; }
        }
    }
    const stuck = out.filter((q) => !solvable.has(q.id)).map((q) => q.id);
    if (stuck.length) {
        throw new MysteryCaseError(R.REQUIRES_LOOP, `question${stuck.length === 1 ? '' : 's'} ${stuck.map((q) => `'${q}'`).join(', ')} `
            + 'can never be solved: every way requires a question that waits on it');
    }
    return out;
}

/**
 * The ids of the questions some other question's way `requires` — each gets a "Solved: <question>" event (AN-MYST-3).
 * @param {Array<{ways: Array<{requires: string[]}>}>} questions - `questionsOf(…)` or a model's `questions`
 */
export function solvedRequiredOf(questions) {
    return new Set((questions ?? []).flatMap((q) => q.ways.flatMap((w) => w.requires)));
}

/**
 * AN-REC-1: the case's TYPED PRESENT from its export: `{day, clock: [<time id>…], visits: [<visit id>…]}`, or null
 * when the export has none (no `clock`: the case plays without a typed present, "The present, typed" in the game's
 * case-format.md).
 * @param {object} visits - the parsed export
 */
export function presentOf(visits) {
    if (!isObject(visits) || !Array.isArray(visits.clock)) return null;
    return {
        day: visits.day,
        clock: visits.clock.map((t) => String(isObject(t) ? t.id : t)),
        visits: (visits.visits ?? []).map((v) => String(v?.id)),
    };
}

/**
 * AN-REC-1: hold a graph whose `mystery.present` is true to its case's typed present (`presentOf`). Throws a
 * `MysteryCaseError` by name when they do not fit; returns the day (units) the runtime takes for a whole `at`.
 *   - the export has a typed present (its `clock`), of `day + 1` times (unit u runs from `clock[u]` to `clock[u + 1]`);
 *   - the graph's day is the case's: `loop.mana` equals the export's `day` (the graph's unit is the case's unit, and
 *     both start the day at unit 0, so an act step's `start` IS the page's `at`);
 *   - the node ids are the visit ids, plus the start node (never performed): a step's node IS the page's visit.
 * The graph's `clock.start` (an "HH:MM" for AN's display) cannot be compared with `clock[0]`: the export gives a
 * time id and its prose label, no hour. A typed world's pin compares them by hand.
 * @param {object} graph
 * @param {{day: number, clock: string[], visits: string[]}|null} present
 */
export function checkTypedPresent(graph, present) {
    const R = MYSTERY_CASE_REFUSALS;
    const where = `graph '${graph.graph_id}' (case '${graph.mystery?.case}')`;
    if (!present) throw new MysteryCaseError(R.NOT_TYPED, `${where} says mystery.present, but the case export has no typed present (no \`clock\`)`);
    if (!Number.isInteger(present.day) || present.day < 1 || present.clock.length !== present.day + 1) {
        throw new MysteryCaseError(R.DAY_MISMATCH, `${where}: the export's clock has ${present.clock.length} times for a day of ${present.day} units (want day + 1)`);
    }
    if (graph.loop?.mana !== present.day) {
        throw new MysteryCaseError(R.DAY_MISMATCH, `${where}: loop.mana ${graph.loop?.mana} is not the case's day (${present.day} units)`);
    }
    const nodes = Object.keys(graph.nodes ?? {}).filter((id) => id !== graph.start).sort();
    const visits = [...present.visits].sort();
    if (nodes.length !== visits.length || nodes.some((id, i) => id !== visits[i])) {
        const missing = visits.filter((v) => !nodes.includes(v));
        const extra = nodes.filter((n) => !visits.includes(n));
        throw new MysteryCaseError(R.VISIT_NODE_MISMATCH, `${where}: the node ids (but the start) are not the case's visit ids`
            + `${missing.length ? `; no node for ${missing.join(', ')}` : ''}${extra.length ? `; no visit for ${extra.join(', ')}` : ''}`);
    }
    return present.day;
}

/**
 * AN-HOURS-1: what the case's box keeps back until a paper is held, from its export, or null when the export has no
 * `box` (every case but one whose `delivery.box` is "learnt": its box says everything, as before). The game's
 * case-format.md § visits.json: `box: "learnt"`; on a window with a `fact`, `told_in` (the paper that fact is told in;
 * null: the main story, known from the start); on a visit with `after_from`, `after_told_in` (the same for its
 * `after`). A window with no `told_in` is told nowhere (its label says the hour) and shows.
 * @param {object} visits - the parsed export
 * @returns {{kind: string, told: Object<string, {window?: string|null, after?: string|null}>}|null} by visit id, a key
 *   only where the export has the field
 */
export function boxOf(visits) {
    if (!isObject(visits) || visits.box === undefined) return null;
    const told = {};
    for (const v of visits.visits ?? []) {
        const row = {};
        if (isObject(v?.window) && Object.hasOwn(v.window, 'told_in')) row.window = v.window.told_in ?? null;
        if (Object.hasOwn(v ?? {}, 'after_told_in')) row.after = v.after_told_in ?? null;
        if (Object.keys(row).length) told[String(v.id)] = row;
    }
    return { kind: String(visits.box), told };
}

/**
 * AN-HOURS-1: a learnt box in the graph's terms, for `action_nodes[p].mystery.box`: `{kind, told: {<node id>:
 * {window?: <boon id>|null, after?: <boon id>|null}}}`, the papers mapped to the boons that give them
 * (`mystery.papers`, inverted). Refused by name: a box of another kind, a paper no boon gives, a visit that is not a
 * node. Null for no box. The node ids are the visit ids (a typed present, `checkTypedPresent`).
 * @param {object} graph
 * @param {ReturnType<typeof boxOf>} box
 */
export function toldBoonsOf(graph, box) {
    const R = MYSTERY_CASE_REFUSALS;
    if (!box) return null;
    const where = `graph '${graph.graph_id}' (case '${graph.mystery?.case}')`;
    if (box.kind !== 'learnt') throw new MysteryCaseError(R.BOX_UNKNOWN_KIND, `${where}: the export's box '${box.kind}' is not one this host knows ("learnt")`);
    const boonOfPaper = new Map(Object.entries(graph.mystery?.papers ?? {}).map(([boon, paper]) => [paper, boon]));
    const boon = (visit, paper) => {
        if (paper === null) return null;
        if (!boonOfPaper.has(paper)) {
            throw new MysteryCaseError(R.BOX_UNMAPPED_PAPER, `${where}: visit '${visit}' is told in paper '${paper}', which no boon of mystery.papers gives`);
        }
        return boonOfPaper.get(paper);
    };
    const told = {};
    for (const [visit, row] of Object.entries(box.told)) {
        if (!Object.hasOwn(graph.nodes ?? {}, visit) || visit === graph.start) {
            throw new MysteryCaseError(R.BOX_UNKNOWN_VISIT, `${where}: the export's box tells visit '${visit}', which is not a node`);
        }
        told[visit] = Object.fromEntries(Object.entries(row).map(([k, paper]) => [k, boon(visit, paper)]));
    }
    return { kind: box.kind, told };
}
