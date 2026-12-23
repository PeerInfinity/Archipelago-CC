/**
 * procgenPipeline/waysBack — A WAY BACK FOR EVERY ENTRANCE, AND A LOCK ON EVERY WAY BACK (⚖ the maintainer 2026-12-23:
 * "You always return to the room you came from").
 *
 * The top-down finalize adds one back-exit per room, to the room the layout reached it from, and the compile copies the
 * forward exit's rule onto it. In a maze room nothing on the floor said so, and a lock alone would shut in whoever came
 * by another entrance. So, in a world where such a back-exit has a rule:
 *   · each of those back-exits gets its rule as a lock on its cell (the substrate's `lockExit`);
 *   · each entrance whose room has no exit back that whoever came that way can surely open gets one of its own. Its rule is
 *     the entrance's rule AND `CanReachRegion` of the room it leads to, so logic never gets looser by it.
 *   · each room where locked places and exits keep some arrival from a place or an exit gets a row of free floor at the
 *     bottom (the substrate's `addFreeRow`), if more can be walked to then (⚖ the maintainer 2026-12-23: "A").
 * A world without such a back-exit is left as it is.
 *
 * Pure (no rng, no registry): the engine hands in what it knows of a room's substrate.
 */

const TRUE_RULE = 'True_';
export const isFreeRule = (rule) => !rule || rule.rule === TRUE_RULE;
const reachRule = (region_name) => ({ rule: 'CanReachRegion', args: { region_name } });

/** The rule of a way back to `region` for whoever came by an entrance with `rule`. */
export function wayBackRule(rule, region) {
    return isFreeRule(rule) ? reachRule(region) : { rule: 'And', children: [structuredClone(rule), reachRule(region)] };
}

/** What a rule surely proves, as strings: each item count, and any other term as it stands. */
function factsOf(rule, out = new Set()) {
    if (isFreeRule(rule)) return out;
    const args = rule.args ?? {};
    const held = (item, count = 1) => { for (let n = 1; n <= count; n += 1) out.add(`${item}>=${n}`); };
    if (rule.rule === 'And' && Array.isArray(rule.children)) rule.children.forEach((c) => factsOf(c, out));
    else if (rule.rule === 'Has' && args.item_name) held(args.item_name, args.count ?? 1);
    else if (rule.rule === 'HasAll' && Array.isArray(args.item_names)) args.item_names.forEach((i) => held(i));
    else if (rule.rule === 'HasAllCounts' && args.item_counts) Object.entries(args.item_counts).forEach(([i, n]) => held(i, n));
    else out.add(JSON.stringify(rule));
    return out;
}

/** Per region, the facts EVERY way in from `start` proves. `exitsOf(name)` → `[{to, rule}]`. */
function provenIn(start, exitsOf) {
    const proven = new Map([[start, new Set()]]);
    const queue = [start];
    while (queue.length) {
        const from = queue.shift();
        for (const { to, rule } of exitsOf(from)) {
            if (to === start) continue;
            const via = new Set([...proven.get(from), ...factsOf(rule)]);
            const known = proven.get(to);
            if (!known) proven.set(to, via);
            else {
                const kept = [...known].filter((f) => via.has(f));
                if (kept.length === known.size) continue;
                proven.set(to, new Set(kept));
            }
            queue.push(to);
        }
    }
    return proven;
}

/** Most rows a room gets. */
export const MOST_ROWS = 2;

/** The floor of a tile room with every lock shut: `walk(from)` → the cells reached; an exit or a lock is reached, never passed. */
function floorOf(world) {
    const { width, height, tiles } = world;
    const at = (x, y) => y * width + x;
    const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return at(x, y); };
    const exits = new Set([...world.exits.values()].map((e) => at(e.x, e.y)));
    const locks = new Set([...(world.obstacles?.keys() ?? [])].map(cellOf));
    const near = new Map(); // the floor doesn't change while it is read
    const beside = (cell) => {
        const known = near.get(cell);
        if (known) return known;
        const x = cell % width;
        const y = (cell - x) / width;
        const cells = [[x, y + 1], [x, y - 1], [x + 1, y], [x - 1, y]]
            .filter(([i, j]) => i >= 0 && j >= 0 && i < width && j < height && tiles[at(i, j)] === 0)
            .map(([i, j]) => at(i, j));
        near.set(cell, cells);
        return cells;
    };
    const stops = (cell) => exits.has(cell) || locks.has(cell);
    // `without`: a cell that isn't passed either.
    const walk = (from, without = -1) => {
        const seen = new Set([from]);
        const queue = [from];
        while (queue.length) {
            const cell = queue.pop();
            if (cell !== from && (stops(cell) || cell === without)) continue;
            for (const next of beside(cell)) if (!seen.has(next)) { seen.add(next); queue.push(next); }
        }
        return seen;
    };
    return { at, cellOf, exits, locks, beside, stops, walk };
}

