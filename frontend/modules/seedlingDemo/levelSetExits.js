/**
 * seedlingDemo/levelSetExits — EXIT DESTINATIONS AS DATA.
 *
 * Phase 5b of `CC/docs/plans/seedling-external-level-sets.md` (§4.6, §5). The
 * last slice of the arc, and the one that makes a generated set a GAME rather
 * than a pile of rooms.
 *
 * ── ⛔ §4.6 SAYS "REWRITE". FOR THE CASE THAT BLOCKS, THERE IS NOTHING TO ─────
 *
 * §4.6 was written when vanilla was the only set in existence, so it describes
 * randomizing exits that already exist: *rewrite* `to`/`playerx`/`playery`/
 * `sign`. Phase 5 then measured that **no generated room has an exit at all**
 * (§14.2 #4) — the palette places obstacles, not transitions — and a six-room
 * export reports **1/6 reachable**. Rewriting nothing produces nothing.
 *
 * ⇒ THIS MODULE DOES BOTH, and they are one operation seen twice. The primitive
 * is *"give this exit a destination"*: `(to, playerx, playery, sign)` written
 * onto one exit in one room's data. A vanilla-derived set has exits to point
 * elsewhere (RETARGET, `retargetRoomXml`); a generated set has none, so it must
 * be given them first (EMIT, `linkGeneratedRooms`). Neither is a superset of the
 * other and neither alone closes §5.
 *
 * ── ⛔⛔ AND `sign` IS NOT DESTINATION METADATA. MEASURED, AND §4.6 IS WRONG ──
 *
 * §4.6: *"`sign` is destination metadata and lives on the SOURCE teleporter…
 * Rewrite `to` and leave `sign` and the new room announces the old room's
 * name."* The diagnosis is right and the rule it implies — *rewrite `sign` with
 * the destination* — is not implementable as stated, because `sign` is not a
 * function of the destination. Measured over the vanilla 116 (all 280 exits and
 * all 12 fallthroughs):
 *
 *   ·  8 transitions carry a non-zero sign, into 7 distinct destination rooms
 *   ·  those 8 use all seven values of `Message.as`'s closed table
 *   ·  **no destination is entered with two different non-zero signs** — so a
 *      room's region, where it is stated at all, is unambiguous
 *   ·  **all 7 of those destinations are ALSO entered by UNSIGNED exits** (7/7)
 *
 * If `sign` were a property of the destination, every entrance to room 13 would
 * carry sign 1. One of three does. `sign` is a property of the TRANSITION: room
 * 0 is outside Gundernourd and room 13 is inside, so that doorway announces —
 * the other two entrances come from rooms already inside the region and say
 * nothing.
 *
 * ⇒ THE RULE THIS MODULE IMPLEMENTS:
 *
 *     sign(A -> B) = region(B)  when region(B) != region(A) and region(B) != 0
 *                    0          otherwise
 *
 * and `region` is an INPUT, never inferred. Vanilla names the region of 7 of its
 * 116 rooms and says nothing about the other 109, so there is no honest way to
 * derive the map from the data. When no region is declared, every rewritten exit
 * announces NOTHING and the count is REPORTED — because announcing the wrong
 * region is worse than announcing none, and carrying the source's old sign
 * (which is what "rewrite `to` and leave `sign`" does) is worst of all: it names
 * the room the player did not go to.
 *
 * ── ⛓ ARRIVING ON THE RETURN PORTAL IS LEGAL, AND VANILLA DEPENDS ON IT ──────
 *
 * The obvious hazard of a two-way link is the warp loop: land on the portal that
 * sends you back and bounce forever. It does not happen, and the reason is a
 * latch rather than luck:
 *
 *   ·  `Teleporter.update()` warps only `if (collide(Player) && !playerTouching)`
 *   ·  `Teleporter.check()` sets `playerTouching = true` when the player overlaps
 *   ·  `Game.update()` runs EVERY entity's `check()` behind a `!checked` latch
 *      **before** `super.update()` — so on the first frame of a new world the
 *      portal under the player is already latched, and its own `update()` that
 *      same frame does not fire.
 *
 * MEASURED, not assumed: **vanilla does this four times** — 11↔3, 88↔87, 97↔37
 * (`stairsup` onto `stairsdown`) and 107↔102, in every case landing the player
 * exactly on the exit that points back. A validator rule refusing it would have
 * refused the real game, which is this arc's §9.3 lesson for the third time.
 *
 * ⇒ this module lands each arrival ON the destination's return door. It is what
 * the game itself does, it needs no second free cell, and it makes a two-way
 * link symmetric by construction. ⚠ It is also a DEPENDENCY ON THAT LATCH: a
 * change to the order of `check()` and `update()` in `Game.update()` turns every
 * two-way link in every generated set into an infinite warp, so it is written
 * down here rather than left to be rediscovered.
 *
 * ── WHAT THE FLOOD PROVES, AND WHAT IT DOES NOT ──────────────────────────────
 *
 * `reachabilityOf` (the exporter) walks the DATA: it says a `to` exists and is
 * in range. It cannot see whether the player can stand on the thing carrying it,
 * so on its own it would report 6/6 for six rooms whose exits are sealed inside
 * walls. Door cells are therefore chosen from `walkableCellsFrom` — a flood over
 * the room's real collision world (`buildLevelWorld` + `playerBoxAt`), from the
 * room's own start cell, with **every solid live**: locks closed, blocks
 * unpushed, nothing cleared.
 *
 * ⚠ THAT IS CONSERVATIVE, AND THE BOUND IS A DESIGN CONSEQUENCE WORTH SAYING:
 * an exit reachable with no puzzle solved means a room's own obstacle does not
 * GATE its exit. Gating exits behind the room's puzzle is a level-design
 * decision this slice does not make, and making it would need a solver run per
 * candidate — which `procgenOracle:503` makes non-deterministic under load, so
 * it would trade a stated bound for a set that does not reproduce.
 *
 * ⚠ AND THE FLOOD IS CELL-CENTRE, 4-CONNECTED. That is exact for this corpus
 * (every generated solid is a tile-aligned 16x16 and the player's box is 4x5, so
 * an orthogonal step between two free cell centres crosses only those two
 * cells) and would NOT be exact for a room containing off-grid geometry. The
 * bound is named because a later palette that places a half-tile solid breaks
 * the argument silently.
 *
 * Headless-safe: no `node:` imports and no DOM.
 */

import { buildLevelWorld, TILE_SIZE, rect } from './levelWorld.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import {
    SIGN_NONE, SIGN_TABLE_SIZE, parseRoomXml, stampLevelSetIdentity,
} from './levelSetValidator.js';

