/**
 * bulbShove — ⛓⛓⛓ SEEDLING HAMMER-PHASE BULB SHOVE: A SHIELD BUMP THAT PUTS A BODY INTO TERRAIN THAT KILLS IT
 * (`BULB_SHOVE`, ON by default since 2026-12-16).
 *
 * ⚖ The user approved the slice on 2026-12-04 (*"Bulb shove/lure (Recommended)"*): the END survey's step 195 (L74,
 * the Darkshield, then `teleporter@16,144`) refuses on the planner's "different connected components", and the GAME
 * leaves that room hitless without the Dark Suit (the rules arc's knockback witness, `b-bulldoze-w.route-prefix`:
 * the side shield bumps the Bulb into the natural lava beside the corridor, where it DROWNS and writes nothing).
 *
 * MEASURED at this slice's base (report `seedling-hammer-bulb-shove.md` §3): the solver's own drive kills the Bulb
 * on the corridor's one-tile choke, so its death-lava cuts the exit. Nothing in the ladder plans the bump.
 *
 * ON: a ladder rung, asked before BAIT for the body the ladder would remove (`removable[0]`), when the player holds
 * a shield, the shield's bump moves the body's class (`chaserKnocksBack`) and some tile within `reach` of the body
 * is terrain that kills its class (the caller's `terrainKills`, `Enemy.update`'s switch). It previews each of the
 * eight held key sets (`PROGRAMS`: the four facings and the four diagonals) on a FORK of the segment: hold the set
 * until the body is dying, destroyed or gone (at most `holdTicks`), then hold nothing until it is gone (at most
 * `settleTicks`). A program is kept only when the fork took no hit and no death, crossed no door, the body is gone,
 * and the caller's `corridorFrom(fork)` still plans the goal (so a death-tile that cuts the way is refused, and a
 * drowning, which writes nothing, is the clean case). The shortest kept program is driven on the live run, tick by
 * tick, and the drive is checked against the preview (same tick count, body gone, no hit): a disagreement refuses.
 *
 * Nothing here reads a level, a coordinate or a class name: the body's class flags, the world's tiles, the run.
 *
 * ⚖ ON BY DEFAULT since the maintainer's 2026-12-16 ruling (with `AXE_HUB_HUG`, the L74/L75 pair): it lands ON only if no
 * route of the sweeps and surveys is lost and no new hit appears (the node measures: report `seedling-hammer-l74-l75.md`).
 * That report found the rung losing L40 page requests (a preview's throw and a null fork ended the solve; its previews
 * spent the budget the solving rungs needed). ⛓ SHOVE BOUND (⚖ the maintainer, 2026-12-16: *"Stop the crashes and limit
 * how much work a shove may use"*; report `seedling-hammer-shove-bound.md`) fixes the crashes and bounds the work:
 * `deriveHazardShove`'s docblock, `pushesToward`, `BULB_SHOVE.share` and the rung's pool in solverBot (`shovePoolOf`).
 * `SEEDLING_BULB_SHOVE=0` turns it OFF in a node process.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_BULB_SHOVE=0`) is the whole
 * page wiring. `withBulbShove(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

export const BULB_SHOVE = {
    enabled: globalThis.process?.env?.SEEDLING_BULB_SHOVE !== '0',
    /** tiles (Chebyshev) from the body's tile within which a killing tile makes the rung worth asking */
    reach: 2,
    /** the hold phase's bound, and the wait for the body's removal after it */
    holdTicks: 120,
    settleTicks: 120,
    /**
     * ⛓ SHOVE BOUND (c): the fraction of the units left at the rung's first ask in a request that all its asks in that
     * request may spend (`bulbShovePool`); null = uncapped. MEASURED (report `seedling-hammer-shove-bound.md` § 2):
     * every kept ask of the measurement spends at most 180 units, which a 2560 request's pool (~510) holds with room;
     * the chest from L39 at 5233 solves OFF in 1899 of 2560, and its pool (502) stays inside the 661 it has spare.
     * The trade: no share fits both a 640 try (a 180-unit kept ask needs 0.28 of its ~636) and the chest (661/2511 =
     * 0.26 at most). 0.2 keeps the chest; the L74 asks whose kept ask costs more than a 640 pool (127) solve at the held
     * 2560 retry instead (same report, § 3: no L74 solve lost, two L75 legs after such a retry refuse at their clock).
     */
    share: 0.2,
    /** ⛓ SHOVE BOUND (a): preview only the programs that walk toward the body (`pushesToward`); false = all eight */
    towardOnly: true,
};
export const BULB_SHOVE_DEFAULT = true;