/**
 * The cell for one more exit in a tile room, or null: free floor the entrance reaches with every lock shut, no moving
 * hazard's, a free cell beside it, nothing cut off from any arrival; among those the one most arrivals can walk to, the
 * border first.
 * @param {{width, height, tiles, exits: Map, obstacles: Map, items: Map, hazards?: Array<{tiles: Array<{x, y}>}>}} world
 * @param {{x: number, y: number}} entrance
 * @param {(cell: {x: number, y: number}) => boolean} [fits]  asked last, of a cell that is right otherwise
 */
export function cellForExit(world, entrance, fits = () => true) {
    const { width, height, tiles } = world;
    const { at, cellOf, exits, locks, beside, stops, walk } = floorOf(world);
    const taken = new Set([...exits, ...locks, ...[...(world.items?.keys() ?? [])].map(cellOf), at(entrance.x, entrance.y),
        ...(world.hazards ?? []).flatMap((h) => h.tiles.map(({ x, y }) => at(x, y)))]);
    const arrivals = [at(entrance.x, entrance.y), ...exits].map((from) => ({ from, reach: walk(from) }));
    const base = arrivals[0].reach;
    const found = [];
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const cell = at(x, y);
            if (tiles[cell] !== 0 || taken.has(cell) || !base.has(cell)) continue;
            if (!beside(cell).some((n) => !stops(n) && base.has(n))) continue;
            const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
            found.push({ x, y, cell, score: arrivals.filter((a) => a.reach.has(cell)).length * 2 + (border ? 1 : 0) });
        }
    }
    found.sort((a, b) => b.score - a.score);
    const best = found.find(({ x, y, cell }) => arrivals.every(({ from, reach }) => {
        if (!reach.has(cell)) return true;
        const left = walk(from, cell);
        return [...reach].every((c) => c === cell || left.has(c));
    }) && fits({ x, y }));
    return best ? { x: best.x, y: best.y } : null;
}

/** The cells a player can arrive on: the entrance, and each exit (`landings`: their ids) another room's exit leads to. */
const arrivalsOf = (world, entrance, landings, { at }) => [at(entrance.x, entrance.y),
    ...[...world.exits.values()].filter((x) => landings.has(x.exit_id)).map((x) => at(x.x, x.y))];

/** How many times an arrival can't walk to a place or an exit of the room. */
function cutOff(world, entrance, landings) {
    const floor = floorOf(world);
    const wanted = [...[...(world.items?.keys() ?? [])].map(floor.cellOf), ...floor.exits];
    return arrivalsOf(world, entrance, landings, floor).reduce((n, from) => {
        const reach = floor.walk(from);
        return n + wanted.filter((cell) => !reach.has(cell)).length;
    }, 0);
}

const sideOfCell = ({ x, y }, { width, height }) => (y === 0 ? 'N' : y === height - 1 ? 'S' : x === 0 ? 'W' : x === width - 1 ? 'E' : 'S');

/**
 * Give a finalized top-down layout its locks and ways back. Mutates the grid's regions; a second call adds nothing.
 *
 * @param {object} o
 * @param {string} o.start            the region the player starts in (a stripped Menu included)
 * @param {object} o.sourceRegions    name → source region (`exits: [{name, connected_region, access_rule}]`)
 * @param {Map<string, object>} o.regions  the placed regions, by name
 * @param {(region) => Map} o.exitsOf
 * @param {(region) => {x, y}} o.entranceOf
 * @param {(region, exit) => void} o.link  marks a way back as a neighbour's or a teleporter
 * @param {(region) => {lockExit?: Function, addFreeRow?: Function, hazardsBlock?: Function, takesExit: boolean}} o.hooksOf
 *   `takesExit`: an exit may be added after the room is built (a room built around its sides can't)
 * @returns {{locks: number, added: number, rows: number, unfit: string[]}}  `unfit`: "room -> room" with no cell left
 */
