/**
 * seedlingDemo/solveAheadCore — **THE SOLVER SOLVES AHEAD ALONG THE BOT'S PLANNED ROUTE** (slice `seedling-solve-ahead`;
 * ⚖ the user 2026-11-30T02:26:21.441Z, item 5: "each time the playback bot calculates a path to its next destination,
 * the solver begins solving the full path from the player's current position to the destination"; ⚖ picks
 * 2026-12-01: "A: chain, use if exact", "Whole path", "JS and wasm together"; ⚖ option 2: the wasm check ignores
 * `rng.seed` in rooms where the model reads no gameplay draw).
 *
 * MODEL-FREE: nothing here imports the solver or the model (the panel's static closure may import it). The model-side
 * halves — how the NEXT room's request is predicted — are `solveAheadPredict.js`.
 *
 *   - `createSolveAhead({live, ahead, predict, ...})` — per runtime (the JS page, each wasm engine):
 *       · `service` — the SOLVE SERVICE the runtime is handed in place of `live`: every `start(request)` is first
 *         compared with the ahead plans in hand (`requestDiff`). EQUAL (field for field; `ignoreFor` may name paths the
 *         comparison skips — wasm's `staging.rng.seed` outside a gameplay-draw room) → the pre-solved answer is handed
 *         back SETTLED (no solve wait), and `onEvent({type: 'adopted'})`. Any difference → the ahead plan is DISCARDED
 *         and the live service solves, as it always did; `onEvent({type: 'mismatch', fields})` names every differing
 *         path. ⛔ A held retry (attempt.retry > 0) is never adopted.
 *       · `ahead` — a SECOND service (its own worker), so an ahead solve never cancels or delays the live one.
 *       · `setGoals(goals)` — the bot's route as goals in rooms, `goals[0]` the goal of the room the bot is in (its live
 *         solve). The chain takes the live solve of `goals[0]` (its request and plan), PREDICTS the next room's request
 *         (`predict(prev, plan, goal)`), solves it on `ahead`, and so on to the last goal — the whole path, no cap.
 *         A route that is a SUFFIX of the one in hand (the bot shrinks its plan as hops land) keeps the chain; any
 *         other route cancels it and starts again. A solve cut at its work limit is asked once more at the live held
 *         retry's larger limit (RETRY, below). A refusal stops the chain at that hop (that room solves live);
 *         a stopped chain starts again at the bot's next live solve (RESUME, in `start`).
 *       · `cancel(why)` — stop/reset/source change/new world/runtime swap.
 *   - RETRY (slice `seedling-ahead-retry`, ⚖ the maintainer 2026-12-16) — with a `retry` policy (`solveAheadRetry.js`: the
 *     live path's own), an ahead solve the live path would retry is retried here, once, on the same service. Solved → the
 *     chain goes on from that plan. Not solved → the chain stops as for any refusal, and the problem is REMEMBERED
 *     (`sameProblem`; in memory only): asked again, it is not retried. A cancelled or stopped retry is not remembered.
 *     The entry keeps its attempt-0 request: adoption, the re-ask and the next prediction compare against that. The
 *     entry's handle reads `settled` only once it is decided (no retry, or the retry answered), so a room waiting on it
 *     never sees the cut answer of a solve that is about to be retried. `heldRetry` on the handle is what the live path
 *     would hold after its own retry; it takes it over (`takeHeldRetry`) and so never sends a second one.
 *     A room asked after a failed retry answered but before the chain's next poll (`pollMs`) is still waiting on that solve:
 *     it takes the refusal, the one its own retry would reach on the same request. Once the chain has polled, the entry is
 *     refused and the room solves live from the start.
 *   - `gameplayDrawRoom(record)` — STRUCTURAL: does the room hold an entity whose model reads the gameplay draw stream
 *     (`rng.seed`)? Read off the record's entity types, never off a switch (fid-30's condition (a)).
 *
 * ⛔ Correctness never rests on a prediction: an adopted answer is the answer the live service would have given to
 * the very same request (the solve is deterministic in its request), and anything else is solved live.
 */

/** The event a runtime's ahead state publishes on the host bus (`flashPanel/index.js` registers it). */
export const SOLVE_AHEAD_EVENT = 'seedlingSolve:ahead';

/**
 * ⛓ fid-30 (a) — the entity types whose model reads the gameplay draw stream (`levelRun.js`: `tentacleFightFor` reads
 * `rng.seed` for a `tentaclebeast`; `owlStreamFor` for a `finalboss` — `levelWorld`'s `finalBosses` roster).
 * `solveAheadCore.test.js` pins this table against a census of every `rng.seed` / `new SeedlingRng(` /
 * `OwlDrawStream(` / `OwlPatternStream(` site in the model, so a new reader goes RED until it is classified here.
 */
