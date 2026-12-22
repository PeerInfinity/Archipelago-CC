/**
 * seedlingDemo/solveAheadPredict — **THE NEXT ROOM'S SOLVE REQUEST, PREDICTED FROM THE ROOM BEFORE'S PLAN** (slice
 * `seedling-solve-ahead`; the model half of `solveAheadCore.js`).
 *
 * The prediction REPLAYS the room before's plan in the model (`jsRuntimeSolver.replayTape`, called, never changed) and
 * reads the next room's request off the replayed run `R`. A prediction is only ever a CANDIDATE: the runtime adopts the
 * pre-solved answer only when the request it really sends equals the predicted one (`solveAheadCore.requestDiff`), so a
 * field predicted wrong costs the adopt of that room and nothing else.
 *
 *   - THE JS PAGE (`predictJsRequest`): a door crossing does NOT reboot the page's session (`jsRuntimeCore.tickOnce` →
 *     the run's own `transitions`), so the next room's request is the SAME staging with the plan's keys appended to
 *     the prefix (`perTick`), the equips the play makes at their prefix index, and `live` = the replayed run's digest.
 *     `rng.seed` does not move at a crossing (the page's stream steps only at a boot, `jsRuntimeCore.js` boot), so the
 *     JS check is exact in every field.
 *   - WASM (`predictWasmRequest`): every crossing is a new `Game.begin()` and a fresh ARRIVAL staging
 *     (`wasmArrival.stagingFromWasmArrival`). The predicted staging is the room before's with (fid-30's signed claim,
 *     2026-12-01, fields 1–4):
 *       boot         R's level and its world ctor (`R.worldCtor`: the spawn the crossing builds the player at);
 *       persistence  the room before's ∪ the clears R banked (`jsRuntimeCore.bankableClears`'s ledgers);
 *       save         keys ∪ R.keys, totem parts ∪ R's; seal parts unchanged (a chest's seal identity is the game's
 *                    sampler's — such a room mismatches by design);
 *       seam         items ∪ R.inventory's, `primary`/`secondary` R's, `time` the game's own seam oracle (`arrivalSeamTime`);
 *       inventory_slots R's; rng, pins and the rest carried.
 *     ⚖ option 2 — `rng.seed` is NOT predictable on wasm (measured: the game's stream moves 0–1296 draws per room), so
 *     `wasmIgnoreFor` lets the adopt check skip `staging.rng.seed` ONLY when no level the room's plan visits places a
 *     gameplay-draw entity (`solveAheadCore.gameplayDrawRoom`); the Owl's and the Tentacled Beast's rooms always solve
 *     live. ⛔ fid-30 (c): the adopt hands the engine the PLAN only; the tape is built from the engine's own arrival
 *     staging (the game's real rng), so the predicted seed never reaches a tape.
 *
 * Nothing here changes the solver or the model.
 */
import { liveOf, replayTape } from './jsRuntimeSolver.js';
import { composeBootStaging, foldRunFlags, foldRunSaves, runBankableClears, runSlotOrder, sealLogOf } from './jsRuntimeCore.js';
import { SeedlingRng } from './rng.js';
import { arrivalSolveRequest, arrivalSolverGoal } from './wasmArrival.js';
import { gameplayDrawRoom } from './solveAheadCore.js';
import { LOAD_FADE_FRAMES } from './gameClock.js';
import { BOOT_PRESWAP_FRAMES } from './r7Acceptance.js';

/** The plan's equips (`plan.equipsAt`: plan tick → slot) at their prefix index, merged over `base`; null = none. */
export function equipsAfter(base, plan, prefixLength) {
    const out = new Map(base instanceof Map ? base : []);
    const at = plan?.equipsAt;
    if (at instanceof Map) for (const [i, slot] of at) out.set(prefixLength + i, slot);
    return out.size ? out : (base ?? null);
}

/** The plan's key sets, appended to a prefix (fresh Sets: the request owns its own). */
const appendKeys = (prefix, plan) => [...(prefix ?? []).map((h) => new Set(h)), ...(plan?.solution ?? []).map((h) => new Set(h))];

/**
 * The JS page's next request. `ctx`: `{levelSource, roomRecord(level)}` (the page's own). Returns `{request}` or
 * `{stop: why}`.
 */
