/**
 * seedlingDemo/bulbPlacement — ⛓⛓⛓ seedling-fidelity-bulb D3: A BULB'S KILL IS PLACED.
 *
 * ⚖ The user, 2026-10-10: *"On death, they turn the floor under them to lava … This will affect combat planning. We
 * don't want them to die on a tile that we need to walk on."*
 *
 * A Bulb's death writes LAVA under its centre for the rest of the visit (`bulb.js`), and lava is forbidden floor to
 * the planner (`botDriverV2.plannerObstacleAt`'s lethal arm; `Player.checkDrowning` without the dark suit). So a
 * kill is a TERRAIN EDIT, and where it happens decides whether the rest of the segment can still be walked.
 * MEASURED on survey step 160 (L74, the Darkshield) with the Bulb bridged and nothing placing it: the walk's
 * opportunistic strike killed `bulb@48,112` standing on the one-tile floor (3,7) between the lava pools, the lava
 * landed there 27 ticks later, and the way back to `teleporter@16,144` was gone.
 *
 * ── THE RULE ───────────────────────────────────────────────────────────
 *
 * Every press is decided by ONE policy (`strikePolicy.createStrikePolicy`, ⚖ ruling 30(b)/(c)) — the AVOID walk's
 * opportunistic strike, the TIME/BAIT walks' and the KILL rung's dwell alike — so the constraint lives where a press
 * is decided: a per-body VETO the policy asks before it aims. A press is vetoed when its swing would kill a body
 * with a drop death and some tile that body can stand on when "drop" begins is NEEDED:
 *
 *   · the candidate tiles are the ones under the body's centre grown by how far it can still move before "drop"
 *     starts — the press lands within `SLASH_HIT_TICKS` of the aim, and the armed update moves it once more — at
 *     its own `moveSpeed`: `(SLASH_HIT_TICKS + 2) * speed` px (the slide never leaves the tile "drop" began on);
 *   · a tile is NEEDED when, with lava written there (`levelWorld.withTileWrites`), some goal the segment still owes
 *     (`setDropKillNeeds`, set by `solveSegment` per goal: the pickups and the exit) that the player can reach now
 *     can no longer be reached (`botDriverV2.plansReach` — the planner's own existence rules, `run.world`'s live bag).
 *
 * ⇒ a Bulb on the bridge is not struck (the walk must route round it, bait it, or wait for it), and the KILL rung's
 * stance search (`deriveKillByChaser`) — whose dwell is the same policy — keeps only stances where the body comes to
 * the player somewhere its lava cuts nothing: the kill is lured off the path.
 *
 * ⚠ What this does NOT place, named: a kill the policy does not decide — the dark suit's retaliation, the dark
 * shield's bump, an arrow. A Bulb those kill dies where it stands.
 */

import { SHIELD_FORCE, enemyKnockbackV, playerShieldRect } from './bobBossFight.js';
import { DEFAULT_LATTICE, plansReach } from './botDriverV2.js';
import { applyFriction, chaserBoxAt } from './chasers.js';
import {
    CHASERS, ENEMY_CLASSES, SLASH_HIT_TICKS, TILE_SIZE, hasDropDeath, tileUnder, withTileWrites,
} from './solverView.js';

/** run → `{ needs: [{what, aims: [{x, y}], allowTeleporter}], planOpts: () => opts }` for the goals the segment still owes. */
const NEEDS = new WeakMap();

/**
 * `solveSegment`'s hand-off: the goals the segment still owes from here, as planner aims. A run with no entry (or an
 * empty list) has no veto — every strike policy built on it is the policy it was before this slice.
 */
export function setDropKillNeeds(run, needs, planOpts) {
    if (!needs || needs.length === 0) { NEEDS.delete(run); return; }
    NEEDS.set(run, { needs: needs.map((n) => ({ ...n })), planOpts, cache: new Map() });
}

