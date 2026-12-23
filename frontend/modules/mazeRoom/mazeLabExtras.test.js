/**
 * What the maze lab draws over a room's grid: characters, and special tiles from their own packs, in the open room and in
 * the small pictures (⚖ the maintainer 2026-12-22, items 1, 2 and 5). The packs are the committed ones, read from disk.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { payload } from '../procgenPipeline/roomPack.fixture.js';
import { recordingContext } from './drawOpRecorder.js';
import { createLabPictures, drawRoomExtras } from './mazeLabExtras.js';
import { makeDrawRoomStill } from './mazeSetLab.js';
import { MAZE_TILE_PLACEHOLDER, resetMazeTilePlaceholderLogForTests } from './mazeTileArt.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { packOfTileKind, tilePacksOfRooms } from './mazeTilePacks.js';

const RUG = 'furniture:terrain/rug';
const PILLAR = 'furniture:terrain/pillar';
const thing = (kind, x, y) => ({ id: `t${x}`, x, y, kind, concept: `my:${kind}/a`, name: 'A', color: '#c4c9d2', symbol: 'P' });
const kindsAt = (...kinds) => kinds.map((kind, i) => ({ x: 2 + i, y: 1, kind }));
const NONE = { packs: [], tileArt: null, tileKinds: null };
/** `readJson` of the committed packs, counted per pack; a pack in `missing` isn't installed. */
function disk(missing = []) {
    const io = nodePackIo();
    const asked = [];
    return {
        asked,
        io: () => ({
            ...io,
            decode: async () => { throw new Error('these packs hold no image file'); },
            rasterise: async ({ w, h }) => ({ width: w, height: h }),
            readJson: async (url) => {
                const pack = url.slice(io.base.length).split('/')[0];
                asked.push(pack);
                if (missing.includes(pack)) throw new Error('HTTP 404');
                return io.readJson(url);
            },
        }),
    };
}
const lab = ({ missing = [], chosen = () => NONE } = {}) => {
    const { io, asked } = disk(missing);
    const redraw = vi.fn();
    return { asked, redraw, pictures: createLabPictures({ io, chosen, redraw }) };
};
const draw = (pictures, p) => {
    const ctx = recordingContext();
    return { ...drawRoomExtras(ctx, deserializeMazeWorldWithKinds(p), { tilePx: 16, ...pictures.art() }), log: ctx.__log };
};
const still = (pictures, p) => {
    const ctx = recordingContext();
    makeDrawRoomStill({ art: pictures.art })({ getContext: () => ctx }, { payload: p }, 0);
    return ctx.__log;
};
const isBox = (op) => JSON.stringify(op).includes(MAZE_TILE_PLACEHOLDER.color);
const landed = (redraw) => vi.waitFor(() => expect(redraw).toHaveBeenCalled());

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => { resetMazeTilePlaceholderLogForTests(); vi.restoreAllMocks(); });

describe('the open room', () => {
    it('shows its characters, and neither its objects nor its notes', () => {
        const p = payload({ things: [thing('character', 2, 1), thing('object', 3, 1), thing('info', 4, 1)] });
        const { characters, log } = draw(lab().pictures, p);
        expect(characters).toEqual([{ id: 't2', x: 2, y: 1, as: 'look' }]);
        expect(log.length).toBeGreaterThan(0);
        expect(draw(lab().pictures, payload({ things: [thing('object', 3, 1), thing('info', 4, 1)] })).log).toEqual([]);
    });

    it('draws a rug and a pillar from their pack once it is there, never as a box, and says when to draw again', async () => {
        const { pictures, redraw, asked } = lab();
        const p = payload({ tileKinds: kindsAt(RUG, PILLAR) });
        expect(draw(pictures, p)).toMatchObject({ kinds: [], log: [] });
        await landed(redraw);
        const { kinds, log } = draw(pictures, p);
        expect(kinds.map((k) => k.as)).toEqual(['art', 'art']);
        expect(log.some(isBox)).toBe(false);
        expect(redraw).toHaveBeenCalledTimes(1);
        const reads = asked.length;
        draw(pictures, p);
        expect([asked.length, new Set(asked)]).toEqual([reads, new Set(['furniture'])]);
    });

    it('a pack that isn\'t installed costs its own tiles only', async () => {
        const { pictures, redraw } = lab({ missing: ['gone'] });
        const p = payload({ tileKinds: kindsAt(RUG, 'gone:terrain/mat') });
        draw(pictures, p);
        await vi.waitFor(() => expect(redraw).toHaveBeenCalledTimes(2));
        expect(draw(pictures, p).kinds.map((k) => k.as)).toEqual(['art', 'placeholder']);
    });

    it('a tile the address\'s own packs declare is drawn from those, and no other pack is read', () => {
        const { pictures, asked } = lab({ chosen: () => ({ packs: ['furniture'], tileArt: null, tileKinds: { [RUG]: { base: 'marker', artKey: null } } }) });
        expect(draw(pictures, payload({ tileKinds: kindsAt(RUG) })).kinds.map((k) => k.as)).toEqual(['base']);
        expect(asked).toEqual([]);
    });

    it('a room without special tiles reads no pack', () => {
        const { pictures, asked } = lab();
        draw(pictures, payload());
        still(pictures, payload());
        expect(asked).toEqual([]);
    });
});

describe('the small pictures', () => {
    it('show the same tiles and characters as the open room, over the same grid', async () => {
        const { pictures, redraw } = lab();
        const p = payload({ wall: false, tileKinds: kindsAt(RUG, PILLAR), things: [thing('character', 5, 1), thing('object', 5, 2)] });
        still(pictures, p);
        await landed(redraw);
        const plain = still(pictures, payload());
        const full = still(pictures, p);
        expect(full.slice(0, plain.length)).toEqual(plain);
        expect(full.filter((op) => JSON.stringify(op).includes('drawImage'))).toHaveLength(2);
        expect(full.length - plain.length).toBe(draw(pictures, p).log.length);
    });

    it('are drawn again when a pack is there, and only then', async () => {
        const { pictures, redraw } = lab();
        const cell = { payload: payload({ tileKinds: kindsAt(RUG) }) };
        const before = pictures.stillKey(cell);
        expect(pictures.stillKey(cell)).toBe(before);
        await landed(redraw);
        const after = pictures.stillKey(cell);
        expect(after).not.toBe(before);
        expect(pictures.stillKey(cell)).toBe(after);
        const plain = { payload: payload() };
        expect(pictures.stillKey(plain)).toBe(plain.payload);
    });

});

describe('the pack of a tile', () => {
    it('is its name\'s first part, and rooms name each pack once, in order', () => {
        expect([RUG, 'rug', ':x', 'Bad Id:x', null].map(packOfTileKind)).toEqual(['furniture', null, null, null, null]);
        const rooms = [payload({ tileKinds: kindsAt(RUG, 'a:b') }), deserializeMazeWorldWithKinds(payload({ tileKinds: kindsAt(PILLAR) })), payload()];
        expect(tilePacksOfRooms(rooms)).toEqual(['a', 'furniture']);
    });
});
