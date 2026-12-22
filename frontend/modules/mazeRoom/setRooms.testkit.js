/**
 * mazeRoom/setRooms.testkit — real set sessions for the tests about ROOM NUMBERS: a plain Seedling set, and a world with a
 * Seedling part and a maze part in either order. The documents are generated, or the committed demo maze pack.
 */
import { readFileSync } from 'node:fs';

import { createEditSession } from '../procgenCore/editCore.js';
import { emptyWorld } from '../procgenCore/worldDocument.js';
import { createWorldSetAdapter, partSpans, worldRecord } from '../procgenCore/worldSetAdapter.js';
import { substrateIdFor } from '../procgenPipeline/regionAtlasCompiler.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { buildLevelSet } from '../seedlingDemo/levelSetExporter.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { emptyLevel } from '../seedlingDemo/procgenLevel.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { stampLevelSetIdentity } from '../seedlingDemo/levelSetValidator.js';
import { createSeedlingSetAdapter, createSetSession, setRecord } from '../seedlingDemo/seedlingSetAdapter.js';
import { emptyOverlay as emptySeedlingOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { worldPartDescriptors } from './mazeSetLab.js';

const MAZE_PACK = JSON.parse(readFileSync(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url), 'utf8'));

/** One entity on tile (tx, ty). */
export const entity = (type, tx, ty, attrs) => ({ type, x: tx * TILE_SIZE, y: ty * TILE_SIZE, attrs });
export const door = (tx, ty, to, more = {}) => entity('teleporter', tx, ty, { to: String(to), playerx: '32', playery: '32', sign: '0', ...more });
export const button = (tx, ty, room) => entity('buttonroom', tx, ty, { tset: '1', tag: '2', flip: '0', room: String(room) });
export const pit = (to) => entity('control', 0, 0, { fallthrough: String(to), sign: '0' });

/** An empty level with these entities. */
export const roomOf = ({ width = 10, entities = [] } = {}) => {
    const level = emptyLevel({ level: 0, width, height: 10 });
    return { ...level, entities: [...(level.entities ?? []), ...entities] };
};

/** `home`: the room the game starts in and the menu shows, which can't be removed. */
export const levelSetOf = (rooms, { setId = 'rooms', link = false, home = 0 } = {}) => {
    const { set } = buildLevelSet(rooms, { setId, link });
    return stampLevelSetIdentity({ ...set, start: { ...set.start, level: home }, menu_rooms: [home] });
};

/** A plain Seedling set session. */
export function plainSeedlingSet(rooms, { link = false, home = 0, overlay = emptySeedlingOverlay() } = {}) {
    const set = levelSetOf(rooms, { link, home });
    const adapter = createSeedlingSetAdapter({
        parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, levelSetSource: () => set,
    });
    const session = createSetSession(adapter, setRecord(set, overlay), { base: { kind: 'set', set_id: set.set_id } });
    return { set, adapter, session };
}

/** A world session: Seedling rooms (`rooms`, three empty ones by default) and the demo pack's first three, parts in `order`. `old`: from before a world kept that order. */
export function seedlingWorld({ rooms = [roomOf(), roomOf(), roomOf()], order = ['seed', 'mz'], home = 0, old = false } = {}) {
    const docs = { seed: levelSetOf(rooms, { home }), mz: { ...MAZE_PACK, entries: MAZE_PACK.entries.slice(0, 3) } };
    const rows = {
        seed: { id: 'seed', kind: 'level-set', overlay: emptySeedlingOverlay(), substrate: 'flash_seedling', doc_id: docs.seed.set_id },
        mz: { id: 'mz', kind: 'region-library', overlay: emptyMazeOverlay(), substrate: 'maze', doc_id: docs.mz.library_id },
    };
    const { part_order, ...rest } = emptyWorld(order.map((id) => rows[id]));
    const world = old ? rest : { ...rest, part_order };
    const { parts } = worldPartDescriptors({ world, tileSize: TILE_SIZE, parseOel: parseOelLevel, tileTypeForPlacement, substrateIdFor });
    const adapter = createWorldSetAdapter({ parts });
    const session = createEditSession(adapter, worldRecord(world, docs));
    return { session, adapter, parts, docs, spans: () => partSpans(session.record(), parts) };
}
