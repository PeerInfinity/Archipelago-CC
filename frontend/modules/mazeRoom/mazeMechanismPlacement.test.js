/**
 * ⛓⛓ F5 lab-maze-mechanisms — **A ROOM THE BUTTON, DOOR, LOCK, TRAP, PULSER AND SINK TOOLS MADE IS NOT PLACED IN A GENERATED WORLD TODAY**, by any of the
 * three routes (spiral, sphere growth, the APWorld Editor), and the sentence names what it would lose.
 *
 * ⛔ WHOEVER MAKES THE FINISHED FILE KEEP ONE OF THESE PARTS (the world serializer's field list) owes the export's own check,
 * `exportVerdictsOf`, at placement FIRST. Today these rooms are refused only BECAUSE the finished file drops the part; once it does
 * not, a room whose rules are looser than its play (a trap or pulser waiting for a lock an item opens) would be placed.
 */
import { describe, expect, it } from 'vitest';

import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { prepareRunFromState, runPresetHeadless } from '../procgenPipeline/presetRun.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { substrateRegistryEntry as MAZE } from './mazeRoomLibrary.js';
import { HAZARD_OPS } from './mazeHazardFeatures.js';
import { MECHANISM_OPS } from './mazeMechanisms.js';
import { captureSerialize, namesOnlyExtraction } from './mazeLabCapture.js';

/** A room with a door on every side, changed by the editor's own ops and written by the lab's own capture. */
function roomOf(ops) {
    const p = room(['###X###', '#.....#', '#.....#', 'X..P..X', '#.....#', '#.....#', '###X###'], {});
    const side = { '3,0': 'N', '0,3': 'W', '6,3': 'E', '3,6': 'S' };
    for (const e of p.exits) e.side = side[`${e.x},${e.y}`];
    const w = deserializeMazeWorld(p);
    for (const op of ops) { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); }
    return JSON.parse(JSON.stringify(captureSerialize(w, namesOnlyExtraction(w, { regionId: 'r' }))));
}
const libraryOf = (payload) => {
    const res = parseRegionLibrary(JSON.stringify(oneRoomLibrary('tools', payload)), { restamp: true });
    expect(res.ok, JSON.stringify(res.errors)).toBe(true);
    return res.library;
};
const button = (latch) => ({ op: 'setMechButton', x: 1, y: 1, latch, signal: null });
const door = (signal) => ({ op: 'setSignalDoor', x: 2, y: 3, signal });
const lock = { op: 'setSidedLock', x: 4, y: 3, side: 'W', item: 'key_red' };

const trap = { op: 'setArrowTrap', x: 5, y: 0, id: null, signal: 'button_1_held', fires: 'while_active', lane: ['5,1'] };
const pulser = { op: 'setPulser', x: 6, y: 5, signal: 'button_1_held', reach: ['5,5'] };
const TOGGLES = [{ op: 'toggleLane', x: 5, y: 2, of: '5,0' }, { op: 'toggleReach', x: 5, y: 4, of: '6,5' }];

/** Each tool's room, and the parts it would lose. */
const listed = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const MADE = {
    'a held button': [[button(false)], ['buttons']],
    'a button that stays down': [[button(true)], ['buttons']],
    'a button and the door it opens': [[button(false), door('button_1_held')], ['buttons']],
    'a one-sided lock': [[lock], ['one-sided locks']],
    'a lock and the door it opens': [[lock, door('lock_1_open')], ['one-sided locks']],
    'an arrow trap and its button': [[button(false), trap], ['arrow traps', 'buttons']],
    'a pulser and its button': [[button(false), pulser], ['buttons', 'pulsers']],
    // ⛓ the trap or pulser alone, its button erased again: nothing else of the room would be refused
    'an arrow trap whose button is erased': [[button(false), trap, { op: 'clearEntity', x: 1, y: 1 }], ['arrow traps']],
    'a pulser whose button is erased': [[button(false), pulser, { op: 'clearEntity', x: 1, y: 1 }], ['pulsers']],
    'both, their tiles changed one by one': [[button(false), trap, pulser, ...TOGGLES], ['arrow traps', 'buttons', 'pulsers']],
    'a place where blocks sink': [[{ op: 'toggleSink', x: 2, y: 3 }], ['places where blocks sink']],
    'a block and a place where it sinks': [[{ op: 'setBlock', x: 4, y: 3 }, { op: 'toggleSink', x: 2, y: 3 }], ['places where blocks sink', 'pushable blocks']],
    'all three': [[button(true), lock, door('button_1_held')], ['buttons', 'one-sided locks']],
    // ⛓ F6 lab-maze-pull-tool — a trap that pulls you in, and one whose tiles were changed one by one
    'a trap that pulls you in': [[{ op: 'setPull', x: 2, y: 2, item: 'Dark Suit' }], ['traps that pull you in']],
    'a trap that pulls you in, its tiles changed': [[{ op: 'setPull', x: 2, y: 2, item: 'Dark Suit' }, { op: 'togglePull', x: 1, y: 1, of: '2,2' },
        { op: 'togglePull', x: 4, y: 4, of: '2,2' }], ['traps that pull you in']],
};
const SPECS = { region_id: 'r', exitSides: ['W', 'E'], locationSpecs: [] };

