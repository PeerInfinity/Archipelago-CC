/** Exits and entrances: each exit's landing cell is `resolveMazeArrival`'s answer; the start is Menu → GameStart. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mazeSpawn, resolveMazeArrival } from '../mazeRoom/mazeArrival.js';
import { buildExitTable, entranceName, exitName, ownEntrance, startRoom } from './exitTable.js';
import { readMazeRules } from './worldInput.js';
import { crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));

describe('nesRom exitTable', () => {
    for (const p of ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1']) {
        it(`${p}: one exit per exit tile, each landing where resolveMazeArrival puts it`, () => {
            const input = readMazeRules(load(p));
            const table = buildExitTable(input.rooms, input.regions);
            const tiles = [...input.rooms.values()].reduce((n, w) => n + w.exits.size, 0);
            expect(table.exits.length).toBe(tiles);
            expect(new Set(table.exits.map((e) => e.name)).size).toBe(tiles);
            for (const e of table.exits) {
                const src = input.rooms.get(e.region).exits.get(
                    [...input.rooms.get(e.region).exits.keys()].find((k) => input.rooms.get(e.region).exits.get(k).x === e.x
                        && input.rooms.get(e.region).exits.get(k).y === e.y));
                const into = input.rooms.get(e.target);
                const at = resolveMazeArrival(into, { exit_id: src.targetExitId ?? src.exitName, source_region: e.region }) ?? into.entrance;
                expect(e.entrance, e.name).toBe(entranceName(e.target, at.x, at.y));
            }
            // every entrance is the start, some exit's landing or a room's own
            const used = new Set([table.start, ...table.exits.map((e) => e.entrance),
                ...[...input.rooms].map(([room, w]) => entranceName(room, w.entrance.x, w.entrance.y))]);
            expect(table.entrances.map((e) => e.name).sort()).toEqual([...used].sort());
            expect(table.start).toBe(entranceName(startRoom(input.regions),
                input.rooms.get(startRoom(input.regions)).entrance.x, input.rooms.get(startRoom(input.regions)).entrance.y));
        });
    }

    /** S18 (⚖ the maintainer 2026-12-20 4d84b897): the cell of a move that names no exit. */
    describe('every region has its own entrance, where the maze panel puts a player who came by no exit', () => {
        const worlds = { 'a committed world with rooms whose own entrance no exit lands on': () => load('seedling_atlas_maze/AP_1'), 'a shared level world, each member its own': () => crossGateRules() };
        for (const [what, rules] of Object.entries(worlds)) {
            it(what, () => {
                const input = readMazeRules(rules());
                const table = buildExitTable(input.rooms, input.regions, input.carrier);
                const names = table.entrances.map((e) => e.name);
                expect(new Set(names).size).toBe(names.length); // one that an exit lands on too is there once
                const landings = new Set([table.start, ...table.exits.map((e) => e.entrance)]);
                const own = input.regionOrder.map((region) => {
                    const world = input.rooms.get(input.carrier.get(region));
                    const at = mazeSpawn(world, null, region).spawnAt ?? world.entrance;
                    expect(ownEntrance(world, region)).toEqual(at);
                    return entranceName(region, at.x, at.y);
                });
                for (const name of own) expect(names).toContain(name);
                expect(new Set(names)).toEqual(new Set([...landings, ...own]));
                expect(own.some((name) => !landings.has(name)), 'the world tests something').toBe(true);
            });
        }
    });

    it('AP exit names repeat across rooms, so an exit is named by its room (MEASURED on AP_3)', () => {
        const input = readMazeRules(load('procgen_maze/AP_3'));
        const table = buildExitTable(input.rooms, input.regions);
        const bare = table.exits.map((e) => e.ap_name);
        expect(new Set(bare).size).toBeLessThan(bare.length);
        expect(table.exits.every((e) => e.name === exitName(e.region, e.ap_name))).toBe(true);
    });

    it('refuses an exit tile whose AP exit leads elsewhere, and a world without Menu → GameStart', () => {
        const rules = load('procgen_maze/AP_1');
        const sc = rules.preset_sidecars['1'];
        const [room] = Object.keys(sc);
        const other = Object.keys(sc).find((r) => r !== room && r !== sc[room].playable_payload.exits[0].targetRegion);
        sc[room].playable_payload.exits[0].targetRegion = other;
        const input = readMazeRules(rules);
        expect(() => buildExitTable(input.rooms, input.regions)).toThrow(/tile leads to .*, AP exit to/);
        expect(() => startRoom({})).toThrow(/GameStart/);
    });

    it('an exit with no target leads nowhere; one to a place that is not a maze room is named with it', () => {
        for (const [target, words] of [[null, 'leads nowhere'], ['Shop', 'leads to Shop, not a maze room']]) {
            const input = readMazeRules(load('procgen_maze/AP_1')), [[room, world]] = input.rooms, [exit] = world.exits.values();
            exit.targetRegion = target;
            expect(() => buildExitTable(input.rooms, input.regions)).toThrow(`exit ${exitName(room, exit.exitName ?? exit.exit_id)} ${words}`);
        }
    });

    /**
     * S12: a name several exits carry is renamed `<source region>__<name>` in the AP regions (world_generator/extractors.py
     * `built_exit_name`) while the payload keeps it. Two small worlds in one: Out is a plain room, A + B share a level.
     */
    describe('an exit the world generator renamed', () => {
        const tableOf = (rules) => { const i = readMazeRules(rules); return buildExitTable(i.rooms, i.regions, i.carrier); };
        const exitsOf = (rules, region) => rules.regions['1'][region].exits;
        const rename = (rules, region, name) => { exitsOf(rules, region).find((e) => e.name === name).name = `${region}__${name}`; return rules; };

        for (const [region, name] of [['Out', 'Out -> B'], ['B', 'B -> Out']]) {
            it(`${region === 'B' ? 'a shared world' : 'a plain room'}: the table is the one of the world that was not renamed`, () => {
                expect(tableOf(rename(crossGateRules(), region, name))).toEqual(tableOf(crossGateRules()));
            });

            it(`${region === 'B' ? 'a shared world' : 'a plain room'}: refused when it leads elsewhere than the tile`, () => {
                const rules = rename(crossGateRules(), region, name);
                exitsOf(rules, region).find((e) => e.name === `${region}__${name}`).connected_region = 'A';
                expect(() => tableOf(rules)).toThrow(/no AP exit|named by 0 AP regions/);
            });

            it(`${region === 'B' ? 'a shared world' : 'a plain room'}: another region's prefix is no renaming`, () => {
                const rules = crossGateRules();
                exitsOf(rules, region).find((e) => e.name === name).name = `A__${name}`;
                expect(() => tableOf(rules)).toThrow(/no AP exit|named by 0 AP regions/);
            });
        }

        it('the bare name wins when the region has both: the other one is an exit without a tile', () => {
            const rules = crossGateRules();
            exitsOf(rules, 'Out').push({ name: 'Out__Out -> B', connected_region: 'B' });
            expect(() => tableOf(rules)).toThrow(/Out__Out -> B has no exit tile/);
        });

        it('a shared world: the member with the bare name wins over another member\'s renamed one', () => {
            const rules = crossGateRules();
            exitsOf(rules, 'A').push({ name: 'A__B -> Out', connected_region: 'Out' });
            expect(() => tableOf(rules)).toThrow(/A__B -> Out has no exit tile/);
        });
    });
});
