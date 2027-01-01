/**
 * nes-maze-rom S24: the real Loops queue with its gate, gameState, maze panel, NES view, session and ROM on one bus, with a made-up
 * price list. `view: 'js'` is the control: the same inputs and the same queue in the maze's own engine.
 *
 * Stand-ins: the state manager (`snap`), procgenPlayer's load of a room (`move`), the DOM of the NES view, and its build, which takes
 * the world's ROM from here (`ownBuild`: the view builds it itself, from what the panel hands it). `R.view`: the setting, read at each load of a room.
 */
import { expect, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { blockKeyOf } from '../loops/blockIdentity.js';
import { levelBlocksOf } from '../loops/levelBlocks.js';
import { LoopState } from '../loops/loopState.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import { _testOnly_resetModuleState } from '../mazeRoom/index.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { arrivedFromFor, buildWarehouse, moveOnArrival, sharesWorld } from '../procgenPlayer/procgenPlayerEngine.js';
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { NesMazeView } from './nesMazeView.js';

await loadJsnes();
const release = loadEngineRelease();
const roms = new Map();
function romOf(rules) {
    if (!roms.has(rules)) roms.set(rules, buildRomImage({ engine: release.engine, layout: release.layout, rules, art: nesArtSourcesSync(rules), packOpts: { mixedWorlds: true } }));
    return roms.get(rules);
}

/** An element as far as the NES view needs one. */
const element = (tag) => ({
    tag, style: {}, dataset: {}, textContent: '', disabled: false, children: [], on: {}, classList: { toggle() {}, add() {}, remove() {} },
    append(...k) { this.children.push(...k); }, appendChild(k) { this.children.push(k); return k; }, addEventListener(e, f) { this.on[e] = f; },
    focus() {}, closest() { return null; }, click() { if (!this.disabled) this.on.click?.(); },
    getContext: () => ({ createImageData: (w, h) => ({ data: { buffer: new ArrayBuffer(w * h * 4) } }), putImageData() {} }),
});

/** A (in at 1,2; an item at 3,1; out to B at 8,2 and to C at 4,4), B, C and D: open 9x5 rooms. `onExit`: A's item lies on its exit to B; `at`: the item's room. */
export function rooms({ onExit = false, at = 'A' } = {}) {
    const W = 9, H = 5;
    const out = makeRulesJsonScaffold({ gameName: 'Loop Mode', gameDirectory: 'loop_mode', worldClassName: 'LoopMode' });
    const room = (exits, more = {}) => ({
        width: W, height: H, entrance: { x: 1, y: 2 },
        exits: exits.map(([x, y, from, to]) => ({ exit_id: `${from} -> ${to}`, exitName: `${from} -> ${to}`, targetRegion: to, x, y })),
        tiles: Array.from({ length: W * H }, (_, i) => {
            const x = i % W, y = Math.floor(i / W);
            return (x === 0 || y === 0 || x === W - 1 || y === H - 1) && !exits.some(([a, b]) => a === x && b === y) ? 1 : 0;
        }),
        ...more,
    });
    const spot = { items: [{ ...(onExit ? { x: 8, y: 2 } : { x: 3, y: 1 }), id: 'Gem', locationName: `Spot in ${at}` }], itemLib: { Gem: { kind: 'item' } } };
    const payloads = {
        A: room([[8, 2, 'A', 'B'], [4, 4, 'A', 'C']], at === 'A' ? spot : {}), B: room([[8, 2, 'B', 'D']]),
        C: room([[8, 2, 'C', 'A']]), D: room([[8, 2, 'D', 'B']], at === 'D' ? spot : {}),
    };
    const region = ([name, p]) => [name, { name, exits: p.exits.map((e) => ({ name: e.exitName, connected_region: e.targetRegion })),
        locations: name === at ? [{ name: `Spot in ${at}`, id: 1, item: { name: 'Gem', player: 1 } }] : [] }];
    out.regions['1'] = { Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: 'A' }], locations: [] }, ...Object.fromEntries(Object.entries(payloads).map(region)) };
    out.items['1'] = { Gem: { name: 'Gem', id: 3000, groups: [], advancement: true } };
    out.itempool_counts['1'] = { Gem: 1 };
    out.game_info['1'].completion_condition = { type: 'item_check', item: 'Gem' };
    out.preset_sidecars = { 1: Object.fromEntries(Object.entries(payloads).map(([n, p]) => [n, { substrate: 'maze', playable_payload: p }])) };
    return out;
}

