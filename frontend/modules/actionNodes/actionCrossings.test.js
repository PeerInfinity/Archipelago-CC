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
import { performNode } from './nodeClickAction.js';
import { ROUTE_ACCEPT, ROUTE_CANCEL } from './regionWords.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { boxOf, caseLogicOf, hasEffects, presentOf, visitLinksOf } from './mysteryCaseLogic.js';
import { dialogs } from '../loops/askNewLoop.js';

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
    for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'deductMana', 'clearPath', 'removePathEntry', 'updatePath', 'addLocationCheck', 'addCustomAction', 'insertCustomActionAt', 'changeMoveAt', 'insertMoveAt', 'setWayOut', 'getRegionXP', 'addRegionXP']) api[f] = (...a) => gs[f](...a);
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
    const install = () => gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e), refused: () => {}, before: (r, p) => ls.movesBefore(r, p), shortWay: (steps) => ls.shortWay(steps) });
    install();
    const run = () => { let clock = 1000; ls.startProcessing(); for (let k = 0; k < 20000 && ls.isProcessing; k++) { clock += 100; ls._processFrame(clock); } };
    const placeOf = (id) => rt._placeOf(id);
    const exits = Object.entries(regions).flatMap(([from, r]) => r.exits.map((e) => ({ from, name: e.name, to: e.connected_region })))
        .filter(({ from, to }) => placeOf(from) >= 0 && placeOf(to) >= 0);
    return { gs, ls, rt, run, checked, exits, placeOf, install, start: rt.model.nodes[rt.model.startIndex].id, paid: () => POOL - gs.currentMana, bare: () => gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), refused: () => {} }) };
}
const enter = (w) => w.gs.updatePath(w.start, `Menu -> ${w.start}`, 'Menu');
const exitsQueued = (w) => w.gs.getPath().filter((e) => e.params?.exit).map((e) => e.params.exit);

