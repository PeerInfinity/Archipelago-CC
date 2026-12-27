/**
 * ⚖ the maintainer 2026-12-27 (cbc203cd): "Exits between action nodes subregions are supposed to be free, but exits between
 * regions should cost as normal." A plain move into another region never starts; whoever plans one into the queue gets the
 * game's own paid move in front of it. Through the real queue, prices, start gate and runtime, on every committed world.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { LoopState } from '../loops/loopState.js';
import { CostDataManager } from '../loops/costDataManager.js';
import { levelBlocksOf } from '../loops/levelBlocks.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { ACTION_COMPLETED_EVENT } from '../shared/procgen/loopCustomActions.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistryEntry } from './actionNodesLibrary.js';
import { getActionNodesRuntime } from './actionNodesRuntime.js';
import { planLiveLoop } from './actionLoopBot.js';

const DIR = new URL('../../presets/', import.meta.url);
const WORLDS = readdirSync(DIR).filter((d) => d.startsWith('action_nodes_')).map((d) => {
    const seed = readdirSync(new URL(`${d}/`, DIR)).find((s) => s.startsWith('AP_'));
    return [d, JSON.parse(readFileSync(new URL(`${d}/${seed}/${seed}_rules.json`, DIR), 'utf8'))];
});
const POOL = 1e5;

beforeAll(() => {
    if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => { getActionNodesRuntime().unload(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world(doc) {
    const regions = doc.regions['1'];
    const sidecars = doc.preset_sidecars['1'];
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (sidecars[r] ? { substrate: sidecars[r].substrate, manaEnabled: true } : null));
    const subs = new Map();
    const bus = { subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; }, publish: (n, d) => (subs.get(n) ?? []).forEach((f) => f(d)) };
    const gs = new GameState(bus);
    const ls = new LoopState();
    const rt = getActionNodesRuntime();
    const checked = [];
    const send = (n, d) => { if (n === 'user:locationCheck') checked.push(d.locationName); if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, { sourceRegion: d.sourceRegion, exitName: d.exitName, fromLoop: true }); };
    const api = { getState: () => gs };
    for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'deductMana', 'clearPath', 'removePathEntry', 'updatePath', 'addLocationCheck', 'addCustomAction', 'getRegionXP', 'addRegionXP']) api[f] = (...a) => gs[f](...a);
    ls.setDependencies({ eventBus: bus, gameState: api, dispatcher: { publish: send, publishToNextModule: (_m, n, d) => send(n, d) },
        stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => ({ regions: new Map(Object.entries(regions)) }), getStartRegions: () => ['Menu'] } });
    const costs = new CostDataManager();
    costs.setCostData(doc.loop_costs['1']);
    ls.setCostDataManager(costs);
    ls._setLevels(levelBlocksOf({ rules: doc, playerId: '1', registry: substrateRegistry }));
    ls._resolveLoopStartRegion = () => 'Menu';
    ls.defaultBlockMode = 'playback';
    const ledger = new ResourceLedger();
    rt.setEnv({ publish: bus.publish, dispatch: () => {}, gameState: () => gs, ledger: () => ledger, collectEvent: () => {} });
    rt.unload();
    expect(rt.loadWorld(doc, '1')).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    bus.subscribe(ACTION_COMPLETED_EVENT, (d) => rt.onActionCompleted(d));
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.setLoopModeActive(true);
    gs.maxMana = gs.currentMana = POOL;
    const install = () => gs.setQueueStartRule({ start: () => 'Menu', end: () => ls.queueRouteEnd(), refused: () => {}, before: (r, p) => ls.movesBefore(r, p), shortWay: (steps) => ls.shortWay(steps) });
    install();
    const run = () => { let clock = 1000; ls.startProcessing(); for (let k = 0; k < 20000 && ls.isProcessing; k++) { clock += 100; ls._processFrame(clock); } };
    const placeOf = (id) => rt._placeOf(id);
    const exits = Object.entries(regions).flatMap(([from, r]) => r.exits.map((e) => ({ from, name: e.name, to: e.connected_region })))
        .filter(({ from, to }) => placeOf(from) >= 0 && placeOf(to) >= 0);
    return { gs, ls, rt, run, checked, exits, placeOf, install, start: rt.model.nodes[rt.model.startIndex].id, paid: () => POOL - gs.currentMana, bare: () => gs.setQueueStartRule({ start: () => 'Menu', refused: () => {} }) };
}
const enter = (w) => w.gs.updatePath(w.start, `Menu -> ${w.start}`, 'Menu');
const exitsQueued = (w) => w.gs.getPath().filter((e) => e.params?.exit).map((e) => e.params.exit);

describe.each(WORLDS)('%s', (_id, doc) => {
    it('a plain move starts inside the region the game stands in, and no other', () => {
        const w = world(doc);
        for (let at = 0; at < (w.rt.model.regions?.length || 1); at++) {
            if (w.rt.model.regioned) w.rt.at = at;
            for (const id of [...w.rt.model.nodes.map((n) => n.id), ...(w.rt.model.exits ?? []).map((x) => x.id)]) {
                const crosses = w.rt.model.regioned && w.placeOf(id) !== at;
                expect(w.rt.whyNotWalk(id)?.code ?? null, `${id} from ${at}`).toBe(crosses ? 'elsewhere' : null);
            }
        }
        for (const id of ['Menu', 'Case', 'nowhere']) expect(w.rt.whyNotWalk(id)).toBeNull();
    });

    it('from the start, every open exit: the queue holds the paid moves the planner takes, pays them, and the game stands there', () => {
        const first = world(doc);
        const from = first.exits.filter((e) => e.from === first.start);
        expect(from.length).toBeGreaterThan(0);
        for (const e of from) {
            const w = world(doc);
            enter(w);
            w.gs.updatePath(e.to, e.name, e.from);
            const route = w.rt.model.regioned ? w.rt.model.paths[w.rt.model.travelStart][w.placeOf(e.to)] : { moves: [], cost: 0 };
            expect(exitsQueued(w), e.name).toEqual(route.moves.map((m) => w.rt.model.exits[m].id));
            w.run();
            if (w.ls.lastActionRefusal) { expect(w.ls.lastActionRefusal.code, e.name).not.toBe('elsewhere'); continue; }
            expect(w.gs.getCurrentRegion(), e.name).toBe(e.to);
            expect(w.paid(), e.name).toBeCloseTo(route.cost);
            if (w.rt.model.regioned) expect(w.rt.at, e.name).toBe(w.placeOf(e.to));
        }
    });

    it('the Playback Bot\'s own loop meets no refusal', () => {
        const w = world(doc);
        const { path } = planLiveLoop({ model: w.rt.model, startRegion: 'Menu', unit: w.rt.poolUnit() });
        expect(path.length).toBeGreaterThan(1);
        w.gs.setPath(path);
        w.run();
        expect(w.ls.lastActionRefusal ?? null).toBeNull();
        expect(w.gs.getPath()).toHaveLength(path.length);
    });
});

describe.each(WORLDS)('%s: a check is earned by its action (⚖ the maintainer 2026-12-27, 688475b1)', (_id, doc) => {
    it('a plain check in the queue is refused, pays nothing and checks nothing: a node\'s, reached or not, and an answer of the Case', () => {
        const rooms = Object.entries(doc.regions['1']).filter(([r, v]) => doc.preset_sidecars['1'][r] && v.locations.length);
        expect(rooms.length).toBeGreaterThan(0);
        for (const [r, v] of rooms) {
            const w = world(doc);
            enter(w);
            w.gs.addLocationCheck(v.locations[0].name, r);
            expect(w.gs.getPath().at(-1)).toMatchObject({ type: 'locationCheck', sourceRegion: r });
            w.run();
            const node = w.rt.nodeIndex(r) !== undefined;
            expect(w.ls.lastActionRefusal, r).toMatchObject({ code: node ? 'check-by-action' : 'no-action' });
            expect([w.paid(), w.checked], r).toEqual([0, []]);
        }
    });

    it('a click for the queue queues the node\'s act; a location no action earns says so', () => {
        const w = world(doc);
        const queued = [];
        w.rt.setEnv({ ...w.rt.env, queueAct: (id) => { queued.push(id); return { ok: true }; } });
        const click = substrateRegistryEntry.loopSupport.queueCheck;
        const node = w.rt.model.nodes.find((n) => n.location);
        expect(click({ regionName: node.id })).toEqual({ ok: true });
        expect(click({ regionName: 'Case' })).toMatchObject({ ok: false, code: 'no-action', text: expect.stringContaining('No action earns this check') });
        expect(queued).toEqual([node.id]);
    });
});

describe('a world of several regions', () => {
    const doc = WORLDS.find(([, d]) => { const rt = getActionNodesRuntime(); rt.unload(); rt.loadWorld(d, '1'); return rt.model.regioned && rt.model.regions.length > 1; })[1];
    const crossing = (w) => w.exits.find((e) => e.from === w.start && w.placeOf(e.to) !== w.rt.model.travelStart && !w.rt.exit(e.to));

    /** The fewest exits from `from` to `to`, as the maps' route finder walks them. */
    const wayOf = (w, from, to) => {
        const came = new Map([[from, null]]);
        for (const at of came.keys()) for (const e of w.exits) if (e.from === at && !came.has(e.to)) came.set(e.to, e);
        const steps = [];
        for (let e = came.get(to); e; e = came.get(e.from)) steps.unshift({ sourceRegion: e.from, targetRegion: e.to, exitName: e.name });
        return steps;
    };

    it('⛓ a route to any node from any other pays the cheapest crossing once, nothing inside a region, and the queue goes on along it', () => {
        const w = world(doc);
        const nodes = w.rt.model.nodes.map((n) => n.id);
        const { paths } = w.rt.model;
        let shorter = 0;
        for (const a of nodes) for (const b of nodes) {
            if (a === b || !wayOf(w, a, b).length) continue;
            w.gs.clearPath();
            enter(w);
            const add = (steps) => { for (const s of w.gs.shortWay(steps)) w.gs.updatePath(s.targetRegion, s.exitName, s.sourceRegion); };
            add(wayOf(w, w.start, a));
            const before = exitsQueued(w).length;
            const way = wayOf(w, a, b);
            if (w.gs.shortWay(way).length < way.length) shorter += 1;
            add(way);
            const [from, to] = [w.placeOf(a), w.placeOf(b)];
            expect(exitsQueued(w).slice(before), `${a} to ${b}`).toEqual(from === to ? [] : paths[from][to].moves.map((m) => w.rt.model.exits[m].id));
            expect(w.ls.queueRoute().length, `${a} to ${b}: every entry fits`).toBe(w.gs.getPath().length);
            expect(w.gs.getPath().at(-1).destinationRegion).toBe(b);
        }
        expect(shorter).toBeGreaterThan(0);
    });

    it('a route from the start keeps its way into the world; outside Loop mode every route stays as it is', () => {
        const w = world(doc);
        const into = { sourceRegion: 'Menu', targetRegion: w.start, exitName: 'in' };
        const far = w.rt.model.nodes.map((n) => [into, ...wayOf(w, w.start, n.id)]).find((steps) => w.gs.shortWay(steps).length < steps.length);
        expect(w.gs.shortWay(far)[0]).toEqual(into);
        expect(w.gs.shortWay(far).at(-1).targetRegion).toBe(far.at(-1).targetRegion);
        w.gs.setLoopModeActive(false);
        expect(w.gs.shortWay(far)).toBe(far);
    });

    it('a move that names no exit starts to a node reached this loop, and to no other', () => {
        const w = world(doc);
        enter(w);
        w.run();
        const same = w.rt.model.nodes.map((n) => n.id).filter((id) => id !== w.start && w.placeOf(id) === w.rt.model.travelStart);
        const codes = same.map((id) => [w.rt.isReached(id), w.rt.gate({ type: 'regionMove', sourceRegion: same.find((x) => x !== id), destinationRegion: id, exitUsed: null }).ok]);
        for (const [reached, ok] of codes) expect(ok).toBe(reached);
        expect(new Set(codes.map(([r]) => r)).size).toBe(2);
    });

    it('a plain move across that is in the queue all the same is refused, pays nothing, and moves nobody', () => {
        const w = world(doc);
        w.bare();
        enter(w);
        const e = crossing(w);
        w.gs.updatePath(e.to, e.name, e.from);
        w.run();
        expect(exitsQueued(w)).toEqual([]);
        expect(w.ls.lastActionRefusal).toMatchObject({ code: 'elsewhere' });
        expect([w.gs.getCurrentRegion(), w.paid()]).toEqual([w.start, 0]);
    });

    it('a way that crosses and comes back pays both, and a second move inside the region pays nothing', () => {
        const w = world(doc);
        enter(w);
        const e = crossing(w);
        const near = w.exits.find((x) => x.from === w.start && x.to !== e.to && w.placeOf(x.to) === w.placeOf(e.to));
        w.gs.updatePath(e.to, e.name, e.from);
        w.gs.updatePath(near.to, 'inside', e.to);
        w.gs.updatePath(w.start, 'back', near.to);
        const there = [w.rt.model.travelStart, w.placeOf(e.to)];
        const ids = (a, b) => w.rt.model.paths[a][b].moves.map((m) => w.rt.model.exits[m].id);
        expect(exitsQueued(w)).toEqual([...ids(...there), ...ids(there[1], there[0])]);
    });

    it('a whole new path (a map\'s "from the start") has the paid moves too, and outside Loop mode nothing is added', () => {
        const w = world(doc);
        const e = crossing(w);
        const way = [{ sourceRegion: 'Menu', targetRegion: w.start, exitName: 'in' }, { sourceRegion: e.from, targetRegion: e.to, exitName: e.name }];
        w.gs.replacePath(way);
        expect(exitsQueued(w)).toHaveLength(w.rt.model.paths[w.rt.model.travelStart][w.placeOf(e.to)].moves.length);
        expect(w.gs.getPath().at(-1)).toMatchObject({ type: 'regionMove', destinationRegion: e.to });
        w.gs.setLoopModeActive(false);
        w.install();
        w.gs.replacePath(way);
        expect(exitsQueued(w)).toEqual([]);
    });

    it('a panel\'s click goes through an exit inside the region the game stands in, and through none out of it', () => {
        const w = world(doc);
        w.gs.setCurrentRegion(w.start);
        const seen = new Set();
        for (const e of w.exits.filter((x) => x.from === w.start)) {
            const inside = w.placeOf(e.to) === w.rt.at;
            seen.add(inside);
            expect(w.ls.exitIsFree(e.from, e.name), e.name).toBe(inside);
        }
        expect([...seen].sort()).toEqual([false, true]);
        const e = crossing(w);
        w.rt.at = w.placeOf(e.to); // the crossing is paid: the player's marker follows for free
        expect(w.ls.exitIsFree(e.from, e.name)).toBe(true);
    });
});
