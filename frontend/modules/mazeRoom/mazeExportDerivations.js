/**
 * mazeRoom/mazeExportDerivations — **THE MAZE SET'S EXPORT, WORKED OUT OFF THE PAGE'S THREAD** (lab slice
 * `lab-maze-export-worker`; ⚖ the maintainer da13fd05 Q1 "Background export, then F4", 49d38b7b the five lines + (b′)).
 *
 * The page derives the export (`mazeAtlasDerivation.deriveExportAtlasOf`, the export's OWN function — never a copy) in
 * ONE warm module worker (`mazeExportWorker.js`), AHEAD of need: every change of the set starts a run. The result goes
 * into an in-memory cache keyed by content, and the maze set binding's `deriveAtlasOf` / `rulesJsonOf` read it, so
 * `setEditorCore.reportOver` keeps its SYNCHRONOUS contract (js-40 E2):
 *   · a hit → the worker's result (REPORT, the doors and the save compile from it; nothing derives on the page);
 *   · a miss → the run starts and REPORT says so (`MazeExportPendingError`: line 1, the doors' why line 2);
 *   · Cancel → the worker is terminated: nothing is exported and nothing cached; REPORT says so (line 4) once, and the
 *     next REPORT starts again.
 *
 * ⛓ THE KEY (design-16 E2, js-40 E4): `<code version>:<fnv1a32 of the canonical record>`. The code version names this
 * derivation's version, the hand-rule verifier's version and the engine md5, so a result from other code is never
 * served — and the WORKER computes the key from its own imports: a worker module of another version answers with a
 * key the page refuses. A hit is also checked on the full canonical bytes, so a hash collision never serves another set.
 * The cache is in memory, per page; no storage key of any kind.
 *
 * ⛔ No clock decides anything here or in the derivation (one clock rule, js-40 E3): only the content and the code.
 */
import {
    MAZE_EXPORT_DERIVATION_VERSION, MazeAtlasDerivationError, deriveAtlasOf as authoringAtlasOf, rulesJsonOf,
} from './mazeAtlasDerivation.js';
import { HAND_RULE_ENGINE_MD5, HAND_RULE_VERIFIER_VERSION } from './mazeHandRule.js';
import { fnv1a32, stableStringify } from '../procgenCore/contentIdentity.js';

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE SENTENCES (⚖ the maintainer 49d38b7b Q1, "Approve all five", as written)
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ (1) The REPORT row while the worker runs. */
export const EXPORT_PENDING_TEXT = "Working out the export's rules in the background. This report updates by itself when they are ready.";
/** ⛓ (2) Why the rules doors refuse meanwhile (Download rules.json, Download bundle, Open in APWorld Editor). */
export const EXPORT_PENDING_WHY = "The export's rules are still being worked out. Wait for the report to update, or press Cancel.";
/** ⛓ (3) The button, beside REPORT, while a run is going. */
export const EXPORT_CANCEL_LABEL = 'Cancel';
/** ⛓ (4) The REPORT row (and the doors' why) after Cancel. */
export const EXPORT_CANCELLED_TEXT = "Stopped: the export's rules were not worked out, so there is no rules.json yet. Press REPORT to start again.";
/**
 * ⛓ The REPORT row (and the doors' why) when the worker failed (⚖ the maintainer f452a2bf Q-B, "Use this line"):
 * `{error}` is the worker's own message, a trailing full stop dropped so the sentence keeps one.
 */
export const exportFailedText = (error) =>
    `The background check failed: ${String(error ?? 'unknown error').replace(/\.+$/, '')}. Press REPORT to try again.`;
/**
 * ⛓ The progress line under the REPORT while a run goes (⚖ the maintainer 5ba9428d, "Detailed (Recommended)"):
 * "Room {r} of {R} ({room}): {step}. {t} s so far." — the counts from the worker, `{t}` the PAGE's elapsed seconds
 * (display only: no clock reaches the derivation). Before the worker's first count the line is empty (no unapproved
 * fragment of it is shown).
 */
export function exportProgressText(progress, seconds) {
    if (!progress) return '';
    const t = `${Math.floor(seconds)} s so far.`;
    const step = progress.step === 'start' ? `finding its rules from start ${progress.s} of ${progress.S}`
        : progress.step === 'hazards' ? 'checking hazards'
            : `checking hand rules, ${progress.i} of ${progress.I}`;
    return `Room ${progress.r} of ${progress.R} (${progress.room}): ${step}. ${t}`;
}
/* ⛓ (5) "Saving: waiting for the export's rules to be worked out." is licensed but NOT used: a version save already
 *   derives inside the library's own worker (`mazeLibraryWorker.js`), which the page never waits on. */

