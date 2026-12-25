/**
 * nes-maze-rom S18: what the NES view does with a build when the world changes, the view closes or the player moves during
 * it. The real `buildRom`, `follow`, `_subscribe` and `destroy` on the released engine; the view's DOM is a stand-in, and the
 * engine's files and jsnes arrive when the test says so.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bus = vi.hoisted(() => {
    const heard = new Map();
    return {
        heard, subscribe: (e, f) => heard.set(e, [...(heard.get(e) ?? []), f]),
        unsubscribe: (e, f) => heard.set(e, (heard.get(e) ?? []).filter((g) => g !== f)),
        publish: (e, d) => { for (const f of heard.get(e) ?? []) f(d); },
    };
});
vi.mock('../../app/core/eventBus.js', () => ({ default: bus }));
/** `at[step]`: called when the build has come to that step, before it goes on. */
const at = vi.hoisted(() => ({ release: null, art: null, jsnes: null, built: [], rel: null }));
vi.mock('./nesMazeRom.js', async (original) => {
    const real = await original();
    return {
        ...real,
        fetchEngineRelease: async () => { await null; at.release?.(); return at.rel; },
        buildNesRom: async (o) => {
            real.checkNesBuildable(o.rules, o.player, o.release.layout);
            at.built.push(o.rules.game_name);
            await null;
            at.art?.(o.rules.game_name);
            const built = at.build(o.rules);
            return { bytes: built.bytes, built, fileName: 'x.nes' };
        },
    };
});
vi.mock('../nesEmulator/nesEmulator.js', async (original) => {
    const real = await original();
    return { ...real, loadJsnes: async () => { const r = await real.loadJsnes(); at.jsnes?.(); return r; } };
});

const { loadEngineRelease } = await import('../../../scripts/nesrom/engineRelease.mjs');
const { nesArtSourcesSync } = await import('../../../scripts/nesrom/nesArt.mjs');
const { _testOnly_resetGameStateSingleton, createGameStateSingleton } = await import('../gameState/singleton.js');
const { crossGateRules } = await import('../mazeRoom/crossGateWorld.testkit.js');
const { ROM_STATE } = await import('../nesRom/apnesHost.js');
const { buildRomImage } = await import('../nesRom/romImage.js');
const { otherRoomRefusal, NesMazeView } = await import('./nesMazeView.js');

at.rel = loadEngineRelease();
at.build = (rules) => buildRomImage({ engine: at.rel.engine, layout: at.rel.layout, rules, art: nesArtSourcesSync(rules) });
const world = (name) => ({ ...crossGateRules(), game_name: name });
const NOT_A_MAZE = { game_name: 'No Maze', preset_sidecars: {} };
const OUT = { region: 'Out', ...crossGateRules().preset_sidecars['1'].Out.playable_payload.entrance };
const load = (rules) => bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });

let view, gs, place, resetPlace;
/** The host: its player is at `at` now, by a region load, and the view is told. */
const goes = (at) => { place = at; gs.setCurrentRegion(at.region); view.follow(at); };
beforeEach(() => {
    for (const k of ['release', 'art', 'jsnes']) at[k] = null;
    at.built.length = 0;
    bus.heard.clear();
    _testOnly_resetGameStateSingleton();
    gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} });
    place = resetPlace = null;
    view = Object.assign(Object.create(NesMazeView.prototype), {
        getDispatcher: () => null, getPlace: () => place, getResetPlace: () => resetPlace, withChanges: (rules) => rules, placeIsOld: false, session: null, rulesPayload: null, building: false, _unsubs: [], held: new Set(), buildButton: {}, started: [],
        _say(text, refusal = false) { this.message = text; this.refusal = refusal; },
        _renderStatus() {}, _setDownload() {}, stop() {}, start() { this.started.push(this.rom.built.manifest.game); },
    });
    view._subscribe();
});
const run = (n = 200) => { for (let i = 0; i < n; i++) view.session.frame(); };
/** Once, at that step of the build. */
const once = (step, fn) => { at[step] = () => { at[step] = null; fn(); }; };

describe('a world loaded during a build', () => {
    for (const step of ['release', 'art', 'jsnes']) {
        it(`while it waits for the ${step}: the loaded world's ROM is the only one started`, async () => {
            load(world('Old'));
            once(step, () => load(world('New')));
            const session = await view.buildRom();
            expect(view.started).toEqual(['New']);
            expect([view.session, session.tables.game, view.building]).toEqual([session, 'New', false]);
            expect(view.message).toMatch(/^Built .*New/);
        });
    }

    it('twice: the last one', async () => {
        load(world('Old'));
        once('release', () => { load(world('New')); once('art', () => load(world('Newest'))); });
        await view.buildRom();
        expect(view.started).toEqual(['Newest']);
    });

    it('the same world again: its ROM, once', async () => {
        load(world('Old'));
        once('art', () => load(world('Old')));
        await view.buildRom();
        expect(view.started).toEqual(['Old']);
    });

    it('one that cannot be a ROM: its refusal, and nothing started', async () => {
        load(world('Old'));
        once('art', () => load(NOT_A_MAZE));
        expect(await view.buildRom()).toBeNull();
        expect([view.started, view.session, view.refusal]).toEqual([[], null, true]);
        expect(view.lastRefusal.message).toMatch(/no maze rooms/);
    });

    it('after one that cannot: the old refusal is not shown', async () => {
        load(NOT_A_MAZE);
        once('release', () => load(world('New')));
        await view.buildRom();
        expect([view.started, view.lastRefusal, view.refusal]).toEqual([['New'], null, false]);
    });

    it('a build that fails for a world no longer loaded is not told', async () => {
        load(world('Old'));
        once('art', () => { load(world('New')); throw new Error('the art of the old world'); });
        await view.buildRom();
        expect([view.started, view.refusal]).toEqual([['New'], false]);
    });
});