describe.each(WORLDS)('%s', (_id, doc) => {
    it('a plain move starts inside the region the game stands in, and no other', () => {
        const w = world(doc);
        for (let at = 0; at < (w.rt.model.regions?.length || 1); at++) {
            w.rt.at = at;
            for (const id of [...w.rt.model.nodes.map((n) => n.id), ...(w.rt.model.exits ?? []).map((x) => x.id)]) {
                const crosses = w.placeOf(id) !== at;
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
            if (w.placeOf(e.to) === w.placeOf(e.from)) { expect(w.gs.getPath(), `${e.name}: no move inside a region is queued`).toHaveLength(1); continue; }
            const route = w.rt.model.paths[w.rt.model.travelStart][w.placeOf(e.to)];
            expect(exitsQueued(w), e.name).toEqual(route.moves.map((m) => w.rt.model.exits[m].id));
            w.run();
            if (w.ls.lastActionRefusal) { expect(w.ls.lastActionRefusal.code, e.name).not.toBe('elsewhere'); continue; }
            expect(w.gs.getCurrentRegion(), e.name).toBe(e.to);
            expect(w.paid(), e.name).toBeCloseTo(route.cost);
            expect(w.rt.at, e.name).toBe(w.placeOf(e.to));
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
    it('a plain check in the queue pays nothing and checks nothing: refused where the player is, passed over in another region or the Case', () => {
        const rooms = Object.entries(doc.regions['1']).filter(([r, v]) => doc.preset_sidecars['1'][r] && v.locations.length);
        expect(rooms.length).toBeGreaterThan(0);
        for (const [r, v] of rooms) {
            const w = world(doc);
            enter(w);
            w.gs.addLocationCheck(v.locations[0].name, r);
            expect(w.gs.getPath().at(-1)).toMatchObject({ type: 'locationCheck', sourceRegion: r });
            w.run();
            const here = w.ls.blockNameOf(r) === w.ls.blockNameOf(w.start);
            expect([w.ls.lastActionRefusal?.code ?? null, [...w.ls.unfitEntries().keys()]], r).toEqual(here ? ['check-by-action', []] : [null, [1]]);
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
    const doc = WORLDS.find(([, d]) => { const rt = getActionNodesRuntime(); rt.unload(); rt.loadWorld(d, '1'); return rt.model.regions.length > 1; })[1];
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
            expect(w.placeOf(w.gs.getLastRegionInPath())).toBe(w.placeOf(b)); // the steps inside the region are no entries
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

    describe('a location click that puts its action in place of the whole queue', () => {
        const named = (w, name) => w.rt.model.nodes.filter((n) => n.location && w.rt.model.regions[w.placeOf(n.id)].id === name && n.after.some((c) => c.length === 1 && c[0] === w.rt.model.startIndex)).map((n) => n.id);
        /** `w` with the real click; `route` and `yes`: what the player answers the two windows. */
        const clicking = ({ route = ROUTE_ACCEPT, yes = true } = {}) => {
            const w = world(doc);
            const seen = { asked: [], loops: 0 };
            const reset = w.ls._resetLoop.bind(w.ls);
            w.ls._resetLoop = (...a) => { seen.loops += 1; w.rt.onLoopReset('test'); const r = reset(...a); w.gs.setCurrentRegion('Menu'); return r; };
            const deps = { runtime: w.rt, gameState: () => w.gs, loopState: () => w.ls, askRoute: (d) => { seen.asked.push(d.lines[0]); return Promise.resolve(route); },
                dispatcher: { publish: (_n, d) => w.gs.updatePath(d.targetRegion, d.exitName, d.sourceRegion) } };
            w.rt.setEnv({ ...w.rt.env, queueAct: (id, { from, write } = {}) => performNode(deps, id, { panelId: 'list', from, write }) });
            vi.spyOn(dialogs, 'open').mockImplementation((text, onAnswer) => { seen.asked.push('new loop'); onAnswer(yes); return { close() {} }; });
            const click = async (id, how) => { const r = w.ls.queueCheckAsAction({ regionName: id, locationName: 'x', how }); await new Promise((f) => { setTimeout(f, 0); }); return r; };
            return { ...w, seen, click, acts: () => w.gs.getPath().map((e) => (e.actionName === 'wait' ? 'wait' : e.params?.exit ?? e.params?.nodeId ?? e.destinationRegion)) };
        };

        it.each(['rebuild', 'start'])('%s: refused by the game, or No to the route: the queue, the loop and the player stay as they are', async (how) => {
            for (const [id, answers, asked] of [['Case', {}, []], ['found', {}, []], [null, { route: ROUTE_CANCEL }, [expect.stringContaining('is not where you are')]]]) {
                const w = clicking(answers);
                enter(w);
                w.gs.addCustomAction('act', { nodeId: named(w, 'quay')[0], label: 'x', regionName: named(w, 'quay')[0] });
                w.run();
                const [path, before] = [w.acts(), w.paid()];
                await w.click(id ?? named(w, 'yard')[0], how);
                expect([w.acts(), w.paid(), w.seen.loops, w.seen.asked], `${id}`).toEqual([path, before, 0, asked]);
            }
        });

        it('start: a made move goes only after a yes, asked once and after the route; then one new loop', async () => {
            for (const yes of [false, true]) {
                const w = clicking({ yes });
                enter(w);
                w.run();
                const path = w.acts();
                const node = named(w, 'yard')[0];
                await w.click(node, 'start');
                expect(w.seen.asked).toEqual([expect.stringContaining('is not where you are'), 'new loop']);
                expect(w.seen.loops).toBe(yes ? 1 : 0);
                expect(w.acts()).toEqual(yes ? [w.start, 'go_quay_yard', 'wait', node] : path);
            }
        });

        it('start: a queue that runs goes on with the new one; one that does not, waits', async () => {
            for (const running of [true, false]) {
                const w = clicking();
                enter(w);
                if (running) w.ls.startProcessing();
                await w.click(named(w, 'quay')[0], 'start');
                expect(w.ls.isProcessing, `${running}`).toBe(running);
            }
        });

        it('start: a paused queue stays paused after the yes; Resume runs the new one from its start', async () => {
            const w = clicking();
            enter(w);
            const [quay, town] = [named(w, 'quay')[0], named(w, 'town')[0]];
            await w.click(town);
            w.ls.startProcessing();
            for (let k = 0, clock = 1000; k < 20000 && w.gs.getCurrentRegion() !== w.start; k++) { clock += 100; w.ls._processFrame(clock); }
            w.ls.setPaused(true);
            await w.click(quay, 'start');
            expect([w.seen.asked.at(-1), w.seen.loops, w.acts(), w.ls.isPaused, w.ls.isProcessing]).toEqual(['new loop', 1, [w.start, quay], true, false]);
            w.ls.setPaused(false);
            expect([w.ls.isProcessing, w.ls.currentActionIndex]).toEqual([true, 0]);
        });

        it('start: no move made yet: not asked, no new loop, the new queue stands', async () => {
            const w = clicking();
            enter(w);
            enter(w);
            const [node] = named(w, 'quay');
            await w.click(node, 'start');
            expect([w.seen.asked, w.seen.loops, w.acts()]).toEqual([[], 0, [w.start, node]]);
        });

        it('⛓ rebuild and start plan from the start of a loop, not from where the queue ends: both directions', async () => {
            for (const how of ['rebuild', 'start']) {
                for (const done of [false, true]) {
                    const w = clicking();
                    enter(w);
                    const [quay] = named(w, 'quay');
                    const [town] = named(w, 'town');
                    await w.click(town);
                    expect(w.acts()).toEqual([w.start, 'go_quay_town', town]);
                    if (done) { w.run(); expect(w.rt.at).not.toBe(w.rt.model.travelStart); }
                    await w.click(quay, how);
                    expect(w.acts(), `${how} ${done}`).toEqual([w.start, quay]);
                    await w.click(town, how);
                    expect(w.acts(), `${how} ${done}`).toEqual([w.start, 'go_quay_town', town]);
                }
            }
        });

        it('after a queue that crossed, the queue cleared: a click adds the action', async () => {
            const w = clicking();
            enter(w);
            await w.click(named(w, 'town')[0]);
            w.run();
            w.ls.clearQueue();
            const [quay] = named(w, 'quay');
            expect(await w.click(quay)).toMatchObject({ ok: true });
            expect(w.acts()).toEqual([w.start, quay]);
        });
    });

    it('⛓ an exit click in a block of the Loops panel: the paid moves and the plain one are one way out, replaced as one (⚖ the maintainer 2026-12-28, b5f433af)', () => {
        const w = world(doc);
        const ways = w.exits.filter((e) => w.placeOf(e.from) === w.rt.model.travelStart && w.placeOf(e.to) !== w.rt.model.travelStart && !w.rt.exit(e.to));
        const inside = w.exits.find((e) => w.placeOf(e.from) === w.rt.model.travelStart && w.placeOf(e.to) === w.rt.model.travelStart);
        const block = w.ls.blockNameOf(w.start);
        const click = (e) => { let ok; w.ls.editBlock(block, 1, { exit: e.name, part: e.from }, (x) => { ok = x; }); return ok; };
        const paidFor = (e) => w.rt.model.paths[w.rt.model.travelStart][w.placeOf(e.to)].moves.map((m) => w.rt.model.exits[m].id);
        expect(new Set(ways.map((e) => w.placeOf(e.to))).size).toBeGreaterThan(1);
        for (const first of ways) for (const second of ways) {
            w.gs.clearPath();
            enter(w);
            expect(click(first)).toBe(true);
            expect([exitsQueued(w), w.gs.getPath().at(-1).destinationRegion]).toEqual([paidFor(first), first.to]);
            expect(click(second)).toBe(true);
            const why = `${first.name} then ${second.name}`;
            expect([exitsQueued(w), w.gs.getPath().at(-1).destinationRegion], why).toEqual([paidFor(second), second.to]);
            expect([w.gs.getPath().filter((e) => e.type === 'regionMove').length, w.ls.unfitEntries().size], why).toEqual([2, 0]);
            if (!inside) continue;
            click(inside); // free, and no way out
            expect([exitsQueued(w), w.ls.unfitEntries().size, w.gs.getPath().at(-1).destinationRegion], why).toEqual([paidFor(second), 0, second.to]);
        }
        w.run();
        expect(w.ls.lastActionRefusal ?? null).toBeNull();
    });

    it('⛓ the same while the block is played and the queue stands at one of its paid moves: it goes on with the new way out, and pays that one alone', () => {
        let tried = 0;
        const from = (w) => w.exits.filter((e) => w.placeOf(e.from) === w.rt.model.travelStart && w.placeOf(e.to) !== w.rt.model.travelStart && !w.rt.exit(e.to));
        const paidFor = (w, e) => w.rt.model.paths[w.rt.model.travelStart][w.placeOf(e.to)].moves.map((m) => w.rt.model.exits[m].id);
        const first = from(world(doc))[0];
        for (const second of from(world(doc))) for (const running of [true, false]) {
            const w = world(doc);
            if (paidFor(w, second).join() === paidFor(w, first).join()) continue;
            let asked = 0;
            vi.spyOn(dialogs, 'open').mockImplementation((_t, f) => { asked += 1; f(true); return { close() {} }; });
            const block = w.ls.blockNameOf(w.start);
            const click = (e) => w.ls.editBlock(block, 1, { exit: e.name, part: e.from });
            enter(w);
            click(first);
            let clock = 1000;
            const play = (stop) => { for (let k = 0; k < 20000 && w.ls.isProcessing && !stop(); k++) { clock += 10; w.ls._processFrame(clock); } };
            w.ls.startProcessing();
            play(() => w.ls.currentActionIndex === 1 && w.ls.getActionQueue()[1].progress > 0);
            const [why, loops, spent] = [`${first.name} then ${second.name}, running ${running}`, w.gs.loopResetCount, w.paid()];
            expect([w.ls.currentActionIndex, w.gs.getPath()[1].params.exit], why).toEqual([1, paidFor(w, first)[0]]);
            if (!running) w.ls.stopProcessing();
            click(second);
            expect([w.ls.currentActionIndex, w.ls.getActionQueue()[1].progress, w.gs.getPath()[1].params.exit], why).toEqual([1, 0, paidFor(w, second)[0]]);
            expect([w.ls.isProcessing, w.ls.isOffQueue(), w.gs.loopResetCount, asked], why).toEqual([running, false, loops, 0]);
            if (!running) w.ls.resumeProcessing();
            play(() => false);
            expect([w.ls.getActionQueue().every((a) => a.completed), w.placeOf(w.gs.getCurrentRegion()), w.ls.lastActionRefusal ?? null], why).toEqual([true, w.placeOf(second.to), null]);
            const whole = world(doc);
            enter(whole);
            whole.ls.editBlock(block, 1, { exit: second.name, part: second.from });
            whole.run();
            expect(w.paid() - spent, why).toBeLessThanOrEqual(whole.paid() + 0.001);
            tried += 1;
        }
        expect(tried).toBeGreaterThan(0);
    });

    it('a plain move across with no paid move before it does not fit: it pays nothing and moves nobody, nor does what stands behind it over there', () => {
        const w = world(doc);
        w.bare();
        enter(w);
        const e = crossing(w);
        w.gs.updatePath(e.to, e.name, e.from);
        const there = w.rt.model.nodes.find((n) => w.placeOf(n.id) === w.placeOf(e.to)).id;
        w.gs.addCustomAction('act', { nodeId: there, label: 'x', regionName: there });
        expect(w.gs.getPath()).toHaveLength(3);
        w.run();
        expect(exitsQueued(w)).toEqual([]);
        expect([w.ls.lastActionRefusal ?? null, [...w.ls.unfitEntries().keys()]]).toEqual([null, [1, 2]]);
        expect([w.gs.getCurrentRegion(), w.paid()]).toEqual([w.start, 0]);
        // Asked to start it all the same, the game says no.
        for (const entry of w.gs.getPath().slice(1)) expect(w.rt.gate(entry)).toMatchObject({ ok: false, code: 'elsewhere' });
    });

    const reachable = (w, place) => w.rt.model.nodes.find((n) => w.placeOf(n.id) === place && n.after.some((c) => c.length === 1 && c[0] === w.rt.model.startIndex)).id;
    const doIt = (w, id) => w.gs.addCustomAction('act', { nodeId: id, label: 'x', regionName: id });

    it('... and an action of the player\'s own region behind it is played and paid once, as if the move were not there', () => {
        const w = world(doc);
        w.bare();
        enter(w);
        const e = crossing(w);
        const [here, there] = [reachable(w, w.placeOf(w.start)), reachable(w, w.placeOf(e.to))];
        w.gs.updatePath(e.to, e.name, e.from);
        doIt(w, there);
        doIt(w, here);
        w.run();
        expect(w.ls.lastActionRefusal ?? null).toBeNull();
        expect(w.ls.getActionQueue().map((a) => a.completed)).toEqual([true, true, false, false]); // it goes in front of what doesn't fit
        expect(w.gs.getCurrentRegion()).toBe(w.start);
        const paid = w.paid();
        expect(paid).toBeGreaterThan(0);
        const only = world(doc);
        only.bare();
        enter(only);
        doIt(only, here);
        only.run();
        expect(paid).toBe(only.paid());
    });

    it('a second plain move to the node the player has come to by the paid way costs nothing more, moves nobody and ends the queue', () => {
        const run = (twice) => {
            const w = world(doc);
            enter(w);
            const e = crossing(w);
            w.gs.updatePath(e.to, e.name, e.from);
            if (twice) { w.gs.path.push({ ...w.gs.path.at(-1), instanceNumber: 2 }); w.gs.emitPathUpdated(); } // no click adds one
            w.run();
            return { e, end: [w.gs.getCurrentRegion(), w.rt.at, w.paid(), w.ls.isProcessing, w.ls.isOffQueue(), w.ls.lastActionRefusal ?? null], done: w.ls.getActionQueue().map((a) => a.completed) };
        };
        const [once, twice] = [run(false), run(true)];
        expect(once.end[0]).toBe(once.e.to);
        expect(once.end[2]).toBeGreaterThan(0);
        expect(twice.end).toEqual(once.end);
        expect(twice.done).toEqual([...once.done, true]);
        expect(once.done.every(Boolean)).toBe(true);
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

/** The small worlds with ONE region and no exit; a typed one with its export beside it. */
const ONE_REGION = ['effects-box', 'harbour-morning', 'learnt-box', 'visits-day'].map((id) => {
    const at = new URL('./fixtures/', import.meta.url);
    const read = (f) => JSON.parse(readFileSync(new URL(f, at), 'utf8'));
    const graph = read(`${id}.json`);
    if (!graph.mystery) return [id, compileActionGraph(graph).rules];
    const e = read(`${id}.visits.json`);
    return [id, compileActionGraph(graph, { seed: 1, caseLogic: caseLogicOf(e), casePresent: presentOf(e), caseBox: boxOf(e),
        caseLinks: hasEffects(e) ? { links: visitLinksOf(e, graph.start), visits: e } : null }).rules];
});

describe.each(ONE_REGION)('%s, a world with one region: its nodes are one block', (_f, doc) => {
    const act = (w, id) => w.gs.addCustomAction('act', { nodeId: id, label: id, regionName: id });
    const nodesOf = (w) => w.rt.model.nodes.map((n) => n.id).filter((id) => id !== w.start);
    const into = (w, id) => w.gs.updatePath(id, `Menu -> ${id}`, 'Menu');

    it('an action of every node, one behind the other with no move: all fit, in this order, in one block', () => {
        const w = world(doc);
        const ids = nodesOf(w);
        into(w, ids[0]);
        for (const id of ids) act(w, id);
        expect(w.ls.unfitEntries().size).toBe(0);
        expect(w.ls.queueRoute()).toEqual([0, ...ids.map((_, i) => i + 1)]);
        const place = w.rt.model.regions[0].name;
        expect([...w.ls.queueBlocks().indexToBlock.values()].map((b) => b.key)).toEqual(['Menu#1', ...ids.map(() => `${place}#1`)]);
    });

    it('two open nodes, the player still in the first: both are performed and paid', () => {
        const w = world(doc);
        const [a, b] = w.rt.model.nodes.filter((n, i) => i !== w.rt.model.startIndex && !w.rt.whyNotAct(n.id)).map((n) => n.id);
        into(w, a);
        act(w, a);
        act(w, b);
        w.run();
        expect(w.ls.lastActionRefusal ?? null).toBeNull();
        expect(w.ls.getActionQueue().map((e) => e.completed)).toEqual([true, true, true]);
        expect(w.rt.counts[w.rt.nodeIndex(b)]).toBe(1);
    });
});

it.each(WORLDS)('%s: the walk needs no other word for "one place": what the runtime calls so is one block', (_id, doc) => {
    const w = world(doc);
    const { keyOf } = w.ls.levels();
    const ids = [...w.rt.model.nodes, ...w.rt.model.exits].map((n) => n.id);
    for (const a of ids) for (const b of ids) expect(keyOf(a) === keyOf(b), `${a}, ${b}`).toBe(w.rt.samePlace(a, b));
});
