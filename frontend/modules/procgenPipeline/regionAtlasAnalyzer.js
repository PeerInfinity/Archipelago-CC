// Region-atlas analyzer — computes a region's sub-region split and the rules
// that cross between the pieces (CC/docs/plans/region-atlas-plan.md, Phase 5a,
// Deliverable 2; the algorithm is plan decision 1's).
//
// Plan decision 1 says the split is mechanical: partition a region's tiles into
// the components you can walk with NO items, and label the edges between
// components with what opens them. This module is that, in three parts:
//
//   1. components  4-connected flood over the freely-walkable cells. Everything
//                  else — a gate, a one-way drop, a hazard — is not a place, it
//                  is crossing MATERIAL, and never joins a component.
//   2. crossings   a directed search THROUGH that material from one component to
//                  another, accumulating the conditions the cells declare. Every
//                  Pareto-minimal condition set that gets you across is a way
//                  across, and the ways OR together — which is why this is a
//                  direct gate-vocabulary analysis and not a leave-one-out
//                  ability diff (Phase 5a, ruling 1: Seedling's magical lock
//                  opens with the Wand OR the Fire Wand, and a diff that removed
//                  either one at a time would call the crossing free).
//   3. merge       apply the split to the atlas region, reassigning exits and
//                  locations by geometry and preserving hand-authored internal
//                  exits byte-exact (ruling 2).
//
// GAME-AGNOSTIC. The grid comes from the game's own semantics module (Seedling's
// is flashPanel/seedlingSemantics.js) and is read through a small contract:
//
//   cell.kind        'open' | 'wall' | 'gated' | 'directional' | 'sink' | 'manual'
//   cell.conditions  conditions to OCCUPY the cell, ANDed
//   cell.faces[dir]  gate on a geometric face, paid crossing it either way;
//                    null blocks
//   cell.dirs[dir]   gate on MOVING that way while on the cell; null blocks
//   cell.enter[dir]  gate on ENTERING the cell moving that way (read from the
//                    entered cell only, so leaving is free); null blocks —
//                    a lock that opens only from one side (swim T4)
//   cell.latch       the cell's `enter` gates refuse only while it is CLOSED:
//                    once entered through an open direction it stays open (a
//                    persistence tag), so a blocked entry is priced as the
//                    synthetic condition "this cell was opened" rather than
//                    refused (RULES (A)). That condition resolves, per region,
//                    to Or over the components that can open it of
//                    And(CanReachRegion(<that component>), <what opening
//                    costs>). It never makes a new place reachable: you only
//                    hold it once the near side is already reached. Ignored on
//                    a sink (falling in is not re-entering). A caller whose
//                    game RECORDS the opening (a persistence flag) passes
//                    `latchEvent(tile)` and gets `latch_projection`: the same
//                    rows with the condition priced as that event instead
//                    (RULES lock-events; the atlas rows keep the reach form).
//   cell.manual[]    why a blocker has no derivable rule
//
// plus two helpers the caller supplies, because condition VALUES are the game's:
// `conditionKey` (equal conditions get equal keys) and `resolveCondition`
// (condition -> Rule Builder tree, or null when no item backs it).
//
// And two OPTIONAL oracles, for a game that has a physics model finer than its
// tile transcription (RULES logical-links). Each answers only the question the
// transcription cannot, and each is consulted only where the transcription has
// already given up, so a caller that supplies neither gets the old analysis:
//
//   manualCrossingVerdict({ from, to, via, corridor, conditions })  asked once
//                    per WAY of a crossing that has only manual ways (no
//                    labelled one). `from`/`to` are atlas tiles of the two
//                    components, `via` the region's manual cells, `corridor`
//                    the tiles that way crossed and `conditions` what its gated
//                    cells charge. true = the model walks it (the way becomes a
//                    LABELLED way with exactly those conditions — free when
//                    there are none), false = the model cannot (the way is
//                    dropped, not defaulted open), undefined = no verdict (the
//                    crossing stays a hand-authoring row). A crossing whose
//                    ways are all settled and all sealed is no crossing.
//   modelReach({ tile, enterable })  a tile NO component reaches through the
//                    crossing material: the atlas tiles the model's flood from
//                    it reaches, nearest first, entering only tiles for which
//                    `enterable(x, y)` holds. The analyzer allows `open`,
//                    `wall` and `manual` cells: the model is the authority on
//                    what is SOLID, the transcription on what a crossing COSTS,
//                    so the flood never enters gated material. The first tile
//                    in a component binds; none = the old proximity
//                    finding, then no component.
//   tileSolid({ tile })  (RULES burnable-trees) asked only for an exit or
//                    location tile on a GATED cell, a SINK, or (RULES
//                    obstacle-events) a MANUAL cell, with conditions:
//                    true when the model has NO position on that tile for the
//                    player's body, i.e. the door is INSIDE an item-gated solid
//                    (two teleporters under a burnable tree; a pit under one,
//                    which nobody falls into while it stands). Then the cell's
//                    own conditions are NECESSARY to use it, whatever the way
//                    in, and the binding carries them as `sealedIn` for the
//                    caller to charge. Unlike `conditionSets` (one path's whole
//                    conjunction) this is never stricter than the game. Water
//                    and a bare pit are not solid, so they never answer true.
//   arrivalTiles()   (RULES waterfall-door) the atlas tiles the game can PUT
//                    the player on in this grid (its landings), asked lazily
//                    and only for a tile no component holds. A way onto that
//                    tile starting from a landing counts as a way in, so the
//                    binding's `necessary` (the conditions EVERY way onto the
//                    tile pays, from any component or landing) never charges
//                    what a player landing past it skips.
//
// Deterministic: components are named for their own geometry and everything is
// emitted in sorted order, so re-running on unchanged input reproduces the
// document byte for byte (the CLI's `--check` gate).
//
// Headless-safe: no top-level await, no literal node: imports — this module is
// in the bundled browser graph (the marking tool's Analyze action runs it).

import {
    validateRegionAtlas,
    stampAtlasIdentity,
    derivedRulesSource,
    internalExitSource,
    DEFAULT_EXIT_SOURCE,
    apRegionName,
} from './regionAtlasValidator.js';

const DIRS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const OPPOSITE = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });
const DIR_NAMES = Object.freeze(['N', 'E', 'S', 'W']);

/**
 * How many distinct conditions one region's crossing material may carry before
 * the subset search is abandoned. Real Seedling rooms use one or two; the cap
 * exists so a pathological region degrades LOUDLY (the crossing becomes a
 * hand-authoring row) instead of hanging the panel.
 */
export const MAX_DISTINCT_CONDITIONS = 20;

/**
 * A component's id is its own geometry: the minimum (y, x) tile it contains, in
 * ATLAS coordinates. Two properties follow, and both are load-bearing:
 * re-analysing unchanged terrain reproduces the same ids (so `--check` is
 * exact), and the ids do not depend on iteration order, region order or how
 * many components there happen to be.
 *
 * `__` is the AP compound separator and is forbidden in a sub-region id, which
 * this shape cannot produce.
 */
export const componentId = (x, y) => `r${y}c${x}`;

// --- part 1: components ------------------------------------------------------

const isOpen = (cell) => cell?.kind === 'open';

/**
 * ⛓ tile-door-sink — A DOOR SINK: a `sink` cell labelled `door`. A caller that turns a door tile nobody can walk through
 * into a sink (it fires the jump the first tick it is overlapped) labels it so; the analyzer prices it as any sink, and
 * counts it OPEN only for NAMING (`stableComponentIds`), and only when it was open before it was sunk (`sunkFrom: 'open'`:
 * a door on a gated or manual cell was never part of a component), so sinking a door never renames the piece it stood in.
 */
export const isDoorSink = (cell) => cell?.kind === 'sink' && Array.isArray(cell.labels) && cell.labels.includes('door');

/**
 * ⛓⛓ tile-door-sink (ii) — STABLE SUB-REGION IDS. A piece's id is a LABEL: the id (`r{y}c{x}` of the least tile) of the
 * component it lies in on the same grid with its DOOR SINKS counted as they were (an open door open) — the component it was before the doors were
 * sunk — not necessarily one of its own walkable tiles. When door sinks split one such component into several pieces,
 * the LARGEST piece keeps the parent id (tie: the piece holding one of `grid.doorLandings`, the landing the game puts the
 * player on beside a door; then the least tile). Every other piece takes its own least tile, skipping every id already
 * issued ANYWHERE in the region (so no id is issued twice); one with none left takes the next free tile of its
 * door-open component. A grid with no door sink names every piece by its own least
 * tile, exactly as before. Both callers that name pieces — `findComponents` and the free-pair merge — go through here,
 * and so does every analysis of the same grid (the rules producer's and the maze projection's recompute).
 *
 * @param {object} grid
 * @param {Array<Array<[number, number]>>} pieces each a list of LOCAL tiles sorted by (y, x)
 * @returns {string[]} one id per piece, in order
 */
