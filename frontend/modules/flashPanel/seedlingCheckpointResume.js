/**
 * ⛓⛓ seedling-checkpoint-resume (S2 of the Seedling checkpoints plan; ⚖ the maintainer 2026-12-04: "Recorded first",
 * "JS now, wasm later"; the parked RE2 follow-up "AP start = saved position", ⚖ "Progress now, position next")
 * — RESUME A JS CHECKPOINT WITH THE AP SIDE AND THE REGION BINDING FOLLOWING. DORMANT in the UI: no button calls it
 * yet (S3 adds the Checkpoints section and the recorder); the in-app rows drive it.
 *
 * THE RECORD (one place; S3's recorder writes exactly this):
 *   kind          'seedling-checkpoint-record'
 *   version       `CHECKPOINT_RECORD_VERSION`
 *   ap            { checked: [location names], events: [the event locations among them], regionId, arrivedFrom }
 *                 — the state manager's checked set and the binding's AP region (and its "came from") at the arrival
 *   cp            `jsRuntimeCore.exportCheckpoint()` taken after the glue's arrival boot (S1 as-built: NOT on regionMove)
 *   mountKey      the panel's `_apLoadKey` (the `seedlingMountKey` the AP load read): the seed, slot and level set
 *   stagingDigest the arrival staging's digest (`arrivalStagingDigest()`, = `cp.digest`)
 *   firstRequestDigest?  the first solve request after the arrival (`solveRequestIdentity`, hashed by the recorder)
 *   firstTarget?  the first Playback Bot walkTo target after the arrival ({kind, name|x,y})
 *
 * THE ORDER (`RESUME_STEPS`), and why it cannot race:
 *   1. refuse  — every refusal is decided BEFORE anything is written: another mount, not the JS runtime, a walk or goal
 *                in flight, a swap of the binding in flight, a checkpoint the runtime would refuse, AP checks the
 *                checkpoint does not hold (a resume cannot uncheck). Nothing changes on a refusal.
 *   2. ap      — the checked locations into the state manager: item locations through `user:locationCheck` (the
 *                game's own report, so a connected client sends them and a local one applies them, and the items they
 *                hold reach the game through the adapter's inventory queue — the path every delivery takes, no grant);
 *                event locations through the glue's local event check. Waited on: the snapshot holds every one.
 *                IN PASSES, until settled (⚖ the maintainer 2026-12-07, "Retry until settled"): the record's `checked` is
 *                SORTED, not an accessible order, so a check whose gating event/item sorts later is rejected
 *                `not_accessible` on a fresh page. Each pass sends the names still missing from the snapshot (never one
 *                already checked), pings the worker, and waits until a new name lands or all have (ceiling
 *                `settleMs`); the passes stop at a pass that lands none new, or after checks + 1 passes. Order-free,
 *                no record change: old saves resume too. Only a refusal's final pass costs the full `settleMs`.
 *   3. items   — the page's item flags, keys and totems equal the checkpoint's, the adapter's invoke queue is empty
 *                and the page has drained at least once since (two ticks). ⛔ Before the boot: a delivery that landed
 *                after `restoreCheckpoint` would be a live delivery into the restored run (its request would differ).
 *   4. arrival — `glue.resumeArrival`: the AP move (no door, never the start hop), and AT ITS LOAD the binding armed
 *                for the checkpoint's constructor and `restoreCheckpoint(cp)` booting there synchronously — one turn,
 *                so no position read, level report or teleport falls between the region and the boot.
 *   5. events  — the glue's `syncEventsFromGame` ran after the boot (restored clears collect their events).
 *   6. report  — `{ok, digest, stagingMatches, firstRequestDigest, firstTarget}`.
 * "Use the save" ON: the restore writes the RE2 ledgers and announces the change, so the save records the resumed
 * state as usual (the plan's §4: the resume overrides the restored save); the RE2 format is untouched.
 */

import { stagingForCompare } from '../seedlingDemo/stagingCompareOrder.js';