/**
 * ⛓ The pending / cancelled state of the export, thrown where a refusal would be (js-40 N1): `reportOver` recognises it
 * by its OWN property `reportWhy` (never by message) and prints a warn row with its message and that why.
 */
export class MazeExportPendingError extends Error {
    constructor(state, error = null) {
        const text = state === 'cancelled' ? EXPORT_CANCELLED_TEXT
            : state === 'failed' ? exportFailedText(error) : EXPORT_PENDING_TEXT;
        super(text);
        this.name = 'MazeExportPendingError';
        this.state = state;
        this.reportWhy = state === 'pending' ? EXPORT_PENDING_WHY : text;
    }
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE KEY AND THE WIRE (pure: the worker and the page both call these)
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ The code the result depends on: this derivation's version, the hand-rule verifier's, and the engine md5. */
export const EXPORT_CODE_VERSION = `d${MAZE_EXPORT_DERIVATION_VERSION}.h${HAND_RULE_VERIFIER_VERSION}.${HAND_RULE_ENGINE_MD5}`;

/** ⛓ The canonical bytes of a set record: its two halves, keys sorted (`stableStringify`). */
export function canonicalBytesOf(record) {
    return stableStringify({ library: record?.library ?? null, overlay: record?.overlay ?? null });
}

/** ⛓ The cache key of a set record (`codeVersion` and `hashOf` injectable for the version and collision mutants). */
export function exportKeyOf(record, { codeVersion = EXPORT_CODE_VERSION, bytes = canonicalBytesOf(record), hashOf = fnv1a32 } = {}) {
    return `${codeVersion}:${hashOf(bytes)}`;
}

/** ⛓ A `deriveExportAtlasOf` result as it crosses `postMessage`: the refusal as `{name, message}`. */
export function toWire(result) {
    const refused = result?.derivation?.refused ?? null;
    return {
        ...result,
        derivation: { ...result.derivation, refused: refused ? { name: refused.name, message: refused.message } : null },
    };
}

/** ⛓ The page's copy of a wire result: the refusal rebuilt as the `MazeAtlasDerivationError` it was. */
export function fromWire(wire) {
    const refused = wire?.derivation?.refused ?? null;
    return {
        ...wire,
        derivation: { ...wire.derivation, refused: refused ? new MazeAtlasDerivationError(refused.message) : null },
    };
}

/**
 * ⛓ The hand-rule verdicts of a derivation result (`mazeHandRuleWorker.handRuleVerdictsOf`'s answer shape), so the
 * lab's badges read the SAME run the report reads.
 */
export function handRuleVerdictsOfResult(out) {
    const d = out?.derivation ?? {};
    return {
        handRules: d.handRules ?? [],
        unused: (d.notes ?? []).filter((n) => n?.kind === 'hand_rule_unused').map((n) => ({ room: n.region_id, id: n.id })),
        rooms: Object.fromEntries((out?.atlas?.regions ?? []).map((r) => [r.region_id, r.map_ref])),
        refused: d.refused ? d.refused.message : null,
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ THE PAGE'S RUNS AND CACHE
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ The page's export derivations: `{peek, statusOf, request, cancel, deriveAtlasOf, rulesJsonOf, readout,
 * dispose}`.
 *
 * @param {object} o
 * @param {URL|string} o.workerUrl        `mazeExportWorker.js`
 * @param {Function} [o.WorkerCtor]       `Worker` (injectable for vitest)
 * @param {number} [o.capacity]           results kept (last used first out)
 * @param {Function} [o.onSettled]        `({key, status}) => void` — a run finished, failed or was cancelled
 * @param {Function} [o.onProgress]       `({key, progress}) => void` — the running record's latest counts
 * @param {string} [o.codeVersion]        the page's code version (injectable for the version mutant)
 * @param {Function} [o.hashOf]           the key's hash (injectable for the forced-collision mutant)
 * @param {Function} [o.clock]            the PAGE's clock, for the progress line's seconds only (display; never keyed,
 *                                        never sent to the worker)
 */
export function createExportDerivations({
    workerUrl, WorkerCtor = globalThis.Worker, capacity = 4, onSettled = null, onProgress = null,
    codeVersion = EXPORT_CODE_VERSION, clock = () => globalThis.performance.now(), hashOf = fnv1a32,
} = {}) {
    const cache = new Map(); // key → {bytes, result}
    const state = new Map(); // key → 'cancelled' | 'failed' (a key with no state and no hit is 'none' or running)
    const failures = new Map(); // key → message
    let warm = null; // {worker, busy}
    let current = null; // the run on the warm worker: {key, bytes, id, promise, settle}
    let nextId = 1;
    let cancelledShownOnce = null; // the key whose "Stopped" REPORT has not been shown yet
    const counts = { runs: 0, hits: 0, misses: 0, cancels: 0, staleKeys: 0, failures: 0 };

    // ⛔ NO memo by record object (js-40, 2026-12-13): a record mutated in place would match its memoised bytes and be
    //   served the old rules. The bytes are computed on every lookup (≈ 1 ms a typical set, 44 ms the largest preset),
    //   so an in-place mutation is a miss — pinned by a mutant.
    const identity = (record) => {
        const bytes = canonicalBytesOf(record);
        return { bytes, key: exportKeyOf(record, { codeVersion, bytes, hashOf }) };
    };
    const remember = (key, bytes, result) => {
        cache.delete(key);
        cache.set(key, { bytes, result });
        while (cache.size > capacity) cache.delete(cache.keys().next().value);
    };
    const lookup = ({ key, bytes }) => {
        const hit = cache.get(key);
        if (!hit || hit.bytes !== bytes) return null;
        cache.delete(key);
        cache.set(key, hit); // most recently used last
        return hit.result;
    };

    const spawn = () => new WorkerCtor(workerUrl, { type: 'module' });

    /** One run of `record` on worker `w`; resolves `{result}`, `{cancelled: true}` or `{error}`. */
    function runOn(w, id, record, { key, bytes }, onDone, onStep = null) {
        let settle = null;
        let done = false;
        const promise = new Promise((resolve) => { settle = resolve; });
        const finish = (value) => {
            if (done) return;
            done = true;
            onDone?.(value);
            settle(value);
        };
        w.onmessage = (e) => {
            const m = e.data ?? {};
            if (m.id !== id) return; // ⛓ a late post of an older run is ignored (js-40 progress condition (2))
            if (m.progress) {
                if (!done) onStep?.(m.progress);
                return;
            }
            if (m.error) {
                finish({ error: m.error });
                return;
            }
            if (m.key !== key) {
                // ⛓ design-16 E2: the worker computed another key (other code, or another record): never served
                counts.staleKeys += 1;
                finish({ error: `the worker answered for key ${m.key}, not ${key}` });
                return;
            }
            const result = fromWire(m.wire);
            remember(key, bytes, result);
            finish({ result });
        };
        w.onerror = (e) => {
            e?.preventDefault?.();
            finish({ error: e?.message ?? 'unknown error' });
        };
        try {
            w.postMessage({ id, record });
        } catch (e) {
            finish({ error: `${e?.name ?? 'Error'}: ${e?.message ?? e}` });
        }
        return { promise, cancel: () => finish({ cancelled: true }) };
    }

    const settled = (key, status) => {
        try {
            onSettled?.({ key, status });
        } catch { /* a listener's failure is the listener's */ }
    };

    /** Start (or keep) the warm worker's run for `record` (`id0` = its identity, when the caller has it). */
    function request(record, id0 = identity(record)) {
        if (lookup(id0)) return 'done';
        if (current && current.key === id0.key && current.bytes === id0.bytes) return 'running';
        if (current) {
            // ⛓ a newer record replaces the running one: the worker is terminated, the older run caches nothing
            const old = current;
            current = null;
            try { warm?.worker.terminate(); } catch { /* gone */ }
            warm = null;
            old.run.cancel();
        }
        state.delete(id0.key);
        failures.delete(id0.key);
        if (!warm) warm = { worker: spawn() };
        const id = nextId++;
        counts.runs += 1;
        const entry = { key: id0.key, bytes: id0.bytes, id, startedAt: clock(), progress: null };
        entry.run = runOn(warm.worker, id, record, id0, (value) => {
            if (current === entry) current = null;
            if (value.error) {
                counts.failures += 1;
                state.set(id0.key, 'failed');
                failures.set(id0.key, value.error);
                try { warm?.worker.terminate(); } catch { /* gone */ }
                warm = null;
            }
            settled(id0.key, value.result ? 'done' : value.cancelled ? 'cancelled' : 'failed');
        }, (progress) => {
            if (current !== entry) return;
            entry.progress = progress;
            try { onProgress?.({ key: id0.key, progress }); } catch { /* the listener's */ }
        });
        current = entry;
        return 'running';
    }

    /** `'done' | 'running' | 'cancelled' | 'failed' | 'none'` for `record`. */
    function statusOf(record, id0 = identity(record)) {
        if (lookup(id0)) return 'done';
        if (current && current.key === id0.key && current.bytes === id0.bytes) return 'running';
        return state.get(id0.key) ?? 'none';
    }

    /** The cached result for `record`, or null (a hit is counted). */
    function peek(record, id0 = identity(record)) {
        const r = lookup(id0);
        if (r) counts.hits += 1;
        return r;
    }

    /** ⛓ Cancel = terminate the warm worker: the running record exports nothing and caches nothing. */
    function cancel() {
        if (!current) return false;
        const old = current;
        current = null;
        try { warm?.worker.terminate(); } catch { /* gone */ }
        warm = null;
        counts.cancels += 1;
        state.set(old.key, 'cancelled');
        cancelledShownOnce = old.key;
        old.run.cancel();
        return true;
    }

    /* ── the maze set binding's two functions (`mazeSetLab.mazeSetBindings({exportDerivations})`) ── */

    const pendingForm = (record, deps, error) => ({
        ...authoringAtlasOf(record, deps),
        derivation: { rooms: [], notes: [], handRules: [], refused: error },
    });

    /** ⛓ The report's/targets' atlas: the worker's result, or the authoring atlas carrying the pending state. */
    function deriveAtlasOf(record, deps = {}) {
        const id0 = identity(record); // ⛓ ONE canonical stringify per call (js-40: the main-thread cost)
        const hit = peek(record, id0);
        if (hit) return hit;
        counts.misses += 1;
        const s = statusOf(record, id0);
        if (s === 'none') request(record, id0);
        return pendingForm(record, deps, s === 'failed' ? failedError(id0) : new MazeExportPendingError(s === 'cancelled' ? 'cancelled' : 'pending'));
    }

    const failedError = (id0) => new MazeExportPendingError('failed', failures.get(id0.key));

    /**
     * ⛓ The compile: from the worker's result (`rulesJsonOf`'s `derived`), or the pending state thrown. A REPORT after
     * a Cancel shows "Stopped" ONCE (the page re-runs REPORT right after Cancel), then the next one starts again.
     */
    function rulesJsonOfSession(session, deps = {}, opts = {}) {
        const record = session.record();
        const id0 = identity(record);
        const hit = peek(record, id0);
        if (hit) return rulesJsonOf(session, deps, { ...opts, derived: hit });
        const s = statusOf(record, id0);
        if (s === 'cancelled' && cancelledShownOnce === id0.key) {
            cancelledShownOnce = null;
            throw new MazeExportPendingError('cancelled');
        }
        if (s === 'failed' && cancelledShownOnce !== id0.key) {
            cancelledShownOnce = id0.key; // ⛓ shown once, then REPORT tries again
            throw failedError(id0);
        }
        request(record, id0);
        throw new MazeExportPendingError('pending');
    }

    return {
        peek, statusOf, request, cancel, deriveAtlasOf, rulesJsonOf: rulesJsonOfSession,
        keyOf: (record) => identity(record).key,
        /** The running run's latest counts (`{r, R, room, step, s?, S?, i?, I?}` or null) and seconds, or null. */
        progress: () => (current ? { progress: current.progress, seconds: (clock() - current.startedAt) / 1000 } : null),
        /** The failure sentence for `record`'s run, or null. */
        failureOf: (record) => {
            const id0 = identity(record);
            return state.get(id0.key) === 'failed' ? failedError(id0).message : null;
        },
        /** Is a run going? */
        running: () => current !== null,
        readout: () => ({ ...counts, cached: cache.size, running: current ? current.key : null }),
        dispose() {
            if (current) current.run.cancel();
            current = null;
            try { warm?.worker.terminate(); } catch { /* gone */ }
            warm = null;
            cache.clear();
        },
    };
}
