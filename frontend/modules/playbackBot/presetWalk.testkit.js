/**
 * A committed world played by the real bot in node, without rooms: every check and every move lands at once (the world's own rules decide
 * what is in reach and which items come). For rows about the ORDER of the walk; what a room's walker does is not in it.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { creditsOfHop, gameStateEventsOf } from '../procgenCore/eventRoute.js';
import { restartTargetFor } from '../procgenCore/restartRoute.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { PlaybackBotUI } from './playbackBotUI.js';

const PRESETS = new URL('../../presets/', import.meta.url);
/** The first committed world of `game` that has a sphere log: its rules, and the log as the bot gets it. Without any log, its places as listed. */
export function presetOf(game) {
    const ids = readdirSync(new URL(`${game}/`, PRESETS)).filter((n) => n.startsWith('AP_')).sort();
    const fileOf = (id, tail) => new URL(`${game}/${id}/${id}${tail}`, PRESETS);
    const id = ids.find((n) => existsSync(fileOf(n, '_sphere_log.jsonl'))) ?? ids[0];
    const file = (tail) => fileOf(id, tail);
    const read = (tail) => readFileSync(file(tail), 'utf8');
    const rules = JSON.parse(read('_rules.json'));
    if (!existsSync(file('_sphere_log.jsonl'))) {
        const names = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).filter((l) => l.id !== null && l.id !== undefined).map((l) => l.name);
        return { rules, sphere: [{ sphereIndex: '0', locations: names }] };
    }
    const rows = read('_sphere_log.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.type === 'state_update');
    return { rules, sphere: rows.map((r) => ({ sphereIndex: String(r.sphere_index),
        locations: r.player_data?.['1']?.sphere_locations ?? r.player_data?.['1']?.new_locations ?? [] })).filter((r) => r.locations.length) };
}

/** `Bot`: the class to play with. `here`: where the player stands, else the start. `picks`: the places in the order they were checked. */
export function walkPreset({ rules: loaded, sphere }, { order, here = null, Bot = PlaybackBotUI, limit = 20000 } = {}) {
    const rules = { ...loaded, preset_sidecars: {} };
    const regions = new Map(Object.entries(rules.regions['1']).map(([name, r]) => [name, { ...r, name }]));
    const locations = new Map([...regions].flatMap(([region, r]) => (r.locations ?? []).map((l) => [l.name, { ...l, region, parent_region_name: region }])));
    const staticData = { ...rules, regions, locations, playerId: '1' };
    const home = restartTargetFor(rules, '1');
    const obstacles = gameStateEventsOf(rules, '1');
    const events = new Set(obstacles.map((e) => e.name));
    const w = { here: here ?? home, inventory: {}, checked: [], picks: [], moves: 0, restarts: 0, regionsOf: regions };
    let cached = null;
    const snapshot = () => (cached ??= reached());
    function reached() {
        const base = { inventory: { ...w.inventory }, flags: [], events: [], locationReachability: {} };
        const reach = Object.fromEntries([...regions.keys()].map((r) => [r, 'unreachable']));
        reach[home] = reach[w.here] = 'reachable';
        for (let grew = true; grew;) {
            grew = false;
            const view = createSnapshotInterface({ ...base, regionReachability: { ...reach } }, staticData);
            for (const [name, r] of regions) {
                if (reach[name] !== 'reachable') continue;
                for (const e of r.exits ?? []) if (reach[e.connected_region] === 'unreachable' && holds(e.access_rule, view)) { reach[e.connected_region] = 'reachable'; grew = true; }
            }
        }
        return { ...base, checkedLocations: [...w.checked], regionReachability: reach };
    }
    const holds = (rule, view = createSnapshotInterface(snapshot(), staticData)) => { try { return !rule || evaluateRule(rule, view) === true; } catch { return false; } };
    const findPathWithExits = (from, to) => {
        const view = createSnapshotInterface(snapshot(), staticData);
        const queue = [[{ region: from, exitUsed: null }]];
        const seen = new Set([from]);
        for (const path of queue) {
            const at = path.at(-1).region;
            if (at === to) return { steps: path, length: path.length - 1 };
            for (const e of regions.get(at)?.exits ?? []) {
                if (!seen.has(e.connected_region) && holds(e.access_rule, view)) { seen.add(e.connected_region); queue.push([...path, { region: e.connected_region, exitUsed: e.name }]); }
            }
        }
        return null;
    };
    let left = limit;
    const move = (targetRegion, exitName = null) => {
        const sourceRegion = w.here;
        w.here = targetRegion;
        w.moves += 1;
        // The walk breaks what stands in its way, as in the game.
        const held = Object.keys(w.inventory);
        for (const e of exitName ? creditsOfHop({ regions: rules.regions['1'], events: obstacles, from: sourceRegion, step: { region: targetRegion, exitUsed: exitName }, held }) : []) {
            w.inventory[e.item] = 1;
            w.checked.push(e.name);
        }
        cached = null;
        w.bot.onRegionMove({ sourceRegion, targetRegion, exitName });
    };
    w.bot = new Bot({
        getSphereData: () => sphere, getStaticData: () => staticData, getRulesJson: () => rules, getActiveController: () => null,
        pathFinder: { findPathWithExits }, getCurrentRegion: () => w.here, isLoopModeActive: () => false,
        stateManagerProxy: { pingWorker: async () => {}, getLatestStateSnapshot: snapshot },
        restart: () => { w.restarts += 1; move(home); return { mode: 'world', target: home }; },
        publish: (event, d) => {
            if ((left -= 1) < 0) { w.bot.stop(); w.endless = true; return; }
            if (event === 'user:regionMove') { move(d.targetRegion, d.exitName); return; }
            const item = locations.get(d.locationName)?.item;
            const name = item?.name ?? item;
            w.checked.push(d.locationName);
            if (name) w.inventory[name] = (w.inventory[name] ?? 0) + 1;
            cached = null;
            if (events.has(d.locationName)) { (w.broken ??= []).push(d.locationName); w.bot.onSnapshotUpdated(); } else w.picks.push(d.locationName);
            w.bot.onLocationCheck(d);
        },
    });
    w.bot.onRegionMove({ targetRegion: w.here });
    if (order) w.bot.setWalkOrder(order);
    /** To the end of the walk: a stop of the bot, or nothing more to do. */
    w.play = async (ms = 60000) => {
        void w.bot.instant();
        const until = Date.now() + ms;
        for (let still = 0, last = ''; still < 20 && Date.now() < until;) {
            await new Promise((go) => { setTimeout(go, 0); });
            const now = `${w.moves} ${w.checked.length} ${w.bot.getStatus()}`;
            still = now === last ? still + 1 : 0;
            last = now;
        }
        return w.bot.getStatus();
    };
    return w;
}
