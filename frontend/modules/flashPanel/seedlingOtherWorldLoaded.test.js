/**
 * ANOTHER WORLD LOADED (⚖ the maintainer 2026-12-27): the app lets go of the old world's Seedling region. With "Skip the menu" off
 * no start hop follows a load, so the binding kept the old region; the new world's fresh game page got that region's arrival, and the
 * way back to the new rooms was read as the old region's door: the app then said the player was in the old world.
 *
 * End to end over the real procgenPlayer, glue, binding and mount key, with committed worlds. The page is played by hand
 * (`freshPage`, `report`): the order of its reports is the one of the panel's log.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { SeedlingRegionBinding } from './seedlingRegionBinding.js';
import { RULES_RELOADED_IN_PLACE_EVENT, CONNECTED_STATE_APPLIED_EVENT, RAW_RULES_LOADED_EVENT, SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { runSeedlingRandomizerLoad } from './seedlingRandomizerWiring.js';
import { register as registerFlashPanel, roomsKeyOfLoad } from './index.js';
import { substrateRegistryEntry as atlasEntry, FLASH_SEEDLING_LOAD_REGION_EVENT } from './flashSeedlingLibrary.js';
import { substrateRegistryEntry as genEntry } from './flashSeedlingGenLibrary.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { initialize, register, _testOnly_resetModuleState } from '../procgenPlayer/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const worldOf = (path) => JSON.parse(readFileSync(`${PRESETS}${path}_rules.json`, 'utf8'));
const WORLDS = {
    real: worldOf('seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744'),
    realOtherSeed: worldOf('seedling_playthrough/AP_1/AP_1'),
    generated: worldOf('seedling_generated_room/AP_1/AP_1'),
    maze: worldOf('seedling_playthrough_maze/AP_1/AP_1'),
};
const [START, AWAY] = ['level_0__r7c6', 'level_2'];
const levelOf = (rules, region) => rules.preset_sidecars['1'][region].playable_payload.level;

/** The app without a page: a bus, gameState's region, procgenPlayer, the glue. `skip` is "Skip the menu". */
async function app({ skip = false } = {}) {
    _testOnly_resetModuleState();
    substrateRegistry.clear();
    for (const entry of [atlasEntry, genEntry, mazeEntry]) substrateRegistry.register(entry);
    centralRegistry.publicFunctions.clear();
    const subs = new Map();
    const bus = {
        publish(event, data) { for (const cb of subs.get(event) ?? []) cb(data); },
        subscribe(event, cb) { if (!subs.has(event)) subs.set(event, new Set()); subs.get(event).add(cb); return () => subs.get(event).delete(cb); },
        registerPublisher() {},
    };
    const a = { skip, here: 'Menu', moves: [], teleports: [], lines: [], order: [] };
    centralRegistry.registerPublicFunction('gameState', 'getCurrentRegion', () => a.here);
    let receive = null;
    const dispatcher = {
        publish(name, data) { if (name === 'user:regionMove') { a.moves.push(`${data.sourceRegion} > ${data.targetRegion}`); receive(data); } },
        publishToNextModule(_m, name, data) { if (name === 'user:regionMove' && data?.targetRegion) a.here = data.targetRegion; },
    };
    a.glue = new SeedlingRegionGlue({
        eventBus: bus, getDispatcher: () => dispatcher, loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT, roomsKeyOf: roomsKeyOfLoad,
        getEvents: () => [], collectEvent: () => {}, getPanel: () => ({ _panelLog: (line) => a.lines.push(line) }),
        timers: { setInterval: () => 1, clearInterval: () => {} },
    });
    a.glue.start();
    const letGo = a.glue.binding.letGo.bind(a.glue.binding), onLoad = a.glue.binding.onLoadRegion.bind(a.glue.binding);
    a.glue.binding.letGo = () => { a.order.push('let go'); letGo(); };
    a.glue.binding.onLoadRegion = (p, o) => { a.order.push(`load ${p.region_id}`); return onLoad(p, o); };
    register({
        registerDispatcherReceiver: (_m, event, fn) => { if (event === 'user:regionMove') receive = fn; }, registerDispatcherSender: () => {},
        registerPublicFunction: (m, f, fn) => centralRegistry.registerPublicFunction(m, f, fn), registerEventBusPublisher: () => {},
    });
    await initialize('procgenPlayer', 0, {
        getEventBus: () => bus, getDispatcher: () => dispatcher, getLogger: () => ({ warn() {}, info() {}, error() {} }),
        getModuleFunction: (m, f) => (m === 'menuPanel' && f === 'isSkipMenuEnabled' ? () => a.skip : null),
    });
    a.bus = bus;
    a.move = (from, to, exitName = null) => dispatcher.publish('user:regionMove', { sourceRegion: from, targetRegion: to, exitName });
    /** The load's two events; gameState goes to the declared start between them. */
    a.load = (rules, source = 'a file') => {
        bus.publish(RAW_RULES_LOADED_EVENT, { source, rawJsonData: structuredClone(rules), selectedPlayerInfo: { playerId: '1' } });
        a.here = 'Menu';
        bus.publish('stateManager:rulesLoaded', {});
    };
    a.freshPage = () => a.glue.attachAdapter({ teleport: (t) => a.teleports.push([t.level, t.x, t.y]) });
    a.report = (level) => a.glue.adapter.onStateReport('level', level);
    /** The real world loaded, its page up and the player gone by the door into `level_2`. */
    a.inLevel2 = () => {
        a.load(WORLDS.real);
        a.freshPage();
        a.report(0);
        if (!a.skip) a.move('Menu', START, 'GameStart');
        a.report(levelOf(WORLDS.real, AWAY));
        expect([a.here, a.glue.binding.region]).toEqual([AWAY, AWAY]);
        for (const list of [a.moves, a.teleports, a.lines, a.order]) list.length = 0;
    };
    /** What a fresh page does after a load: it boots in level 0, takes the arrival it is sent, and the delivered rooms put it back to level 0. */
    a.pageComesUp = () => {
        a.freshPage();
        a.report(0);
        for (const [level] of [...a.teleports]) a.report(level);
        a.report(-1);
        a.report(0);
    };
    return a;
}
/** The same rooms and seed with two items exchanged: the panel re-mounts for it (`seedlingMountKey`'s placement). */
function otherPlacement(rules) {
    const copy = structuredClone(rules);
    const held = Object.values(copy.regions['1']).flatMap((r) => r.locations ?? []).filter((l) => l.item);
    const one = held[0], other = held.find((l) => l.item.name !== one.item.name);
    [one.item, other.item] = [other.item, one.item];
    return copy;
}
const nothingHeld = { region: null, world: null, pendingSpawn: null, pendingArrival: null };

