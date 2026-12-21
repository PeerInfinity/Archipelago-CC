/**
 * A library room that would lose parts in a finished world is not used, and the message says what it would lose
 * (⚖ the maintainer 2026-12-19): in both growth modes that take library rooms, and in the APWorld Editor, also when a
 * recorded operation is played again.
 */
import { describe, expect, it } from 'vitest';

import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { rulesEditAdapter } from '../apworldEditor/rulesEditAdapter.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { foldEdits } from '../procgenCore/editCore.js';
import { room } from '../mazeRoom/mazeDerivationStatus.fixture.js';
import { applyEditOp } from '../mazeRoom/mazeRoomEditor.js';
import { deserializeMazeWorld, serializeMazeEntities } from '../mazeRoom/mazeRoomEngine.js';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { LOSS_PLACES, libraryEntryLossSentence, noRoomSuitsSentence } from './libraryEntryLoss.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';

const BUTTONS = { buttons: [{ x: 2, y: 5, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'T' } } };
const TRAPS = { traps: [{ x: 4, y: 0, id: 't', lane: [{ x: 4, y: 5 }] }], trapLib: { t: { kind: 'arrow_trap', active: 'T', fires: 'unless_active' } } };
/** What the lab's own tool writes for a place where blocks sink, at (5,3). */
const SINK = (() => {
    const w = deserializeMazeWorld(room(['#######', '#.....#', '#.....#', '#P....#', '#.....#', '#######']));
    expect(applyEditOp(w, { op: 'toggleSink', x: 5, y: 3 }).ok).toBe(true);
    return { block_sinks: serializeMazeEntities(w).block_sinks };
})();
/** ⛓ lab-maze-pull-tool — what the lab's own tool writes for a trap that pulls you in at (4,2), with its record. */
const PULL = (() => {
    const w = deserializeMazeWorld(room(['#######', '#.....#', '#.....#', '#P....#', '#.....#', '#######']));
    expect(applyEditOp(w, { op: 'setPull', x: 4, y: 2, item: 'Dark Suit' }).ok).toBe(true);
    const { pulls, obstacleLib } = serializeMazeEntities(w);
    return { pulls, obstacleLib: { pull_1: obstacleLib?.pull_1 ?? w.obstacleLib.pull_1 } };
})();
const PILLAR = { wall: true };
const LIES = { hand_rules: [{ id: 'h', at: { x: 5, y: 3 }, opens_from: null, covers: [], rule: { rule: 'True_' } }] };

/** An open room with a door on every side and two places for items, plus `extra`. */
function payload(extra = {}) {
    // a room that isn't plain has a wall more, by which it is found again in a world
    const { wall = Object.keys(extra).length > 0, ...fields } = extra;
    const p = room(['###X###', '#.....#', '#.L.L.#', 'X..P..X', '#.....#', `${wall ? '##' : '#.'}....#`, '###X###'], {}, fields);
    const side = { '3,0': 'N', '0,3': 'W', '6,3': 'E', '3,6': 'S' };
    for (const e of p.exits) e.side = side[`${e.x},${e.y}`];
    return p;
}

/** A pack of `rooms` (`{name: extra fields}`). */
function pack(rooms) {
    const docs = Object.entries(rooms).map(([name, extra]) => [name, oneRoomLibrary('my_rooms', payload(extra))]);
    const doc = docs[0][1];
    doc.name = 'My rooms';
    doc.entries = docs.map(([name, d], i) => ({ ...d.entries[0], entry_id: `room_${i}`, name }));
    return parseRegionLibrary(JSON.stringify(doc), { restamp: true }).library;
}

const grow = async (mode, library, { count = 3, maze = 3, seed = 1 } = {}) => {
    const items = { key_red: 1, key_blue: 1, victory: 1 };
    const state = {
        mode, params: { seed, regionWidth: 7, regionHeight: 7, sphereCount: 2, fillerCount: 0, maxItemsPerRegion: 1, startSubstrate: 'maze' }, substrateMode: 'quotas',
        substrateQuotas: maze ? { maze } : {}, substrateMix: {}, scenario: { items, obstacles: {} },
    };
    const { rulesJson } = await runPresetHeadless(await prepareRunFromState(state, { io: nodePackIo(), resolvedLibraries: [{ library, count, source: 'adhoc' }] }));
    return rulesJson;
};

