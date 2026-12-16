/**
 * actionNodes/fixtures/mysteryQuestionCases — **TEST CASES FOR A MYSTERY'S OTHER QUESTIONS** (AN-MYST-3).
 *
 * ⚖ the maintainer 2026-11-28 (the pool decision, "Real item + hidden marker"): a question other than the goal is a real
 * check holding a pool item, and a question another one `requires` gets an automatic `Solved: <question>` event. No
 * committed visits case has a second question yet (mystery-template-forms, 2026-11-28: only same-monday, one
 * question), so these fixtures build on The Same Monday's graph and its pinned export. Every name added here is
 * GENERIC (no story text), and nothing here is a preset: the vitests and the in-app rows compile them in place.
 *
 *   - `threeQuestionCase(sameMonday)`: a SYNTHETIC case over The Same Monday's papers — QA needs one paper, QB
 *     another and QA, the goal QG a third and QB. Pure logic: the page is never asked about it.
 *   - `pageQuestionCase(sameMonday, visits)`: the REAL case question (the export's goal, with its own ways) declared
 *     as a NON-goal question, and a fixture goal that requires it. The real page solves the first; the fixture goal is
 *     a question the case does not have, so the page answers it `failed` ("no question … in this case") — the host's
 *     one honest way to force a page failure (mystery-template-forms; mpa-2's acceptable form (a)).
 *   - `failingGoalCase(sameMonday, visits)`: only a fixture goal that needs nothing: asked at once, failed at once.
 */

/** The fixture goal's id and location name: a question no mystery case has. */
export const FIXTURE_GOAL_ID = 'q.fixture-goal';
export const FIXTURE_GOAL_NAME = 'The fixture goal question';
/** The filler boon the fixtures add (one more check needs an item). */
const FILLER = Object.freeze({ id: 'fixture-note', name: 'A loose note' });

const withFiller = (graph) => ({ ...graph, boons: { ...graph.boons, [FILLER.id]: { name: FILLER.name, count: 1 } }, filler: FILLER.id });
const paperIdsOf = (graph) => Object.values(graph.mystery.papers);

/** @returns {{graph: object, visits: object}} `visits` in the export's shape, for `caseLogicOf`. */
export function threeQuestionCase(sameMonday) {
    const [p1, p2, p3] = paperIdsOf(sameMonday);
    const graph = {
        ...withFiller(sameMonday),
        graph_id: 'fixture-three-questions',
        mystery: {
            ...sameMonday.mystery,
            questions: { 'q.a': { name: 'Question A' }, 'q.b': { name: 'Question B' }, 'q.g': { name: 'Question G' } },
            goal: 'q.g',
        },
    };
    const visits = {
        goal: { question: 'q.g' },
        questions: [
            { id: 'q.a', ways: [{ papers: [p1], requires: [] }] },
            { id: 'q.b', ways: [{ papers: [p2], requires: ['q.a'] }] },
            { id: 'q.g', ways: [{ papers: [p3], requires: ['q.b'] }] },
        ],
    };
    return { graph, visits };
}

/** @param {object} visits - the case's real export (`<case>/visits.json`) */
export function pageQuestionCase(sameMonday, visits) {
    const real = visits.goal.question;
    const graph = {
        ...withFiller(sameMonday),
        graph_id: 'fixture-page-question',
        mystery: {
            ...sameMonday.mystery,
            questions: { [real]: { ...sameMonday.mystery.questions[real] }, [FIXTURE_GOAL_ID]: { name: FIXTURE_GOAL_NAME } },
            goal: FIXTURE_GOAL_ID,
        },
    };
    const realQuestion = visits.questions.find((q) => q.id === real);
    return {
        graph,
        visits: {
            goal: { question: FIXTURE_GOAL_ID },
            questions: [realQuestion, { id: FIXTURE_GOAL_ID, ways: [{ papers: [], requires: [real] }] }],
        },
    };
}

/** The Same Monday's link, its one question replaced by the fixture goal (story and version stay the case's). */
export function failingGoalCase(sameMonday) {
    const graph = {
        ...sameMonday,
        graph_id: 'fixture-failing-goal',
        mystery: { ...sameMonday.mystery, questions: { [FIXTURE_GOAL_ID]: { name: FIXTURE_GOAL_NAME } }, goal: FIXTURE_GOAL_ID },
    };
    return { graph, visits: { goal: { question: FIXTURE_GOAL_ID }, questions: [{ id: FIXTURE_GOAL_ID, ways: [{ papers: [], requires: [] }] }] } };
}