describe('"Skip the menu" off, another world loaded with the player away from the start', () => {
    it.each(['generated', 'realOtherSeed'])('%s: the player is on the menu, no old arrival is sent, no move is made', async (name) => {
        const a = await app();
        a.inLevel2();
        a.load(WORLDS[name]);
        a.pageComesUp();
        expect({ here: a.here, moves: a.moves, teleports: a.teleports }).toEqual({ here: 'Menu', moves: [], teleports: [] });
        expect(a.glue.binding).toMatchObject(nothingHeld);
        expect(a.lines.filter((l) => /null/.test(l))).toEqual([]);
    });

    it('Play then goes by the menu into the new world\'s first room, and its arrival is swallowed', async () => {
        const a = await app();
        a.inLevel2();
        a.load(WORLDS.generated);
        a.pageComesUp();
        a.move('Menu', 'region_0_0', 'GameStart');
        expect([a.here, a.glue.binding.region, a.teleports.length]).toEqual(['region_0_0', 'region_0_0', 1]);
        a.report(a.teleports[0][0]);
        expect(a.moves).toEqual(['Menu > region_0_0']);
    });

    it('the same rooms and seed with another placement are another world: the game starts again there', async () => {
        const a = await app();
        a.inLevel2();
        a.load(otherPlacement(WORLDS.real), 'server:1:P1');
        a.pageComesUp();
        expect([a.here, a.moves, a.teleports]).toEqual(['Menu', [], []]);
    });

    it('the old page still up after the load: its doors move nobody, and nothing is said', async () => {
        const a = await app();
        a.inLevel2();
        a.load(WORLDS.generated);
        for (let frame = 0; frame < 20; frame += 1) { a.glue.adapter.onStateReport('playerPositionX', frame); a.glue.readPosition(); }
        for (const level of [0, 0, 0]) a.report(level);
        a.glue.adapter.onStateReport('pendingExit', '1|0|teleporter|0|128|2');
        expect([a.here, a.moves]).toEqual(['Menu', []]);
        expect(a.lines).toEqual([]);
    });

    it('a maze world between two Seedling worlds: the reset of the second still has a place to start from', async () => {
        const a = await app();
        a.inLevel2();
        const start = a.glue.binding.startSpawn({ set: null });
        a.load(WORLDS.maze);
        a.bus.publish('procgen:activeSubstrateChanged', { substrate: 'maze' });
        a.load(WORLDS.realOtherSeed);
        a.freshPage();
        a.report(0);
        expect(a.glue.binding).toMatchObject({ active: false, lastLevel: 0, pendingArrival: null }); // parked: the page's boot is heard, and moves nobody
        expect(start).toMatchObject({ level: 0 });
        expect(a.glue.binding.startSpawn({ set: null })).toEqual(start);
    });

    it('a maze world and back: the region stays the menu each time', async () => {
        const a = await app();
        a.inLevel2();
        a.load(WORLDS.maze);
        expect([a.here, a.moves]).toEqual(['Menu', []]);
        a.load(WORLDS.real);
        a.pageComesUp();
        expect([a.here, a.moves, a.teleports]).toEqual(['Menu', [], []]);
        expect(a.glue.binding).toMatchObject(nothingHeld);
    });
});

