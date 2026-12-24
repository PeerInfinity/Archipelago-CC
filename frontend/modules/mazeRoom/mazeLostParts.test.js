/**
 * A maze room that would lose parts in a finished world is refused by name (⚖ the maintainer 2026-12-19). What is lost is
 * worked out by writing the room and reading it back, so the expectations here come from elsewhere: from what each room is
 * built with, and for the committed rooms from the raw JSON.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { mazeSpawn } from './mazeArrival.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { HAND_RULE_FIXTURES } from './mazeHandRule.fixtures.js';
import { mazePlacementLoss } from './mazeLostParts.js';
import { SHARED_WORLD_ALPHABET, isFloor } from './mazeRoomEngine.js';
import { substrateRegistryEntry as MAZE } from './mazeRoomLibrary.js';

const lossOf = (payload) => MAZE.libraryEntryLoss({ entry_id: 'e', payload });
const open = (extra = {}, legend = {}) => room(['#######', 'P..L..X', '#.....#', '#######'], legend, extra);
const SWORD = { sword: { item: 'Progressive Sword', primitive: 'strike', condition: 'strikes' } };
const BUTTON = { buttons: [{ x: 1, y: 2, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'T' } } };
const TRAP = { traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 4, y: 2 }] }], trapLib: { t: { kind: 'arrow_trap', active: 'T', fires: 'unless_active' } } };
const gateLib = { g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key' } } } };

describe('what a room loses, in plain words', () => {
    it.each([
        ['nothing', {}, null],
        ['a key door', { obstacles: [{ x: 4, y: 1, id: 'door_red' }] }, null],
        ['a lock of its own', { obstacles: [{ x: 4, y: 1, id: 'g' }], obstacleLib: gateLib }, null],
        ['a moving hazard', { hazards: [{ shape: 'line', length: 2, tiles: [{ x: 4, y: 2 }, { x: 5, y: 2 }], cycleLength: 2 }] }, null],
        ['a button', BUTTON, ['buttons']],
        ['a button and an arrow trap', { ...BUTTON, ...TRAP }, ['buttons', 'arrow traps']],
        ['a block', { blocks: [{ x: 2, y: 1 }] }, ['pushable blocks']],
        ['a block and a pit for it', { blocks: [{ x: 2, y: 1 }], block_sinks: [{ x: 3, y: 1 }] }, ['pushable blocks', 'places where blocks sink']],
        ['a struck block', { blocks: [{ x: 2, y: 1, kind: 's' }], block_lib: { s: { walk: false, struck_by: ['sword'] } }, action_lib: SWORD }, ['pushable blocks']],
        ['a rock', { obstacles: [{ x: 4, y: 1, id: 'r' }], obstacleLib: { r: { id: 'r', kind: 'rock', clear_set: [], struck_by: ['sword'] } }, action_lib: SWORD }, ['breakable obstacles']],
        ['a side that asks for an item', { obstacleLib: gateLib, entry_gates: [{ x: 4, y: 1, dir: 'W', gate: 'g' }] }, ['one-sided locks']],
        ['a ledge', { entry_gates: [{ x: 4, y: 1, dir: 'W', gate: null }] }, ['one-way steps']],
        ['both', { obstacleLib: gateLib, entry_gates: [{ x: 4, y: 1, dir: 'W', gate: 'g' }, { x: 5, y: 1, dir: 'W', gate: null }] }, ['one-sided locks', 'one-way steps']],
        ['a pull', { obstacleLib: gateLib, pulls: [{ x: 4, y: 2, from: [{ x: 4, y: 1 }], gate: 'g' }] }, ['traps that pull you in']],
        ['a pulser', { ...BUTTON, pulsers: [{ x: 5, y: 3, token: 'T', reach: [{ x: 5, y: 2 }] }] }, ['buttons', 'pulsers']],
        ['a tile that is only a look', { tileKinds: [{ x: 4, y: 2, kind: 'pack:terrain/rug' }] }, null],
        ['a character', { things: [{ id: 'n', x: 4, y: 2, kind: 'character', concept: 'c', name: 'N' }] }, null],
        ['an object and a note', { things: [{ id: 'n', x: 4, y: 2, kind: 'info', concept: 'c', name: 'N' }, { id: 'o', x: 5, y: 2, kind: 'object', concept: 'c', name: 'O' }] }, ['objects', 'notes']],
    ])('%s', (_, extra, parts) => {
        expect(lossOf(open(extra))).toEqual(parts && { parts, unnamed: [], handRules: false });
    });

    it('a library nothing in the room uses is no part', () => {
        expect(lossOf(open({ buttonLib: BUTTON.buttonLib, trapLib: TRAP.trapLib, action_lib: SWORD }))).toBe(null);
    });
});

describe('a field nobody named here', () => {
    it('refuses, beside the named parts', () => {
        expect(lossOf(open({ wind: [{ x: 4, y: 2, dir: 'E' }], ...BUTTON }))).toEqual({ parts: ['buttons'], unnamed: ['wind'], handRules: false });
        expect(lossOf(open({ wind: [] }))).toBe(null);
    });
    it('refuses inside a record too, and when a room redefines an obstacle the world already has', () => {
        const toll = open();
        toll.exits[0].toll = 3;
        expect(lossOf(toll).unnamed).toEqual(['exits']);
        expect(lossOf(open({ obstacles: [{ x: 4, y: 1, id: 'door_red', timer: 3 }] })).unnamed).toEqual(['obstacles']);
        const red = { door_red: { id: 'door_red', clear_set: [['another key']] } };
        expect(lossOf(open({ obstacles: [{ x: 4, y: 1, id: 'door_red' }], obstacleLib: red })).unnamed).toEqual(['obstacleLib']);
    });
});

describe('what is no part', () => {
    const SHARED = { shared_world: { key: 'k', regions: ['a'], rows: ['.......', SHARED_WORLD_ALPHABET[0].repeat(7), '.......', '.......'], entrances: { a: { x: 0, y: 1 } } } };
    it('`shared_world` alone does not refuse; with a lost part the room is refused for that part', () => {
        expect(lossOf(open(SHARED))).toBe(null);
        expect(lossOf(open({ ...SHARED, ...BUTTON }))).toEqual({ parts: ['buttons'], unnamed: [], handRules: false });
    });
    it('nor do the labels, the stamps of a finished file, or where an exit led in the original game', () => {
        const p = open({ level: 3, tile_size: 16, origin: { x: 0, y: 0 }, atlas_region: 'r', atlas_sub_region: 's', fogEnabled: true, manaEnabled: true, loopModeMana: true, longestShortestPath: 999 });
        p.exits[0].arrivalTile = { x: 2, y: 2 };
        p.exits[0].atlas_exit_id = 'x';
        expect(lossOf(p)).toBe(null);
    });
});

describe('hand rules', () => {
    const rules = [{ id: 'h', at: { x: 4, y: 1 }, opens_from: null, covers: [], rule: { rule: 'True_' } }];
    it('refuse a room that loses no part, and a room with both reasons still names the parts', () => {
        expect(lossOf(open({ hand_rules: rules }))).toEqual({ parts: [], unnamed: [], handRules: true });
        expect(lossOf(open({ hand_rules: rules, ...BUTTON }))).toEqual({ parts: ['buttons'], unnamed: [], handRules: true });
        for (const [name, f] of Object.entries(HAND_RULE_FIXTURES)) expect(lossOf(f.payload)?.handRules, name).toBe(true);
    });
});

/* ── the committed rooms ───────────────────────────────────────────────── */

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const COMMITTED = readdirSync(PRESETS, { recursive: true }).filter((f) => f.endsWith('_rules.json')).sort().flatMap((f) => {
    const text = readFileSync(`${PRESETS}${f}`, 'utf8');
    if (!text.includes('"maze"')) return [];
    return Object.values(JSON.parse(text).preset_sidecars ?? {}).flatMap((regions) => Object.entries(regions)
        .filter(([, s]) => s.substrate === 'maze' && s.playable_payload).map(([name, s]) => [`${f} ${name}`, s.playable_payload]));
});