/** Every room's steps cost mana: a region's price is ten tiles'. */
export function withMana(rules, field = 'manaEnabled') {
    const out = structuredClone(rules);
    for (const s of Object.values(out.preset_sidecars['1'])) if (s.playable_payload) Object.assign(s.playable_payload, { [field]: true, longestShortestPath: 10 });
    return out;
}

/** A tile's price by the region's place in the rules; a check costs 11. */
const TILE = [7, 20, 13, 17, 23, 29];
const KEYS = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' };

let oldRows = false;
/**
 * For a test file whose queues have moves between two parts of one level. The app's Loop mode keeps no such row (8c2c707a), so what they show
 * is not shown for the app; today's queue has one row through the whole level (`mazeRoom/mazeRowAcrossLevel.test.js`).
 */
export function keepRowsInsideLevels() { oldRows = true; }

const rigs = new Set();
/** After each test: a rig that a failed row left open. */
export function closeRigs() { for (const r of [...rigs]) r.close(); }

/**
 * `log`: what was paid (`PAY <mana> xp <region>`), told (`MOVE`, `CHECK`, `OPEN`; `AGAIN`: a check already given) and said, in order.
 * `onOther`: called while a room of another kind loads, before the player is in it.
 * `noReset`: Loops' "no reset at zero mana"; `xp`: XP makes steps cheaper; `held`: the items the player begins with.
 */
