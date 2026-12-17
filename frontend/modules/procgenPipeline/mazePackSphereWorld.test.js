/**
 * Maze pack rooms in sphere growth (⚖ the maintainer 2026-12-17): the way back to the parent
 * stands on one of the room's own openings, the room's rules are worked out from there, a pack
 * room can be the start room, and the panel says when the goal can't be reached.
 * The worlds are PLAYED (`mazeWorldPlay.fixture.js`): the rules alone never showed the fault.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    describe, it, expect, beforeAll,
} from 'vitest';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { room } from '../mazeRoom/mazeDerivationStatus.fixture.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { buildRunFromState, runPresetHeadless } from './presetRun.js';
import { unwinnableWorldSentence } from './spherePlanner.js';
import { playMazeWorld } from './mazeWorldPlay.fixture.js';

const DEMO = parseRegionLibrary(readFileSync(
    fileURLToPath(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url)), 'utf8')).library;

/** Two halves with a red door between them: an opening and the item above it, two openings below and one above. */
function redDoorPack() {
    const payload = room(['###X###', 'X..PL.#', '#.....#', '###r###', '#.....#', '#.....X', '###X###'], { r: { obstacle: 'door_red' } });
    for (const e of payload.exits) e.side = e.y === 0 ? 'N' : e.x === 0 ? 'W' : e.y === payload.height - 1 ? 'S' : 'E';
    const r = parseRegionLibrary(JSON.stringify(oneRoomLibrary('red-door', payload)), { restamp: true });
    if (!r.ok) throw new Error(r.errors.join('; '));
    return r.library;
}

const ITEMS = { Sword: 1, key_red: 1, key_blue: 1, victory: 1 };
async function world(seed, library, { count = 2, maze = 3, params = {} } = {}) {
    const { width, height } = library.entries[0].region_size;
    const out = await runPresetHeadless(buildRunFromState({
        mode: 'sphereGrowth',
        params: { seed, regionWidth: width, regionHeight: height, ...params },
        scenario: { items: ITEMS, obstacles: {} },
        substrateQuotas: maze ? { maze } : {},
        substrateMix: {},
        substrateMode: 'quotas',
    }, { resolvedLibraries: [{ library, count, source: 'adhoc' }] }));
    return out.rulesJson;
}
const payloadsOf = (doc) => Object.entries(doc.preset_sidecars['1']).map(([name, s]) => [name, s.playable_payload]);
const roomOf = (library, payload) => library.entries.find((e) => JSON.stringify(e.payload.tiles) === JSON.stringify(payload.tiles));
const startOf = (doc) => doc.regions['1'].Menu.exits[0].connected_region;
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);

describe('the way back of a pack room', () => {
    let worlds;
    beforeAll(async () => { worlds = await Promise.all(seeds(40).map((s) => world(s, DEMO, { params: { startSubstrate: 'maze' } }))); });

    it('stands on one of the room\'s own openings that no child uses, and the room is entered there', () => {
        let placed = 0;
        for (const doc of worlds) {
            for (const [name, p] of payloadsOf(doc)) {
                const entry = roomOf(DEMO, p);
                if (!entry) continue;
                placed += 1;
                const back = p.exits.filter((e) => e.isBackExit);
                expect(back, name).toHaveLength(1);
                const cells = entry.payload.exits.map((e) => `${e.x},${e.y}`);
                expect(cells).toContain(`${back[0].x},${back[0].y}`);
                expect(p.entrance).toEqual({ x: back[0].x, y: back[0].y });
                expect(new Set(p.exits.map((e) => `${e.x},${e.y}`)).size).toBe(p.exits.length);
            }
        }
        expect(placed).toBeGreaterThan(worlds.length / 2);
    });

    it('no crossing lands in a wall, and every world the rules call winnable is won in play', () => {
        for (const doc of worlds) {
            expect(unwinnableWorldSentence(doc)).toBeNull();
            expect(playMazeWorld(doc)).toEqual({ goal: true, inWall: [] });
        }
    });

    it('control: the play search sees a way back put inside a wall', () => {
        const lost = worlds.filter((doc) => {
            const moved = structuredClone(doc);
            for (const [, p] of payloadsOf(moved)) {
                if (!roomOf(DEMO, p)) continue;
                const i = p.tiles.indexOf(1);
                const back = p.exits.find((e) => e.isBackExit);
                back.x = i % p.width;
                back.y = Math.floor(i / p.width);
                p.entrance = { x: back.x, y: back.y };
            }
            const r = playMazeWorld(moved);
            return r.inWall.length > 0 && !r.goal;
        });
        expect(lost.length).toBeGreaterThan(0);
    });
});

describe('a pack room with a door of its own', () => {
    it('its rules are worked out from the way in: winnable worlds are won, the others say so', async () => {
        const pack = redDoorPack();
        let won = 0;
        let cannot = 0;
        for (const s of seeds(100)) {
            const doc = await world(s, pack, { params: { startSubstrate: 'maze' } });
            const { goal, inWall } = playMazeWorld(doc);
            expect(inWall).toEqual([]);
            const says = unwinnableWorldSentence(doc);
            expect(goal, `seed ${s}`).toBe(says === null);
            if (goal) won += 1; else cannot += 1;
        }
        expect(won).toBeGreaterThan(0);
        expect(cannot).toBeGreaterThan(0);
    });
});

describe('a pack room as the start room', () => {
    it.each([0, 1, 3, 9])('start region auto, %i generated mazes: every world is built and won', async (maze) => {
        let packStarts = 0;
        for (const s of seeds(30)) {
            const doc = await world(s, DEMO, { count: 3, maze });
            const entry = roomOf(DEMO, doc.preset_sidecars['1'][startOf(doc)].playable_payload);
            if (entry) {
                packStarts += 1;
                // it has no way in, so it keeps its own entrance
                expect(doc.preset_sidecars['1'][startOf(doc)].playable_payload.entrance).toEqual(entry.payload.entrance);
            }
            expect(playMazeWorld(doc), `seed ${s}`).toEqual({ goal: true, inWall: [] });
        }
        expect(packStarts).toBeGreaterThan(0);
        if (maze === 0) expect(packStarts).toBe(30);
    });
});
