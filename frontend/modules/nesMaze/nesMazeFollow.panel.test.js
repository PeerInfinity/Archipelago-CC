/**
 * nes-maze-rom S18, the Maze panel's end (⚖ the maintainer 2026-12-20 4d84b897, "Follow the player"): a region load that puts
 * the player somewhere puts the NES console there too. The real `MazeRoomUI` (`applyLoadedRegion`, its adopt, `syncView`),
 * the real procgenPlayer answers (`arrivedFromFor`, `sharesWorld`), the real session and ROM. Stand-ins: the NES view's
 * canvas and buttons, the frame loop (`w.frames`), and the dispatcher chain, synchronous as the app's is.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({ value: 'nes', async getSetting() { return this.value; }, async updateSetting(_k, v) { this.value = v; return true; } }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: settings }));

const { loadEngineRelease } = await import('../../../scripts/nesrom/engineRelease.mjs');
const { nesArtSourcesSync } = await import('../../../scripts/nesrom/nesArt.mjs');
const { installRafShim, uninstallRafShim } = await import('../loops/testHarness.js');
const { createGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
const discoveryStateSingleton = (await import('../discovery/singleton.js')).default;
const { _testOnly_resetModuleState } = await import('../mazeRoom/index.js');
const { MazeRoomUI } = await import('../mazeRoom/mazeRoomUI.js');
const { deserializeMazeWorld } = await import('../mazeRoom/mazeRoomEngine.js');
const { ITEM_LOCATION, crossGateRules } = await import('../mazeRoom/crossGateWorld.testkit.js');
const { loadJsnes } = await import('../nesEmulator/nesEmulator.js');
const { ROM_STATE } = await import('../nesRom/apnesHost.js');
const { WAYS, refusedExitRules } = await import('../nesRom/refusedExit.testkit.js');
const { buildRomImage } = await import('../nesRom/romImage.js');
const { arrivedFromFor } = await import('../procgenPlayer/procgenPlayerEngine.js');
const { createNesMazeSession } = await import('./nesMazeSession.js');
const { NesMazeView } = await import('./nesMazeView.js');

beforeAll(installRafShim);
afterAll(uninstallRafShim);
await loadJsnes();
const rel = loadEngineRelease();
const [PLAIN, CROSSING] = [WAYS.find((w) => !w.crosses), WAYS.find((w) => w.crosses)];
const build = (rules) => buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
const ROMS = new Map(WAYS.map((way) => [way, build(refusedExitRules(way))]));
/** A level split between A and B, with a block to push and the location, both in A: the walk pushes the block. */
const SPLIT = (() => {
    const rules = crossGateRules(), p = rules.preset_sidecars['1'].A.playable_payload, { A, B } = rules.regions['1'];
    p.blocks = [{ x: 3, y: 1 }];
    p.items = p.items.map((i) => ({ ...i, x: 2, y: 2 }));
    A.locations = B.locations.filter((l) => l.name === ITEM_LOCATION);
    B.locations = B.locations.filter((l) => l.name !== ITEM_LOCATION);
    return { rules, rom: build(rules), walk: [1, 1] };
})();
const START = SPLIT.rules.preset_sidecars['1'].A.playable_payload.entrance;
const BUTTON = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const flush = () => new Promise((r) => { setTimeout(r, 0); });

beforeEach(() => { settings.value = 'nes'; _testOnly_resetModuleState(); discoveryStateSingleton.eventBus = { publish: () => {} }; });
afterEach(() => { MazeRoomUI.moduleApis = undefined; vi.restoreAllMocks(); });

