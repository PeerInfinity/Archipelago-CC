/**
 * ⛓ FLOORS FOR THE TWO-STEP FLOOR GROUPING (region-graph-floors). The Region Map's groups (`floorGroups.js`) are
 * FLOORS: R1 joins only `join` links, so stairs and pits always lead from one group to another. This file turns that
 * into a floor layout for the Region Graph's `twoStep` / `twoStepBoxes` values:
 *   · a VERTICAL link (a stair or a pit) gets a direction from where its tile sits in its level (option (a)), and the
 *     block step lays two floors joined by one out at a LONGER distance (the Floor gap), in that direction;
 *     ⛓ region-graph-floor-stacking: the blocks are then stacked in floor bands (`floorGroups.js` `stackByFloor`),
 *     that direction setting only their left-right order within a band, the Floor gap the gap between bands;
 *   · every group gets a FLOOR NUMBER, the start region's group the ground floor, and the boxes are labelled by it.
 *
 * ⚖ The user, session 84c8ab35: 2026-11-27T17:40:33.236Z "I want regions connected by a north south link to appear
 * adjacent to each other. I want regions connected by an up down link to be further apart, but with the correct
 * direction in the map." — and, offered (a) where the stairs are in the level, (b) a fixed offset, (c) one fixed
 * direction per kind, 2026-11-27T17:46:25.944Z: "I choose option a. Adjacent regions would work the way they do now.
 * And I want to apply this just to the region graph for now. Let's make this a modification to the current dungeon
 * system, where instead of labeling by the first region in the group, we label by the floor number, with the starting
 * region being ground floor."
 *
 * ── 1. WHAT IS VERTICAL ──────────────────────────────────────────────────────────────────────────────────────────
 * The Region Map model's own layout graph (`model.layout.graph.links`, `{from, to, kind}` over DISPLAY keys) says each
 * link's kind: `down` (from → a lower floor), `up` (from → a higher floor), `warp` or `join`. Every directed display
 * pair carries ONE kind (measured on the frozen seedling_playthrough: 0 pairs with two), so a rules exit's kind is its
 * display pair's kind. A vertical link is a `down` / `up` link between two DIFFERENT groups. (A stair inside one group
 * — the group joined by a walk elsewhere — is a flat link and stays as it was.) No substrate is named here: the kinds
 * are whatever the world's `compositeMap.layoutGraph` said; a world without one (alttp, the maze) has no vertical link.
 *
 * ── 2. THE DIRECTION OF A VERTICAL LINK (`stairOffset`) ──────────────────────────────────────────────────────────
 * The SAME normalisation as a door (`directionLayout.js` `doorOffset`): the exit's tile `(x, y)` in its level of `W × H`
 * tiles → `u = (x + ½) / W − ½`, `v = (y + ½) / H − ½`. But a stair is usually INTERIOR, so not the door's edge-SIDE
 * rule: the VECTOR rule, the direction `(u, v) / |(u, v)|` from the level's centre to the tile. Stairs in the east of a
 * level put the floor they lead to further east. Weight `min(1, 2·max(|u|, |v|))` (the interior-door weight: a stair
 * near the centre says little). A tile within `STAIR_CENTRE_TOLERANCE` of the centre on both axes (|u|, |v| ≤ 0.05:
 * the middle tenth of the level) gives NO direction: length only. So does a missing tile or extent.
 *
 * ── 3. FLOOR NUMBERS AND LABELS ─────────────────────────────────────────────────────────────────────────────────
 * ⛓ region-graph-floor-solver: a CONSTRAINT SOLVE over every link between groups (stairs, pits AND doorways /
 * teleporters), not a BFS: `floorSolver.js` (`solveFloors`, `floorLabels`). The labels (⛓ region-graph-floor-rename-letters):
 * "Floor 0 A", "Floor +1 A", "Floor −1 B" — the floor, then a letter per group on it (A nearest the start); a range
 * "Floor −3 to −1 A" where a contradiction leaves no consistent pick; "Floor ? A" for a group no link from the start
 * reaches. The group's root level id stays in the box's tooltip.
 *
 * ⛔ DETERMINISTIC: sorted ids everywhere; no clock, no `Math.random`. ⛔ PURE: no DOM, no Cytoscape, no substrate.
 */

/* ── the setting ──────────────────────────────────────────────────────────────────────────────────────────────── */

export const FLOOR_GAP_KEY = 'moduleSettings.regionGraph.floorGap';
export const FLOOR_GAP_SCHEMA = Object.freeze({
    type: 'number', default: 160, minimum: 0, maximum: 600,
    label: 'Floor gap',
    description: 'Two-step values only: the gap (graph pixels) between two floors\' bands (higher floors above lower '
        + 'ones). Flat links (walking from one region to the next) keep the spacing.',
});

/** The floor gap as the schema says it (out of range clamped; a wrong type reads as the default). */
export function normaliseFloorGap(v) {
    const s = FLOOR_GAP_SCHEMA;
    return Number.isFinite(Number(v)) && v !== null && v !== '' && typeof v !== 'boolean'
        ? Math.min(s.maximum, Math.max(s.minimum, Number(v))) : s.default;
}

/* ── 2. the direction rule ────────────────────────────────────────────────────────────────────────────────────── */

export const STAIR_CENTRE_TOLERANCE = 0.05;

/**
 * The preferred direction of a stair / pit at tile `[x, y]` in a level of `{w, h}` tiles → `{u, v, dx, dy, weight}`,
 * `{u, v, centre: true}` (within the tolerance of the centre: no direction), or null (no tile, no extent).
 */
