/**
 * nes-maze-rom S21: the maze panel's walker on the real ROM, through the NES view's own adapter, against the same walker on the
 * maze engine: the same goals in the same order end in the same rooms, with the same checks and moves told, once each.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import * as gameState from '../gameState/singleton.js';
import { obstacleEventsOpened } from '../mazeRoom/mazeObstacleEvents.js';
import { MazeRoomVisualizer, roomKeyOf } from '../mazeRoom/mazeRoomVisualizer.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { blockFixtureRules } from '../nesRom/blockWorld.testkit.js';
import { strikeFixtureRules } from '../nesRom/itemActionWorld.testkit.js';
import { pullFixtureRules } from '../nesRom/pullWorld.testkit.js';
import { WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { bigRoom, pictureRules } from '../nesRom/scroll.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';
import { NesMazeView } from './nesMazeView.js';

await loadJsnes();
const rel = loadEngineRelease();
const WORLDS = { ...blockFixtureRules(), ...strikeFixtureRules(), ...pullFixtureRules(), scroll: pictureRules(bigRoom(30, 9), 'walk'),
    ...Object.fromEntries(WAYS.map((w) => [w.name, refusedExitRules(w)])) };

/** The walker and a small app that says yes, unless `gate` has a reason, or `takes` is false for a check. `nes`: on the ROM. */
function app(rules, rom, nes, gate = () => true, takes = () => true) {
    const { input } = rom.packed, worldOf = (region) => input.rooms.get(input.carrier?.get(region) ?? region) ?? null;
    const itemOf = new Map(Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l.item?.name])));
    const a = { told: [], region: null, inventory: new Map(), checked: new Set(), presses: 0, events: [] };
    const collect = (name) => { a.events.push(name); a.v.noteHeldEvent(name); };
    let s = null, view = null, news = false, refused = [];
    const got = (name) => {
        if (!takes(name)) { a.told.push(`refused ${name}`); refused.push(name); news = true; return; }
        a.told.push(`check ${name}`);
        a.checked.add(name);
        const item = itemOf.get(name) ?? name;
        a.inventory.set(item, (a.inventory.get(item) ?? 0) + 1);
        news = true;
    };
    const tell = () => {
        if (!news) return;
        news = false;
        a.v.onApSnapshot();
        s?.applySnapshot({ inventory: Object.fromEntries(a.inventory), checkedLocations: [...a.checked] });
        for (const name of refused.splice(0)) a.v.settleCheck(name, { refused: true });
    };
    a.session = () => s;
    const move = (from, to) => {
        a.told.push(`move ${from}>${to}`);
        const world = worldOf(to);
        if (!world) return;
        const same = world === worldOf(a.region);
        a.region = to;
        if (same) { a.v.setRegion(to); return; }
        const back = [...world.exits.values()].find((e) => e.targetRegion === from);
        a.v.setWorld(world, to, { spawnAt: back ? { x: back.x, y: back.y } : { ...world.entrance } });
        s?.follow({ region: to, ...a.v.getState().player_pos });
    };
    a.v = new MazeRoomVisualizer({
        romDrive: () => view, apState: () => a, checkHolds: (name) => takes(name), exitGate: () => (exit) => gate(exit),
        // the JS view reports what a step opened (`_reportOpenedObstacles`); the ROM's session tells its own
        onStep: (w, before, after) => { if (nes) a.told.push('VIEW onStep'); for (const e of obstacleEventsOpened(w, before, after)) if (!a.events.includes(e)) collect(e); }, // once, as its collector
        onLocationCheck: (name) => got(name), onExitCross: (exit, from) => move(from, exit.targetRegion),
        onRegionCross: (c) => move(c.sourceRegion, c.targetRegion),
    });
    if (nes) {
        vi.spyOn(gameState, 'getGameStateSingleton').mockReturnValue({ getCurrentRegion: () => a.region, isLoopModeActive: false });
        view = Object.assign(Object.create(NesMazeView.prototype), { walk: null, running: false, getResetPlace: () => null,
            getDispatcher: () => ({ publish: (event, d) => { a.told.push(`VIEW ${event}`); if (event === 'user:regionMove') move(d.sourceRegion, d.targetRegion); else got(d.locationName); } }),
            draw() {}, _renderStatus() {}, _say() {}, start() { this.running = true; } });
        const adapter = view._app();
        s = view.session = createNesMazeSession({ rom: rom.bytes, built: rom, layout: rel.layout,
            app: { ...adapter, collectEvent: collect, remember: () => true, remembered: () => false } });
        const { press } = s.reader();
        s.reader().press = (...args) => { a.presses += 1; press(...args); };
    }
    a.region = startOf(rom);
    a.v.setWorld(worldOf(a.region), a.region);
    s?.follow({ region: a.region, ...a.v.getState().player_pos });
    a.rest = () => { for (let i = 0; i < 900 && !(s.reader().canRead() && !a.v._romWalk.asked); i++) s.frame(); };
    if (s) a.rest();
    a.go = ({ x, y }) => {
        const n = a.told.length, room = worldOf(a.region);
        a.v.walkToTile({ x, y });
        for (let i = 0; i < 300 && a.v.getState().target && !a.v.isStuck(); i++) { a.v.step(); if (s) a.rest(); tell(); if (s) a.rest(); }
        return { goal: `${x},${y}`, told: a.told.slice(n), stuck: a.v.isStuck(), left: worldOf(a.region) !== room, at: `${a.region} ${roomKeyOf(a.v._state)}` };
    };
    /** Some cells of the room, then its checks and exits. */
    a.own = () => { // its own goals, as ▶: how many steps until it has none left
        a.v.pickOwnGoals();
        let i = 0;
        for (; i < 400 && !a.v.isCompleted() && !a.v.isStuck(); i++) { a.v.step(); if (s) a.rest(); tell(); if (s) a.rest(); }
        return i;
    };
    a.goals = () => {
        const w = worldOf(a.region);
        const keys = [...(w.itemLocationNames?.keys() ?? []), ...[...w.exits.values()].map((e) => `${e.x},${e.y}`)];
        const cells = Array.from({ length: w.width * w.height }, (_, i) => `${i % w.width},${Math.floor(i / w.width)}`).filter((_, i) => i % 4 === 1);
        return [...cells, ...keys].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; });
    };
    return a;
}
const startOf = (rom) => { const m = rom.manifest, e = m.entrances.find((x) => x.id === m.start_entrance); return m.regions.find((r) => r.id === e.region).name; };
/** Every goal of the room, then those of the room the walk is in by then, three rooms long. */
function tour(a) {
    const out = [];
    for (let k = 0; k < 3; k++) {
        for (const goal of a.goals()) {
            const leg = a.go(goal);
            out.push(leg);
            if (leg.left) break;
        }
    }
    return out;
}
afterEach(() => vi.restoreAllMocks());