/** The pack's rooms in a world, by their inside: the plain room is open, the other has its one wall. */
function fromPack(world) {
    const inside = (p) => [1, 2, 3, 4, 5].map((y) => [...p.tiles].slice(y * 7 + 1, y * 7 + 6).join('')).join('|');
    const all = Object.values(world.preset_sidecars['1']).map((s) => inside(s.playable_payload));
    const count = (extra) => all.filter((r) => r === inside(payload(extra))).length;
    return { plain: count({}), withButtons: count(PILLAR) };
}

const LOST = `"Two buttons" can't be used in a generated world: it would lose its buttons and arrow traps.`;

describe.each(['sphereGrowth', 'shuffledSpiral'])('%s', (mode) => {
    it('stops with what the rooms would lose, and what to do', async () => {
        const said = await grow(mode, pack({ 'Two buttons': { ...BUTTONS, ...TRAPS } })).then(() => null, (e) => e.message);
        expect(said).toMatch(/^No room in "My rooms" suits region_\d+_\d+\. /);
        expect(said.replace(/region_\d+_\d+/, 'region_2_3')).toBe(`No room in "My rooms" suits region_2_3. ${LOST} `
            + 'Try another seed, add generated rooms, or tick another pack.');
    });

    it('a room with a place where blocks sink, made with the lab\'s tool, is refused by name', async () => {
        expect(SINK.block_sinks).toEqual([{ x: 5, y: 3 }]);
        await expect(grow(mode, pack({ 'A sink': SINK }))).rejects
            .toThrow(`"A sink" can't be used in a generated world: it would lose its places where blocks sink.`);
    });

    it('a room with a trap that pulls you in, made with the lab\'s tool, is refused by name', async () => {
        expect([PULL.pulls.length, PULL.obstacleLib.pull_1.kind]).toEqual([1, 'pull']);
        await expect(grow(mode, pack({ 'A trap': PULL }))).rejects
            .toThrow(`"A trap" can't be used in a generated world: it would lose its traps that pull you in.`);
    });

    it('a room with hand rules has a sentence of its own', async () => {
        await expect(grow(mode, pack({ 'Two buttons': LIES }))).rejects
            .toThrow(`"Two buttons" can't be used in a generated world: its hand rules wouldn't be used there.`);
    });

    it('a room that loses nothing is used instead, every time', async () => {
        const world = await grow(mode, pack({ 'Two buttons': BUTTONS, Plain: {} }));
        const { plain, withButtons } = fromPack(world);
        expect(withButtons).toBe(0);
        expect(plain).toBeGreaterThan(1);
        // control: without the buttons both rooms take turns
        const control = await grow(mode, pack({ 'No buttons': PILLAR, Plain: {} }));
        expect(fromPack(control).plain).toBe(plain - fromPack(control).withButtons);
        expect(fromPack(control).withButtons).toBeGreaterThan(0);
    });

    it('a pack that loses nothing and still has no room that suits stops too', async () => {
        const nub = pack({ Nub: {} });
        for (const e of nub.entries) e.exit_sides = [];
        await expect(grow(mode, nub)).rejects.toThrow(mode === 'shuffledSpiral'
            ? /no entry fits slot sides/
            : /^No room in "My rooms" suits region_\d+_\d+\. It needs .*\. "Nub": it has too few openings\. Try another seed/);
    });
});

describe('the placement hooks', () => {
    it('refuse too, whoever calls them', () => {
        const entry = pack({ 'Two buttons': { ...BUTTONS, ...TRAPS } }).entries[0];
        expect(() => MAZE.instantiateLibraryEntry(entry, { region_id: 'r' })).toThrow(LOST);
        expect(() => MAZE.instantiateLibraryEntryForSpecs(entry, { region_id: 'r', exitSides: ['W', 'E'], locationSpecs: [] })).toThrow(LOST);
        const plain = pack({ Plain: {} }).entries[0];
        expect(() => MAZE.instantiateLibraryEntry(plain, { region_id: 'r' })).not.toThrow();
        expect(() => MAZE.instantiateLibraryEntryForSpecs(plain, { region_id: 'r', exitSides: ['W', 'E'], locationSpecs: [] })).not.toThrow();
    });
});

