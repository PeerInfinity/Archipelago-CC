/**
 * pitLandingPick — ⛓⛓⛓ SEEDLING HAMMER-PHASE L16 PIT: A PIT CROSSING WHOSE LANDING IS HIT TAKES A SIBLING PIT TILE
 * OF THE SAME LEVEL WHOSE LANDING IS CLEAR (`PIT_LANDING_PICK`, ON by default since the speed-pit flip).
 *
 * ⚖ The user approved the slice on 2026-12-07 (*"Measure other pit tiles (Recommended)"*): measure first; a rung only
 * if a clear tile exists, switch OFF. Report: `CC/docs/cloud-reports/seedling-hammer-l16-pit.md`.
 *
 * THE GAME FACT (`Player.checkFallingInPit`, `Player.as:481-506`; `playerPhysicsV2`'s THE PIT TRANSPORT): every pit of a
 * level falls to the same level (its one `control` block), and the landing is the pit tile's centre less the block's
 * offset, snapped to a tile. So two pit tiles of one level are the same crossing with DIFFERENT landing tiles. The
 * arrival is a new `Game`, so the destination's bodies start from their spawns whatever tick the fall began, and the
 * descent and bounce are fixed-length with no input: a chaser that reaches the landing tile in those ticks hits the
 * player on the landing tick, and neither the drop tick nor any key after the swap changes that. Only the TILE does.
 *
 * MEASURED (the report § 3): L16's seven pit tiles, route steps 24 and 141, the model and the wasm game agreeing on all
 * 14 tapes — three landings are hit (by `bob@96,32` or `bob@112,80`), four are clear.
 *
 * ON: `solveSegment`'s `reach-pit` goal (solverBot, the one call site), when the segment has a rewind (`forkRun`):
 *   1. the goal's own pit, as today (`execReachPit`);
 *   2. if that attempt billed a hit IN THE DESTINATION LEVEL (`landingHits`: the hit came after the swap), each
 *      SIBLING (`pitLandingSiblings`: another pit tile of the level that `fallDestination` sends to the same level;
 *      nearest the goal tile first, at most `maxSiblings`) is tried from the same tick on the rewind: its walk, its
 *      fall, its coast, exactly the goal's executor with the sibling's tile;
 *   3. a sibling is ACCEPTABLE when its attempt solved, billed no hit at all from the rewind tick on, ended in the goal's
 *      destination level, and its landing reaches the goal's own landing tile by a static tile path in that level
 *      (`planTilePath`) — the same place for every later goal, by the planner's own map;
 *   4. the acceptable sibling to drive (`pickPitLanding`): one whose landing stays clear for `settleTicks` idle ticks on
 *      a fork (the next leg's first ticks, not this goal's) first, then the fewest ticks, then the sibling order; none
 *      → the goal's own attempt stands, byte-identical to OFF.
 * The reach-pit record of a picked sibling carries `landingPick: {goal, tile, hits, tried}`.
 *
 * No-hit logic: a sibling that bills a hit is never taken. Nothing here reads a level, a coordinate or a class name:
 * the level's own pit tiles, its control block, the run's own hit ledger.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (solverBot), i.e. the page's SOLVE WORKER and node. Since the PIT PIN slice
 * the page's MAIN thread reads it too (`pitLandingPickMapperOn`, through `solverEnvChannel.pageSolverEnvSwitchOn`,
 * YETI-TALK's pattern): the source guard's producer runs in the goal mapper. One URL entry
 * (`?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1`) turned both sides on together while it shipped OFF.
 * `withPitLandingPick(enabled, fn)` for a row or a witness. OFF nothing here is read.
 *
 * ⚖ ON BY DEFAULT since the speed-pit flip (the maintainer 2026-12-16, slice `seedling-hammer-flip-speed-pit`; the
 * maintainer's ruling: the swap is allowed only where both tiles lead to the same place, which the PIN below holds for
 * every committed world). The opt-out is the TALK / ROCKLOCK flips' pattern, so the page's two threads agree:
 * `SEEDLING_PIT_LANDING_PICK=0` opts a node process out; `?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=0` opts the page
 * out on BOTH threads — the worker through its env (`solverEnvShim.js`) and its own URL, the main thread through
 * `pageSolverEnvSwitchOff` (read at load by the switch itself and again by `pitLandingPickMapperOn`).
 *
 * ⛓⛓ PIT PIN + SOURCE GUARD (slice `seedling-hammer-pit-pin`; ⚖ the user, 2026-12-08: *"CI pin now, channel later"*;
 * report `CC/docs/cloud-reports/seedling-hammer-pit-pin.md`). Two halves:
 *   - THE PIN (`pitLandingTargetPin.test.js`, default tier): in every committed rules file, all the pit exits of one
 *     source LEVEL go to one AP region. The rung never reads the AP target; the pin is why it does not need to. A per-seed
 *     pit shuffle (pits entering ER scope, the APWorld's GER included) is not a committed world, so the pin cannot see
 *     it: that is the trigger to build the target channel (`seedling-hammer-pit-guard.md` § 4) before this switch may
 *     stay ON.
 *   - THE SOURCE GUARD (here, ON only): a sibling is tried only when its pit tile belongs to an AP pit exit that leaves
 *     from the SAME source sub-region as the goal's exit, and goes to the same target. The solver has no sub-region data
 *     (`run.world` has none, and the atlas partition marks pit tiles `.`), so the producers write it on the goal:
 *     `goal.pitSiblings = [[tx, ty], …]` (`pitSiblingTiles` over `pitExitRows(rules)`), the survey from its rules and
 *     the page's mapper from the playback map's `pitExits`. Written only when ON. A goal WITHOUT the field gets no
 *     sibling at all (stricter): the goal's own attempt stands, as OFF.
 */

