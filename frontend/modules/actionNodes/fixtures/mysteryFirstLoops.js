/**
 * AN-REC-6: the first loop the mystery page should give each visit and each observation, derived apart from the page
 * from the host's record and the case's own data. The typed rows (actionNodesMysteryTests.js `typedRecordByPage`)
 * compare it with the page's `__loops.visit(id)` and `__loops.observations()`.
 *
 * The rule is the game's (mystery-clue-game `ui/world.js` at 8b2a027, l.295 and 380–440; confirmed by the game's
 * planner, quoted in the AN-REC-6 as-built):
 * - a visit: the first loop in the record that holds it; not in the record, the loop of the first host state whose
 *   papers held its paper (finding 188: "without one, the loop its paper came in"); neither: null.
 * - an entry of the present (`f.present: {visit, at}`, made by the game's engine/present.js `presentEntries`): the first
 *   loop whose record has that visit begun at that unit; never: null.
 * - any other fact `f`: its reference is `given_at`, else (unless `basis` is 'inferable') `para`; a reference into a visit's
 *   file takes that visit's loop; any other reference, or none, is loop 1.
 * - `{doubted: f}`: as the fact (the loop the statement was heard in; the maintainer, finding 185).
 * - `{solved: q}`: the loop the page solved q in (`solvedLoops`, the caller's to measure).
 * - `{any: [...]}`: the earliest non-null; `{reasoned, premises, of}`: the latest of all, null if any is null (or none).
 * - an observation: the latest of its `from`, null if any is null or `from` is empty.
 *
 * Every value carries `why`, the place its loop came from, for a failed condition to name.
 * Beside them, `observationVisits` (AN-SKIPOBS-1): what each observation's sources rest on, for `exemptObservations`.
 */

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** A value that may be any loop from `min` to `loop` (a bracket); `min` is dropped when the two are one loop. */
const span = (min, loop, rest) => {
    const { min: _drop, ...out } = { ...rest, loop };
    return min != null && min < loop ? { ...out, min } : out;
};
const low = (v) => v.min ?? v.loop;

/** The story a reference points into: a bare number (or digits) is the main story's, "<story>:<n>" a file's. */
function refStory(x) {
    if (x == null || x === '') return null;
    if (typeof x === 'number') return Number.isFinite(x) ? 'main' : null;
    if (typeof x === 'object' && x.story) return x.story;
    const s = String(x);
    if (/^-?\d+$/.test(s)) return 'main';
    const m = /^([A-Za-z0-9_-]+):(\d+)$/.exec(s);
    return m ? m[1] : null;
}
const givenAt = (f) => f.given_at ?? ((f.basis ?? 'stated') === 'inferable' ? null : f.para);

/**
 * `{visits: Map(id → {loop, why}), facts: (id) → {loop, why}, observations: Map(id → {loop, why}),
 *  observationVisits: Map(id → per `from` entry, [visit id] or null)}`.
 * - `record`: the host's `[{loop, actions: [{visit, at} | {move, at}]}]` (a move is skipped: it is no visit).
 * - `paperLoops`: Map(visit id → the loop of the first host state whose papers held it), for visits the record lacks.
 * - `solvedLoops`: Map(question id → the loop the page solved it in, or `{from, to, how?}` when only a bracket is known,
 *   or `{from, to, pending: true}` for a question asked in `from` whose questionSolved had not come by `to`: the page
 *   may have judged it already (its answer still on its way) or not, so null is allowed too (`maybeNull`).
 * - `caseFiles`: world/case.json `files` (a file with `visit` is a visit); `facts`: world/facts.json `facts`;
 *   `observations`: world/observations.json `observations`; `presentFacts`: the case's entries of the present
 *   (`presentEntries(header, facts).facts`), which the page adds to its facts.
 */