/** The panel with the NES view of the world up and in play. `w.move(data)` = another panel's `user:regionMove`. */
async function up(way = PLAIN) {
    const sidecars = (way.rules ?? refusedExitRules(way)).preset_sidecars['1'];
    const level = deserializeMazeWorld(sidecars.A.playable_payload), out = deserializeMazeWorld(sidecars.Out.playable_payload);
    const warehouse = new Map([['A', { world: level }], ['B', { world: level }], ['Out', { world: out }]]);
    _testOnly_resetGameStateSingleton();
    const gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} });
    gs.setStartRegions(['A']);
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.rootElement = { focus: () => {} };
    panel._obstacleEvents = { collect: () => [] };
    const w = { panel, gs, moves: [], checks: [], after: () => {} };
    w.move = (data) => {
        w.moves.push(`${data.sourceRegion}>${data.targetRegion}`);
        const { world } = warehouse.get(data.targetRegion);
        const same = data.fromReset !== true && world.sharedWorld && warehouse.get(data.sourceRegion)?.world === world;
        panel.applyLoadedRegion({ region_id: data.targetRegion, world, arrivedFrom: arrivedFromFor(warehouse, data), ...(same ? { sameWorld: true } : {}) });
        gs.setCurrentRegion(data.targetRegion);
        w.after(data);
        return gs.getCurrentRegion();
    };
    MazeRoomUI.moduleApis = { dispatcher: { publish: (e, data) => { if (e === 'user:regionMove') w.move(data); } } };
    const rom = ROMS.get(way) ?? way.rom;
    const s = w.s = createNesMazeSession({
        rom: rom.bytes, built: rom, layout: rel.layout,
        app: { checkLocation: (c) => w.checks.push(c), collectEvent() {}, mayMove: () => true, moveRegion: (m) => w.move(m) },
    });
    const send = s.host.send;
    w.commands = [];
    s.host.send = function (cmd, arg) { w.commands.push([cmd, arg]); return send.call(this, cmd, arg); };
    const view = w.view = Object.assign(Object.create(NesMazeView.prototype), {
        session: null, building: false, running: true, _unsubs: [], downloadUrl: null, stop() { this.running = false; }, releaseKeys() {}, handleKey() {},
    });
    panel._nesView = view;
    w.move({ sourceRegion: 'Menu', targetRegion: 'A', exitName: 'GameStart' });
    view.session = s;
    w.frames = async (n) => { for (let i = 0; i < n && view.running; i++) { s.frame(); await flush(); } };
    w.press = async (d, n = 14) => { s.setButtons([BUTTON[d]]); await w.frames(1); s.setButtons([]); await w.frames(n); };
    for (let i = 0; i < 300 && s.romState() !== ROM_STATE.PLAYING; i++) await w.frames(1);
    await w.frames(40);
    for (const d of way.walk) await w.press(d);
    w.moves.length = 0;
    w.commands.length = 0;
    return w;
}
/** The app, the panel and the console are in the same room, the console on the JS view's cell. */
function agreed(w, region) {
    const { x, y } = w.panel.state.player_pos;
    expect([w.gs.getCurrentRegion(), w.panel.currentRegionId, w.s.place()]).toEqual([region, region, { region, x, y }]);
}

