/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan) — **THE CHECKPOINT RECORDER**: every level
 * arrival of a JS-runtime game becomes a checkpoint (S2's record), kept in the room's set (`seedlingCheckpointStore`).
 * It READS the binding, the glue, the state manager and the page; it changes none of them.
 *
 * THE TAP — AFTER THE GLUE'S ARRIVAL BOOT, NEVER ON `regionMove` (S1/S2 as-built: a physical crossing does not boot the
 * JS page, so a checkpoint taken at the move is the PREVIOUS room's). A page `boot` (`runtime.onSaveChange('boot')`,
 * fired inside `boot()`) opens a settle; the arrival is recorded when, for that boot:
 *   · the page still runs it at its level (no later boot), `exportCheckpoint()` answers, and no tape is armed;
 *   · gameState's region = the binding's region, the binding is active (ours) and has no `pendingArrival`;
 *   · it is a NEW arrival: the binding's `arrivedFrom` is not the one already recorded (a W7 re-arrival or an in-place
 *     reboot re-boots the SAME arrival), and the binding did not arrive by the start hop (a new game's start and a
 *     Restart are not checkpoints: resuming one is a new game).
 * ⛓ "THE WALK IS RUNNING", for the recorder: the Playback Bot's walk (`glue.isBotWalking()`) or the page's own
 * (`playback.state` walking / waiting). It does NOT gate the recorder — every arrival of a walk is the point — and is
 * kept on the entry (`info.walking`) as information. (The RESUME's "no walk in flight" is S2's refusal; the Resume
 * button ends the walk first.)
 *
 * WHAT FOLLOWS THE ARRIVAL (filled into the record when it comes; the record is rebuilt by `makeCheckpointRecord`):
 *   · firstRequestDigest — the first `solveService.start(request)` after the boot whose staging boots at the boot's
 *     level, hashed over `solveRequestIdentity(request)` (⛔ never the whole request: `perTick`/`live` are wall-clock
 *     idle ticks). `perTick.length` is kept beside it (`info.firstRequestPerTick`).
 *   · firstTarget — the first Playback Bot `_publishWalkTo(target)` made IN the arrival's region since the previous
 *     arrival was recorded (the bot republishes its head on the crossing's `regionMove`, which can come just before
 *     the boot; and after a resume, Play publishes the same head in the same region). Taken before the bot's de-dupe.
 * A RESUME (`beginResume` → S2 → `markResumed(k, result, runId)`) records nothing; its first request and target fill
 * the MATCH READOUT against #k's recorded ones instead.
 * ⛓⛓ RUNS (seedling-checkpoints-idb; ⚖ the maintainer 2026-12-08 Q1 "Keep both" — nothing is erased until Clear checkpoints):
 *   · the room's runs are `runs`, NEWEST FIRST; `entries` is the newest run's (what the in-app rows read).
 *   · a recording (a fresh recorder: an AP load) opens a NEW run at its FIRST arrival — not before, so a load that
 *     records nothing adds no empty run; the stored runs stay as they were.
 *   · a walk resumed from run R's #k is a NEW run whose first entries are R's #1…#k (copies), then its own arrivals;
 *     R is not touched.
 *   · an import is a new run; Clear removes every run of the room.
 * ⛓⛓ THE LIMITS (seedling-checkpoints-limits; ⚖ the maintainer 2026-12-10, replacing "nothing is erased until Clear"): when a
 *   NEW run opens (its first arrival, or an import) the room's runs past the runs limit are deleted, then the rooms past
 *   the rooms limit (`limits()` → `{runs, rooms}`, 0 = no limit; `runsToDrop` / `roomsToDrop` in the store). The live run
 *   (`current`) and the loaded room are never deleted. `applyLimits()` does the same at once (a lowered limit). The
 *   in-memory runs are cut first, so a late fill of a deleted run writes nothing (`fill` checks `runs.includes`); the
 *   deletes queue behind the writes. A trim that deleted something leaves ONE note (`onNote`, and the log).
 * ⛓ THE LOAD GATE: the stored runs are read asynchronously (`store.load()`, started at create). Until that read
 * resolves NOTHING is written — an arrival meanwhile is recorded in memory, and when the read lands the stored runs are
 * put BELOW the runs this recorder opened, and those are written then. An arrival can never overwrite or hide a stored
 * run.
 */
import { apStateAtArrival, checkedOf, makeCheckpointRecord, solveRequestIdentity } from './seedlingCheckpointResume.js';
import { newRunId, replaceFrom, runsToDrop, trimNoteText } from './seedlingCheckpointStore.js';

