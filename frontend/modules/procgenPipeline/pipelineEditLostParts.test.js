/**
 * A part that the finished world's file would lose (⚖ the maintainer 2026-12-19): the maze lab keeps the room open when it
 * was added in the pipeline's Edit, Compile stops, and "Save to library" refuses. The app's own functions on a grown world.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { mazeEditAdapter } from '../mazeRoom/mazeEditAdapter.js';
import { HAND_RULES_FIELD } from '../mazeRoom/mazeHandRule.js';
import { applyEditOp } from '../mazeRoom/mazeRoomEditor.js';
import { createMazeSetAdapter, createSetSession, setRecord } from '../mazeRoom/mazeSetAdapter.js';
import { mazeSetBindings } from '../mazeRoom/mazeSetLab.js';
import { deserializeMazeWorldWithKinds, occupiedWorldCells } from '../mazeRoom/mazeTileKinds.js';
import { mazeRegionLoss } from '../mazeRoom/mazeWorldLoss.js';
import '../mazeRoom/mazeRoomLibrary.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { openPipelineRoom, regionFromPipelineSave } from './pipelineRoomEdit.js';
import { SHIPPED_PRESETS } from './presetDefs.js';
import { prepareRunFromState } from './presetRun.js';
import { regionLossRefusal } from './procgenPipelineEngine.js';
import { newEnvelope, runStep, runToStep } from './sphereSteps.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
/** What each tool places at two free floor cells (a pulser: on a wall), and its name in the sentence. */
const KINDS = {
    'a button': [([x, y]) => [{ op: 'setMechButton', x, y, latch: false, signal: null }], 'buttons'],
    'a block': [([x, y]) => [{ op: 'setBlock', x, y }], 'pushable blocks'],
    'a breakable pole': [([x, y]) => [{ op: 'setStruck', x, y, feature: 'pole', action: 'strike_1', item: 'Sword', key: null }], 'breakable obstacles'],
    'a one-way step': [([x, y]) => [{ op: 'setEntryGate', x, y, dir: 'W', gate: null }], 'one-way steps'],
    'a button and a block': [([x, y], [x2, y2]) => [
        { op: 'setMechButton', x, y, latch: false, signal: null }, { op: 'setBlock', x: x2, y: y2 }], 'pushable blocks and buttons'],
    'a button and an arrow trap': [([x, y], [x2, y2]) => [
        { op: 'setMechButton', x, y, id: 'button_1', latch: false, signal: 'sent' },
        { op: 'setArrowTrap', x: x2, y: y2, id: null, signal: 'sent', fires: 'while_active', lane: [`${x2},${y2}`] }], 'buttons and arrow traps'],
    'a button and a pulser': [([x, y], [x2, y2], [wx, wy]) => [
        { op: 'setMechButton', x, y, id: 'button_1', latch: false, signal: 'sent' },
        { op: 'setPulser', x: wx, y: wy, signal: 'sent', reach: [`${x2},${y2}`] }], 'buttons and pulsers'],
    'a place where blocks sink': [([x, y]) => [{ op: 'toggleSink', x, y }], 'places where blocks sink'],
    'a block and a place where it sinks': [([x, y], [x2, y2]) => [
        { op: 'setBlock', x, y }, { op: 'toggleSink', x: x2, y: y2 }], 'pushable blocks and places where blocks sink'],
    // ⛓ lab-maze-pull-tool — the tool's own trap, its first tiles derived as the click derives them
    'a trap that pulls you in': [([x, y]) => [{ op: 'setPull', x, y, item: 'Dark Suit' }], 'traps that pull you in'],
};

let compiled;
let grown;
beforeAll(async () => {
    const preset = SHIPPED_PRESETS.find((p) => p.id === 'shipped:maze-sphere-demo');
    const { run } = await prepareRunFromState(preset.state, { io: nodePackIo() });
    grown = () => runToStep(newEnvelope(run.config), 'compile');
    compiled = JSON.stringify((await grown()).compile.rulesJson);
});

