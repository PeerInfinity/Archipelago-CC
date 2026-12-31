/**
 * nes-maze-rom S16 (⚖ the maintainer 2026-12-20 73852f05 Q1 "At the crossing", Q2 "Fix it now"; 938ba0b8 Q4): a pending
 * Runtime switch and the step the NES console is in the middle of. The switch to the JS view lets the console finish
 * that step (`nesMazeSession` `finishStep`, called by `MazeRoomUI.syncView` right before it closes the NES view), so:
 *   - a step that crosses a border AND takes an exit leaves by the exit: the player arrives in the new region in the
 *     JS view (before S16 the console was closed at the crossing and the exit was never taken);
 *   - an exit the app refuses stays refused: the switch is at the crossing, the player in B (Q1);
 *   - what a crossing step opened or landed on is reported before the console goes (Q2);
 *   - the setting read after the drain decides (a flip back keeps the NES view), the nested exit load joins the
 *     running switch (one run), a drain that never sees its ack stops at its cap and the switch still happens, and a
 *     panel's teardown drains nothing.
 * JS showing with NES pending is pinned as it was already right: the step's exit load precedes the NES view.
 *
 * Driven through the REAL `MazeRoomUI` (`syncView`, `applyLoadedRegion`, `_adoptLoadedRegion`, the key handler), the
 * REAL `nesMazeSession` on a REAL ROM (worlds: `crossGateWorld.testkit.js`; `nesRom/refusedExit.testkit.js`'s crossing
 * way) and the real `NesMazeView.prototype.destroy`; procgenPlayer is a synchronous stand-in, as the app's chain is.
 * Only the NES view's construction (canvas, buttons) is a stand-in, and the view's animation frame is a `setTimeout`.
 *
 * Q4 (938ba0b8 "Switch if a region loads"; reset-to-level-door): Reset Player and the playback bar's ↺ in a split level
 * take the player back to the entrance they came into the level by, loading that part when it is another one (a
 * sameWorld `user:regionMove` with no exit name): the switch happens at that load, the drain first. A Reset in the
 * same part, or in an unsplit room, loads nothing, and neither does the console's own Reset: the switch stays pending.
 *
 * Mutants (each red; see the S16 as-built): no drain; the nested load starting a second run (switch twice); the drain
 * inside `NesMazeView.destroy` (teardown); the setting not read again after the drain; the Reset's move not published;
 * a Reset that publishes a move in its own part too.
 */
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';

const settings = vi.hoisted(() => ({
    value: 'js',
    reads: 0,
    async getSetting() { this.reads += 1; return this.value; },
    async updateSetting(_k, v) { this.value = v; return true; },
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: settings }));

// The NES view the panel opens: everything but its construction (canvas, buttons) is the real class.
const made = vi.hoisted(() => []);
vi.mock('../nesMaze/nesMazeView.js', async (importOriginal) => {
    const actual = await importOriginal();
    class NesMazeView extends actual.NesMazeView {
        // a derived constructor may return its object instead of calling super (which builds the DOM)
        // eslint-disable-next-line constructor-super
        constructor() {
            const v = Object.assign(Object.create(NesMazeView.prototype), {
                session: null, building: false, _unsubs: [], made: { ...globalThis.__mazeViewSwitchProbe?.() },
            });
            made.push(v);
            return v;
        }
        stop() { this.running = false; }
        async buildRom() { this.session = { fake: true }; return this.session; }
    }
    return { ...actual, NesMazeView };
});

