/**
 * The real Playback Bot with the real maze panel in the committed Seedling playthrough maze (`loopModeRig.testkit.js`), wired as the
 * app wires them: the bot hears every region move and check, plans its routes by the rules over what is held, and sends its targets
 * to the panel's controller.
 */
import { vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { gameStatePlaceNames } from '../procgenCore/eventRoute.js';
import { initialize, register, setActivePanel } from '../playbackBot/index.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { PathFinder } from '../shared/pathfinder.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { substrateRegistryEntry as mazeEntry } from './mazeRoomLibrary.js';
import { PARTS, regions, rules } from './playthroughMaze.testkit.js';

export const EVENTS = gameStatePlaceNames(regions);
export const itemOf = (name) => Object.values(regions).flatMap((r) => r.locations).find((l) => l.name === name)?.item?.name;
/** Every item of the pool; with `events` false, none of the items an opened obstacle gives. */
export const allItems = ({ events = true } = {}) => {
    const given = new Set([...EVENTS].map(itemOf));
    return Object.fromEntries(Object.entries(rules.items['1']).filter(([n]) => n !== 'Goal' && (events || !given.has(n))).map(([n, i]) => [n, i.max_count ?? 9]));
};
/** What the state manager knows of `world`. */
export function staticDataOf(world) {
    const own = world.regions['1'];
    const locations = new Map(Object.entries(own).flatMap(([r, { locations: here }]) => here.map((l) => [l.name, { ...l, parent_region: r }])));
    return { locations, regions: new Map(Object.entries(own)), items: world.items['1'], playerId: '1' };
}
export const regionOf = (name) => Object.keys(regions).find((r) => regions[r].locations.some((l) => l.name === name));

/** @param cover the maze's cover follows the player (procgenPlayer's news before gameState's), and the bot hears of the regions by its own module
 *  @param slot whether the controller has `wayTo`: without it the bot goes part by part, as before it was there */
export async function botInMaze({ view = 'js', start, held = {}, goals, slot = true, world = rules, discovery = null, restart = null, loop = false, cover = false }) {
    const staticData = staticDataOf(world), graph = world.regions['1'];
    const R = await makeRig(world, { view, start, held });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => staticData);
    const sent = [], controller = R.p.getPlaybackController(), asked = { n: 0 };
    const played = {
        ...controller,
        walkTo: (t) => { sent.push(`${t.kind} ${t.name ?? `${t.x},${t.y}`}`); return controller.walkTo(t); },
        wayTo: slot ? (t) => { asked.n += 1; return controller.wayTo(t); } : undefined,
    };
    // the state manager's word for the regions: every one that the open exits lead to
    const holds = (rule) => !rule || evaluateRule(rule, createSnapshotInterface(R.snap, staticData)) === true;
    const reachable = (...from) => {
        const reached = new Set(from);
        for (const r of reached) for (const e of graph[r].exits) if (holds(e.access_rule)) reached.add(e.connected_region);
        return reached;
    };
    const snapshot = () => {
        const reached = reachable('Menu', start);
        return { ...R.snap, regionReachability: Object.fromEntries(Object.keys(graph).map((r) => [r, reached.has(r) ? 'reachable' : 'unreachable'])) };
    };
    // the app refuses a check that the rules don't allow yet, from the start of the world
    const refused = (name) => {
        const [region, { locations }] = Object.entries(graph).find(([, r]) => r.locations.some((l) => l.name === name));
        return !holds(locations.find((l) => l.name === name).access_rule) || !reachable('Menu').has(region);
    };
    const pathFinder = new PathFinder({ getStaticData: () => staticData, getLatestStateSnapshot: snapshot, getEffectiveBidirectionalSetting: () => ({ assumeBidirectional: false }) });
    const receive = {};
    const go = (d) => { if (cover) receive['user:regionMove'](d); else { R.move(d); bot.onRegionMove(d); } };
    const bot = new PlaybackBotUI({
        getSphereData: () => goals.map((name, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [name] })),
        getStaticData: () => staticData, getRulesJson: () => world, pathFinder, getActiveController: () => played, discovery,
        isLoopModeActive: () => loop && R.gs.isLoopModeActive, getCurrentRegion: () => R.gs.getCurrentRegion(), restart: restart ? () => restart(R, go) : null,
        stateManagerProxy: { pingWorker: () => new Promise((r) => { setTimeout(r, 20); }), getLatestStateSnapshot: () => ({ ...R.snap,
            locationReachability: Object.fromEntries(goals.map((n) => [n, R.snap.checkedLocations.includes(n) ? 'checked' : refused(n) ? 'unreachable' : 'reachable'])) }) },
        publish: (event, d) => { if (event === 'user:regionMove') go(d); },
    });
    const { dispatcher } = R.p.constructor.moduleApis, { publish } = dispatcher;
    dispatcher.publish = (event, d) => {
        const before = R.gs.getCurrentRegion();
        if (cover && event === 'user:regionMove') { go(d); return; }
        if (event.endsWith(':locationCheck') && refused(d.locationName)) R.log.push(`REFUSED ${d.locationName}`);
        else publish(event, d);
        if (event === 'user:regionMove') { if (R.gs.getCurrentRegion() !== before) bot.onRegionMove(d); } else if (event.endsWith(':locationCheck')) bot.onLocationCheck(d);
    };
    let offModule = null;
    if (cover) {
        R.p._inactiveOverlay = { setVisible() {}, update() {} };
        R.p.rootElement.style = {};
        const set = R.gs.setCurrentRegion.bind(R.gs);
        R.gs.setCurrentRegion = (region, more) => {
            R.p._activeSubstrate = PARTS.includes(region) ? { componentType: mazeEntry.panelComponentType } : null;
            R.p._updateInactiveOverlay();
            return set(region, more);
        };
        register({ registerPanelComponent() {}, registerEventBusPublisher() {}, registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; } });
        setActivePanel({ getBot: () => bot });
        offModule = await initialize('playbackBot', 0, { getEventBus: () => eventBus, getDispatcher: () => ({ publishToNextModule: (_m, event, d) => { if (event === 'user:regionMove') R.move(d); } }) });
    }
    const on = cover ? {} : { 'stateManager:snapshotUpdated': () => bot.onSnapshotUpdated(), 'playback:walkFailed': (d) => bot.onWalkFailed(d) };
    for (const [e, f] of Object.entries(on)) eventBus.subscribe(e, f, 'test');
    const { close } = R;
    return Object.assign(R, {
        bot, sent, asked, controller,
        /** Run until `done()` or `ms` are over, in steps of `by`. */
        until: async (done, ms = 60000, by = 50) => { for (let t = 0; t < ms && !done(); t += by) await R.run(by); return !!done(); },
        /** In through `door` (`doorInto`), and the room loaded. */
        async come(door) { await R.enter(door.sourceRegion); R.move(door); await R.run(1500); R.log.length = 0; },
        has: (name) => R.snap.checkedLocations.includes(name),
        way: () => R.log.filter((l) => /^(MOVE|CHECK|OPEN|REFUSED)/.test(l)),
        close: () => { bot.stop(); offModule?.(); if (cover) setActivePanel(null); for (const [e, f] of Object.entries(on)) eventBus.unsubscribe(e, f, 'test'); close(); },
    });
}