const mazeRegions = (env) => [...env.grow.grid.allRegions()].filter((r) => r.substrate === 'maze');
function freeCells(world) {
    const used = occupiedWorldCells(world);
    const out = [];
    for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) {
        if (world.tiles[y * world.width + x] === 0 && !used.has(`${x},${y}`)) out.push([x, y]);
    }
    return out;
}
const wallCell = (world) => { const i = world.tiles.indexOf(1); return [i % world.width, Math.floor(i / world.width)]; };
const applyAll = (apply, ops) => { for (const op of ops) { const r = apply(op); expect(r.ok, r.description).toBe(true); } };

/** The lab, as its page wires it: the room that the pipeline handed over, open in a set. */
async function openInLab(region, { ownList = false } = {}) {
    const opened = await openPipelineRoom(region);
    expect(opened.ok, opened.why).toBe(true);
    const { record, destination } = opened.session;
    const set = createSetSession(createMazeSetAdapter(), setRecord(clone(record)));
    const room = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
    const asSent = destination && !ownList ? { destination, payload: clone(record.entries[0].payload) } : null;
    const { adapterFns } = mazeSetBindings({ openedForWorld: () => asSent });
    const close = () => {
        try { adapterFns.closeRoomSession(set, room, 0); return null; } catch (e) { return adapterFns.closeRefusalText(e, set, room, 0); }
    };
    return { opened, set, room, close };
}
const notClosed = (id, why) => `Room 0 ("${id}") was not closed, and your edits are still open. It can't be used in a generated world: ${why}.`;
/** Puts the part into the live room, as a file edited in the APWorld Editor brings it. */
function withPart(env, region, ops) {
    const payload = region.playable_payload;
    applyAll((op) => applyEditOp(payload, op), ops);
    env.compile = null;
    return region;
}
const compileAgain = async (env) => { env.compile = null; await runStep('compile', env); return JSON.stringify(env.compile.rulesJson); };

describe('the lab, opened by the pipeline\'s Edit', () => {
    it.each(Object.entries(KINDS))('%s: the room stays open with its edit; undone, it closes and the world is as before', async (_, [make, name]) => {
        const env = await grown();
        const region = mazeRegions(env).find((r) => freeCells(r.playable_payload).length > 3);
        const lab = await openInLab(region);
        const before = JSON.stringify(lab.set.record());
        const cells = freeCells(lab.room.record());
        const ops = make(cells[1], cells[3], wallCell(lab.room.record()));
        applyAll((op) => lab.room.apply(op), ops);
        expect(lab.close()).toBe(notClosed(region.region_id, `it would lose its ${name}`));
        expect(JSON.stringify(lab.set.record())).toBe(before);
        expect(lab.close()).not.toBe(null); // still open, still refused

        for (let i = 0; i < ops.length; i++) lab.room.undo();
        expect(lab.close()).toBe(null);
        const out = await regionFromPipelineSave(lab.opened, clone(lab.set.record()));
        env.grow.grid.replaceRegion(region.cell, out.region);
        expect(await compileAgain(env)).toBe(compiled);
    });

    it('the same room with the same edit closes when the lab opened it from its own list', async () => {
        const region = mazeRegions(await grown()).find((r) => freeCells(r.playable_payload).length > 3);
        const lab = await openInLab(region, { ownList: true });
        applyAll((op) => lab.room.apply(op), KINDS['a button'][0](freeCells(lab.room.record())[1]));
        expect(lab.close()).toBe(null);
        expect(lab.set.record().library.entries[0].payload.buttons).toHaveLength(1);
    });

    it('a hand rule, which the tool writes into the set while the room is open, keeps it open too', async () => {
        const region = mazeRegions(await grown())[0];
        const lab = await openInLab(region);
        const { payload } = lab.set.record().library.entries[0];
        const [x, y] = freeCells(lab.room.record())[0];
        const handRules = [{ id: 'h', at: { x, y }, opens_from: null, covers: [], rule: { rule: 'True_' } }];
        expect(lab.set.apply({ op: 'replace-room', room: 0, payload: { ...clone(payload), [HAND_RULES_FIELD]: handRules } }).ok).toBe(true);
        expect(lab.close()).toBe(notClosed(region.region_id, "its hand rules wouldn't be used there"));
        expect(lab.set.apply({ op: 'replace-room', room: 0, payload: clone(payload) }).ok).toBe(true);
        expect(lab.close()).toBe(null);
    });

    it('a part that the room came with does not count; one added beside it does', async () => {
        const region = mazeRegions(await grown()).find((r) => freeCells(r.playable_payload).length > 3);
        const opened = await openPipelineRoom(region);
        const came = deserializeMazeWorldWithKinds(opened.session.record.entries[0].payload);
        const cells = freeCells(came);
        applyAll((op) => applyEditOp(came, op), KINDS['a button'][0](cells[1]));
        const { adapterFns } = mazeSetBindings({ openedForWorld: () => ({ destination: 'pipeline', payload: asSent }) });
        const library = clone(opened.session.record);
        const first = createSetSession(createMazeSetAdapter(), setRecord(library));
        mazeSetBindings().adapterFns.closeRoomSession(first, createEditSession(mazeEditAdapter, came), 0);
        const asSent = clone(first.record().library.entries[0].payload);
        expect(asSent.buttons).toHaveLength(1);

        const room = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(asSent));
        adapterFns.closeRoomSession(first, room, 0);
        applyAll((op) => room.apply(op), KINDS['a block'][0](cells[3]));
        let error = null;
        try { adapterFns.closeRoomSession(first, room, 0); } catch (e) { error = e; }
        expect(error?.loss.parts).toEqual(['pushable blocks']);
    });

    it('a room added to the set beside the opened one does not go into the world, so it closes', async () => {
        const region = mazeRegions(await grown()).find((r) => freeCells(r.playable_payload).length > 3);
        const opened = await openPipelineRoom(region);
        const library = clone(opened.session.record);
        library.entries.push({ ...clone(library.entries[0]), entry_id: 'second' });
        const set = createSetSession(createMazeSetAdapter(), setRecord(library));
        const room = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(library.entries[1].payload));
        applyAll((op) => room.apply(op), KINDS['a button'][0](freeCells(room.record())[1]));
        mazeSetBindings({ openedForWorld: () => ({ destination: 'pipeline', payload: clone(library.entries[0].payload) }) }).adapterFns.closeRoomSession(set, room, 1);
        expect(set.record().library.entries[1].payload.buttons).toHaveLength(1);
    });
});