export function expectedFirstLoops({ record = [], paperLoops = new Map(), solvedLoops = new Map(), caseFiles = [], facts = [], presentFacts = [], observations = [] }) {
    const visitIds = new Set(caseFiles.filter((f) => f.visit).map((f) => f.id));
    const recordFirst = new Map();
    const heldAt = new Map();
    for (const r of [...record].sort((a, b) => a.loop - b.loop)) {
        for (const a of r.actions ?? []) {
            if (a.visit === undefined) continue; // AN-EXITS-1: a move (`{move, at}`) is no visit
            if (!recordFirst.has(a.visit)) recordFirst.set(a.visit, r.loop);
            if (!heldAt.has(`${a.visit}@${a.at}`)) heldAt.set(`${a.visit}@${a.at}`, r.loop);
        }
    }
    const visitOf = (id) => {
        if (recordFirst.has(id)) return { loop: recordFirst.get(id), why: `${id} first made L${recordFirst.get(id)}` };
        if (paperLoops.has(id)) return span(1, paperLoops.get(id), { why: `${id} not made; its paper first held L${paperLoops.get(id)}`, byPaper: true });
        return { loop: null, why: `${id} never made, its paper not held` };
    };
    const visits = new Map([...visitIds].map((id) => [id, visitOf(id)]));
    const factById = new Map([...facts, ...presentFacts].map((f) => [f.id, f]));
    const factLoop = (id) => {
        const f = factById.get(id);
        if (!f) return { loop: null, why: `${id}: no such fact` };
        if (f.present) {
            const l = heldAt.get(`${f.present.visit}@${f.present.at}`);
            return l != null ? { loop: l, why: `${id}: ${f.present.visit} begun at ${f.present.at} first in L${l}` }
                : { loop: null, why: `${id}: ${f.present.visit} never begun at ${f.present.at}` };
        }
        const story = refStory(givenAt(f));
        if (story && visitIds.has(story)) { const v = visits.get(story); return { ...v, why: `${id} in ${story}, ${v.why.replace(`${story} `, '')}` }; }
        return { loop: 1, why: `${id} in ${story === 'main' ? 'the story' : story ?? 'no paragraph'}, loop 1` };
    };
    // The latest of several: the loop the last of them came in (a bracket's ends taken end by end).
    const latest = (vs, label) => {
        if (!vs.length || vs.some((v) => v.loop == null)) {
            return { loop: null, why: `${label}: ${vs.length ? vs.filter((v) => v.loop == null).map((v) => v.why).join('; ') : 'nothing to rest on'}` };
        }
        const top = vs.reduce((m, v) => (v.loop > m.loop || (v.loop === m.loop && low(v) > low(m)) ? v : m));
        return span(Math.max(...vs.map(low)), top.loop, vs.some((v) => v.maybeNull) ? { ...top, maybeNull: true } : top);
    };
    const sourceLoop = (e) => {
        if (typeof e === 'string') return factLoop(e);
        if (e?.any) {
            const got = list(e.any).map(factLoop).filter((v) => v.loop != null).sort((a, b) => a.loop - b.loop);
            return got[0] ? span(Math.min(...got.map(low)), got[0].loop, { ...got[0], why: `any of ${list(e.any).join(', ')}: ${got[0].why}` })
                : { loop: null, why: `none of ${list(e.any).join(', ')} placed` };
        }
        if (e?.solved) {
            const l = solvedLoops.get(e.solved);
            if (l == null) return { loop: null, why: `${e.solved} not solved` };
            if (typeof l === 'number') return { loop: l, why: `${e.solved} solved L${l}` };
            if (l.pending) return span(l.from, l.to, { why: `${e.solved} asked L${l.from}, no questionSolved yet by L${l.to}`, maybeNull: true });
            return span(l.from, l.to, { why: `${e.solved} solved in L${l.from}..L${l.to}${l.how ? ` (${l.how})` : ''}` });
        }
        if (e?.doubted) { const v = factLoop(e.doubted); return { ...v, why: `doubted ${v.why}` }; }
        if (e?.reasoned) return latest([...list(e.premises).map(sourceLoop), ...list(e.of).map(factLoop)], 'reasoned');
        return { loop: null, why: `a source of no known kind (${JSON.stringify(e)})` };
    };
    const observationsOut = new Map(observations.map((o) => [o.id, latest(list(o.from).map(sourceLoop), o.id)]));
    // AN-SKIPOBS-1: the visits each observation rests on, by the same resolution as its loop: per `from` entry, the
    // visits its source resolves to (a present entry's `present.visit`; a fact in a visit's file, that visit; `{any}`,
    // `{doubted}`, `{reasoned}` every part's), or null when some part rests on no visit (the story, a `{solved}`).
    const factVisit = (id) => {
        const f = factById.get(id);
        if (!f) return null;
        if (f.present) return visitIds.has(f.present.visit) ? f.present.visit : null;
        const story = refStory(givenAt(f));
        return story && visitIds.has(story) ? story : null;
    };
    const allOf = (parts) => (parts.length && parts.every((v) => v != null) ? parts.flat() : null);
    const sourceVisits = (e) => {
        if (typeof e === 'string') return allOf([factVisit(e)]);
        if (e?.any) return allOf(list(e.any).map(factVisit));
        if (e?.doubted) return allOf([factVisit(e.doubted)]);
        if (e?.reasoned) return allOf([...list(e.premises).map(sourceVisits), ...list(e.of).map(factVisit)]);
        return null;
    };
    const observationVisits = new Map(observations.map((o) => [o.id, list(o.from).map(sourceVisits)]));
    return { visits, facts: factLoop, observations: observationsOut, observationVisits };
}

