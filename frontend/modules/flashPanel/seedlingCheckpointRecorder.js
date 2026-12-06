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
 * A RESUME (`beginResume` → S2 → `markResumed(k, result)`) records nothing: the next arrival is #k+1 and replaces
 * #k+1 onward (⚖ §4); its first request and target fill the MATCH READOUT against #k's recorded ones instead.
 * A new recording (a fresh recorder: an AP load) keeps the stored set visible and replaces it from its first arrival.
 */
import { apStateAtArrival, checkedOf, makeCheckpointRecord, solveRequestIdentity } from './seedlingCheckpointResume.js';
import { replaceFrom } from './seedlingCheckpointStore.js';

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
 * @param {object} o.store       `createCheckpointStore({mountKey})`
 * @param {() => object|null} o.getSnapshot   the state manager's latest snapshot
 * @param {() => string|null} o.readRegion    gameState's current region
 * @param {() => object|null} [o.getBot]      the Playback Bot panel (its `_publishWalkTo` is observed)
 * @param {(identity: object) => Promise<string>} o.digestOf  `levelRun.digestOfText(canonicalDigestText(identity))`
 * @param {() => boolean} [o.enabled]         the Record setting
 * @param {{sphere?: Function, totalChecks?: Function, build?: Function}} [o.facts]  display facts at an arrival
 * @param {(state: object) => void} [o.onChange]
 */
export function createCheckpointRecorder({ runtime, glue, mountKey, store, getSnapshot, readRegion, getBot = () => null,
    digestOf, enabled = () => true, facts = {}, onChange = () => {}, log = () => {}, now = () => Date.now(),
    timers = globalThis, settleMs = RECORDER_SETTLE_MS, pollMs = RECORDER_POLL_MS } = {}) {
    let entries = store.load();
    /** How many stored entries the next arrival keeps (0 = a new recording replaces the set). */
    let cursor = 0;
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

    const state = () => ({ entries, cursor, readout, skips: skips.slice(-8), stats: { ...stats }, recording: enabled() });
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
        if (b.arrivedFrom === lastArrivedFrom) { skip(`boot ${boot.seq}: the same arrival re-booted (no crossing since #${cursor})`); changed(); return; }
        if (!enabled()) { lastArrivedFrom = b.arrivedFrom; skip(`boot ${boot.seq}: recording is off`); changed(); return; }
        const cp = runtime.exportCheckpoint?.() ?? null;
        if (!cp) { skip(`boot ${boot.seq}: the page has no checkpoint for it`); changed(); return; }
        const snapshot = getSnapshot?.() ?? null;
        const ap = apStateAtArrival({ snapshot, glue });
        const record = makeCheckpointRecord({ ap, cp, mountKey, stagingDigest: runtime.arrivalStagingDigest?.() ?? cp.digest ?? null });
        const index = Math.min(cursor, entries.length);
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
        entries = replaceFrom(entries, index, { record, info });
        cursor = entries.length;
        lastArrivedFrom = b.arrivedFrom;
        stats.recorded += 1;
        capture = { kind: 'record', index, boot, region: ap.regionId, markSeq: markSeqFor(), request: null, target: null };
        store.save(entries);
        log(`[checkpoints] #${index + 1} recorded: level ${cp.ctor.level} (${ap.regionId}), ${info.checks} check(s)`);
        changed();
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
            const e = entries[c.index];
            if (!e) return;
            const r = e.record;
            const record = makeCheckpointRecord({ ap: r.ap, cp: r.cp, mountKey: r.mountKey, stagingDigest: r.stagingDigest,
                firstRequestDigest: r.firstRequestDigest ?? c.request?.digest ?? null,
                firstTarget: r.firstTarget ?? c.target ?? null });
            const info = { ...e.info, firstRequestPerTick: e.info?.firstRequestPerTick ?? c.request?.perTick ?? null };
            entries = entries.map((x, i) => (i === c.index ? { record, info } : x));
            store.save(entries);
        } else if (readout) {
            const rec = entries[c.index]?.record ?? null;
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

    return {
        get entries() { return entries; },
        get cursor() { return cursor; },
        get readout() { return readout; },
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
         * The resume of #k landed (`result` = S2's `{ok: true, …}`): the next arrival is #k+1; this arrival's first
         * request and first target fill the match readout against #k's.
         */
        markResumed(k, result) {
            suspended = false;
            if (settleTimer !== null) { timers.clearTimeout(settleTimer); settleTimer = null; }
            cursor = Math.max(0, Math.min(k, entries.length));
            lastArrivedFrom = glue?.binding?.arrivedFrom;
            const rec = entries[k - 1]?.record ?? null;
            readout = {
                k,
                staging: { recorded: rec?.stagingDigest ?? null, seen: result?.digest ?? null, matches: result?.stagingMatches ?? null },
                request: { recorded: rec?.firstRequestDigest ?? null, seen: null, perTick: null, matches: null },
                target: { recorded: rec?.firstTarget ?? null, seen: null, matches: null },
            };
            capture = curBoot ? { kind: 'resume', index: k - 1, boot: curBoot, region: glue?.binding?.region ?? null,
                markSeq: markSeqFor(), request: null, target: null } : null;
            changed();
            void fill();
        },
        /** Replace the whole set (an import); the next arrival keeps all of it. */
        replaceAll(next) {
            entries = next.slice();
            cursor = entries.length;
            readout = null;
            store.save(entries);
            changed();
        },
        /** Forget the set (Clear): the key is removed, the next arrival is #1. */
        clear() {
            entries = [];
            cursor = 0;
            readout = null;
            capture = null;
            const r = store.clear();
            changed();
            return r;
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
