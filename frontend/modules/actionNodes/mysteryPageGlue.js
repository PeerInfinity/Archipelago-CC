/**
 * actionNodes/mysteryPageGlue — **THE PLAYBACK BOT ASKS THE MYSTERY PAGE** (AN-MYST-2; ⚖ the maintainer 2026-11-26 Q2 "set up
 * the playback bot to use [the mystery game's own automated solver]", Q4 "Visible, with controls").
 *
 * In an ActionNodes world whose goal is a mystery question, no performance earns the goal: the page's solve checks it
 * (`mystery:questionSolved` → the bridge's `reportedByGame` check). This glue sits in the registry entry's `loopBot`
 * layer (actionNodesLibrary.js), NOT in the pure planner: after each loop plan it asks the page, through the mystery
 * module's ONE driver (`mysteryArchipelago.solveQuestion`, the Playback Bot controller's walk slot), to solve every
 * question whose papers are now held and that is not checked yet. So the page is asked after each papers change, and
 * it plays at the `botSolvePace` setting (visible by default, instant for the CI rows).
 *
 * ⛓ BOUNDED, AND KEYED ON THE QUESTION SENT. Each question asked carries its own entry: `asking` until its request ends.
 * The request's own end (`onEnd`) says how: `done` (the check follows as the page's questionSolved), `failed` (the
 * controller's named reason: no page, no answer, the reader failed, stopped, or waiting that does not clear),
 * `stopped`, or `replaced` (a later request took its queue slot: neither a timeout nor a solve, so it is asked again).
 * A request that never ends within `capMs`, or a `done` whose check never arrives, is `failed` by name. A failed
 * question is not asked again in this run (its reason stands, the bot waits on it and says so); a stop or a new world
 * clears the glue.
 *
 * ⛓ ONE REQUEST AT A TIME (AN-MYST-3; mpa-2's answer: the controller holds one walk and one `next`, and the page
 * answers a second request that names a question while its reader runs with a `failed` the controller never routes).
 * While one question is `asking`, no other is asked; the next plan asks the next ready one. A question's `requires`
 * are part of "ready" (its required questions' locations are checked), so the asks come in `requires` order. The
 * page also solves what an asked question rests on, and sends questionSolved for each: such a check is a real solve,
 * read from `checkedLocations` at every plan, so the question is never asked again.
 *
 * ⛓ THE STOP ENDS THE PAGE'S READER (AN-MYST-3, AN-MYST-2's defect 3). At the visible pace the page's reader goes on
 * after its question's check (the check comes first, its `done` later), so a bot that finished with the goal checked
 * left it running. `stop()` ends the page's request whenever the mystery module says one is in flight
 * (`isSolving`), not only while an entry is `asking`.
 *
 * Pure: the solve function and the clock are handed in.
 */

export const PAGE_GLUE_FAILURES = Object.freeze({
    NO_MODULE: 'the Mystery Game module is not loaded, so the page cannot be asked',
    REFUSED: 'the mystery page could not be asked',
    NEVER_ENDED: 'the mystery page never finished the solve it was asked for',
    NO_CHECK: 'the mystery page said done, but the question\'s check never arrived',
});

/** How long one request may last, asked to answered-and-checked, before it is a named failure. */
export const PAGE_GLUE_CAP_MS = 120000;

/**
 * @param {object} deps
 * @param {() => ((request: object) => boolean)|null} deps.getSolve - the mystery module's `solveQuestion`, or null
 * @param {() => void} [deps.stopSolving] - the mystery module's `stopSolving`
 * @param {() => boolean} [deps.isSolving] - the mystery module's `isSolving`: a page request in flight
 * @param {() => number} [deps.now]
 * @param {number} [deps.capMs]
 * @param {(level: string, msg: string) => void} [deps.log]
 */
