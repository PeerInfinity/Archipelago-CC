import { describe, it, expect, beforeEach, vi } from 'vitest';

import { PlaybackProxy, TextAdventurePlaybackProxy, PLAYBACK_CONTROL_EVENT } from './playbackProxy.js';
import { PlaybackBridge } from './playbackBridge.js';
import realEventBus from '../../app/core/eventBus.js';

function makeFakeEventBus() {
    const publish = vi.fn();
    return { publish, _published: () => publish.mock.calls };
}

describe('PlaybackProxy — publishes control events for each method', () => {
    let bus;
    let proxy;
    beforeEach(() => {
        bus = makeFakeEventBus();
        proxy = new PlaybackProxy({ eventBus: bus });
    });

    it('throws if eventBus has no publish', () => {
        expect(() => new PlaybackProxy({ eventBus: {} })).toThrow(/publish/);
        expect(() => new PlaybackProxy({ eventBus: null })).toThrow();
    });

    it('play(rateHz) publishes the control event', () => {
        proxy.play(8);
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'play', args: [8] },
        );
    });

    it('stop() publishes', () => {
        proxy.stop();
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'stop', args: [] },
        );
    });

    it('step() publishes', () => {
        proxy.step();
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'step', args: [] },
        );
    });

    it('instant() publishes, defaulting to ON', () => {
        proxy.instant();
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'instant', args: [true] },
        );
    });

    it('instant(false) publishes the OFF direction (M6)', () => {
        // Substrates whose instant is a persistent MODE (jta's setInstantMode)
        // need an unset path, or one Instant block leaves the game instant for
        // the rest of the session.
        proxy.instant(false);
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'instant', args: [false] },
        );
    });

    it('reset() publishes', () => {
        proxy.reset();
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'reset', args: [] },
        );
    });

    it('setRate(rateHz) publishes', () => {
        proxy.setRate(12);
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'setRate', args: [12] },
        );
    });

    it('walkTo(target) publishes with the target verbatim', () => {
        const target = { kind: 'location', name: 'Cave Entrance' };
        proxy.walkTo(target);
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'walkTo', args: [target] },
        );
    });

    it('walkTo(target, options) passes the options as the second argument (the page\'s botWalkTo options)', () => {
        const target = { kind: 'exit', name: 'region_2_2__exit_E' };
        proxy.walkTo(target, { respawn: true });
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'walkTo', args: [target, { respawn: true }] },
        );
    });

    it('has no replayActions (M3b: coarse-only substrate — loops runs the block interior host-side)', () => {
        expect(proxy.replayActions).toBeUndefined();
    });

    it('preserves call order across mixed methods', () => {
        proxy.walkTo({ kind: 'location', name: 'A' });
        proxy.play(4);
        proxy.stop();
        const methods = bus._published().map(([, payload]) => payload.method);
        expect(methods).toEqual(['walkTo', 'play', 'stop']);
    });
});

describe('TextAdventurePlaybackProxy', () => {
    it('perform(target) publishes with the target verbatim', () => {
        const bus = makeFakeEventBus();
        const target = { kind: 'explore', region: 'Cave' };
        new TextAdventurePlaybackProxy({ eventBus: bus }).perform(target);
        expect(bus.publish).toHaveBeenCalledWith(
            PLAYBACK_CONTROL_EVENT,
            { method: 'perform', args: [target] },
        );
    });

    it('the shared base has NO perform — the other substrates\' receivers do not know it', () => {
        // loops prefers `perform` wherever it exists, so a base-class perform
        // would send jta / bounce / runner / omsi a method they drop.
        expect(new PlaybackProxy({ eventBus: makeFakeEventBus() }).perform).toBeUndefined();
    });
});