import { pageSolverEnvSwitchOff, pageSolverEnvSwitchOn } from './solverEnvChannel.js';

export const PIT_LANDING_PICK = {
    enabled: globalThis.process?.env?.SEEDLING_PIT_LANDING_PICK !== '0' && !pageSolverEnvSwitchOff('SEEDLING_PIT_LANDING_PICK'),
    /** the sibling pit tiles tried at most */
    maxSiblings: 8,
    /** the landing's look-ahead: idle ticks after the landing, on a fork, whose hits rank a sibling LAST */
    settleTicks: 60,
    /** ⛓ PIT RUNG BUDGET: each sibling attempt runs on a share of the units its pass has left (`pitSiblingShare`) */
    siblingBudget: true,
    /**
     * ⛓ PIT HITLESS COST (slice `seedling-hammer-pit-cost`): the picked sibling's try is KEPT and replayed key for key
     * (`run.advance`, no search) instead of searched again, so no share is kept back for a second search.
     */
    reuseTry: true,
    /**
     * ⛓ PIT HITLESS COST: a rung that found no acceptable sibling while a sibling ran over its share (`starved`) marks its
     * pass's answer `pitStarved` and the pass row `limit: 'budget'`: the page takes the held retry (`pitStarvedRetryAsks`)
     * instead of playing the hit plan provisionally.
     */
    starvedRetry: true,
};
export const PIT_LANDING_PICK_DEFAULT = true;

/**
 * The instrument (ON only): `asked` (a landing hit seen), `tried` (sibling attempts), `picked`, `sourceRefused` (sibling
 * tiles the source guard dropped: another source sub-region or target, or a goal with no `pitSiblings`), and the last
 * 32 rows.
 */
export const PIT_LANDING_PICK_COUNTS = { asked: 0, tried: 0, picked: 0, sourceRefused: 0, starved: 0, replayed: 0, rows: [] };

export function resetPitLandingPickCounts() {
    PIT_LANDING_PICK_COUNTS.sourceRefused = 0;
    PIT_LANDING_PICK_COUNTS.asked = 0;
    PIT_LANDING_PICK_COUNTS.tried = 0;
    PIT_LANDING_PICK_COUNTS.picked = 0;
    PIT_LANDING_PICK_COUNTS.starved = 0;
    PIT_LANDING_PICK_COUNTS.replayed = 0;
    PIT_LANDING_PICK_COUNTS.rows.length = 0;
}

export function notePitLandingPick(row) {
    PIT_LANDING_PICK_COUNTS.rows.push(row);
    if (PIT_LANDING_PICK_COUNTS.rows.length > 32) PIT_LANDING_PICK_COUNTS.rows.shift();
}