/** How long an arrival boot may take to settle (the binding's arrival landing) before it is given up, named. */
export const RECORDER_SETTLE_MS = 10000;
export const RECORDER_POLL_MS = 100;
const PUBLISH_LOG_MAX = 64;

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/** The match readout's verdict on one field: true / false / null (nothing recorded or nothing seen yet). */
export function matchVerdict(recorded, seen) {
    if (recorded == null || seen == null) return null;
    return JSON.stringify(recorded) === JSON.stringify(seen);
}

/**
 * @param {object} o
 * @param {object} o.runtime     the JS page's core (`onSaveChange`, `exportCheckpoint`, `arrivalStagingDigest`, `run`, `playback`)
 * @param {object} o.glue        the Seedling region glue (`binding`, `isBotWalking`, `eventCollector`)
 * @param {string} o.mountKey    the panel's `_apLoadKey`
 * @param {object} o.store       `createCheckpointStore({mountKey})` (async `load`, `saveRun`, `clear`)
 * @param {() => object|null} o.getSnapshot   the state manager's latest snapshot
 * @param {() => string|null} o.readRegion    gameState's current region
 * @param {() => object|null} [o.getBot]      the Playback Bot panel (its `_publishWalkTo` is observed)
 * @param {(identity: object) => Promise<string>} o.digestOf  `levelRun.digestOfText(canonicalDigestText(identity))`
 * @param {() => boolean} [o.enabled]         the Record setting
 * @param {{sphere?: Function, totalChecks?: Function, build?: Function}} [o.facts]  display facts at an arrival
 * @param {(state: object) => void} [o.onChange]
 * @param {() => {runs?: number, rooms?: number}} [o.limits]  the runs / rooms limits (0 or absent = no limit)
 * @param {(note: string) => void} [o.onNote]  a trim that deleted something: its one note
 */