describe('PlaybackProxy — the walk in progress goes again when its frame announces appReady', () => {
    const CTRL = 'jta:playbackControl';
    const WALK = { kind: 'exit', name: 'exit_S' };
    const LOC = { kind: 'location', name: 'region_1_0__10' };
    let bus;
    let listening;   // iframeId → the control events that frame listens on
    let proxy;
    const sends = () => bus.publish.mock.calls.filter(([e]) => e === CTRL).map(([, p]) => p);
    const walkSends = () => sends().filter((p) => p.method === 'walkTo');
    const makeBus = () => {
        const subs = new Map();
        return {
            publish: vi.fn(),
            subscribe: vi.fn((event, cb) => {
                (subs.get(event) ?? subs.set(event, []).get(event)).push(cb);
                return () => subs.set(event, subs.get(event).filter((c) => c !== cb));
            }),
            emit: (event, data) => { for (const cb of [...(subs.get(event) ?? [])]) cb(data); },
            count: (event) => (subs.get(event) ?? []).length,
        };
    };
    const makeProxy = (b = bus) => new PlaybackProxy({
        eventBus: b, controlEvent: CTRL, frameListens: (id, event) => (listening.get(id) ?? []).includes(event),
    });
    // A frame (re)loads: it subscribes, THEN announces appReady (every bridge does it in that order).
    // The re-send is deferred by a microtask (after the appReady's other handlers): await the flush.
    const frameLoads = async (iframeId, events = [CTRL]) => {
        listening.set(iframeId, events);
        bus.emit('iframe:appReady', { iframeId, timestamp: 1 });
        await Promise.resolve();
    };
    const otherAppReady = async (iframeId) => { bus.emit('iframe:appReady', { iframeId }); await Promise.resolve(); };
    beforeEach(() => {
        bus = makeBus();
        listening = new Map();
        proxy = makeProxy();
    });

    it('a walk published before the frame connected is delivered after its appReady, exactly once', async () => {
        proxy.walkTo(WALK);                       // nobody listens yet: this publish reaches nobody
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toEqual([{ method: 'walkTo', args: [WALK] }, { method: 'walkTo', args: [WALK] }]);
        await otherAppReady('omsiSubstrateWrapper');   // other frames' appReady: nothing more
        await frameLoads('noiz2saSubstrate', ['noiz2sa:playbackControl']);
        expect(walkSends()).toHaveLength(2);
    });

    it('the pacing goes first, then the walk: instant(on) and play(rate) as last sent, in the bot\'s order', async () => {
        proxy.instant(true);
        proxy.play(8);
        proxy.setRate(12);
        proxy.walkTo(WALK);
        const before = sends().length;
        await frameLoads('jtaSubstrateWrapper');
        expect(sends().slice(before)).toEqual([
            { method: 'instant', args: [true] }, { method: 'play', args: [12] }, { method: 'walkTo', args: [WALK] },
        ]);
    });

    it('an instant(on) that came after the walk is sent after it again: one act on the walk asked for, in the text adventure', async () => {
        const again = async () => { const before = sends().length; await frameLoads('jtaSubstrateWrapper'); return sends().slice(before).map(({ method }) => method); };
        proxy.walkTo(WALK);
        proxy.instant();
        expect(await again()).toEqual(['instant', 'walkTo', 'instant']);
        proxy.setRate(9);
        expect(await again()).toEqual(['instant', 'walkTo', 'instant']);
        proxy.walkTo(WALK);        // a new walk, and no clock command for it yet
        expect(await again()).toEqual(['instant', 'walkTo']);
        proxy.instant();
        proxy.play(4);             // Instant was taken back
        expect(await again()).toEqual(['instant', 'play', 'walkTo']);
        proxy.instant(false);
        expect(await again()).toEqual(['instant', 'play', 'walkTo']);
    });

    it('a text adventure whose page comes up after the bot pressed Instant acts on the walk, once', async () => {
        const acted = [];
        bus.publish.mockImplementation((event, payload) => bus.emit(event, payload));
        const text = new TextAdventurePlaybackProxy({ eventBus: bus, frameListens: () => true });
        text.walkTo(WALK);
        text.instant();           // both reach nobody: the page isn't there yet
        const page = new PlaybackBridge({
            client: { subscribeEventBus: (event, cb) => bus.subscribe(event, cb) }, getWorld: () => null, getCurrentRegion: () => null,
        });
        page._performAction = (target) => acted.push(target);
        await frameLoads('textAdventureSubstrateWrapper', [PLAYBACK_CONTROL_EVENT]);
        expect(acted).toEqual([WALK]);
    });

    it('instant(false) is re-sent as false; a stop ends play, so no play is re-sent', async () => {
        proxy.play(4);
        proxy.stop();
        proxy.instant(false);
        proxy.walkTo(WALK);
        const before = sends().length;
        await frameLoads('jtaSubstrateWrapper');
        expect(sends().slice(before)).toEqual([{ method: 'instant', args: [false] }, { method: 'walkTo', args: [WALK] }]);
    });

    it('the re-send goes AFTER the same appReady\'s other handlers (procgenPlayer\'s region re-publish), whoever subscribed first', async () => {
        // The proxy subscribed in beforeEach, BEFORE this handler: the bundled-boot order that dropped the walk.
        bus.subscribe('iframe:appReady', () => bus.publish('jta:loadRegion', { region_id: 'region_1_0' }));
        proxy.walkTo(WALK);
        await frameLoads('jtaSubstrateWrapper');
        const order = bus.publish.mock.calls.map(([e, p]) => (e === CTRL ? p.method : e));
        expect(order).toEqual(['walkTo', 'jta:loadRegion', 'walkTo']);
    });

    it('a walk sent after the frame connected is sent exactly once', async () => {
        await frameLoads('jtaSubstrateWrapper');
        proxy.instant(true);
        proxy.walkTo(WALK);
        await otherAppReady('textAdventureSubstrateWrapper');
        expect(walkSends()).toHaveLength(1);
        expect(sends()).toHaveLength(2);
    });

    it('a reconnect with no walk pending sends nothing (not the held pacing either)', async () => {
        proxy.instant(true);
        await frameLoads('jtaSubstrateWrapper');
        await frameLoads('jtaSubstrateWrapper');
        expect(sends()).toEqual([{ method: 'instant', args: [true] }]);
    });

    it('a cancelled walk (stop or reset) is not re-sent', async () => {
        proxy.walkTo(WALK);
        proxy.stop();
        await frameLoads('jtaSubstrateWrapper');
        proxy.walkTo(WALK);
        proxy.reset();
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);      // the two originals only
    });

    it('a reconnect mid-walk (the frame reloads) re-sends the walk in progress, the LATEST one', async () => {
        await frameLoads('jtaSubstrateWrapper');
        proxy.walkTo({ kind: 'exit', name: 'exit_N' });
        proxy.walkTo(WALK, { respawn: true });    // replaces the first
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends().at(-1)).toEqual({ method: 'walkTo', args: [WALK, { respawn: true }] });
        expect(walkSends()).toHaveLength(3);
    });

    it('a completed EXIT walk (a real region move) is not re-sent; the re-publish of the current region does not end it', async () => {
        proxy.walkTo(WALK);
        bus.emit('gameState:regionChanged', { oldRegion: null, newRegion: 'region_1_0' });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);
        bus.emit('gameState:regionChanged', { oldRegion: 'region_1_0', newRegion: 'region_1_1' });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);
    });

    it('a completed in-region LOCATION walk (the snapshot holds it checked) is not re-sent', async () => {
        proxy.walkTo(LOC);
        bus.emit('stateManager:snapshotUpdated', { snapshot: { checkedLocations: ['region_0_0__1'] } });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);      // not yet checked: still in progress
        bus.emit('stateManager:snapshotUpdated', { snapshot: { checkedLocations: ['region_0_0__1', LOC.name] } });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);
    });

    it('a walk that failed (playback:walkFailed for its target) is not re-sent; another target\'s failure does not end it', async () => {
        proxy.walkTo(LOC);
        bus.emit('playback:walkFailed', { substrate: 'jta', target: { kind: 'location', name: 'other' }, reason: 'x' });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);
        bus.emit('playback:walkFailed', { substrate: 'jta', target: LOC, reason: 'refused' });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(2);
    });

    it('a tile walk (no completion the host can see) is not held', async () => {
        proxy.walkTo({ kind: 'tile', x: 1, y: 1 });
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends()).toHaveLength(1);
    });

    it('two proxies on one control event: the replaced one is disposed and only the live one re-sends', async () => {
        proxy.walkTo({ kind: 'exit', name: 'stale' });
        const live = makeProxy();                 // the module re-initialised: a new proxy takes the event
        expect(bus.count('iframe:appReady')).toBe(1);
        live.walkTo(WALK);
        await frameLoads('jtaSubstrateWrapper');
        expect(walkSends().map((p) => p.args[0].name)).toEqual(['stale', 'exit_S', 'exit_S']);
        live.dispose();
        expect(bus.count('iframe:appReady')).toBe(0);
    });

    it('resendWalkOnAppReady: false (Cloudberry, which holds its own walk) subscribes to nothing', async () => {
        const b = { publish: vi.fn(), subscribe: vi.fn() };
        new PlaybackProxy({ eventBus: b, controlEvent: 'cloudberry:playbackControl', resendWalkOnAppReady: false });
        expect(b.subscribe).not.toHaveBeenCalled();
    });

    it('with no iframe adapter on the page, the default frameListens finds no frame and re-sends nothing', async () => {
        const b = makeBus();
        const p = new PlaybackProxy({ eventBus: b, controlEvent: 'bounce:playbackControl' });
        p.walkTo(WALK);
        b.emit('iframe:appReady', { iframeId: 'bounceDemo' });
        await Promise.resolve();
        expect(b.publish).toHaveBeenCalledTimes(1);
        p.dispose();
    });
});