/**
 * A state the page would drop as another story's: the page's bridge takes a `mystery:state` only when its `story` is
 * unset or its own (mystery-clue-game `ui/bridge.js`, the `eventName === 'mystery:state'` branch). AN-NOONBELL-1: a row
 * that listens from before it frames its page can collect the previous case's states (Before the Poll's loop 3 held
 * `yard`, an id The Noon Bell shares).
 */
const isForeign = (s, story) => story != null && s?.story != null && s.story !== story;
/** The states of `states` the page of `story` would drop (see `isForeign`), for a log line. */
export function foreignStates(states, story) {
    return (states ?? []).filter((s) => isForeign(s, story));
}

/**
 * Map(visit id → the loop of the first state, in the order sent, whose `papers` held it). With `story`, a state of
 * another story is skipped, as the page skips it.
 */
export function paperLoopsOf(states, visitIds, { story = null } = {}) {
    const out = new Map();
    for (const s of states ?? []) {
        if (isForeign(s, story)) continue;
        for (const id of s?.papers ?? []) if (visitIds.has(id) && !out.has(id) && Number.isInteger(s.loop)) out.set(id, s.loop);
    }
    return out;
}

/**
 * AN-FIRSTLOOPS-RACE-1: the expected first loops from what the HOST holds now: its record, the `mystery:state`s it has
 * sent so far (`states`, in order) and the questions' `solvedLoops`. Never anything read off the page. The typed rows
 * call it again on every poll: a state (a paper) or a questionSolved that reaches the host after a one-shot reading
 * moves the page on, and only an expected rebuilt from the same stream moves with it. A paper the host never sent
 * stays out of it, so a page that shows one still fails.
 * `caseData`: `{caseFiles, facts, presentFacts, observations}` (see `expectedFirstLoops`).
 */
export function firstLoopsFromBus({ caseData = {}, record = [], states = [], story = null, solvedLoops = new Map() }) {
    const visitIds = new Set((caseData.caseFiles ?? []).filter((f) => f.visit).map((f) => f.id));
    return expectedFirstLoops({ ...caseData, record, paperLoops: paperLoopsOf(states, visitIds, { story }), solvedLoops });
}

/**
 * The mismatches of the page's answers against the expected: `[text]`, each naming the id, the loop wanted, the
 * page's and where the wanted one came from (`o.empty: want 4 (f.box_empty in foyer, first made L4), page 1`).
 * A bracket (`min`..`loop`) accepts any loop in it: a visit resting on a paper held without its visit (`byPaper`,
 * timing-dependent on the page's side, game finding 188: 1..the loop the paper came in), or a `{solved}` source given
 * as `{from, to}`.
 */
