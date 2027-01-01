/**
 * NO-MENU ORDER: the loaded world as the planner's input (`noMenuOrder.planNoMenuOrder`), its rules judged by the page's own
 * evaluator over the latest snapshot. Reads only; the live state is never touched.
 */

import { gameStateEventsOf, gameStatePlaceNames } from '../procgenCore/eventRoute.js';
import { restartTargetFor } from '../procgenCore/restartRoute.js';
import { additiveProgressionGains } from '../shared/progressionMapping.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { autoCollectsEvent, playerChecksEvent } from '../stateManager/core/eventKinds.js';
import { rowMetaOf } from './walkOrder.js';

/**
 * @param {object} args
 * @param {object} args.rules  the loaded rules.json
 * @param {string} args.playerId
 * @param {object} args.staticData  `{regions: Map, locations: Map, …}`
 * @param {object} args.snapshot  the latest snapshot
 * @param {string} args.here  the region the player stands in
 * @param {boolean} args.mayRestart  may the bot use the menu here?
 * @param {boolean} args.twoWay  the path finder's setting: does an exit lead back too?
 * @param {Set<string>} args.checked  the places checked so far, besides the snapshot's
 * @param {Iterable<string>} [args.credited]  event items the bot's own hops credited, not in the snapshot yet
 * @param {Set<string>|null} [args.among]  plan over these places only; null = every place
 * @returns {object} `planNoMenuOrder`'s arguments
 */
export function noMenuWorldOf({ rules, playerId, staticData, snapshot, here, mayRestart, twoWay, checked, credited = [], among = null }) {
    const regions = rules?.regions?.[playerId] ?? {};
    const left = gameStatePlaceNames(regions);
    const meta = rowMetaOf(rules, playerId);
    const places = [];
    // ⛔ The snapshot's too: a place the world collected by itself is in no walk, and its item is in the inventory already.
    const done = new Set([...checked, ...(snapshot?.checkedLocations ?? [])]);
    for (const [region, r] of Object.entries(regions)) {
        for (const loc of r?.locations ?? []) {
            if (!loc?.name || left.has(loc.name) || done.has(loc.name)) continue;
            const event = loc.id === null || loc.id === undefined;
            const auto = event && autoCollectsEvent(loc);
            if (event && !auto && !playerChecksEvent(loc)) continue; // a game's runtime collects it: nobody can plan when
            if (!auto && among && !among.has(loc.name)) continue;
            const mine = String(loc.item?.player ?? playerId) === playerId; // an item for another slot opens nothing here
            const { item = null, progression = false, goal = false } = meta.get(loc.name) ?? {};
            places.push({ name: loc.name, region, rule: loc.access_rule ?? null, item: mine ? item : null, progression, goal: goal && mine, auto });
        }
    }
    const had = { ...(snapshot?.inventory ?? {}) };
    // A counter that items add to (`game_info`'s accumulator_rules) is kept beside the inventory and read like an item of its name.
    for (const [name, n] of Object.entries(snapshot?.prog_items?.[playerId] ?? {})) had[name] ||= n;
    for (const item of credited) had[item] = Math.max(1, Number(had[item] ?? 0));
    return { regions, twoWay, here, home: restartTargetFor(rules, playerId) ?? here, mayRestart, had, places, events: gameStateEventsOf(rules, playerId),
        holds: verdictsOn(staticData, snapshot), gainsOf: gainsIn(rules, playerId),
        namesAreAll: Object.keys(rules?.progression_mapping?.[playerId] ?? {}).length === 0 };
}

/** What one of an item adds to the counters, as the state manager counts it (`inventoryManager.js`; the first rule that fits counts). */
function gainsIn(rules, playerId) {
    const sums = (rules?.game_info?.[playerId]?.accumulator_rules ?? []).map((r) => ({ ...r, fits: new RegExp(r.pattern) }));
    const mapping = rules?.progression_mapping?.[playerId] ?? null;
    return (item) => {
        const gains = [...additiveProgressionGains(mapping, item, 1)];
        const sum = sums.find((r) => r.fits.test(item));
        const value = sum?.extract_value ? sum.fits.exec(item)[1] : null;
        if (sum) gains.push([sum.target, value ? parseInt(value, 10) : 1]);
        return gains;
    };
}

/** `(rule, items, place) → boolean` on `snapshot` with exactly `items` held. What is in reach then is found only if the rule asks for it. */
function verdictsOn(staticData, snapshot) {
    // ⛔ A new interface for every set of items: the rule engine keeps a helper's answer per interface, whatever is held.
    const states = new Map();
    const stateWith = (items) => {
        const key = Object.keys(items).filter((n) => items[n] > 0).sort().map((n) => `${n}\u0000${items[n]}`).join('\u0001');
        if (!states.has(key)) {
            let reach = null;
            const state = { ...snapshot, inventory: { ...items } };
            Object.defineProperty(state, 'regionReachability', { enumerable: true, get: () => (reach ??= reachWith(staticData, snapshot, items)) });
            states.set(key, { state, view: createSnapshotInterface(state, staticData) });
        }
        return states.get(key);
    };
    return (rule, items, place = null) => {
        const { state, view } = stateWith(items);
        const location = place === null ? null : staticData?.locations?.get?.(place) ?? null;
        try { return evaluateRule(rule, location ? createSnapshotInterface(state, staticData, { location }) : view) === true; } catch { return false; }
    };
}

/** The regions in reach with `items`: those of the snapshot, and what their exits lead on to. */
function reachWith(staticData, snapshot, items) {
    const reach = {};
    for (const name of staticData.regions.keys()) {
        reach[name] = ['reachable', 'checked', true].includes(snapshot.regionReachability?.[name]) ? 'reachable' : 'unreachable';
    }
    for (let grew = true; grew;) {
        grew = false;
        const view = createSnapshotInterface({ ...snapshot, inventory: { ...items }, regionReachability: { ...reach } }, staticData);
        for (const [name, region] of staticData.regions) {
            if (reach[name] !== 'reachable') continue;
            for (const exit of region.exits ?? []) {
                if (reach[exit.connected_region] !== 'unreachable') continue;
                let open = !exit.access_rule;
                try { open ||= evaluateRule(exit.access_rule, view) === true; } catch { open = false; }
                if (open) { reach[exit.connected_region] = 'reachable'; grew = true; }
            }
        }
    }
    return reach;
}
