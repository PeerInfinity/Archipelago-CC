/**
 * An Action Nodes world on the real queue: GameState, LoopState, prices, start gate and runtime, without a page.
 * `click(row, region)` and `clickExit(row, region, exitName)` are a click on what belongs to `region` in a block of the Regions
 * panel, `row` one of `rows()`: a place of several regions is one block. The new-loop
 * question is answered with `yes`, after `whileAsked()`; `asked` counts it, `routes` the route window.
 */
import { GameState } from '../../gameState/state.js';
import { LoopState } from '../../loops/loopState.js';
import { CostDataManager } from '../../loops/costDataManager.js';
import { levelBlocksOf } from '../../loops/levelBlocks.js';
import { dialogs } from '../../loops/askNewLoop.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { ACTION_COMPLETED_EVENT } from '../../shared/procgen/loopCustomActions.js';
import { ResourceLedger } from '../../resourceChannels/resourceLedger.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { substrateRegistryEntry } from '../actionNodesLibrary.js';
import { getActionNodesRuntime } from '../actionNodesRuntime.js';
import { performNode } from '../nodeClickAction.js';

const API = ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'deductMana', 'clearPath', 'removePathEntry', 'removeMoveAt', 'updatePath',
    'addLocationCheck', 'addCustomAction', 'insertCustomActionAt', 'changeMoveAt', 'insertMoveAt', 'setWayOut', 'getRegionXP', 'addRegionXP'];

export function queueWorld(doc, { pool = 1e5, yes = true } = {}) {
    if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);
    const regions = doc.regions['1'];
    const sidecars = doc.preset_sidecars['1'];
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (sidecars[r] ? { substrate: sidecars[r].substrate, manaEnabled: true } : null));
    const subs = new Map();
    const bus = { subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; }, publish: (n, d) => (subs.get(n) ?? []).forEach((f) => f(d)) };
    const gs = new GameState(bus);
    const ls = new LoopState();
    const rt = getActionNodesRuntime();
    const w = { doc, gs, ls, rt, loops: 0, asked: 0, routes: 0, yes };
    dialogs.open = (_text, onAnswer) => { w.asked += 1; w.whileAsked?.(); onAnswer(w.yes); return { close() {} }; };
    const send = (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, { sourceRegion: d.sourceRegion, exitName: d.exitName, fromLoop: true }); };
    ls.setDependencies({ eventBus: bus, gameState: { getState: () => gs, ...Object.fromEntries(API.map((f) => [f, (...a) => gs[f](...a)])) },
        dispatcher: { publish: send, publishToNextModule: (_m, n, d) => send(n, d) },
        stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => ({ regions: new Map(Object.entries(regions)) }), getStartRegions: () => ['Menu'] } });
    const costs = new CostDataManager();
    costs.setCostData(doc.loop_costs['1']);
    ls.setCostDataManager(costs);
    ls._setLevels(levelBlocksOf({ rules: doc, playerId: '1', registry: substrateRegistry }));
    ls._resolveLoopStartRegion = () => 'Menu';
    ls.defaultBlockMode = 'playback';
    const reset = ls._resetLoop.bind(ls);
    ls._resetLoop = (...a) => { w.loops += 1; rt.onLoopReset('test'); const r = reset(...a); gs.setCurrentRegion('Menu'); return r; };
    const ledger = new ResourceLedger();
    const deps = { runtime: rt, gameState: () => gs, loopState: () => ls, askRoute: () => { w.routes += 1; return ''; },
        dispatcher: { publish: (_n, d) => gs.updatePath(d.targetRegion, d.exitName, d.sourceRegion) } };
    rt.setEnv({ publish: bus.publish, dispatch: () => {}, gameState: () => gs, ledger: () => ledger, collectEvent: () => {},
        queueAct: (id, opts = {}) => performNode(deps, id, { panelId: 'list', ...opts }) });
    rt.unload();
    if (!rt.loadWorld(doc, '1')) throw new Error('the world was not loaded');
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    bus.subscribe(ACTION_COMPLETED_EVENT, (d) => rt.onActionCompleted(d));
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.setLoopModeActive(true);
    gs.maxMana = gs.currentMana = pool;
    ls.setAutoRestartQueue?.(false);
    gs.setQueueStartRule({ start: () => 'Menu', end: () => ls.queueRouteEnd(), refused: () => {}, before: (r, p) => ls.movesBefore(r, p),
        shortWay: (steps) => ls.shortWay(steps), drawnWay: () => ls.drawnWay(), drawn: () => ls.drawnWay(), levels: () => ls.levels(),
        inner: (entry) => ls.isInnerMove(entry) });

    w.exitsOf = (r) => regions[r]?.exits ?? [];
    /** The regions that are one place with `r`. */
    w.placeOf = (r) => ls.levels().partsOf(ls.levels().keyOf(r));
    /** Queue a move out of the place where the queue ends, by the exit of any of its regions that leads to `to`. */
    w.go = (...to) => { for (const t of to) { const at = gs.getLastRegionInPath() ?? 'Menu'; const from = [at, ...w.placeOf(at)].find((r) => w.exitsOf(r).some((x) => x.connected_region === t)); if (!from) throw new Error(`no exit ${at} -> ${t}`); gs.updatePath(t, w.exitsOf(from).find((x) => x.connected_region === t).name, from); } };
    w.act = (id) => performNode(deps, id, { panelId: 'card' });
    w.rows = () => ls.drawnWay().rows;
    w.click = (row, region) => ls.queueCheckAsAction({ regionName: region, locationName: 'any', loopBlock: row.block });
    w.clickExit = (row, region, exit) => { let ok; ls.editBlock(row.block.region, row.block.instance, { exit, part: region }, (x) => { ok = x; }); return ok; };
    /** The queue in words: `>room`, `act:node`, `wait`, a crossing by its id; `*` grey. */
    w.words = () => { const unfit = ls.unfitEntries(); return gs.getPath().map((e, i) => `${e.type === 'regionMove' ? `>${e.destinationRegion}` : e.actionName === 'wait' ? `wait${e.params.units}` : e.params.exit ?? e.params.nodeId}${unfit.has(i) ? '*' : ''}`).join(' '); };
    /** Play on until `stop()`, the queue's end or its loop's; `{at, code}`: where the queue was refused. */
    w.play = (stop = () => false) => {
        const { loops } = w;
        let clock = 1000;
        if (!ls.isProcessing) ls.startProcessing();
        for (let k = 0; k < 20000 && ls.isProcessing && w.loops === loops && !stop(); k += 1) { clock += 100; ls._processFrame(clock); }
        return ls.lastActionRefusal ? { at: ls.currentActionIndex, code: ls.lastActionRefusal.code } : null;
    };
    w.playedAt = (i) => ls.getActionQueue()[i]?.completed === true;
    return w;
}