export class LevelSetExitError extends Error {
    constructor(message) {
        super(message);
        this.name = 'LevelSetExitError';
    }
}

const fail = (message) => { throw new LevelSetExitError(message); };

/**
 * The three elements that carry `@to`/`@playerx`/`@playery`/`@sign`.
 * `Stairs extends Teleporter` and `Game.as:2261-2263` builds all three from the
 * same four attributes — measured: 228 teleporters + 52 stairs over the 116.
 */
export const EXIT_ELEMENTS = Object.freeze(['teleporter', 'stairsup', 'stairsdown']);

/** A region a set never names. `sign="0"` means "announce nothing". */
export const REGION_NONE = SIGN_NONE;

/** `Message.as` holds exactly seven titles; the table is CLOSED (§8.2c). */
export const MAX_REGION = SIGN_TABLE_SIZE;

/**
 * The sign a transition carries — the rule this module exists to get right.
 *
 * ⛔ NOT `region(to)`. A room entered from inside its own region announces
 * nothing; vanilla's 7 signed destinations are each entered by unsigned exits
 * too. See the header.
 */
export function signForTransition(fromRegion, toRegion) {
    const a = Number.isInteger(fromRegion) ? fromRegion : REGION_NONE;
    const b = Number.isInteger(toRegion) ? toRegion : REGION_NONE;
    if (b === REGION_NONE) return SIGN_NONE;
    if (b === a) return SIGN_NONE;
    if (b < 0 || b > MAX_REGION) {
        fail(`levelSetExits: region ${b} is outside 1..${MAX_REGION} — Message.as holds `
            + `exactly ${MAX_REGION} titles and the table is CLOSED (a set cannot name an `
            + 'eighth region without an AS3 change)');
    }
    return b;
}

const cellKey = (tx, ty) => `${tx},${ty}`;

/**
 * The cells a player can stand on, flooded from `start`, with every solid LIVE.
 *
 * @returns {Map<string, {tx, ty, dist, from: {tx,ty}|null}>} in flood order;
 *          `from` is the neighbour it was reached through, which is what lets a
 *          caller walk INTO a door cell from a cell it knows is free.
 */
export function walkableCellsFrom(record, start) {
    if (record === null || typeof record !== 'object') {
        fail('levelSetExits: walkableCellsFrom needs a level record');
    }
    if (!start || !Number.isInteger(start.tx) || !Number.isInteger(start.ty)) {
        fail('levelSetExits: walkableCellsFrom needs an integer {tx, ty} start cell');
    }
    const world = buildLevelWorld(record);
    const free = (tx, ty) => {
        if (tx < 0 || ty < 0 || tx >= record.width || ty >= record.height) return false;
        const cx = tx * TILE_SIZE + TILE_SIZE / 2;
        const cy = ty * TILE_SIZE + TILE_SIZE / 2;
        return world.collidesSolid(playerBoxAt(cx, cy), {}) === null;
    };
    const out = new Map();
    if (!free(start.tx, start.ty)) {
        fail(`levelSetExits: the start cell (${start.tx}, ${start.ty}) is SOLID in this room — `
            + 'a room whose own start is inside a wall cannot be the origin of a reachability '
            + 'claim, and every door this module places would be reachable from nowhere');
    }
    // Breadth-first, so `dist` is a real hop count and the order is stable.
    const queue = [{ tx: start.tx, ty: start.ty, dist: 0, from: null }];
    out.set(cellKey(start.tx, start.ty), queue[0]);
    for (let head = 0; head < queue.length; head += 1) {
        const at = queue[head];
        // ⚠ FIXED ORDER, because the flood's order decides which cell wins a
        // distance tie and therefore which cell becomes a door. A set that
        // reordered this would still validate and would not reproduce.
        for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
            const tx = at.tx + dx;
            const ty = at.ty + dy;
            const key = cellKey(tx, ty);
            if (out.has(key) || !free(tx, ty)) continue;
            const next = { tx, ty, dist: at.dist + 1, from: { tx: at.tx, ty: at.ty } };
            out.set(key, next);
            queue.push(next);
        }
    }
    return out;
}

/** The cells an entity already occupies, so a door never lands on one. */
export function occupiedCells(record) {
    const out = new Set();
    for (const e of record?.entities ?? []) {
        if (!Number.isInteger(e?.x) || !Number.isInteger(e?.y)) continue;
        out.add(cellKey(Math.floor(e.x / TILE_SIZE), Math.floor(e.y / TILE_SIZE)));
    }
    return out;
}

/** The direction key that walks from `a` to the orthogonally adjacent `b`. */
export function approachKey(a, b) {
    if (a.tx === b.tx && a.ty === b.ty - 1) return 'down';
    if (a.tx === b.tx && a.ty === b.ty + 1) return 'up';
    if (a.ty === b.ty && a.tx === b.tx - 1) return 'right';
    if (a.ty === b.ty && a.tx === b.tx + 1) return 'left';
    return fail(`levelSetExits: (${a.tx}, ${a.ty}) and (${b.tx}, ${b.ty}) are not orthogonally `
        + 'adjacent, so there is no single direction that walks between them');
}

/**
 * The undirected links of a set's exit graph.
 *
 * ⛔ TWO-WAY BY DEFAULT AND THAT IS NOT A STYLE CHOICE: a one-way chain is a set
 * the player cannot leave, `validateLevelSet` warns on every one of them, and
 * §4.6's own pairing note asks for the check. `chain` connects 0-1-…-N-1;
 * `ring` closes it. Both give full reachability; the ring costs every room two
 * door cells, which a small room with many obstacles may not have.
 */
export function planTopology(roomCount, { kind = 'chain' } = {}) {
    if (!Number.isInteger(roomCount) || roomCount < 1) {
        fail(`levelSetExits: planTopology needs a room count, got ${JSON.stringify(roomCount)}`);
    }
    if (kind !== 'chain' && kind !== 'ring') {
        fail(`levelSetExits: topology "${kind}" is not one of chain, ring`);
    }
    const links = [];
    for (let i = 0; i + 1 < roomCount; i += 1) links.push({ a: i, b: i + 1 });
    if (kind === 'ring' && roomCount > 2) links.push({ a: roomCount - 1, b: 0 });
    return links;
}

