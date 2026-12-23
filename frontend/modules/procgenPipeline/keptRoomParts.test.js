/**
 * Rooms with rugs, pillars and characters can be used in generated worlds, and keep them (⚖ the maintainer 2026-12-20);
 * tiles that ask for an item, one-way tiles, objects and notes still keep a room out, by name.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { CONCEPTS, itemIdOfNeed } from '../procgenCore/concepts.js';
import { exportVerdictsOf } from '../mazeRoom/mazeAtlasDerivation.js';
import { placedRoomPayload } from '../mazeRoom/mazeLibraryEntry.js';
import { readPlacedRoom } from '../mazeRoom/mazePlacedRoom.js';
import { applyEditOp } from '../mazeRoom/mazeRoomEditor.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { writeMazeWorld } from '../mazeRoom/mazeWorldLoss.js';
import { grow, pack, payload } from './roomPack.fixture.js';

const RUG = { x: 5, y: 1, kind: 'furniture:terrain/rug' };
/** The fixture's extra wall, at (1,5), looks like a pillar. */
const PILLAR = { x: 1, y: 5, kind: 'furniture:terrain/pillar', pass: 'blocked' };
const GUARD = { id: 'thing_0', x: 5, y: 5, kind: 'character', concept: 'c:character/guard', name: 'Guard', color: '#abc', symbol: 'G', description: 'A guard.', says: 'Halt!' };
const TOLD = { ...GUARD, info: { concept: 'c:info/hint', name: 'Hint', body: 'Look north.' } };
const VASE = { id: 'thing_1', x: 5, y: 4, kind: 'object', concept: 'c:object/vase', name: 'Vase', color: '#abc', symbol: 'V' };
const NOTE = { id: 'thing_1', x: 5, y: 4, kind: 'info', concept: 'c:info/note', name: 'Note', info: { concept: 'c:info/note', name: 'Note', body: 'Hm.' } };

/** What the lab's own tool writes for a special tile at (5,1) that is more than a look. */
function placedKind(declared) {
    const world = MAZE.deserializeWorld(payload({ wall: true }));
    if (declared.needs) {
        const item = itemIdOfNeed(declared.needs, CONCEPTS);
        world.itemLib = { ...world.itemLib, [item]: { id: item } };
    }
    const done = applyEditOp(world, { op: 'setTileKind', x: 5, y: 1, kind: declared.kind }, { tileKinds: { [declared.kind]: declared } });
    expect(done.ok, done.description).toBe(true);
    const { tileKinds, obstacles, obstacleLib, entry_gates } = JSON.parse(JSON.stringify(writeMazeWorld(world, null)));
    return { tileKinds, obstacles, obstacleLib, ...(entry_gates ? { entry_gates } : {}) };
}
const WATER = () => placedKind({ kind: 'p:terrain/water', pass: 'needs', needs: 'swim' });
const LEDGE = () => placedKind({ kind: 'p:terrain/ledge', pass: 'one-way', dirs: ['S'] });

const lossOf = (p) => MAZE.libraryEntryLoss({ entry_id: 'e', payload: p });
const partsOf = (extra) => lossOf(payload(extra))?.parts ?? null;
/** The rooms of a world that hold a part. */
const rooms = (world) => Object.entries(world.preset_sidecars['1']).map(([name, s]) => [name, s.playable_payload])
    .filter(([, p]) => p.tileKinds || p.things);

describe.each(['sphereGrowth', 'shuffledSpiral'])('%s', (mode) => {
    it('uses a room with a rug, a pillar and a character, and the finished file has all three', async () => {
        const world = await grow(mode, pack({ Hall: { tileKinds: [RUG, PILLAR], things: [TOLD] } }));
        const placed = rooms(world);
        expect(placed.length).toBeGreaterThan(1);
        for (const [name, p] of placed) {
            expect(p.tileKinds, name).toEqual([RUG, PILLAR]);
            expect(p.things, name).toEqual([TOLD]);
            expect(JSON.parse(JSON.stringify(writeMazeWorld(MAZE.deserializeWorld(p), null))).things, name).toEqual([TOLD]);
        }
    });
    it('two placed copies don\'t share a character', async () => {
        const entry = { entry_id: 'e', payload: payload({ things: [GUARD] }) };
        const [a, b] = [0, 1].map((i) => MAZE.instantiateLibraryEntry(entry, { region_id: `r${i}` }).playable_payload.things);
        a[0].x = 1;
        expect([b[0].x, entry.payload.things[0].x]).toEqual([GUARD.x, GUARD.x]);
    });
    it('stops for a note beside a character, and names only the note', async () => {
        await expect(grow(mode, pack({ Hall: { things: [GUARD, NOTE] } }))).rejects
            .toThrow(`"Hall" can't be used in a generated world: it would lose its notes.`);
    });
    it('stops for a tile that asks for an item', async () => {
        await expect(grow(mode, pack({ Pool: WATER() }))).rejects
            .toThrow(`"Pool" can't be used in a generated world: it would lose its special tiles.`);
    });
});