describe('the view closed during a build', () => {
    for (const step of ['release', 'art', 'jsnes']) {
        it(`while it waits for the ${step}: nothing is started, no console is made`, async () => {
            load(world('Old'));
            once(step, () => view.destroy());
            expect(await view.buildRom()).toBeNull();
            expect([view.started, view.session, view.refusal, view.lastRefusal]).toEqual([[], null, false, null]);
        });
    }
});

/** ⛓ S19 (⚖ the maintainer 2026-12-21 5dddbe40; replaces the gap of 73852f05 Q3): "A new ROM starts in the player's current room." */
describe('a new ROM starts where the player is', () => {
    const A = { region: 'A', ...crossGateRules().preset_sidecars['1'].A.playable_payload.entrance };
    const B = { region: 'B', ...crossGateRules().preset_sidecars['1'].A.playable_payload.shared_world.entrances.B };
    /** The view's build run to play; the ARRIVEs the ROM was sent. */
    const played = async (o) => {
        const s = await view.buildRom(o), sent = [], { send } = s.host;
        s.host.send = function (cmd, arg) { sent.push(cmd); return send.call(this, cmd, arg); };
        run();
        expect(view.session.romState()).toBe(ROM_STATE.PLAYING);
        return sent.length;
    };

    it('they moved during the build: there, by the first ARRIVE', async () => {
        load(world('Old'));
        once('art', () => goes(OUT));
        expect(await played()).toBe(1);
        expect(view.session.place()).toEqual(OUT);
    });

    it('the load that opened the view, before the build: there, by the first ARRIVE', async () => {
        load(world('Old'));
        goes(OUT);
        expect(await played()).toBe(1);
        expect(view.session.place()).toEqual(OUT);
    });

    it('Build ROM again after a crossing, the host\'s cell still in the other part: that part\'s own entrance', async () => {
        load(world('Old'));
        goes({ ...A });
        await played();
        gs.setCurrentRegion('B');
        place = { ...A, region: 'B' };
        await played();
        expect(view.session.place()).toEqual(B);
    });

    it('Reset and Load state publish the move Reset Player does, once, and none where the player is', async () => {
        const moves = [];
        view.draw = () => {};
        view.getDispatcher = () => ({ publish: (name, data, o) => { moves.push([name, data, o]); goes({ ...A, region: data.targetRegion }); } });
        load(world('Old'));
        goes(A);
        await played();
        view.saved = view.session.saveState();
        for (const press of [() => view.reset(), () => view.loadState()]) {
            press();
            run();
            expect(moves).toEqual([]);
            goes(OUT);
            run();
            expect(view.session.region()).toBe('Out');
            press();
            run();
            expect(moves.splice(0)).toEqual([['user:regionMove', { sourceRegion: 'Out', targetRegion: 'A', exitName: null }, { initialTarget: 'bottom' }]]);
            expect([gs.getCurrentRegion(), view.session.region()]).toEqual(['A', 'A']);
        }
    });

    it('loop mode: no move is published; Reset restarts where the host\'s own Reset Player does, Load state of another room is refused and says so', async () => {
        const moves = [], said = [];
        view.getDispatcher = () => ({ publish: (name) => moves.push(name) });
        view.draw = () => {};
        view._say = (...a) => said.push(a);
        load(world('Old'));
        goes(A);
        await played();
        view.saved = view.session.saveState();
        goes(OUT);
        run();
        gs.setLoopModeActive(true);
        said.length = 0;
        view.loadState();
        expect(said).toEqual([[otherRoomRefusal('A'), true]]);
        run();
        expect(view.session.place()).toEqual(OUT);
        const own = { region: 'Out', ...crossGateRules().preset_sidecars['1'].Out.playable_payload.entrance };
        for (const [at, where] of [[OUT, OUT], [null, own], [A, own]]) {
            resetPlace = at;
            view.reset();
            run();
            expect(view.session.place()).toEqual(where);
        }
        expect(moves).toEqual([]);
        view.saved = view.session.saveState();
        said.length = 0;
        view.loadState();
        expect(said.map(([, refused]) => !!refused)).toEqual([false]);
    });

    it('a tape\'s console, a host that knows no place, one the app does not agree with, a room of another kind: the world\'s start', async () => {
        const cases = [
            [() => goes(OUT), { grantMode: 'held', autoplay: false }],
            [() => { place = null; }],
            [() => { goes(OUT); gs.setCurrentRegion('Menu'); }],
            [() => goes({ region: 'Menu', x: 1, y: 1 })],
        ];
        for (const [go, o] of cases) {
            load(world('Old'));
            view.follow(A); // the new world's first room is loaded
            go();
            expect(await played(o)).toBe(1);
            expect(view.session.place()).toEqual(A);
        }
    });

    it('a move in the world that was then replaced is forgotten; one in the new world is not', async () => {
        for (const [after, region] of [[false, 'A'], [true, 'Out']]) {
            load(world('Old'));
            once('art', () => { goes(OUT); load(world('New')); if (after) goes(OUT); });
            await view.buildRom();
            run();
            expect(view.session.region()).toBe(region);
        }
    });

    it('with the console running it goes to the console', async () => {
        load(world('Old'));
        await view.buildRom();
        run();
        view.follow(OUT);
        run(30);
        expect(view.session.place()).toEqual(OUT);
    });
});