/**
 * ⛓⛓ **ONE ROOM'S DOOR CELLS — pass 1 of `linkGeneratedRooms`, lifted** (seedling
 * generated levels G1, plan §2.2 item 1). The linker and the pipeline's
 * generated room (`seedlingGenRoom.js`) pick doors by ONE rule, so a room the
 * pipeline specifies and a room the exporter links cannot disagree about where
 * a door may stand:
 *
 *   · the cells of ONE flood from `start` with every solid live (`walkableCellsFrom`)
 *   · minus the cells an entity occupies, minus the start itself, minus `exclude`
 *   · FARTHEST first, ties by (ty, tx) — a total order
 *   · greedy, never orthogonally adjacent to a door already chosen
 *
 * ⛓ **PREFIX-STABLE**: the walk is over one fixed order and stops at `n`, so the
 * first k doors of `n` are the doors of `k`. A caller that adds an exit later
 * (the engine inserts a sphere leaf's back exit after its core ran) keeps every
 * door it already had.
 *
 * `exclude` is a Set of `"tx,ty"` keys no door may take (the linker passes none).
 * `room` only names the room in the refusal.
 *
 * ⛓⛓ **`keepReachable` — NO DOOR MAY SEAL AN APPROACH** (seedling generated G2,
 * ⚖ planner (A)). Non-adjacency keeps each door's approach from BEING a door; it
 * does not keep it REACHABLE. MEASURED at the G1 spiral state: `region_0_0`'s
 * door 0 at (8,1) has its approach at (8,2), a one-cell pocket whose only other
 * neighbour, (8,3), became door 1 — so the arrival there stood between two
 * portals, and the room body was reachable only through one of them. With
 * `keepReachable` a candidate is REJECTED when, with every door cell a wall
 * (`walls` — doors placed earlier — plus the chosen plus the candidate), the
 * flood from `start` would no longer reach every chosen door's approach, the
 * candidate's own, and every cell in `cells` (the goal, a location) the door-free
 * flood reaches — one it does not is no door's to seal. The greedy
 * order is unchanged, so the walk stays PREFIX-STABLE. ⛔ OPT-IN: the linker
 * passes none, and its sets (the export, the six-seed id) do not move.
 *
 * ⛓ SWIM T1 — `approachWalls`: the doors' APPROACHES are flooded against these
 * walls instead (a superset of `walls`), the kept cells against `walls`. A
 * generated room whose boot swims walls no water for its goal, but an arrival
 * lands on an approach with whatever the player holds — so an approach must be
 * reachable from the start WITHOUT crossing water. Absent: one flood, as before.
 *
 * @param {object} [options.keepReachable]  `{walls?: Set<"tx,ty">, approachWalls?: Set<"tx,ty">, cells?: Array<{tx, ty}>}`
 * @returns {{doors: Array<{tx, ty, dist, from}>, flood: Map, taken: Set<string>}}
 */
export function pickDoorCells(record, start, n, { room = '?', exclude = null, keepReachable = null } = {}) {
    const flood = walkableCellsFrom(record, start);
    const taken = occupiedCells(record);
    // ⛔ THE ROOM'S OWN START IS NEVER A DOOR. Room 0's start is where the
    // player boots; a door there is a portal the player is standing on
    // before they have pressed anything, and stepping off and back on warps
    // them out of the set's first room by accident.
    taken.add(cellKey(start.tx, start.ty));
    for (const key of exclude ?? []) taken.add(key);
    const candidates = [...flood.values()]
        .filter((c) => !taken.has(cellKey(c.tx, c.ty)))
        // Farthest first, so two doors of one room end up apart rather than
        // adjacent. Ties broken by (ty, tx) — a total order, so the choice
        // does not depend on Map iteration.
        .sort((p, q) => (q.dist - p.dist) || (p.ty - q.ty) || (p.tx - q.tx));

    // ⛔ TWO DOORS OF ONE ROOM ARE NEVER ADJACENT, and the first version of
    // this got it wrong — measured on the six-seed export, room 1's doors
    // came out at (8,1) and (8,2). Two consequences, one cosmetic and one
    // not: a player arriving on one is standing next to the other, and the
    // `approach` cell this function hands back as a WITNESS was itself a
    // door, so a tape told to walk in from there would have warped before it
    // took a step. Non-adjacency fixes both at once — every door's flood
    // predecessor is then guaranteed not to be a door.
    const chosen = [];
    const seals = keepReachable ? sealsAnApproach(flood, start, keepReachable) : null;
    for (const c of candidates) {
        if (chosen.length === n) break;
        const adjacent = chosen.some((d) => Math.abs(d.tx - c.tx) + Math.abs(d.ty - c.ty) <= 1);
        if (!adjacent && !(seals && seals(chosen, c))) chosen.push(c);
    }
    if (chosen.length < n) {
        fail(`levelSetExits: room ${room} needs ${n} door cell(s) and its `
            + `walkable component offers ${chosen.length} usable cell(s) (flood of `
            + `${flood.size} from (${start.tx}, ${start.ty}), ${taken.size} occupied, `
            + `doors kept non-adjacent${keepReachable ? ', and no door sealing an approach or a kept '
                + 'cell from the start' : ''}). A door outside the component would be an exit `
            + 'the player cannot reach, which is exactly what reachabilityOf cannot see.');
    }
    return { doors: chosen, flood, taken };
}

/**
 * `keepReachable`'s test: `(chosen, candidate) => true` when adding the
 * candidate would SEAL something — the flood from `start` over `flood`'s cells,
 * with every door cell a wall, misses an approach (`from`) of a chosen door or of
 * the candidate, or a kept cell.
 */
function sealsAnApproach(flood, start, { walls = null, approachWalls = null, cells = [] } = {}) {
    const startKey = cellKey(start.tx, start.ty);
    // ⛓ A kept cell the DOOR-FREE flood does not reach (the generator's goal can sit
    //   past a solid its solver clears) is not a door's to seal: only the flood's own.
    const kept = (cells ?? []).filter((c) => flood.has(cellKey(c.tx, c.ty)));
    const reach = (base, doors) => {
        const wall = new Set(base ?? []);
        for (const d of doors) wall.add(cellKey(d.tx, d.ty));
        const seen = new Set([startKey]);
        const queue = [start];
        for (let head = 0; head < queue.length; head += 1) {
            const at = queue[head];
            for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
                const key = cellKey(at.tx + dx, at.ty + dy);
                if (seen.has(key) || wall.has(key) || !flood.has(key)) continue;
                seen.add(key);
                queue.push({ tx: at.tx + dx, ty: at.ty + dy });
            }
        }
        return seen;
    };
    return (chosen, candidate) => {
        const doors = [...chosen, candidate];
        const seen = reach(walls, doors);
        const approaches = doors.map((d) => d.from).filter(Boolean);
        // ⛓ SWIM T1: the approaches against their own (wider) walls, when given.
        const seenApproach = approachWalls ? reach(approachWalls, doors) : seen;
        return approaches.some((c) => !seenApproach.has(cellKey(c.tx, c.ty)))
            || kept.some((c) => !seen.has(cellKey(c.tx, c.ty)));
    };
}

