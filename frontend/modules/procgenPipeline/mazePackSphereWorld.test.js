/**
 * Maze pack rooms in sphere growth (⚖ the maintainer 2026-12-17 and 2026-12-19): a room is used only where it suits the
 * plan, the way back to the parent stands on one of the room's own openings, the room's rules are worked out from there,
 * a pack room can be the start room, its exits get fresh names, and another ticked pack may fill a place. When nothing
 * suits, growth stops and says why.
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
import { SLOT_MISS } from './librarySlotFit.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { growSpheres } from './procgenPipelineEngine.js';
import { unwinnableWorldSentence } from './spherePlanner.js';
import { playMazeWorld } from './mazeWorldPlay.fixture.js';

const DEMO = parseRegionLibrary(readFileSync(
    fileURLToPath(new URL('../../region-libraries/demo-maze-pack.json', import.meta.url)), 'utf8')).library;

/** A pack of one 7x7 room; `exitNames`: names for its exits, in file order. */
function pack(name, rows, tokens = {}, exitNames = []) {
    const payload = room(rows, tokens);
    payload.exits.forEach((e, i) => {
        e.side = e.y === 0 ? 'N' : e.x === 0 ? 'W' : e.y === payload.height - 1 ? 'S' : 'E';
        if (exitNames[i]) Object.assign(e, { exit_id: exitNames[i], exitName: exitNames[i] });
    });
    const r = parseRegionLibrary(JSON.stringify({ ...oneRoomLibrary(name.toLowerCase().replace(/ /g, '-'), payload), name }), { restamp: true });
    if (!r.ok) throw new Error(r.errors.join('; '));
    r.library.entries[0].name = `The ${name}`;
    return r.library;
}
/** Two halves with a red door between them: an opening and the item above it, two openings below and one above. */
const RED_DOOR = pack('Red door', ['###X###', 'X..PL.#', '#.....#', '###r###', '#.....#', '#.....X', '###X###'], { r: { obstacle: 'door_red' } });
/** An item place that is behind a yellow door from every side. */
const CLOSET = pack('Closet', ['###X###', '#.P.yL#', '#...###', 'X.....X', '#..####', '#....L#', '###X###'], { y: { obstacle: 'door_yellow' } });
/** One opening only: no place with a way on takes it. */
const STUB = pack('Stub', ['###X###', '#..P..#', '#..L..#', '#.....#', '#.....#', '#.....#', '#######']);

const ITEMS = { Sword: 1, key_red: 1, key_blue: 1, victory: 1 };
async function world(seed, library, { count = 2, maze = 3, params = {}, items = ITEMS } = {}) {
    const libraries = [library].flat();
    const { width, height } = libraries[0].entries[0].region_size;
    const out = await runPresetHeadless(buildRunFromState({
        mode: 'sphereGrowth',
        params: { seed, regionWidth: width, regionHeight: height, ...params },
        scenario: { items, obstacles: {} },
        substrateQuotas: maze ? { maze } : {},
        substrateMix: {},
        substrateMode: 'quotas',
    }, { resolvedLibraries: libraries.map((l) => ({ library: l, count, source: 'adhoc' })) }));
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
    const FIVE = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
    it('is used only where the player can go on, take the items and go back: every finished world is won', async () => {
        let placed = 0;
        let stopped = 0;
        for (const s of seeds(40)) {
            let doc;
            try {
                doc = await world(s, RED_DOOR, { count: 3, items: FIVE, params: { startSubstrate: 'maze', sphereCount: 4, fillerCount: 2 } });
            } catch (e) {
                expect(e.message).toMatch(/^No room in "Red door" suits region_\d+_\d+\. It needs /);
                stopped += 1;
                continue;
            }
            expect(unwinnableWorldSentence(doc), `seed ${s}`).toBeNull();
            expect(playMazeWorld(doc), `seed ${s}`).toEqual({ goal: true, inWall: [] });
            placed += payloadsOf(doc).filter(([, p]) => roomOf(RED_DOOR, p)).length;
        }
        expect(placed).toBeGreaterThan(40);
        expect(stopped).toBeLessThan(20);
    });

    it('its door is in the rules, beside the lock the plan puts there', async () => {
        const asks = (exit, item) => JSON.stringify(exit.access_rule ?? null).includes(`"${item}"`);
        let behindTheDoor = 0;
        for (const s of seeds(30)) {
            const doc = await world(s, RED_DOOR, { count: 3, items: FIVE, params: { startSubstrate: 'maze', sphereCount: 4 } });
            for (const [name, p] of payloadsOf(doc)) {
                if (!roomOf(RED_DOOR, p)) continue;
                const above = (e) => e.y < 3;
                for (const e of p.exits.filter((x) => !x.isBackExit)) {
                    if (above(e) === above(p.entrance)) continue;
                    behindTheDoor += 1;
                    expect(asks(doc.regions['1'][name].exits.find((x) => x.connected_region === e.targetRegion), 'key_red'), `seed ${s} ${name}`).toBe(true);
                }
            }
        }
        expect(behindTheDoor).toBeGreaterThan(5);
    });
});