export function predictJsRequest(prev, plan, goal, { levelSource, roomRecord } = {}) {
    if (!prev?.staging || !plan?.solution) return { stop: 'no request or plan to predict from' };
    if (!levelSource) return { stop: 'no level source' };
    const perTick = appendKeys(prev.perTick, plan);
    const equips = equipsAfter(prev.equips, plan, (prev.perTick ?? []).length);
    const capabilities = Array.isArray(prev.capabilities) ? prev.capabilities : null;
    const R = replayTape({ staging: prev.staging, perTick, levelSource, scratchPersistence: prev.scratchPersistence === true,
        equips, capabilities });
    if (R.level !== goal.level) return { stop: `the plan ends in level ${R.level}, the next goal is in level ${goal.level}` };
    const record = roomRecord?.(goal.level) ?? null;
    const mapped = arrivalSolverGoal(goal, { staging: { boot: { level: goal.level } }, levelSource, record, run: R, capabilities });
    if (!mapped.goal) return { stop: `the solver has no goal for it: ${mapped.walker}` };
    const { live: _was, solverGoal: _g, perTick: _p, equips: _e, name: _n, ...rest } = prev;
    return { request: { ...rest, perTick, live: liveOf(R), solverGoal: mapped.goal, name: `js-runtime-L${goal.level}-${goal.kind}`,
        equips }, run: R };
}

/**
 * ⛓⛓ THE JS PAGE UNDER A HOST THAT RE-BOOTS EVERY ARRIVAL (the region glue: `seedlingRegionBinding._beginArrival` →
 * `new Game(level, x, y)` a few ticks after the game's own crossing; measured on seedling_atlas, every crossing). The
 * request the walker then sends is the BOOT's: a fresh staging (`jsRuntimeCore.boot` → `composeBootStaging`), no
 * prefix. Predicted from a COPY of the page's ledgers (`bootSnapshot()`; then, along the chain, the snapshot the
 * previous predicted boot leaves) folded with the replayed run `R` exactly as `boot()` folds the run it replaces:
 *   persistence  carried ∪ `runBankableClears(R)` (insertion order kept: the staging lists them in that order);
 *   flags        `foldRunFlags(flags, bootItems, R.inventory)`;
 *   keys         keys ∪ R.keys; totems / seal log `foldRunSaves` (from the chests already folded for this run);
 *   slots        `runSlotOrder(R, flags)`;  time  R's clock (`carriedClockOf`: `gameTime` once it stepped);
 *   rng.seed     the page stream's state, stepped once per predicted boot ON A CLONE (the page's stream is never
 *                advanced by a prediction);
 *   boot         the goal's level at R's world-ctor spawn: where the game's own crossing put the player, which on a
 *                vanilla-linked room IS the glue's landing (the door's return spawn). A host that lands elsewhere
 *                mismatches at `staging.boot.x/y`, by name.
 * R is the run AT the plan's last crossing into the goal's level: a pit plan's coast (descent, bounce) after it is
 * cut, because the host's re-boot replaces the run there and never plays it.
 * ⚠ The host's teleport lands k ≥ 0 ticks after the crossing (host timing), and `time` is R's clock at the crossing:
 * a k > 0 arrival mismatches at `staging.seam.time` (named). Nothing here skips it.
 */
const NEXT_BOOT_SNAPSHOT = new WeakMap();

/** `boot()`'s fold of a run it replaces, on a COPY of the page's ledgers. */
export function foldedBootLedgers(snap, R) {
    const flags = foldRunFlags(snap.flags, snap.bootItems, R.inventory ?? null);
    const carried = new Map(snap.carried.map((c) => [`${c.level}:${c.tag}`, { ...c }]));
    for (const c of runBankableClears(R)) carried.set(`${c.level}:${c.tag}`, c);
    const keys = new Set(snap.keys);
    for (const k of R.keys ?? []) if (Number.isInteger(k)) keys.add(k);
    const saves = R.saveState
        ? foldRunSaves({ sealSlots: snap.sealSlots, totems: snap.totems, earnedBefore: snap.sealsEarnedFolded }, R.saveState)
        : { sealSlots: [...snap.sealSlots], totems: new Set(snap.totems), earned: snap.sealsEarnedFolded };
    const slots = runSlotOrder(R, flags);
    const t = (R.ticksCompleted ?? 0) > 0 ? R.gameTime : null;
    const time = Number.isFinite(t) && t > 0 ? t : undefined;
    return { flags, carried, keys, saves, slots, time };
}