describe('controls: what stays as it was', () => {
    it('from the start level the region was right before too', async () => {
        const a = await app();
        a.load(WORLDS.real);
        a.freshPage();
        a.report(0);
        a.move('Menu', START, 'GameStart');
        a.moves.length = a.teleports.length = 0;
        a.load(WORLDS.generated);
        a.pageComesUp();
        expect([a.here, a.moves]).toEqual(['Menu', []]);
    });

    it.each([
        ['the same world loaded again', (a) => a.load(WORLDS.real)],
        ['rules reloaded in place', (a) => { a.load(WORLDS.real); a.bus.publish(RULES_RELOADED_IN_PLACE_EVENT, { pinned: false }); }],
        ['a Connect: the same rooms from a server', (a) => { a.load(WORLDS.real, 'server:1:P1'); a.bus.publish(CONNECTED_STATE_APPLIED_EVENT, {}); }],
    ])('%s: the player is on the menu: the game\'s place is kept, its doors move nobody, and leaving the menu starts it again', async (_name, again) => {
        const a = await app();
        a.inLevel2();
        const { world } = a.glue.binding;
        again(a);
        expect(a.glue.binding).toMatchObject({ region: AWAY, startRegion: START });
        expect(a.glue.binding.world).toBe(world);
        expect(a.order).toEqual([]);
        expect(a.glue.binding.active).toBe(false);
        a.report(0);
        expect([a.here, a.moves, a.teleports]).toEqual(['Menu', [], []]);
        a.move('Menu', START, 'GameStart');
        expect([a.here, a.glue.binding.active, a.teleports.map(([level]) => level)]).toEqual([START, true, [0]]);
    });

    it('"Skip the menu" on, the same world loaded again: the start hop goes as before, nothing is let go', async () => {
        const a = await app({ skip: true });
        a.inLevel2();
        a.load(WORLDS.real);
        expect(a.order).toEqual([`load ${START}`]);
        expect([a.here, a.glue.binding.region, a.teleports.length]).toEqual([START, START, 1]);
    });

    it('a fresh page without a load keeps its arrival', async () => {
        const a = await app();
        a.inLevel2();
        a.freshPage();
        expect(a.glue.binding.pendingSpawn).toMatchObject({ level: 2 });
        a.report(0);
        expect(a.teleports.map(([level]) => level)).toEqual([2]);
    });

    it.each(['generated', 'realOtherSeed', 'maze'])('"Skip the menu" on, %s: the old region is let go BEFORE the start hop, which holds', async (name) => {
        const a = await app({ skip: true });
        a.inLevel2();
        a.load(WORLDS[name]);
        expect(a.order[0]).toBe('let go');
        expect(a.order.filter((x) => x === 'let go').length).toBe(1);
        const hop = a.moves[0].split(' > ')[1];
        expect([a.moves.length, a.here]).toEqual([1, hop]);
        if (name === 'maze') return;
        expect(a.order).toEqual(['let go', `load ${hop}`]);
        expect(a.glue.binding).toMatchObject({ region: hop, startRegion: hop, arrivedByStartHop: true });
        a.freshPage();
        a.report(0);
        expect(a.teleports.at(-1)[0]).toBe(levelOf(WORLDS[name], hop));
        expect(a.here).toBe(hop);
    });
});

