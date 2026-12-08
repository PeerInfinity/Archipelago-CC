/**
 * actionNodes/fixtures/typedGraphOfExport — **A TYPED GRAPH FROM A CASE EXPORT, FOR TESTS** (AN-REGIONS-1).
 *
 * The hosted mystery worlds are hand-typed graphs (`graphs/*.json`) that the compiler HOLDS to their export
 * (`mysteryCaseLogic.js`: `checkTypedPresent`, `checkCaseLinks`, `checkCaseTravel`). This helper writes such a graph
 * from an export by the same conventions, so a test can compile and play a case that has no world yet (AN-REGIONS-1
 * step 1: "a check that Last Tide can be won"; hosting it is AN-REGIONS-2). It names no case.
 *
 *   - the start node `opts.start` ("the day begins"), then one `check` node per visit, ids = the visit ids, in order;
 *   - a visit's `cost` → `time`, `window {from, to}` → `{from, until: to - 1}` (the game: it may BEGIN at u when
 *     from ≤ u < to, whole units), `needs.read` → a stat minimum per paper, `needs.solved` → `requires.solved`;
 *   - `after` / `shuts` from `visitLinksOf` (effects mapped the compiler's way); a region from `caseTravelOf`;
 *   - one boon per paper (`count` 1, the paper's stat, no time), and a filler for the checks they do not fill;
 *   - `mystery`: the export's story, version, case path (`opts.casePath`), questions (named by id), goal, papers;
 *     `present: true`; the loop's pool = the export's `day`; a display `clock` (`opts.clock`: the export names no hour).
 *
 * Test-only: no runtime or compiler code imports it.
 */
import { caseTravelOf, visitLinksOf } from '../mysteryCaseLogic.js';

export function typedGraphOfExport(exp, { casePath, start = 'day', provenance, clock = { start: '00:00', minutesPerUnit: 60 } }) {
    const links = visitLinksOf(exp, start);
    const travel = caseTravelOf(exp);
    const papers = [...new Set(exp.visits.map((v) => v.paper?.id).filter(Boolean))];
    const statOf = (paper) => `paper-${paper}`;
    const nodes = { [start]: { name: 'The day begins', kind: 'start', time: 0, limit: 1 } };
    for (const v of exp.visits) {
        const node = { name: `${v.label} (${v.id})`, kind: 'check', time: v.cost, limit: 1, after: links[v.id].after };
        if (v.window) node.window = { from: v.window.from ?? 0, until: (v.window.to ?? exp.day) - 1 };
        const read = v.needs?.read ?? [];
        if (read.length || (v.needs?.solved ?? []).length) {
            node.requires = {};
            if (read.length) node.requires.stats = Object.fromEntries(read.map((p) => [statOf(p), 1]));
            if ((v.needs?.solved ?? []).length) node.requires.solved = [...v.needs.solved];
        }
        if (links[v.id].shuts.length) node.shuts = links[v.id].shuts;
        if (travel?.nodeRegions[v.id]) node.region = travel.nodeRegions[v.id];
        nodes[v.id] = node;
    }
    const boons = Object.fromEntries(papers.map((p) => [`boon-${p}`, { name: `Paper: ${p}`, count: 1, gives: { stats: { [statOf(p)]: 1 }, mana: 0 } }]));
    const questions = Object.fromEntries(exp.questions.map((q) => [q.id, { name: `Question ${q.id}` }]));
    const checks = exp.visits.length + exp.questions.length - 1;
    if (papers.length < checks) boons.filler = { name: 'A loose note', count: 1, gives: { mana: 0 } };
    return {
        kind: 'action-graph', schema_version: 1, graph_id: `typed-${exp.story}`, name: `Typed: ${exp.story}`,
        provenance,
        mystery: {
            story: exp.story, version: exp.version, case: casePath, present: true,
            questions, goal: exp.goal.question, papers: Object.fromEntries(papers.map((p) => [`boon-${p}`, p])),
        },
        clock: { ...clock },
        loop: { mana: exp.day },
        stats: Object.fromEntries(papers.map((p) => [statOf(p), { name: `Read ${p}` }])),
        resources: {},
        ...(travel ? { regions: travel.regions, travel: travel.travel } : {}),
        boons,
        ...(boons.filler ? { filler: 'filler' } : {}),
        start,
        nodes,
    };
}