describe('what a room is refused for', () => {
    it.each([
        ['a rug', () => ({ tileKinds: [RUG] }), null],
        ['a pillar', () => ({ tileKinds: [PILLAR] }), null],
        ['a character', () => ({ things: [GUARD] }), null],
        ['a character with something to tell', () => ({ things: [TOLD] }), null],
        ['an object', () => ({ things: [VASE] }), ['objects']],
        ['a note', () => ({ things: [NOTE] }), ['notes']],
        ['a rug and an object', () => ({ tileKinds: [RUG], things: [VASE] }), ['objects']],
        ['a tile that asks for an item', WATER, ['special tiles']],
        ['a one-way tile', LEDGE, ['one-way steps', 'special tiles']],
        ['a special tile that doesn\'t fit its tile', () => ({ tileKinds: [{ ...PILLAR, x: 5, y: 1 }] }), ['special tiles']],
        ['two special tiles on one tile', () => ({ tileKinds: [RUG, RUG] }), ['special tiles']],
        ['a character and a button', () => ({ things: [GUARD], buttons: [{ x: 2, y: 4, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'T' } } }), ['buttons']],
    ])('%s', (_, extra, parts) => {
        const found = partsOf(extra());
        expect(found === null ? null : [...found].sort()).toEqual(parts);
    });
    it.each([['an object', VASE, 'objects'], ['a note', NOTE, 'notes']])('%s that waits under a wall for a free tile', (_, t, part) => {
        const p = payload({ things: [t] });
        p.tiles[t.y * p.width + t.x] = 1;
        expect(lossOf(p)?.parts).toEqual([part]);
    });
    it('a placed copy is never given such a tile or thing', () => {
        for (const extra of [WATER(), LEDGE(), { things: [VASE, NOTE] }]) {
            const world = readPlacedRoom(payload(extra));
            expect([world.tileKinds, world.things]).toEqual([undefined, undefined]);
        }
        expect(readPlacedRoom(payload({ things: [VASE, GUARD] })).things).toEqual([GUARD]);
    });
    it('a hook that is called without asking throws the same', () => {
        for (const hook of ['instantiateLibraryEntry', 'instantiateLibraryEntryForSpecs']) {
            expect(() => MAZE[hook]({ entry_id: 'e', payload: payload({ things: [VASE] }) }, { region_id: 'r', exitSides: ['W'] }), hook)
                .toThrow(/would lose its objects/);
        }
    });
});

/* ── the export's check ────────────────────────────────────────────────── */

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const exportRefuses = (p) => exportVerdictsOf(placedRoomPayload(p)).refusals.length > 0;
/** Committed rooms a world uses today although the export's check refuses them. */
const STRICTER = readdirSync(PRESETS, { recursive: true }).filter((f) => f.endsWith('_rules.json')).sort().flatMap((f) => {
    const text = readFileSync(`${PRESETS}${f}`, 'utf8');
    if (!text.includes('"shared_world"')) return [];
    return Object.values(JSON.parse(text).preset_sidecars ?? {}).flatMap((regions) => Object.entries(regions)
        .filter(([, s]) => s.substrate === 'maze' && s.playable_payload).map(([name, s]) => [name, s.playable_payload]));
}).filter(([, p]) => lossOf(p) === null && exportRefuses(p));

describe('the export\'s check, asked before a part is kept', () => {
    it('refuses such a room as soon as it holds a character, and leaves it alone without one', () => {
        expect(STRICTER.length).toBeGreaterThan(0);
        for (const [name, p] of STRICTER) {
            const at = [...p.tiles].findIndex((t) => t === 0);
            const thing = { ...GUARD, x: at % p.width, y: Math.floor(at / p.width) };
            expect(lossOf({ ...p, things: [thing] })?.parts, name).toEqual(['characters']);
        }
    });
});

describe('"Save to library"', () => {
    const region = (things) => {
        const world = MAZE.deserializeWorld(payload({ tileKinds: [RUG, PILLAR], things }));
        return { region_id: 'r', substrate: 'maze', playable_payload: world, exits: world.exits, entrance: world.entrance };
    };
    it('keeps the character with its text, the rug and the pillar', () => {
        const entry = MAZE.captureLibraryEntry(region([TOLD]));
        expect([entry.payload.things, entry.payload.tileKinds]).toEqual([[TOLD], [RUG, PILLAR]]);
        expect([MAZE.validateLibraryEntry(entry).errors ?? [], lossOf(entry.payload)]).toEqual([[], null]);
    });
    it('keeps an object and a note too, so the saved room is refused for them', () => {
        const entry = MAZE.captureLibraryEntry(region([VASE, { ...NOTE, id: 'thing_2', y: 5 }]));
        expect(entry.payload.things.map((t) => t.kind)).toEqual(['object', 'info']);
        expect(lossOf(entry.payload).parts).toEqual(['objects', 'notes']);
    });
    it('gives a character of a new region, which has no tile yet, the tile the finished file gives it', () => {
        const { x: _x, y: _y, ...unplaced } = TOLD;
        const r = region([TOLD]);
        r.playable_payload.things = [unplaced];
        const file = writeMazeWorld(r.playable_payload, { region_id: 'r', exits: [], locations: [] });
        const [saved] = MAZE.captureLibraryEntry(r).payload.things;
        expect(saved).toEqual(file.things[0]);
        expect(Number.isInteger(saved.x)).toBe(true);
    });
});
