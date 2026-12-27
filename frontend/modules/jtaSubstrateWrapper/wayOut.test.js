/**
 * The host's side of the way out of a zone: which playback a late "stopped" belongs to, and what a click on an exit in a
 * panel has to wait for (⚖ the maintainer 2026-12-27).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({ replayRecording: null }));
vi.mock('./jtaSubstrateWrapperPanel.js', () => ({ JtaSubstrateWrapperPanel: class {} }));
vi.mock('../jtaQueueEngine/index.js', () => ({ getEngine: () => engine }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: {} }));

const { register, initialize } = await import('./index.js');
const { substrateRegistryEntry: jta } = await import('./jtaSubstrateWrapperLibrary.js');

const subs = new Map();
const sent = [];
const publishers = new Set();
const bus = {
    subscribe: (name, fn) => subs.set(name, [...(subs.get(name) ?? []), fn]),
    publish: (name, data) => { sent.push({ name, data }); for (const fn of subs.get(name) ?? []) fn(data); },
};
beforeAll(() => {
    register(new Proxy({}, { get: (_, k) => (k === 'registerEventBusPublisher' ? (name) => publishers.add(name) : () => {}) }));
    initialize('jtaSubstrateWrapper', 0, { getEventBus: () => bus, getModuleFunction: () => null });
});
beforeEach(() => { bus.publish('stateManager:rulesLoaded'); sent.length = 0; });

describe('a playback that could not leave', () => {
    const play = (instant = false) => {
        engine.replayRecording = (_, { onComplete }) => onComplete();
        const onStopped = vi.fn();
        const onComplete = vi.fn();
        jta.getPlaybackController().replayActions([], { onStopped, onComplete, departureExitId: 'out', instant });
        const controls = sent.filter((m) => m.name === 'jta:playbackControl').map((m) => m.data);
        return { onStopped, onComplete, controls, id: controls.findLast((c) => c.method === 'crossExit').args[1] };
    };
    it('is told to Loops, once and only for that playback', () => {
        const first = play();
        const second = play();
        bus.publish('jta:playbackStopped', { region: 'A', playId: first.id }); // late
        expect([first.onStopped, second.onStopped].map((f) => f.mock.calls.length)).toEqual([0, 0]);
        bus.publish('jta:playbackStopped', { region: 'A', playId: second.id });
        expect([first.onStopped, second.onStopped].map((f) => f.mock.calls.length)).toEqual([0, 1]);
    });
    it('Instant: the way out is asked for while the fast clock runs', () => {
        expect(play(true).controls.map((c) => c.method)).toEqual(['startInstantPump', 'crossExit']);
    });
    it('the events of the bridge are registered: the app\'s bus drops others', () => {
        expect([...publishers]).toEqual(expect.arrayContaining(['jta:playbackStopped', 'jta:zoneFinished']));
    });
});

describe('what a panel\'s exit has to wait for', () => {
    const enter = (region, jtaZone = 0, more = {}) => bus.publish('jta:loadRegion', { region_id: region, world: { jtaZone, ...more } });
    const LINE = 'do its Travel task ("Join the Watch") first';
    it('the zone\'s Travel task, until it is done in this loop', () => {
        enter('A');
        expect(jta.wayOutNeeds('A', 3)).toBe(LINE);
        bus.publish('jta:zoneFinished', { region: 'A', resetCount: 3 });
        expect(jta.wayOutNeeds('A', 3)).toBeNull();
        expect(jta.wayOutNeeds('A', 4)).toBe(LINE);
    });
    it('a zone finished earlier in the loop is still finished after others', () => {
        for (const region of ['A', 'B']) { enter(region); bus.publish('jta:zoneFinished', { region, resetCount: 3 }); }
        enter('A');
        expect(jta.wayOutNeeds('A', 3)).toBeNull();
        enter('C');
        expect(jta.wayOutNeeds('C', 3)).toBe(LINE);
    });
    it('another world, its loops counted from 0 again: nothing of the old one holds', () => {
        enter('A');
        bus.publish('jta:zoneFinished', { region: 'A', resetCount: 0 });
        enter('A'); // sent before the rules
        bus.publish('stateManager:rulesLoaded');
        expect(jta.wayOutNeeds('A', 0)).toBe(LINE);
    });
    it('nothing in a room that is not the loaded zone, and in a zone without a Travel task', () => {
        enter('A');
        expect(jta.wayOutNeeds('B', 3)).toBeNull();
        enter('A', 0, { jta_dataset: { zones: [{ tasks: [{ name: 'Rest', type: 'Normal' }] }] } });
        expect(jta.wayOutNeeds('A', 3)).toBeNull();
        enter('A', 0, { jta_dataset: { zones: [{ tasks: [{ name: 'Set out', type: 'Travel' }] }] } });
        expect(jta.wayOutNeeds('A', 3)).toBe('do its Travel task ("Set out") first');
    });
});
