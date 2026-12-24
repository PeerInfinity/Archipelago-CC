/**
 * actionNodes/mysteryCaseLogic — **THE MYSTERY CASE'S OWN LOGIC, IN WORLD TERMS** (AN-MYST-2).
 *
 * ⚖ the maintainer 2026-11-26 (Q1 "Page questions only", Q5 "Full: papers + requires"): in an ActionNodes world linked to a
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
 * ⚖ the maintainer 2026-11-28 (the pool decision, "Real item + hidden marker"; AN-MYST-3): a question other than the goal is a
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
    // AN-EFFECTS-1: the export's effects (`causes`, `needs.caused`, `shuts`) mapped to `after` / `shuts`
    // (`visitLinksOf`), and a graph held to that mapping (`checkCaseLinks`).
    EFFECT_UNKNOWN: 'mystery-effect-unknown',
    EFFECT_NEVER_CAUSED: 'mystery-effect-never-caused',
    EFFECT_CAUSER_LIMIT: 'mystery-effect-causer-limit',
    LINKS_AFTER_MISMATCH: 'mystery-effects-after-mismatch',
    LINKS_SHUTS_MISMATCH: 'mystery-effects-shuts-mismatch',
    // AN-EFFECTS-1 (⚖ planner, mpa-3's ask): what the export says that ActionNodes does not model is refused by name,
    // never compiled to logic that leaves it out. AN-REGIONS-1 / AN-EXITS-1 model findings 204/208's regions (`travel:
    // {start, exits: [{from, to, cost, label?}], regions: [{id, label}]}`, a visit's `region`); anything else is refused.
    TRAVEL_NOT_MODELLED: 'travel-not-modelled',
    // AN-REGIONS-1: a typed graph held to its export's regions (`checkCaseTravel`).
    TRAVEL_MISMATCH: 'mystery-travel-mismatch',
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
 * `after`). A window with no `told_in` is told nowhere (its label says the hour) and shows. AN-EFFECTS-1: a visit with
 * `needs.caused` and no `after_told_in` has `after: false` (never said). An export's `travel` beyond what is modelled is refused by name (`refuseUnmodelled`).
 * @param {object} visits - the parsed export
 * @returns {{kind: string, told: Object<string, {window?: string|null, after?: string|null|false}>}|null} by visit id, a key
 *   only where the export has the field
 */