describe('the committed rooms', () => {
    const MECHANISMS = ['blocks', 'buttons', 'traps', 'pulls', 'pulsers', 'entry_gates', 'tileKinds', 'things'];
    // a character on its own, and a tile that is only a look, are kept (⚖ the maintainer 2026-12-20)
    const kept = (k, r) => (k === 'things' && r.kind === 'character') || (k === 'tileKinds' && [undefined, 'blocked'].includes(r.pass));
    const holdsOne = (p) => MECHANISMS.some((k) => p[k]?.some((r) => !kept(k, r))) || p.obstacles.some((o) => p.obstacleLib?.[o.id]?.struck_by);

    it('exactly those that hold a mechanism are refused, each with a plain name for every part', () => {
        const bins = { refused: 0, placed: 0 };
        for (const [where, payload] of COMMITTED) {
            const loss = lossOf(payload);
            expect(loss !== null, where).toBe(holdsOne(payload));
            if (loss) expect([loss.unnamed, loss.parts.length > 0], where).toEqual([[], true]);
            bins[loss ? 'refused' : 'placed'] += 1;
        }
        expect(Math.min(bins.refused, bins.placed)).toBeGreaterThan(0);
    });

    it('a placed copy has no note of where its exits led, and the player arrives at the exit back', () => {
        const [, source] = COMMITTED.find(([, p]) => lossOf(p) === null && p.exits.length > 1
            && p.exits.some((e) => e.arrivalTile && e.atlas_exit_id && isFloor(MAZE.deserializeWorld(p), e.x, e.y)));
        const region = MAZE.instantiateLibraryEntryForSpecs({ entry_id: 'copy', payload: source }, { region_id: 'A', exitSides: ['W', 'E'], locationSpecs: [] });
        const [exit] = region.exits.values();
        exit.targetRegion = 'B';
        const A = JSON.parse(JSON.stringify(MAZE.serializeWorld(region.playable_payload, null)));
        for (const e of A.exits) expect(Object.keys(e)).not.toEqual(expect.arrayContaining([expect.stringMatching(/arrivalTile|atlas_exit_id/)]));
        const B = open();
        Object.assign(B.exits[0], { exitName: 'exit_0', targetRegion: 'A', side: 'E' });
        const arrive = (a) => {
            const rules = { preset_sidecars: { 1: Object.fromEntries([['A', a], ['B', B]].map(([name, playable_payload]) => [name, { substrate: 'maze', playable_payload }])) } };
            const warehouse = buildWarehouse(rules, '1', substrateRegistry);
            const from = arrivedFromFor(warehouse, { sourceRegion: 'A', targetRegion: 'B', exitName: exit.exit_id });
            return mazeSpawn(warehouse.get('B').world, from, 'B').spawnAt;
        };
        expect(arrive(A)).toEqual({ x: B.exits[0].x, y: B.exits[0].y });
        // control: with the note kept, the player would land on a tile of the original target
        const kept = structuredClone(A);
        kept.exits.find((e) => e.exit_id === exit.exit_id).arrivalTile = { x: 2, y: 2 };
        expect(arrive(kept)).toEqual({ x: 2, y: 2 });
    });
});