export function stableComponentIds(grid, pieces) {
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const own = (tiles) => componentId(tiles[0][0] + ox, tiles[0][1] + oy);
    const { width, height, cells } = grid;
    if (!cells.some(isDoorSink)) return pieces.map(own);
    // the door-open flood: each cell -> the least tile (atlas id) of its door-open component
    const openish = (c) => isOpen(c) || (isDoorSink(c) && c.sunkFrom === 'open');
    const parentAt = new Array(width * height).fill(null);
    const parentTiles = new Map(); // parent id -> its door-open component's local tiles
    for (let start = 0; start < cells.length; start += 1) {
        if (parentAt[start] !== null || !openish(cells[start])) continue;
        const sx = start % width;
        const id = componentId(sx + ox, (start - sx) / width + oy); // row-major: the first cell met is the least
        parentAt[start] = id;
        const members = [];
        parentTiles.set(id, members);
        const queue = [start];
        while (queue.length > 0) {
            const i = queue.pop();
            const cx = i % width;
            const cy = (i - cx) / width;
            members.push([cx, cy]);
            for (const dir of DIR_NAMES) {
                const [dx, dy] = DIRS[dir];
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                const n = ny * width + nx;
                if (parentAt[n] !== null || !openish(cells[n])) continue;
                parentAt[n] = id;
                queue.push(n);
            }
        }
    }
    // a piece's parent: the least parent id over its tiles (a merged piece may span several door-open components)
    const cmp = (a, b) => {
        const [, ay, ax] = a.match(/^r(\d+)c(\d+)$/).map(Number);
        const [, by, bx] = b.match(/^r(\d+)c(\d+)$/).map(Number);
        return (ay - by) || (ax - bx);
    };
    const parents = pieces.map((tiles) => tiles.map(([x, y]) => parentAt[y * width + x]).sort(cmp)[0]);
    const landings = new Set((grid.doorLandings ?? []).map(([x, y]) => `${x - ox},${y - oy}`));
    const holdsLanding = (tiles) => tiles.some(([x, y]) => landings.has(`${x},${y}`));
    const ids = new Array(pieces.length).fill(null);
    const issued = new Set();
    const byParent = new Map();
    pieces.forEach((_, i) => { if (!byParent.has(parents[i])) byParent.set(parents[i], []); byParent.get(parents[i]).push(i); });
    for (const [parent, members] of byParent) {
        const keeper = [...members].sort((a, b) => (pieces[b].length - pieces[a].length)
            || (Number(holdsLanding(pieces[b])) - Number(holdsLanding(pieces[a])))
            || cmp(own(pieces[a]), own(pieces[b])))[0];
        ids[keeper] = parent;
        issued.add(parent);
    }
    const rest = pieces.map((_, i) => i).filter((i) => ids[i] === null).sort((a, b) => cmp(own(pieces[a]), own(pieces[b])));
    for (const i of rest) {
        // its own tiles first; a piece whose every tile is an issued id (a one-tile piece beyond a door, whose tile IS the
        // parent id) takes the next free tile of its door-open component — a label, as the parent id is
        const parentOwn = [...parentTiles.get(parents[i])].sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
        const tile = [...pieces[i], ...parentOwn].find(([x, y]) => !issued.has(componentId(x + ox, y + oy)));
        if (!tile) throw new Error(`stableComponentIds: every tile of the piece at ${own(pieces[i])} and of its door-open component is an id already issued`);
        ids[i] = componentId(tile[0] + ox, tile[1] + oy);
        issued.add(ids[i]);
    }
    return ids;
}

/**
 * 4-connected flood over the freely-walkable cells.
 *
 * @returns {{ components, indexOf }} components sorted by their (y, x) anchor;
 *   `indexOf` is a Int32Array mapping cell index -> component index, or -1.
 */
export function findComponents(grid) {
    const { width, height, cells } = grid;
    const indexOf = new Int32Array(width * height).fill(-1);
    const found = [];

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const start = y * width + x;
            if (indexOf[start] !== -1 || !isOpen(cells[start])) continue;
            const tiles = [];
            const queue = [start];
            indexOf[start] = found.length;
            while (queue.length > 0) {
                const i = queue.pop();
                const cx = i % width;
                const cy = (i - cx) / width;
                tiles.push([cx, cy]);
                for (const dir of DIR_NAMES) {
                    const [dx, dy] = DIRS[dir];
                    const nx = cx + dx;
                    const ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                    const n = ny * width + nx;
                    if (indexOf[n] !== -1 || !isOpen(cells[n])) continue;
                    indexOf[n] = found.length;
                    queue.push(n);
                }
            }
            // Row-major flood order already puts the anchor first, but sorting
            // makes that a property of the output rather than of the traversal.
            tiles.sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
            found.push({ tiles });
        }
    }

    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const ids = stableComponentIds(grid, found.map((c) => c.tiles));
    const components = found.map((c, i) => ({
        index: i,
        id: ids[i],
        anchor: [c.tiles[0][0] + ox, c.tiles[0][1] + oy],
        tiles: c.tiles,
        size: c.tiles.length,
    }));
    return { components, indexOf };
}

// --- part 2: crossings -------------------------------------------------------

/**
 * The cost of stepping from cell `ui` to the adjacent cell `vi` in direction
 * `dir`, or null when that step is impossible.
 *
 * The face gate is read from BOTH sides — a face is shared, and either cell may
 * be the one that declares it. The direction gate is read from both cells too,
 * because a two-tile-tall waterfall gates the climb at every tile of it.
 */
function stepCost(grid, ui, vi, dir, { latch = false } = {}) {
    const u = grid.cells[ui];
    const v = grid.cells[vi];
    if (u.kind === 'wall' || v.kind === 'wall') return null;
    // A sink is enterable from anywhere and leavable from nowhere: falling in a
    // pit hands you to another level entirely.
    if (u.kind === 'sink') return null;

    const conditions = [];
    const gates = [
        u.faces?.[dir], v.faces?.[OPPOSITE[dir]],
        u.dirs?.[dir], v.dirs?.[dir],
        latch && v.latch && v.kind !== 'sink' && v.enter?.[dir] === null ? latchCondition(grid, vi) : v.enter?.[dir],
    ];
    for (const gate of gates) {
        if (gate === null) return null;
        if (Array.isArray(gate)) conditions.push(...gate);
        else if (gate !== undefined) conditions.push(gate);
    }
    conditions.push(...(v.conditions ?? []));
    return {
        conditions,
        manual: u.kind === 'manual' || v.kind === 'manual',
        manualReasons: [...(u.kind === 'manual' ? u.manual ?? [] : []), ...(v.kind === 'manual' ? v.manual ?? [] : [])],
    };
}

const isSubset = (a, b) => (a & b) === a;

/**
 * RULES (A) — the synthetic condition "the latched cell at this ATLAS tile was
 * opened". The analyzer mints and resolves it itself (it is about the region's
 * own geometry, not the game's items), so the caller's helpers never see it.
 */
const latchCondition = (grid, ci) => {
    const x = ci % grid.width;
    const y = (ci - x) / grid.width;
    return { latchOpened: [x + (grid.origin?.x ?? 0), y + (grid.origin?.y ?? 0)] };
};
const isLatchCondition = (c) => Array.isArray(c?.latchOpened);
const latchKey = (c) => `latch:${c.latchOpened[0]},${c.latchOpened[1]}`;

/**
 * Keep only the ways across that nothing cheaper subsumes: a condition set that
 * is a superset of another asks for strictly more than a route you already
 * have. Sorted by mask so the surviving order does not depend on scan order.
 */
function paretoMinimal(ways) {
    const byMask = new Map();
    for (const w of ways) if (!byMask.has(w.mask)) byMask.set(w.mask, w);
    const masks = [...byMask.keys()];
    return masks
        .filter((m) => !masks.some((other) => other !== m && isSubset(other, m)))
        .sort((a, b) => a - b)
        .map((m) => byMask.get(m));
}

/**
 * Search from every component, through the crossing material, to every other
 * component — collecting the minimal condition sets that get you there.
 *
 * The state is (cell, condition-set); a cell is worth revisiting only with a
 * condition set no earlier visit already dominated. That is what makes two
 * parallel crossings with different requirements come out as two ways across
 * rather than one conjunction of both.
 */