/** The JS page's next ARRIVAL-BOOT request. `ctx`: `{levelSource, roomRecord(level), pageSnapshot()}`. */
export function predictJsArrivalRequest(prev, plan, goal, { levelSource, roomRecord, pageSnapshot } = {}) {
    if (!prev?.staging || !plan?.solution) return { stop: 'no request or plan to predict from' };
    if (!levelSource) return { stop: 'no level source' };
    const snap = NEXT_BOOT_SNAPSHOT.get(prev) ?? pageSnapshot?.() ?? null;
    if (!snap) return { stop: 'no page snapshot' };
    if (snap.restorePending || snap.restoredSlots) return { stop: 'a restored save no boot has staged yet' };
    const capabilities = Array.isArray(prev.capabilities) ? prev.capabilities : null;
    const perTick = appendKeys(prev.perTick, plan);
    const replay = (keys) => replayTape({ staging: prev.staging, perTick: keys, levelSource,
        scratchPersistence: prev.scratchPersistence === true, equips: equipsAfter(prev.equips, plan, (prev.perTick ?? []).length),
        capabilities });
    let R = replay(perTick);
    if (R.level !== goal.level) return { stop: `the plan ends in level ${R.level}, the next goal is in level ${goal.level}` };
    // ⛓ CUT AT THE CROSSING (slice `seedling-arrival-seam-fix`): the host re-boots the arrival on the tick after the
    // game's own crossing (k = 0), so the run it replaces is the one AT the crossing. A door plan ends there; a pit plan
    // does not (`coastThroughTransport` plays the descent, and a bounce, 41 or 80 empty ticks in the new room), and the
    // live host never plays those ticks. Replay only up to the last crossing into the goal's level.
    const last = (R.transitions ?? []).at(-1);
    if (last?.to_level === goal.level && Number.isInteger(last.t) && last.t > 0 && last.t < (R.ticksCompleted ?? 0)) {
        R = replay(perTick.slice(0, last.t));
        if (R.level !== goal.level) return { stop: `the plan's crossing into level ${goal.level} does not replay to it` };
    }
    const ctor = R.worldCtor ?? null;
    if (!ctor) return { stop: 'the replayed crossing has no world ctor' };
    const led = foldedBootLedgers(snap, R);
    const rng = new SeedlingRng(snap.rngState);
    const staging = composeBootStaging({ boot: { level: goal.level, x: ctor.x, y: ctor.y }, flags: led.flags, time: led.time,
        rngSeed: rng.state, persistence: led.carried.values(), keys: led.keys, totems: led.saves.totems,
        sealParts: sealLogOf(led.saves.sealSlots), slots: led.slots, playerDamage: null });
    rng.next();
    const B = replayTape({ staging, perTick: [], levelSource, scratchPersistence: true, capabilities });
    const record = roomRecord?.(goal.level) ?? null;
    const mapped = arrivalSolverGoal(goal, { staging: { boot: { level: goal.level } }, levelSource, record, run: B, capabilities });
    if (!mapped.goal) return { stop: `the solver has no goal for it: ${mapped.walker}` };
    const { live: _was, solverGoal: _g, perTick: _p, equips: _e, name: _n, staging: _s, ...rest } = prev;
    const request = { ...rest, staging, perTick: [], live: liveOf(B), solverGoal: mapped.goal,
        name: `js-runtime-L${goal.level}-${goal.kind}`, scratchPersistence: true, equips: null };
    NEXT_BOOT_SNAPSHOT.set(request, {
        flags: led.flags, bootItems: { ...led.flags }, carried: [...led.carried.values()], keys: [...led.keys],
        totems: [...led.saves.totems], sealSlots: led.saves.sealSlots, sealsEarnedFolded: 0, rngState: rng.state,
        restorePending: false, restoredSlots: null, hasRun: true,
    });
    return { request, run: B };
}

/** The clears a replayed run banked (`jsRuntimeCore.bankableClears`'s ledgers; tag ≥ 0). */
export function bankableClearsOf(run) {
    return [...(run.earnedClears ?? []), ...(run.ledger?.('bankedClears') ?? []),
        ...(run.ledger?.('appliedTimedClears') ?? []), ...(run.scratchClears ?? [])]
        .filter((c) => Number.isInteger(c.tag) && c.tag >= 0).map((c) => ({ level: c.level, tag: c.tag }));
}

/** Sorted unique union of integer lists. */
const union = (a, b) => [...new Set([...(a ?? []), ...(b ?? [])])].filter(Number.isInteger).sort((x, y) => x - y);

/**
 * ⛓ FIELD 4 (`seam.time`), MEASURED (in-app, seedling_atlas on wasm; the engine's `arrivalClock.begin`, which IS the
 * arrival staging's `seam.time`, shift 0 throughout): the replayed run's `R.gameTime` at its crossing tick has
 * ALREADY counted the arriving world's room-load fade (its `deadFrameSpans` end on a `load` of LOAD_FADE_FRAMES at the
 * crossing), which the game's `Game.begin()` record has not, and the begin entry is one pre-swap frame on:
 *     arrival seam.time = R.gameTime − LOAD_FADE_FRAMES + BOOT_PRESWAP_FRAMES
 * Five arrivals, two runs, every one exact: 5157→5138 (L3→L2), 5226→5207 (L2→L0), 5407→5388 (L0→L86), and the same
 * three a run earlier (5155→5136, 5224→5205, 5405→5386). The constants are imported, never restated. Anything else
 * (no clock, the run not ending on its crossing, the last dead span not that load) → null: the staging keeps the room
 * before's time, and the adopt check names the field (a mismatch, never a guess).
 */