export function boxOf(visits) {
    refuseUnmodelled(visits);
    if (!isObject(visits) || visits.box === undefined) return null;
    const told = {};
    for (const v of visits.visits ?? []) {
        const row = {};
        if (isObject(v?.window) && Object.hasOwn(v.window, 'told_in')) row.window = v.window.told_in ?? null;
        if (Object.hasOwn(v ?? {}, 'after_told_in')) row.after = v.after_told_in ?? null;
        // AN-EFFECTS-1: a need for an effect with no `after_told_in` is never said in a learnt box ("not now"): `false`
        // = told nowhere (case-format.md § Effects; `after_told_in` is the reason of `after` and of `needs.caused`).
        else if ((v?.needs?.caused ?? []).length) row.after = false;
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
        if (paper === null || paper === false) return paper;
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

const TRAVEL_KEYS = Object.freeze(['start', 'exits', 'regions']);
const REGION_KEYS = Object.freeze(['id', 'label']);
const EXIT_KEYS = Object.freeze(['from', 'to', 'cost', 'label']);

/**
 * AN-EFFECTS-1, narrowed by AN-REGIONS-1 and AN-EXITS-1: refuse by name (`TRAVEL_NOT_MODELLED`) an export that says
 * what ActionNodes does not model. Modelled (the game's docs/case-format.md § Regions, findings 204 and 208): `travel:
 * {start, exits: [{from, to, cost, label?}], regions: [{id, label}]}` and a visit's `region` naming one of those
 * regions. Refused: any other key in `travel` (the old `cost` / `between` among them), a region or an exit (a region's
 * `places`, should the export ever carry them); a visit `region` with no `travel`, or one `travel` does not list; a
 * `travel` without its start, exits or regions; an exit from or to a region `travel.regions` does not list. Every
 * reader of a case export the compiler takes calls it (`boxOf`, `visitLinksOf`, `caseTravelOf`).
 */
export function refuseUnmodelled(visits) {
    if (!isObject(visits)) return;
    const where = `the case export '${visits.case ?? visits.story}'`;
    const refuse = (what) => {
        throw new MysteryCaseError(MYSTERY_CASE_REFUSALS.TRAVEL_NOT_MODELLED, `${where} has ${what}: ActionNodes does not model it`);
    };
    const t = visits.travel;
    const regioned = (visits.visits ?? []).filter((v) => Object.hasOwn(v ?? {}, 'region'));
    if (t === undefined) {
        if (regioned.length) refuse(`a \`region\` on ${regioned.map((v) => v.id).join(', ')} and no \`travel\``);
        return;
    }
    if (!isObject(t)) refuse('a `travel` that is not an object');
    const extra = Object.keys(t).filter((k) => !TRAVEL_KEYS.includes(k));
    if (extra.length) refuse(`\`travel.${extra.join('`, `travel.')}\``);
    if (typeof t.start !== 'string' || !Array.isArray(t.exits) || !Array.isArray(t.regions)) refuse('a `travel` without its start, exits or regions');
    for (const r of t.regions) {
        const k = Object.keys(isObject(r) ? r : {}).filter((x) => !REGION_KEYS.includes(x));
        if (!isObject(r) || k.length) refuse(`a region with \`${k.join('`, `') || 'no fields'}\``);
    }
    for (const x of t.exits) {
        const k = Object.keys(isObject(x) ? x : {}).filter((f) => !EXIT_KEYS.includes(f));
        if (!isObject(x) || k.length) refuse(`an exit with \`${k.join('`, `') || 'no fields'}\``);
    }
    const ids = new Set(t.regions.map((r) => String(r.id)));
    if (!ids.has(String(t.start))) refuse(`a \`travel.start\` ('${t.start}') that \`travel.regions\` does not list`);
    const badExit = t.exits.find((x) => !ids.has(String(x.from)) || !ids.has(String(x.to)));
    if (badExit) refuse(`an exit ('${badExit.from}' → '${badExit.to}') that \`travel.regions\` does not list`);
    const unlisted = regioned.filter((v) => !ids.has(String(v.region)));
    if (unlisted.length) refuse(`a \`region\` that \`travel.regions\` does not list, on ${unlisted.map((v) => v.id).join(', ')}`);
    const homeless = (visits.visits ?? []).filter((v) => !Object.hasOwn(v ?? {}, 'region'));
    if (homeless.length) refuse(`a \`travel\` and no \`region\` on ${homeless.map((v) => v?.id).join(', ')}`);
}

/**
 * AN-REGIONS-1 / AN-EXITS-1 (⚖ the maintainer 2026-12-07, "General feature": the mystery export's `travel` maps onto the
 * graph's regions): the export's regions in the graph's terms, or null for an export without `travel`:
 * `{regions: {<id>: {name: <label>}}, travel: {start, exits: [{from, to, cost, label?}]}, nodeRegions: {<visit id>:
 * <region id>}}`, the exits in the export's ORDER (part of the path's tie chain). The node ids are the visit ids (a
 * typed present). A visit with no `region` maps to none (the validator then asks for one on its node: the graph
 * refuses it, `node-region-missing`).
 * @param {object} visits - the parsed export
 */
export function caseTravelOf(visits) {
    refuseUnmodelled(visits);
    if (!isObject(visits) || visits.travel === undefined) return null;
    const t = visits.travel;
    return {
        regions: Object.fromEntries(t.regions.map((r) => [String(r.id), { name: String(r.label ?? r.id) }])),
        travel: { start: String(t.start), exits: t.exits.map(exitOf) },
        nodeRegions: Object.fromEntries((visits.visits ?? []).filter((v) => v.region != null).map((v) => [String(v.id), String(v.region)])),
    };
}

/** An exit in one shape (ids as strings; `label` only when given), for `caseTravelOf` and `checkCaseTravel`. */
const exitOf = (x) => ({ from: String(x.from), to: String(x.to), cost: x.cost, ...(x.label !== undefined ? { label: x.label } : {}) });

/** One parent region and no way out of it: `regions` has one entry and `travel.exits` is an empty list. */
export function isOneParentRegion(graph) {
    return Object.keys(graph?.regions ?? {}).length === 1 && Array.isArray(graph.travel?.exits) && graph.travel.exits.length === 0;
}

/**
 * AN-REGIONS-1 / AN-EXITS-1: hold a typed graph to its export's regions (`caseTravelOf`, given as `travel`). Null with
 * a graph that declares no regions: nothing to hold. Refused by name (`TRAVEL_MISMATCH`), each naming the field: the
 * graph has regions the export does not (or the reverse), another region set or name, another start, other exits
 * (compared IN ORDER, costs and labels included: the order is part of the path's tie chain), or a node in another
 * region than its visit.
 * One exception (⚖ the maintainer 2026-12-23): an export without travel and a graph whose nodes are all in ONE parent
 * region with no exits. The region then only names the place; it adds no move and no price the case does not have.
 * @param {object} graph
 * @param {ReturnType<typeof caseTravelOf>} travel
 */
export function checkCaseTravel(graph, travel) {
    const R = MYSTERY_CASE_REFUSALS;
    const where = `graph '${graph.graph_id}' (case '${graph.mystery?.case}')`;
    const has = graph.regions !== undefined || graph.travel !== undefined;
    if (!travel && !has) return;
    if (!travel && isOneParentRegion(graph)) return;
    const bad = (field, mine, theirs) => {
        throw new MysteryCaseError(R.TRAVEL_MISMATCH, `${where}: ${field} is ${JSON.stringify(mine)}; the export's is ${JSON.stringify(theirs)}`);
    };
    if (!travel) bad('`regions`', graph.regions, null);
    if (!has) bad('`regions`', null, travel.regions);
    const names = (rs) => Object.fromEntries(Object.entries(rs ?? {}).map(([k, v]) => [k, v?.name]).sort(([a], [b]) => a.localeCompare(b)));
    if (JSON.stringify(names(graph.regions)) !== JSON.stringify(names(travel.regions))) bad('`regions`', names(graph.regions), names(travel.regions));
    if (graph.travel?.start !== travel.travel.start) bad('`travel.start`', graph.travel?.start, travel.travel.start);
    const mine = (graph.travel?.exits ?? []).map(exitOf);
    if (JSON.stringify(mine) !== JSON.stringify(travel.travel.exits)) bad('`travel.exits`', mine, travel.travel.exits);
    for (const [visit, region] of Object.entries(travel.nodeRegions)) {
        const node = graph.nodes?.[visit];
        if (!node) throw new MysteryCaseError(R.VISIT_NODE_MISMATCH, `${where}: no node for visit '${visit}'`);
        if (node.region !== region) bad(`node '${visit}' \`region\``, node.region, region);
    }
}

/** Does the export use effects or shuts at all (`effects`, or a visit's `causes`, `shuts` or `needs.caused`)? */
export function hasEffects(visits) {
    return isObject(visits) && ((visits.effects ?? []).length > 0 || (visits.visits ?? []).some((v) =>
        (v?.causes ?? []).length || (v?.shuts ?? []).length || (v?.needs?.caused ?? []).length));
}

/**
 * ⛓ THE MAPPING OF A VISIT'S ORDER (AN-EFFECTS-1; the convention typedWorldPins.js pinned, now code): for each visit
 * id, the node's `after` and `shuts`, from the export (the game's docs/case-format.md § Effects):
 *   - `needs.caused: [E…]`: each effect caused earlier this loop by ANY visit whose `causes` has it — AND over the
 *     effects, OR over each one's causers. ActionNodes' `after` is "some set cleared this loop", and a visit node has
 *     `limit` 1 (a visit is made at most once a loop), so cleared = made: E becomes the sets `[c]` for each causer c.
 *   - with the visit's own `after` (both must hold): the CROSS PRODUCT of its own sets with each effect's causer sets
 *     (an AND of ORs); members de-duplicated and sorted in a set, a set already listed dropped;
 *   - no own `after` and no `needs.caused`: `[[start]]`. ⚠ With `needs.caused` and no own `after` the start is NOT
 *     added: it would be logic-equal (the start is always cleared), but discovery reveals a node on the first clear of
 *     a member of one of its sets, so the node would show from the first moment instead of when a causer is first made.
 *   - `shuts`: the visit's own, as is (`[]` when none).
 * Refused by name: an effect `effects` does not name (`EFFECT_UNKNOWN`), a needed effect no visit causes
 * (`EFFECT_NEVER_CAUSED`), an export's `travel` beyond what is modelled (`TRAVEL_NOT_MODELLED`).
 * @param {object} visits - the parsed export
 * @param {string} start - the graph's start node id
 * @returns {Object<string, {after: string[][], shuts: string[]}>}
 */
export function visitLinksOf(visits, start) {
    const R = MYSTERY_CASE_REFUSALS;
    refuseUnmodelled(visits);
    if (!isObject(visits) || !Array.isArray(visits.visits)) throw new MysteryCaseError(R.BAD_EXPORT, 'the case export has no visits');
    const named = new Set((visits.effects ?? []).map((e) => String(e?.id)));
    const where = `the case export '${visits.case ?? visits.story}'`;
    const known = (visit, e, field) => {
        if (!named.has(e)) throw new MysteryCaseError(R.EFFECT_UNKNOWN, `${where}: visit '${visit}' ${field} '${e}', which \`effects\` does not name`);
        return e;
    };
    const causers = new Map();
    for (const v of visits.visits) {
        for (const e of v.causes ?? []) {
            known(v.id, e, 'causes');
            if (!causers.has(e)) causers.set(e, []);
            causers.get(e).push(String(v.id));
        }
    }
    const out = {};
    for (const v of visits.visits) {
        const own = (v.after ?? []).map((set) => set.map(String));
        let sets = own.length ? own : [[]];
        for (const e of v.needs?.caused ?? []) {
            known(v.id, e, 'needs caused');
            const cs = causers.get(e) ?? [];
            if (!cs.length) throw new MysteryCaseError(R.EFFECT_NEVER_CAUSED, `${where}: visit '${v.id}' needs '${e}' caused, and no visit causes it`);
            sets = sets.flatMap((set) => cs.map((c) => [...set, c]));
        }
        const seen = new Set();
        const after = [];
        for (const set of sets) {
            const norm = sortedStrings(set);
            const key = norm.join('\u0000');
            if (seen.has(key)) continue;
            seen.add(key);
            after.push(norm);
        }
        out[String(v.id)] = {
            after: after.length === 1 && after[0].length === 0 ? [[start]] : after,
            shuts: (v.shuts ?? []).map(String),
        };
    }
    return out;
}

/**
 * AN-EFFECTS-1: hold a typed graph to its export's effects (`visitLinksOf`, given as `links`; null = an export with
 * no effects or shuts: nothing to hold). Refused by name: a node whose `after` (`LINKS_AFTER_MISMATCH`) or `shuts`
 * (`LINKS_SHUTS_MISMATCH`) is not the mapping's, or a causer or shutter node whose `limit` is not 1
 * (`EFFECT_CAUSER_LIMIT`: then "cleared" would not be "made", and the mapping would not be exact).
 * @param {object} graph
 * @param {ReturnType<typeof visitLinksOf>|null} links
 * @param {object} [visits] - the export (for the causers); optional when `links` carries none
 */
export function checkCaseLinks(graph, links, visits = null) {
    const R = MYSTERY_CASE_REFUSALS;
    if (!links) return;
    const where = `graph '${graph.graph_id}' (case '${graph.mystery?.case}')`;
    const setsKey = (sets) => JSON.stringify((sets ?? []).map((s) => sortedStrings(s)).map((s) => s.join('\u0000')).sort());
    for (const [visit, want] of Object.entries(links)) {
        const node = graph.nodes?.[visit];
        if (!node) throw new MysteryCaseError(R.VISIT_NODE_MISMATCH, `${where}: no node for visit '${visit}'`);
        if (setsKey(node.after) !== setsKey(want.after)) {
            throw new MysteryCaseError(R.LINKS_AFTER_MISMATCH, `${where}: node '${visit}' has after ${JSON.stringify(node.after)}; the export's order is ${JSON.stringify(want.after)}`);
        }
        if (JSON.stringify(sortedStrings(node.shuts ?? [])) !== JSON.stringify(sortedStrings(want.shuts))) {
            throw new MysteryCaseError(R.LINKS_SHUTS_MISMATCH, `${where}: node '${visit}' shuts ${JSON.stringify(node.shuts ?? [])}; the export's visit shuts ${JSON.stringify(want.shuts)}`);
        }
    }
    const causing = new Set((visits?.visits ?? []).filter((v) => (v.causes ?? []).length).map((v) => String(v.id)));
    for (const [visit, want] of Object.entries(links)) if (want.shuts.length) causing.add(visit);
    for (const id of causing) {
        if (graph.nodes?.[id] && graph.nodes[id].limit !== 1) {
            throw new MysteryCaseError(R.EFFECT_CAUSER_LIMIT, `${where}: node '${id}' causes an effect or shuts a visit, and its limit is ${graph.nodes[id].limit}, not 1 (a visit is made once a loop)`);
        }
    }
}