/**
 * ⛓ hammer-phase BULB REWIND CARRY — `REWIND_CARRY_DROP_KILL` (`SEEDLING_REWIND_CARRY_DROP_KILL`, OFF).
 *
 * `NEEDS` is keyed by the run object the segment drives — `solveSegment`'s VIEW. A rewind (`rewind.to`) swaps that
 * view for a fresh one over a replayed run, and carries `SKIRTED` across but not this entry: every strike policy built
 * after a rewind then has NO drop-kill veto (`dropKillVetoFor` → null), so a press may kill a drop-death body on a
 * tile the segment still needs. ON, `carryDropKillNeeds(from, to)` gives the fresh view the old view's entry — the
 * same needs and the same `planOpts` (a closure over the segment's live `run`, so it already reads the new view) —
 * with an EMPTY verdict cache (a fresh entry, as `setDropKillNeeds` builds). OFF nothing is carried: today's walk.
 *
 * ⛓ THE THREAD: asked inside `solveSegment` (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread mapper
 * reads it (`?seedlingSolverEnv=SEEDLING_REWIND_CARRY_DROP_KILL=1` is the page wiring).
 */
export const REWIND_CARRY_DROP_KILL = {
    enabled: globalThis.process?.env?.SEEDLING_REWIND_CARRY_DROP_KILL === '1',
};
export const REWIND_CARRY_DROP_KILL_DEFAULT = false;

/**
 * The instrument, read ON and OFF alike (nothing in a record or a tape sees it): one row per rewind that met a view
 * holding needs — `{had, carried}` — the last 32 kept, and the counts.
 */
export const REWIND_CARRY_COUNTS = { rewinds: 0, hadNeeds: 0, carried: 0, rows: [] };

export function resetRewindCarryCounts() {
    REWIND_CARRY_COUNTS.rewinds = 0;
    REWIND_CARRY_COUNTS.hadNeeds = 0;
    REWIND_CARRY_COUNTS.carried = 0;
    REWIND_CARRY_COUNTS.rows.length = 0;
}