export function createMysteryPageGlue({
    getSolve, stopSolving = () => {}, isSolving = () => false, now = () => Date.now(), capMs = PAGE_GLUE_CAP_MS, log = () => {},
}) {
    /** question id → {state: 'asking'|'answered'|'failed', at, reason?, location} for the current model. */
    let entries = new Map();
    let modelKey = null;

    const fail = (q, reason) => {
        entries.set(q.id, { state: 'failed', at: now(), reason, location: q.location });
        log('warn', `mystery page: ${q.location}: ${reason}`);
    };

    const glue = {
        /**
         * After a loop plan: ask for each question that is ready and not checked; time out what has waited too long.
         * @param {object} model - the runtime model (`questions`, `boons`)
         * @param {{inventory?: object, checkedLocations?: string[]}} context
         * @returns {{failed: Array<{question: string, location: string, reason: string}>, asking: string[]}}
         */
        afterPlan(model, { inventory = {}, checkedLocations = [] } = {}) {
            if (model !== modelKey) { entries = new Map(); modelKey = model; }
            const questions = model?.questions ?? [];
            if (!questions.length) return { failed: [], asking: [] };
            const checked = new Set(checkedLocations);
            const solved = new Set(questions.filter((q) => checked.has(q.location)).map((q) => q.id));
            const held = Object.fromEntries((model.boons ?? []).map((b) => [b.id, Number(inventory[b.name]) || 0]));
            let busy = false;
            for (const q of questions) {
                if (solved.has(q.id)) { entries.delete(q.id); continue; }
                const e = entries.get(q.id);
                if (e && (e.state === 'asking' || e.state === 'answered')) {
                    if (now() - e.at > capMs) fail(q, e.state === 'answered' ? PAGE_GLUE_FAILURES.NO_CHECK : PAGE_GLUE_FAILURES.NEVER_ENDED);
                    else if (e.state === 'asking') busy = true;
                    continue;
                }
                if (e?.state === 'failed') continue;
                const ready = q.ways.some((w) => w.boons.every((b) => (held[b] ?? 0) >= 1) && w.requires.every((r) => solved.has(r)));
                if (!ready || busy) continue;
                const solve = getSolve();
                if (typeof solve !== 'function') { fail(q, PAGE_GLUE_FAILURES.NO_MODULE); continue; }
                const entry = { state: 'asking', at: now(), location: q.location };
                entries.set(q.id, entry);
                const onEnd = (outcome) => {
                    // Keyed on the request SENT: an outcome for an entry that has since been replaced is ignored.
                    if (entries.get(q.id) !== entry) return;
                    if (outcome?.state === 'done') entries.set(q.id, { ...entry, state: 'answered', at: now() });
                    else if (outcome?.state === 'failed') fail(q, outcome.reason ?? PAGE_GLUE_FAILURES.REFUSED);
                    else entries.delete(q.id); // stopped or replaced: asked again at the next plan, if still ready
                };
                const ok = solve({ story: q.story, question: q.id, location: q.location, regionId: q.regionId ?? null, onEnd });
                if (!ok && entries.get(q.id) === entry) fail(q, PAGE_GLUE_FAILURES.REFUSED);
                // Still asking (its end did not come back at once): the others wait for it.
                if (entries.get(q.id)?.state === 'asking') busy = true;
            }
            return glue.status();
        },

        /**
         * The questions whose answer the page still owes: asked and not ended, or `done` with the check not yet in
         * `checkedLocations` (MYSTERY-BOT-WAITS; ⚖ the maintainer 2026-12-22, 71e1527d: the bot waits for it before
         * it plans the next loop). Changes nothing.
         * @param {string[]} [checkedLocations]
         * @returns {string[]} question ids
         */
        pending(checkedLocations = []) {
            const checked = new Set(checkedLocations);
            return [...entries].filter(([, e]) => (e.state === 'asking' || e.state === 'answered') && !checked.has(e.location))
                .map(([question]) => question);
        },

        /** What the glue is doing: the questions being asked, and each named failure. */
        status() {
            const failed = [];
            const asking = [];
            for (const [question, e] of entries) {
                if (e.state === 'failed') failed.push({ question, location: e.location, reason: e.reason });
                else asking.push(question);
            }
            return { failed, asking };
        },

        /** The bot stopped: end the request in flight (the page is told `{stop: true}`) and forget the run. */
        stop() {
            const had = [...entries.values()].some((e) => e.state === 'asking');
            entries = new Map();
            let inFlight = false;
            try { inFlight = !!isSolving(); } catch { /* no module: nothing in flight */ }
            if (had || inFlight) stopSolving();
        },
    };
    return glue;
}
