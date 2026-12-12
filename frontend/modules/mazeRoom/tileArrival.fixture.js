/**
 * ⛓ tile-arrival-fix — maze PLAY's landing for every crossing of the committed `seedling_playthrough_maze`, driven as the
 * app drives it: `buildWarehouse` (the maze's own deserializer) → `arrivedFromFor` (procgenPlayer's `user:regionMove`)
 * → `mazeSpawn` (the panel's `_adoptLoadedRegion`). Shared by `tileArrival.test.js` and the certifier rows
 * (`tileSpike/tileArrivalCertify*.test.js`). `mutant` = play before the fix (no tile, no region).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mazeSpawn, resolveMazeArrival } from './mazeArrival.js';
import { sharedWorldOwnerAt } from './mazeRoomEngine.js';
import { atlasLandings } from './tileSpike/certifyPlaythroughMaze.js';
import { arrivedFromFor, buildWarehouse, sharesWorld } from '../procgenPlayer/procgenPlayerEngine.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '../../..');
const read = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
export const RULES = read('frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
export const ATLAS = read('frontend/modules/flashPanel/atlases/seedling-playthrough.json');
export const SIDECARS = RULES.preset_sidecars['1'];
export const G = atlasLandings(ATLAS, RULES);
const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
export const WAREHOUSE = buildWarehouse(RULES, '1', REGISTRY, { logger: { warn() {} } });

/**
 * Every cross-world move the app can make: each warehoused region's exits whose target is warehoused and NOT the same
 * world (a same-world move keeps the player). `exitName` is the AP exit (the dispatcher's `user:regionMove`).
 */
function crossings() {
    const out = [];
    for (const source of WAREHOUSE.keys()) {
        const world = WAREHOUSE.get(source).world;
        for (const e of world.exits.values()) {
            const target = e.targetRegion;
            if (!target || !WAREHOUSE.has(target) || sharesWorld(WAREHOUSE, source, target)) continue;
            // In a shared world the carrier's exits are every member's: only the member that owns the exit's cell moves.
            if (world.sharedWorld && sharedWorldOwnerAt(world, e.x, e.y) !== source) continue;
            out.push({ source, target, exitName: e.exitName ?? e.exit_id });
        }
    }
    return out;
}
export const CROSSINGS = crossings();

/** Where the app lands `c` (or, with `mutant`, where it landed before the fix: no tile, no region). */
export function landOf(c, { mutant = false } = {}) {
    const data = { sourceRegion: c.source, targetRegion: c.target, exitName: c.exitName };
    const arrivedFrom = arrivedFromFor(WAREHOUSE, data);
    const world = WAREHOUSE.get(c.target).world;
    if (mutant) {
        const { arrival_tile: _t, ...old } = arrivedFrom ?? {};
        const a = resolveMazeArrival(world, old);
        return a ? { x: a.x, y: a.y } : (world.sharedWorld?.entrances?.[c.target] ?? world.entrance);
    }
    const { spawnAt } = mazeSpawn(world, arrivedFrom, c.target);
    return spawnAt ?? world.entrance;
}

/** Play's landing for every crossing the atlas lands (AP exit name → {x, y}): the certifier's `landings` for play. */
export function playLandings() {
    return new Map(CROSSINGS.filter((c) => G.has(c.exitName)).map((c) => [c.exitName, landOf(c)]));
}