export const GAMEPLAY_DRAW_ENTITY_TYPES = Object.freeze(['tentaclebeast', 'finalboss']);

/** `{draws, types}` — whether `record` places an entity whose model reads `rng.seed` (null record = draws: unknown). */
export function gameplayDrawRoom(record) {
    if (!record || !Array.isArray(record.entities)) return { draws: true, types: [], unknown: true };
    const types = [...new Set(record.entities.map((e) => e?.type).filter((t) => GAMEPLAY_DRAW_ENTITY_TYPES.includes(t)))];
    return { draws: types.length > 0, types };
}

/** A request's room: the level its live row stands in (every caller's `live: liveOf(run)`). */
export function requestLevel(request) {
    const l = request?.live?.row?.level;
    return Number.isInteger(l) ? l : null;
}

/** A value made comparable: Sets → sorted arrays, Maps → sorted entry lists, plain data as it is. */
function canon(v) {
    if (v instanceof Set) return [...v].map(canon).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    if (v instanceof Map) return { $map: [...v.entries()].map(([k, x]) => [canon(k), canon(x)]).sort((a, b) => (JSON.stringify(a[0]) < JSON.stringify(b[0]) ? -1 : 1)) };
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
        const out = {};
        for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = canon(v[k]);
        return out;
    }
    return v;
}

/** The request fields compared BY IDENTITY (big, shared, never rebuilt per request). */
const IDENTITY_FIELDS = new Set(['levelSource']);

/**
 * Every path at which `a` and `b` differ (`[]` = equal). `source.records` and `levelSource` compare by identity
 * (the same room table object); every other field by value (Sets/Maps canonical). `ignore`: paths skipped
 * (`'staging.rng.seed'`). Paths are dotted; an array index is `[i]`; a long array reports its FIRST difference only.
 */
export function requestDiff(a, b, { ignore = [] } = {}) {
    const skip = new Set(ignore);
    const out = [];
    const walk = (x, y, path) => {
        if (skip.has(path)) return;
        if (path === 'source') {
            if ((x?.records ?? null) !== (y?.records ?? null)) out.push('source.records');
            return;
        }
        if (IDENTITY_FIELDS.has(path)) { if (x !== y) out.push(path); return; }
        const cx = canon(x);
        const cy = canon(y);
        if (Array.isArray(cx) && Array.isArray(cy)) {
            if (cx.length !== cy.length) { out.push(`${path}.length`); return; }
            for (let i = 0; i < cx.length; i += 1) {
                if (JSON.stringify(cx[i]) !== JSON.stringify(cy[i])) {
                    const before = out.length;
                    walkCanon(cx[i], cy[i], `${path}[${i}]`);
                    if (out.length > before) return;
                }
            }
            return;
        }
        walkCanon(cx, cy, path);
    };
    const walkCanon = (x, y, path) => {
        if (skip.has(path)) return;
        const objX = x && typeof x === 'object' && !Array.isArray(x);
        const objY = y && typeof y === 'object' && !Array.isArray(y);
        if (objX && objY) {
            for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) walkCanon(x[k], y[k], path ? `${path}.${k}` : k);
            return;
        }
        if (Array.isArray(x) && Array.isArray(y)) {
            if (x.length !== y.length) { out.push(`${path}.length`); return; }
            for (let i = 0; i < x.length; i += 1) {
                const before = out.length;
                walkCanon(x[i], y[i], `${path}[${i}]`);
                if (out.length > before) return;
            }
            return;
        }
        if (JSON.stringify(x) !== JSON.stringify(y)) out.push(path);
    };
    for (const k of [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].sort()) walk(a?.[k], b?.[k], k);
    return out;
}

/**
 * Is `b` the problem `a` was? Equal in every field, the arrival clock and the random seed included (⚖ the maintainer
 * 2026-12-16: no special case for them). It decides only whether a retry is spent; adoption never reads it.
 */
export const sameProblem = (a, b) => requestLevel(a) === requestLevel(b) && requestDiff(a, b).length === 0;

/** How many failed problems are remembered (the oldest goes first). */
export const FAILED_PROBLEMS_KEPT = 64;

/**
 * The live path's pending solve `p` (`{request, budget, budgets, retries, best}`) takes over the held retry an adopted
 * ahead handle has already sent (`handle.heldRetry`): from here `p` is what the live path's own retry would have made it.
 * True when it changed `p` (the caller restarts its wait clock, as its own retry does). Read `handle.settled` first.
 */