export function findCrossings(grid, componentsResult, options = {}) {
    const { conditionKey } = options;
    if (typeof conditionKey !== 'function') {
        throw new Error('findCrossings needs a conditionKey(condition) helper — condition identity is the game\'s, not the analyzer\'s');
    }
    const { width, height, cells } = grid;
    const { components, indexOf } = componentsResult;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;

    // Condition vocabulary of this region's crossing material, as a bit index
    // per distinct condition.
    const bitOf = new Map();
    const conditionOf = [];
    const bitFor = (condition) => {
        const k = isLatchCondition(condition) ? latchKey(condition) : conditionKey(condition);
        if (!bitOf.has(k)) {
            bitOf.set(k, bitOf.size);
            conditionOf.push(condition);
        }
        return bitOf.get(k);
    };

    const sinks = [];
    const results = new Map(); // "from>to" -> { from, to, ways: [] }
    const overflow = [];
    // RULES (A) — who can OPEN each latched cell: a step INTO it through a
    // direction its `enter` gates allow, from a component, with the mask paid
    // so far. "latch:x,y" -> [{ from, mask }]. A way that itself needed some
    // other latch open is not kept (no chains: fewer ways is the safe side).
    const openers = new Map();
    const noteOpener = (vi, dir, from, mask) => {
        const v = cells[vi];
        if (!v.latch || v.kind === 'sink' || v.enter?.[dir] === null) return;
        if (conditionOf.some((c, bit) => ((mask >> bit) & 1) && isLatchCondition(c))) return;
        const k = latchKey(latchCondition(grid, vi));
        if (!openers.has(k)) openers.set(k, []);
        openers.get(k).push({ from, mask });
    };
    const latchStep = { latch: true };

    for (const source of components) {
        // best[cell] = list of masks reached; `manual` paths are tracked
        // separately because a manual crossing carries no rule at all.
        const best = new Map();
        const queue = [];
        const push = (cellIndex, mask, manual, reasons, tiles) => {
            const key = `${cellIndex}|${manual ? 1 : 0}`;
            const seen = best.get(key);
            if (seen) {
                if (seen.some((m) => isSubset(m, mask))) return;
                best.set(key, [...seen.filter((m) => !isSubset(mask, m)), mask]);
            } else {
                best.set(key, [mask]);
            }
            queue.push({ cellIndex, mask, manual, reasons, tiles });
        };

        const record = (targetIndex, state) => {
            const target = components[targetIndex];
            const k = `${source.id}>${target.id}`;
            if (!results.has(k)) results.set(k, { from: source.id, to: target.id, ways: [] });
            results.get(k).ways.push({
                mask: state.mask,
                manual: state.manual,
                reasons: [...new Set(state.reasons)],
                tiles: state.tiles.map(([x, y]) => [x + ox, y + oy]),
            });
        };

        // Seed: every step OUT of this component. Two adjacent walkable cells
        // are always in the SAME component (that is what the flood did), so a
        // seed step either enters crossing material or leaves the grid.
        for (const [tx, ty] of source.tiles) {
            const ui = ty * width + tx;
            for (const dir of DIR_NAMES) {
                const [dx, dy] = DIRS[dir];
                const nx = tx + dx;
                const ny = ty + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                const vi = ny * width + nx;
                if (indexOf[vi] === source.index) continue;
                const cost = stepCost(grid, ui, vi, dir, latchStep);
                if (!cost) continue;
                let mask = 0;
                let overflowed = false;
                for (const c of cost.conditions) {
                    const bit = bitFor(c);
                    if (bit >= MAX_DISTINCT_CONDITIONS) { overflowed = true; break; }
                    mask |= 1 << bit;
                }
                if (overflowed) {
                    overflow.push([nx + ox, ny + oy]);
                    continue;
                }
                if (!cost.manual) noteOpener(vi, dir, source.id, mask);
                const state = {
                    cellIndex: vi, mask, manual: cost.manual, reasons: cost.manualReasons, tiles: [[nx, ny]],
                };
                if (indexOf[vi] >= 0) { record(indexOf[vi], state); continue; }
                if (cells[vi].kind === 'sink') {
                    sinks.push({ from: source.id, tile: [nx + ox, ny + oy], labels: cells[vi].labels ?? [] });
                    continue;
                }
                push(vi, state.mask, state.manual, state.reasons, state.tiles);
            }
        }

        while (queue.length > 0) {
            const state = queue.shift();
            const cx = state.cellIndex % width;
            const cy = (state.cellIndex - cx) / width;
            for (const dir of DIR_NAMES) {
                const [dx, dy] = DIRS[dir];
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                const vi = ny * width + nx;
                if (indexOf[vi] === source.index) continue; // back where we started
                const cost = stepCost(grid, state.cellIndex, vi, dir, latchStep);
                if (!cost) continue;
                let mask = state.mask;
                let overflowed = false;
                for (const c of cost.conditions) {
                    const bit = bitFor(c);
                    if (bit >= MAX_DISTINCT_CONDITIONS) { overflowed = true; break; }
                    mask |= 1 << bit;
                }
                if (overflowed) { overflow.push([nx + ox, ny + oy]); continue; }
                if (!state.manual && !cost.manual) noteOpener(vi, dir, source.id, mask);
                const next = {
                    cellIndex: vi,
                    mask,
                    manual: state.manual || cost.manual,
                    reasons: [...state.reasons, ...cost.manualReasons],
                    tiles: [...state.tiles, [nx, ny]],
                };
                if (indexOf[vi] >= 0) { record(indexOf[vi], next); continue; }
                if (cells[vi].kind === 'sink') {
                    sinks.push({ from: source.id, tile: [nx + ox, ny + oy], labels: cells[vi].labels ?? [] });
                    continue;
                }
                push(vi, next.mask, next.manual, next.reasons, next.tiles);
            }
        }
    }

    // Reduce each pair to its Pareto-minimal ways. A manual way and a labelled
    // way between the same pair both survive: the labelled one is the rule, the
    // manual one is a second crossing someone still has to look at.
    // A way through a latch NOBODY can open is no way at all: drop it before
    // the reduction, so it never surfaces as a crossing (or a hand-authoring
    // row). That is also why latches are inert where they are absent.
    const openable = (mask) => conditionOf.every((c, bit) => (
        !((mask >> bit) & 1) || !isLatchCondition(c) || openers.has(latchKey(c))
    ));
    for (const entry of results.values()) entry.ways = entry.ways.filter((w) => openable(w.mask));
    for (const [k, entry] of [...results.entries()]) if (entry.ways.length === 0) results.delete(k);

    const crossings = [];
    for (const entry of [...results.values()].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))) {
        const labelled = paretoMinimal(entry.ways.filter((w) => !w.manual));
        const manual = entry.ways.filter((w) => w.manual);
        // A crossing that is free by some route needs no rule at all, and the
        // manual routes beside it are then irrelevant — you can already walk it.
        const free = labelled.some((w) => w.mask === 0);
        crossings.push({
            from: entry.from,
            to: entry.to,
            free,
            conditionSets: free ? [] : labelled.map((w) => ({
                conditions: conditionOf.filter((_, bit) => (w.mask >> bit) & 1),
                tiles: w.tiles,
            })),
            manual: !free && labelled.length === 0 && manual.length > 0,
            manualReasons: free || labelled.length > 0 ? [] : [...new Set(manual.flatMap((w) => w.reasons))],
            // The manual ways, one per distinct condition set, each with every
            // tile any way of that set crossed — what a physics model is asked
            // about (`manualCrossingVerdict`).
            manualWays: free || labelled.length > 0 ? [] : manualWaysOf(manual, conditionOf),
            tiles: (free ? labelled.find((w) => w.mask === 0) : (labelled[0] ?? manual[0]))?.tiles ?? [],
        });
    }

    const latches = new Map([...openers.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, list]) => {
        const byFrom = new Map();
        for (const o of list) {
            if (!byFrom.has(o.from)) byFrom.set(o.from, []);
            byFrom.get(o.from).push(o);
        }
        return [k, [...byFrom.keys()].sort().map((from) => ({
            from,
            conditionSets: paretoMinimal(byFrom.get(from)).map((w) => conditionOf.filter((_, bit) => (w.mask >> bit) & 1)),
        }))];
    }));

    return {
        crossings,
        latches,
        sinks: dedupeSinks(sinks),
        conditionVocabulary: conditionOf,
        overflow: [...new Set(overflow.map(String))].map((s) => s.split(',').map(Number)),
    };
}

function manualWaysOf(manual, conditionOf) {
    const byMask = new Map();
    for (const w of manual) {
        if (!byMask.has(w.mask)) byMask.set(w.mask, new Map());
        for (const t of w.tiles) byMask.get(w.mask).set(`${t[0]},${t[1]}`, t);
    }
    return [...byMask.keys()].sort((a, b) => a - b).map((mask) => ({
        mask,
        conditions: conditionOf.filter((_, bit) => (mask >> bit) & 1),
        tiles: [...byMask.get(mask).values()].sort((a, b) => (a[1] - b[1]) || (a[0] - b[0])),
    }));
}