export function firstLoopMismatches(expected, page) {
    const out = [];
    const cmp = (kind, id, want, got) => {
        const ok = (want.maybeNull && got === null)
            || (want.min != null ? (Number.isInteger(got) && got >= want.min && got <= want.loop) : got === want.loop);
        const wanted = `${want.maybeNull ? 'null or ' : ''}${want.min != null ? `${want.min}..${want.loop}` : want.loop}`;
        if (!ok) out.push(`${kind} ${id}: want ${wanted} (${want.why}), page ${got === undefined ? 'none' : got}`);
    };
    for (const [id, want] of expected.visits) cmp('visit', id, want, page.visit(id));
    for (const [id, want] of expected.observations) cmp('observation', id, want, page.observations[id]);
    return out;
}

/**
 * AN-ROLES-1 (⚖ the maintainer 2026-12-10, "Roles everywhere"): the host speaks the case's EXPORT ids (the game's
 * `engine/export-ids.js`; the page turns them back at its bridge), so the expected is built in them. The rule stays the
 * game's, over the case's own files read at test time (case.json, facts.json, observations.json and the present
 * entries; mpa-4's ruling (A): the export's `observations` block cannot stand in for it, a present entry needs its unit
 * and `{any}` its earliest), each id taken out through the case's export forms:
 * - `X`: `makeExport(entities, exportIds)`; `hostPresent`: the game's, which takes the present entries out.
 * - a visit file and a story reference `<file>:<n>` by `papers`; a fact by `facts` (a present entry's as hostPresent
 *   gives it); an observation by `observations`; a `{solved}` question by `questions`.
 * With no export forms (`X` null) everything stays as it is.
 * Returns `caseData` for `expectedFirstLoops` / `firstLoopsFromBus`.
 */
export function caseDataForHost({ caseFiles = [], facts = [], presentFacts = [], observations = [] }, X, hostPresent) {
    if (!X) return { caseFiles, facts, presentFacts, observations };
    const P = (id) => X.out('papers', id);
    const hosted = hostPresent({ facts: presentFacts, accounts: [] }, X).facts;
    const presentId = new Map(presentFacts.map((f, i) => [f.id, hosted[i].id]));
    const F = (id) => presentId.get(id) ?? X.out('facts', id);
    const ref = (x) => {
        if (typeof x !== 'string') return x;
        const m = /^([A-Za-z0-9_-]+):(\d+)$/.exec(x);
        return m ? `${P(m[1])}:${m[2]}` : x;
    };
    const fact = (f) => ({ ...f, id: F(f.id), ...('para' in f ? { para: ref(f.para) } : {}), ...('given_at' in f ? { given_at: ref(f.given_at) } : {}) });
    const source = (e) => {
        if (typeof e === 'string') return F(e);
        if (e?.any) return { ...e, any: list(e.any).map(F) };
        if (e?.solved) return { ...e, solved: X.out('questions', e.solved) };
        if (e?.doubted) return { ...e, doubted: F(e.doubted) };
        if (e?.reasoned) return { ...e, premises: list(e.premises).map(source), of: list(e.of).map(F) };
        return e;
    };
    return {
        caseFiles: caseFiles.map((f) => ({ ...f, id: P(f.id) })),
        facts: facts.map(fact),
        presentFacts: hosted.map(fact),
        observations: observations.map((o) => ({ ...o, id: X.out('observations', o.id), from: list(o.from).map(source) })),
    };
}

/**
 * AN-ROLES-1: the page's `window.__loops` answers in the case's OWN ids (mystery-clue-game `ui/world.js` l.508: its
 * observations are `world/observations.json`'s, l.49, and the host's record is turned back at the bridge, l.200), so its
 * answers are taken into the host's ids here: `{visit(id), observations, record}` for `firstLoopMismatches` and the
 * record pin. `bridgeIds` is the game's (`recordOut`). With no export forms the page's answers stand as they are.
 */
export function pageForHost(loops, X, bridgeIds) {
    if (!loops) return null;
    const obs = loops.observations?.() ?? {};
    return {
        visit: (id) => loops.visit(X ? X.back('papers', id) : id),
        observations: X ? Object.fromEntries(Object.entries(obs).map(([id, l]) => [X.out('observations', id), l])) : obs,
        record: () => bridgeIds(X).recordOut(loops.record?.()),
    };
}