/**
 * ⛓⛓ **ONE ROOM'S DOOR ENTITIES — pass 2 of `linkGeneratedRooms`, lifted.**
 * Returns a NEW record: `record.entities` followed by one exit element per door,
 * in the order given. A door is `{cell: {tx, ty}, to, arrival: {x, y}, sign}` —
 * `to` the level it leads to, `arrival` where the player lands there, in pixels.
 */
export function emitDoorEntities(record, doors, { element = 'teleporter' } = {}) {
    if (!EXIT_ELEMENTS.includes(element)) {
        fail(`levelSetExits: "${element}" does not carry @to — the exit elements are `
            + `${EXIT_ELEMENTS.join(', ')} (Game.as:2261-2263)`);
    }
    const added = doors.map((d) => ({
        type: element,
        x: d.cell.tx * TILE_SIZE,
        y: d.cell.ty * TILE_SIZE,
        attrs: {
            to: d.to,
            playerx: d.arrival.x,
            playery: d.arrival.y,
            // `Game.as:2263` reads an ABSENT tag as -1; written out so a
            // reader does not have to know that. -1 = never deactivated.
            tag: -1,
            // Visible, because a generated room has no other cue that a
            // cell is a door (`Teleporter`'s `_show` gates the sprite).
            show: 1,
            sign: d.sign,
        },
    }));
    return { ...record, entities: [...(record.entities ?? []), ...added] };
}

/**
 * GIVE A SET OF GENERATED ROOMS ITS EXITS — the EMIT arm.
 *
 * @param {Array<{record: object, start?: {tx,ty}}>} rooms  in SET ORDER; index is the level id
 * @param {object} [options]
 * @param {string} [options.topology]        `chain` (default) or `ring`
 * @param {Array<{a,b}>} [options.links]     an explicit link list, overriding `topology`
 * @param {number[]} [options.regions]       room -> region (0 = unnamed); see the header
 * @param {string} [options.element]         which exit element to emit; default `teleporter`
 * @returns {{records: object[], doors: object[], report: object}}
 */
export function linkGeneratedRooms(rooms, options = {}) {
    if (!Array.isArray(rooms) || rooms.length === 0) {
        fail('levelSetExits: linkGeneratedRooms needs a non-empty array of rooms');
    }
    const element = options.element ?? 'teleporter';
    if (!EXIT_ELEMENTS.includes(element)) {
        fail(`levelSetExits: "${element}" does not carry @to — the exit elements are `
            + `${EXIT_ELEMENTS.join(', ')} (Game.as:2261-2263)`);
    }
    const regions = options.regions ?? [];
    const links = options.links ?? planTopology(rooms.length, { kind: options.topology });
    for (const l of links) {
        if (!Number.isInteger(l?.a) || !Number.isInteger(l?.b)
            || l.a < 0 || l.b < 0 || l.a >= rooms.length || l.b >= rooms.length) {
            fail(`levelSetExits: link ${JSON.stringify(l)} names a room outside 0..${rooms.length - 1}`);
        }
        if (l.a === l.b) {
            fail(`levelSetExits: link ${JSON.stringify(l)} joins room ${l.a} to itself`);
        }
    }

    // --- pass 1: every room's walkable component, and one door cell per link ---
    //
    // ⛓ ALL OF A ROOM'S DOORS COME OUT OF ONE FLOOD, which is the property that
    // makes the SET traversable rather than merely connected in the data: a
    // player arriving at any door of a room is in the same component as every
    // other door of that room, so they can always leave again.
    const needs = rooms.map(() => []);
    links.forEach((l, i) => { needs[l.a].push(i); needs[l.b].push(i); });

    const floods = [];
    const doorOf = new Map();          // `${room}:${linkIndex}` -> cell
    rooms.forEach((room, id) => {
        const record = room?.record ?? room;
        const start = room?.start ?? { tx: 1, ty: 1 };
        const { doors: chosen, flood } = pickDoorCells(record, start, needs[id].length, { room: id });
        floods.push({ flood, start });
        needs[id].forEach((linkIndex, n) => {
            doorOf.set(`${id}:${linkIndex}`, chosen[n]);
        });
    });

    // --- pass 2: the exits themselves ----------------------------------------
    //
    // Each direction of a link is one exit: A's door -> B, landing the player on
    // B's door for the same link. See the header on why landing ON it is right.
    const added = rooms.map(() => []);
    const doors = [];
    let announced = 0;
    let silent = 0;
    links.forEach((l, i) => {
        for (const [from, to] of [[l.a, l.b], [l.b, l.a]]) {
            const here = doorOf.get(`${from}:${i}`);
            const there = doorOf.get(`${to}:${i}`);
            const sign = signForTransition(regions[from] ?? REGION_NONE, regions[to] ?? REGION_NONE);
            if (sign === SIGN_NONE) silent += 1; else announced += 1;
            const arrival = { x: there.tx * TILE_SIZE, y: there.ty * TILE_SIZE };
            added[from].push({ cell: { tx: here.tx, ty: here.ty }, to, arrival, sign });
            // ⛓ THE WITNESS THE ROUND TRIP DRIVES. `approach` is the flood's own
            // predecessor of the door cell — free by construction and adjacent —
            // so a tape can boot there, hold `key`, and walk into the portal.
            const approach = here.from;
            doors.push({
                room: from,
                to,
                link: i,
                cell: { tx: here.tx, ty: here.ty },
                oel: { x: here.tx * TILE_SIZE, y: here.ty * TILE_SIZE },
                arrival,
                sign,
                approach: approach === null ? null : { tx: approach.tx, ty: approach.ty },
                key: approach === null ? null : approachKey(approach, here),
            });
        }
    });

    const records = rooms.map((room, id) => emitDoorEntities(room?.record ?? room, added[id], { element }));

    return {
        records,
        doors,
        report: {
            topology: options.links ? 'explicit' : (options.topology ?? 'chain'),
            links: links.length,
            exits: doors.length,
            // ⛔ REPORTED, NOT SILENT. With no regions declared every exit
            // announces nothing, and a reader must be able to tell that from a
            // set whose regions genuinely all match.
            announced,
            silent,
            regions_declared: regions.filter((r) => Number.isInteger(r) && r > 0).length,
            components: floods.map((f, id) => ({ room: id, walkable: f.flood.size })),
        },
    };
}

// --- the RETARGET arm ---------------------------------------------------------