function dedupeSinks(sinks) {
    const seen = new Map();
    for (const s of sinks) {
        const k = `${s.from}|${s.tile}`;
        if (!seen.has(k)) seen.set(k, s);
    }
    return [...seen.values()].sort((a, b) => a.from.localeCompare(b.from) || a.tile[1] - b.tile[1] || a.tile[0] - b.tile[0]);
}

/**
 * Fuse components that a FREE crossing joins in both directions.
 *
 * The flood in part 1 only walks cells that are walkable outright, so a piece of
 * crossing material that costs nothing in the direction it is used — the east
 * and west sides of a cave mouth, whose gate is on its north face — leaves two
 * components either side of one continuous walk. "Zero-item component" means
 * mutually free-reachable, so those are one sub-region, and splitting them would
 * put a free internal exit between two halves of the same place.
 *
 * @returns a rebuilt componentsResult, or null when nothing merged
 */
function mergeFreeBidirectional(grid, componentsResult, crossings) {
    const { components, indexOf } = componentsResult;
    const parent = components.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const byId = new Map(components.map((c) => [c.id, c.index]));

    const free = new Set(crossings.filter((c) => c.free).map((c) => `${c.from}>${c.to}`));
    let merged = false;
    for (const c of crossings) {
        if (!c.free || !free.has(`${c.to}>${c.from}`)) continue;
        const a = find(byId.get(c.from));
        const b = find(byId.get(c.to));
        if (a === b) continue;
        parent[Math.max(a, b)] = Math.min(a, b);
        merged = true;
    }
    if (!merged) return null;

    const groups = new Map();
    for (let i = 0; i < components.length; i += 1) {
        const root = find(i);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(...components[i].tiles);
    }
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const rebuiltTiles = [...groups.values()]
        .map((tiles) => {
            tiles.sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
            return tiles;
        })
        .sort((a, b) => (a[0][1] - b[0][1]) || (a[0][0] - b[0][0]));
    const ids = stableComponentIds(grid, rebuiltTiles);
    const rebuilt = rebuiltTiles
        .map((tiles, index) => ({
            index,
            id: ids[index],
            anchor: [tiles[0][0] + ox, tiles[0][1] + oy],
            tiles,
            size: tiles.length,
        }));

    const nextIndexOf = new Int32Array(indexOf.length).fill(-1);
    for (const c of rebuilt) {
        for (const [x, y] of c.tiles) nextIndexOf[y * grid.width + x] = c.index;
    }
    return { components: rebuilt, indexOf: nextIndexOf };
}

// --- rule tidying ------------------------------------------------------------
//
// Composing conditions in series and in parallel produces rules that are
// correct but say the same thing twice — a swim across followed by a waterfall
// climb comes out as `Has(Progressive Swim) AND Has(Progressive Swim, 2)`. This
// is not game knowledge: `Has` is a Rule Builder built-in and n copies imply
// n-1, so the collapse is sound for any game.

const hasKeyOf = (node) => (
    node?.rule === 'Has'
    && node.children === undefined
    && typeof node.args?.item_name === 'string'
    && (node.args.count === undefined || Number.isInteger(node.args.count))
    && Object.keys(node.args).every((k) => k === 'item_name' || k === 'count')
        ? node.args.item_name
        : null
);

/** Flatten nested And/Or, drop duplicates, and collapse Has counts. */
export function simplifyRule(node) {
    if (!node || typeof node !== 'object' || !Array.isArray(node.children)) return node;
    const op = node.rule;
    if (op !== 'And' && op !== 'Or') return node;

    const flat = [];
    for (const raw of node.children) {
        const child = simplifyRule(raw);
        if (child?.rule === op && Array.isArray(child.children)) flat.push(...child.children);
        else flat.push(child);
    }

    // An AND wants the STRONGEST count of each item (it subsumes the weaker
    // ones); an OR wants the weakest (the cheapest way in).
    const strongest = op === 'And';
    const counts = new Map();
    for (const child of flat) {
        const name = hasKeyOf(child);
        if (name === null) continue;
        const count = child.args.count ?? 1;
        const seen = counts.get(name);
        if (seen === undefined || (strongest ? count > seen : count < seen)) counts.set(name, count);
    }

    const kept = [];
    const emitted = new Set();
    for (const child of flat) {
        const name = hasKeyOf(child);
        if (name !== null) {
            if (emitted.has(name)) continue;
            emitted.add(name);
            const count = counts.get(name);
            kept.push(count > 1
                ? { rule: 'Has', args: { item_name: name, count } }
                : { rule: 'Has', args: { item_name: name } });
            continue;
        }
        const k = JSON.stringify(child);
        if (emitted.has(k)) continue;
        emitted.add(k);
        kept.push(child);
    }

    // ABSORPTION, And only: `A ∧ (A ∨ B) = A`. An `Or` of plain `Has` children that a SIBLING already implies (a `Has`
    // it lists at no greater count, or an `Or` of `Has` all of which it lists) adds nothing to the And. ⛓ RULES
    // rules-fire-breaks-rocks: a rock occupied on `Or(Sword, Spear, Fire)` and entered from a side with no flame
    // stance on `Or(Sword, Spear)` reads `Or(Sword, Spear)` from that side.
    const absorbed = op === 'And' ? absorbAnd(kept) : kept;
    if (absorbed.length === 0) return node;
    if (absorbed.length === 1) return absorbed[0];
    return { ...node, children: absorbed };
}

/** The `Has` children of an `Or` made only of `Has`, as `name -> count`; null for anything else. */
function plainHasOr(node) {
    if (node?.rule !== 'Or' || !Array.isArray(node.children)) return null;
    const out = new Map();
    for (const c of node.children) {
        const name = hasKeyOf(c);
        if (name === null) return null;
        out.set(name, c.args.count ?? 1);
    }
    return out;
}

function absorbAnd(children) {
    const ors = children.map(plainHasOr);
    // `d` implies the Or `c` when every way `d` is satisfied satisfies `c`.
    const implies = (d, di, c) => {
        const name = hasKeyOf(d);
        if (name !== null) return c.has(name) && c.get(name) <= (d.args.count ?? 1);
        const dOr = ors[di];
        return dOr !== null && [...dOr].every(([n, k]) => c.has(n) && c.get(n) <= k);
    };
    const implier = new Map();
    children.forEach((child, ci) => {
        const c = ors[ci];
        if (c === null) return;
        const di = children.findIndex((d, i) => i !== ci && !implier.has(i) && implies(d, i, c));
        if (di >= 0) implier.set(ci, di);
    });
    // The survivor takes the place of the first child it absorbed, so the And keeps the order it had.
    const out = [];
    const placed = new Set();
    children.forEach((child, i) => {
        const at = implier.has(i) ? implier.get(i) : i;
        if (placed.has(at)) return;
        placed.add(at);
        out.push(children[at]);
    });
    return out;
}

// --- part 2b: crossings -> internal exits ------------------------------------

/**
 * Fold the crossings into `internal_exits` rows.
 *
 * Both directions of a pair are computed independently (a waterfall is free
 * down and gated up), so they are compared and collapsed into ONE bidirectional
 * row only when they came out identical. `bidirectional` is always written
 * explicitly — the format forbids a default.
 */