/**
 * ⛓ SHOVE BOUND (c) — the units the rung may spend over ALL its asks in one request (its passes share the pool,
 * solverBot `shovePoolOf`): `share` of what the pass's deadline had left (`left`, `shouldStop.unitsLeft()`) when the
 * rung was first asked in the request, floored. `left` null (no deadline, or one that does not say: node, the surveys,
 * every committed solve) or `share` null: uncapped.
 */
export function bulbShovePool(left) {
    const f = BULB_SHOVE.share;
    if (f === null || f === undefined || left === null || left === undefined || !Number.isFinite(left)) return null;
    return Math.floor(Math.max(0, left) * f);
}

/** The eight held sets, in a fixed order (an emitted tape is an artifact: no tie is broken by iteration order). */
export const PROGRAMS = Object.freeze([
    ['left'], ['right'], ['up'], ['down'],
    ['left', 'up'], ['left', 'down'], ['right', 'up'], ['right', 'down'],
].map((k) => Object.freeze(k)));

const NO_KEYS = new Set();

/**
 * The instrument (counts only where the rung is asked): `asked`, `previews`, `kept`, `driven`; `threw` the throws a
 * preview raised that refused its program (a crossed door into a level the request's atlas lacks, a model limit, a
 * plain bug — counted so a real bug stays visible); `deadline` the asks a stopped fork ended (the pass's deadline, or
 * the rung's pool: the caller tells them apart); `ruledOut` the programs not previewed because they walk away from the
 * body; `stancesRefused` the stances refused before any preview; `shareStops` the asks the pool stopped (the caller
 * counts them); and the last 32 decisions.
 */
export const BULB_SHOVE_COUNTS = {
    asked: 0, previews: 0, kept: 0, driven: 0, threw: 0, deadline: 0, ruledOut: 0, stancesRefused: 0, shareStops: 0, rows: [],
};

/**
 * ⛓ SHOVE BOUND — the measurement trace (`on: false`: nothing is written). One row per ask that reached the previews:
 * the body, the stances, each preview's program, ticks and verdict; the caller adds the work units the ask spent.
 */
export const BULB_SHOVE_TRACE = { on: false, rows: [] };

export function resetBulbShoveCounts() {
    BULB_SHOVE_COUNTS.asked = 0;
    BULB_SHOVE_COUNTS.previews = 0;
    BULB_SHOVE_COUNTS.kept = 0;
    BULB_SHOVE_COUNTS.driven = 0;
    BULB_SHOVE_COUNTS.threw = 0;
    BULB_SHOVE_COUNTS.deadline = 0;
    BULB_SHOVE_COUNTS.ruledOut = 0;
    BULB_SHOVE_COUNTS.stancesRefused = 0;
    BULB_SHOVE_COUNTS.shareStops = 0;
    BULB_SHOVE_COUNTS.rows.length = 0;
}

/** A caught preview throw's text, as a refusal carries it (its first line, bounded). */
function threwWhy(e) {
    BULB_SHOVE_COUNTS.threw += 1;
    const m = String(e?.message ?? e).split('\n')[0].slice(0, 160);
    return `the preview threw (${e?.name ?? 'Error'}: ${m})`;
}