let withEvents = 0;
describe('the walk on the ROM ends as the walk on the maze engine', () => {
    it.each(Object.entries(WORLDS))('%s', (_name, rules) => {
        const rom = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
        const j = app(rules, rom, false), js = tour(j), a = app(rules, rom, true), nes = tour(a);
        expect(js.length).toBeGreaterThan(0);
        expect(nes).toEqual(js);
        expect(a.told.filter((t) => t.startsWith('VIEW'))).toEqual([]);
        expect([...a.events].sort()).toEqual([...j.events].sort()); // an opened obstacle's event: neither lost nor told twice
        withEvents += j.events.length > 0;
        const log = (q) => q.v.getState().log.map(({ events, ...e }) => e);
        expect(log(a)).toEqual(log(j));
        // one press a step, and two for a step the room refuses: planned again once, then stuck
        const refused = log(j).filter((e) => e.type === 'blocked' && e.input !== undefined && e.input !== null).length;
        expect(a.presses).toBe(log(j).filter((e) => e.type === 'step').length + 2 * refused);
    });

    it('and some of these worlds have an obstacle whose event is told', () => expect(withEvents).toBeGreaterThan(0));

    it.each(WAYS)('$name, refused by the gate: stuck beside it for the same reason, one press', (way) => {
        const rules = refusedExitRules(way), rom = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
        const ends = [false, true].map((nes) => {
            const a = app(rules, rom, nes, () => 'the gate says no'), [x, y] = [5, 4];
            const leg = a.go({ x, y });
            return [leg, a.v.getState().log.filter((e) => e.type === 'blocked').map((e) => e.description), a.told.filter((t) => t.includes('Out'))];
        });
        expect(ends[1]).toEqual(ends[0]);
        expect(ends[0][0].stuck).toBe(true);
        expect(ends[0][2]).toEqual([]);
    });
});

/** walker-refused-check (⚖ the maintainer 2026-12-22): the ROM tells of a check once; the walk tells the app of a refused one again. */
describe('a check the app refused, on the ROM as on the maze engine', () => {
    const rules = pictureRules(['########', '#P.k..X#', '########'], 'refused check');
    const rom = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
    const CHECK = 'Small Key @ 3,1', [FIRST, START, LAST] = [{ x: 3, y: 1 }, { x: 1, y: 1 }, { x: 5, y: 1 }];
    /** Both views, the app giving that check only while `holds()`; `then(a)` on each. */
    const both = (holds, then) => [false, true].map((nes) => then(app(rules, rom, nes, () => true, (name) => name !== CHECK || holds())));

    it('refused, and its rule holds later: the next walk onto it has it given, once; the ROM gets the item once, also after a Reset', () => {
        let holds;
        const ends = both(() => holds, (a) => {
            holds = false;
            const legs = [a.go(FIRST), a.go(START), a.go(LAST)];
            holds = true;
            legs.push(a.go(START), a.go(LAST), a.go(START));
            const s = a.session();
            if (s) {
                const counted = () => [s.itemCounts(), [...s.reader().readRoom().inventory.values()]];
                a.rest();
                const before = counted();
                expect(before).toEqual([{ done: 1, total: 1 }, [1]]);
                for (const again of ['powerCycle', 'reset']) {
                    s[again]();
                    a.rest();
                    for (let i = 0; i < 120; i++) s.frame();
                    expect([again, counted()]).toEqual([again, before]);
                }
            }
            return [legs, a.told, [...a.checked]];
        });
        expect(ends[1]).toEqual(ends[0]);
        expect(ends[0].slice(1)).toEqual([[`refused ${CHECK}`, `check ${CHECK}`], [CHECK]]);
    });

    it.each([['never holds', false], ['holds later', true]])('its rule %s: the walker with its own goals ends, after as many steps in both views', (_n, later) => {
        let holds;
        const ends = both(() => holds, (a) => {
            holds = false;
            const rounds = [a.own(), a.own()];
            holds = later;
            a.inventory.set('something new', 1);
            a.v.onApSnapshot();
            rounds.push(a.own(), a.own());
            return [rounds, a.told, a.v.isCompleted()];
        });
        expect(ends[1]).toEqual(ends[0]);
        expect(ends[0][1]).toEqual([`refused ${CHECK}`, 'check Goal @ 6,1', ...(later ? [`check ${CHECK}`] : [])]);
        expect(ends[0][2]).toBe(true);
    });
});
