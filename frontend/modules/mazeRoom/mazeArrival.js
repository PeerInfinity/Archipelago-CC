import { sharedWorldOwnerAt } from './mazeRoomEngine.js';

/**
 * mazeRoom/mazeArrival — **WHERE A MAZE ARRIVAL LANDS** (seedling-pipeline
 * T2b, F1: the maze-side twin of the flash binding's arrival arm 3).
 *
 * `arrivedFrom.exit_id` is procgenPlayer's answer: the SOURCE exit's
 * `targetExitId` when the world links reverse exits, else the source exit's
 * OWN name. A world that links none (the shuffled spiral) therefore hands a
 * name that may mean nothing here. Measured on `seedling_spiral_room`: a return
 * from the placed Seedling room names `exit_S` / `exit_E`, which no maze region
 * has, so the player landed on the maze's `entrance`. In `region_1_0` that is a
 * six-tile POCKET whose only way out leads elsewhere, so the exit back to the
 * room was out of reach.
 *
 * ⇒ THREE ARMS: the exit `exit_id` names; the exit whose `targetRegion` is
 * `arrivedFrom.source_region` (the one leading back to where the player came
 * from; two such exits → the first in the world's order); else `null`, and
 * the caller keeps the world's entrance. Generic: no substrate is named, and
 * any world whose exits carry `targetRegion` gets the arm.
 *
 * ⛓ THE ORDER DEPENDS ON THE WORLD (seedling-pipeline T4, trap 1392). In a
 * world that LINKS reverse exits (any exit carries a `targetExitId`: grid,
 * sphere, top-down) `exit_id` is an authored answer and goes first. In a world
 * that links none (the spiral), `exit_id` is the SOURCE exit's own name, and
 * when the target happens to have an exit of that name it is a coincidence:
 * `seedling_spiral_room`'s maze↔maze pairs all landed right by it, a spiral
 * whose names collide otherwise would not. There `source_region` goes first,
 * and `exit_id` is the fallback.
 *
 * ⛓⛓ ZONE OR REGION (tutorial-bugs, ⚖ the user, 2026-10-10: *"add the option
 * for maze regions to work like zones"*). A room whose payload says
 * `arrival: 'zone'` is entered at its `entrance` every time — `null` here — which
 * is where its compiled logic is measured from. The `source_region` arm above
 * was added for an entrance POCKET that reached the exit back only over another
 * exit's tile; the generator can no longer build that (an exit tile is a dead
 * end, mazeRoomEngine `isDeadEndExit`), and in a spiral world the arm landed a
 * player behind a door its logic put in front of them (procgen-mixed-world:
 * key_blue past door_blue). `arrival: 'region'` (or absent) keeps the arms.
 *
 * ⛓⛓⛓ THE GAME'S TILE (tile-arrival-fix, ⚖ Robert 2026-12-09 "Game's tile, 1 exception"). An atlas world's exit
 * carries `arrivalTile`: where the GAME lands that crossing in its target (the atlas's `target_spawn`; MEASURED equal
 * to the certifier's `atlasLandings` on 320/320). procgenPlayer hands it on as `arrivedFrom.arrival_tile`
 * (`procgenPlayerEngine.arrivedFromFor`), and it goes FIRST: the player lands where Seedling lands them, which is the cell the rules are
 * certified from. Before it, play landed on the exit back's tile, and in a SHARED level world the `source_region`
 * arm took the FIRST exit back across every sub-region: 14 rule rows from 6 crossings put the player in the wrong
 * sub-region. Then, for an arrival with no tile, in a shared world (`opts.region` named): the exit back whose cell
 * the ARRIVAL's sub-region owns (to the source region, else to any region of the source's world,
 * `arrivedFrom.source_regions`); then the arms above, unchanged. A caller naming no `region` (the certifier's
 * in-world call) gets exactly the arms above.
 *
 * ⛔ ONE EXCEPTION, NAMED (`ARRIVAL_TILE_EXCEPTIONS`): a crossing whose game landing would let play reach LESS than
 * the rules price keeps today's landing. The set is not a choice: `tileArrival.test.js` recomputes it (for every
 * crossing landing on its tile, inbound rule ∧ in-world pair rule from the measuring point ⇒ pair rule from the tile)
 * and holds it equal to this list.
 *
 * @param {object} world the loaded maze world
 * @param {{exit_id?: string, source_region?: string, source_exit?: string, source_regions?: string[],
 *          arrival_tile?: {x: number, y: number}}|null} arrivedFrom procgenPlayer's (`procgenPlayerEngine.arrivedFromFor`)
 * @param {{region?: string}} [opts] `region` = the AP region being entered (a shared world's sub-region)
 * @returns {{exitId: string|null, x: number, y: number,
 *            by: 'arrival_tile'|'own_sub_region'|'exit_id'|'source_region'}|null}
 */