/** Run `fn` with `PIT_LANDING_PICK` set to `enabled`, restoring the previous value (`withWandChaserWindow`'s shape). */
export function withPitLandingPick(enabled, fn) {
    const was = PIT_LANDING_PICK.enabled;
    PIT_LANDING_PICK.enabled = enabled === true;
    const restore = () => { PIT_LANDING_PICK.enabled = was; };
    try {
        const out = fn();
        if (out && typeof out.then === 'function') return out.finally(restore);
        restore();
        return out;
    } catch (e) {
        restore();
        throw e;
    }
}

/**
 * The hits of `hits` (a `playerHits` ledger) from index `from` on that landed in `level` — the destination's, i.e.
 * after the swap. Each as `{t, level, source, id}`.
 */
export function landingHits(hits, from, level) {
    return (hits ?? []).slice(from).filter((h) => h.level === level)
        .map((h) => ({ t: h.t, level: h.level, source: h.source ?? null, id: h.id ?? null }));
}

/**
 * The sibling pit tiles of `world` for a crossing aimed at `goalPit` (`{tx, ty}`): every OTHER pit tile whose
 * `fallTo(centre)` names the same level as the goal's (`fallTo` throws or returns null for a lethal pit: skipped),
 * ordered by distance from the goal tile, then `ty`, then `tx` (a fixed order: an emitted tape is an artifact), at most
 * `max` of them. Returns `{tx, ty, cx, cy}` rows.
 *
 * ⛓ SOURCE GUARD: `allow` (`pitSiblingAllow(goal)`, a Set of `"tx,ty"`) keeps only the tiles it names, BEFORE the
 * `max` cut; each tile it drops counts in `sourceRefused`. `null` (the default) filters nothing.
 */
export function pitLandingSiblings(world, goalPit, fallTo, max = PIT_LANDING_PICK.maxSiblings, allow = null) {
    const tiles = world?.pitTiles ?? [];
    const centre = (p) => ({ x: p.rect.x + p.rect.w / 2, y: p.rect.y + p.rect.h / 2 });
    const levelOf = (p) => {
        try { return fallTo(centre(p)) ?? null; } catch { return null; }
    };
    const own = tiles.find((p) => p.tx === goalPit.tx && p.ty === goalPit.ty);
    if (!own) return [];
    const to = levelOf(own);
    if (to === null) return [];
    const same = tiles.filter((p) => !(p.tx === goalPit.tx && p.ty === goalPit.ty) && levelOf(p) === to);
    const kept = allow === null ? same : same.filter((p) => allow.has(`${p.tx},${p.ty}`));
    PIT_LANDING_PICK_COUNTS.sourceRefused += same.length - kept.length;
    return kept
        .map((p) => ({ tx: p.tx, ty: p.ty, ...(({ x, y }) => ({ cx: x, cy: y }))(centre(p)),
            d: Math.hypot(p.tx - goalPit.tx, p.ty - goalPit.ty) }))
        .sort((a, b) => a.d - b.d || a.ty - b.ty || a.tx - b.tx)
        .slice(0, Math.max(0, max | 0))
        .map(({ tx, ty, cx, cy }) => ({ tx, ty, cx, cy }));
}

/**
 * ⛓⛓ PIT RUNG BUDGET (slice `seedling-hammer-pit-budget`, inside this switch) — the units ONE sibling attempt may spend:
 * an equal share of `left` (what the pass's deadline has left, `shouldStop.unitsLeft()`) among the `remaining` siblings
 * (this one included) plus ONE share kept back, so the redrive of whichever sibling is picked fits what is left after the
 * last try (a try that fits its share never shrinks the next one, and the redrive replays a try that fit its own share;
 * a try cut at its share overruns it only by the one ask each deadline site makes before it latches). A sibling over
 * its share is a failed try; the goal's own attempt stands. `left === null` (no deadline, or one that does not say: the
 * in-place service, node, every committed solve) → `null`, uncapped — the rung exactly as before. So is
 * `siblingBudget: false` (a row's mutant). A count, never the clock.
 */