describe('letGo, field by field', () => {
    let fresh;
    beforeAll(() => { fresh = new SeedlingRegionBinding(); });
    // what the game page reported, what others own, what the next load clears itself, and counters
    const KEPT = ['_now', 'canPass', 'partition', 'active', 'baselineSeen', 'lastLevel', 'lastSpawn', 'returnSpawns', 'subRegions', 'startSet', 'startRegion', 'startWorld',
        'warnedLevels', 'warnedLinks', 'staleLandingReads', 'logicalMoves', 'restarts', 'skippedStartHops'];

    it('every field of the binding is either kept by name or as in a new binding', () => {
        const b = new SeedlingRegionBinding();
        for (const key of Object.keys(b)) b[key] = `old ${key}`;
        b.letGo();
        for (const key of Object.keys(fresh)) {
            if (KEPT.includes(key)) expect(b[key], key).toBe(`old ${key}`);
            else expect(b[key], key).toEqual(fresh[key]);
        }
        expect(KEPT.filter((key) => !Object.hasOwn(fresh, key))).toEqual([]);
    });

    it('a move inside a level that was under way does not swallow a load of the same name in the next world', async () => {
        const a = await app();
        a.inLevel2();
        a.glue.binding.pendingLogical = [{ region: 'region_0_0', at: Date.now() }];
        a.load(WORLDS.generated);
        a.pageComesUp();
        a.move('Menu', 'region_0_0', 'GameStart');
        expect(a.teleports.length).toBe(1);
    });
});

/**
 * A FRESHLY OPENED PAGE (⚖ the maintainer 2026-12-27, "First door"): "Skip the menu" off, no Seedling region ever entered, so the binding
 * is parked while the game page boots. The reports below are the two pages' own, in the order they were logged from page open.
 */