export function resolveMazeArrival(world, arrivedFrom, opts = {}) {
    if (world?.arrival === 'zone') return null;
    const exits = world?.exits;
    if (!exits || typeof exits.values !== 'function') return null;
    const region = opts?.region ?? null;
    const byExitId = () => {
        const id = arrivedFrom?.exit_id ?? null;
        if (!id || typeof exits.has !== 'function' || !exits.has(id)) return null;
        const e = exits.get(id);
        return { exitId: id, x: e.x, y: e.y, by: 'exit_id' };
    };
    const bySource = () => {
        const source = arrivedFrom?.source_region ?? null;
        if (!source) return null;
        for (const [key, e] of exits.entries()) {
            if (e?.targetRegion === source) return { exitId: e.exit_id ?? key, x: e.x, y: e.y, by: 'source_region' };
        }
        return null;
    };
    const byOwnSubRegion = () => {
        const source = arrivedFrom?.source_region ?? null;
        if (!world.sharedWorld || !region || !source) return null;
        const own = (e) => sharedWorldOwnerAt(world, e.x, e.y) === region;
        const sourceWorld = new Set(arrivedFrom?.source_regions ?? [source]);
        for (const want of [(e) => e.targetRegion === source, (e) => sourceWorld.has(e.targetRegion)]) {
            for (const [key, e] of exits.entries()) {
                if (e?.targetRegion && want(e) && own(e)) return { exitId: e.exit_id ?? key, x: e.x, y: e.y, by: 'own_sub_region' };
            }
        }
        return null;
    };
    const linked = [...exits.values()].some((e) => e?.targetExitId);
    const back = byOwnSubRegion() ?? (linked ? (byExitId() ?? bySource()) : (bySource() ?? byExitId()));
    const tile = arrivedFrom?.arrival_tile;
    if (tile && Number.isInteger(tile.x) && Number.isInteger(tile.y)
            && tile.x >= 0 && tile.y >= 0 && tile.x < (world.width ?? Infinity) && tile.y < (world.height ?? Infinity)
            && !arrivalTileException(arrivedFrom?.source_exit, region)) {
        return { exitId: back?.exitId ?? null, x: tile.x, y: tile.y, by: 'arrival_tile' };
    }
    return back;
}

/**
 * ⛔ The crossings that keep today's landing (the exit back's tile) instead of the game's, keyed on (source exit,
 * target region), each with its reason. `tileArrival.test.js` holds this list equal to the measured set.
 */
export const ARRIVAL_TILE_EXCEPTIONS = Object.freeze([
    Object.freeze({
        sourceExit: 'level_73__r8c2 -> level_72__r0c11',
        target: 'level_72__r0c11',
        reason: 'In the AP rules, L72 r0c11 → r6c17 = Has(Dark Suit) and L72 r0c11 → r9c14 = And(Has(Dark Suit), '
            + 'Or(Progressive Sword, Ghost Spear, Wand, Progressive Shield×2)), both priced from the door tile (11,0), from '
            + 'which the maze world walks sideways along row 0. The game\'s landing (11,1) cannot match that in the maze '
            + 'world: from it, stepping onto the door ends the walk, so play there would reach less than the rules grant. '
            + 'Play keeps landing on the door (⚖ Robert 2026-12-09). Both rows are UNWITNESSED in the real game as of '
            + '2026-12-09 (the rules planner\'s witness is pending).',
    }),
]);

/** Is (source exit, target region) a named `ARRIVAL_TILE_EXCEPTIONS` entry? */
export function arrivalTileException(sourceExit, target) {
    return !!sourceExit && ARRIVAL_TILE_EXCEPTIONS.some((x) => x.sourceExit === sourceExit && x.target === target);
}

/**
 * ⛓ RESET PLAYER in a SHARED level world (tile-arrival-fix, ⚖ "Reset Player resets to the part of the level you are
 * in"): this visit's arrival cell when the current sub-region owns it, else the sub-region's own entrance (its
 * measuring point, `shared_world.entrances`). `null` for a plain world, or a region the world does not hold: the
 * caller keeps `createState`'s `world.entrance` (the carrier's, before this fix, for every member).
 */
export function sharedWorldResetCell(world, region, arrivalCell) {
    const sw = world?.sharedWorld;
    if (!sw || !region || !sw.regions?.includes(region)) return null;
    if (arrivalCell && sharedWorldOwnerAt(world, arrivalCell.x, arrivalCell.y) === region) return { x: arrivalCell.x, y: arrivalCell.y };
    const at = sw.entrances?.[region];
    return at ? { x: at.x, y: at.y } : null;
}

/**
 * ⛓ WHERE A MAZE LOAD PUTS THE PLAYER (the panel's `_adoptLoadedRegion`, pure so a test drives the same decision):
 * `resolveMazeArrival`'s cell; else, entering a shared level world with no arrival, the ENTERED region's own entrance
 * (`shared_world.entrances`; the world's `entrance` is its carrier's); else `spawnAt: null` (the world's `entrance`).
 *
 * @returns {{arrival: object|null, spawnAt: {x: number, y: number}|null}}
 */
export function mazeSpawn(world, arrivedFrom, region) {
    const arrival = resolveMazeArrival(world, arrivedFrom, { region });
    if (arrival) return { arrival, spawnAt: { x: arrival.x, y: arrival.y } };
    const own = region ? world?.sharedWorld?.entrances?.[region] ?? null : null;
    return { arrival: null, spawnAt: own ? { x: own.x, y: own.y } : null };
}