export function takeHeldRetry(p, handle) {
    const held = handle?.heldRetry ?? null;
    if (!held || p.retries >= held.retries) return false;
    // eslint-disable-next-line no-unused-vars -- ⛓ seedling-held-retry-continue: the retry is not continued again
    const { continueBudgetWork: _continue, ...asked } = p.request;
    p.request = { ...asked, passes: held.passes, budgetWork: held.budget };
    p.budget = held.budget;
    p.budgets = [...held.budgets];
    p.retries = held.retries;
    p.best = held.best;
    return true;
}

/** A goal's identity for the suffix rule: its kind, level and name (or tag). */
/**
 * An ARRIVAL request: its session booted in the request's own room (no prefix, or a prefix played in that room since
 * its boot — the page may ask a few ticks after the boot); else a CONTINUATION of a session that began in an earlier
 * room (the JS page's ask at a crossing, before the host's re-boot lands).
 */
export const isArrival = (req) => (req?.perTick ?? []).length === 0
    || (Number.isInteger(req?.staging?.boot?.level) && req.staging.boot.level === requestLevel(req));

/** A plan's keys, one `key+key` string per tick (sorted within the tick): what a row matches the PLAYED keys against. */
export const planKeys = (solution) => (solution ?? []).map((held) => [...held].sort().join('+'));

/** A plan's keys as one comparable digest (FNV-1a over `key+key,…` per tick): what a row compares the PLAYED keys to. */
export function keysDigest(solution) {
    let h = 0x811c9dc5;
    for (const held of solution ?? []) {
        const str = `${[...held].sort().join('+')},`;
        for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    }
    return h.toString(16).padStart(8, '0');
}

export const goalKey = (g) => JSON.stringify([g?.kind ?? null, g?.level ?? null, g?.name ?? null, g?.tag ?? null]);

/** True when `next` is `prev` with zero or more goals dropped from its HEAD (the bot's plan shrinking as hops land). */
export function isRouteSuffix(prev, next) {
    if (!Array.isArray(prev) || !Array.isArray(next) || next.length === 0 || next.length > prev.length) return false;
    const off = prev.length - next.length;
    return next.every((g, i) => goalKey(g) === goalKey(prev[off + i]));
}

/**
 * A request as it was SENT: the JS page's request holds the session's own `perTick` array (and its played-equips Map),
 * which keep growing as the plan plays — the chain predicts from the copy taken at `start`.
 */
export function snapshotRequest(request) {
    if (!request || typeof request !== 'object') return request;
    const out = { ...request };
    if (Array.isArray(request.perTick)) out.perTick = request.perTick.map((h) => new Set(h));
    if (request.equips instanceof Map) out.equips = new Map(request.equips);
    return out;
}

/** What a settled handle's solve came to: an ahead handle's `answer` (its retry weighed in), else the service's result. */
const answerOf = (handle) => handle.answer ?? handle.result;

/** An adopted handle: the ahead answer, settled, in the shape every runtime polls. */
function adoptedHandle(src, clock, entry) {
    const h = {
        id: `ahead-${src.id ?? 0}`,
        settled: true, started: true, startedAt: clock(), result: src.result,
        answer: answerOf(src), heldRetry: src.heldRetry ?? null,
        answered: src.answered ?? 0, provisional: src.provisional ?? null, passes: [...(src.passes ?? [])],
        adopted: true, aheadIndex: entry.index,
        cancel() {},
        stop() { return false; },
    };
    return h;
}

/** A field path's value (`a.b.c`; a trailing `.length` reads the array's length). */
function valueAt(obj, path) {
    let v = obj;
    for (const k of path.split('.')) {
        if (v === null || v === undefined) return undefined;
        v = k === 'length' && (Array.isArray(v) || v instanceof Set || v instanceof Map) ? (v.size ?? v.length) : v[k];
    }
    return v;
}

/** `{path: [predicted, real]}` for the SCALAR fields of a mismatch (what the log and the report quote); objects omitted. */
export function mismatchValues(predicted, real, fields) {
    const out = {};
    for (const f of fields ?? []) {
        const a = valueAt(predicted, f);
        const b = valueAt(real, f);
        const scalar = (v) => v === null || ['number', 'string', 'boolean', 'undefined'].includes(typeof v);
        if (scalar(a) && scalar(b)) out[f] = [a ?? null, b ?? null];
    }
    return out;
}

/**
 * The bot's plan (`playbackBot/botPlan.js`: `{path: [regionMove | locationCheck]}`) as goals in rooms, read through the
 * controller's own resolver (`resolve(target, region)` → `{goal}` | `{link}` | `{refused}` — the very mapping a
 * `walkTo` of that hop gets). A logical link is no room (skipped); a refusal ends the route there. `[]` = none of
 * it is this resolver's.
 */
