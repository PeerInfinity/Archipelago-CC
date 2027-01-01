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
import { noMenuOrderSteps } from './noMenuOrder.js';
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
    return { regions, twoWay, here, home: restartTargetFor(rules, playerId) ?? here, mayRestart, had: heldIn(snapshot, playerId, credited), places, events: gameStateEventsOf(rules, playerId),
        holds: verdictsOn(staticData, snapshot), gainsOf: gainsIn(rules, playerId),
        namesAreAll: Object.keys(rules?.progression_mapping?.[playerId] ?? {}).length === 0 };
}

/** What is held: the inventory, the events the bot credited, and the counters that items add to (`game_info`'s accumulator_rules),
 *  which are kept beside the inventory and read like an item of their name. */
export function heldIn(snapshot, playerId, credited = []) {
    const had = { ...(snapshot?.inventory ?? {}) };
    for (const [name, n] of Object.entries(snapshot?.prog_items?.[playerId] ?? {})) had[name] ||= n;
    for (const item of credited) had[item] = Math.max(1, Number(had[item] ?? 0));
    return had;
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

/** How long the planner works before the page gets its turn, in ms; longer in a page nobody sees, where every pause is long. */
const PIECE_MS = 30;
const HIDDEN_PIECE_MS = 1000;

const keyOf = (items) => JSON.stringify(Object.keys(items).filter((n) => items[n] > 0).sort().map((n) => [n, items[n]]));

/**
 * The plan the bot follows, and when to make another one. A state is `{here, held, checked}`: the region, `heldIn`'s items
 * and the checked places. ⛔ No circles: at the same state a plan is made once, whatever comes of it.
 */
export class PlanAhead {
    constructor() { this.clear(); }

    /** Another world, order or source: nothing of the old one is left, and a plan being made is dropped. */
    clear() {
        this._plan = null;
        this._run = null;
        this._stale = false;
        this._asked = new Set();
        this._spared = new Set();
        this._made = { plans: 0, totalMs: 0, maxMs: 0 };
    }

    /** An obstacle could not be broken: the next plan does without it, also where that costs a Restart. */
    spare(name) {
        this._spared.add(name);
        this._stale = true;
    }

    /** Planning failed at `state`: no plan for it, and none is tried there again. */
    giveUp(state) {
        this._run = null;
        this._plan = { entries: [], legs: [] }; // the next try is at the next choice, not on the way
        this._stale = false;
        this._asked.add(this._keyOf(state));
    }

    /** How many plans were made, and the time they took. */
    timings() { return { ...this._made, spared: [...this._spared] }; }

    /** The first entry still to do: `{kind, name, leg}`, or null. */
    next({ held, checked }) {
        const entries = this._plan?.entries ?? [];
        const at = entries.findIndex((e) => !this._isDone(e, held, checked));
        return at < 0 ? null : { ...entries[at], leg: this._plan.legs[at] };
    }

    _isDone(entry, held, checked) {
        return checked.has(entry.name) || (entry.kind === 'event' && (held[this._itemOf.get(entry.name)] > 0 || this._spared.has(entry.name)));
    }

    /** The first place still to do, of `among` if given; null where the plan has none. */
    place(checked, among = null) {
        return this._plan?.entries.find((e) => e.kind === 'place' && !checked.has(e.name) && (!among || among.has(e.name)))?.name ?? null;
    }

    /** The obstacles the plan has before `place`, by name, with their legs. */
    eventsBefore(place) {
        const entries = this._plan?.entries ?? [];
        const end = entries.findIndex((e) => e.kind === 'place' && e.name === place);
        return entries.slice(0, Math.max(0, end)).flatMap((e, i) => (e.kind === 'event' ? [{ name: e.name, leg: this._plan.legs[i] }] : []));
    }

    /**
     * Is another plan due? `choosing`: the last place is done, so the state has to be the one the plan expects. On the way to a
     * place only a Restart the plan does not have counts (`needsMenu(region)`): where a walk still leads there, the plan goes on.
     */
    isDue(state, { choosing, needsMenu }) {
        if (this._asked.has(this._keyOf(state))) return false;
        if (!this._plan || this._stale) return true;
        const next = this.next(state);
        if (!next) return choosing;
        if (choosing && (next.leg.at !== state.here || keyOf(next.leg.items) !== keyOf(state.held))) return true;
        return !next.leg.restart && needsMenu(next.leg.region);
    }

    /** For the checks that are made without walking: due when the plan has none of `among` left. */
    isDueFor(among, state) {
        return !this._asked.has(this._keyOf(state)) && this.place(state.checked, among) === null;
    }

    _keyOf({ here, held, checked }) { return JSON.stringify([here, keyOf(held), checked.size, this._spared.size]); }

    /**
     * Make a plan for `state`, a piece at a time. `world`: `noMenuWorldOf`'s. `alive()` false, or another plan begun in the
     * meantime: this one is dropped. `waiting()` is called when it takes longer than one piece.
     * @returns {Promise<boolean>} false: dropped
     */
    async make(state, world, { alive, waiting }) {
        const key = this._keyOf(state);
        const run = noMenuOrderSteps({ ...world, spared: new Set(this._spared) });
        this._run = run;
        for (let since = performance.now(); ;) {
            const { done, value } = run.next();
            if (done) {
                this._run = null;
                this._plan = value;
                this._itemOf = new Map(world.events.map((e) => [e.name, e.item]));
                this._stale = false;
                this._asked.add(key);
                this._made = { plans: this._made.plans + 1, totalMs: this._made.totalMs + value.ms, maxMs: Math.max(this._made.maxMs, value.ms) };
                return true;
            }
            if (performance.now() - since < (globalThis.document?.hidden ? HIDDEN_PIECE_MS : PIECE_MS)) continue;
            waiting();
            await new Promise((go) => { setTimeout(go, 0); });
            if (this._run !== run) return false;
            if (!alive()) { this._run = null; return false; }
            since = performance.now();
        }
    }
}
