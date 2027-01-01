/**
 * The list of blocks that GameState keeps of the Loops queue: when it is built anew from the path, and the block of the loop's start,
 * which a queue that begins in another room gets once the player clicks in it.
 */
import { describe, expect, it } from 'vitest';
import { NO_LEVELS } from '../loops/levelBlocks.js';
import { stepIdOf } from './pathEntry.js';
import { QueueBlocks } from './queueBlocks.js';
import { GameState } from './state.js';

const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}` });
const act = (region) => ({ type: 'customAction', actionName: 'act', params: {}, sourceRegion: region });
const out = (from, to) => ({ sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}` });

function make(path, { loop = true } = {}) {
    const rule = { begins: 'Menu', levels: NO_LEVELS };
    const gs = new GameState({ publish: () => {}, subscribe: () => () => {} });
    gs.setQueueStartRule({ start: () => rule.begins, levels: () => rule.levels });
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.isLoopModeActive = loop;
    gs.setPath(path);
    const blocks = () => gs.queueBlocks().visits.map((v) => v.key);
    const words = () => gs.getPath().map((e) => (e.type === 'regionMove' ? e.exitUsed : `act ${e.sourceRegion}`));
    return { gs, rule, blocks, words };
}

describe('the list is built anew', () => {
    it('when the path was written another way, as long as before', () => {
        const { gs, blocks } = make([move('Menu', 'A'), act('A')]);
        expect(blocks()).toEqual(['Menu#1', 'A#1']);
        gs.path = [move('Menu', 'B'), act('B')];
        expect(blocks()).toEqual(['Menu#1', 'B#1']);
        expect(gs.placeOfBlock('A', 1)).toBeNull();
    });

    it('with other levels', () => {
        const { rule, blocks } = make([move('Menu', 'L.a'), act('L.a')]);
        expect(blocks()).toEqual(['Menu#1', 'L.a#1']);
        rule.levels = { ...NO_LEVELS, groups: new Map([['L', ['L.a', 'L.b']]]), keyOf: (region) => region.split('.')[0] };
        expect(blocks()).toEqual(['Menu#1', 'L#1']);
    });

    it('with another loop start', () => {
        const { gs, rule } = make([act('A')]);
        expect(gs.setWayOut('S', 1, out('S', 'A'))).toBe(false);
        rule.begins = 'S';
        expect(gs.setWayOut('S', 1, out('S', 'A'))).toBe(true);
    });
});

it('outside Loop mode the path is the way walked: no click edits it', () => {
    const { gs, words } = make([move('Menu', 'A')], { loop: false });
    expect(gs.setWayOut('A', 1, out('A', 'B'))).toBe(false);
    expect(words()).toEqual(['Menu>A']);
});

describe('a queue that begins in another room than the loop', () => {
    it('a click in the block of the loop\'s start puts that block in front, and it leads to the room the queue began in', () => {
        const { gs, blocks, words } = make([act('A')]);
        expect(gs.setWayOut('Menu', 1, out('Menu', 'A'))).toBe(true);
        expect([words(), blocks()]).toEqual([['Menu>A', 'act A'], ['Menu#1', 'A#1']]);
    });

    it('that block is the first of its room, also when one of the room was there and went', () => {
        const entries = [act('A'), move('A', 'Menu'), move('Menu', 'B')], list = QueueBlocks.of(entries, 'Menu');
        for (const name of ['Menu>B', 'A>Menu']) list.remove(stepIdOf(list.path().find((e) => e.exitUsed === name)));
        expect(list.blocks.some((b) => b.region === 'Menu')).toBe(false);
        expect(list.beginAtStart().number).toBe(1);
        expect(list.blocks[0]).toMatchObject({ region: 'Menu', number: 1 });
    });
});