/** The record's own kind and version (S3 inherits them). */
export const CHECKPOINT_RECORD_KIND = 'seedling-checkpoint-record';
export const CHECKPOINT_RECORD_VERSION = 1;
/**
 * The runtime checkpoint this record wraps (`jsRuntimeCore.JS_CHECKPOINT_KIND` / `JS_CHECKPOINT_VERSION`). Restated,
 * not imported: the host must not load the JS model (the bundle); `seedlingCheckpointResume.test.js` pins the two equal.
 */
export const RUNTIME_CHECKPOINT_KIND = 'seedling-js-checkpoint';
export const RUNTIME_CHECKPOINT_VERSION = 1;

export const RESUME_STEPS = Object.freeze(['refuse', 'ap', 'items', 'arrival', 'events', 'report']);

/** How long each settle waits before it names what did not settle. */
export const RESUME_SETTLE_MS = 15000;

const isCtor = (c) => !!c && [c.level, c.x, c.y].every(Number.isInteger);
const names = (list) => Array.isArray(list) && list.every((n) => typeof n === 'string' && n.length > 0);

/** A record from what a recorder read at an arrival (copies; pure). */
export function makeCheckpointRecord({ ap, cp, mountKey, stagingDigest = null, firstRequestDigest = null, firstTarget = null }) {
    const record = {
        kind: CHECKPOINT_RECORD_KIND,
        version: CHECKPOINT_RECORD_VERSION,
        ap: {
            checked: [...(ap?.checked ?? [])].sort(),
            events: [...(ap?.events ?? [])].sort(),
            regionId: ap?.regionId ?? null,
            arrivedFrom: ap?.arrivedFrom ? { ...ap.arrivedFrom } : null,
        },
        cp: cp ? JSON.parse(JSON.stringify(cp)) : null,
        mountKey: mountKey ?? null,
        stagingDigest: stagingDigest ?? cp?.digest ?? null,
    };
    if (firstRequestDigest) record.firstRequestDigest = firstRequestDigest;
    if (firstTarget) record.firstTarget = { ...firstTarget };
    return record;
}

/** Why `record` is not a resumable record, or null (its own shape only; pure). */
export function checkpointRecordRefusal(record) {
    if (!record || typeof record !== 'object') return 'the record is not an object';
    if (record.kind !== CHECKPOINT_RECORD_KIND) return `the record's kind is ${JSON.stringify(record.kind)}, not ${CHECKPOINT_RECORD_KIND}`;
    if (record.version !== CHECKPOINT_RECORD_VERSION) {
        return `the record is version ${JSON.stringify(record.version)}, this host reads ${CHECKPOINT_RECORD_VERSION}`;
    }
    if (typeof record.mountKey !== 'string' || !record.mountKey) return 'the record names no mount key';
    const ap = record.ap;
    if (!ap || typeof ap !== 'object') return 'the record has no AP state';
    if (!names(ap.checked)) return 'ap.checked must be a list of location names';
    if (!names(ap.events)) return 'ap.events must be a list of location names';
    const checked = new Set(ap.checked);
    const stray = ap.events.filter((e) => !checked.has(e));
    if (stray.length) return `ap.events names locations ap.checked does not hold (${stray.join(', ')})`;
    if (typeof ap.regionId !== 'string' || !ap.regionId) return 'ap.regionId names no region';
    const cp = record.cp;
    if (!cp || typeof cp !== 'object') return 'the record holds no runtime checkpoint';
    if (cp.kind !== RUNTIME_CHECKPOINT_KIND) return `the checkpoint's kind is ${JSON.stringify(cp.kind)}, not ${RUNTIME_CHECKPOINT_KIND}`;
    if (cp.version !== RUNTIME_CHECKPOINT_VERSION) {
        return `the checkpoint is version ${JSON.stringify(cp.version)}, this host reads ${RUNTIME_CHECKPOINT_VERSION}`;
    }
    if (!isCtor(cp.ctor)) return 'the checkpoint has no integer ctor {level, x, y}';
    if (!Number.isInteger(cp.rngState) || cp.rngState <= 0 || cp.rngState > 0x7FFFFFFF) {
        return `the checkpoint's rngState is not a stream state (${JSON.stringify(cp.rngState)})`;
    }
    if (!cp.flags || typeof cp.flags !== 'object') return 'the checkpoint carries no item flags';
    if (record.stagingDigest != null && typeof record.stagingDigest !== 'string') return 'stagingDigest must be a string';
    return null;
}

