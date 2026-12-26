/**
 * The Bot leaves a Noiz2sa region once. A region load ends the visit before it, which can train the bot (new tracks); a walk
 * sent again then reaches the page while it still stands in the old, cleared region, and the page leaves by the exit again.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({ solver: null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));
const { initialize, getTrainerService } = await import('./index.js');
const { NOIZ2SA_LOAD_REGION_EVENT, NOIZ2SA_PLAYBACK_CONTROL_EVENT, substrateRegistryEntry } = await import('./noiz2saSubstrateLibrary.js');

let sent, bus;
beforeEach(() => {
    sent = [];
    const subs = new Map();
    bus = {
        subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
        publish: (n, d) => { if (n === NOIZ2SA_PLAYBACK_CONTROL_EVENT) sent.push(d); for (const cb of subs.get(n) ?? []) cb(d); },
    };
    initialize('noiz2saSubstrate', 0, { getEventBus: () => bus, getDispatcher: () => null,
        getModuleFunction: (m, f) => (m === 'loops' && f === 'botSolverRegion' ? () => held.solver : undefined) });
});

const load = (region_id) => bus.publish(NOIZ2SA_LOAD_REGION_EVENT, { region_id, world: {} });
const walk = (region, name) => { held.solver = region; substrateRegistryEntry.getPlaybackController().walkTo({ kind: 'exit', name }); };
const spend = () => bus.publish('loops:manaSpent', { substrate: substrateRegistryEntry.id, mana: 100 });
const walks = () => sent.filter((d) => d.method === 'walkTo').map((d) => d.args[0].name);
/** New tracks while a walk is under way. */
const trainNow = () => { const before = JSON.stringify(getTrainerService().trainer.tracks); spend(); getTrainerService().endVisit(); expect(JSON.stringify(getTrainerService().trainer.tracks)).not.toBe(before); };

// Loops hears a region change after the load, so its Bot still counts as driving the old region here.
it('the next region loads, and the visit that ends trains the bot: its walk is not sent again', () => {
    load('A');
    walk('A', 'A to B');
    spend();
    const before = JSON.stringify(getTrainerService().trainer.tracks);
    load('B');
    expect(JSON.stringify(getTrainerService().trainer.tracks)).not.toBe(before);
    expect(walks()).toEqual(['A to B']);
});

it('the player leaves for another game, which loads no Noiz2sa region: the same', () => {
    load('A');
    walk('A', 'A to maze');
    spend();
    const before = JSON.stringify(getTrainerService().trainer.tracks);
    bus.publish('gameState:regionChanged', { oldRegion: 'A', newRegion: 'maze' });
    expect(JSON.stringify(getTrainerService().trainer.tracks)).not.toBe(before);
    expect(walks()).toEqual(['A to maze']);
});

it('the walk of the new region is kept: training reaches it', () => {
    load('A');
    walk('A', 'A to B');
    load('B');
    bus.publish('gameState:regionChanged', { oldRegion: 'A', newRegion: 'B' });
    walk('B', 'B to C');
    trainNow();
    expect(walks()).toEqual(['A to B', 'B to C', 'B to C']);
});

it('a walk of the new region sent between its load and the region change is kept, also in a room visited before', () => {
    load('B');
    load('A');
    walk('A', 'A to B');
    load('B');
    walk('B', 'B to C');
    bus.publish('gameState:regionChanged', { oldRegion: 'A', newRegion: 'B' });
    trainNow();
    expect(walks()).toEqual(['A to B', 'B to C', 'B to C']);
});

it('the same region loads again under a walk (its page opened late): the walk is kept', () => {
    load('A');
    walk('A', 'A to B');
    load('A');
    trainNow();
    expect(walks()).toEqual(['A to B', 'A to B']);
});