const { NesMazeView } = await import('../nesMaze/nesMazeView.js');
const { installRafShim, uninstallRafShim, makeStubStateManager } = await import('../loops/testHarness.js');
const { LoopState } = await import('../loops/loopState.js');
const { createGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const discoveryStateSingleton = (await import('../discovery/singleton.js')).default;
const { MazeRoomUI } = await import('./mazeRoomUI.js');
const { _testOnly_resetModuleState } = await import('./index.js');
const { createState, deserializeMazeWorld } = await import('./mazeRoomEngine.js');
const { arrivedFromFor } = await import('../procgenPlayer/procgenPlayerEngine.js');
const { CHEST_EVENT, ITEM_LOCATION, LATCH_EVENT, crossGatePayload, crossGateRules } = await import('./crossGateWorld.testkit.js');
const { loadEngineRelease } = await import('../../../scripts/nesrom/engineRelease.mjs');
const { nesArtSourcesSync } = await import('../../../scripts/nesrom/nesArt.mjs');
const { loadJsnes } = await import('../nesEmulator/nesEmulator.js');
const { ROM_STATE } = await import('../nesRom/apnesHost.js');
const { buildRomImage } = await import('../nesRom/romImage.js');
const { WAYS, refusedExitRules } = await import('../nesRom/refusedExit.testkit.js');
const { createNesMazeSession } = await import('../nesMaze/nesMazeSession.js');

beforeAll(installRafShim);
afterAll(uninstallRafShim);
await loadJsnes();

const flush = () => new Promise((r) => setTimeout(r, 0));
const rel = loadEngineRelease();
const build = (rules) => buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
const CROSSING_WAY = WAYS.find((w) => w.crosses);
/** The exit B -> Out on the border (5, 4), with a chest, a latch and the item on its cell (refusedExit.testkit.js). */
const EXIT_ROM = build(refusedExitRules(CROSSING_WAY));
/** The plain cross-gate world: a chest at (5, 2) and the item at (5, 3), each one step east of a crossing cell. */
const PLAIN_ROM = build(crossGateRules());
const BUTTON = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const N = 0, E = 1, S = 2, W = 3;
const CROSS = 'move A -> B', ASK_EXIT = 'may B -> Out', EXIT = 'move B -> Out';
const EXIT_REPORTS = [`event ${CHEST_EVENT}`, `event ${LATCH_EVENT}`, `check ${ITEM_LOCATION}`];

let panel, gs, outWorld, world, moves, runs;

function setUp() {
    const bus = { subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} };
    _testOnly_resetGameStateSingleton();
    gs = createGameStateSingleton(bus);
    const loops = new LoopState();
    loops.setDependencies({
        eventBus: bus, stateManager: makeStubStateManager(), dispatcher: { publish: () => {}, publishToNextModule: () => {} },
        gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(),
            getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana() },
    });
    gs.setStartRegions(['A']);
    gs.setCurrentRegion('A');
    if (!substrateRegistry.get('maze')) {
        substrateRegistry.register({ id: 'maze', label: 'Maze', panelComponentType: 'mazeRoomPanel', loadRegionEvent: 'maze:loadRegion',
            loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
    }
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'maze', label: 'Maze' }));
    world = deserializeMazeWorld(crossGatePayload());
    outWorld = deserializeMazeWorld(structuredClone(crossGateRules().preset_sidecars[1].Out.playable_payload));
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => new Map([['A', { world }], ['B', { world }], ['Out', { world: outWorld }]]));
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.rootElement = { focus: () => {} };
    panel.world = world;
    panel.state = createState(world);
    panel.externalInventory = new Map();
    panel.currentRegionId = 'A';
    panel._obstacleEvents = { collect: () => [] };
    panel._viewSetting = 'js';
    moves = [];
    // every syncView call, to tell one run from two
    runs = [];
    const sync = MazeRoomUI.prototype.syncView;
    panel.syncView = function () { const r = sync.call(this); runs.push(r); return r; };
    // procgenPlayer's handler, synchronous as in the app: the same world for A and B, another one for Out
    const regionMove = (data) => {
        moves.push(`${data.sourceRegion}>${data.targetRegion}`);
        gs.setCurrentRegion(data.targetRegion);
        if (data.targetRegion === 'Out') panel.applyLoadedRegion({ region_id: 'Out', world: outWorld, arrivedFrom: { sourceRegion: 'B', exitName: 'B -> Out' } });
        else panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
        return gs.getCurrentRegion();
    };
    MazeRoomUI.moduleApis = { dispatcher: { publish: (event, data) => { if (event === 'user:regionMove') regionMove(data); } } };
    globalThis.__mazeViewSwitchProbe = () => ({ region: panel.currentRegionId, app: gs.getCurrentRegion() });
    return regionMove;
}