/** The checked set of a state-manager snapshot (an array or a Set). */
export function checkedOf(snapshot) {
    const c = snapshot?.checkedLocations;
    return new Set(Array.isArray(c) ? c : [...(c ?? [])]);
}

/**
 * ⛓ THE RECORDER'S AP TAP (S3 calls it at each arrival, after the glue's arrival boot): the state manager's checked
 * set, the game-state events among them (the glue's event collector's list), and the binding's region and "came from".
 */
export function apStateAtArrival({ snapshot, glue }) {
    const checked = [...checkedOf(snapshot)].sort();
    const eventNames = new Set((glue?.eventCollector?.getEvents?.() ?? []).map((e) => e?.location).filter(Boolean));
    return {
        checked,
        events: checked.filter((n) => eventNames.has(n)),
        regionId: glue?.binding?.region ?? null,
        arrivedFrom: glue?.binding?.arrivedFrom ? { ...glue.binding.arrivedFrom } : null,
    };
}

/** The JS page's core behind `panel`, or null. */
export function jsRuntimeOf(panel) {
    try { return panel?.adapter?._getWin?.()?.__seedlingJsRuntime ?? null; } catch { return null; }
}

/**
 * Why the resume cannot run HERE, now, or null — every input read, nothing written (pure over its arguments).
 * `checked` = the state manager's checked set now.
 */
export function resumeContextRefusal({ record, panel, runtime, glue, checked }) {
    if (!panel) return 'no Flash panel is open';
    if (panel.transport !== 'js') {
        return `the Flash panel runs the ${panel.transport ?? 'unknown'} runtime — a checkpoint resumes on the JS runtime only (⚖ "JS now, wasm later")`;
    }
    if (!panel._apLoadResult?.ok) return 'the panel\'s AP load has not finished (or was refused)';
    if (panel._apLoadKey !== record.mountKey) {
        return 'the checkpoint is for another mount (another seed, slot or level set): its mount key is not the one playing';
    }
    if (typeof runtime?.restoreCheckpoint !== 'function') return 'the JS page is not up (no restoreCheckpoint)';
    if (runtime.halted) return `the JS page is halted — ${runtime.halted.message ?? 'halted'}`;
    if (!glue) return 'no region glue';
    const state = runtime.playback?.state ?? null;
    if (glue.isBotWalking?.() === true || state === 'walking' || state === 'waiting') {
        return 'a Playback Bot walk is in flight — stop it before resuming';
    }
    if (runtime.tape?.armed) return 'a tape is armed on the JS page (its run would be replaced mid-stream)';
    const cp = record.cp;
    const here = runtime.mounted?.set?.set_id ?? null;
    if ((cp.set ?? null) !== here) return `the checkpoint is for level set ${cp.set ?? '(none)'}, and ${here ?? 'no set'} is mounted`;
    let room = null;
    try { room = runtime.roomRecord?.(cp.ctor.level) ?? null; } catch { room = null; }
    if (!room) return `the mounted rooms have no level ${cp.ctor.level}`;
    if (!glue.binding?.active) return 'another substrate owns the region (the binding is parked)';
    if (!glue.binding?.baselineSeen) return 'the game is not reporting yet';
    const marks = glue.swapState?.().marks ?? [];
    if (marks.length) return `a swap of the region binding is in flight (${marks.join(', ')})`;
    const want = new Set(record.ap.checked);
    const extra = [...(checked ?? [])].filter((n) => !want.has(n)).sort();
    if (extra.length) {
        return `the AP state already holds ${extra.length} check(s) the checkpoint does not (${extra.slice(0, 5).join(', ')}`
            + `${extra.length > 5 ? ', …' : ''}) — a resume cannot uncheck`;
    }
    return null;
}

/**
 * The page's item state matches the checkpoint's: every item flag equal, every key and totem held. `snap` is the
 * runtime's `bootSnapshot()` (copies, read-only). Returns the mismatches (empty = matched).
 */