let doc = null;
async function world() {
    doc ??= (await runPresetHeadless(await prepareRunFromState({
        mode: 'sphereGrowth', params: { seed: 1, regionWidth: 7, regionHeight: 7, sphereCount: 2, fillerCount: 0, maxItemsPerRegion: 1, startSubstrate: 'maze' },
        substrateMode: 'quotas', substrateQuotas: { maze: 3 }, substrateMix: {}, scenario: { items: { key_red: 1, key_blue: 1, victory: 1 }, obstacles: {} },
    }, { io: nodePackIo(), resolvedLibraries: [] }))).rulesJson;
    return doc;
}
const replaceIn = (d, region, library) => applyRulesDocOp(d, {
    op: 'regenerate-region-sidecar', player: '1', region, substrate: 'maze',
    source: { kind: 'library', library_id: library.library_id, entry_id: library.entries[0].entry_id, entry: library.entries[0] },
});

describe('every room the tools make is refused, in plain words', () => {
    it('the rooms below are made with every tool', () => {
        const used = new Set(Object.values(MADE).flatMap(([ops]) => ops.map((o) => o.op)).filter((op) => op !== 'clearEntity'));
        expect([...used].sort()).toEqual([...MECHANISM_OPS, ...HAZARD_OPS, 'setBlock'].sort());
    });

    it.each(Object.keys(MADE))('%s', async (name) => {
        const [ops, parts] = MADE[name];
        const library = libraryOf(roomOf(ops));
        const [entry] = library.entries;
        const loss = MAZE.libraryEntryLoss(entry);
        expect(loss.unnamed).toEqual([]);
        expect([...new Set(loss.parts)].sort()).toEqual(parts);
        for (const place of [() => MAZE.instantiateLibraryEntry(entry, { region_id: 'r' }), () => MAZE.instantiateLibraryEntryForSpecs(entry, SPECS)]) {
            expect(place).toThrow(`would lose its ${listed(loss.parts)}.`);
        }
        const d = await world();
        for (const region of Object.keys(d.preset_sidecars['1'])) {
            const res = replaceIn(d, region, library);
            expect(res.ok).toBe(false);
            expect(res.error).toContain(`would lose its ${listed(loss.parts)}.`);
        }
    });
});

describe('a room with only a Door left', () => {
    const only = () => libraryOf(roomOf([button(false), door('button_1_held'), { op: 'clearEntity', x: 1, y: 1 }]));

    it('loses nothing, so it is placed; the door asks for its signal\'s name in the rule and in play alike', () => {
        const [entry] = only().entries;
        expect(MAZE.libraryEntryLoss(entry)).toBeNull();
        for (const g of [MAZE.instantiateLibraryEntry(entry, { region_id: 'r' }), MAZE.instantiateLibraryEntryForSpecs(entry, SPECS)]) {
            const w = g.playable_payload;
            expect(w.obstacles.get('2,3')).toBe('door_1');
            const rules = compileRegion(g.extracted_rules, { obstacleLib: { ...w.obstacleLib, ...g.obstacle_defs } });
            // ⛓ also in a world that HAS an item of that name: the rule must never promise more than play gives
            for (const inv of [[], ['button_1_held'], ['key_red']]) {
                const { cells } = truthCells(w, new Set(inv));
                for (const e of rules.exits) {
                    const at = w.exits.get(e.exit_id ?? e.id);
                    expect(at, JSON.stringify(e)).toBeDefined();
                    expect(!!evaluateRuleAgainstInventory(e.rule ?? e.access_rule, new Set(inv)) && !cells.has(`${at.x},${at.y}`), `${e.exit_id ?? e.id} with ${inv}`).toBe(false);
                }
            }
        }
    });
});