export function buildInternalExits(crossings, options = {}) {
    const { resolveCondition } = options;
    if (typeof resolveCondition !== 'function') {
        throw new Error('buildInternalExits needs a resolveCondition(condition, ...) helper');
    }

    const ruleFor = (crossing) => {
        if (crossing.free) return { rule: null, unresolved: [] };
        if (crossing.manual || crossing.conditionSets.length === 0) return { rule: null, unresolved: [] };
        const alternatives = [];
        const unresolved = [];
        for (const set of crossing.conditionSets) {
            const parts = [];
            let ok = true;
            for (const condition of set.conditions) {
                const resolved = resolveCondition(condition);
                if (!resolved) { ok = false; unresolved.push(condition); break; }
                parts.push(resolved);
            }
            if (!ok) continue;
            alternatives.push(simplifyRule(parts.length === 1 ? parts[0] : { rule: 'And', children: parts }));
        }
        // A single unresolvable way among several is not a free pass: dropping
        // it would claim the crossing is HARDER than it is, which is the safe
        // direction, but claiming it when nothing resolved would invent a rule.
        if (alternatives.length === 0) return { rule: null, unresolved };
        const rule = simplifyRule(alternatives.length === 1 ? alternatives[0] : { rule: 'Or', children: alternatives });
        return { rule, unresolved };
    };

    const byPair = new Map();
    for (const c of crossings) {
        const key = [c.from, c.to].sort().join('\0');
        if (!byPair.has(key)) byPair.set(key, {});
        byPair.get(key)[`${c.from}>${c.to}`] = c;
    }

    const rows = [];
    const needsAuthoring = [];
    const unresolvedConditions = [];
    for (const c of crossings) {
        const key = [c.from, c.to].sort().join('\0');
        const pair = byPair.get(key);
        const reverse = pair[`${c.to}>${c.from}`];
        const forward = ruleFor(c);
        unresolvedConditions.push(...forward.unresolved);
        const manual = c.manual || (!c.free && forward.rule === null);
        const row = {
            from: c.from,
            to: c.to,
            bidirectional: false,
            source: manual ? DEFAULT_EXIT_SOURCE : 'analyzer',
        };
        if (forward.rule) row.access_rule = forward.rule;

        if (reverse) {
            const back = ruleFor(reverse);
            const backManual = reverse.manual || (!reverse.free && back.rule === null);
            const same = manual === backManual
                && JSON.stringify(forward.rule ?? null) === JSON.stringify(back.rule ?? null);
            if (same) {
                // Emit the pair once, from the lexicographically first endpoint,
                // so the output does not depend on which side was scanned first.
                if (c.from > c.to) continue;
                row.bidirectional = true;
            }
        }
        if (manual) {
            needsAuthoring.push({
                from: row.from,
                to: row.to,
                bidirectional: row.bidirectional,
                reasons: c.manualReasons,
                tiles: c.tiles,
            });
        }
        rows.push(row);
    }

    rows.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    return { rows, needsAuthoring, unresolvedConditions };
}

// --- part 3: the merge -------------------------------------------------------

/**
 * Every component that can REACH a cell through the crossing material, with the
 * Pareto-minimal condition sets that get there.
 *
 * This is `findCrossings` run backwards from one target: the state is
 * (cell, condition-set) and a cell is expanded to the neighbours that can STEP
 * ONTO it, so the invariant is "reaching this cell implies reaching the target".
 * The step rules are `stepCost`'s — the same faces, the same direction gates,
 * the same refusal to walk out of a sink — which is why a one-way face is
 * honoured here and proximity never was.
 *
 * ⛓ RULES waterfall-door — it also answers what EVERY way onto the cell pays
 * (`necessary`): the conditions common to the masks of all ways, from every
 * component and from every landing (`options.arrivalTiles`) the search walks
 * through. Unlike one component's `conditionSets` (each a whole path's
 * conjunction), this is never stricter than the game. Empty when a way
 * overflowed `MAX_DISTINCT_CONDITIONS`: that way's mask is unknown.
 */
function componentsReaching(grid, componentsResult, sx, sy, options = {}) {
    const conditionKey = options.conditionKey ?? ((c) => JSON.stringify(c));
    const { width, height } = grid;
    const { components, indexOf } = componentsResult;

    const bitOf = new Map();
    const conditionOf = [];
    const bitFor = (condition) => {
        const k = conditionKey(condition);
        if (!bitOf.has(k)) {
            bitOf.set(k, bitOf.size);
            conditionOf.push(condition);
        }
        return bitOf.get(k);
    };

    const best = new Map(); // "cell|manual" -> masks already reached
    const queue = [];
    const push = (state) => {
        const key = `${state.cellIndex}|${state.manual ? 1 : 0}`;
        const seen = best.get(key);
        if (seen) {
            if (seen.some((m) => isSubset(m, state.mask))) return;
            best.set(key, [...seen.filter((m) => !isSubset(state.mask, m)), state.mask]);
        } else {
            best.set(key, [state.mask]);
        }
        queue.push(state);
    };

    const hits = new Map(); // component index -> ways
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const landings = new Set((options.arrivalTiles?.() ?? [])
        .map(([ax, ay]) => [ax - ox, ay - oy])
        .filter(([gx, gy]) => gx >= 0 && gy >= 0 && gx < width && gy < height)
        .map(([gx, gy]) => gy * width + gx));
    /** The bits of a cell's OWN conditions (what standing on it pays); null when one overflows. */
    const standMask = (ci) => {
        let mask = 0;
        for (const c of grid.cells[ci].conditions ?? []) {
            const bit = bitFor(c);
            if (bit >= MAX_DISTINCT_CONDITIONS) return null;
            mask |= 1 << bit;
        }
        return mask;
    };
    let necessaryMask = ~0;
    let waysIn = 0;
    let overflowedAny = false;
    const landingHits = []; // ways onto the target that START on a landing, reached before any component
    push({ cellIndex: sy * width + sx, mask: 0, manual: false, reasons: [], depth: 0 });
    while (queue.length > 0) {
        const state = queue.shift();
        if (landings.has(state.cellIndex)) {
            // ⛓ RULES certifier-tail — a landing ON gated material pays that cell's own conditions: the game puts
            // the player there, but standing there needs them (L111 lands L3's way in on the water at [1,4]; without
            // the Swim the player drowns, `Player.as:1456`, before the door at [0,4] is touched). The crossing that
            // lands there is charged the same cell by the landing gates, so this is never stricter than the game.
            const own = standMask(state.cellIndex);
            if (own === null) overflowedAny = true;
            else {
                necessaryMask &= state.mask | own;
                waysIn += 1;
                landingHits.push({ cellIndex: state.cellIndex, mask: state.mask | own });
            }
        }
        const cx = state.cellIndex % width;
        const cy = (state.cellIndex - cx) / width;
        for (const dir of DIR_NAMES) {
            const [dx, dy] = DIRS[dir];
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const n = ny * width + nx;
            // Backwards: can the NEIGHBOUR step onto the cell we are standing on?
            const cost = stepCost(grid, n, state.cellIndex, OPPOSITE[dir]);
            if (!cost) continue;
            let mask = state.mask;
            let overflowed = false;
            for (const c of cost.conditions) {
                const bit = bitFor(c);
                if (bit >= MAX_DISTINCT_CONDITIONS) { overflowed = true; break; }
                mask |= 1 << bit;
            }
            if (overflowed) { overflowedAny = true; continue; }
            const next = {
                cellIndex: n,
                mask,
                manual: state.manual || cost.manual,
                reasons: [...state.reasons, ...cost.manualReasons],
                depth: state.depth + 1,
            };
            if (indexOf[n] >= 0) {
                necessaryMask &= mask;
                waysIn += 1;
                if (!hits.has(indexOf[n])) hits.set(indexOf[n], []);
                hits.get(indexOf[n]).push(next);
                continue;
            }
            push(next);
        }
    }

    const necessary = overflowedAny || waysIn === 0 ? []
        : conditionOf.filter((_, bit) => (necessaryMask >> bit) & 1);
    const reaching = [...hits.entries()]
        .map(([index, ways]) => {
            const labelled = paretoMinimal(ways.filter((w) => !w.manual));
            const manualWays = ways.filter((w) => w.manual);
            const free = labelled.some((w) => w.mask === 0);
            // ⛓ RULES obstacle-events — the conditions EVERY manual way charges. A way through material
            // with no derivable rule still crosses the transcription's gated cells on its way, and what
            // all of them share is necessary whatever the manual material turns out to be (L0's door to
            // L1 sits inside the house mask and its only approach is the breakable rock under it).
            const shared = manualWays.reduce((m, w) => m & w.mask, manualWays.length > 0 ? ~0 : 0);
            return {
                component: components[index],
                free,
                manual: labelled.length === 0 && manualWays.length > 0,
                depth: Math.min(...ways.map((w) => w.depth)),
                conditionSets: free ? [] : labelled.map((w) => ({
                    conditions: conditionOf.filter((_, bit) => (w.mask >> bit) & 1),
                })),
                manualReasons: labelled.length > 0 ? [] : [...new Set(manualWays.flatMap((w) => w.reasons))],
                manualNecessary: labelled.length > 0 ? [] : conditionOf.filter((_, bit) => (shared >> bit) & 1),
            };
        })
        .sort((a, b) => (
            (b.free ? 1 : 0) - (a.free ? 1 : 0)
            || (a.manual ? 1 : 0) - (b.manual ? 1 : 0)
            || a.depth - b.depth
            || a.component.id.localeCompare(b.component.id)
        ));
    // Per landing tile, its Pareto-minimal ways (additive; RULES l89-feather reads them with `alternatives`).
    const byLanding = new Map();
    for (const h of landingHits) {
        if (!byLanding.has(h.cellIndex)) byLanding.set(h.cellIndex, []);
        byLanding.get(h.cellIndex).push(h);
    }
    const landingWays = [...byLanding.entries()].sort(([a], [b]) => a - b).map(([ci, ways]) => ({
        tile: [ci % width + ox, (ci - (ci % width)) / width + oy],
        conditionSets: paretoMinimal(ways).map((w) => ({ conditions: conditionOf.filter((_, bit) => (w.mask >> bit) & 1) })),
    }));
    return { reaching, necessary, landingWays, overflowed: overflowedAny };
}