beforeEach(() => {
    _testOnly_resetModuleState();
    discoveryStateSingleton.eventBus = { publish: () => {} };
    made.length = 0;
    settings.value = 'js';
    settings.reads = 0;
});
afterEach(() => {
    MazeRoomUI.moduleApis = undefined;
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
    delete globalThis.__mazeViewSwitchProbe;
});

/**
 * The panel showing the NES view of `rom`, the player walked to `from` (nothing pending yet; the log then emptied).
 * `w.gate(move)`: the app's answer to an exit question; `w.onMove(move)`: called as a move is made.
 */
async function nesPanel({ rom, walk, from, cameInByTheDoor = false }) {
    const regionMove = setUp();
    if (cameInByTheDoor) {
        // into the level by B's door from Out, with the JS view showing: the arrival names the level's entrance
        const data = { sourceRegion: 'Out', targetRegion: 'B', exitName: 'Out -> B' };
        gs.updatePath('B', 'Out -> B', 'Out');
        gs.setCurrentRegion('B');
        panel.applyLoadedRegion({ region_id: 'B', world, arrivedFrom: arrivedFromFor(new Map([['Out', { world: outWorld }]]), data) });
        await flush();
        expect(panel._resetSpot()).toMatchObject({ region: 'B', x: 5, y: 4 });
    }
    const w = { log: [], gate: () => true, onMove: () => {}, frames: 0 };
    const app = {
        checkLocation: ({ locationName }) => w.log.push(`check ${locationName}`),
        collectEvent: (name) => w.log.push(`event ${name}`),
        mayMove: (m) => { w.log.push(`may ${m.exitName}`); return w.gate(m); },
        moveRegion: (m) => { w.log.push(`move ${m.exitName}`); w.onMove(m); return regionMove(m); },
    };
    const s = w.s = createNesMazeSession({ rom: rom.bytes, built: rom, app, layout: rel.layout });
    const frame = s.frame;
    s.frame = () => { w.frames += 1; frame(); };
    // the real class's destroy (stop, the subscriptions, the download link); `stop` ends the frame loop
    const view = w.view = Object.assign(Object.create(NesMazeView.prototype), {
        session: s, building: false, running: true, _unsubs: [], downloadUrl: null,
        stop() { this.running = false; }, handleKey() {}, releaseKeys() {},
    });
    panel._nesView = view;
    panel._viewSetting = 'nes';
    settings.value = 'nes';
    // the view's animation frame: one frame a tick, until it is stopped
    w.tick = async (n) => { for (let i = 0; i < n && view.running; i++) { s.frame(); await flush(); } };
    w.press = async (d, n = 14) => { s.setButtons([BUTTON[d]]); await w.tick(1); s.setButtons([]); await w.tick(n); };
    for (let i = 0; i < 300 && s.romState() !== ROM_STATE.PLAYING; i++) await w.tick(1);
    await w.tick(60);
    for (const d of walk) await w.press(d);
    expect({ x: s.place().x, y: s.place().y }).toEqual(from);
    w.log.length = 0;
    moves.length = 0;
    runs.length = 0;
    return w;
}
const exitWay = () => nesPanel({ rom: EXIT_ROM, walk: CROSSING_WAY.walk, from: CROSSING_WAY.from });
const showing = () => (panel._nesView ? 'nes' : 'js');
/** After the step: let the switch run out. */
const settle = async (w) => { await w.tick(60); for (let i = 0; i < 5; i++) await flush(); };