export function aheadGoalsOf(plan, resolve) {
    const out = [];
    for (const step of plan?.path ?? []) {
        let target;
        if (step?.type === 'regionMove') target = { kind: 'exit', name: step.exitUsed };
        else if (step?.type === 'locationCheck') target = { kind: 'location', name: step.locationName };
        else break;
        let r;
        try { r = resolve(target, step.sourceRegion ?? null); } catch { r = null; }
        if (r?.link) continue;
        if (!r?.goal) break;
        out.push(r.goal);
    }
    return out;
}

/**
 * An adopted IN-FLIGHT answer: a live view of the ahead handle (settled when it settles). Cancelling the VIEW only
 * detaches it: the ahead solve is the chain's (the rooms after it are predicted from its plan), so it runs on, and the
 * same request asked again re-adopts it (`start`'s re-ask). Measured on the JS page: the walker drops its solve when
 * the same goal is handed over again just after an arrival (`clear()`), and the ahead solve it cancelled stopped the
 * whole chain. Only the chain cancels an ahead solve (a changed route, stop, reset, a new world).
 */
function followHandle(src, entry) {
    return {
        get id() { return `ahead-${src.id ?? 0}`; },
        get settled() { return src.settled; },
        get started() { return src.started; },
        get startedAt() { return src.startedAt; },
        get result() { return src.result; },
        get answer() { return answerOf(src); },
        get heldRetry() { return src.heldRetry ?? null; },
        get answered() { return src.answered ?? 0; },
        get provisional() { return src.provisional ?? null; },
        get passes() { return src.passes ?? []; },
        adopted: true, inFlight: true, aheadIndex: entry.index,
        cancel() { /* detach: see above */ },
        stop(why) { return typeof src.stop === 'function' ? src.stop(why) : false; },
    };
}

/**
 * ⛓ UI HANDOVER — what an event names for the Solver section: the AHEAD service's solve id (its progress notes'
 * `solveId`; an adopted handle's id is `ahead-<that id>`) and the room the bot was in when that solve started.
 * Display only: no solve reads either.
 */
function handover(handle, fromLevel) {
    return { solveId: Number.isInteger(handle?.id) ? handle.id : null, fromLevel: Number.isInteger(fromLevel) ? fromLevel : null };
}

/**
 * @param {object} o
 * @param {object} o.live   the runtime's own solve service (`createWorkerSolveService`)
 * @param {object} o.ahead  a SECOND service (its own worker)
 * @param {(prev: object, plan: object, goal: object, ctx: object) => ({request: object}|{stop: string})} o.predict
 *        the next room's request from the room before's request and plan (`solveAheadPredict.js`)
 * @param {(request: object, entry: object) => string[]} [o.ignoreFor]  paths the adopt check skips (default none)
 * @param {{plan: Function, outcome: Function, switches: Function}} [o.retry]  the held-retry policy
 *        (`solveAheadRetry.createAheadRetry`); absent = an ahead solve is never retried
 * @param {(e: object) => void} [o.onEvent]
 * @param {{setTimeout: Function, clearTimeout: Function}} [o.timers]
 * @param {() => number} [o.clock]
 * @param {number} [o.pollMs]
 */
