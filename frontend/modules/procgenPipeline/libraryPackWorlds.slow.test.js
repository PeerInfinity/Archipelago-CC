/**
 * Whole sphere worlds with room packs (⚖ the maintainer 2026-12-19), the wider rows of `mazePackSphereWorld.test.js`:
 * worlds whose items Archipelago has put somewhere else, and the three demo packs together. Maze worlds are PLAYED
 * (`mazeWorldPlay.fixture.js`); bounce and Cloudberry rooms are judged by what their files say they need.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import '../bounceDemo/bounceDemoLibrary.js';
import '../cloudberryDemo/index.js';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { room } from '../mazeRoom/mazeDerivationStatus.fixture.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { compileAccessRule } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { createRng } from '../shared/rng.js';
import { playMazeWorld } from './mazeWorldPlay.fixture.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { unwinnableWorldSentence } from './spherePlanner.js';

const demo = (name) => parseRegionLibrary(readFileSync(new URL(`../../region-libraries/demo-${name}-pack.json`, import.meta.url), 'utf8')).library;
const MAZE = demo('maze');
const BOUNCE = demo('bounce');
const CLOUDBERRY = demo('cloudberry');
/** An item by the first opening; the other three openings are past a red door. */
const RED_DOOR = (() => {
    const payload = room(['###X###', 'X..PL.#', '#.....#', '###r###', '#.....#', '#.....X', '###X###'], { r: { obstacle: 'door_red' } });
    for (const e of payload.exits) e.side = e.y === 0 ? 'N' : e.x === 0 ? 'W' : e.y === payload.height - 1 ? 'S' : 'E';
    return parseRegionLibrary(JSON.stringify(oneRoomLibrary('red-door', payload)), { restamp: true }).library;
})();

const FIVE = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
const SIX = { 'Right arrow': 1, 'Left arrow': 1, Springs: 1, Jetpacks: 1, 'Blue platforms': 1, 'Brown platforms': 1, Victory: 1 };
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
async function world(seed, packs, { items = FIVE, quotas = { maze: 3 }, count = 3, params = {} } = {}) {
    const size = packs[0]?.entries[0].region_size ?? { width: 8, height: 8 };
    const { rulesJson } = await runPresetHeadless(await prepareRunFromState({
        mode: 'sphereGrowth', params: { seed, regionWidth: size.width, regionHeight: size.height, ...params },
        scenario: { items, obstacles: {} }, substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
    }, { io: nodePackIo(), resolvedLibraries: packs.map((library) => ({ library, count, source: 'adhoc' })) }));
    return rulesJson;
}
const locationsOf = (doc) => Object.values(doc.regions['1']).flatMap((r) => r.locations ?? []);

describe('after the items are put elsewhere', () => {
    /** `n` other orders of the world's items that its rules call winnable. */
    function* orders(doc, n, seed) {
        const rng = createRng(seed);
        const locations = locationsOf(doc);
        const items = locations.map((l) => l.item);
        const seen = new Set();
        for (let i = 0; i < 400 && seen.size < n; i++) {
            const left = [...items];
            for (const l of locations) [l.item] = left.splice(Math.floor(rng.random() * left.length), 1);
            const key = locations.map((l) => l.item?.name).join();
            if (seen.has(key) || unwinnableWorldSentence(doc)) continue;
            seen.add(key);
            yield key;
        }
    }
    it.each([['the Maze Pack', MAZE], ['a room with a red door', RED_DOOR]])('%s: a world its rules call winnable is won', async (_, library) => {
        let played = 0;
        for (const s of seeds(10)) {
            const doc = await world(s, [library], { params: { startSubstrate: 'maze', sphereCount: 5 } }).catch(() => null);
            if (!doc) continue; // no room that suits; `mazePackSphereWorld.test.js` has the stops
            for (const order of orders(doc, 15, s)) {
                expect(playMazeWorld(doc), `seed ${s}: ${order}`).toEqual({ goal: true, inWall: [] });
                played += 1;
            }
        }
        expect(played).toBeGreaterThan(100);
    }, 300000);
});

describe('bounce rooms', () => {
    it('what a level needs at an exit is in the rules of the world, and the player has it by then', async () => {
        const needOf = (entry, paths) => compileAccessRule(paths, entry.carried_rules.obstacleDefs ?? {});
        const all = Object.keys(SIX);
        let checked = 0;
        for (const s of seeds(30)) {
            const doc = await world(s, [BOUNCE], { items: SIX, quotas: { bounce: 3 }, params: { sphereCount: 4 } });
            expect(unwinnableWorldSentence(doc), `seed ${s}`).toBeNull();
            for (const [name, { playable_payload: p }] of Object.entries(doc.preset_sidecars['1'])) {
                const entry = BOUNCE.entries.find((e) => JSON.stringify(e.payload.bounceLevel.platforms) === JSON.stringify(p.params.bounceLevel.platforms));
                if (!entry) continue;
                for (const [side, paths] of Object.entries(entry.carried_rules.exitPaths ?? {})) {
                    const portal = entry.payload.sidePortals[side];
                    const here = Object.entries(p.params.sidePortals).find(([, id]) => id === portal)?.[0];
                    const exit = doc.regions['1'][name].exits.find((x) => p.exits?.some((e) => e.side === here && !e.isBackExit && e.targetRegion === x.connected_region));
                    if (!exit) continue;
                    checked += 1;
                    for (const item of all) {
                        const without = new Map(all.filter((i) => i !== item).map((i) => [i, 1]));
                        if (!evaluateRuleAgainstInventory(needOf(entry, paths), without)) {
                            expect(evaluateRuleAgainstInventory(exit.access_rule ?? { rule: 'True_' }, without), `seed ${s} ${name} ${here} ${item}`).toBe(false);
                        }
                    }
                }
            }
        }
        expect(checked).toBeGreaterThan(20);
    }, 300000);

    it('alone, some seeds have no room that suits; the stop names the pack and what the place needs', async () => {
        const stops = [];
        for (const s of seeds(20)) await world(s, [BOUNCE], { items: SIX, quotas: {} }).then((doc) => expect(unwinnableWorldSentence(doc)).toBeNull(), (e) => stops.push(e.message));
        expect(stops.length).toBeGreaterThan(0);
        expect(stops.length).toBeLessThan(15);
        for (const m of stops) expect(m).toMatch(/^No room in "Demo Bounce Pack" suits region_\d+_\d+\. It needs .* Try another seed, add generated rooms, or tick another pack\.$/);
    }, 300000);
});

describe('three packs together', () => {
    it('any of them may fill a place: no seed stops, and the rules reach every place', async () => {
        const items = { ...SIX, key_red: 1, key_blue: 1, 'Moving Blocks': 1, 'Bouncy Blocks': 1 };
        const used = new Set();
        for (const s of seeds(30)) {
            const doc = await world(s, [MAZE, BOUNCE, CLOUDBERRY], { items, count: 2, params: { startSubstrate: 'maze', sphereCount: 4 } });
            expect(unwinnableWorldSentence(doc), `seed ${s}`).toBeNull();
            for (const { substrate } of Object.values(doc.preset_sidecars['1'])) used.add(substrate);
        }
        expect([...used].sort()).toEqual(['bounce', 'cloudberry', 'maze']);
    }, 300000);
});