export function createCheckpointRecorder({ runtime, glue, mountKey, store, getSnapshot, readRegion, getBot = () => null,
    digestOf, enabled = () => true, facts = {}, onChange = () => {}, log = () => {}, now = () => Date.now(),
    limits = () => ({}), onNote = () => {},
    timers = globalThis, settleMs = RECORDER_SETTLE_MS, pollMs = RECORDER_POLL_MS } = {}) {
    /** The room's runs, newest first: `[{id, startedAt, entries}]`. */
    let runs = [];
    /** The run this recording appends to (null: the next arrival opens a new run). */
    let current = null;
    /** The entries a new run starts with (a resume from #k: the resumed run's #1…#k). */
    let prefix = [];
    /** ⛓ THE LOAD GATE: false until the stored runs were read; the runs written meanwhile wait in `dirty`. */
    let loaded = false;
    const dirty = new Set();
    /** ⛓ THE LIMITS: a run opened before the load gate opened — the trim waits for the read. */
    let pendingTrim = false;
    let trimmed = Promise.resolve(null);
    let lastNote = '';
    let lastError = null;
    let lastArrivedFrom;
    let bootSeq = 0;
    let curBoot = null;
    let settleTimer = null;
    let suspended = false;
    let disposed = false;
    let publishSeq = 0;
    const publishes = [];
    /** What the next request / target fill: `{kind: 'record'|'resume', index, boot, region, markSeq, request, target}`. */
    let capture = null;
    let readout = null;
    const skips = [];
    const stats = { boots: 0, recorded: 0, skipped: 0, requests: 0, targets: 0 };

    const newest = () => runs[0]?.entries ?? [];
    const state = () => ({ runs, entries: newest(), current: current?.id ?? null, loaded, lastError, readout, lastNote,
        skips: skips.slice(-8), stats: { ...stats }, recording: enabled() });
    const save = (run) => {
        if (!run) return;
        if (!loaded) { dirty.add(run); return; }
        void store.saveRun(run);
    };
    const runById = (id) => runs.find((r) => r.id === id) ?? null;

    const limitOf = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
    /**
     * ⛓ THE LIMITS — delete the runs of this room past the runs limit (never `current`), then (`rooms`) the rooms past
     * the rooms limit (never this one). Answers `{runs, rooms, note}` (deleted counts), or null before the load gate.
     */
    async function trimNow({ rooms = true } = {}) {
        if (disposed) return null;
        if (!loaded) { pendingTrim = true; return null; }
        const lim = limits() ?? {};
        const keepRuns = limitOf(lim.runs);
        const keepRooms = limitOf(lim.rooms);
        const drop = runsToDrop(runs, keepRuns, current?.id ?? null);
        if (drop.length) {
            runs = runs.filter((r) => !drop.includes(r.id));
            for (const r of [...dirty]) if (drop.includes(r.id)) dirty.delete(r);
            changed();
        }
        const [, nRooms] = await Promise.all([store.deleteRuns(drop), rooms ? store.trimRooms(keepRooms) : 0]);
        const note = trimNoteText({ runs: drop.length, runsLimit: keepRuns, rooms: nRooms, roomsLimit: keepRooms });
        if (note) {
            lastNote = note;
            log(`[checkpoints] ${note}`);
            try { onNote(note); } catch (err) { log(`[checkpoints] a note listener threw: ${err.message}`, 'error'); }
            changed();
        }
        return { runs: drop.length, rooms: nRooms, note };
    }
    const trim = (o) => { trimmed = trimNow(o); return trimmed; };

    const changed = () => { try { onChange(state()); } catch (err) { log(`[checkpoints] a listener threw: ${err.message}`, 'error'); } };
    const skip = (why) => {
        stats.skipped += 1;
        skips.push({ t: now(), why });
        if (skips.length > 32) skips.shift();
    };
    const walking = () => glue?.isBotWalking?.() === true || ['walking', 'waiting'].includes(runtime?.playback?.state);

    // ── the taps (installed once; they observe and pass every call through) ────────────────────────────────
    const svc = runtime?.playback?.solveService ?? null;
    const origStart = svc?.start;
    const startTap = svc && typeof origStart === 'function'
        ? function start(req, ...rest) { try { onRequest(req); } catch { /* observing only */ } return origStart.call(this, req, ...rest); }
        : null;
    if (startTap) svc.start = startTap;
    const tappedBots = new Map();
    function tapBot() {
        const bot = getBot?.() ?? null;
        if (!bot || tappedBots.has(bot) || typeof bot._publishWalkTo !== 'function') return;
        const orig = bot._publishWalkTo;
        const tap = function publish(target, ...rest) {
            try { onPublish(target); } catch { /* observing only */ }
            return orig.call(this, target, ...rest);
        };
        bot._publishWalkTo = tap;
        tappedBots.set(bot, { orig, tap });
    }
    tapBot();

    function onRequest(req) {
        if (disposed || !curBoot || curBoot.request) return;
        if ((req?.staging?.boot?.level ?? null) !== curBoot.level) return;
        stats.requests += 1;
        curBoot.request = { identity: clone(solveRequestIdentity(req)), perTick: req?.perTick?.length ?? null, digest: null };
        void fill();
    }

    function onPublish(target) {
        if (disposed || !target) return;
        stats.targets += 1;
        publishSeq += 1;
        publishes.push({ seq: publishSeq, region: readRegion?.() ?? null, target: clone(target) });
        if (publishes.length > PUBLISH_LOG_MAX) publishes.shift();
        void fill();
    }

    const off = runtime?.onSaveChange?.((why) => {
        if (why !== 'boot' || disposed) return;
        tapBot();
        bootSeq += 1;
        stats.boots += 1;
        curBoot = { seq: bootSeq, level: runtime.run?.level ?? null, request: null };
        if (!suspended) scheduleSettle(curBoot, now());
    }) ?? (() => {});

    // ── the settle ───────────────────────────────────────────────────────────────────────────────────────────
    function scheduleSettle(boot, t0) {
        if (settleTimer !== null) timers.clearTimeout(settleTimer);
        settleTimer = timers.setTimeout(() => { settleTimer = null; trySettle(boot, t0); }, pollMs);
    }

    /** Why `boot` is not (yet) a settled arrival, or null. */
    function unsettled(boot) {
        if (boot !== curBoot) return 'a later boot replaced it';
        if (runtime.halted) return 'the page is halted';
        if (runtime.tape?.armed) return 'a tape is armed';
        if ((runtime.run?.level ?? null) !== boot.level) return `the page left level ${boot.level}`;
        const b = glue?.binding;
        if (!b?.active) return 'the binding is parked (another substrate owns the region)';
        if (b.pendingArrival) return 'the binding\'s arrival has not landed';
        if (!b.region || readRegion?.() !== b.region) return `gameState (${readRegion?.()}) is not the binding's region (${b.region})`;
        return null;
    }

    function trySettle(boot, t0) {
        if (disposed || suspended) return;
        const why = unsettled(boot);
        if (why) {
            if (why === 'a later boot replaced it') return;
            if (now() - t0 > settleMs) { skip(`boot ${boot.seq} at level ${boot.level} never settled: ${why}`); changed(); return; }
            scheduleSettle(boot, t0);
            return;
        }
        arrive(boot);
    }

    function arrive(boot) {
        const b = glue.binding;
        if (b.arrivedByStartHop) { lastArrivedFrom = b.arrivedFrom; skip(`boot ${boot.seq}: the start hop (a new game or a Restart) is not a checkpoint`); changed(); return; }
        if (b.arrivedFrom === lastArrivedFrom) { skip(`boot ${boot.seq}: the same arrival re-booted (no crossing since the last record)`); changed(); return; }
        if (!enabled()) { lastArrivedFrom = b.arrivedFrom; skip(`boot ${boot.seq}: recording is off`); changed(); return; }
        const cp = runtime.exportCheckpoint?.() ?? null;
        if (!cp) { skip(`boot ${boot.seq}: the page has no checkpoint for it`); changed(); return; }
        const snapshot = getSnapshot?.() ?? null;
        const ap = apStateAtArrival({ snapshot, glue });
        const record = makeCheckpointRecord({ ap, cp, mountKey, stagingDigest: runtime.arrivalStagingDigest?.() ?? cp.digest ?? null });
        let opened = false;
        if (!current) {
            current = { id: newRunId(runs, now()), startedAt: new Date(now()).toISOString(), entries: prefix.slice() };
            prefix = [];
            runs = [current, ...runs];
            opened = true;
        }
        const run = current;
        const index = run.entries.length;
        const info = {
            n: index + 1,
            level: cp.ctor.level,
            region: ap.regionId,
            checks: checkedOf(snapshot).size,
            total: safe(facts.totalChecks),
            sphere: safe(facts.sphere),
            clock: cp.time ?? null,
            build: safe(facts.build),
            at: new Date(now()).toISOString(),
            walking: walking(),
            firstRequestPerTick: null,
        };
        run.entries = replaceFrom(run.entries, index, { record, info });
        lastArrivedFrom = b.arrivedFrom;
        stats.recorded += 1;
        capture = { kind: 'record', run, index, boot, region: ap.regionId, markSeq: markSeqFor(), request: null, target: null };
        save(run);
        log(`[checkpoints] #${index + 1} recorded (run ${run.id}): level ${cp.ctor.level} (${ap.regionId}), ${info.checks} check(s)`);
        changed();
        if (opened) void trim();
        void fill();
    }

    /**
     * The publish sequence a capture counts from: publishes made in `region` since the previous arrival's mark. The
     * crossing's own republish may precede the boot, so the window opens at the previous mark, not at this boot.
     */
    let lastMark = 0;
    function markSeqFor() {
        const from = lastMark;
        lastMark = publishSeq;
        return from;
    }

    function safe(fn) { try { return typeof fn === 'function' ? (fn() ?? null) : null; } catch { return null; } }

    // ── filling what follows the arrival ─────────────────────────────────────────────────────────────────────
    async function fill() {
        const c = capture;
        if (!c) return;
        let moved = false;
        if (!c.target) {
            const p = publishes.find((x) => x.seq > c.markSeq && x.region === c.region);
            if (p) { c.target = p.target; moved = true; }
        }
        if (!c.request && !c.requestPending && c.boot.request) {
            // the digest first, THEN the field: a fill that runs meanwhile must not close the capture on a request
            // whose digest is still being computed
            c.requestPending = true;
            const req = c.boot.request;
            if (!req.digest) {
                try { req.digest = await digestOf(req.identity); } catch (err) { req.digest = `error: ${err.message}`; }
            }
            c.request = req;
            c.requestPending = false;
            moved = true;
        }
        if (!moved || capture !== c || disposed) return;
        if (c.kind === 'record') {
            const e = c.run.entries[c.index];
            if (!e || !runs.includes(c.run)) return;
            const r = e.record;
            const record = makeCheckpointRecord({ ap: r.ap, cp: r.cp, mountKey: r.mountKey, stagingDigest: r.stagingDigest,
                firstRequestDigest: r.firstRequestDigest ?? c.request?.digest ?? null,
                firstTarget: r.firstTarget ?? c.target ?? null });
            const info = { ...e.info, firstRequestPerTick: e.info?.firstRequestPerTick ?? c.request?.perTick ?? null };
            c.run.entries = c.run.entries.map((x, i) => (i === c.index ? { record, info } : x));
            save(c.run);
        } else if (readout) {
            const rec = c.run?.entries[c.index]?.record ?? null;
            if (c.request) {
                readout.request = { recorded: rec?.firstRequestDigest ?? null, seen: c.request.digest, perTick: c.request.perTick,
                    matches: matchVerdict(rec?.firstRequestDigest ?? null, c.request.digest) };
            }
            if (c.target) {
                readout.target = { recorded: rec?.firstTarget ?? null, seen: c.target,
                    matches: matchVerdict(rec?.firstTarget ?? null, c.target) };
            }
        }
        if (c.request && c.target) capture = null;
        changed();
    }

    // ⛓ THE LOAD GATE — read the stored runs; until then nothing is written
    const whenLoaded = Promise.resolve().then(() => store.load()).catch((err) => {
        log(`[checkpoints] the stored runs were not read: ${err?.message ?? err}`, 'error');
        return [];
    }).then((stored) => {
        lastError = store.lastError ?? null;
        if (disposed) return;
        // a run opened meanwhile shares an id with a stored one only by the clock: it moves to a free id (never the
        // stored run, which stays as it was)
        for (const r of runs) if (stored.some((x) => x.id === r.id)) r.id = newRunId([...stored, ...runs], r.id);
        runs = [...runs, ...stored].sort((x, y) => y.id - x.id);
        loaded = true;
        for (const r of dirty) if (runs.includes(r)) void store.saveRun(r);
        dirty.clear();
        changed();
        if (pendingTrim) { pendingTrim = false; void trim(); }
    });

    return {
        get runs() { return runs; },
        /** The newest run's entries (the one a walk is recording, or the last one stored). */
        get entries() { return newest(); },
        get loaded() { return loaded; },
        whenLoaded,
        get readout() { return readout; },
        /** The last trim's promise (`{runs, rooms, note}` or null) — what a test awaits after a new run. */
        get trimmed() { return trimmed; },
        get lastNote() { return lastNote; },
        /** ⛓ THE LIMITS — a limit changed (lowered): trim this room's runs and the rooms across the database at once. */
        applyLimits() { return trim(); },
        get stats() { return { ...stats }; },
        get skips() { return skips.slice(); },
        state,
        /** A resume is starting: its boot is not an arrival to record. */
        beginResume() {
            suspended = true;
            if (settleTimer !== null) { timers.clearTimeout(settleTimer); settleTimer = null; }
        },
        /** The resume refused (or threw): record on as before. */
        abortResume() {
            suspended = false;
            if (glue?.binding) lastArrivedFrom = glue.binding.arrivedFrom;
        },
        /**
         * The resume of run `runId`'s #k landed (`result` = S2's `{ok: true, …}`): the next arrival opens a NEW run that
         * starts with that run's #1…#k (the resumed run is not touched); this arrival's first request and first target
         * fill the match readout against #k's.
         */
        markResumed(k, result, runId = runs[0]?.id) {
            suspended = false;
            if (settleTimer !== null) { timers.clearTimeout(settleTimer); settleTimer = null; }
            const from = runById(runId);
            const kk = Math.max(0, Math.min(k, from?.entries.length ?? 0));
            prefix = (from?.entries ?? []).slice(0, kk).map((e) => clone(e));
            current = null;
            lastArrivedFrom = glue?.binding?.arrivedFrom;
            const rec = from?.entries[k - 1]?.record ?? null;
            readout = {
                k,
                runId: from?.id ?? null,
                staging: { recorded: rec?.stagingDigest ?? null, seen: result?.digest ?? null, matches: result?.stagingMatches ?? null },
                request: { recorded: rec?.firstRequestDigest ?? null, seen: null, perTick: null, matches: null },
                target: { recorded: rec?.firstTarget ?? null, seen: null, matches: null },
            };
            capture = curBoot ? { kind: 'resume', run: from, index: k - 1, boot: curBoot, region: glue?.binding?.region ?? null,
                markSeq: markSeqFor(), request: null, target: null } : null;
            changed();
            void fill();
        },
        /** An import: a NEW run holding `next` (nothing is replaced); the recording goes on in its own run. */
        addRun(next) {
            const run = { id: newRunId(runs, now()), startedAt: new Date(now()).toISOString(), entries: next.slice() };
            runs = [run, ...runs];
            save(run);
            changed();
            void trim();
            return run;
        },
        /** Clear checkpoints: every run of the room is deleted; the next arrival opens run #1 of an empty room. */
        async clear() {
            await whenLoaded;
            runs = [];
            current = null;
            prefix = [];
            readout = null;
            capture = null;
            changed();
            return store.clear();
        },
        /** The database was deleted elsewhere (the Storage panel): forget the runs, write nothing. */
        forget() {
            runs = [];
            current = null;
            prefix = [];
            readout = null;
            capture = null;
            changed();
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            if (settleTimer !== null) { timers.clearTimeout(settleTimer); settleTimer = null; }
            off();
            if (startTap && svc.start === startTap) svc.start = origStart;
            for (const [bot, { orig, tap }] of tappedBots) if (bot._publishWalkTo === tap) bot._publishWalkTo = orig;
            tappedBots.clear();
        },
    };
}
