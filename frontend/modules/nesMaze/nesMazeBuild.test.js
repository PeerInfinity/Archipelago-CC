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
const { crossGateRules } = await import('../mazeRoom/crossGateWorld.testkit.js');
const { ROM_STATE } = await import('../nesRom/apnesHost.js');
const { buildRomImage } = await import('../nesRom/romImage.js');
const { NesMazeView } = await import('./nesMazeView.js');

at.rel = loadEngineRelease();
at.build = (rules) => buildRomImage({ engine: at.rel.engine, layout: at.rel.layout, rules, art: nesArtSourcesSync(rules) });
const world = (name) => ({ ...crossGateRules(), game_name: name });
const NOT_A_MAZE = { game_name: 'No Maze', preset_sidecars: {} };
const OUT = { region: 'Out', ...crossGateRules().preset_sidecars['1'].Out.playable_payload.entrance };
const load = (rules) => bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });

let view;
beforeEach(() => {
    for (const k of ['release', 'art', 'jsnes']) at[k] = null;
    at.built.length = 0;
    bus.heard.clear();
    view = Object.assign(Object.create(NesMazeView.prototype), {
        getDispatcher: () => null, session: null, rulesPayload: null, building: false, _unsubs: [], held: new Set(), buildButton: {}, started: [],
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

describe('the player moved during a build', () => {
    it('the console comes up where they are', async () => {
        load(world('Old'));
        once('art', () => view.follow(OUT));
        await view.buildRom();
        run();
        expect(view.session.romState()).toBe(ROM_STATE.PLAYING);
        expect(view.session.place()).toEqual(OUT);
    });

    it('not moved: at the world\'s start, wherever a load before the build put them (73852f05 Q3)', async () => {
        load(world('Old'));
        view.follow(OUT);
        await view.buildRom();
        run();
        const { x, y } = crossGateRules().preset_sidecars['1'].A.playable_payload.entrance;
        expect(view.session.place()).toEqual({ region: 'A', x, y });
    });

    it('a move in the world that was then replaced is forgotten; one in the new world is not', async () => {
        for (const [after, region] of [[false, 'A'], [true, 'Out']]) {
            load(world('Old'));
            once('art', () => { view.follow(OUT); load(world('New')); if (after) view.follow(OUT); });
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
