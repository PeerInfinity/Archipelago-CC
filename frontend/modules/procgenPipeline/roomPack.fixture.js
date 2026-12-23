/** A pack of small hand-made maze rooms, and a whole world grown from it with the panel's own functions. */
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { room } from '../mazeRoom/mazeDerivationStatus.fixture.js';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';

/** An open room with a door on every side and two places for items, plus `extra`. */
export function payload(extra = {}) {
    // a room that isn't plain has a wall more, by which it is found again in a world
    const { wall = Object.keys(extra).length > 0, ...fields } = extra;
    const p = room(['###X###', '#.....#', '#.L.L.#', 'X..P..X', '#.....#', `${wall ? '##' : '#.'}....#`, '###X###'], {}, fields);
    const side = { '3,0': 'N', '0,3': 'W', '6,3': 'E', '3,6': 'S' };
    for (const e of p.exits) e.side = side[`${e.x},${e.y}`];
    return p;
}

/** A pack of `rooms` (`{name: extra fields}`). */
export function pack(rooms) {
    const docs = Object.entries(rooms).map(([name, extra]) => [name, oneRoomLibrary('my_rooms', payload(extra))]);
    const doc = docs[0][1];
    doc.name = 'My rooms';
    doc.entries = docs.map(([name, d], i) => ({ ...d.entries[0], entry_id: `room_${i}`, name }));
    return parseRegionLibrary(JSON.stringify(doc), { restamp: true }).library;
}

/** The finished file of a world grown from `library`. */
export const grow = async (mode, library, { count = 3, maze = 3, seed = 1 } = {}) => {
    const items = { key_red: 1, key_blue: 1, victory: 1 };
    const state = {
        mode, params: { seed, regionWidth: 7, regionHeight: 7, sphereCount: 2, fillerCount: 0, maxItemsPerRegion: 1, startSubstrate: 'maze' }, substrateMode: 'quotas',
        substrateQuotas: maze ? { maze } : {}, substrateMix: {}, scenario: { items, obstacles: {} },
    };
    const { rulesJson } = await runPresetHeadless(await prepareRunFromState(state, { io: nodePackIo(), resolvedLibraries: [{ library, count, source: 'adhoc' }] }));
    return rulesJson;
};