describe('NES showing, JS pending: the console finishes its step before the switch', () => {
    it('control: nothing pending, the crossing and the exit in one step; the NES view stays', async () => {
        const w = await exitWay();
        await w.press(E, 60);
        expect(w.log.slice(0, 2)).toEqual([CROSS, ASK_EXIT]);
        expect(w.log.slice(2, 4).sort()).toEqual(EXIT_REPORTS.slice(0, 2).sort());
        expect(w.log.slice(4)).toEqual([`check ${ITEM_LOCATION}`, EXIT]);
        expect(showing()).toBe('nes');
        expect(gs.getCurrentRegion()).toBe('Out');
    });

    it('a crossing and an exit in one step: the exit is taken, the player arrives in Out in the JS view, the notice gone; one run', async () => {
        const w = await exitWay();
        settings.value = 'js';
        const destroy = vi.spyOn(w.view, 'destroy');
        await w.press(E);
        await settle(w);
        expect(w.log.slice(0, 2)).toEqual([CROSS, ASK_EXIT]);
        expect(w.log.slice(2, 4).sort()).toEqual(EXIT_REPORTS.slice(0, 2).sort());
        expect(w.log.slice(4)).toEqual([`check ${ITEM_LOCATION}`, EXIT]);
        expect(moves).toEqual(['A>B', 'B>Out']);
        expect(gs.getCurrentRegion()).toBe('Out');
        expect(panel.currentRegionId).toBe('Out');
        expect(panel.world).toBe(outWorld);
        expect(panel.state.player_pos).toEqual(outWorld.entrance); // the JS view's arrival in Out (the exit back is its entrance cell)
        expect(showing()).toBe('js');
        expect(panel._viewPendingNotice()).toBeNull();
        // the crossing's load and the exit's load nested inside the drain: one run, one close
        expect(runs.length).toBe(2);
        expect(new Set(runs).size).toBe(1);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(made.length).toBe(0);
        expect(w.view.running).toBe(false);
    });

    it('Q1: an exit the app refuses stays refused; the switch is at the crossing, the player in B', async () => {
        const w = await exitWay();
        settings.value = 'js';
        w.gate = (m) => m.exitName !== 'B -> Out';
        await w.press(E);
        await settle(w);
        expect(w.log).toEqual([CROSS, ASK_EXIT]); // nothing of the exit's cell is told
        expect(moves).toEqual(['A>B']);
        expect(gs.getCurrentRegion()).toBe('B');
        expect(panel.currentRegionId).toBe('B');
        expect(panel.world).toBe(world);
        expect(showing()).toBe('js');
        expect(panel._viewPendingNotice()).toBeNull();
    });

    for (const [what, walk, from, told] of [
        ['the chest (5, 2): its event', [S, E, E, E], { x: 4, y: 2 }, `event ${CHEST_EVENT}`],
        ['the item (5, 3): its check', [S, S, E, E, E], { x: 4, y: 3 }, `check ${ITEM_LOCATION}`],
    ]) {
        it(`Q2: a plain crossing onto ${what} is reported, then the view switches`, async () => {
            const control = await nesPanel({ rom: PLAIN_ROM, walk, from });
            await control.press(E, 60);
            expect(control.log).toEqual([CROSS, told]);
            control.view.stop();

            const w = await nesPanel({ rom: PLAIN_ROM, walk, from });
            settings.value = 'js';
            await w.press(E);
            await settle(w);
            expect(w.log).toEqual([CROSS, told]);
            expect(panel.currentRegionId).toBe('B');
            expect(showing()).toBe('js');
        });
    }

    it('a crossing with nothing on its cell and no exit still switches at the crossing', async () => {
        const w = await nesPanel({ rom: EXIT_ROM, walk: [S, E, E, E], from: { x: 4, y: 2 } });
        settings.value = 'js';
        await w.press(E);
        await settle(w);
        expect(w.log).toEqual([CROSS]);
        expect(moves).toEqual(['A>B']);
        expect(panel.currentRegionId).toBe('B');
        expect(showing()).toBe('js');
        expect(panel._viewPendingNotice()).toBeNull();
    });

    it('a drain that never sees its ack stops at its cap, the switch still happens, and the next step is the JS view\'s alone', async () => {
        const w = await nesPanel({ rom: PLAIN_ROM, walk: [S, E, E, E], from: { x: 4, y: 2 } });
        settings.value = 'js';
        let drained = null;
        w.onMove = () => {
            // the crossing's answer is never acked from here on
            w.s.host.acked = () => false;
            const finish = w.s.finishStep;
            w.s.finishStep = () => { const before = w.frames; finish(); drained = (drained ?? 0) + (w.frames - before); };
        };
        await w.press(E);
        await settle(w);
        expect(drained).toBe(30 * 2); // the cap, at each of the two drains (the second, right before the close, has no ack either)
        expect(showing()).toBe('js');
        expect(panel.currentRegionId).toBe('B');
        // nothing stale: the old console runs no frame and tells nothing; a JS step is the JS engine's own
        const told = [...w.log], frames = w.frames;
        panel.state.player_pos = { x: 5, y: 2 };
        panel._handleKeydown({ key: 'ArrowDown', shiftKey: false, preventDefault: () => {} });
        await settle(w);
        expect(panel.state.player_pos).toEqual({ x: 5, y: 3 });
        expect(w.log).toEqual(told);
        expect(w.frames).toBe(frames);
        expect(moves).toEqual(['A>B']);
    });

    it('the setting flipped back during the drain: the LAST setting decides, the NES view stays (in Out)', async () => {
        const w = await exitWay();
        settings.value = 'js';
        w.onMove = (m) => { if (m.exitName === 'B -> Out') settings.value = 'nes'; };
        await w.press(E);
        await settle(w);
        expect(w.log.at(-1)).toBe(EXIT);
        expect(gs.getCurrentRegion()).toBe('Out');
        expect(panel._nesView).toBe(w.view);
        expect(w.view.running).toBe(true);
        expect(w.s.region()).toBe('Out');
        expect(panel._viewPendingNotice()).toBeNull();
    });

    it('Q4: the console\'s own Reset loads no region, so the switch stays pending', async () => {
        const w = await exitWay();
        settings.value = 'js';
        await panel._refreshViewSetting();
        w.s.reset();
        await w.tick(120);
        expect(moves).toEqual([]);
        expect(panel._nesView).toBe(w.view);
        expect(panel._viewPendingNotice()).toBe('NES view ends at the next region');
    });

    it('a panel\'s teardown drains nothing: the exit behind a crossing is not taken from a closing panel', async () => {
        const w = await exitWay(); // the setting stays nes: the crossing's load keeps the NES view
        for (let i = 0; i < 20; i++) { // the press, frame by frame, until the crossing is answered
            w.s.setButtons(i === 0 ? [BUTTON[E]] : []);
            w.s.frame();
            await flush();
            if (w.log.includes(CROSS)) break;
        }
        expect(w.log).toContain(CROSS);
        expect(w.log).not.toContain(EXIT);
        const frames = w.frames;
        panel.destroy();
        await flush();
        expect(w.frames).toBe(frames);
        expect(w.log).not.toContain(EXIT);
        expect(moves).toEqual(['A>B']);
    });
});