describe('a fresh page, "Skip the menu" off: the page boots while the player is on the menu', () => {
    const BOOT = [80, 128, 0], NO_GAME = [0, 0, -1];
    const PAGES = {
        'original engine': [BOOT, NO_GAME, BOOT],
        'JS version': [NO_GAME, BOOT, [80, 128, -1], BOOT],
        'JS version, map there at once': [BOOT, [80, 128, -1], BOOT],
    };
    const hear = (a, [x, y, level]) => {
        for (const [name, value] of [['playerPositionX', x], ['playerPositionY', y], ['level', level]]) a.glue.adapter.onStateReport(name, value);
    };
    const opened = async (reports, world = WORLDS.real) => {
        const a = await app();
        a.bus.publish('procgen:activeSubstrateChanged', null); // the page's own first world is not a Seedling one
        a.load(world);
        a.freshPage();
        a.lines.length = 0;
        for (const r of reports) hear(a, r);
        return a;
    };
    const FIRST_DOOR = 'level_94__r2c16';
    const firstDoor = (a) => hear(a, [288, 160, levelOf(WORLDS.real, FIRST_DOOR)]);

    it.each(Object.entries(PAGES))('%s: on the menu nobody is moved; then the start, and the first door leads on', async (_name, reports) => {
        const a = await opened(reports);
        expect([a.here, a.moves, a.teleports, a.lines]).toEqual(['Menu', [], [], []]);
        expect(a.glue.binding).toMatchObject({ active: false, baselineSeen: true, lastLevel: 0, lastSpawn: { x: 80, y: 128 }, pendingArrival: null });
        a.move('Menu', START, 'GameStart');
        expect(a.teleports).toEqual([[0, 80, 128]]);
        a.teleports.length = 0;
        firstDoor(a);
        expect(a.moves).toEqual([`Menu > ${START}`, `${START} > ${FIRST_DOOR}`]);
        expect(a.here).toBe(FIRST_DOOR);
        expect(a.teleports.map(([level]) => level)).not.toContain(0);
    });

    it('a door walked through on the menu moves nobody; leaving the menu puts the player to the start, and the next door leads on', async () => {
        const a = await opened(PAGES['original engine']);
        firstDoor(a);
        a.glue.adapter.onStateReport('pendingExit', '0|94|door|0|128|2');
        expect([a.here, a.moves, a.teleports, a.lines]).toEqual(['Menu', [], [], []]);
        expect(a.glue.binding).toMatchObject({ lastLevel: 0, lastSpawn: { x: 80, y: 128 }, pendingArrival: null });
        // the game stands in level 94, the binding holds level 0: the arrival's own report is no move, and swallows no later one
        a.move('Menu', START, 'GameStart');
        expect(a.teleports).toEqual([[0, 80, 128]]);
        hear(a, BOOT);
        expect([a.here, a.moves]).toEqual([START, [`Menu > ${START}`]]);
        firstDoor(a);
        expect([a.here, a.moves.at(-1)]).toEqual([FIRST_DOOR, `${START} > ${FIRST_DOOR}`]);
    });

    it.each([['no game yet', [NO_GAME]], ['nothing', []]])('a page that said only "%s" has not booted and gives no place to start from', async (_name, reports) => {
        const a = await opened(reports);
        expect(a.glue.binding).toMatchObject({ baselineSeen: false, lastLevel: null, lastSpawn: { x: null, y: null } });
        a.move('Menu', START, 'GameStart');
        expect(a.teleports).toEqual([]);
        hear(a, BOOT); // the page boots only now: its arrival is sent once
        expect(a.teleports).toEqual([[0, 80, 128]]);
    });

    /** The delivered rooms are in and the game is off, as on the JS page: what does the reset send? */
    const resetOf = async (a, start = { level: 0 }) => {
        const sent = [], lines = [];
        const delivery = { attachBot() { return this; }, deliver: () => ({ ok: true, chunks: 1, why: null }) };
        await runSeedlingRandomizerLoad({
            loaded: { tileSize: 16, set: { rooms: [{}], start }, delivery, checkBinding: {}, replaced: 0 },
            glue: { binding: a.glue.binding, setDelivery() {}, setCheckBinding() {} },
            overlay: { show() {}, hide() {}, setText() {} },
            teleport: (t) => sent.push([t.level, t.x, t.y]), log: (l) => lines.push(l),
            bot: (n) => (n === 'botStatus' ? JSON.stringify({ level: sent.length ? 0 : -1 })
                : JSON.stringify({ mobiles: sent.length ? [{ cls: 'Player', x: 88, y: 136 }] : [] })),
            waitFrame: async () => {}, sleep: async () => {},
        });
        return { sent, refused: lines.some((l) => /no position to reset to/.test(l)) };
    };

    it('JS version: the reset after the load has the page\'s boot position, and starts the game', async () => {
        const a = await opened(PAGES['JS version'].slice(0, 3));
        expect(a.glue.binding.startSpawn({ set: null })).toBeNull(); // no start region seen on this page
        expect(await resetOf(a)).toEqual({ sent: [[0, 80, 128]], refused: false });
    });

    it('JS version: with only "no game yet" heard the reset is refused, never sent to (0, 0)', async () => {
        const a = await opened([NO_GAME]);
        expect(await resetOf(a)).toEqual({ sent: [], refused: true });
    });

    it('a set that starts in another level and names no place there is refused, not given the boot level\'s place', async () => {
        const a = await opened(PAGES['JS version'].slice(0, 3));
        expect(await resetOf(a, { level: 47 })).toEqual({ sent: [], refused: true });
        expect(await resetOf(a, { level: 47, x: 48, y: 64 })).toMatchObject({ sent: [[47, 48, 64]] });
    });

    it('generated rooms on a fresh page: leaving the menu sends their first room\'s arrival at once', async () => {
        const a = await opened(PAGES['original engine'], WORLDS.generated);
        a.move('Menu', 'region_0_0', 'GameStart');
        expect([a.here, a.moves, a.teleports.length]).toEqual(['region_0_0', ['Menu > region_0_0'], 1]);
    });
});

it('the module declares that it listens to the raw load', () => {
    const intents = [];
    registerFlashPanel(new Proxy({}, { get: (_t, name) => (...args) => { if (name === 'registerEventBusSubscriberIntent') intents.push(args[0]); } }));
    expect(intents).toContain(RAW_RULES_LOADED_EVENT);
});