export function createSolveAhead({ live, ahead, predict, ignoreFor = () => [], retry: retryPolicy = null, onEvent = () => {},
    timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h) },
    clock = () => Date.now(), pollMs = 50 } = {}) {
    if (!live || typeof live.start !== 'function') throw new Error('createSolveAhead: `live` must be a solve service');
    if (!ahead || typeof ahead.start !== 'function') throw new Error('createSolveAhead: `ahead` must be a solve service');
    // ⛓ SOLVE-AHEAD UI HANDOVER (slice `seedling-solve-ahead-ui-handover`, ⚖ the maintainer 2026-12-14 Q5) — the AHEAD
    // service is MARKED, read-only, so every progress feed tags its notes `ahead` (`seedlingSolveProgress.js`
    // `createSolveProgressFeed`): the route store keeps its routes apart, and the Solver section switches to one on
    // adoption. Before this slice nothing set the mark, so ahead routes were filed as a level's final route. It decides
    // nothing: no solve reads it.
    try { ahead.isAhead = true; } catch { /* a frozen test double: its notes stay untagged */ }
    /** The route in hand (goals), and its chain: one entry per goal from index 1 on. */
    let goals = [];
    let entries = [];
    /** The live solve the chain starts from: `{request, handle, level}` (the last live start). */
    let lastLive = null;
    let generation = 0;
    let timer = null;
    /** The chain's own state: null (idle), 'waiting-live', 'solving', 'done', or 'stopped'. */
    let chainState = null;
    let stopReason = null;
    const stats = { routes: 0, restarts: 0, kept: 0, aheadSolves: 0, adopted: 0, mismatched: 0, notReady: 0, liveSolves: 0,
        refusals: 0, cancels: 0, mismatchFields: {}, ignoredSeed: 0, adoptedInFlight: 0, reasked: 0, kindSkipped: 0, reheaded: 0, resumed: 0,
        retries: 0, retriesSolved: 0, retriesFailed: 0, retriesSkipped: 0 };

    const listeners = new Set();
    const emit = (e) => {
        try { onEvent(e); } catch { /* a listener's bug is not the solve's */ }
        for (const fn of [...listeners]) { try { fn(e); } catch { /* a listener's bug is not the solve's */ } }
    };

    /** The problems whose retry failed: `{request, switches}`, oldest first. Never saved. */
    let failedProblems = [];

    /** Was this problem's retry spent already? Another world's or other switches' failures are forgotten here. */
    function alreadyFailed(request) {
        const switches = retryPolicy.switches();
        failedProblems = failedProblems.filter((f) => f.switches === switches && f.request.levelSource === request.levelSource
            && f.request.source?.records === request.source?.records);
        return failedProblems.some((f) => sameProblem(f.request, request));
    }

    /**
     * One room's ahead solve as ONE handle: attempt 0 and, when the policy asks it, its held retry. `settled` takes the
     * step from a cut attempt 0 to the retry itself, so whoever polls first (the chain or the waiting room) starts it.
     */
    function solveAhead(request) {
        const budgets = Number.isFinite(request.budgetWork) && request.budgetWork > 0 ? [request.budgetWork] : [];
        let h = ahead.start(request, { attempt: { retry: 0, budgets } });
        let held = null;
        let answer = null;
        let decided = false;

        function decide() {
            if (decided || !h.settled) return;
            if (held) {
                decided = true;
                const out = retryPolicy.outcome(held, h.result);
                answer = out.answer;
                if (answer?.ok) stats.retriesSolved += 1;
                if (out.failed) {
                    stats.retriesFailed += 1;
                    failedProblems = [...failedProblems, { request, switches: retryPolicy.switches() }].slice(-FAILED_PROBLEMS_KEPT);
                }
                return;
            }
            const next = retryPolicy?.plan(request, h) ?? null;
            if (next && !alreadyFailed(request)) {
                held = next.held;
                stats.retries += 1;
                h = ahead.start(next.request, { attempt: { retry: held.retries, budgets: [...held.budgets] } });
                announceRetry(handle);
                return;
            }
            if (next) stats.retriesSkipped += 1;
            decided = true;
        }

        const handle = {
            get id() { return h.id; },
            get settled() { decide(); return decided; },
            get started() { return h.started; },
            get startedAt() { return h.startedAt; },
            get result() { return h.result; },
            get answer() { return answer ?? h.result; },
            get answered() { return h.answered; },
            get provisional() { return h.provisional; },
            get passes() { return h.passes; },
            get heldRetry() { return held; },
            /** Ends the solve, whichever attempt runs; no retry follows and nothing is remembered. */
            cancel() { if (decided) return; decided = true; if (!h.settled) h.cancel(); },
            stop(why) { return typeof h.stop === 'function' ? h.stop(why) : false; },
        };
        return handle;
    }

    /** A retry is a new solve of the same room: the chain's events name it, so the Solver section follows it. */
    function announceRetry(handle) {
        const e = entries.find((x) => x.handle === handle);
        if (!e) return;
        emit({ type: 'solving', index: e.index, level: e.goal.level, ...handover(handle, e.fromLevel) });
        // the room already waits for this solve
        if (e.status === 'consumed') emit({ type: 'reasked', index: e.index, level: e.goal.level, inFlight: true, ...handover(handle, e.fromLevel) });
    }

    /** End the ahead solves of `list` that still run (reading `settled` here would start a retry only to end it). */
    function cancelSolves(list) {
        for (const e of list) if (!e.live) { try { e.handle.cancel(); } catch { /* gone */ } }
    }

    function stopTimer() { if (timer !== null) { timers.clearTimeout(timer); timer = null; } }
    function schedule() { if (timer === null) timer = timers.setTimeout(() => { timer = null; pump(); }, pollMs); }

    function cancelChain(why) {
        generation += 1;
        stopTimer();
        cancelSolves(entries);
        const had = entries.length > 0 || chainState !== null;
        entries = [];
        chainState = null;
        stopReason = null;
        if (had && why) { stats.cancels += 1; emit({ type: 'cancelled', why }); }
        return had;
    }

    function stopChain(why) {
        chainState = 'stopped';
        stopReason = why;
        stopTimer();
        emit({ type: 'chain-stopped', why });
    }

    /** The request and plan the NEXT prediction starts from: the chain's last entry once it has a plan, else null. */
    function chainTail() {
        const e = entries[entries.length - 1];
        const r = e?.answered ? answerOf(e.handle) : null;
        if (!r?.ok) return null;
        return { request: e.request, plan: r.plan, index: e.index };
    }

    /** Drive the chain one step: head from the live solve, then one ahead solve at a time. */
    function pump() {
        if (chainState === null || chainState === 'stopped' || chainState === 'done') return;
        const gen = generation;
        // the head: the live solve of goals[0]
        if (chainState === 'waiting-live') {
            const head = lastLive;
            if (!head || head.level !== goals[0]?.level) { schedule(); return; }
            if (!head.handle.settled) { schedule(); return; }
            const r = answerOf(head.handle);
            if (!r?.ok || !r.plan) { stats.refusals += 1; stopChain(`the live solve of level ${head.level} did not answer a plan`); return; }
            entries.push({ index: 0, goal: goals[0], request: head.request, handle: head.handle, status: 'ready', live: true, answered: true });
            chainState = 'solving';
        }
        // the first entry whose answer is not taken yet (solving, or adopted while still in flight)
        const solving = entries.find((e) => !e.answered);
        if (solving) {
            if (!solving.handle.settled) { schedule(); return; }
            const r = answerOf(solving.handle);
            solving.answered = true;
            if (!r?.ok || !r.plan) {
                if (solving.status === 'solving') solving.status = 'refused';
                stats.refusals += 1;
                stopChain(`the ahead solve of level ${solving.goal.level} (hop ${solving.index}) refused: ${r?.message ?? r?.kind ?? 'no plan'}`);
                return;
            }
            if (solving.status === 'solving') solving.status = 'ready';
            emit({ type: 'ready', index: solving.index, level: solving.goal.level, ...handover(solving.handle, solving.fromLevel),
                ticks: r.plan.solution?.length ?? null,
                keysDigest: keysDigest(r.plan.solution), keys: planKeys(r.plan.solution) });
        }
        const next = entries.length === 0 ? 1 : entries[entries.length - 1].index + 1;
        if (next >= goals.length) { chainState = 'done'; emit({ type: 'chain-done', hops: goals.length - 1 }); return; }
        const tail = chainTail();
        if (!tail) { schedule(); return; }
        let predicted;
        try {
            predicted = predict(tail.request, tail.plan, goals[next], { index: next, goals });
        } catch (err) {
            predicted = { stop: `the prediction threw: ${String(err?.message ?? err).split('\n')[0]}` };
        }
        if (gen !== generation) return;
        if (!predicted?.request) { stopChain(`hop ${next} (level ${goals[next]?.level}): ${predicted?.stop ?? 'no prediction'}`); return; }
        stats.aheadSolves += 1;
        const handle = solveAhead(predicted.request);
        // ⛓ UI HANDOVER — `fromLevel`: the room the bot is in while this ahead solve starts (goals[0], the live head)
        const fromLevel = goals[0]?.level ?? null;
        entries.push({ index: next, goal: goals[next], request: predicted.request, handle, status: 'solving', fromLevel });
        emit({ type: 'solving', index: next, level: goals[next].level, ...handover(handle, fromLevel) });
        schedule();
    }

    /** An ADOPTED entry this request asks again, exactly (its answer ok or still coming); the latest such, or null. */
    function reaskFor(request) {
        const level = requestLevel(request);
        if (level === null) return null;
        for (const e of [...entries].reverse()) {
            if (e.live || e.status !== 'consumed' || requestLevel(e.request) !== level) continue;
            if (e.handle.settled && !answerOf(e.handle)?.ok) continue;
            if (requestDiff(e.request, request, { ignore: ignoreFor(request, e) ?? [] }).length === 0) return { entry: e };
        }
        return null;
    }

    /** The entry an incoming live request is FOR (same room), ready or not; null = the chain has none. */
    function entryFor(request) {
        const level = requestLevel(request);
        if (level === null) return null;
        const e = entries.find((x) => !x.live && x.status !== 'consumed' && x.status !== 'refused' && requestLevel(x.request) === level) ?? null;
        // ⛓ AN ARRIVAL ENTRY IS FOR AN ARRIVAL: a continuation request in its room (the JS page's ask at the crossing,
        // before the host's arrival re-boot lands — always refuted stale) is not the room's arrival, and must not
        // discard the chain the arrival will adopt. Passed to the live service, counted (`kindSkipped`).
        if (e && isArrival(e.request) !== isArrival(request)) {
            stats.kindSkipped += 1;
            emit({ type: 'kind-skipped', index: e.index, level, entry: isArrival(e.request) ? 'arrival' : 'continuation' });
            return null;
        }
        return e;
    }

    // ⛓ A WRITE OF `start` OVERRIDES THE PROXY'S OWN `start` (slice solve-ahead-proxy-set-trap): a caller that wraps
    // `service.start` (the harness's request capture: `const s = svc.start.bind(svc); svc.start = (...) => s(...)`)
    // wraps THIS `start` — read before the write, so adoption still runs inside the wrapper — and `live.start` stays the
    // worker's real start. Without the trap the write landed on `live.start`, and this `start` called it: the wrapper
    // called this `start`, which called the wrapper… (stack overflow at the first solve). No write = `start` itself.
    // Every other property's write passes through to `live`, as its reads do. `delete service.start` drops the override.
    // No defineProperty/descriptor trap: nobody defines `start` by descriptor, and one would risk the Proxy invariants.
    let startOverride = null;
    const service = new Proxy(live, {
        get(target, prop) {
            if (prop === 'start') return startOverride ?? start;
            if (prop === 'solveAhead') return api;
            const v = Reflect.get(target, prop);
            return typeof v === 'function' ? v.bind(target) : v;
        },
        set(target, prop, value) {
            if (prop === 'start') { startOverride = value ?? null; return true; }
            return Reflect.set(target, prop, value);
        },
        deleteProperty(target, prop) {
            if (prop === 'start') { startOverride = null; return true; }
            return Reflect.deleteProperty(target, prop);
        },
    });

    /** The live service's `start`, adopting an EXACT ahead answer first. */
    function start(request, opts = {}) {
        const retry = opts?.attempt?.retry ?? 0;
        // RE-ASK: the room's request asked again after its adopt (the walker dropped the adopted view and asked anew):
        // the same EXACT check against the entry it took, never a second solve of a request already answered/in flight
        const again = retry === 0 ? reaskFor(request) : null;
        if (again) {
            stats.reasked += 1;
            const inFlight = !again.entry.handle.settled;
            const h = inFlight ? followHandle(again.entry.handle, again.entry) : adoptedHandle(again.entry.handle, clock, again.entry);
            emit({ type: 'reasked', index: again.entry.index, level: again.entry.goal.level, inFlight,
                ...handover(again.entry.handle, again.entry.fromLevel) });
            lastLive = { request: snapshotRequest(request), handle: h, level: requestLevel(request) };
            if (chainState !== 'stopped' && chainState !== 'done') schedule();
            return h;
        }
        const entry = retry === 0 ? entryFor(request) : null;
        if (entry) {
            const ignore = ignoreFor(request, entry) ?? [];
            const fields = requestDiff(entry.request, request, { ignore });
            if (fields.length === 0 && (entry.status === 'ready' || entry.status === 'solving')) {
                // EXACT: the very request the live service would solve — its answer is the ahead one (in hand, or
                // still in flight on the ahead worker: then the room waits only for what is left of that solve)
                const inFlight = entry.status === 'solving';
                entry.status = 'consumed';
                stats.adopted += 1;
                if (inFlight) stats.adoptedInFlight += 1;
                if (ignore.includes('staging.rng.seed')) stats.ignoredSeed += 1;
                const h = inFlight ? followHandle(entry.handle, entry) : adoptedHandle(entry.handle, clock, entry);
                const adoptedPlan = inFlight ? null : answerOf(entry.handle)?.plan ?? null;
                emit({ type: 'adopted', index: entry.index, level: entry.goal.level, inFlight, ignored: [...ignore],
                    ...handover(entry.handle, entry.fromLevel),
                    ...(adoptedPlan ? { ticks: adoptedPlan.solution?.length ?? null, keysDigest: keysDigest(adoptedPlan.solution),
                        keys: planKeys(adoptedPlan.solution) } : {}),
                    ...(ignore.length ? { seedIgnored: ignore.includes('staging.rng.seed') } : {}) });
                lastLive = { request: snapshotRequest(request), handle: h, level: requestLevel(request) };
                if (chainState !== 'stopped' && chainState !== 'done') schedule();
                return h;
            }
            if (fields.length) {
                stats.mismatched += 1;
                for (const f of fields) stats.mismatchFields[f] = (stats.mismatchFields[f] ?? 0) + 1;
                emit({ type: 'mismatch', index: entry.index, level: entry.goal.level, fields,
                    ...handover(entry.handle, entry.fromLevel),
                    values: mismatchValues(entry.request, request, fields) });
            } else {
                stats.notReady += 1;
                emit({ type: 'not-ready', index: entry.index, level: entry.goal.level, status: entry.status });
            }
            // discarded: this room and everything after it was predicted from a state the game is not in
            const at = entries.indexOf(entry);
            cancelSolves(entries.slice(at));
            entries = entries.slice(0, at);
            if (goals.length) {
                // re-chain from the live solve of THIS room
                const gi = goals.findIndex((g) => g.level === requestLevel(request));
                if (gi >= 0) { goals = goals.slice(gi); entries = []; chainState = 'waiting-live'; stopReason = null; }
            }
        }
        stats.liveSolves += 1;
        const handle = live.start(request, opts);
        // ⛓ RE-HEAD: the room the bot is in (goals[0]), first asked as a CONTINUATION (the JS page's ask at a crossing,
        // refuted when the host's arrival re-boot lands), asked anew as an ARRIVAL (from that boot): the chain was
        // predicted from the old ask, so it restarts from this one. Only that pair: a room re-asked any other way (a
        // wasm held room's continuation, a retry) keeps the chain it has.
        const head = entries[0];
        if (retry === 0 && head?.live && goals.length > 1 && requestLevel(request) === goals[0].level
            && !isArrival(head.request) && isArrival(request) && requestDiff(head.request, request).length > 0) {
            cancelSolves(entries);
            entries = [];
            chainState = 'waiting-live';
            stopReason = null;
            stats.reheaded += 1;
            emit({ type: 're-headed', level: goals[0].level });
        }
        // ⛓ RESUME (slice `seedling-js-chain-resume`, ⚖ the maintainer 2026-12-15): a STOPPED chain starts again from this
        // solve, when it is a first ask in the room the bot is in (goals[0]) with rooms still to come. Not while a finished
        // plan is still unused: that plan is adopted or discarded at its room's ask, or dropped when the bot passes the
        // room, and the next ask resumes then (a CONTINUATION ask here must not cost the arrival its plan). Nothing to
        // cancel: no entry of a stopped chain is still being solved. At most one resume per ask, never from the timer.
        if (chainState === 'stopped' && retry === 0 && goals.length > 1 && requestLevel(request) === goals[0].level
            && !entries.some((e) => !e.live && e.status === 'ready')) {
            entries = [];
            chainState = 'waiting-live';
            stopReason = null;
            stats.resumed += 1;
            emit({ type: 'resumed', level: goals[0].level });
        }
        // ⛔ a held retry keeps the attempt-0 request (its passes and budget are the retry's): the chain predicts from that
        const level = requestLevel(request);
        lastLive = retry > 0 && lastLive?.level === level ? { ...lastLive, handle } : { request: snapshotRequest(request), handle, level };
        if (chainState === 'waiting-live') schedule();
        return handle;
    }

    const api = {
        /**
         * The bot's route as goals (`goals[0]` = the room the bot is in now). A suffix of the route in hand keeps the
         * chain (its passed hops are dropped); any other route cancels it and starts again. `[]` = no route: cancel.
         */
        setGoals(next) {
            const list = Array.isArray(next) ? next.filter(Boolean) : [];
            if (list.length === 0) { cancelChain('no route'); goals = []; return 'cleared'; }
            if (goals.length && isRouteSuffix(goals, list)) {
                // the chain catches up first (a live head that settled since the last poll is captured before its goal drops)
                pump();
                const drop = goals.length - list.length;
                goals = list;
                if (drop > 0) {
                    stats.kept += 1;
                    // the entries keep their goals; re-indexed so `index` counts from the new head
                    entries = entries.filter((e) => e.index >= drop).map((e) => ({ ...e, index: e.index - drop }));
                    if (entries.length === 0 && chainState !== 'stopped') { chainState = 'waiting-live'; schedule(); }
                }
                return 'kept';
            }
            if (goals.length) stats.restarts += 1;
            cancelChain(goals.length ? 'the route changed' : null);
            stats.routes += 1;
            goals = list;
            chainState = list.length > 1 ? 'waiting-live' : 'done';
            if (list.length > 1) { emit({ type: 'route', hops: list.length - 1, levels: list.map((g) => g.level) }); schedule(); }
            return 'started';
        },
        cancel(why = 'cancelled') { const had = cancelChain(why); goals = []; return had; },
        get goals() { return goals.slice(); },
        get state() { return chainState; },
        get stopReason() { return stopReason; },
        get entries() {
            return entries.map((e) => ({ index: e.index, level: e.goal?.level ?? null, kind: e.goal?.kind ?? null, status: e.status,
                live: e.live === true }));
        },
        get stats() { return { ...stats, mismatchFields: { ...stats.mismatchFields } }; },
        aheadService: ahead,
        /** Hear the chain's events (`{type: 'route'|'solving'|'ready'|'adopted'|'mismatch'|…}`); returns the unsubscribe. */
        listen(fn) { if (typeof fn === 'function') listeners.add(fn); return () => listeners.delete(fn); },
        dispose() { cancelChain(null); goals = []; try { ahead.dispose?.(); } catch { /* gone */ } },
    };
    return { service, api, aheadService: ahead };
}