// The same shape `levelSetValidator.parseRoomXml` scans with. Kept separate on
// purpose: the two are cross-checked against each other in the tests (the parse
// must find exactly as many exits as the rewrite addresses), which is the
// "two independent methods agree" property §9.4 built the fixture for.
const ELEMENT_RE = /<([A-Za-z_][\w.-]*)((?:\s+[\w.:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g;
const ATTR_RE = /([\w.:-]+)\s*=\s*"([^"]*)"/g;

const attrsOf = (raw) => {
    const out = {};
    ATTR_RE.lastIndex = 0;
    let m = ATTR_RE.exec(raw);
    while (m !== null) { out[m[1]] = m[2]; m = ATTR_RE.exec(raw); }
    return out;
};

/**
 * Set one attribute inside an element's attribute text, preserving everything
 * else byte for byte.
 *
 * ⛔ ABSENT + DEFAULT STAYS ABSENT. Vanilla writes `sign="0"` on teleporters and
 * omits it on stairs; adding the attribute where it was not would make a
 * retarget that changed no destination still change the bytes, and every
 * byte-level claim about a retargeted set would then be about this function's
 * taste rather than about the retarget.
 */
function setAttr(attrText, name, value, { omitWhen = null } = {}) {
    const re = new RegExp(`(\\s${name}\\s*=\\s*")([^"]*)(")`);
    if (re.test(attrText)) return attrText.replace(re, `$1${value}$3`);
    if (omitWhen !== null && String(value) === String(omitWhen)) return attrText;
    return `${attrText} ${name}="${value}"`;
}

/**
 * RETARGET the exits of one room's OEL — the arm §4.6 asked for.
 *
 * Exits are addressed by ORDINAL in document order, the same order
 * `parseRoomXml` yields them, so a caller that read the room with the validator
 * can write it with this. Fallthroughs are addressed the same way.
 *
 * @param {string} xml
 * @param {object} edits
 * @param {object[]} [edits.exits]         sparse: `{index, to, playerx, playery, sign}`
 * @param {object[]} [edits.fallthroughs]  sparse: `{index, to, sign}`
 * @param {object[]} [edits.buttons]       sparse: `{index, room}`, a `<buttonroom>`'s other room
 * @returns {{xml: string, applied: number, seen: {exits: number, fallthroughs: number}}}
 */
export function retargetRoomXml(xml, edits = {}) {
    if (typeof xml !== 'string') fail('levelSetExits: retargetRoomXml needs OEL text');
    const byExit = new Map((edits.exits ?? []).map((e) => [e.index, e]));
    const byFall = new Map((edits.fallthroughs ?? []).map((e) => [e.index, e]));
    const byButton = new Map((edits.buttons ?? []).map((e) => [e.index, e]));

    let exitIndex = 0;
    let fallIndex = 0;
    let buttonIndex = 0;
    let applied = 0;
    ELEMENT_RE.lastIndex = 0;
    const out = xml.replace(ELEMENT_RE, (whole, el, attrText, selfClose) => {
        let text = attrText;
        const a = attrsOf(attrText);
        if (EXIT_ELEMENTS.includes(el) && a.to !== undefined && a.to !== '') {
            const edit = byExit.get(exitIndex);
            exitIndex += 1;
            if (edit) {
                applied += 1;
                if (edit.to !== undefined) text = setAttr(text, 'to', edit.to);
                if (edit.playerx !== undefined) text = setAttr(text, 'playerx', edit.playerx);
                if (edit.playery !== undefined) text = setAttr(text, 'playery', edit.playery);
                // ⛔ THE SIGN IS REWRITTEN WITH THE DESTINATION OR NOT AT ALL.
                // Leaving it is what makes the new room announce the old room's
                // name (§4.6), so an edit that moves `to` and omits `sign` is
                // refused rather than quietly half-applied.
                if (edit.to !== undefined && edit.sign === undefined) {
                    fail(`levelSetExits: exit ${exitIndex - 1} is retargeted to room ${edit.to} `
                        + 'with no sign. `sign` is a property of the TRANSITION, not of the '
                        + 'source, so an unchanged sign announces the region of the room the '
                        + 'player did NOT go to. Pass sign: 0 to announce nothing.');
                }
                if (edit.sign !== undefined) text = setAttr(text, 'sign', edit.sign, { omitWhen: SIGN_NONE });
            }
        }
        if (a.fallthrough !== undefined && a.fallthrough !== '') {
            const edit = byFall.get(fallIndex);
            fallIndex += 1;
            if (edit) {
                applied += 1;
                if (edit.to !== undefined) text = setAttr(text, 'fallthrough', edit.to);
                if (edit.to !== undefined && edit.sign === undefined) {
                    fail(`levelSetExits: fallthrough ${fallIndex - 1} is retargeted to room `
                        + `${edit.to} with no sign. \`Game.as:2148\` reads its own @sign as `
                        + '`int(o.@sign) - 1`, exactly as a teleporter does, so the same rule '
                        + 'applies (plan §8.2b).');
                }
                if (edit.sign !== undefined) text = setAttr(text, 'sign', edit.sign, { omitWhen: SIGN_NONE });
            }
        }
        // ⛓ A THIRD ORDINAL: the room a button works in. It has no `sign`, nobody travels.
        if (el === 'buttonroom' && a.room !== undefined && a.room !== '') {
            const edit = byButton.get(buttonIndex);
            buttonIndex += 1;
            if (edit) {
                applied += 1;
                text = setAttr(text, 'room', edit.room);
            }
        }
        return text === attrText ? whole : `<${el}${text}${selfClose ? '/' : ''}>`;
    });

    return { xml: out, applied, seen: { exits: exitIndex, fallthroughs: fallIndex } };
}

/**
 * Retarget a whole SET under a room permutation — the "randomized vanilla"
 * shape §4.6 was written about.
 *
 * `destinationOf(room, exitIndex, currentTo)` returns the new destination, or
 * `null`/`undefined` to leave the exit alone. `arrivalOf` supplies the arrival
 * position; when it returns nothing, the exit's existing `playerx`/`playery` are
 * kept — which is right when only the LABEL of the destination changed (a
 * permuted set whose rooms are the same rooms) and wrong when the geometry did,
 * so the caller decides rather than this function guessing.
 *
 * ⚠ `regions` has the same meaning as in `linkGeneratedRooms`, and the same
 * consequence when it is empty: every retargeted exit announces nothing, which
 * is reported rather than hidden.
 */
export function retargetLevelSet(set, {
    destinationOf, arrivalOf = () => null, regions = [],
} = {}) {
    if (typeof destinationOf !== 'function') {
        fail('levelSetExits: retargetLevelSet needs a destinationOf(room, exitIndex, currentTo)');
    }
    const rooms = Array.isArray(set?.rooms) ? set.rooms : fail('levelSetExits: set has no rooms');
    let retargeted = 0;
    let announced = 0;
    const unreadable = [];
    const outRooms = rooms.map((room, id) => {
        const xml = room?.source?.xml;
        if (typeof xml !== 'string') {
            // ⛔ NAMED, NOT SKIPPED. An embed-sourced room's exits are invisible
            // here, and a retarget that quietly left them pointing at the old
            // layout is the graceful-skip failure this repo keeps recording.
            unreadable.push({ id, name: room?.name ?? null });
            return room;
        }
        const doc = parseRoomXml(xml);
        const exits = [];
        doc.exits.forEach((ex, index) => {
            const to = destinationOf(id, index, ex.to);
            if (to === null || to === undefined || to === ex.to) return;
            const arrival = arrivalOf(id, index, to) ?? null;
            const sign = signForTransition(regions[id] ?? REGION_NONE, regions[to] ?? REGION_NONE);
            retargeted += 1;
            if (sign !== SIGN_NONE) announced += 1;
            exits.push({
                index,
                to,
                sign,
                ...(arrival === null ? {} : { playerx: arrival.x, playery: arrival.y }),
            });
        });
        if (exits.length === 0) return room;
        const { xml: next } = retargetRoomXml(xml, { exits });
        return { ...room, source: { ...room.source, xml: next } };
    });

    // ⛔ RE-STAMPED, AND NOT AS A COURTESY. A retargeted set IS A DIFFERENT SET:
    // its rooms lead somewhere else. Keeping the old `set_id`/`content_hash`
    // would make a save from before the retarget match after it, and the game
    // would resume with a persistence table describing a layout that no longer
    // exists — the precise silent reinterpretation §9.1 put the hash in the id
    // to close. `validateLevelSet` refuses a stale hash by name, so an omission
    // here is loud rather than silent; it is still this function's to fix.
    // ⚠ `provenance` IS COPIED, not shared. `stampLevelSetIdentity` writes
    // `content_hash` INTO the object it is given, and a shallow `{...set}`
    // hands it the caller's own provenance — so a "pure" retarget would stamp
    // the INPUT set with the OUTPUT's hash and leave the caller holding a
    // document whose id no longer matches its own rooms.
    const before = set.set_id;
    const out = stampLevelSetIdentity({
        ...set,
        provenance: { ...(set.provenance ?? {}) },
        rooms: outRooms,
    });
    return {
        set: out,
        report: {
            retargeted,
            announced,
            silent: retargeted - announced,
            unreadable,
            regions_declared: regions.filter((r) => Number.isInteger(r) && r > 0).length,
            set_id_before: before,
            set_id_after: out.set_id,
        },
    };
}

/** Exported for the tests that assert the flood's geometry claim directly. */
export const cellRect = (tx, ty) => rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);