describe('Q4 (938ba0b8 "Switch if a region loads"): Reset Player and ↺ with the NES view showing and JS pending', () => {
    const RESETS = [['Reset Player', () => panel._onResetPlayerClick()]];
    /** Came in by B's door; the console walks to (4, 2) in A by B and back (no exit on the way); then JS pending. */
    const inA = async () => {
        const w = await nesPanel({ rom: EXIT_ROM, walk: [S, E, E, E, E, W], from: { x: 4, y: 2 }, cameInByTheDoor: true });
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['A', 'A']);
        settings.value = 'js';
        await panel._refreshViewSetting();
        expect(panel._viewPendingNotice()).toBe('NES view ends at the next region');
        return w;
    };

    it('↺ in A loads nothing and touches neither the ROM nor the room: the switch stays pending', async () => {
        const w = await inA();
        const reader = w.s.reader(), now = () => structuredClone([reader.readRoom(), panel.state, panel.currentRegionId, w.frames]);
        const was = now();
        panel._onPlaybackResetClick();
        expect(now()).toEqual(was);
        await settle(w);
        expect([moves, now().slice(0, 3), panel._nesView === w.view]).toEqual([[], was.slice(0, 3), true]);
        expect(panel._viewPendingNotice()).toBe('NES view ends at the next region');
    });

    for (const [name, press] of RESETS) {
        it(`${name} in A: back on B's door, B loaded, and the switch happens at that load, the drain first`, async () => {
            const w = await inA();
            const order = [];
            const finish = w.s.finishStep;
            w.s.finishStep = () => { order.push('drain'); finish(); };
            const destroy = w.view.destroy;
            w.view.destroy = function () { order.push('close'); return destroy.call(this); };
            press();
            await settle(w);
            expect(moves).toEqual(['A>B']);
            expect(gs.getCurrentRegion()).toBe('B');
            expect(panel.currentRegionId).toBe('B');
            expect(panel.state.player_pos).toEqual({ x: 5, y: 4 });
            expect(showing()).toBe('js');
            expect(panel._viewPendingNotice()).toBeNull();
            expect(order[0]).toBe('drain');
            expect(order.filter((o) => o === 'close')).toEqual(['close']);
            expect(order.at(-1)).toBe('close');
            expect(new Set(runs).size).toBe(1);
            expect(w.log).toEqual([]); // no step was in flight: the drain told nothing
        });

        it(`${name} in the entrance's own part (B) loads nothing: the switch stays pending`, async () => {
            const w = await nesPanel({ rom: EXIT_ROM, walk: [S, E, E, E, E], from: { x: 5, y: 2 }, cameInByTheDoor: true });
            expect(panel.currentRegionId).toBe('B');
            settings.value = 'js';
            await panel._refreshViewSetting();
            press();
            await settle(w);
            expect(moves).toEqual([]);
            expect(panel._nesView).toBe(w.view);
            expect(panel._viewPendingNotice()).toBe('NES view ends at the next region');
        });

        it(`${name} in an unsplit room (Out) loads nothing: the switch stays pending`, async () => {
            const w = await exitWay();
            await w.press(E, 60); // the setting still nes: crossing and exit, the NES view stays, now in Out
            expect([panel.currentRegionId, showing()]).toEqual(['Out', 'nes']);
            moves.length = 0;
            settings.value = 'js';
            await panel._refreshViewSetting();
            press();
            await settle(w);
            expect(moves).toEqual([]);
            expect(panel._nesView).toBe(w.view);
            expect(panel._viewPendingNotice()).toBe('NES view ends at the next region');
        });
    }
});

describe('JS showing, NES pending (pinned: right before S16 too)', () => {
    it('one key press east from (4, 4) crosses into B and takes the exit; the NES view opens after the exit\'s load', async () => {
        setUp();
        panel.state.player_pos = { x: 4, y: 4 };
        settings.value = 'nes';
        panel._handleKeydown({ key: 'ArrowRight', shiftKey: false, preventDefault: () => {} });
        for (let i = 0; i < 50 && !panel._nesView; i++) await flush();
        await flush();
        expect(moves).toEqual(['A>B', 'B>Out']);
        expect(gs.getCurrentRegion()).toBe('Out');
        expect(panel.currentRegionId).toBe('Out');
        expect(showing()).toBe('nes');
        expect(panel._nesView.made).toEqual({ region: 'Out', app: 'Out' });
        expect(new Set(runs).size).toBe(1);
        expect(panel._viewPendingNotice()).toBeNull();
    });
});