/** Nearest component by proximity, ignoring whether you could ever walk there. */
function nearestComponent(grid, componentsResult, x, y) {
    const { width, height } = grid;
    const { components, indexOf } = componentsResult;
    const seen = new Uint8Array(width * height);
    let frontier = [y * width + x];
    seen[y * width + x] = 1;
    for (let depth = 0; depth < width + height && frontier.length > 0; depth += 1) {
        const hits = new Set();
        const next = [];
        for (const i of frontier) {
            const cx = i % width;
            const cy = (i - cx) / width;
            for (const dir of DIR_NAMES) {
                const [dx, dy] = DIRS[dir];
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                const n = ny * width + nx;
                if (seen[n]) continue;
                seen[n] = 1;
                if (indexOf[n] >= 0) hits.add(indexOf[n]);
                else if (grid.cells[n].kind !== 'wall') next.push(n);
            }
        }
        if (hits.size > 0) {
            return {
                component: [...hits].map((i) => components[i]).sort((a, b) => a.id.localeCompare(b.id))[0],
                candidates: hits.size,
                depth: depth + 1,
            };
        }
        frontier = next;
    }
    return null;
}

/**
 * Which component an atlas tile belongs to — or, when it does not sit on a
 * walkable cell at all (a door drawn on a wall tile is the normal case), the
 * component that can REACH it through the crossing material.
 *
 * ⛔ REACHABLE-FROM, NEVER NEAREST (R7 slice 5). Proximity picked the wrong side
 * of a one-way face: Seedling's L12 teleporter to L83 sits on a cave mouth whose
 * north face is walled in both directions, and the nearest component was the one
 * north of the face — the side you can never come from. The same defect wore two
 * more costumes in the same map (a teleporter inside a building's footprint, a
 * teleporter beside a pit), because "nearest" and "reachable" are different
 * questions and only one of them is the one being asked.
 *
 * Three outcomes, all reported:
 *   - `exact`      the tile is walkable and IS in the component;
 *   - `reachable`  crossing material stands between them, and the conditions it
 *                  charges come back in `conditionSets` — a consumer that
 *                  ignores them is being PERMISSIVE and can count how often.
 *                  When only MANUAL material reaches it, `conditionSets` is
 *                  empty and `manualNecessary` (RULES obstacle-events) names
 *                  the gated conditions every one of those ways charges;
 *   - neither      nothing can reach the tile. The proximity answer is kept as
 *                  a last resort (a lost binding seals a map, and a permissive
 *                  refusal beats an accurate wall), flagged as the finding it is.
 */
export function componentForTile(grid, componentsResult, tile, options = {}) {
    const { width, height } = grid;
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const x = tile[0] - ox;
    const y = tile[1] - oy;
    if (x < 0 || y < 0 || x >= width || y >= height) {
        return { component: null, exact: false, reachable: false, reason: 'outside the analyzed grid' };
    }
    const { components, indexOf } = componentsResult;
    const direct = indexOf[y * width + x];
    if (direct >= 0) return { component: components[direct], exact: true, reachable: true };

    const { reaching, necessary, landingWays, overflowed } = componentsReaching(grid, componentsResult, x, y, options);
    if (reaching.length > 0) {
        const [chosen] = reaching;
        const how = chosen.free
            ? 'freely'
            : (chosen.manual
                ? `through material with no derivable rule (${chosen.manualReasons.join('; ') || 'unlabelled'})`
                : `only through ${chosen.conditionSets.length} gated way(s)`);
        return {
            component: chosen.component,
            exact: false,
            reachable: true,
            free: chosen.free,
            manual: chosen.manual,
            conditionSets: chosen.conditionSets,
            necessary,
            manualReasons: chosen.manualReasons,
            ...(chosen.manual && chosen.manualNecessary.length > 0 ? { manualNecessary: chosen.manualNecessary } : {}),
            // The OTHER components that reach the tile, in the same order, each with its own ways (additive): a
            // caller that binds by cost rather than by distance (RULES l89-feather) reads them; nothing else does.
            alternatives: reaching.slice(1).map((r) => ({
                component: r.component, free: r.free, manual: r.manual, depth: r.depth, conditionSets: r.conditionSets,
            })),
            // The ways that start on a LANDING and meet no component first (`options.arrivalTiles`), and whether any
            // way overflowed the condition vocabulary (then `necessary` is empty and none of this is complete).
            landingWays,
            reachOverflowed: overflowed,
            reason: `tile is not walkable; assigned to the component that reaches it ${how}`
                + ` (${reaching.length} candidate${reaching.length === 1 ? '' : 's'} at distance ${chosen.depth})`,
        };
    }

    if (typeof options.modelReach === 'function') {
        // The model is asked only for what is SOLID; gated material is the
        // transcription's, so the flood stays out of it (see the contract).
        const enterable = (ax, ay) => {
            const gx = ax - ox;
            const gy = ay - oy;
            if (gx < 0 || gy < 0 || gx >= width || gy >= height) return false;
            const kind = grid.cells[gy * width + gx]?.kind;
            return kind === 'open' || kind === 'wall' || kind === 'manual';
        };
        let distance = 0;
        for (const [ax, ay] of options.modelReach({ tile: [x + ox, y + oy], enterable }) ?? []) {
            distance += 1;
            const gx = ax - ox;
            const gy = ay - oy;
            if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
            const hit = indexOf[gy * width + gx];
            if (hit < 0) continue;
            return {
                component: components[hit],
                exact: false,
                reachable: true,
                free: true,
                manual: false,
                conditionSets: [],
                manualReasons: [],
                model: true,
                reason: 'tile is not walkable in the transcription and no component reaches it through the crossing '
                    + `material; the physics model's flood from it reaches this component first (at [${ax},${ay}], `
                    + `the ${distance}${distance === 1 ? 'st' : 'th'} tile it enters)`,
            };
        }
        // The model reached no component either: fall through to the named
        // proximity FINDING (a pit field's inner pits, which only a fall
        // reaches), and past it to no component at all, which the caller
        // refuses by name rather than bucketing.
    }

    const near = nearestComponent(grid, componentsResult, x, y);
    if (near) {
        return {
            component: near.component,
            exact: false,
            reachable: false,
            reason: 'tile is not walkable and NO component can reach it through the crossing material'
                + `; assigned to the nearest one by proximity (${near.candidates} candidate${near.candidates === 1 ? '' : 's'}`
                + ` at distance ${near.depth}) — a finding, not a placement`,
        };
    }
    return { component: null, exact: false, reachable: false, reason: 'no walkable component is reachable from this tile' };
}

/**
 * RULES (A) — resolve "the latched cell was opened" for one region: Or over
 * every component that can open it of And(CanReachRegion(<that component's AP
 * region>), <what opening costs from there>). Holding it implies the opener's
 * side is already reachable, so a crossing priced with it adds a way BACK and
 * never a new place. Every other condition goes to the caller's resolver.
 */
function latchResolver(regionId, latches, resolveCondition) {
    if (typeof resolveCondition !== 'function') return resolveCondition;
    return (condition, ...rest) => {
        if (!isLatchCondition(condition)) return resolveCondition(condition, ...rest);
        const ways = [];
        for (const { from, conditionSets } of latches?.get(latchKey(condition)) ?? []) {
            for (const set of conditionSets) {
                const parts = set.map((c) => resolveCondition(c, ...rest));
                if (parts.some((p) => !p)) continue;
                ways.push(simplifyRule({
                    rule: 'And',
                    children: [{ rule: 'CanReachRegion', args: { region_name: apRegionName(regionId, from) } }, ...parts],
                }));
            }
        }
        if (ways.length === 0) return null;
        return simplifyRule(ways.length === 1 ? ways[0] : { rule: 'Or', children: ways });
    };
}

/**
 * RULES lock-events — **THE SAME ROWS, EACH LATCH PRICED AS THE CALLER'S EVENT.**
 * `options.latchEvent(tile)` (an atlas tile `[x, y]` of a latched cell) answers
 * the rule that says "this cell was opened" in the caller's own vocabulary (a
 * game-state event the game sets when it opens), or null to keep RULES (A)'s
 * `CanReachRegion` form for that cell. The atlas rows are NOT touched: this is a
 * projection the caller hands its compiler (`internalExitRules`), returned as
 * `{from, to, base_rule, access_rule}` for exactly the rows whose rule changed,
 * with `base_rule` the atlas row's own rule so the compiler can refuse a row
 * something else rewrote since. Re-pricing a latch changes a rule, never which
 * rows exist; a row set that differs is a contract break and throws.
 */