describe('PlaybackProxy on the REAL eventBus — what the deferred re-send rests on', () => {
    // The microtask deferral orders the re-send after procgenPlayer's region re-publish only because the app's eventBus
    // runs every handler of one publish synchronously. This row FAILS if that dispatch ever becomes async per handler
    // (a handler scheduled as its own microtask or task): it asserts that (a) a later subscriber has ALREADY run when
    // publish returns, and (b) on the wire, the region goes before the re-sent walk with the proxy subscribed FIRST.
    it('all handlers of one publish run inside it, so the re-send follows the region re-publish', async () => {
        const CTRL = 'test-proxy-real-bus:playbackControl';
        const REGION = 'test-proxy-real-bus:loadRegion';
        // The module-facing wrapper the app hands to initialize() (app/initialization/apiFactory.js getEventBus).
        const wrap = (moduleId) => ({
            publish: (e, d) => realEventBus.publish(e, d, moduleId),
            subscribe: (e, cb) => realEventBus.subscribe(e, cb, moduleId),
            unsubscribe: (e, cb) => realEventBus.unsubscribe(e, cb, moduleId),
        });
        realEventBus.registerPublisher(CTRL, 'testProxyOwner');
        realEventBus.registerPublisher(REGION, 'testProcgenPlayer');
        realEventBus.registerPublisher('iframe:appReady', 'testAdapter');
        const wire = [];
        const offWire = [CTRL, REGION].map((e) => realEventBus.subscribe(e, (d) => wire.push(e === CTRL ? d.method : 'region'), 'testWire'));
        const proxy = new PlaybackProxy({
            eventBus: wrap('testProxyOwner'), controlEvent: CTRL, frameListens: (id, e) => id === 'testFrame' && e === CTRL,
        });
        let regionHandlerRan = false;
        const offRegion = realEventBus.subscribe('iframe:appReady', () => {
            regionHandlerRan = true;
            realEventBus.publish(REGION, { region_id: 'r' }, 'testProcgenPlayer');
        }, 'testProcgenPlayer');
        try {
            proxy.walkTo({ kind: 'exit', name: 'exit_S' });
            realEventBus.publish('iframe:appReady', { iframeId: 'testFrame' }, 'testAdapter');
            expect(regionHandlerRan).toBe(true);           // (a) dispatched inside publish
            await Promise.resolve();
            expect(wire).toEqual(['walkTo', 'region', 'walkTo']);   // (b) region, then the re-sent walk
        } finally {
            proxy.dispose();
            offRegion();
            offWire.forEach((off) => off());
        }
    });
});