describe('a room with a door on every opening', () => {
    const door = (exit) => ({ obstacle: 'door_red', exit });
    const SHUT = pack('Shut', ['###a###', '#..P..#', '#.....#', 'b..L..c', '#.....#', '#.....#', '###d###'],
        { a: door('exit_0'), b: door('exit_1'), c: door('exit_2'), d: door('exit_3') });
    const fits = (sure) => MAZE.libraryEntryRefusal(SHUT.entries[0], {
        entranceSide: 'W', exitPlans: [{ side: 'E', held: new Map([['key_red', 1]]) }], locationSpecs: [{ item: 'x' }],
        slot: { held: new Map([['key_red', 1]]), sure: new Map(sure), world: new Map([['key_red', 1]]) },
    });
    it('is used only when the player surely carries the key, not when they merely can have it', () => {
        expect(fits([])).toEqual(SLOT_MISS.back);
        expect(fits([['key_red', 1]])).toBeNull();
    });
});

describe('a place in a room that can\'t be reached at once, or ever', () => {
    const closets = (items) => Promise.all(seeds(20).map((s) => world(s, CLOSET, { items, params: { startSubstrate: 'maze' } })
        .then((doc) => payloadsOf(doc).filter(([, p]) => roomOf(CLOSET, p)).length, (e) => e.message)));
    it('a place that only opens later takes no item of the plan: the worlds are won', async () => {
        const later = pack('Later', ['###X###', '#.P.rL#', '#...###', 'X.....X', '#..####', '#....L#', '###X###'], { r: { obstacle: 'door_red' } });
        let placed = 0;
        for (const s of seeds(20)) {
            const doc = await world(s, later, { count: 3, params: { startSubstrate: 'maze' } });
            placed += payloadsOf(doc).filter(([, p]) => roomOf(later, p)).length;
            expect(playMazeWorld(doc), `seed ${s}`).toEqual({ goal: true, inWall: [] });
        }
        expect(placed).toBeGreaterThan(10);
    });

    it('rules the room out, and the stop says so; with the key in the world the room is used', async () => {
        const without = await closets(ITEMS);
        const stops = without.filter((r) => typeof r === 'string');
        expect(stops.length).toBeGreaterThan(5);
        for (const m of stops) expect(m).toContain(`"The Closet": an item place needs an item this world doesn't have.`);
        expect(without.filter((r) => typeof r === 'number' && r > 0)).toEqual([]);
        const withKey = await closets({ ...ITEMS, key_yellow: 1 });
        expect(withKey.filter((r) => typeof r === 'number' && r > 0).length).toBeGreaterThan(5);
    });
});