function projectLatchEvents(crossings, rows, regionId, latches, options) {
    const reach = latchResolver(regionId, latches, options.resolveCondition);
    const resolveCondition = (condition, ...rest) => {
        if (!isLatchCondition(condition)) return options.resolveCondition(condition, ...rest);
        return options.latchEvent([...condition.latchOpened]) ?? reach(condition, ...rest);
    };
    const projected = buildInternalExits(crossings, { ...options, resolveCondition }).rows;
    const shape = (r) => `${r.from}>${r.to}|${r.bidirectional}|${r.source}`;
    if (projected.length !== rows.length || projected.some((r, i) => shape(r) !== shape(rows[i]))) {
        throw new Error(`${regionId}: pricing its latches as events changed its internal exit rows `
            + `(${rows.map(shape).join(', ')} -> ${projected.map(shape).join(', ')})`);
    }
    return projected.flatMap((r, i) => (
        JSON.stringify(r.access_rule ?? null) === JSON.stringify(rows[i].access_rule ?? null) ? []
            : [{ from: r.from, to: r.to, base_rule: rows[i].access_rule ?? null, access_rule: r.access_rule ?? null }]));
}

/**
 * RULES logical-links — settle the manual crossings with the caller's physics
 * model (`options.manualCrossingVerdict`, see the contract).
 *
 * Applied AFTER the free-pair fusion, on purpose: a model-walkable crossing
 * becomes a free ROW and never fuses its components, so the sub-region names
 * (which are AP region names) stay what the transcription made them. A sealed
 * one is dropped: the transcription's open-by-default for material it cannot
 * read was a permissive guess, and the model has now answered it.
 */
function applyManualCrossingVerdicts(grid, componentsResult, crossings, options) {
    const verdictOf = options.manualCrossingVerdict;
    if (typeof verdictOf !== 'function') return { crossings, modelVerdicts: [] };
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const atlasTiles = (tiles) => tiles.map(([x, y]) => [x + ox, y + oy]);
    const byId = new Map(componentsResult.components.map((c) => [c.id, c]));
    const via = [];
    for (let i = 0; i < grid.cells.length; i += 1) {
        if (grid.cells[i]?.kind !== 'manual') continue;
        via.push([(i % grid.width) + ox, Math.floor(i / grid.width) + oy]);
    }
    const out = [];
    const modelVerdicts = [];
    for (const c of crossings) {
        if (!c.manual || !(c.manualWays?.length > 0)) { out.push(c); continue; }
        const from = atlasTiles(byId.get(c.from).tiles);
        const to = atlasTiles(byId.get(c.to).tiles);
        const verdicts = c.manualWays.map((w) => verdictOf({
            from, to, via, corridor: w.tiles, conditions: w.conditions,
        }));
        // One undecided way leaves the whole crossing to a hand: settling the
        // rest would claim a completeness the model did not give.
        if (verdicts.some((v) => v === undefined)) { out.push(c); continue; }
        const walked = c.manualWays.filter((_, i) => verdicts[i] === true);
        const ways = paretoMinimal(walked);
        modelVerdicts.push({
            from: c.from,
            to: c.to,
            walkable: ways.length > 0,
            ways: ways.map((w) => w.conditions),
            sealed: c.manualWays.length - walked.length,
            reasons: c.manualReasons,
        });
        if (ways.length === 0) continue;
        const free = ways.some((w) => w.mask === 0);
        out.push({
            ...c,
            free,
            manual: false,
            manualWays: [],
            manualReasons: [],
            conditionSets: free ? [] : ways.map((w) => ({ conditions: w.conditions, tiles: w.tiles })),
            tiles: ways[0].tiles,
        });
    }
    return { crossings: out, modelVerdicts };
}

/**
 * RULES burnable-trees — `{ sealedIn: { conditions } }` when the tile's own cell
 * is gated (or a sink) with conditions and the caller's `tileSolid` oracle says the body has no place on it
 * (see the contract); otherwise nothing.
 */
function sealedInOf(grid, tile, options) {
    if (typeof options.tileSolid !== 'function') return {};
    const x = tile[0] - (grid.origin?.x ?? 0);
    const y = tile[1] - (grid.origin?.y ?? 0);
    if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return {};
    const cell = grid.cells[y * grid.width + x];
    // ⛓ RULES obstacle-events — a `manual` cell counts too: an item-gated solid under material the
    // transcription cannot price (L0's breakablerock@80,112 inside the house mask) keeps its own
    // conditions, and the model, not the cell kind, says whether the body has a place there.
    const kinds = ['gated', 'sink', 'manual'];
    if (!kinds.includes(cell?.kind) || !(cell.conditions?.length > 0)) return {};
    if (options.tileSolid({ tile: [tile[0], tile[1]] }) !== true) return {};
    return { sealedIn: { conditions: cell.conditions } };
}

/**
 * Analyze one atlas region against its grid.
 *
 * Pure: it computes a PROPOSAL and touches nothing. `applyRegionAnalysis`
 * commits it.
 */
export function analyzeRegion(region, grid, options = {}) {
    let componentsResult = findComponents(grid);
    let crossingsResult = findCrossings(grid, componentsResult, options);
    // Fusing a free bidirectional pair can only ever remove crossings, so this
    // settles; the bound is a backstop, not an expectation.
    for (let pass = 0; pass < 16; pass += 1) {
        const fused = mergeFreeBidirectional(grid, componentsResult, crossingsResult.crossings);
        if (!fused) break;
        componentsResult = fused;
        crossingsResult = findCrossings(grid, componentsResult, options);
    }
    const { components } = componentsResult;
    const { sinks, overflow, latches } = crossingsResult;
    const { crossings, modelVerdicts } = applyManualCrossingVerdicts(grid, componentsResult, crossingsResult.crossings, options);
    const { rows, needsAuthoring, unresolvedConditions } = buildInternalExits(crossings, {
        ...options,
        resolveCondition: latchResolver(region.region_id, latches, options.resolveCondition),
    });
    const latchProjection = typeof options.latchEvent === 'function'
        ? projectLatchEvents(crossings, rows, region.region_id, latches, options)
        : [];

    const bindings = [];
    for (const exit of region.exits ?? []) {
        const hit = componentForTile(grid, componentsResult, exit.entrance_tile, options);
        bindings.push({
            kind: 'exit', id: exit.exit_id, tile: exit.entrance_tile, ...hit,
            ...sealedInOf(grid, exit.entrance_tile, options),
        });
    }
    for (const loc of region.locations ?? []) {
        const hit = componentForTile(grid, componentsResult, loc.tile, options);
        bindings.push({ kind: 'location', id: loc.name, tile: loc.tile, ...hit, ...sealedInOf(grid, loc.tile, options) });
    }

    // A pit that drops out of this region is a real exit the atlas does not
    // have yet. It is reported, never dropped: a silent drop reads as a
    // complete map.
    const boundaryCandidates = sinks.map((s) => ({
        sub_region: s.from,
        tile: s.tile,
        labels: s.labels,
        note: 'one-way drop out of this region — a boundary exit candidate, not an internal crossing',
    }));

    return {
        region_id: region.region_id,
        components,
        crossings,
        internal_exits: rows,
        latch_projection: latchProjection,
        latches,
        bindings,
        needs_authoring: needsAuthoring,
        model_verdicts: modelVerdicts,
        boundary_candidates: boundaryCandidates,
        unresolved_conditions: unresolvedConditions,
        unclassified: grid.unclassified ?? [],
        review: grid.review ?? [],
        overflow,
        // The shape the atlas will take. A single component carries NO subgraph:
        // a region with no traversal obstacle carries no boilerplate, and a
        // one-entry subgraph is exactly what the validator warns about.
        split: components.length > 1,
        componentsResult,
    };
}

/**
 * Commit an analysis onto an atlas region, in place.
 *
 * Ruling 2 in one function: the analyzer owns its own rows and nothing else.
 * Hand-authored internal exits survive with their endpoints REMAPPED — a
 * sub-region has no tiles of its own, so the map from old id to new is read off
 * the exits and locations that were bound to it, and a sub-region that bound
 * nothing cannot be remapped and is reported instead of being guessed at.
 */