export function addWaysBack({ start, sourceRegions, regions, exitsOf, entranceOf, link, hooksOf }) {
    const done = { locks: 0, added: 0, rows: 0, unfit: [] };
    const sourceExits = (name) => (sourceRegions[name]?.exits ?? []).filter((e) => regions.has(e.connected_region));
    const forwardRule = (x) => sourceRegions[x.targetRegion]?.exits?.find((e) => e.name === x.targetExitId)?.access_rule ?? null;
    const backExits = (region) => [...(exitsOf(region)?.values() ?? [])].filter((x) => x.isBackExit && x.targetRegion);

    const toLock = [];
    for (const region of regions.values()) {
        const { lockExit } = hooksOf(region);
        if (!lockExit) continue;
        for (const x of backExits(region)) {
            const rule = forwardRule(x);
            if (!isFreeRule(rule)) toLock.push({ region, x, rule, lockExit });
        }
    }
    if (toLock.length === 0) return done;
    const rowsOf = new Map();
    /** One row for a room, if `gain` then finds one (what it returns, else null). */
    const addRow = (name, region, gain) => {
        const { addFreeRow } = hooksOf(region);
        const rows = rowsOf.get(name) ?? 0;
        if (!addFreeRow || rows >= MOST_ROWS) return null;
        const undo = addFreeRow(region.playable_payload);
        const gained = gain();
        if (!gained) { undo(); return null; }
        rowsOf.set(name, rows + 1);
        done.rows += 1;
        return gained;
    };
    const lock = (region, exitId, rule, lockExit) => {
        const placed = lockExit(region.playable_payload, exitId, structuredClone(rule));
        if (!placed) return;
        (region.placed_logic_gates ??= []).push(placed);
        done.locks += 1;
    };
    for (const { region, x, rule, lockExit } of toLock) lock(region, x.exit_id, rule, lockExit);

    // The exits there are without this step: the source's, and the back-exits with the rule the compile gives them.
    const standing = new Map();
    for (const name of new Set([start, ...regions.keys()])) {
        const own = sourceExits(name).map((e) => ({ name: e.name, to: e.connected_region, rule: e.access_rule }));
        for (const x of regions.has(name) ? backExits(regions.get(name)) : []) {
            if (!own.some((e) => e.name === x.exit_id)) own.push({ name: x.exit_id, to: x.targetRegion, rule: forwardRule(x) });
        }
        standing.set(name, own);
    }
    const proven = provenIn(start, (name) => standing.get(name) ?? []);

    for (const [from, region] of regions) {
        for (const e of sourceExits(from)) {
            const to = e.connected_region;
            const room = regions.get(to);
            const { lockExit, hazardsBlock, takesExit } = hooksOf(room);
            if (to === from || !takesExit) continue;
            // Whoever came this way holds what the room and the entrance ask, and logic counts `from` as reachable.
            const holds = new Set([...(proven.get(from) ?? []), ...factsOf(e.access_rule), JSON.stringify(reachRule(from))]);
            if (standing.get(to).some((q) => q.to === from && [...factsOf(q.rule)].every((f) => holds.has(f)))) continue;

            const rule = wayBackRule(e.access_rule, from);
            const exits = exitsOf(room);
            const forward = exitsOf(region)?.get(e.name);
            // One of an earlier entrance or an earlier call: no exit of the source, and its entrance has the same rule.
            const own = new Set((sourceRegions[to].exits ?? []).map((x) => x.name));
            const same = [...exits.values()].find((x) => !x.isBackExit && !own.has(x.exit_id) && x.targetRegion === from
                && JSON.stringify(wayBackRule(forwardRule(x), from)) === JSON.stringify(rule));
            if (same) { // an entrance with the same rule shares it
                if (forward) forward.targetExitId = same.exit_id;
                link(room, same);
                continue;
            }
            let exit_id = from;
            while (exits.has(exit_id)) exit_id += ' (back)';
            // A room whose hazards block something already: no cell could mend that, so it is not asked.
            const asked = room.playable_payload.hazards?.length && hazardsBlock && !hazardsBlock(room.playable_payload);
            /** With the exit and its lock there, do the room's hazards still let everyone by? */
            const letsBy = ({ x, y }) => {
                const world = room.playable_payload;
                if (!asked) return true;
                const tried = { ...world, exits: new Map(world.exits).set(exit_id, { exit_id, x, y }), obstacles: new Map(world.obstacles) };
                lockExit(tried, exit_id, structuredClone(rule));
                return !hazardsBlock(tried);
            };
            const find = () => cellForExit(room.playable_payload, entranceOf(room), letsBy);
            const cell = lockExit ? find() ?? addRow(to, room, find) : null;
            if (lockExit && !cell) { done.unfit.push(`${to} -> ${from}`); continue; }
            const side = cell ? sideOfCell(cell, room.playable_payload) : 'S';
            const way = {
                exit_id,
                ...(cell ?? {}),
                side,
                exitName: exit_id,
                targetRegion: from,
                targetExitId: e.name,
                // Not a back-exit: the compile would copy the forward rule over this one.
                isBackExit: false,
                isTeleporter: false,
                ...(lockExit ? {} : { access_rule: structuredClone(rule) }),
            };
            exits.set(exit_id, way);
            link(room, way);
            room.extracted_rules.exits.push({
                id: exit_id,
                ...(cell ? { position: { x: cell.x, y: cell.y } } : {}),
                target_region: from,
                paths: [{ path_id: 'p1', obstacles: [] }],
                access_rule: structuredClone(rule),
            });
            if (lockExit) lock(room, exit_id, rule, lockExit);
            if (forward) forward.targetExitId = exit_id;
            done.added += 1;
        }
    }

    // Read off the room alone, and under a free row another opens nothing: a second call adds none.
    const landings = new Map([...regions.keys()].map((name) => [name, new Set()]));
    for (const region of regions.values()) {
        for (const x of exitsOf(region)?.values() ?? []) if (x.targetExitId) landings.get(x.targetRegion)?.add(x.targetExitId);
    }
    for (const [name, region] of regions) {
        if (!hooksOf(region).addFreeRow) continue;
        const cut = () => cutOff(region.playable_payload, entranceOf(region), landings.get(name));
        const before = cut();
        if (before > 0) addRow(name, region, () => cut() < before);
    }
    return done;
}