export function itemMismatches(cp, flags, snap) {
    const out = [];
    for (const [k, v] of Object.entries(cp.flags ?? {})) if (flags?.[k] !== v) out.push(`flag ${k}: ${JSON.stringify(flags?.[k])} ≠ ${JSON.stringify(v)}`);
    const keys = new Set(snap?.keys ?? []);
    for (const k of cp.keys ?? []) if (!keys.has(k)) out.push(`key ${k}`);
    const totems = new Set(snap?.totems ?? []);
    for (const t of cp.totems ?? []) if (!totems.has(t)) out.push(`totem ${t}`);
    return out;
}

/**
 * ⛓ The first-solve-request identity a recorder hashes (`levelRun.digestOfText(canonicalDigestText(…))`): what the
 * solver is asked FROM and FOR — the staging, the goal, the request's settings. `perTick` and `live` are left out ON
 * PURPOSE: they are the ticks the page ran between the arrival boot and the ask, which is wall-clock (the JS page runs
 * at 30 × speed ticks a second whether or not a goal has come), so the same resume asked 30 ms later differs there and
 * nowhere else. A recorder logs their lengths beside the digest. The staging is read through `stagingForCompare`, as the
 * arrival's digest reads it: the order the slots were cleared in is not part of the identity.
 */
export function solveRequestIdentity(request) {
    if (!request) return null;
    const { staging = null, solverGoal = null, name = null, capabilities = null, scratchPersistence = null,
        equips = null, budgetWork = null, upgradeWindowWork = null } = request;
    return { staging: stagingForCompare(staging), solverGoal, name, capabilities, scratchPersistence, equips, budgetWork,
        upgradeWindowWork };
}

/** Poll `cond` on the event loop until true or `ms` passes. */
async function settle(cond, ms, now) {
    const t0 = now();
    for (;;) {
        let ok = false;
        try { ok = !!cond(); } catch { ok = false; }
        if (ok) return true;
        if (now() - t0 > ms) return false;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 50));
    }
}

/**
 * Resume `record` into `panel`'s JS page. `deps` (all optional; the app's own by default): `glue`, `runtime`,
 * `stateManager` (the proxy: `getLatestStateSnapshot`, `pingWorker`), `dispatcher`, `settleMs`, `now`.
 * @returns {Promise<{ok: true, digest, stagingMatches, firstRequestDigest, firstTarget, steps, landing}
 *   | {ok: false, reason, step, steps}>}
 */
