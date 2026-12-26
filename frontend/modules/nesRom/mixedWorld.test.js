/**
 * A world with maze rooms and rooms of another kind (⚖ the maintainer 2026-12-25, 028b9ddf): the app's ROM holds the maze rooms, and
 * whoever does not ask for that is refused as before.
 *
 * Mutants, each red here: mixed worlds built without the option; a world with no maze room refused in other words; a mechanism let
 * through because the world is mixed; the ways in from the other rooms left out; a border exit that leads somewhere without the app;
 * a check of another room in the ROM; the start taken from the other room's name.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { entranceName } from './exitTable.js';
import { has, mixedYard, otherKind, reached, startsAtInn, yardRules } from './mixedWorld.testkit.js';
import { twoWaysRules } from './reachedWorld.testkit.js';
import { buildRomImage } from './romImage.js';

const { engine, layout } = loadEngineRelease();
const build = (rules, packOpts) => buildRomImage({ engine, layout, rules, art: nesArtSourcesSync(rules), ...(packOpts ? { packOpts } : {}) });
const mixed = (rules) => build(rules, { mixedWorlds: true });
const why = (f) => { try { f(); } catch (e) { return e.message; } return null; };

describe('who asks for it', () => {
    it('without the option (the command line) a mixed world is refused by the room and its kind', () => {
        expect(why(() => build(mixedYard()))).toMatch(/room Inn uses substrate:text_adventure \(not a maze room\)/);
        expect(mixed(mixedYard()).bytes.length).toBeGreaterThan(0);
    });
    it('the script that writes a file refuses it too, and writes none', () => {
        const dir = mkdtempSync(join(tmpdir(), 'mixed-')), out = join(dir, 'x.nes');
        try {
            writeFileSync(join(dir, 'x_rules.json'), JSON.stringify(mixedYard()));
            const script = fileURLToPath(new URL('../../../scripts/nesrom/make-nes-maze-rom.mjs', import.meta.url));
            const { status, stderr } = spawnSync(process.execPath, [script, dir, '--out', out], { encoding: 'utf8' });
            expect([status, stderr]).toEqual([2, expect.stringContaining('room Inn uses substrate:text_adventure (not a maze room)')]);
            expect(existsSync(out)).toBe(false);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
    it('a world with no maze room is refused in the same words with it', () => {
        const none = otherKind(yardRules(), ['Yard', 'Inn', 'Cave']), said = why(() => build(none));
        expect(said).toMatch(/room Yard uses substrate/);
        expect(why(() => mixed(none))).toBe(said);
    });
    it('what a maze room may not have, it may not have in a mixed world: the same words', () => {
        const odd = (rules) => { rules.preset_sidecars['1'].Cave.playable_payload.things = [{ x: 1, y: 1 }]; return rules; };
        const said = why(() => build(odd(yardRules())));
        expect(said).toMatch(/room Cave uses things/);
        expect(why(() => mixed(odd(mixedYard())))).toBe(said);
    });
    it.each([['Yard', yardRules], ['a hub', twoWaysRules]])('a maze-only world is the same ROM either way: %s', (_what, rules) => {
        expect(Buffer.compare(Buffer.from(mixed(rules()).bytes), Buffer.from(build(rules()).bytes))).toBe(0);
    });
});

describe('what the ROM holds', () => {
    beforeAll(() => {
        substrateRegistry.clear();
        substrateRegistry.register(mazeEntry);
        substrateRegistry.register({ id: 'text_adventure', label: 'Text', panelComponentType: 'textPanel', loadRegionEvent: 'text:loadRegion',
            deserializeWorld: (w) => ({ exits: new Map(w.exits.map((x) => [x.exitName, x])) }) });
    });
    afterAll(() => substrateRegistry.clear());

    it('the maze rooms, their checks, and no more', () => {
        const { manifest } = mixed(mixedYard());
        expect(manifest.regions.map((r) => r.name).sort()).toEqual(['Cave', 'Yard']);
        expect(manifest.locations.map((l) => l.name).sort()).toEqual(['Cave Goal', 'Yard Key']);
        expect(manifest.items.map((i) => i.name)).toContain('Lamp'); // found elsewhere, needed here
    });
    it('an exit into the other room leads nowhere without the app; the others are as in the maze-only world', () => {
        const exits = (rom) => new Map(rom.packed.built.exitTable.exits.map((e) => [e.name, e]));
        const all = exits(build(yardRules())), some = mixed(mixedYard()), got = exits(some);
        expect([...got.keys()].sort()).toEqual([...all.keys()].filter((n) => all.get(n).region !== 'Inn').sort());
        const out = some.manifest.exits.filter((e) => got.get(e.name).target === 'Inn');
        expect(out.map((e) => e.vanilla_entrance)).toEqual([0, 0]);
        const inside = [...got.values()].filter((e) => e.target !== 'Inn');
        expect(inside.length).toBe(2);
        for (const e of inside) expect(e.entrance).toBe(all.get(e.name).entrance);
    });
    it('every way in from the other room has an entrance, on the cell where the app puts the player', () => {
        const rules = mixedYard(), warehouse = buildWarehouse(rules, '1', substrateRegistry), rom = mixed(rules);
        const names = new Set(rom.packed.built.exitTable.entrances.map((e) => e.name));
        const ways = rules.regions['1'].Inn.exits, own = [];
        for (const { name, connected_region: to } of ways) {
            const { world } = warehouse.get(to);
            const at = mazeSpawn(world, arrivedFromFor(warehouse, { exitName: name, sourceRegion: 'Inn', targetRegion: to }), to).spawnAt;
            expect(names).toContain(entranceName(to, at.x, at.y));
            own.push(at.x === world.entrance.x && at.y === world.entrance.y);
        }
        expect([ways.length, own]).toEqual([2, [false, false]]); // no cell the room would have had anyway
    });
    it('a world that begins elsewhere says so, and has the first maze room for a start', () => {
        const table = (rules) => mixed(rules).packed.built.exitTable;
        expect([table(mixedYard()).startsOutside, table(startsAtInn(mixedYard())).startsOutside]).toEqual([false, true]);
        expect(table(startsAtInn(mixedYard())).start).toBe(table(mixedYard()).start);
    });
    it('a lock that asks whether the other room is in logic is the lock its way in has', () => {
        const lock = (rule) => { const { obstacleLib } = mixed(mixedYard({ lock: rule })).packed.input.rooms.get('Cave'); return JSON.stringify(obstacleLib instanceof Map ? [...obstacleLib] : obstacleLib); };
        expect(lock(reached('Inn'))).not.toContain('CanReachRegion');
        expect(lock(reached('Inn'))).toContain('Key');
        expect(Buffer.compare(Buffer.from(mixed(mixedYard({ lock: reached('Inn') })).bytes), Buffer.from(mixed(mixedYard({ lock: has('Key') })).bytes))).toBe(0);
    });
});