/** Run `fn` with `REWIND_CARRY_DROP_KILL` set to `enabled`, restoring the previous value (`withBulbShove`'s shape). */
export function withRewindCarryDropKill(enabled, fn) {
    const was = REWIND_CARRY_DROP_KILL.enabled;
    REWIND_CARRY_DROP_KILL.enabled = enabled === true;
    const restore = () => { REWIND_CARRY_DROP_KILL.enabled = was; };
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
 * A rewind swapped the segment's view `from` for `to` (at tape tick `t`). ON and `from` holds needs: `to` gets them
 * (fresh cache). Returns whether `to` now holds needs. Records the instrument row either way.
 */
export function carryDropKillNeeds(from, to, t = null) {
    REWIND_CARRY_COUNTS.rewinds += 1;
    const entry = NEEDS.get(from);
    if (!entry) return NEEDS.has(to);
    REWIND_CARRY_COUNTS.hadNeeds += 1;
    if (REWIND_CARRY_DROP_KILL.enabled && !NEEDS.has(to)) {
        NEEDS.set(to, { needs: entry.needs.map((n) => ({ ...n })), planOpts: entry.planOpts, cache: new Map() });
        REWIND_CARRY_COUNTS.carried += 1;
    }
    const row = { t, had: entry.needs.map((n) => n.what), carried: NEEDS.has(to) };
    REWIND_CARRY_COUNTS.rows.push(row);
    if (REWIND_CARRY_COUNTS.rows.length > 32) REWIND_CARRY_COUNTS.rows.shift();
    return row.carried;
}

/** The current needs of a run (a copy), or null. */
export function dropKillNeedsOf(run) {
    const n = NEEDS.get(run);
    return n ? n.needs.map((x) => ({ ...x })) : null;
}

/**
 * The tiles a drop-death body can stand on when "drop" begins, struck from a press aimed NOW: the tiles under its
 * centre grown by `(SLASH_HIT_TICKS + 2) * moveSpeed` (see the header). Sorted, unique.
 */
export function dropTileCandidates(tag, x, y) {
    const speed = ENEMY_CLASSES[tag]?.speed ?? 0;
    const r = (SLASH_HIT_TICKS + 2) * speed;
    const lo = tileUnder(x - r, y - r);
    const hi = tileUnder(x + r, y + r);
    const out = [];
    for (let ty = lo.ty; ty <= hi.ty; ty += 1) {
        for (let tx = lo.tx; tx <= hi.tx; tx += 1) out.push({ tx, ty });
    }
    return out;
}

/**
 * ⛓ hammer-phase BULB KNOCKBACK REACH — `BULB_KNOCKBACK_REACH` (`SEEDLING_BULB_KNOCKBACK_REACH`, OFF).
 *
 * `dropTileCandidates` grows the box by the body's WALK speed. MEASURED on survey step 195 (L74, the carry ON): the
 * press decided at t393 read `bulb@48,112` walking at 0.65 px/tick (tile (4,7) only), and in the press's own window
 * the player's moving shield bumped it twice (`Player.shieldBump`, t394 and t395: `knockback(shieldForce, p)`, the
 * plain arm because its i-frame was live). It reached (58.8,121.4) when "drop" began, on (3,7), which nobody asked.
 *
 * ON, the candidates are the tiles the body's centre can be on at "drop", stepped by the model's own arithmetic over
 * the same `SLASH_HIT_TICKS + 2` ticks, starting from the body's CURRENT velocity (`run.chasers`' `v`):
 *   each tick `applyFriction(v)` (`Mobile.friction`); then, when the run holds a shield and the body's box meets the
 *   union of every box `playerShieldRect` can place at the deciding player (any facing, slashing or not), a shove
 *   `enemyKnockbackV(body, v, SHIELD_FORCE, player)` (`Enemy.knockback`, away from the player); then the move. The
 *   chase is the slack: each stepped centre is grown by `k * speed` after `k` ticks, as the walk-speed box is.
 * The union with today's box is returned, so ON never asks fewer tiles than OFF.
 * ⚠ The player is held where it decides (its own travel in the window is not stepped); a bump is assumed every
 * tick the boxes meet (the gate `v.length > 0` and the facing are not read): the conservative reading, as the veto is.
 *
 * ⛓ THE THREAD: read inside the strike policy's veto (solverBot's walks), i.e. the page's SOLVE WORKER and node.
 */
export const BULB_KNOCKBACK_REACH = {
    enabled: globalThis.process?.env?.SEEDLING_BULB_KNOCKBACK_REACH === '1',
};
export const BULB_KNOCKBACK_REACH_DEFAULT = false;

/** Run `fn` with `BULB_KNOCKBACK_REACH` set to `enabled`, restoring the previous value. */
export function withBulbKnockbackReach(enabled, fn) {
    const was = BULB_KNOCKBACK_REACH.enabled;
    BULB_KNOCKBACK_REACH.enabled = enabled === true;
    const restore = () => { BULB_KNOCKBACK_REACH.enabled = was; };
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
 * The instrument (ON only; nothing a solve reads): `asks` (veto asks on a drop-death body), `widened` (the stepped set
 * added a tile), `flipped` (the veto came from an ADDED tile — a press today's set lets through), and the last 64
 * flipped rows `{t, level, id, tile, need, body, player}`.
 */
export const BULB_KNOCKBACK_REACH_COUNTS = { asks: 0, widened: 0, flipped: 0, rows: [] };

export function resetBulbKnockbackReachCounts() {
    BULB_KNOCKBACK_REACH_COUNTS.asks = 0;
    BULB_KNOCKBACK_REACH_COUNTS.widened = 0;
    BULB_KNOCKBACK_REACH_COUNTS.flipped = 0;
    BULB_KNOCKBACK_REACH_COUNTS.rows.length = 0;
}

/** The bounding box of every box `playerShieldRect` can place at `player` (four facings × slashing, moving or not). */
function shieldReachBox(player) {
    let box = null;
    for (const [vx, direction] of [[0, 0], [0, 1], [0, 2], [0, 3], [-1, 2], [1, 0]]) {
        for (const slashing of [false, true]) {
            const r = playerShieldRect({ x: player.x, y: player.y, vx, direction }, slashing);
            if (!r) continue;
            box = box ? { x: Math.min(box.x, r.x), y: Math.min(box.y, r.y), right: Math.max(box.right, r.right),
                bottom: Math.max(box.bottom, r.bottom) } : { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }
    }
    return box;
}

/**
 * The stepped candidate set (see `BULB_KNOCKBACK_REACH`): `{tiles, path}` — the tiles (sorted, unique, a superset of
 * `dropTileCandidates`) and the stepped centres `[{k, x, y, shoved}]`.
 */
export function steppedDropTileCandidates(tag, x, y, { v = { x: 0, y: 0 }, player = null, shielded = false } = {}) {
    const speed = ENEMY_CLASSES[tag]?.speed ?? 0;
    const n = SLASH_HIT_TICKS + 2;
    const reach = player && shielded ? shieldReachBox(player) : null;
    const keys = new Set(dropTileCandidates(tag, x, y).map((t) => `${t.tx},${t.ty}`));
    const path = [];
    let c = { x, y };
    let vel = { x: v.x ?? 0, y: v.y ?? 0 };
    for (let k = 1; k <= n; k += 1) {
        vel = applyFriction(vel);
        let shoved = false;
        if (reach) {
            const b = chaserBoxAt(tag, c.x, c.y);
            if (b.x < reach.right && b.x + b.w > reach.x && b.y < reach.bottom && b.y + b.h > reach.y) {
                vel = enemyKnockbackV(c, vel, SHIELD_FORCE, player);
                shoved = true;
            }
        }
        c = { x: c.x + vel.x, y: c.y + vel.y };
        path.push({ k, x: c.x, y: c.y, shoved });
        const r = k * speed;
        const lo = tileUnder(c.x - r, c.y - r);
        const hi = tileUnder(c.x + r, c.y + r);
        for (let ty = lo.ty; ty <= hi.ty; ty += 1) {
            for (let tx = lo.tx; tx <= hi.tx; tx += 1) keys.add(`${tx},${ty}`);
        }
    }
    const tiles = [...keys].map((q) => { const [tx, ty] = q.split(',').map(Number); return { tx, ty }; })
        .sort((a, b) => (a.ty - b.ty) || (a.tx - b.tx));
    return { tiles, path };
}

/**
 * The velocity of `body`: its row's own `vx`/`vy` when it carries them; else the run's live chaser of that id
 * (`run.chasers`) when the row IS that body now (same centre) — a forecast row of a later tick is not — else zero.
 */
function bodyVelocity(run, body, cx, cy) {
    if (Number.isFinite(body.vx) && Number.isFinite(body.vy)) return { x: body.vx, y: body.vy };
    const live = run.chasers?.find?.((ch) => ch.id === body.id);
    const bx = Number.isFinite(body.x) ? body.x : cx;
    const by = Number.isFinite(body.y) ? body.y : cy;
    if (live && live.x === bx && live.y === by) return { x: live.vx ?? 0, y: live.vy ?? 0 };
    return { x: 0, y: 0 };
}

/**
 * The veto for this run's strike policy, or null when it has none (no drop-death class bridged, or no needs).
 * `(body, player) => null | {why, tile, need}` — `body` a strike-body row (`{id, tag, rect, hits}`), `player` the
 * position the policy decides from.
 */
export function dropKillVetoFor(run) {
    const entry = NEEDS.get(run);
    if (!entry) return null;
    return (body, player) => {
        if (!hasDropDeath(body.tag)) return null;
        const hitsMax = ENEMY_CLASSES[body.tag]?.kill?.hits ?? 1;
        // A body already at `hitsMax` takes nothing (`Enemy.hit`'s fourth gate): no new death, nothing to place.
        if ((body.hits ?? 0) >= hitsMax) return null;
        const cx = (body.rect.x + body.rect.right) / 2;
        const cy = (body.rect.y + body.rect.bottom) / 2;
        const world = run.world;
        const writes = run.tileWrites instanceof Map ? run.tileWrites : new Map();
        const becomes = CHASERS[body.tag].dropDeath.becomes;
        const pnode = `${Math.floor(player.x / DEFAULT_LATTICE)},${Math.floor(player.y / DEFAULT_LATTICE)}`;
        const walkTiles = dropTileCandidates(body.tag, cx, cy);
        let candidates = walkTiles;
        let extra = null;
        if (BULB_KNOCKBACK_REACH.enabled) {
            // ON: today's tiles first (so a veto today's set already gives is the same verdict), then the stepped extras.
            const stepped = steppedDropTileCandidates(body.tag, cx, cy, { v: bodyVelocity(run, body, cx, cy), player,
                shielded: run.inventory?.hasShield === true });
            const walkKeys = new Set(walkTiles.map((q) => `${q.tx},${q.ty}`));
            extra = new Set();
            for (const q of stepped.tiles) if (!walkKeys.has(`${q.tx},${q.ty}`)) extra.add(`${q.tx},${q.ty}`);
            BULB_KNOCKBACK_REACH_COUNTS.asks += 1;
            if (extra.size > 0) {
                BULB_KNOCKBACK_REACH_COUNTS.widened += 1;
                candidates = [...walkTiles, ...stepped.tiles.filter((q) => extra.has(`${q.tx},${q.ty}`))];
            }
        }
        for (const tile of candidates) {
            const k = `${tile.tx},${tile.ty}`;
            if (writes.get(k) === becomes) continue;
            const base = world.tiles?.find((t) => t.tx === tile.tx && t.ty === tile.ty);
            // `collidePoint("Tile", …)` reaches only a tile still typed "Tile"; the body cannot stand on any other.
            if (!base || base.entityType !== 'Tile') continue;
            const ck = `${k}|${pnode}|${[...writes.keys()].join(';')}|${world.level}`;
            let verdict = entry.cache.get(ck);
            if (verdict === undefined) {
                verdict = needVerdict(run, entry, world, new Map([...writes, [k, becomes]]), player, tile);
                entry.cache.set(ck, verdict);
            }
            if (verdict) {
                if (extra?.has(k)) {
                    BULB_KNOCKBACK_REACH_COUNTS.flipped += 1;
                    BULB_KNOCKBACK_REACH_COUNTS.rows.push({ t: run.ticksCompleted ?? null, level: world.level, id: body.id,
                        tile: k, need: verdict.need, body: [+cx.toFixed(1), +cy.toFixed(1)],
                        player: [+player.x.toFixed(1), +player.y.toFixed(1)] });
                    if (BULB_KNOCKBACK_REACH_COUNTS.rows.length > 64) BULB_KNOCKBACK_REACH_COUNTS.rows.shift();
                }
                return {
                    tile,
                    need: verdict.need,
                    why: `⛔ a kill here may write LAVA at tile (${tile.tx},${tile.ty}) — ${body.id}'s drop death `
                        + `(\`Bulb.endAnim\`) — and with lava there ${verdict.need} is no longer reachable from `
                        + `(${player.x.toFixed(1)},${player.y.toFixed(1)}). ⚖ "We don't want them to die on a tile that `
                        + 'we need to walk on." (fidelity-bulb D3)',
                };
            }
        }
        return null;
    };
}

/** Does writing `writes` cut the player off from a need it can reach today? `{need}` naming the first, or null. */
function needVerdict(run, entry, world, writes, player, tile) {
    const after = withTileWrites(world, writes);
    const opts = entry.planOpts();
    for (const n of entry.needs) {
        const before = plansReach(world, n.allowTeleporter ?? null, opts);
        const now = plansReach(after, n.allowTeleporter ?? null, opts);
        if (!before || !now) continue;
        const fromPlayer = before.from(player);
        const was = n.aims.filter((a) => fromPlayer(a));
        if (was.length === 0) continue;
        // ⚠ The player standing ON the tile: the lava lands ~27 ticks on and the walk will have left it, so the
        // question is asked from the tile's neighbours (any one that still reaches the need is enough).
        const starts = [player];
        const pt = tileUnder(player.x, player.y);
        if (pt.tx === tile.tx && pt.ty === tile.ty) {
            starts.length = 0;
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                starts.push({ x: (tile.tx + dx + 0.5) * TILE_SIZE, y: (tile.ty + dy + 0.5) * TILE_SIZE });
            }
        }
        if (!starts.some((s) => { const f = now.from(s); return was.some((a) => f(a)); })) return { need: n.what };
    }
    return null;
}