export async function makeRig(rules, { view = 'js', start = 'A', noReset = false, xp = false, held = {}, ownBuild = false } = {}) {
    vi.useFakeTimers();
    let clock = 1000;
    vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => { clock += 16; f(clock); }, 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    const R = { view, log: [], errors: [], views: [], refuse: null, onOther: null, buildFails: false, snap: { inventory: { ...held }, checkedLocations: [] } };
    const offs = [], say = (line) => R.log.push(line);
    for (const m of ['warn', 'log', 'info', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});
    // the registry says there what is registered, and what this rig has no stand-in for
    vi.spyOn(console, 'error').mockImplementation((...a) => { const line = a.map(String).join(' '); if (!line.startsWith('[centralRegistry]')) R.errors.push(line); });
    vi.spyOn(settingsManager, 'getSetting').mockImplementation(async (key, fallback) => (/view/i.test(key) ? R.view : fallback));
    const bus = {
        publish: (e, d) => { eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); },
        subscribe: (e, h) => { eventBus.subscribe(e, h, 'test'); offs.push(() => eventBus.unsubscribe(e, h, 'test')); return () => eventBus.unsubscribe(e, h, 'test'); },
        unsubscribe: (e, h) => eventBus.unsubscribe(e, h, 'test'),
    };

    // the AP state: a check gives its item with the next snapshot
    const itemAt = (name) => Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).find((l) => l.name === name)?.item?.name;
    const give = (name, how) => {
        if (R.snap.checkedLocations.includes(name)) { say(`AGAIN ${name}`); return; }
        say(`${how} ${name}`);
        R.snap.checkedLocations.push(name);
        const item = itemAt(name);
        if (item) R.snap.inventory[item] = (R.snap.inventory[item] ?? 0) + 1;
        setTimeout(() => bus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(R.snap) }), 0);
    };
    vi.spyOn(stateManager, 'getLatestStateSnapshot').mockImplementation(() => R.snap);
    vi.spyOn(stateManager, 'getSnapshot').mockImplementation(() => R.snap);
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => null);
    vi.spyOn(stateManager, 'pingWorker').mockImplementation(async () => {});
    vi.spyOn(stateManager, 'checkLocation').mockImplementation(async (name) => { give(name, 'OPEN'); });

    // the NES view
    const { _build } = NesMazeView.prototype;
    vi.spyOn(NesMazeView.prototype, '_build').mockImplementation(function build() {
        const had = globalThis.document;
        globalThis.document = { createElement: element };
        try { _build.call(this); } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }
        this.rulesPayload = { rawJsonData: rules };
        R.views.push(this);
    });
    if (!ownBuild) vi.spyOn(NesMazeView.prototype, '_buildLoaded').mockImplementation(async function buildLoaded() {
        if (R.buildFails) throw new Error('no engine');
        this.release = release;
        const built = romOf(rules);
        return { bytes: built.bytes, built, fileName: 'loop.nes' };
    });

    const noop = () => {}, receive = {};
    let p;
    substrateRegistry.clear();
    substrateRegistry.register({ ...mazeEntry, getPlaybackController: () => p.getPlaybackController() });
    // a stand-in for a room of another kind: asked for an exit it takes it at once, as the text adventure does
    const perform = ({ kind, name }) => {
        const sourceRegion = gs.getCurrentRegion(), exit = rules.regions['1'][sourceRegion].exits.find((e) => e.name === name);
        if (kind !== 'exit' || !exit) return false;
        move({ sourceRegion, targetRegion: exit.connected_region, exitName: name, fromLoop: true });
        return true;
    };
    for (const id of new Set(Object.values(rules.preset_sidecars['1']).map((x) => x.substrate))) {
        if (id !== 'maze') substrateRegistry.register({ id, label: id, panelComponentType: `${id}Panel`, loadRegionEvent: `${id}:loadRegion`, loopSupport: { executeVia: 'solver', queueActions: ['regionMove'], manual: true }, getPlaybackController: () => ({ walkTo: perform }),
            deserializeWorld: (w) => ({ manaEnabled: w.manaEnabled === true, exits: new Map((w.exits ?? []).map((x) => [x.exitName ?? x.exit_id, x])) }) });
    }
    await gameStateModule.register({ registerDispatcherReceiver: (_m, e, f) => { receive[e] = f; }, registerEventBusPublisher: noop, registerPublicFunction: noop,
        registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    const gs = getGameStateSingleton(), ls = new LoopState();

    const warehouse = buildWarehouse(rules, '1', substrateRegistry);
    const names = Object.keys(rules.regions['1']).filter((n) => n !== 'Menu');
    const regionPrice = (r) => 10 * TILE[names.indexOf(r) % TILE.length];
    const costs = { isLoaded: () => true, getRegionCost: regionPrice, getRegionMoveCost: regionPrice, getLocationCost: () => 11, getCost: () => 1,
        getRegionXpGainScale: () => 1, getRegionXpEffect: () => (xp ? undefined : 0) };
    ls.costDataManager = costs;
    ls._setLevels(levelBlocksOf({ rules, playerId: '1', registry: substrateRegistry }));
    const gate = (d, kind = 'move', regionName = d.sourceRegion) => !(kind === 'move' && !d.fromReset && R.refuse?.(d)) && ls.evaluateActionGate({ kind, regionName, data: d }).allowed;
    const PUBLIC = {
        procgenPlayer: {
            getWarehouse: () => warehouse,
            getRegionInfo: (r) => (warehouse.has(r) ? { substrate: warehouse.get(r).substrate, manaEnabled: warehouse.get(r).world?.manaEnabled === true, loopModeMana: warehouse.get(r).world?.loopModeMana === true } : null),
            getResolvedStartRegion: () => start,
        },
        loops: {
            getLoopStartRegion: () => start, gateSubstrateAction: ({ kind, regionName, data }) => gate(data, kind, regionName), livePlayRegion: () => ls.livePlayRegion(),
            getCostDataManager: () => costs, getLoopState: () => ls, announceForeignNewLoop: (o) => ls.announceForeignNewLoop(o),
        },
    };
    for (const [module, fns] of Object.entries(PUBLIC)) {
        for (const [name, fn] of Object.entries(fns)) { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); }
    }

    let moves = 0;
    /** One `user:regionMove`, as the app plays it: the gate, the room, the region. */
    function move(d) {
        const allowed = gate(d);
        say(`MOVE ${d.sourceRegion}>${d.targetRegion}${d.fromReset ? ' reset' : ''}${allowed ? '' : ' REFUSED'}`);
        if (!allowed) return;
        const heard = moves += 1, entry = warehouse.get(d.targetRegion), sameWorld = !d.fromReset && d.sourceRegion && sharesWorld(warehouse, d.sourceRegion, d.targetRegion);
        if (entry?.substrate === 'maze') {
            p.applyLoadedRegion({ region_id: d.targetRegion, world: entry.world, arrivedFrom: d.sourceRegion && !d.fromReset ? arrivedFromFor(warehouse, d) : null,
                ...(sameWorld ? { sameWorld: true } : {}) });
        }
        if (entry && entry.substrate !== 'maze') R.onOther?.(d);
        receive['user:regionMove'](d);
        // as `procgenPlayer` does it: from a landing that is taken at once the next move follows, unless another came in between
        const next = gs.getCurrentRegion() === d.targetRegion ? moveOnArrival(warehouse, substrateRegistry, d) : null;
        if (next) queueMicrotask(() => { if (heard === moves && gs.getCurrentRegion() === d.targetRegion) MazeRoomUI.moduleApis.dispatcher.publish('user:regionMove', next); });
    }
    const dispatcher = {
        publish: (e, d) => {
            if (e === 'user:regionMove') move(d);
            else if (e.endsWith(':locationCheck')) {
                ls.noteLocationChecked(d.locationName);
                ls._handleBotWake_locationCheck(d.locationName);
                give(d.locationName, `CHECK${d.fromLoop ? ' fromLoop' : ''}`);
            }
        },
        publishToNextModule: (_m, e, d) => { if (e.endsWith(':locationCheck')) give(d.locationName, 'LOOPS ASKS'); },
    };
    MazeRoomUI.moduleApis = { dispatcher, eventBus: bus };
    ls.setDependencies({ eventBus: bus, dispatcher, stateManager: { ...makeStubStateManager(), getLatestStateSnapshot: () => R.snap },
        gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(),
            getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
    vi.spyOn(ls, '_captureShapeForRegion').mockReturnValue('fine');
    bus.subscribe('gameState:loopReset', () => say('NEW LOOP'));
    bus.subscribe('loops:actionRefused', (d) => say(`BANNER ${d.label} in ${d.region}: ${d.reason}`));
    for (const e of ['loops:substrateActionCompleted', 'playback:snapshotUpdated', 'playback:walkFailed', 'loops:canRecordChanged']) eventBus.registerPublisher(e, 'mazeRoom');
    // what is one level, and where a queue begins and ends: as loops/index.js tells gameState. Not here: `refused` (it only tells the player),
    // `before` and `shortWay` (the maze declares neither `movesBefore` nor `shortWay`)
    if (!oldRows) gs.setQueueStartRule({ start: () => ls._resolveLoopStartRegion(), allows: (kind, r) => ls.actsFromLoopStart(kind, r),
        done: (i) => ls.isEntryDone(i), levels: () => ls.levels(), inner: (entry) => ls.isInnerMove(entry), drawn: () => ls.drawnWay() });
    else gs.queueBlocks = null; // a list of blocks has no such row: Loops walks through the path itself
    gs.setStartRegions([start]);
    gs.noManaDepletionReset = noReset;
    const { deductMana, addRegionXP } = gs;
    let paid = null;
    gs.deductMana = function deduct(n) { paid = { at: R.log.length, n }; say(`PAY ${n}`); return deductMana.call(this, n); };
    gs.addRegionXP = function award(region, n) { if (paid) R.log[paid.at] = `PAY ${paid.n} xp ${region}`; paid = null; return addRegionXP.call(this, region, n); };

    p = new MazeRoomUI(null, {});
    p.render = noop;
    if (ownBuild) Object.assign(p, { _cachedRulesData: rules, _cachedRulesPlayer: '1' });
    p.rootElement = { focus: noop, addEventListener: noop, querySelector: () => null };

    const setMana = (mana) => { Object.assign(gs, { defaultMaxMana: mana, manaPerItem: 0, maxMana: mana, currentMana: mana }); };
    const run = (ms) => vi.advanceTimersByTimeAsync(ms);
    const session = () => R.views.at(-1)?.session ?? null;
    const where = () => {
        if (!p._nesView) return `${p.currentRegionId} ${p.state.player_pos.x},${p.state.player_pos.y}`;
        const at = session().place();
        return `${at.region} ${at.x},${at.y}`;
    };
    /** One input by hand: N E S W, `.` a wait, `tN` a turn. */
    async function key(what) {
        const down = (k, more = {}) => p._handleKeydown({ key: k, preventDefault: noop, stopPropagation: noop, ...more });
        if (!p._nesView) {
            if (what[0] === 't') down(KEYS[what[1]], { shiftKey: true }); else down(what === '.' ? ' ' : KEYS[what]);
            await run(360);
            return;
        }
        const keys = what[0] === 't' ? ['x', KEYS[what[1]]] : [what === '.' ? ' ' : KEYS[what]];
        for (const k of keys) down(k);
        await run(60);
        for (const k of keys) p._nesView?.handleKey({ key: k, preventDefault: noop, stopPropagation: noop }, false);
        await run(300);
    }
    /** The queue `path` (`[from, to]` a move, `{ check, in }`, `{ explore: region }`), every block in `mode`; it starts. */
    function queue(path, mode, { mana = 1e6 } = {}) {
        gs.setLoopModeActive(true);
        setMana(mana);
        gs.setPath(path.map((q) => {
            if (Array.isArray(q)) return { type: 'regionMove', sourceRegion: q[0], destinationRegion: q[1], exitUsed: q[2] ?? `${q[0]} -> ${q[1]}`, instanceNumber: 1 };
            if (q.check) return { type: 'locationCheck', sourceRegion: q.in, regionName: q.in, locationName: q.check, instanceNumber: 1 };
            return { type: 'customAction', actionName: 'explore', sourceRegion: q.explore, regionName: q.explore, instanceNumber: 1, params: {} };
        }));
        for (const block of new Set(names.map((n) => ls.blockNameOf(n)))) ls.setBlockMode(block, 1, mode);
        R.log.length = 0;
        ls.startProcessing();
    }
    /** What Loops shows for each row of the queue `play()` makes, before it runs, and what each then pays. */
    async function rowPrices(play) {
        const start = vi.spyOn(ls, 'startProcessing').mockImplementation(noop);
        play();
        start.mockRestore();
        ls.walkPrices();
        await run(500);
        const of = ls.walkPrices(), shown = ls.getActionQueue().map((a) => of(a)?.cost ?? null), paid = shown.map(() => 0), pay = gs.deductMana;
        gs.deductMana = function byRow(n) { paid[ls.currentActionIndex] += n; return pay.call(this, n); };
        ls.startProcessing();
        for (let t = 0; t < 200000 && ls.getProcessingState() === 'running'; t += 100) await run(100);
        gs.deductMana = pay;
        return { shown, paid };
    }
    /** The Playback Bot in Loop mode, on its way to `target` in `region`. */
    function makeBot(target, region) {
        const exits = (r) => (rules.regions['1'][r]?.exits ?? []).map((e) => ({ name: e.name, to: e.connected_region }));
        const bot = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: [target] }],
            getStaticData: () => ({ regions: new Map([[region, { name: region, locations: [{ name: target }], exits: [] }]]), locations: new Map([[target, { name: target, parent_region: region }]]) }),
            getActiveController: () => p.getPlaybackController(), isLoopModeActive: () => gs.isLoopModeActive, getCurrentRegion: () => gs.getCurrentRegion(),
            loopRunnerDeps: {
                getLoopState: () => ls, getGameState: () => gs, getStartRegion: () => start, exitsOf: exits, locationsOf: (r) => (r === region ? [target] : []),
                isLocationCheckable: (l) => !R.snap.checkedLocations.includes(l), discovery: null, isDiscoveryActive: () => false, isSubstrateRegion: () => true,
                regionOfLocation: () => region, subscribe: bus.subscribe, queueBlocks: () => ls.queueBlocks().visits, blockKeyOf,
                supportsQueueAction: () => true, getSnapshot: () => R.snap, onFailed: noop,
            },
        });
        vi.spyOn(bot, '_nextLoopTarget').mockImplementation(() => (R.snap.checkedLocations.includes(target) ? null : { locationName: target, regionName: region }));
        offs.push(() => bot.getLoopRunner().stop());
        return bot;
    }
    rigs.add(R);
    return Object.assign(R, {
        move, p, gs, ls, run, key, queue, rowPrices, makeBot, session, where, setMana,
        enter: async (region) => { move({ sourceRegion: null, targetRegion: region, exitName: null, fromReset: true }); await run(3000); R.log.length = 0; },
        /** What is paid and where the player goes, in order; what else is told, in no order; and where all of them are at the end. */
        outcome: () => ({
            way: R.log.filter((l) => /^(PAY|MOVE|NEW)/.test(l)), told: R.log.filter((l) => !/^(PAY|MOVE|NEW)/.test(l)).sort(),
            end: [gs.getCurrentRegion(), p.currentRegionId, where(), gs.currentMana, gs.loopResetCount, ls.getProcessingState(), !!p._loopsDrivenAction, [...R.snap.checkedLocations].sort()],
            errors: R.errors,
        }),
        close: () => {
            rigs.delete(R);
            ls.stopProcessing();
            ls.stopTimeDrain();
            for (const off of offs) off();
            p.destroy();
            MazeRoomUI.moduleApis = undefined;
            substrateRegistry.clear();
            vi.useRealTimers();
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        },
    });
}