export function applyRegionAnalysis(atlas, analysis, options = {}) {
    const region = (atlas.regions ?? []).find((r) => r.region_id === analysis.region_id);
    if (!region) throw new Error(`atlas has no region "${analysis.region_id}"`);

    const previous = region.subgraph?.internal_exits ?? [];
    const preserved = previous.filter((e) => internalExitSource(e) !== 'analyzer');
    const newIdOf = new Map(); // old sub_region -> new sub_region

    const bindingFor = (kind, id) => analysis.bindings.find((b) => b.kind === kind && b.id === id);
    const problems = [];

    // Old -> new, learned from what each old sub-region actually held.
    const votes = new Map();
    const vote = (oldSub, newSub) => {
        if (!oldSub || !newSub) return;
        if (!votes.has(oldSub)) votes.set(oldSub, new Map());
        const m = votes.get(oldSub);
        m.set(newSub, (m.get(newSub) ?? 0) + 1);
    };
    for (const exit of region.exits ?? []) vote(exit.sub_region, bindingFor('exit', exit.exit_id)?.component?.id);
    for (const loc of region.locations ?? []) vote(loc.sub_region, bindingFor('location', loc.name)?.component?.id);
    for (const [oldSub, tally] of votes) {
        const winner = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
        if (winner) newIdOf.set(oldSub, winner[0]);
    }

    const subRegions = analysis.components.map((c) => c.id);

    if (!analysis.split) {
        // One component: the region has no traversal obstacle. Drop the
        // subgraph entirely rather than emitting a degenerate one-entry one.
        for (const e of preserved) {
            problems.push({
                kind: 'dropped_manual_exit',
                message: `hand-authored internal exit ${e.from} -> ${e.to} was dropped: the analyzer finds no split in this region`,
                edge: e,
            });
        }
        delete region.subgraph;
        for (const exit of region.exits ?? []) delete exit.sub_region;
        for (const loc of region.locations ?? []) delete loc.sub_region;
        if (atlas.vanilla_layout?.start_region === region.region_id) delete atlas.vanilla_layout.start_sub_region;
        if (region.annotations?.rules_source === 'analyzer' || region.annotations?.rules_source === 'mixed') {
            region.annotations.rules_source = DEFAULT_EXIT_SOURCE;
        }
        finishStamp(atlas, options);
        return { region, problems, sub_regions: [], internal_exits: [] };
    }

    // Remap the preserved rows; a row whose endpoint cannot be placed is
    // reported and dropped rather than silently rewired to the wrong piece.
    const remapped = [];
    for (const e of preserved) {
        const from = newIdOf.get(e.from) ?? (subRegions.includes(e.from) ? e.from : null);
        const to = newIdOf.get(e.to) ?? (subRegions.includes(e.to) ? e.to : null);
        if (!from || !to || from === to) {
            problems.push({
                kind: 'unmappable_manual_exit',
                message: `hand-authored internal exit ${e.from} -> ${e.to} could not be remapped onto the new split`
                    + `${from === to && from ? ` (both endpoints land in "${from}")` : ''} — re-author it`,
                edge: e,
            });
            continue;
        }
        remapped.push({ ...e, from, to, source: internalExitSource(e) });
    }

    // Round trip. The analyzer writes its OWN unlabelled crossings as
    // source:"manual" — that is what "someone has to author this" means in the
    // format — so a second run would preserve them as hand-authored AND emit
    // them again. Two rows, growing by one every run.
    //
    // The two cases that are really the same edge twice, and nothing else:
    const sameEdge = (a, b) => a.from === b.from && a.to === b.to && a.bidirectional === b.bidirectional;
    const fresh = analysis.internal_exits.filter((row) => !(
        // 2. the analyzer still cannot label this crossing, but the author has:
        //    their rule stands, and re-adding the unlabelled version would
        //    reopen a question that has been answered.
        row.source !== 'analyzer' && row.access_rule === undefined
        && remapped.some((e) => sameEdge(e, row) && e.access_rule !== undefined)
    ));
    const kept = remapped.filter((e) => !(
        // 1. a ruleless preserved row the analyzer has just re-emitted: it is
        //    the same edge, carrying no information the fresh row lacks.
        e.access_rule === undefined
        && analysis.internal_exits.some((row) => sameEdge(e, row))
    ));

    region.subgraph = {
        sub_regions: subRegions,
        internal_exits: [...fresh, ...kept],
    };

    const assign = (target, label) => {
        const binding = analysis.bindings.find((b) => b.kind === label.kind && b.id === label.id);
        if (!binding?.component) {
            problems.push({
                kind: 'unplaced',
                message: `${label.kind} "${label.id}" could not be placed in any component (${binding?.reason ?? 'no binding'})`,
            });
            // Keep a valid document: an unplaceable member goes to the first
            // sub-region, and the problem list says so.
            target.sub_region = subRegions[0];
            return;
        }
        target.sub_region = binding.component.id;
        if (!binding.exact) {
            problems.push({
                kind: 'inexact',
                message: `${label.kind} "${label.id}" at [${label.tile}] ${binding.reason}`,
            });
        }
    };
    for (const exit of region.exits ?? []) assign(exit, { kind: 'exit', id: exit.exit_id, tile: exit.entrance_tile });
    for (const loc of region.locations ?? []) assign(loc, { kind: 'location', id: loc.name, tile: loc.tile });

    if (atlas.vanilla_layout?.start_region === region.region_id) {
        const old = atlas.vanilla_layout.start_sub_region;
        const mapped = (old && newIdOf.get(old)) ?? (subRegions.includes(old) ? old : null);
        atlas.vanilla_layout.start_sub_region = mapped ?? (region.exits?.[0]?.sub_region ?? subRegions[0]);
    }

    if (region.annotations == null || typeof region.annotations !== 'object') region.annotations = {};
    region.annotations.rules_source = derivedRulesSource(region) ?? DEFAULT_EXIT_SOURCE;

    finishStamp(atlas, options);
    return { region, problems, sub_regions: subRegions, internal_exits: region.subgraph.internal_exits };
}

/**
 * Restamp the atlas identity. Always through stampAtlasIdentity — the hash is
 * never reimplemented, and an edited atlas that kept its id would leave every
 * downstream projection looking fresh.
 */
function finishStamp(atlas, options) {
    if (options.stamp === false) return;
    const prior = atlas.provenance?.content_hash;
    const base = typeof prior === 'string' && typeof atlas.atlas_id === 'string' && atlas.atlas_id.endsWith(`-${prior}`)
        ? atlas.atlas_id.slice(0, -(prior.length + 1))
        : atlas.atlas_id;
    stampAtlasIdentity(atlas, base);
}

// --- reporting ---------------------------------------------------------------

/** One-line-per-item human summary, for the CLI and the panel status line. */
export function formatAnalysisReport(analysis) {
    const lines = [];
    const parts = [`${analysis.components.length} component(s)`];
    if (analysis.components.length > 1) parts.push(`${analysis.internal_exits.length} internal exit(s)`);
    lines.push(`region ${analysis.region_id}: ${parts.join(', ')}`
        + (analysis.split ? '' : ' — no split (the region is one walkable piece; its subgraph is omitted)'));

    for (const row of analysis.internal_exits) {
        const arrow = row.bidirectional ? '<->' : '->';
        const rule = row.access_rule ? describeRule(row.access_rule) : (row.source === 'analyzer' ? 'free' : 'NEEDS A RULE');
        lines.push(`  ${row.from} ${arrow} ${row.to}  [${row.source}] ${rule}`);
    }
    if (analysis.needs_authoring.length > 0) {
        lines.push(`${analysis.needs_authoring.length} crossing(s) NEED HAND AUTHORING:`);
        for (const n of analysis.needs_authoring) {
            lines.push(`  ${n.from} -> ${n.to}: ${n.reasons.length > 0 ? n.reasons.join('; ') : 'no derivable rule'}`);
        }
    }
    if (analysis.boundary_candidates.length > 0) {
        lines.push(`${analysis.boundary_candidates.length} one-way drop(s) leave the region — boundary exit candidates:`);
        for (const b of analysis.boundary_candidates) lines.push(`  from ${b.sub_region} at [${b.tile}] (${b.labels.join(', ') || 'sink'})`);
    }
    for (const u of analysis.unclassified) lines.push(`UNCLASSIFIED at [${u.tile}]: ${u.what}`);
    for (const r of analysis.review) lines.push(`REVIEW at [${r.tile}]: ${r.reason}`);
    for (const o of analysis.overflow) lines.push(`condition vocabulary overflow at [${o}] — crossing left unlabelled`);
    return lines;
}

/** Compact human rendering of a Rule Builder tree, for reports only. */
export function describeRule(rule) {
    if (!rule || typeof rule !== 'object') return String(rule);
    if (Array.isArray(rule.children)) {
        const join = rule.rule === 'Or' ? ' OR ' : ' AND ';
        return `(${rule.children.map(describeRule).join(join)})`;
    }
    if (rule.rule === 'Has') {
        const count = rule.args?.count;
        return `${rule.args?.item_name}${count && count > 1 ? ` x${count}` : ''}`;
    }
    return rule.rule;
}

/** Validate an atlas after an apply, so a bad merge cannot be committed quietly. */
export function validateAfterApply(atlas, options = {}) {
    return validateRegionAtlas(atlas, options);
}