describe('the APWorld Editor', () => {
    const world = () => grow('sphereGrowth', pack({ Plain: {} }));
    const replace = (region, library) => ({
        op: 'regenerate-region-sidecar', player: '1', region, substrate: 'maze',
        source: { kind: 'library', library_id: library.library_id, entry_id: library.entries[0].entry_id, entry: library.entries[0] },
    });

    it.each([
        ['parts', { ...BUTTONS, ...TRAPS }, `"Two buttons" can't be used here: it would lose its buttons and arrow traps.`],
        ['hand rules', LIES, `"Two buttons" can't be used here: its hand rules wouldn't be used.`],
        ['both', { ...LIES, ...BUTTONS }, `"Two buttons" can't be used here: it would lose its buttons.`],
    ])('refuses a room that would lose %s, before anything else about the region', async (_, extra, said) => {
        const doc = await world();
        for (const region of Object.keys(doc.preset_sidecars['1'])) {
            const res = applyRulesDocOp(doc, replace(region, pack({ 'Two buttons': extra })));
            expect([res.ok, res.error]).toEqual([false, said]);
        }
        const landed = Object.keys(doc.preset_sidecars['1']).map((r) => applyRulesDocOp(doc, replace(r, pack({ Plain: {} }))));
        expect(landed.some((r) => r.ok)).toBe(true);
    });

    it('refuses a recorded operation played again in the same words', async () => {
        const doc = await world();
        const region = Object.keys(doc.preset_sidecars['1']).find((r) => applyRulesDocOp(doc, replace(r, pack({ Plain: {} }))).ok);
        const play = (library) => {
            try { return JSON.stringify(foldEdits(rulesEditAdapter, doc, [replace(region, library)])); } catch (e) { return e.message; }
        };
        expect(play(pack({ 'Two buttons': BUTTONS }))).toContain(`can't be used here: it would lose its buttons.`);
        expect(play(pack({ Plain: {} }))).not.toContain("can't be used here");
    });
});

describe('the words', () => {
    const entry = { entry_id: 'e1', name: 'Two buttons' };
    const loss = (over) => ({ parts: [], unnamed: [], handRules: false, ...over });
    it('lists with commas and one "and"; a part without a name is quoted; a room without a name goes by its id', () => {
        const say = (over, e = entry) => libraryEntryLossSentence(e, loss(over), LOSS_PLACES.editor);
        expect(say({ parts: ['buttons'] })).toBe(`"Two buttons" can't be used here: it would lose its buttons.`);
        expect(say({ parts: ['a', 'b', 'c'] })).toBe(`"Two buttons" can't be used here: it would lose its a, b and c.`);
        expect(say({ unnamed: ['foo_bar'] }, { entry_id: 'e1' })).toBe(`"e1" can't be used here: it would lose a part this version has no name for ("foo_bar").`);
        expect(say({ parts: ['buttons'], unnamed: ['foo_bar'] })).toContain('its buttons and a part this version has no name for ("foo_bar").');
    });
    it('names three rooms and counts the rest', () => {
        const rooms = (n) => noRoomSuitsSentence(['My rooms'], 'region_2_3', Array.from({ length: n }, (_, i) => `Room ${i}.`));
        expect(rooms(3)).toBe('No room in "My rooms" suits region_2_3. Room 0. Room 1. Room 2. Try another seed, add generated rooms, or tick another pack.');
        expect(rooms(4)).toContain(`Room 2. 1 more room can't be used for a similar reason. Try`);
        expect(rooms(8)).toContain(`Room 2. 5 more rooms can't be used for similar reasons. Try`);
    });
    it('names every pack tried, and what the place needs when that is why', () => {
        const say = (packs, need) => noRoomSuitsSentence(packs, 'region_2_1', ['R.'], need).replace(/ R\. .*/, '');
        expect(say(['A'])).toBe('No room in "A" suits region_2_1.');
        expect(say(['A', 'B'], { places: 1, ways: 1 })).toBe('No room in "A" or "B" suits region_2_1. It needs 1 item place and 1 way on.');
        expect(say(['A', 'B', 'C'], { places: 2, ways: 3 })).toBe('No room in "A", "B" or "C" suits region_2_1. It needs 2 item places and 3 ways on.');
        expect(say(['A'], { places: 2, ways: 0 })).toBe('No room in "A" suits region_2_1. It needs 2 item places.');
        expect(say(['A'], { places: 0, ways: 0 })).toBe('No room in "A" suits region_2_1.');
    });
});
