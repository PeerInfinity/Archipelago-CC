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
};
export const BULB_SHOVE_DEFAULT = true;

/** The eight held sets, in a fixed order (an emitted tape is an artifact: no tie is broken by iteration order). */
export const PROGRAMS = Object.freeze([
    ['left'], ['right'], ['up'], ['down'],
    ['left', 'up'], ['left', 'down'], ['right', 'up'], ['right', 'down'],
].map((k) => Object.freeze(k)));

const NO_KEYS = new Set();

/**
 * The instrument (counts only where the rung is asked): `asked`, `previews`, `kept`, `driven`; `threw` the throws a
 * preview raised that refused its program (a crossed door into a level the request's atlas lacks, a model limit, a
 * plain bug — counted so a real bug stays visible); `deadline` the asks a stopped fork ended; and the last 32 decisions.
 */
export const BULB_SHOVE_COUNTS = { asked: 0, previews: 0, kept: 0, driven: 0, threw: 0, deadline: 0, rows: [] };

export function resetBulbShoveCounts() {
    BULB_SHOVE_COUNTS.asked = 0;
    BULB_SHOVE_COUNTS.previews = 0;
    BULB_SHOVE_COUNTS.kept = 0;
    BULB_SHOVE_COUNTS.driven = 0;
    BULB_SHOVE_COUNTS.threw = 0;
    BULB_SHOVE_COUNTS.deadline = 0;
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

/**
 * Preview one program on `f` (a fork at the live tick): replay `pre` (the approach's keys), hold `held` until the
 * body is done, then nothing until it is gone. Returns `{keys, ticks, outcome}` or `{why}`.
 */
function previewProgram(f, id, pre, held, corridorFrom) {
    const hits0 = f.ledger('playerHits').length;
    const deaths0 = f.ledger('playerDeaths').length;
    const writes0 = f.world.tileWrites instanceof Map ? f.world.tileWrites.size : 0;
    const keys = [];
    const step = (h) => {
        keys.push(h);
        const { transition } = f.advance(h);
        if (transition) return 'crossed a door';
        if (f.ledger('playerHits').length !== hits0) return 'took a hit';
        if (f.ledger('playerDeaths').length !== deaths0) return 'died';
        return null;
    };
    for (const h of pre) {
        const bad = step(h);
        if (bad) return { why: `${bad} on the approach` };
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
        if (stance !== null) {
            const f0 = fork();
            if (f0 === null) return stopped();
            let a;
            try {
                a = approach(f0, stance);
            } catch (e) {
                a = { ok: false, why: caught(e) };
            }
            if (!a.ok) { refused.push(`stance (${stance.x},${stance.y}): ${a.why}`); continue; }
            pre = a.keys;
        }
        const at = stance === null ? 'here' : `(${stance.x},${stance.y})`;
        for (const program of PROGRAMS) {
            BULB_SHOVE_COUNTS.previews += 1;
            const f1 = fork();
            if (f1 === null) return stopped();
            previews += 1;
            let p;
            try {
                p = previewProgram(f1, body.id, pre, new Set(program), corridorFrom);
            } catch (e) {
                p = { why: caught(e) };
            }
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