export function stairOffset(tile, extent, tol = STAIR_CENTRE_TOLERANCE) {
    if (!Array.isArray(tile) || !extent || !(extent.w > 0) || !(extent.h > 0)) return null;
    const [x, y] = tile;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const u = (x + 0.5) / extent.w - 0.5;
    const v = (y + 0.5) / extent.h - 0.5;
    if (Math.abs(u) <= tol && Math.abs(v) <= tol) return { u, v, centre: true };
    const r = Math.hypot(u, v);
    return { u, v, dx: u / r, dy: v / r, weight: Math.min(1, 2 * Math.max(Math.abs(u), Math.abs(v))) };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const VERTICAL = new Set(['down', 'up']);

/** `(fromKey, toKey) → kind | null` over the model's layout graph (the first kind of a directed display pair). */
export function linkKindReader(model) {
    const kinds = new Map();
    for (const l of model?.layout?.graph?.links ?? []) {
        const k = `${l.from}\u0000${l.to}`;
        if (!kinds.has(k)) kinds.set(k, l.kind ?? 'join');
    }
    return (a, b) => kinds.get(`${a}\u0000${b}`) ?? null;
}

/**
 * Every VERTICAL rules exit (a `down` / `up` link between two groups) with its direction:
 * `{ exits: [{from, to, fromKey, toKey, exitName, kind, dx?, dy?, weight?, u?, v?, centre?}], counts }`, sorted
 * (from, to, exitName). `counts` = `{vertical, withDirection, centre, without, inGroup}` — `inGroup` the stairs inside
 * one group (left flat, not in `exits`). `tileOf` is `regionMapModel.exitTileOf` (passed in).
 */
export function verticalExits({ sidecars, model, tileOf, tol = STAIR_CENTRE_TOLERANCE }) {
    const keyOf = new Map();
    for (const [key, cell] of model?.cells ?? []) for (const m of cell.members ?? []) keyOf.set(m, key);
    const kindOf = linkKindReader(model);
    const groupOf = model?.groupOf instanceof Map ? model.groupOf : new Map();
    const exits = [];
    const counts = { vertical: 0, withDirection: 0, centre: 0, without: 0, inGroup: 0 };
    for (const name of Object.keys(sidecars ?? {}).sort(cmp)) {
        for (const e of sidecars[name]?.playable_payload?.exits ?? []) {
            const to = e?.targetRegion;
            if (typeof to !== 'string' || to === name) continue;
            const fromKey = keyOf.get(name); const toKey = keyOf.get(to);
            if (fromKey === undefined || toKey === undefined || fromKey === toKey) continue;
            const kind = kindOf(fromKey, toKey);
            if (!VERTICAL.has(kind)) continue;
            if (groupOf.get(fromKey) === groupOf.get(toKey)) { counts.inGroup += 1; continue; }
            counts.vertical += 1;
            const off = stairOffset(tileOf(e), model.cells.get(fromKey)?.extent ?? null, tol);
            if (!off) counts.without += 1;
            else if (off.centre) counts.centre += 1;
            else counts.withDirection += 1;
            exits.push({ from: name, to, fromKey, toKey, exitName: e.exitName ?? e.exit_id ?? '', kind, ...(off ?? {}) });
        }
    }
    exits.sort((a, b) => cmp(a.from, b.from) || cmp(a.to, b.to) || cmp(a.exitName, b.exitName));
    return { exits, counts };
}

/**
 * Each drawn edge that carries a vertical exit: `Map<edgeId, {pref, exits}>`, `pref` = `{dx, dy, weight}` (the exits'
 * weighted directions summed, a T→S exit negated, weight `|Σ wᵢdᵢ| / n`: `edgePreferences`'s rule) or null when no exit
 * on it has a direction. `nodes` = `[{id, members?}]` as for `edgePreferences`.
 */
export function verticalEdges(nodes, edges, exits) {
    const nodeOf = new Map();
    for (const n of nodes) {
        const members = Array.isArray(n.members) && n.members.length ? n.members : [n.id];
        for (const m of members) nodeOf.set(m, n.id);
    }
    const byPair = new Map();
    for (const d of exits) {
        const a = nodeOf.get(d.from); const b = nodeOf.get(d.to);
        if (a === undefined || b === undefined || a === b) continue;
        const k = `${a}\u0000${b}`;
        if (!byPair.has(k)) byPair.set(k, []);
        byPair.get(k).push(d);
    }
    const out = new Map();
    for (const e of edges) {
        let sx = 0; let sy = 0; let n = 0; let directed = 0;
        for (const d of byPair.get(`${e.source}\u0000${e.target}`) ?? []) {
            n += 1;
            if (d.dx !== undefined) { sx += d.weight * d.dx; sy += d.weight * d.dy; directed += 1; }
        }
        for (const d of byPair.get(`${e.target}\u0000${e.source}`) ?? []) {
            n += 1;
            if (d.dx !== undefined) { sx -= d.weight * d.dx; sy -= d.weight * d.dy; directed += 1; }
        }
        if (n === 0) continue;
        const r = Math.hypot(sx, sy);
        out.set(e.id, { pref: directed > 0 && r > 1e-9 ? { dx: sx / r, dy: sy / r, weight: Math.min(1, r / n) } : null, exits: n });
    }
    return out;
}

/* ── 3–4. floor numbers and labels: `floorSolver.js` (region-graph-floor-solver replaced the BFS numbering). ──── */