describe('a load from elsewhere: app, panel and console agree, on the JS view\'s cell', () => {
    for (const [what, data, region] of [
        ['a move through an exit', { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' }, 'Out'],
        ['a move with no exit name', { sourceRegion: 'A', targetRegion: 'Out' }, 'Out'],
        ['a loop reset', { sourceRegion: 'B', targetRegion: 'A', fromReset: true, updatePath: false }, 'A'],
        ['an exit\'s name from a room that does not have it', { sourceRegion: 'A', targetRegion: 'Out', exitName: 'Out -> B' }, 'Out'],
    ]) {
        it(what, async () => {
            const w = await up();
            w.move(data);
            await w.frames(40);
            agreed(w, region);
            expect(w.moves.length).toBe(1);
        });
    }

    it('a walk of several moves in a row', async () => {
        const w = await up();
        w.move({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
        w.move({ sourceRegion: 'Out', targetRegion: 'B', exitName: 'Out -> B' });
        await w.frames(40);
        agreed(w, 'B');
        w.move({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
        w.move({ sourceRegion: 'Out', targetRegion: 'A' });
        await w.frames(40);
        agreed(w, 'A');
    });

    it('then its own exit is one move, from the room it is in', async () => {
        const w = await up();
        w.move({ sourceRegion: 'A', targetRegion: 'Out' });
        await w.frames(40);
        w.moves.length = 0;
        await w.press(3, 40);
        expect(w.moves).toEqual(['Out>B']);
        agreed(w, 'B');
    });
});

describe('a move from elsewhere inside a split level: the player stays put (⚖ the maintainer 2026-12-20 84b9bad0)', () => {
    const mirror = rel.layout.debug_mirror, num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
    /** The player's cell and the room as the ROM has them. */
    const room = (w) => [w.s.place(), Array.from({ length: 32 }, (_, i) => w.s.emu.readMem(mirror.space, num(mirror.offset) + num(mirror.fields.blocks) + i))];
    const regions = (w) => [w.gs.getCurrentRegion(), w.panel.currentRegionId, w.s.region()];
    const A_TO_B = { sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' };

    it('nothing is sent; walking on tells no move, and a check is its cell\'s region\'s; the next crossing is told once', async () => {
        const w = await up(SPLIT);
        const before = room(w);
        expect(before[0]).toEqual({ region: 'A', x: 3, y: 1 });
        w.move(A_TO_B);
        await w.frames(40);
        expect([room(w), w.commands]).toEqual([before, []]);
        expect(regions(w)).toEqual(['B', 'B', 'A']);
        w.moves.length = 0;
        for (const d of [3, 2]) await w.press(d);
        expect(w.checks).toEqual([{ locationName: ITEM_LOCATION, regionName: 'A' }]);
        for (const d of [1, 1]) await w.press(d);
        expect([w.s.place(), w.moves]).toEqual([{ region: 'A', x: 4, y: 2 }, []]);
        await w.press(1, 40);
        expect([w.s.place(), w.moves]).toEqual([{ region: 'B', x: 5, y: 2 }, ['A>B']]);
        expect(regions(w)).toEqual(['B', 'B', 'B']);
        expect(w.checks.length).toBe(1);
    });

    it('the next exit is told once, from the part the console is in, and all agree again', async () => {
        const w = await up();
        w.move({ sourceRegion: 'B', targetRegion: 'A', exitName: 'B -> A' });
        await w.frames(40);
        expect(regions(w)).toEqual(['A', 'A', 'B']);
        w.moves.length = 0;
        await w.press(PLAIN.step, 60);
        expect(w.moves).toEqual(['B>Out']);
        expect(w.checks).toEqual([{ locationName: ITEM_LOCATION, regionName: 'B' }]);
        agreed(w, 'Out');
    });

    it('an ordinary move still waiting is made all the same, as if it had been over before', async () => {
        const ends = [];
        for (const between of [0, 40]) {
            const w = await up(SPLIT);
            w.move({ sourceRegion: 'A', targetRegion: 'A', fromReset: true });
            await w.frames(between);
            w.move(A_TO_B);
            await w.frames(40);
            expect(w.commands.length).toBe(1);
            expect(w.s.place()).toEqual({ region: 'A', ...START });
            expect(w.panel.state.player_pos).toEqual({ x: START.x, y: START.y }); // the JS view's cell too
            ends.push([room(w), regions(w)]);
        }
        expect(ends[0]).toEqual(ends[1]);
    });
});

describe('the ROM\'s own moves', () => {
    for (const way of WAYS) {
        it(`${way.name}: answered, not followed`, async () => {
            const w = await up(way);
            await w.press(way.step, 60);
            expect(w.moves).toEqual(way.crosses ? ['A>B', 'B>Out'] : ['B>Out']);
            expect(w.commands.length).toBe(w.moves.length);
            agreed(w, 'Out');
        });
    }

    it('a loop reset inside the app\'s answer', async () => {
        const w = await up();
        w.after = (data) => { if (!data.fromReset) w.move({ sourceRegion: data.targetRegion, targetRegion: 'A', fromReset: true }); };
        await w.press(PLAIN.step, 60);
        expect(w.moves).toEqual(['B>Out', 'Out>A']);
        agreed(w, 'A');
    });
});

describe('a pending switch, and a view that fails', () => {
    it('JS pending: a load from elsewhere switches at once, and the closing console moves nobody', async () => {
        const w = await up(CROSSING);
        w.s.setButtons([BUTTON[CROSSING.step]]); // the crossing is on its way, an exit behind it
        for (let i = 0; i < 30 && !w.moves.length; i++) { w.s.frame(); await flush(); } // the crossing's own load has been looked at
        expect(w.moves).toEqual(['A>B']);
        settings.value = 'js';
        w.move({ sourceRegion: 'B', targetRegion: 'A', fromReset: true });
        for (let i = 0; i < 10; i++) await flush();
        expect(w.panel._nesView).toBeNull();
        expect(w.moves).toEqual(['A>B', 'B>A']);
        expect([w.gs.getCurrentRegion(), w.panel.currentRegionId]).toEqual(['A', 'A']);
    });

    it('an error while following is logged; the region is loaded and the view setting read all the same', async () => {
        const w = await up();
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const sync = vi.spyOn(w.panel, 'syncView');
        const boom = new Error('boom');
        w.view.follow = () => { throw boom; };
        w.move({ sourceRegion: 'A', targetRegion: 'Out' });
        expect(log.mock.calls.some((c) => c.includes(boom))).toBe(true);
        expect([w.panel.currentRegionId, sync.mock.calls.length]).toEqual(['Out', 1]);
    });

    it('the view gets a copy of the cell; with no view open nothing is called', async () => {
        const w = await up();
        const heard = [];
        w.view.follow = (at) => heard.push(at);
        w.move({ sourceRegion: 'A', targetRegion: 'Out' });
        const { x, y } = w.panel.state.player_pos;
        expect(heard).toEqual([{ region: 'Out', x, y }]);
        heard[0].x += 5;
        expect(w.panel.state.player_pos).toEqual({ x, y });
        await flush();
        settings.value = 'js';
        w.panel._nesView = null;
        w.move({ sourceRegion: 'Out', targetRegion: 'A' });
        expect(heard.length).toBe(1);
    });
});
