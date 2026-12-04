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