describe('the names of a placed room\'s exits', () => {
    it('are fresh: a room saved from a generated world keeps no name of a region it once led to', async () => {
        const names = ['region_2_2', 'region_2_1', 'region_1_2', 'region_3_2'];
        const saved = pack('Saved', ['###X###', '#..P..#', '#.L.L.#', 'X.....X', '#.....#', '#.....#', '###X###'], {}, names);
        expect(saved.entries[0].payload.exits.map((e) => e.exit_id)).toEqual(names); // control: the file has them
        let placed = 0;
        for (const s of seeds(30)) {
            const doc = await world(s, saved, { count: 3, params: { startSubstrate: 'maze' } });
            for (const [name, p] of payloadsOf(doc)) {
                const exits = doc.regions['1'][name].exits.map((e) => e.name);
                expect(new Set(exits).size, `seed ${s} ${name}`).toBe(exits.length);
                if (!roomOf(saved, p)) continue;
                placed += 1;
                // one way to the parent, one to each child, none lost
                expect(exits).toHaveLength(p.exits.length);
            }
            expect(playMazeWorld(doc), `seed ${s}`).toEqual({ goal: true, inWall: [] });
        }
        expect(placed).toBeGreaterThan(15);
    });
});

describe('two ticked packs', () => {
    const run = async (packs) => {
        const out = { built: [], stops: [] };
        for (const s of seeds(20)) {
            try { out.built.push(await world(s, packs, { maze: 1, params: { startSubstrate: 'maze' } })); } catch (e) { out.stops.push(e.message); }
        }
        return out;
    };
    const from = (library, docs) => docs.flatMap((d) => payloadsOf(d)).filter(([, p]) => roomOf(library, p)).length;

    it('a room of the other one fills a place that none of the first suits', async () => {
        const alone = await run([STUB]);
        expect(alone.stops.length).toBeGreaterThan(0);
        for (const m of alone.stops) expect(m).toMatch(/^No room in "Stub" suits region_\d+_\d+\. It needs .*"The Stub": it has too few openings\. Try another seed/);
        const both = await run([STUB, DEMO]);
        expect(both.stops).toEqual([]);
        expect(from(DEMO, both.built)).toBeGreaterThan(0);
        for (const doc of both.built) expect(playMazeWorld(doc)).toEqual({ goal: true, inWall: [] });
    });

    it('when neither has one, the stop names both', async () => {
        const { stops } = await run([STUB, { ...STUB, library_id: 'stub-2', name: 'Stub 2' }]);
        expect(stops.length).toBeGreaterThan(0);
        expect(stops[0]).toMatch(/^No room in "Stub( 2)?" or "Stub( 2)?" suits /);
    });

    it('the room that came closest is named first, whatever pack it is in', async () => {
        const { stops } = await run([STUB, CLOSET]);
        const late = stops.filter((m) => m.includes("doesn't have"));
        expect(late.length).toBeGreaterThan(0);
        for (const m of late) expect(m).toMatch(/way(s)? on\. "The Closet": .* "The Stub": it has too few openings\./);
    });
});

describe('what the player starts with', () => {
    it('counts for a caller that grows the regions itself', () => {
        // the way in and the only way on are on two sides of a red door, and the plan has no red key
        const hall = pack('Hall', ['###X###', '#..P..#', '#.L.L.#', '###r###', '#.....#', '#.....#', '###X###'], { r: { obstacle: 'door_red' } });
        const grow = (startingItems, seed) => growSpheres({
            regionSize: { width: 7, height: 7 }, seed,
            growthParams: {
                spherePlan: { seed, spheres: [{ sphere: 1, items: ['key_blue'] }, { sphere: 2, items: ['key_green'] }, { sphere: 3, items: ['victory'] }] },
                substrateQuotas: { maze: 1, 'library:hall': 2 }, startSubstrate: 'maze', revisitRatio: 0,
                substrateConfig: { 'library:hall': { libraryDoc: hall } },
                ...(startingItems ? { startingItems } : {}),
            },
        });
        let helped = 0;
        for (const s of seeds(10)) {
            expect(() => grow(['key_red'], s), `seed ${s}`).not.toThrow();
            try { grow(null, s); } catch (e) {
                expect(e.message).toContain('"The Hall": ');
                helped += 1;
            }
        }
        expect(helped).toBeGreaterThan(0);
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