describe('Compile and "Save to library"', () => {
    const sentence = (id, name) => `"${id}" can't be used in a generated world: it would lose its ${name}.`;

    it.each(Object.entries(KINDS))('%s: refused by name', async (_, [make, name]) => {
        const env = await grown();
        const region = mazeRegions(env).find((r) => freeCells(r.playable_payload).length > 3);
        const cells = freeCells(region.playable_payload);
        withPart(env, region, make(cells[1], cells[3], wallCell(region.playable_payload)));
        expect(regionLossRefusal([region])).toBe(sentence(region.region_id, name));
        await expect(runStep('compile', env)).rejects.toThrow(sentence(region.region_id, name));
        expect(env.compile).toBe(null);
    });

    it('three rooms are named, then the rest are counted', async () => {
        const env = await grown();
        const rooms = mazeRegions(env).filter((r) => freeCells(r.playable_payload).length > 1);
        expect(rooms.length).toBeGreaterThan(4);
        const says = [];
        for (const [i, region] of rooms.slice(0, 5).entries()) {
            withPart(env, region, KINDS['a button'][0](freeCells(region.playable_payload)[0]));
            if (i < 3) says.push(sentence(region.region_id, 'buttons'));
            const more = ['', "1 more room can't be used for a similar reason.", "2 more rooms can't be used for similar reasons."][Math.max(0, i - 2)];
            expect(regionLossRefusal(env.grow.grid.allRegions())).toBe([...says, ...(more ? [more] : [])].join(' '));
        }
    });

    it('a region that is no live maze world is refused by name, never taken as whole', async () => {
        const region = mazeRegions(await grown())[0];
        const read = { ...region, exits: undefined, playable_payload: { ...region.playable_payload, exits: [] } };
        expect(() => regionLossRefusal([read])).toThrow(`region "${region.region_id}" is no maze region of a live world`);
    });

    it('a grown world loses nothing, and asking changes no room', async () => {
        const env = await grown();
        expect(regionLossRefusal(env.grow.grid.allRegions())).toBe(null);
        expect(mazeRegions(env).map(mazeRegionLoss).every((l) => l === null)).toBe(true);
        expect(await compileAgain(env)).toBe(compiled);
    });
});