/**
 * ⛓⛓⛓ **UNWIRE ONE EXIT — BY DELETING THE DOOR, because the format has no
 * spelling for a door that goes nowhere** (EDITOR v3 D1).
 *
 * MEASURED, 2026-08-25, over a generated 4-room set — the four candidate
 * representations of "this exit leads nowhere", each asked of every reader:
 *
 * | written as        | `parseRoomXml` | `reachabilityOf` | `validateLevelSet` | the game |
 * |-------------------|----------------|------------------|--------------------|----------|
 * | `to=""`           | no exit        | unreachable      | **PASSES**         | `int(o.@to)` is **0** — warps to room 0 |
 * | `to` absent       | no exit        | unreachable      | **PASSES**         | the same 0 |
 * | `to="-1"`         | exit to -1     | unreachable      | REFUSES by name    | out of range (`§8.3`) |
 * | element DELETED   | no exit        | unreachable      | PASSES             | there is no teleporter |
 *
 * ⛔ THE FIRST TWO ARE THE TRAP AND THEY ARE THE OBVIOUS CHOICES. Every JS
 * reader in this repo agrees they are "no exit" — `parseRoomXml` skips an
 * `@to` that is absent or empty, so `linksOf`, `reachabilityOf` and
 * `validateLevelSet` all go quiet — while a live `Teleporter` is still standing
 * in the room, built from `int(o.@to)`, which is `0` for both an absent
 * attribute and an empty one (`Game.as:2261-2263`; E4X yields an empty XMLList
 * for a missing attribute and `int("")` is `0`). The set would validate clean
 * and the player would be warped to room 0 by a door the editor calls unwired.
 * That is [[feedback_header_warning_is_not_a_check]] exactly: a true sentence
 * about the wrong subject.
 *
 * ⚠ AND THERE IS NO DATA PRECEDENT EITHER WAY — all 280 vanilla exits carry a
 * `to` (measured over `flashPanel/atlases/seedling-map.json`), so the vanilla
 * corpus cannot arbitrate. The arbiter is the reader list above.
 *
 * ⇒ **an unwired exit is a DELETED exit.** In Seedling a door that goes nowhere
 * is not a door, and this is the only representation all four readers agree on.
 *
 * Exits are addressed by ORDINAL in document order, exactly as
 * `retargetRoomXml` addresses them. ⚠ **THE ORDINALS AFTER IT SHIFT DOWN BY
 * ONE** — that is inherent (the address IS the position in the exit list) and is
 * returned in `seen` so a caller can say so rather than discover it.
 *
 * @param {string} xml
 * @param {number} exitIndex  the ordinal among exits carrying a `@to`
 * @returns {{xml: string, removed: object, seen: {exits: number}}}
 */
