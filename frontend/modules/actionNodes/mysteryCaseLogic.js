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
