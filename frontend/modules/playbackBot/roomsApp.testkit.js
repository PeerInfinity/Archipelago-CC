/**
 * A small app with rooms for the Playback Bot, whose controller walks when its clock runs (fake timers: `run`). Levers open what is
 * behind them: `eventFirst.test.js` has the picture of `EXITS`.
 */
import { vi } from 'vitest';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { PlaybackBotUI, TARGET_SOURCES } from './playbackBotUI.js';

export const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const both = (...items) => ({ rule: 'And', children: items.map(has) });
export const LEVER = 'lever pulled', WHEEL = 'wheel turned', NOTCH = 'notch cut';
export const EXITS = {
    Menu: [['GameStart', 'Start']], Start: [['in', 'Hall'], ['deep', 'Shaft', has(LEVER)], ['gate', 'Vault', both(LEVER, WHEEL)]],
    Hall: [['drop', 'Cell'], ['hatch', 'Cell'], ['back', 'Start']], Cell: [], Shaft: [], Vault: [['out', 'Start']], Pit: [],
};
export const EVENTS = { [LEVER]: 'Cell', [WHEEL]: 'Shaft', [NOTCH]: 'Side' }; // Side: one row's own room
const PLACES = { 'Vault chest': 'Vault', 'Hall chest': 'Hall' };
function rulesOf({ flag = true, exits = EXITS, places = PLACES } = {}) {
    const regions = Object.fromEntries(Object.entries(exits).map(([name, list]) => [name, {
        exits: list.map(([exit, to, rule]) => ({ name: exit, connected_region: to, ...(rule ? { access_rule: rule } : {}) })),
        locations: [...Object.entries(places).filter(([, r]) => r === name).map(([l]) => ({ name: l, id: 1 })),
            ...Object.entries(EVENTS).filter(([, r]) => r === name).map(([e, side], tag) => ({ name: e, event: true, event_kind: 'game_state',
                event_id: `flag:${side}:${tag}`, item: { name: e }, side, across: [], obstacle: { level: side, tag, class: 'lever', x: tag, y: 0 } }))],
    }]));
    return { regions: { 1: regions }, start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: flag } },
        preset_sidecars: { 1: Object.fromEntries(Object.keys(regions).filter((r) => r !== 'Menu').map((r) => [r, { substrate: 'maze' }])) } };
}

/**
 * `on(app, target)`: what the room does with a target instead of the walk (true = it did something); `route(from, to)`: a walk the
 * planner believes in; `found`: Discovery mode, with these regions discovered; `hears` false: a controller without `hasGoal` (Seedling's).
 */
export function makeApp({ start = 'Start', sphere = ['Vault chest'], flag = true, exits = EXITS, loop = false, on = () => false, route = () => null, places = PLACES, found = null, hears = true } = {}) {
    const rules = rulesOf({ flag, exits, places }), regions = new Map(Object.entries(rules.regions[1]));
    const app = { here: start, moves: [], checked: [], pulled: [], tiles: [], restarts: 0, loop, moving: false };
    const staticData = { regions };
    const snapshot = () => ({ inventory: Object.fromEntries(app.pulled.map((e) => [e, 1])), checkedLocations: [...app.checked, ...app.pulled], flags: [], events: [] });
    const open = (rule) => !rule || evaluateRule(rule, createSnapshotInterface(snapshot(), staticData)) === true;
    const move = app.move = (to, exitName = null) => {
        const sourceRegion = app.here;
        app.moves.push(`${sourceRegion} > ${to}`);
        app.here = to;
        found?.add(to);
        app.moving = true;
        try { app.bot.onRegionMove({ sourceRegion, targetRegion: to, exitName }); } finally { app.moving = false; }
    };
    const findPathWithExits = (from, to) => {
        const believed = route(from, to);
        if (believed) return believed;
        const queue = [[{ region: from, exitUsed: null }]], seen = new Set([from]);
        for (const path of queue) {
            const here = path.at(-1).region;
            if (here === to) return { steps: path, length: path.length - 1 };
            for (const e of regions.get(here).exits) if (!seen.has(e.connected_region) && open(e.access_rule)) { seen.add(e.connected_region); queue.push([...path, { region: e.connected_region, exitUsed: e.name }]); }
        }
        return null;
    };
    let target = null, timer = null;
    const go = () => { clearTimeout(timer); timer = setTimeout(() => {
        const t = target;
        target = null;
        if (!t || on(app, t)) return;
        if (t.kind === 'tile') app.tiles.push(`${app.here} ${t.x},${t.y}`);
        else if (t.kind === 'exit') move(regions.get(app.here).exits.find((e) => e.name === t.name).connected_region, t.name);
        else if (EVENTS[t.name]) { app.pulled.push(t.name); app.moves.push(t.name); app.bot.onSnapshotUpdated(); }
        else { app.checked.push(t.name); app.bot.onLocationCheck({ locationName: t.name }); }
    }, 10); };
    const controller = {
        play: go, step: go, instant: go, stop() { clearTimeout(timer); /* a pause: the target stays */ }, reset() {}, setRate() {}, setInstant() {}, lastRefusal: null,
        ...(hears ? { hasGoal: (r) => (r === app.here ? target !== null : undefined) } : {}),
        walkTo: (t) => { if (app.refuse?.(app, t)) return false; target = t; return true; },
    };
    app.bot = new PlaybackBotUI({
        getSphereData: () => sphere.map((name, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [name] })),
        getStaticData: () => staticData, getRulesJson: () => rules, isLoopModeActive: () => app.loop,
        getActiveController: () => (app.here === 'Menu' ? null : controller), pathFinder: { findPathWithExits },
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: snapshot }, getCurrentRegion: () => app.here,
        discovery: found && {
            isActive: () => true, ruleHolds: (rule) => open(rule), contentSettings: () => ({}),
            state: () => ({ isRegionDiscovered: (n) => found.has(n), isExitDiscovered: (n) => found.has(n), isLocationDiscovered: (n) => found.has(places[n]) }),
        },
        restart: () => { app.restarts += 1; move('Menu'); move('Start', 'GameStart'); return { mode: 'world', target: 'Menu' }; },
    });
    app.controller = controller;
    if (found) app.bot.setTargetSource(TARGET_SOURCES.discovery);
    return app;
}
export const run = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