export function arrivalSeamTime(R) {
    const t = R?.gameTime;
    if (!Number.isFinite(t) || t <= 0) return null;
    const last = (R.transitions ?? []).at(-1);
    if (!Number.isInteger(last?.t) || last.t !== R.ticksCompleted) return null;
    const span = (R.deadFrameSpans ?? []).at(-1);
    if (span?.kind !== 'load' || span.frames !== LOAD_FADE_FRAMES) return null;
    return t - LOAD_FADE_FRAMES + BOOT_PRESWAP_FRAMES;
}

/**
 * The wasm arrival staging the game should build after `R` crossed into its level (see the header's field list).
 * `prev` = the room before's ARRIVAL staging.
 */
export function predictedArrivalStaging(prev, R) {
    const staging = structuredClone(prev);
    const ctor = R.worldCtor ?? null;
    staging.boot = { ...staging.boot, level: R.level, x: ctor?.x ?? R.state.x, y: ctor?.y ?? R.state.y };
    const have = new Set((staging.persistence ?? []).map((c) => `${c.level}:${c.tag}`));
    for (const c of bankableClearsOf(R)) {
        const k = `${c.level}:${c.tag}`;
        if (!have.has(k)) { have.add(k); staging.persistence.push({ level: c.level, tag: c.tag }); }
    }
    const ss = R.saveState ?? {};
    const totems = (ss.totem_parts ?? []).flatMap((v, i) => (v ? [i] : []));
    staging.save = { ...staging.save, keys: union(staging.save?.keys, R.keys), totem_parts: union(staging.save?.totem_parts, totems) };
    const inv = R.inventory ?? {};
    const items = { ...(staging.seam?.items ?? {}) };
    for (const k of Object.keys(items)) if (inv[k] === true) items[k] = true;
    staging.seam = { ...staging.seam, items };
    if (Number.isInteger(R.primary)) staging.seam.primary = R.primary;
    if (Number.isInteger(R.secondary)) staging.seam.secondary = R.secondary;
    const t = arrivalSeamTime(R);
    if (t !== null) staging.seam.time = t;
    if (Array.isArray(R.inventorySlots)) staging.inventory_slots = [...R.inventorySlots];
    return staging;
}

/**
 * The wasm engine's next ARRIVAL request. `ctx`: `{levelSource, records (Map level → record), capabilities}`.
 * Only an ARRIVAL request (`perTick: []`) is predicted: the room before's request must be one too.
 */
export function predictWasmRequest(prev, plan, goal, { levelSource, records, capabilities = null } = {}) {
    if (!prev?.staging || !plan?.solution) return { stop: 'no request or plan to predict from' };
    if ((prev.perTick ?? []).length !== 0) return { stop: 'the room before was a continuation (a held room), not an arrival' };
    const equips = equipsAfter(null, plan, 0);
    const R = replayTape({ staging: prev.staging, perTick: appendKeys([], plan), levelSource, scratchPersistence: true, equips, capabilities });
    if (R.level !== goal.level) return { stop: `the plan ends in level ${R.level}, the next goal is in level ${goal.level}` };
    const staging = predictedArrivalStaging(prev.staging, R);
    const record = records?.get?.(goal.level) ?? null;
    const mapped = arrivalSolverGoal(goal, { staging, levelSource, record, capabilities });
    if (!mapped.goal) return { stop: `the solver has no goal for it: ${mapped.walker}` };
    const request = arrivalSolveRequest({ staging, solverGoal: mapped.goal, levelSource, records, name: `wasm-${goal.kind}-${goal.level}`,
        scratchPersistence: true, capabilities });
    // the engine's own additions (`startSolve`): the passes and the work budgets, as the room before was asked
    // ⛓ seedling-held-retry-continue — and the first ask's `continueBudgetWork` (the JS page's), as the room before
    for (const k of ['passes', 'budgetWork', 'upgradeWindowWork', 'continueBudgetWork']) if (k in prev) request[k] = prev[k];
    return { request, run: R };
}

/** Every level a plan's rows stand in (its own room first). */
export function planLevels(plan) {
    return [...new Set((plan?.expected ?? []).map((r) => r?.level).filter(Number.isInteger))];
}

/**
 * ⚖ option 2 — the paths the WASM adopt check skips: `staging.rng.seed`, when NO level the ahead plan visits (and
 * not the request's own room) places a gameplay-draw entity. A room the records do not hold counts as one that draws.
 */
export function wasmIgnoreFor(request, plan, records) {
    const levels = new Set([request?.staging?.boot?.level, ...planLevels(plan)].filter(Number.isInteger));
    for (const l of levels) if (gameplayDrawRoom(records?.get?.(l) ?? null).draws) return [];
    return ['staging.rng.seed'];
}