export async function resumeSeedlingCheckpoint(panel, record, deps = {}) {
    const steps = [];
    const refuse = (reason, step) => ({ ok: false, reason, step, steps: [...steps] });
    const now = deps.now ?? (() => Date.now());
    const settleMs = deps.settleMs ?? RESUME_SETTLE_MS;
    const recordWhy = checkpointRecordRefusal(record);
    if (recordWhy) return refuse(recordWhy, 'refuse');
    let glue = deps.glue;
    let sm = deps.stateManager;
    if (glue === undefined || sm === undefined) {
        // lazily: a vitest of the pure parts never loads the panel's module graph
        if (glue === undefined) glue = (await import('./index.js')).getSeedlingRegionGlue?.() ?? null;
        if (sm === undefined) sm = (await import('../stateManager/index.js')).stateManagerProxySingleton ?? null;
    }
    const runtime = deps.runtime ?? jsRuntimeOf(panel);
    const snapshot = () => sm?.getLatestStateSnapshot?.() ?? null;
    const contextWhy = resumeContextRefusal({ record, panel, runtime, glue, checked: checkedOf(snapshot()) });
    if (contextWhy) return refuse(contextWhy, 'refuse');
    const dispatcher = deps.dispatcher ?? glue.getDispatcher?.() ?? null;
    if (!dispatcher?.publish) return refuse('no dispatcher', 'refuse');
    steps.push('refuse');

    // ── 2. the AP state ──────────────────────────────────────────────────────────
    const cp = record.cp;
    const events = new Set(record.ap.events);
    const sendChecks = async (names) => {
        for (const name of names) {
            if (events.has(name)) {
                try { await glue.collectEvent?.(name); } catch { /* the settle below names it */ }
            } else {
                dispatcher.publish('user:locationCheck', {
                    locationName: name, originator: 'FlashPanel', originalDOMEvent: false, reportedByGame: true,
                }, { initialTarget: 'bottom' });
            }
        }
    };
    const missingNow = () => {
        const have = checkedOf(snapshot());
        return record.ap.checked.filter((n) => !have.has(n));
    };
    // Passes until a fixed point: a pass that lands no new name (or every name landed). Bounded: each pass that
    // continues lands at least one name, so checks + 1 passes is a backstop that never cuts a progressing resume.
    const maxPasses = record.ap.checked.length + 1;
    let apSettled = false;
    for (let pass = 0; pass < maxPasses; pass += 1) {
        const missing = missingNow();
        if (!missing.length) { apSettled = true; break; }
        // eslint-disable-next-line no-await-in-loop
        await sendChecks(missing);
        // eslint-disable-next-line no-await-in-loop
        try { await sm?.pingWorker?.('checkpoint-resume', 5000); } catch { /* the settle below waits */ }
        // eslint-disable-next-line no-await-in-loop
        const progressed = await settle(() => missingNow().length < missing.length, settleMs, now);
        if (!progressed) break;
    }
    if (!apSettled) apSettled = missingNow().length === 0;
    if (!apSettled) {
        const now2 = checkedOf(snapshot());
        return refuse(`the AP state did not settle: ${record.ap.checked.filter((n) => !now2.has(n)).join(', ')} still unchecked `
            + '(the checks that did land stay; the game was not moved)', 'ap');
    }
    steps.push('ap');

    // ── 3. the items reach the page BEFORE the boot ─────────────────────────────
    const queued = () => (panel.adapter?.invokeQueue ?? []).filter((i) => i?.invocation).length;
    const itemsSettled = await settle(() => queued() === 0
        && itemMismatches(cp, runtime.flags, runtime.bootSnapshot?.()).length === 0, settleMs, now);
    if (!itemsSettled) {
        return refuse(`the page's items did not reach the checkpoint's: ${itemMismatches(cp, runtime.flags, runtime.bootSnapshot?.()).join('; ')
            || `${queued()} teleport(s) still queued`} (the AP state was applied; the game was not moved)`, 'items');
    }
    const drainedAt = runtime.ticks;
    await settle(() => runtime.ticks >= drainedAt + 2, settleMs, now);
    steps.push('items');

    // ── 4. the region and the boot, in one turn of the region load ──────────────
    const token = `resume-${now()}-${Math.random().toString(36).slice(2, 8)}`;
    const decision = glue.resumeArrival({
        region: record.ap.regionId,
        arrival: cp.ctor,
        arrivedFrom: record.ap.arrivedFrom ?? null,
        boot: () => runtime.restoreCheckpoint(cp),
        token,
    });
    if (!decision?.taken) return refuse(`${decision?.why ?? 'the glue declined'} (the AP state was applied; the game was not moved)`, 'arrival');
    const landed = await settle(() => glue.lastResume?.token === token, settleMs, now);
    if (!landed) return refuse(`the region load for "${record.ap.regionId}" never came (the AP state was applied; the game was not moved)`, 'arrival');
    const landing = glue.lastResume;
    if (!landing.booted?.ok) return refuse(`the checkpoint did not boot — ${landing.booted?.reason ?? 'no reason'}`, 'arrival');
    steps.push('arrival');

    // ── 5. the events the restored clears hold (read by the glue after the boot) ─
    try { await sm?.pingWorker?.('checkpoint-resume-events', 5000); } catch { /* best effort */ }
    steps.push('events');

    steps.push('report');
    const digest = landing.booted.digest ?? null;
    return {
        ok: true,
        digest,
        stagingMatches: record.stagingDigest ? digest === record.stagingDigest : null,
        firstRequestDigest: record.firstRequestDigest ?? null,
        firstTarget: record.firstTarget ?? null,
        steps: [...steps],
        landing: { region: landing.region, arrival: landing.arrival, teleport: landing.landing,
            pendingArrival: landing.pendingArrival, events: landing.events },
    };
}