export function removeExitFromRoomXml(xml, exitIndex) {
    if (typeof xml !== 'string') fail('levelSetExits: removeExitFromRoomXml needs OEL text');
    if (!Number.isInteger(exitIndex) || exitIndex < 0) {
        fail(`levelSetExits: removeExitFromRoomXml needs a non-negative integer exit ordinal, `
            + `got ${JSON.stringify(exitIndex)}`);
    }
    let index = 0;
    let removed = null;
    let cutAt = -1;
    let cutLength = 0;
    ELEMENT_RE.lastIndex = 0;
    // ⚠ THE OFFSET COMES FROM `replace` ITSELF, not from a later `indexOf`.
    // Two identical `<teleporter …/>` elements in one room are ordinary once a
    // set is edited, and `indexOf` would find the first of them every time.
    xml.replace(ELEMENT_RE, (whole, el, attrText, selfClose, offset) => {
        const a = attrsOf(attrText);
        if (!EXIT_ELEMENTS.includes(el) || a.to === undefined || a.to === '') return whole;
        const here = index;
        index += 1;
        if (here !== exitIndex) return whole;
        // ⛔ AN EXIT WITH CHILDREN IS REFUSED RATHER THAN HALF-DELETED. Ogmo
        // writes `<node>` children for the entities that are sized by a path,
        // and dropping an opening tag alone would leave its `</teleporter>`
        // behind and make the room unparseable — a defect with no visible cause
        // until the next load.
        if (selfClose !== '/') {
            fail(`levelSetExits: exit ${exitIndex} is <${el}> with CHILDREN, not a `
                + 'self-closing element. Removing only its opening tag would leave the '
                + 'closing tag behind and make the room unparseable, so this refuses '
                + 'rather than half-deleting.');
        }
        removed = { element: el, to: Number(a.to), x: Number(a.x), y: Number(a.y) };
        cutAt = offset;
        cutLength = whole.length;
        return whole;
    });
    if (removed === null) {
        fail(`levelSetExits: this room has ${index} exit${index === 1 ? '' : 's'} `
            + `(0..${index - 1}); there is no exit ${exitIndex} to unwire`);
    }
    /**
     * ⛓ **THE LINE THE REMOVAL EMPTIES IS DROPPED, AND ONLY THAT LINE.** Ogmo
     * writes one element per line, so cutting the element alone leaves its
     * indent and its newline behind. A blanket "strip whitespace-only lines"
     * would also rewrite lines that were blank BEFORE, and then a byte
     * comparison of two sets differing by one door would also differ by N blank
     * lines. So the cut is widened to the leading run of spaces/tabs and the
     * ONE trailing newline, and only when the element really did own the line.
     */
    let from = cutAt;
    let to = cutAt + cutLength;
    const indent = /[ \t]*$/.exec(xml.slice(0, cutAt))[0];
    const newline = /^\r?\n/.exec(xml.slice(to))?.[0] ?? '';
    const ownsTheLine = newline !== ''
        && (cutAt - indent.length === 0 || /[\r\n]$/.test(xml.slice(0, cutAt - indent.length)));
    if (ownsTheLine) {
        from = cutAt - indent.length;
        to += newline.length;
    }
    return {
        xml: xml.slice(0, from) + xml.slice(to),
        removed,
        seen: { exits: index },
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ **EDITOR v3 E1b — THE TWO TEXT WRITERS' RECORD TWINS** (plan §22.8,
 * as-built §24)
 *
 * ⚖ A level-set room is a JSON RECORD now, so a retarget and an unwire have to
 * be expressible on `entities[].attrs` — copy-on-write, no text anywhere.
 *
 * ⛔ **THE TEXT WRITERS STAY, AND A MIXED SET RETARGETS EACH ROOM IN ITS OWN
 * KIND.** `retargetRoomXml` / `removeExitFromRoomXml` / `retargetLevelSet` are
 * how a LEGACY `xml` room is edited, and converting one to a record because it
 * was touched would silently change the document's kind — which is the author's,
 * never the editor's.
 *
 * ⛓ **THE EDIT VOCABULARY IS TAKEN VERBATIM** from `retargetRoomXml` above, and
 * that includes the two rules a reimplementation would have quietly dropped:
 *
 *   ·  **absent + default stays absent.** Vanilla writes `sign="0"` on
 *      teleporters and omits it on stairs; adding the attribute where it was not
 *      would make a retarget that changed no destination still change the
 *      document.
 *   ·  **the sign is rewritten with the destination or not at all** — `sign` is
 *      a property of the TRANSITION, so an unchanged sign announces the region
 *      of the room the player did NOT go to.
 *
 * ⛓ **AND THE ORDINAL IS THE SAME ORDINAL.** `recordToOel` writes `entities[]`
 * into `<objects>` in array order and `ELEMENT_RE` scans in document order, so
 * the k-th exit of a record and the k-th exit of its render are the same door.
 * `levelSetExits.test.js` asserts that as an EQUALITY over the whole vanilla
 * corpus rather than as a comment.
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * An entity's attribute bag as the writers see it: `attrs` alone. ⛔ `x`/`y`
 * live in the ENTITY and never in `attrs` (`parseOelLevel` hoists them out,
 * `recordToOel` refuses a duplicate), and no edit below touches them — exactly
 * as no text edit above does.
 */
const attrsOfEntity = (e) => (e?.attrs !== null && typeof e?.attrs === 'object'
    && !Array.isArray(e.attrs) ? e.attrs : {});

export const isExitEntity = (e) => {
    const a = attrsOfEntity(e);
    return EXIT_ELEMENTS.includes(e?.type) && a.to !== undefined && a.to !== '';
};

const hasFallthrough = (e) => {
    const a = attrsOfEntity(e);
    return a.fallthrough !== undefined && a.fallthrough !== '';
};

const isRoomButton = (e) => {
    const a = attrsOfEntity(e);
    return e?.type === 'buttonroom' && a.room !== undefined && a.room !== '';
};

/**
 * `setAttr`'s record twin: replace in place when present, append when absent,
 * and LEAVE IT ABSENT when the value is the omissible default.
 *
 * ⚠ THE VALUE IS WRITTEN AS A STRING, because that is what `parseOelLevel`
 * answers with for every attribute and what `recordToOel` renders back — a
 * number here would make `parseOel(render(record))` and `record` differ on a
 * field neither the game nor any reader distinguishes, and the equality rows
 * would be measuring this function's taste.
 */
function setRecordAttr(attrs, name, value, { omitWhen = null } = {}) {
    if (Object.hasOwn(attrs, name)) return { ...attrs, [name]: String(value) };
    if (omitWhen !== null && String(value) === String(omitWhen)) return attrs;
    return { ...attrs, [name]: String(value) };
}

/**
 * RETARGET the exits of one room's RECORD — `retargetRoomXml`'s twin.
 *
 * @param {object} record `{width, height, layers, entities}`
 * @param {object} edits
 * @param {object[]} [edits.exits]         sparse: `{index, to, playerx, playery, sign}`
 * @param {object[]} [edits.fallthroughs]  sparse: `{index, to, sign}`
 * @param {object[]} [edits.buttons]       sparse: `{index, room}`, a `<buttonroom>`'s other room
 * @returns {{record: object, applied: number, seen: {exits: number, fallthroughs: number}}}
 */
export function retargetRoomRecord(record, edits = {}) {
    if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        fail('levelSetExits: retargetRoomRecord needs a level record');
    }
    const byExit = new Map((edits.exits ?? []).map((e) => [e.index, e]));
    const byFall = new Map((edits.fallthroughs ?? []).map((e) => [e.index, e]));
    const byButton = new Map((edits.buttons ?? []).map((e) => [e.index, e]));

    let exitIndex = 0;
    let fallIndex = 0;
    let buttonIndex = 0;
    let applied = 0;
    let touched = false;
    const entities = (Array.isArray(record.entities) ? record.entities : []).map((e) => {
        const before = attrsOfEntity(e);
        let attrs = before;
        if (isExitEntity(e)) {
            const edit = byExit.get(exitIndex);
            exitIndex += 1;
            if (edit) {
                applied += 1;
                if (edit.to !== undefined) attrs = setRecordAttr(attrs, 'to', edit.to);
                if (edit.playerx !== undefined) attrs = setRecordAttr(attrs, 'playerx', edit.playerx);
                if (edit.playery !== undefined) attrs = setRecordAttr(attrs, 'playery', edit.playery);
                if (edit.to !== undefined && edit.sign === undefined) {
                    fail(`levelSetExits: exit ${exitIndex - 1} is retargeted to room ${edit.to} `
                        + 'with no sign. `sign` is a property of the TRANSITION, not of the '
                        + 'source, so an unchanged sign announces the region of the room the '
                        + 'player did NOT go to. Pass sign: 0 to announce nothing.');
                }
                if (edit.sign !== undefined) {
                    attrs = setRecordAttr(attrs, 'sign', edit.sign, { omitWhen: SIGN_NONE });
                }
            }
        }
        // ⚠ A SECOND, INDEPENDENT ORDINAL — `@fallthrough` rides `<control>`,
        // not an exit element, so an entity can be neither, either or (in
        // principle) both, exactly as the text writer allows.
        if (hasFallthrough(e)) {
            const edit = byFall.get(fallIndex);
            fallIndex += 1;
            if (edit) {
                applied += 1;
                if (edit.to !== undefined) attrs = setRecordAttr(attrs, 'fallthrough', edit.to);
                if (edit.to !== undefined && edit.sign === undefined) {
                    fail(`levelSetExits: fallthrough ${fallIndex - 1} is retargeted to room `
                        + `${edit.to} with no sign. \`Game.as:2148\` reads its own @sign as `
                        + '`int(o.@sign) - 1`, exactly as a teleporter does, so the same rule '
                        + 'applies (plan §8.2b).');
                }
                if (edit.sign !== undefined) {
                    attrs = setRecordAttr(attrs, 'sign', edit.sign, { omitWhen: SIGN_NONE });
                }
            }
        }
        if (isRoomButton(e)) {
            const edit = byButton.get(buttonIndex);
            buttonIndex += 1;
            if (edit) {
                applied += 1;
                attrs = setRecordAttr(attrs, 'room', edit.room);
            }
        }
        if (attrs === before) return e;
        touched = true;
        return { ...e, attrs };
    });

    return {
        record: touched ? { ...record, entities } : record,
        applied,
        seen: { exits: exitIndex, fallthroughs: fallIndex },
    };
}