function note(row) {
    BULB_SHOVE_COUNTS.rows.push(row);
    if (BULB_SHOVE_COUNTS.rows.length > 32) BULB_SHOVE_COUNTS.rows.shift();
}

/** Run `fn` with `BULB_SHOVE` set to `enabled`, restoring the previous value (`withWalkBladeArm`'s shape). */
export function withBulbShove(enabled, fn) {
    const was = BULB_SHOVE.enabled;
    BULB_SHOVE.enabled = enabled === true;
    const restore = () => { BULB_SHOVE.enabled = was; };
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

/** Run `fn` with BULB_SHOVE's parameters `params` set (e.g. `{share: null}`), restoring them (a row's or a probe's). */
export function withBulbShoveParams(params, fn) {
    const was = Object.fromEntries(Object.keys(params).map((k) => [k, BULB_SHOVE[k]]));
    Object.assign(BULB_SHOVE, params);
    const restore = () => { Object.assign(BULB_SHOVE, was); };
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

const TILE = 16;

/** The body's live row in `run`, or null once it is gone. */
function bodyIn(run, id) {
    const c = (run.entities('chasers') ?? []).find((x) => x.id === id);
    return c && !c.removed ? c : null;
}

/** Is the body done moving under the player's hand — dying, destroyed (a terrain death) or gone? */
function bodyDone(run, id) {
    const c = bodyIn(run, id);
    return c === null || c.destroy === true || c.dying === true || (c.bulbPhase ?? null) !== null;
}

/**
 * Why the rung does not apply to `body` on `run`, or null when it does (pure). `inventory`: the run's held items (the
 * caller's `run.progress('inventory')`); `terrainKills(t)`: does a tile of type `t` kill the body's class.
 */
export function shoveInapplicable(run, body, { inventory, knocksBack, terrainKills }) {
    const inv = inventory ?? {};
    if (!(inv.hasShield || inv.hasDarkShield)) return 'the player holds no shield, so no bump moves anything';
    if (!knocksBack) return `${body.id}'s class ignores \`knockback\` (an empty override): a bump moves nothing`;
    const c = bodyIn(run, body.id);
    if (!c) return `${body.id} is not a live chaser of this room`;
    const tx = Math.floor(c.x / TILE);
    const ty = Math.floor(c.y / TILE);
    const r = BULB_SHOVE.reach;
    const near = (run.world.walkableTiles ?? []).some((t) => Math.abs(t.tx - tx) <= r && Math.abs(t.ty - ty) <= r
        && terrainKills(t.t));
    if (!near) return `no tile within ${r} of ${body.id}'s tile (${tx},${ty}) is terrain that kills its class`;
    return null;
}

/** The ledgers a preview compares against: hits, deaths, tile writes and doors crossed so far on `f`. */
function ledgersOf(f) {
    return {
        hits: f.ledger('playerHits').length,
        deaths: f.ledger('playerDeaths').length,
        writes: f.world.tileWrites instanceof Map ? f.world.tileWrites.size : 0,
        doors: (f.transitions ?? []).length,
    };
}

/**
 * Preview one program on `f` (a fork at the live tick): replay `pre` (the approach's keys), hold `held` until the
 * body is done, then nothing until it is gone. Returns `{keys, ticks, outcome}` or `{why}`.
 * ⛓ SHOVE BOUND: `at` given = `f` is the approach's own fork, already walked through `pre` from the ledgers `at`
 * (the approach was checked clean: no hit, death or door, the body still live), so `pre` is not replayed again — the
 * same state a fresh fork reaches by replaying it, the model being deterministic.
 */
function previewProgram(f, id, pre, held, corridorFrom, keys = [], at = null) {
    const { hits: hits0, deaths: deaths0, writes: writes0 } = at ?? ledgersOf(f);
    const step = (h) => {
        keys.push(h);
        const { transition } = f.advance(h);
        if (transition) return 'crossed a door';
        if (f.ledger('playerHits').length !== hits0) return 'took a hit';
        if (f.ledger('playerDeaths').length !== deaths0) return 'died';
        return null;
    };
    if (at !== null) keys.push(...pre);
    else {
        for (const h of pre) {
            const bad = step(h);
            if (bad) return { why: `${bad} on the approach` };
        }
    }
    if (bodyDone(f, id)) return { why: 'the body was already dying or gone at the stance' };
    let i = 0;
    for (; i < BULB_SHOVE.holdTicks && !bodyDone(f, id); i += 1) {
        const bad = step(held);
        if (bad) return { why: `${bad} at hold tick ${i + 1}` };
    }
    if (!bodyDone(f, id)) return { why: `the body was neither dying nor gone after ${BULB_SHOVE.holdTicks} held ticks` };
    for (let j = 0; j < BULB_SHOVE.settleTicks && bodyIn(f, id) !== null; j += 1) {
        const bad = step(NO_KEYS);
        if (bad) return { why: `${bad} while the body's death played out` };
    }
    if (bodyIn(f, id) !== null) return { why: `the body was still in the room ${BULB_SHOVE.settleTicks} ticks on` };
    const writes = f.world.tileWrites instanceof Map ? f.world.tileWrites.size : 0;
    if (!corridorFrom(f)) {
        return { why: `the goal no longer plans from (${f.state.x.toFixed(1)},${f.state.y.toFixed(1)})`
            + (writes > writes0 ? ' (its death wrote a tile in the way)' : '') };
    }
    return { keys, ticks: keys.length, outcome: writes > writes0 ? 'killed, its tile off the way' : 'drowned, nothing written' };
}

const STEP = Object.freeze({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] });

/**
 * ⛓ SHOVE BOUND (a) — does holding `program` from (`fx`,`fy`) walk the player TOWARD the body `c` (pure)? The held
 * direction's dot product with the vector to the body is positive. A shove is the shield's bump, and the shield faces
 * the way the player walks, so a program that walks away from the body, or across its line, has nothing in front of
 * the shield. MEASURED (slice `seedling-hammer-shove-bound`, report § 2): over 282 asks and 7,946 previews (L40 and
 * L74) no kept program fails it; the smallest cosine among the 164 kept programs is 0.78.
 */
export function pushesToward(program, fx, fy, c) {
    if (!c || (c.x === fx && c.y === fy)) return true;
    let dx = 0;
    let dy = 0;
    for (const k of program) { dx += STEP[k][0]; dy += STEP[k][1]; }
    return (c.x - fx) * dx + (c.y - fy) * dy > 0;
}

/**
 * The stances a shove starts from (pure): the player where it stands (no approach), then the centre of every tile
 * within `reach` of the body's tile, other than the body's own, whose centre the planner admits (`standable(x, y)`),
 * row-major.
 */
export function shoveStances(run, body, standable) {
    const c = bodyIn(run, body.id);
    if (!c) return [];
    const bx = Math.floor(c.x / TILE);
    const by = Math.floor(c.y / TILE);
    const r = BULB_SHOVE.reach;
    const out = [null];
    const tiles = (run.world.walkableTiles ?? []).filter((t) => Math.abs(t.tx - bx) <= r && Math.abs(t.ty - by) <= r
        && !(t.tx === bx && t.ty === by) && standable(t.tx * TILE + TILE / 2, t.ty * TILE + TILE / 2));
    tiles.sort((a, b) => (a.ty - b.ty) || (a.tx - b.tx));
    for (const t of tiles) out.push({ x: t.tx * TILE + TILE / 2, y: t.ty * TILE + TILE / 2 });
    return out;
}

/**
 * The rung's derivation (ON only; the caller asks): `{keys, ticks, outcome, program, stance, why}` for the shortest
 * kept program, or `{keys: null, why}`. `inventory` the run's held items; `fork()` builds a fork at the live tick; `approach(f, stance)` walks the fork
 * there without striking (`{ok, keys}` | `{ok: false, why}`); `corridorFrom(run)` plans the goal; `standable(x, y)`.
 *
 * ⛓ SHOVE BOUND (slice `seedling-hammer-shove-bound`) — the two ways a preview used to end the whole solve:
 *   - `fork()` answers null once the pass's deadline has tripped (the caller asks the deadline first, as every fork
 *     caller in solverBot does, and the fork's own replay stops on it). Then the rung stops at once and answers
 *     `{keys: null, deadline: true, why}`: the caller ends the pass as a deadline, not as a plain refusal.
 *   - a throw inside a preview (the approach's walk, the program's advance, `corridorFrom`) refuses THAT program, its
 *     text in the refusal, counted in `threw` — unless `mayCatch(e)` says no: the caller's test that the throw is the
 *     pass's own deadline or a stop, which goes through. With no `mayCatch` nothing is caught (the rung as before).
 */
export function deriveHazardShove(run, body, {
    inventory, fork, knocksBack, terrainKills, corridorFrom, approach, standable, mayCatch = () => false,
}) {
    BULB_SHOVE_COUNTS.asked += 1;
    const no = shoveInapplicable(run, body, { inventory, knocksBack, terrainKills });
    if (no) {
        note({ t: run.ticksCompleted, level: run.level, id: body.id, refused: no });
        return { keys: null, why: no };
    }
    if (typeof fork !== 'function') return { keys: null, why: 'the segment has no fork to preview a shove on' };
    let best = null;
    const refused = [];
    let previews = 0;
    const c0 = bodyIn(run, body.id);
    const tr = BULB_SHOVE_TRACE.on ? { t: run.ticksCompleted, level: run.level, id: body.id, tag: body.tag ?? null,
        x: c0?.x ?? null, y: c0?.y ?? null, px: run.state?.x ?? null, py: run.state?.y ?? null, stances: [], previews: [],
        kill: c0 ? (run.world.walkableTiles ?? []).filter((t) => Math.abs(t.tx - Math.floor(c0.x / TILE)) <= BULB_SHOVE.reach
            && Math.abs(t.ty - Math.floor(c0.y / TILE)) <= BULB_SHOVE.reach && terrainKills(t.t)).map((t) => [t.tx, t.ty]) : [] }
        : null;
    if (tr) BULB_SHOVE_TRACE.rows.push(tr);
    const stopped = () => {
        BULB_SHOVE_COUNTS.deadline += 1;
        const why = `the deadline: a fork stopped after ${previews} preview(s) of ${body.id}`;
        note({ t: run.ticksCompleted, level: run.level, id: body.id, refused: why, deadline: true });
        return { keys: null, deadline: true, why };
    };
    const caught = (e) => {
        if (!mayCatch(e)) throw e;
        return threwWhy(e);
    };
    for (const stance of shoveStances(run, body, standable)) {
        let pre = [];
        let approached = null;
        if (stance !== null) {
            const f0 = fork();
            if (f0 === null) return stopped();
            let a;
            let at0 = null;
            try {
                at0 = ledgersOf(f0);
                a = approach(f0, stance);
                // ⛓ SHOVE BOUND: what every program from here would replay first is the walk just made on `f0`; a hit,
                // a death, a door or the body already done there refuses each of them alike, so none is previewed
                if (a.ok) {
                    const now = ledgersOf(f0);
                    const bad = now.doors !== at0.doors ? 'crossed a door'
                        : now.hits !== at0.hits ? 'took a hit' : now.deaths !== at0.deaths ? 'died' : null;
                    if (bad) a = { ok: false, why: `${bad} on the approach (no program previewed)` };
                    else if (bodyDone(f0, body.id)) {
                        a = { ok: false, why: 'the body was already dying or gone at the stance (no program previewed)' };
                    }
                }
            } catch (e) {
                a = { ok: false, why: caught(e) };
            }
            if (tr) tr.stances.push({ x: stance.x, y: stance.y, ok: a.ok, n: a.ok ? a.keys.length : null, why: a.ok ? null : a.why });
            if (!a.ok) { BULB_SHOVE_COUNTS.stancesRefused += 1; refused.push(`stance (${stance.x},${stance.y}): ${a.why}`); continue; }
            pre = a.keys;
            approached = { f: f0, at: at0 };
        }
        const at = stance === null ? 'here' : `(${stance.x},${stance.y})`;
        // ⛓ SHOVE BOUND (a): a program that walks the player AWAY from the body (or across its line) bumps nothing in
        // front of the shield; it is not previewed. `from` = the stance, or the player where it stands.
        const fx = stance === null ? run.state.x : stance.x;
        const fy = stance === null ? run.state.y : stance.y;
        const away = BULB_SHOVE.towardOnly ? PROGRAMS.filter((program) => !pushesToward(program, fx, fy, c0)) : [];
        if (away.length > 0) {
            BULB_SHOVE_COUNTS.ruledOut += away.length;
            refused.push(`${at} [${away.map((k) => k.join('+')).join(', ')}] walk away from ${body.id}: not previewed`);
        }
        for (const program of PROGRAMS) {
            if (away.includes(program)) continue;
            BULB_SHOVE_COUNTS.previews += 1;
            // ⛓ SHOVE BOUND: the approach's own fork runs the stance's first program (it stands where a replay would)
            const reuse = approached !== null;
            const f1 = reuse ? approached.f : fork();
            if (f1 === null) return stopped();
            const from = reuse ? approached.at : null;
            approached = null;
            previews += 1;
            let p;
            const pk = [];
            try {
                p = previewProgram(f1, body.id, pre, new Set(program), corridorFrom, pk, from);
            } catch (e) {
                p = { why: caught(e) };
            }
            if (tr) tr.previews.push({ stance: stance === null ? null : [stance.x, stance.y], program: program.join('+'),
                n: pk.length, pre: pre.length, kept: !!p.keys, why: p.keys ? p.outcome : p.why });
            if (p.keys) {
                if (best === null || p.ticks < best.ticks) best = { ...p, program, stance };
            } else {
                refused.push(`${at} [${program.join('+')}] ${p.why}`);
            }
        }
    }
    if (best === null) {
        const why = `no stance and held set shoves ${body.id} clear: ${refused.join('; ')}`;
        note({ t: run.ticksCompleted, level: run.level, id: body.id, refused: why });
        return { keys: null, why };
    }
    BULB_SHOVE_COUNTS.kept += 1;
    const at = best.stance === null ? 'where it stands' : `from (${best.stance.x},${best.stance.y})`;
    return { ...best, why: `hold [${best.program.join('+')}] ${at}, ${best.ticks} t: ${body.id} ${best.outcome}` };
}

/**
 * Drive a derived shove on the live `run`, pushing each tick's keys onto `perTick`. Refuses (throws through `fail`)
 * when the drive and the preview part: a hit, a door, or the body still there at the end.
 */
export function driveHazardShove(run, perTick, body, derived, fail) {
    const hits0 = run.ledger('playerHits').length;
    const deaths0 = run.ledger('playerDeaths').length;
    for (const h of derived.keys) {
        perTick.push(h);
        const { transition } = run.advance(h);
        if (transition) fail(`the shove of ${body.id} crossed a door its preview did not`);
    }
    if (run.ledger('playerHits').length !== hits0 || run.ledger('playerDeaths').length !== deaths0) {
        fail(`the shove of ${body.id} was hit on the live run, which its preview was not`);
    }
    if (bodyIn(run, body.id) !== null) fail(`the shove of ${body.id} left it in the room, which its preview did not`);
    BULB_SHOVE_COUNTS.driven += 1;
    note({ t: run.ticksCompleted, level: run.level, id: body.id, program: derived.program.join('+'),
        stance: derived.stance ?? null, ticks: derived.ticks, outcome: derived.outcome });
    return { kind: 'shove-hazard', target: body.id, ticks: derived.ticks, program: derived.program, outcome: derived.outcome };
}