export function pitSiblingShare(left, remaining) {
    if (!PIT_LANDING_PICK.siblingBudget || left === null || left === undefined || !Number.isFinite(left)) return null;
    // ⛓ PIT HITLESS COST (`reuseTry`): the pick replays its kept try (no second search), so no share is kept back for
    // it; the pass's LAST unit is never shared out, so a share's cut (one ask past it) is never the caller's own trip
    if (PIT_LANDING_PICK.reuseTry) return Math.floor(Math.max(0, left - 1) / Math.max(1, remaining | 0));
    return Math.floor(Math.max(0, left) / (Math.max(1, remaining | 0) + 1));
}

/**
 * ⛓⛓ PIT HITLESS COST (slice `seedling-hammer-pit-cost`, inside this switch) — was this rung STARVED: no sibling was
 * picked (or the pick's replay failed) while at least one try ran over its share (`overShare`)? Then the hit plan in
 * hand is what the budget left, not the rung's answer. `tries` are the rung's note rows.
 */
export function pitRungStarved(tries) {
    return PIT_LANDING_PICK.starvedRetry && (tries ?? []).some((r) => r.overShare === true);
}

/**
 * ⛓ PIT HITLESS COST — a pass answer the rung marked starved (`pitStarved`) is not a final word: the held retry runs that
 * pass again (`jsRuntimeSolveService`'s `answered`, `hammerHitPlanRetryRows.answeredOf`). Read on the page's MAIN thread
 * (the switch through `pitLandingPickMapperOn`: `pageSolverEnvSwitchOn`, YETI-TALK's pattern). OFF → false.
 */
export function pitStarvedHeldOpen(answer, scope = globalThis) {
    return answer?.ok === true && answer.pitStarved === true && PIT_LANDING_PICK.starvedRetry && pitLandingPickMapperOn(scope);
}

/** ⛓ PIT HITLESS COST — `wasmPlayback.expiryAction`: a budget-cut plan the rung marked starved asks the held retry. MAIN thread. */
export function pitStarvedRetryAsks(answer, scope = globalThis) {
    return pitStarvedHeldOpen(answer, scope) && answer.kind !== 'divergence';
}

/**
 * The attempt of `tries` (`{ok, ticks, settleHits}` rows, in sibling order) to drive: acceptable (`ok`) only; one whose
 * idle look-ahead stays clear (`settleHits === 0`) before one that does not; then the fewest ticks; then the first.
 * Null when none is acceptable.
 */
export function pickPitLanding(tries) {
    const rank = (r) => [r.settleHits === 0 ? 0 : 1, r.ticks];
    let best = null;
    for (const r of tries) {
        if (!r.ok) continue;
        if (best === null) { best = r; continue; }
        const [a0, a1] = rank(r);
        const [b0, b1] = rank(best);
        if (a0 < b0 || (a0 === b0 && a1 < b1)) best = r;
    }
    return best;
}

// ─────────────────────────────────────────────────────────────────────
// ⛓⛓ PIT PIN + SOURCE GUARD — the AP side of a pit tile (slice `seedling-hammer-pit-pin`)
// ─────────────────────────────────────────────────────────────────────

/** The atlas pit id of a sidecar exit row (`out_pit_<x>_<y>`: `exit_id`, or `atlas_exit_id` in the per-level shape), or null. */
function pitIdOf(e) {
    return [e?.atlas_exit_id, e?.exit_id].find((x) => typeof x === 'string' && x.startsWith('out_pit_')) ?? null;
}

/** A sidecar exit row's pit tiles as `[tx, ty]` pairs: `exit_tiles`, else the per-level shape's `{x, y}`. */
function pitTilesOf(e) {
    if (Array.isArray(e?.exit_tiles) && e.exit_tiles.length > 0) return e.exit_tiles.map(([tx, ty]) => [tx, ty]);
    if (Number.isInteger(e?.x) && Number.isInteger(e?.y)) return [[e.x, e.y]];
    return [];
}

/**
 * Every AP PIT exit of a rules file's slot `player`, read off the data alone: each `preset_sidecars` exit row whose atlas
 * id is `out_pit_*` (one row per AP exit name; the first row of a name wins), joined BY NAME to the AP region that owns
 * that exit (`rules.regions[player][source].exits[]`). Returns `{name, pit, level, source, target, tiles}` rows.
 * STRICT: `source`/`target` are null when no region (or more than one) owns the name, and `target` is null when the
 * sidecar's own `targetRegion` disagrees with the region exit's `connected_region`; a null refuses (`pitSiblingTiles`)
 * and fails the pin.
 */