/**
 * UNWIRE one exit of a room's RECORD — `removeExitFromRoomXml`'s twin, and the
 * same ruling: **an unwired exit is a DELETED exit** (§20.5's measured table —
 * `to=""` and an absent `@to` both read as "no exit" to every JS reader while
 * the game still builds a live Teleporter warping to room 0).
 *
 * ⛔ **AN EXIT WITH `nodes` IS REFUSED**, exactly as the text version refuses a
 * non-self-closing element: `recordToOel` writes a container element precisely
 * when `nodes.length > 0`, so the two refusals are the same refusal seen from
 * the two sides of one render.
 *
 * @returns {{record: object, removed: object, seen: {exits: number}}}
 */
export function removeExitFromRecord(record, exitIndex) {
    if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        fail('levelSetExits: removeExitFromRecord needs a level record');
    }
    if (!Number.isInteger(exitIndex) || exitIndex < 0) {
        fail('levelSetExits: removeExitFromRecord needs a non-negative integer exit ordinal, '
            + `got ${JSON.stringify(exitIndex)}`);
    }
    const entities = Array.isArray(record.entities) ? record.entities : [];
    let index = 0;
    let cut = -1;
    let removed = null;
    for (let i = 0; i < entities.length; i += 1) {
        const e = entities[i];
        if (!isExitEntity(e)) continue;
        const here = index;
        index += 1;
        if (here !== exitIndex) continue;
        if (Array.isArray(e.nodes) && e.nodes.length > 0) {
            fail(`levelSetExits: exit ${exitIndex} is <${e.type}> with ${e.nodes.length} `
                + '`nodes`, which renders as an element with CHILDREN. Removing only its '
                + 'opening tag would leave the closing tag behind and make the room '
                + 'unparseable, so this refuses rather than half-deleting — the same refusal '
                + '`removeExitFromRoomXml` makes on the text side.');
        }
        const a = attrsOfEntity(e);
        removed = { element: e.type, to: Number(a.to), x: Number(e.x), y: Number(e.y) };
        cut = i;
    }
    if (removed === null) {
        fail(`levelSetExits: this room has ${index} exit${index === 1 ? '' : 's'} `
            + `(0..${index - 1}); there is no exit ${exitIndex} to unwire`);
    }
    return {
        record: { ...record, entities: entities.filter((_, i) => i !== cut) },
        removed,
        // ⚠ THE ORDINALS AFTER IT SHIFT DOWN BY ONE — inherent, since the
        // address IS the position in the exit list, and returned so a caller can
        // say so rather than discover it.
        seen: { exits: index },
    };
}

/**
 * LEAVE OUT the doors, pit targets and buttons of a room's RECORD whose other room is gone, by the ordinals
 * `retargetRoomRecord` addresses.
 *
 * ⛔ **A PIT TARGET GOES WITH ITS WHOLE `<control>`.** The game reads `fallthroughLevel = o.@fallthrough` off every
 * `<control>` (`Game.as`), and a missing attribute is 0 there: the pits would lead to room 0. Without the element the
 * level keeps -1, and a fall is a death (`Player.as`).
 *
 * @param {{exits?: number[], fallthroughs?: number[], buttons?: number[]}} gone
 */
export function dropRoomReferences(record, { exits = [], fallthroughs = [], buttons = [] }) {
    if (exits.length + fallthroughs.length + buttons.length === 0) return record;
    const at = { exit: 0, fall: 0, button: 0 };
    const entities = (record.entities ?? []).filter((e) => {
        const names = [
            isExitEntity(e) && exits.includes(at.exit),
            hasFallthrough(e) && fallthroughs.includes(at.fall),
            isRoomButton(e) && buttons.includes(at.button),
        ];
        if (isExitEntity(e)) at.exit += 1;
        if (hasFallthrough(e)) at.fall += 1;
        if (isRoomButton(e)) at.button += 1;
        return !names.includes(true);
    });
    return { ...record, entities };
}