describe('the check itself', () => {
    const deps = { place: MAZE.deserializeWorld, write: MAZE.serializeWorld, read: MAZE.deserializeWorld };
    it('follows the loader it is given: with the engine\'s a special tile is lost, with the registry\'s it is kept', () => {
        const p = open({ tileKinds: [{ x: 4, y: 2, kind: 'pack:terrain/rug' }] });
        expect(mazePlacementLoss(p, { ...deps, place: tileGridDeserializer }).parts).toEqual(['special tiles']);
        expect(mazePlacementLoss(p, deps)).toBe(null);
    });
    it('follows the writer: what it starts to keep is no longer lost, what it stops keeping is', () => {
        const keeps = (world, rules) => ({ ...MAZE.serializeWorld(world, rules), buttons: BUTTON.buttons, buttonLib: BUTTON.buttonLib });
        expect(mazePlacementLoss(open(BUTTON), { ...deps, write: keeps })).toBe(null);
        const drops = (world, rules) => ({ ...MAZE.serializeWorld(world, rules), obstacles: [] });
        expect(mazePlacementLoss(open({ obstacles: [{ x: 4, y: 1, id: 'door_red' }] }), { ...deps, write: drops }).unnamed).toEqual(['obstacles']);
    });
    it('reads the file back: what is written but not loaded is lost', () => {
        const forgets = (p) => { const w = MAZE.deserializeWorld(p); w.hazards = []; return w; };
        const p = open({ hazards: [{ shape: 'line', length: 2, tiles: [{ x: 4, y: 2 }, { x: 5, y: 2 }], cycleLength: 2 }] });
        expect(mazePlacementLoss(p, deps)).toBe(null);
        expect(mazePlacementLoss(p, { ...deps, read: forgets }).unnamed).toEqual(['hazards']);
    });
    it('does not change the room', () => {
        const p = open({ ...BUTTON, ...TRAP });
        const before = structuredClone(p);
        lossOf(p);
        expect(p).toEqual(before);
    });
});