// ⚖ the maintainer 2026-12-26 (65a1d37d): Loops opens the game's panel itself, so the order can go out before its page listens.
describe('TextAdventurePlaybackProxy: an order given before its page listens', () => {
    const rig = () => {
        const subs = new Map();
        const sent = [];
        const eventBus = {
            subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
            publish: (n, d) => { if (n === PLAYBACK_CONTROL_EVENT) sent.push([d.method, d.args[0]?.name ?? d.args[0]?.kind]); for (const cb of subs.get(n) ?? []) cb(d); },
        };
        return { sent, eventBus, proxy: new TextAdventurePlaybackProxy({ eventBus, frameListens: () => true }) };
    };
    const up = async (r) => { r.sent.length = 0; r.eventBus.publish('iframe:appReady', { iframeId: 'ta' }); await Promise.resolve(); return r.sent; };

    it.each(['exit', 'location'])('%s: sent again as `perform` when the page is up', async (kind) => {
        const r = rig();
        r.proxy.perform({ kind, name: 'x' });
        expect(await up(r)).toEqual([['perform', 'x']]);
    });

    it('not after a stop, not after the move, and an explore never (Loops completes it at once)', async () => {
        const [stopped, moved, explore] = [rig(), rig(), rig()];
        for (const r of [stopped, moved]) r.proxy.perform({ kind: 'exit', name: 'x' });
        stopped.proxy.stop();
        moved.eventBus.publish('gameState:regionChanged', { oldRegion: 'A', newRegion: 'B' });
        explore.proxy.perform({ kind: 'explore', region: 'A' });
        expect([await up(stopped), await up(moved), await up(explore)]).toEqual([[], [], []]);
    });
});