/* ---- the walks both test files play, each in both views ---- */
export const plain = withMana(rooms()), onExit = withMana(rooms({ onExit: true })), loopOnly = withMana(rooms(), 'loopModeMana');
export const cross = withMana(crossGateRules()), [opens, opensAcross] = WAYS.map((w) => withMana(refusedExitRules(w)));
export const seq = (s) => s.split(' ');
/** The way of a `WAYS` world, its last step `times` times. */
export const way = (w, times = 1) => [...w.walk, ...Array(times).fill(w.step)].map((d) => 'NESW'[d]);
export const ON = [['A', 'B'], ['B', 'D']], OUT = [['A', 'B'], ['B', 'Out'], ['Out', 'B']];
export const HAND = {
    'a check, a bump, a wait, an exit': [plain, seq('N E E N . S E E E E E'), ON],
    'the same with mana in Loop mode only': [loopOnly, seq('N E E N . S E E E E E'), ON],
    'an exit with a check on it': [onExit, seq('E E E E E E E'), ON],
    'an exit, and on through the next room': [plain, seq('E E E E E E E E E'), ON],
    'an opening, a push, a check and an exit in one step': [opens, way(WAYS[0]), OUT],
    'the same in a step over a line': [opensAcross, way(WAYS[1]), OUT],
    'over a line onto a check, back, a turn': [cross, seq('S S E E E E W W E tN E'), OUT],
    'over a line with a push': [cross, seq('E E E E S W'), OUT],
};
const SPOT = { check: 'Spot in A', in: 'A' };
export const QUEUES = {
    'a check, then the way on': [plain, [SPOT, ...ON]],
    'the same with mana in Loop mode only': [loopOnly, [SPOT, ...ON]],
    'an exit with a check on it': [onExit, ON],
    'a check over the line, then an exit': [cross, [{ check: 'Spot in B', in: 'B' }, ['B', 'Out']]],
    'an opening, a check and an exit in one step': [opens, OUT.slice(0, 2)],
    'Explore, then the way on': [plain, [{ explore: 'A' }, ['A', 'B']]],
};

/** `play` in both views, each on a new rig: the outcomes. Something has to be paid in the JS view, or the row proves nothing. */
export async function both(rules, play, opts = {}) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await makeRig(rules, { ...opts, view });
        await r.enter('A');
        await play(r);
        out.push(r.outcome());
        if (view === 'nes') expect([!!r.p._nesView, !!r.session()]).toEqual([true, true]);
        r.close();
    }
    expect(paid(out[0]).length).toBeGreaterThan(0);
    expect(out[0].errors).toEqual([]);
    return out;
}
export const paid = (o) => o.way.filter((l) => l.startsWith('PAY'));
export const byHand = (inputs, path, mana) => async (r) => {
    r.queue(path, 'manual', { mana });
    await r.run(400);
    for (const i of inputs) await r.key(i);
    await r.run(1500);
};
export const byQueue = (path, mana, ms = 14000) => async (r) => {
    if (path.some((q) => q.explore)) r.p.fogEnabled = true;
    r.queue(path, 'bot', { mana });
    await r.run(ms);
};