export function pitExitRows(rules, player = '1') {
    const slot = String(player);
    const owner = new Map();
    for (const [source, region] of Object.entries(rules?.regions?.[slot] ?? {})) {
        for (const x of region?.exits ?? []) {
            owner.set(x.name, owner.has(x.name) ? null : { source, target: x.connected_region ?? null });
        }
    }
    const rows = new Map();
    for (const sidecar of Object.values(rules?.preset_sidecars?.[slot] ?? {})) {
        const payload = sidecar?.playable_payload;
        for (const e of payload?.exits ?? []) {
            const pit = pitIdOf(e);
            const name = e?.exitName ?? null;
            if (pit === null || name === null || rows.has(name)) continue;
            const o = owner.get(name) ?? null;
            const agrees = o !== null && (e.targetRegion === undefined || e.targetRegion === null || e.targetRegion === o.target);
            rows.set(name, { name, pit, level: payload.level ?? null, source: o?.source ?? null,
                target: agrees ? o.target : null, tiles: pitTilesOf(e) });
        }
    }
    return [...rows.values()];
}

/**
 * The pit tiles a crossing through the AP exit `exitName` may take instead (its own included): the tiles of every pit
 * exit in `rows` (`pitExitRows`) with the SAME source region, level and target as that exit. `[]` (no sibling) when the
 * name is not a pit row or its source or target did not resolve — stricter.
 */
export function pitSiblingTiles(rows, exitName) {
    const own = (rows ?? []).find((r) => r.name === exitName);
    if (!own || own.source === null || own.target === null) return [];
    return rows.filter((r) => r.source === own.source && r.target === own.target && r.level === own.level)
        .flatMap((r) => r.tiles.map(([tx, ty]) => [tx, ty]));
}

/** The rung's filter for `goal` (ON): a Set of `"tx,ty"` from `goal.pitSiblings`; no field → an EMPTY set (refuse all). */
export function pitSiblingAllow(goal) {
    return new Set(Array.isArray(goal?.pitSiblings) ? goal.pitSiblings.map(([tx, ty]) => `${tx},${ty}`) : []);
}

/**
 * The goal MAPPER's switch read (the page's MAIN thread; node and the worker read the env through the switch itself):
 * `PIT_LANDING_PICK.enabled` (ON by default), or `SEEDLING_PIT_LANDING_PICK=1` in `scope`'s `?seedlingSolverEnv=`; and
 * never when that URL says `SEEDLING_PIT_LANDING_PICK=0` (the opt-out, so the mapper agrees with the worker).
 */
export function pitLandingPickMapperOn(scope = globalThis) {
    return (PIT_LANDING_PICK.enabled || pageSolverEnvSwitchOn('SEEDLING_PIT_LANDING_PICK', scope))
        && !pageSolverEnvSwitchOff('SEEDLING_PIT_LANDING_PICK', scope);
}

/** The playback map's field (ON only): `{pitExits: pitExitRows(rules, player)}`; OFF `{}` (the map byte-identical). */
export function pitExitsField(rules, player, scope = globalThis) {
    return pitLandingPickMapperOn(scope) ? { pitExits: pitExitRows(rules, player) } : {};
}

/** An exit goal's field: `{pitSiblings}` from a playback map's `pitExits` (present only ON); none → `{}`. */
export function pitSiblingsField(pitExits, exitName) {
    return Array.isArray(pitExits) ? { pitSiblings: pitSiblingTiles(pitExits, exitName) } : {};
}

/**
 * The NODE producers' field (the survey's reach-pit push, the bare pass's exit goal; slice `seedling-hammer-bare-pit`):
 * ON `{pitSiblings}` for the AP exit `exitName`, read off `rules` (`pitExitRows` → `pitSiblingTiles`); OFF `{}`. Reads the
 * switch itself (node / the worker), not the page URL: the page's mapper goes through `pitExitsField` instead.
 */
export function pitSiblingsFromRules(rules, exitName, player = '1') {
    return PIT_LANDING_PICK.enabled ? pitSiblingsField(pitExitRows(rules, player), exitName) : {};
}
