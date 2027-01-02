/**
 * NO-MENU ORDER: an order of every place that can be had, planned ahead so that the walk needs the menu as little as
 * possible. Pure: no page, no game name, no list of places.
 *
 * SEARCH. The ROUND-TRIP AREA is what a walk from here reaches and comes back from with the items held. Everything in it
 * is taken, the nearest place first and the goal last, and the area is found again after each item: rules only gain by an
 * item, so taking all of it costs no later place. What is left to choose is the ONE-WAY STEP out of the area. Those are
 * tried depth first, the one that leads to the most regions first, and a state that failed is not tried again. So the
 * search ends with an order without the menu, or with the proof that there is none. Then the branch that collects the most
 * is taken, one Restart, and the search goes on from the start: FEW menu trips, not proven the fewest.
 *
 * REPAIR. The search breaks every obstacle (game-state event, `procgenCore/eventRoute.js`) it passes; the bot breaks one only
 * when a route needs it, and can so leave an area without one it needs later. The plan is replayed with the bot's own route
 * planner; where a leg has no walk, the obstacles the search had broken by then and the leg needs become entries of the
 * plan, and the replay goes on from the first of them. An entry the plan replays as well without is left out again.
 *
 * ⚠ BOUNDS. A rule that an item can close again (a `Not`) is read as if it stayed open. The replay asks the route planner
 * once per entry; the bot asks again in every region and could then find a shorter way that an obstacle broken on the way
 * opened. And a leg after a Restart does not know the bot's route that only opens an obstacle and is planned again from there
 * (`planRoute`'s `eventFirst`): with a menu trip the plan can end early where the bot could go on. None of these is silent in
 * play: the bot plans again when its walk leaves the plan or the plan ends.
 */

import { creditsOfHop, isBreakStep, planEventRoute } from '../procgenCore/eventRoute.js';
import { isRestartStep, planRoute } from '../procgenCore/restartRoute.js';
import { itemNamesInRule } from '../procgenCore/ruleItemNames.js';

/** How long one plan may work, in ms, before the best part found so far is used. */
export const PLAN_LIMIT_MS = 10000;

/** The rule kinds whose verdict depends on the items they name and on nothing else. */
const ITEM_RULES = new Set(['True_', 'False_', 'Constant', 'And', 'Or', 'Has', 'HasAll', 'HasAny', 'HasAllCounts', 'HasAnyCount',
    'HasFromList', 'HasFromListUnique']);

/** Does `rule` read only the items it names? A kind not listed is asked with everything held. */
function readsOnlyItems(rule) {
    if (!rule || typeof rule.rule !== 'string' || !ITEM_RULES.has(rule.rule)) return false;
    if (rule.args?.count !== undefined && typeof rule.args.count !== 'number') return false;
    return (rule.children ?? []).every(readsOnlyItems) && (rule.args?.rules ?? []).every(readsOnlyItems);
}

/**
 * The plan, whole.
 *
 * @param {object} args
 * @param {object} args.regions  the slot's regions: `{name: {exits: [{name, connected_region, access_rule}]}}`
 * @param {boolean} [args.twoWay=false]  an exit without one back leads back too, by its own rule (the path finder's setting)
 * @param {string} args.here  the region the player stands in
 * @param {string} args.home  where a Restart puts the player; what the world collects by itself is judged from there
 * @param {boolean} [args.mayRestart=false]  may the plan use the menu at all?
 * @param {Object<string, number>} [args.had]  the items held now
 * @param {Array<{name: string, region: string, rule: object|null, item: string|null, progression?: boolean, goal?: boolean,
 *   auto?: boolean}>} args.places  the places not checked yet. `item`: null when it is for another slot. `auto`: the world
 *   collects it by itself once it is in reach of `home`; never an entry
 * @param {Array} [args.events]  `gameStateEventsOf`'s
 * @param {Set<string>} [args.spared]  events that are never an entry, whatever they would save: one that failed in play
 * @param {(rule: object, items: Object<string, number>, place: string|null) => boolean} args.holds  the verdict on a rule with
 *   exactly `items` held; `place`: the place whose rule it is. ⚠ For a rule that reads only items, `items` holds only the
 *   ones it names, and `place` is null
 * @param {(item: string) => Array<[string, number]>} [args.gainsOf]  the counters that one of an item adds to, and how much
 * @param {boolean} [args.namesAreAll=true]  false: an item can count as another one, so every rule is asked with everything held
 * @param {number} [args.limit=PLAN_LIMIT_MS]
 * @param {() => number} [args.now]
 * @returns {{entries: Array<{kind: 'place'|'event', name: string}>,
 *   legs: Array<{region: string, at: string, items: Object<string, number>, restart: boolean}>, restarts: number, steps: number, complete: boolean,
 *   timedOut: boolean, missing: string[], ms: number}}  `legs`: for each entry its region, where the walk to it begins and what is
 *   held then, and whether it begins with a Restart. `steps`: the region moves of the replay. `complete`: every place
 *   in reach from here or from the start is an entry; `missing`: those that are not. `ms`: the time it worked
 */
export function planNoMenuOrder(args) {
    const run = noMenuOrderSteps(args);
    for (;;) {
        const { done, value } = run.next();
        if (done) return value;
    }
}

/** `planNoMenuOrder` in short pieces: a generator to run a piece at a time; it returns the plan. */
export function* noMenuOrderSteps({ limit = PLAN_LIMIT_MS, now = () => performance.now(), ...args }) {
    // Only the work counts, not the time between two pieces: a page in the background makes long pauses.
    let before = 0;
    let since = now();
    const worked = () => before + now() - since;
    const inPieces = function* (run) {
        for (;;) {
            const { done, value } = run.next();
            if (done) return value;
            before = worked();
            yield;
            since = now();
        }
    };
    const world = compile(args);
    // The replay of what the search found has half of the time for itself.
    const found = yield* inPieces(searchParts(world, () => worked() > limit / 2));
    const plan = yield* inPieces(repair(world, found.parts, () => worked() > limit));
    const planned = new Set(plan.entries.map((e) => e.name));
    const missing = found.wanted.filter((n) => !planned.has(n));
    return { ...plan, complete: missing.length === 0, missing, timedOut: found.timedOut || plan.timedOut, ms: worked() };
}

/** The world as numbers: regions, the edges the path finder walks, one id per distinct rule, and the verdicts. */
function compile({ regions, twoWay = false, here, home, mayRestart = false, had = {}, places, events = [], spared = new Set(), holds,
    gainsOf = () => [], namesAreAll = true }) {
    const names = Object.keys(regions);
    const idOf = new Map(names.map((n, i) => [n, i]));
    const rules = [null];
    const ruleIds = new Map();
    const placeOf = [null];    // rule id → the place whose rule it is, where the rule may read that
    const ruleId = (rule, place = null) => {
        if (!rule) return 0;
        if (place === null && ruleIds.has(rule)) return ruleIds.get(rule);
        const own = place !== null && !readsOnlyItems(rule) ? place : null;
        const text = JSON.stringify([own, rule]);
        if (!ruleIds.has(text)) { ruleIds.set(text, rules.push(rule) - 1); placeOf.push(own); }
        if (own === null) ruleIds.set(rule, ruleIds.get(text));
        return ruleIds.get(text);
    };
    // The order of a region's edges is the path finder's (`buildAccessibilityMap`), so equally short walks are the same ones.
    const out = names.map(() => []);
    const into = names.map(() => []);
    const link = (a, b, rule, name) => { out[a].push({ to: b, rule, name }); into[b].push({ to: a, rule, name }); };
    names.forEach((name, a) => {
        for (const exit of regions[name].exits ?? []) {
            const b = idOf.get(exit.connected_region);
            if (b === undefined) continue;
            const rule = ruleId(exit.access_rule);
            link(a, b, rule, exit.name);
            if (twoWay && !(regions[names[b]].exits ?? []).some((e) => e.connected_region === name)) link(b, a, rule, exit.name);
        }
    });
    const things = [
        ...places.map((p) => ({ ...p, kind: p.auto ? 'auto' : 'place' })),
        ...events.filter((e) => !(had[e.item] > 0)).map((e) => ({ name: e.name, region: e.region, rule: e.rule, item: e.item, kind: 'event' })),
    ].filter((t) => idOf.has(t.region)).map((t) => ({ ...t, at: idOf.get(t.region), ruleId: ruleId(t.rule, t.kind === 'event' ? null : t.name) }));

    const named = rules.map((r) => (r && namesAreAll && readsOnlyItems(r) ? itemNamesInRule(r) : null));
    const readers = new Map();  // item → the rules that name it
    const all = [];             // the rules that may read anything
    named.forEach((list, id) => {
        if (id === 0) return;
        if (!list) { all.push(id); return; }
        for (const n of list) (readers.get(n) ?? readers.set(n, []).get(n)).push(id);
    });
    const verdicts = rules.map(() => new Map());
    const keyOf = (items) => Object.keys(items).filter((n) => items[n] > 0).sort().map((n) => `${n}\u0000${items[n]}`).join('\u0001');
    /** `whole`: `keyOf(items)`, kept by the caller while `items` does not change. */
    const verdict = (id, items, whole) => {
        if (id === 0) return true;
        const list = named[id];
        const key = list ? list.map((n) => items[n] ?? 0).join() : whole();
        const known = verdicts[id].get(key);
        if (known !== undefined) return known;
        const asked = list ? Object.fromEntries(list.filter((n) => items[n] > 0).map((n) => [n, items[n]])) : { ...items };
        const yes = holds(rules[id], asked, placeOf[id]) === true;
        verdicts[id].set(key, yes);
        return yes;
    };
    const onceKey = (items) => { let key = null; return () => (key ??= keyOf(items)); };

    const gains = new Map();
    /** Put one of `item` into `items`, and what it adds to the counters; the names that changed. */
    const hold = (items, item, kind) => {
        if (kind === 'event') { items[item] = 1; return [item]; }
        if (!gains.has(item)) gains.set(item, [[item, 1], ...gainsOf(item)]);
        for (const [name, n] of gains.get(item)) items[name] = (items[name] ?? 0) + n;
        return gains.get(item).map(([name]) => name);
    };
    const fresh = () => {
        const state = { items: { ...had }, got: new Uint8Array(things.length), open: new Uint8Array(rules.length), dirty: null };
        const whole = onceKey(state.items);
        rules.forEach((_r, id) => { state.open[id] = verdict(id, state.items, whole) ? 1 : 0; });
        return state;
    };
    const copy = (s) => ({ items: { ...s.items }, got: s.got.slice(), open: s.open.slice(), dirty: s.dirty && new Set(s.dirty) });
    const take = (state, i) => {
        const { item, kind } = things[i];
        state.got[i] = 1;
        if (!item) return;
        state.dirty ??= new Set();
        for (const name of hold(state.items, item, kind)) state.dirty.add(name);
    };
    /** The verdicts after what was taken: only a closed rule is asked again. */
    const refresh = (state) => {
        if (!state.dirty) return;
        const whole = onceKey(state.items);
        const ask = (id) => { if (!state.open[id] && verdict(id, state.items, whole)) state.open[id] = 1; };
        for (const item of state.dirty) for (const id of readers.get(item) ?? []) ask(id);
        for (const id of all) ask(id);
        state.dirty = null;
    };
    /** The distance of every region from `from`; -1 where no walk leads. `edges`: `out`, or `into` for the ways that lead here. */
    const distances = (from, open, edges) => {
        const dist = new Int32Array(names.length).fill(-1);
        const queue = [from];
        dist[from] = 0;
        for (let q = 0; q < queue.length; q += 1) {
            const a = queue[q];
            for (const e of edges[a]) if (open[e.rule] && dist[e.to] < 0) { dist[e.to] = dist[a] + 1; queue.push(e.to); }
        }
        return dist;
    };
    /** Take what the world collects by itself, until nothing more comes. */
    const autos = things.map((t, i) => (t.kind === 'auto' ? i : -1)).filter((i) => i >= 0);
    const collectAutos = (state) => {
        for (let grew = autos.length > 0; grew;) {
            grew = false;
            refresh(state);
            const reached = distances(idOf.get(home), state.open, out);
            for (const i of autos) {
                if (!state.got[i] && reached[things[i].at] >= 0 && state.open[things[i].ruleId]) { take(state, i); grew = true; }
            }
        }
    };
    const count = (got) => things.reduce((n, t, i) => n + (t.kind === 'place' && got[i] ? 1 : 0), 0);
    /** Everything that could still be had from `starts`, as if the player stood everywhere in reach at once. */
    const reachOf = (starts, from) => {
        const state = copy(from);
        for (let grew = true; grew;) {
            grew = false;
            collectAutos(state);
            refresh(state);
            for (const start of starts) {
                const reached = distances(start, state.open, out);
                things.forEach((t, i) => {
                    if (!state.got[i] && t.kind !== 'auto' && reached[t.at] >= 0 && state.open[t.ruleId]) { take(state, i); grew = true; }
                });
            }
        }
        return state.got;
    };
    return { regions, names, idOf, out, into, things, spared, autos, rules, events, ruleId, verdict, onceKey, had, here: idOf.get(here), home: idOf.get(home),
        mayRestart: mayRestart && idOf.has(home), fresh, copy, hold, take, refresh, distances, collectAutos, count, reachOf };
}

/** Take all of the round-trip area of `from`; `state` is changed. `steps`: the one-way steps out of it, with their distance. */
function settle(w, from, state) {
    const order = [];
    let at = from;
    for (;;) {
        w.collectAutos(state);
        w.refresh(state);
        const to = w.distances(at, state.open, w.out);
        const back = w.distances(at, state.open, w.into);
        let broke = false;
        let best = -1;
        let bestKey = Infinity;
        w.things.forEach((t, i) => {
            if (state.got[i] || t.kind === 'auto' || to[t.at] < 0 || back[t.at] < 0 || !state.open[t.ruleId]) return;
            if (t.kind === 'event') { w.take(state, i); order.push(i); broke = true; return; }
            const key = (t.goal ? 1e9 : 0) + to[t.at] * 2 + (t.progression ? 0 : 1);
            if (key < bestKey) { best = i; bestKey = key; }
        });
        if (broke) continue;
        if (best >= 0) { w.take(state, best); order.push(best); at = w.things[best].at; continue; }
        const steps = new Map();
        let size = 0;
        let first = -1;
        for (let a = 0; a < to.length; a += 1) {
            if (to[a] < 0 || back[a] < 0) continue;
            size += 1;
            if (first < 0) first = a;
            for (const e of w.out[a]) {
                if (state.open[e.rule] && back[e.to] < 0) steps.set(e.to, Math.min(steps.get(e.to) ?? Infinity, to[a] + 1));
            }
        }
        return { state, order, size, steps, count: w.count(state.got), key: `${first}|${state.got.join('')}` };
    }
}

/**
 * The search. `parts`: the things taken, in order, one list per stretch between two Restarts; `wanted`: the names of the
 * places that can be had.
 */
function* searchParts(w, late) {
    const parts = [];
    if (w.here === undefined) return { parts, wanted: [], timedOut: false };
    let state = w.fresh();
    let at = w.here;
    const ever = w.reachOf(w.mayRestart ? [at, w.home] : [at], state);
    const wanted = w.things.filter((t, i) => t.kind === 'place' && ever[i]).map((t) => t.name);
    let held = -1;  // the first stretch may gain nothing: the player can stand where nothing is left
    for (;;) {
        // Away from the start a branch can lose what only leads on from here: first what can still be had after it, then what it collects.
        const homeward = w.mayRestart && at !== w.home;
        const worth = (collected, later) => (homeward ? w.count(w.reachOf(later, collected)) * (w.things.length + 1) : 0);
        const first = settle(w, at, w.copy(state));
        const best = { value: -1 };
        const value = (node) => worth(node.state, [w.home]) + node.count;
        // First only what can still lead to everything: an end of that is the proof. Then the branch that is worth the most.
        const inReach = (node) => w.count(w.reachOf([node.region], node.state));
        let end = yield* descend(w, first, best, wanted.length, value, (node) => inReach(node) === wanted.length, late);
        if (end === 'none') {
            end = yield* descend(w, first, best, wanted.length, value,
                (node) => worth(node.state, [node.region, w.home]) + inReach(node) > best.value, late);
        }
        if (best.count > held) parts.push(best.order);
        if (end !== 'none') return { parts, wanted, timedOut: end === 'late' };
        if (!w.mayRestart || best.count <= held) return { parts, wanted, timedOut: false };
        held = best.count;
        state = best.state;
        at = w.home;
    }
}

/**
 * Depth first over the one-way steps, from the settled area `first`. `worthIt`: false leaves a branch out. `best` keeps the
 * branch of the highest `value`. Answers 'all' (every one of `goal` places), 'none' or 'late'.
 */
function* descend(w, first, best, goal, value, worthIt, late) {
    const dead = new Set();
    const stack = [{ ...first, before: null, next: null }];
    while (stack.length) {
        yield;
        const top = stack[stack.length - 1];
        if (!top.next) {
            const worth = value(top);
            if (worth > best.value) {
                Object.assign(best, { value: worth, count: top.count, state: top.state, order: stack.flatMap((n) => n.order) });
            }
            if (top.count === goal) return 'all';
            if (late()) return 'late';
            top.next = [];
            for (const [region, distance] of top.steps) {
                top.next.push({ ...settle(w, region, w.copy(top.state)), region, distance, next: null });
                yield;
            }
            top.next.sort((a, b) => b.size - a.size || a.distance - b.distance || a.region - b.region);
        }
        const child = top.next.shift();
        if (!child) { dead.add(top.key); stack.pop(); continue; }
        if (dead.has(child.key) || !worthIt(child)) continue;
        stack.push(child);
    }
    return 'none';
}

/** The plan of `parts`: its places, and of the obstacles only those that a leg of the replay needs. */
function* repair(w, parts, late) {
    const row = parts.flatMap((part, p) => part.map((i, n) => ({ i, fresh: p > 0 && n === 0 })));
    // A Restart is expected at the first PLACE of a part: the obstacles before it may be left out.
    for (let n = 0; n < row.length; n += 1) {
        if (row[n].fresh && w.things[row[n].i].kind === 'event' && row[n + 1]) row[n + 1].fresh = true;
    }
    const keep = new Set();
    const states = [startOf(w)];   // the walk before each entry of `row`
    let timedOut = false;
    let end = row.length;
    for (let n = 0; n < row.length;) {
        yield;
        if (late()) { end = n; timedOut = true; break; }
        const { i, fresh } = row[n];
        if (w.things[i].kind === 'event' && !keep.has(i)) { states[n + 1] = states[n]; n += 1; continue; }
        const walked = walkTo(w, states[n], i, fresh);
        if (walked) { states[n + 1] = walked; n += 1; continue; }
        const broken = row.slice(0, n).map((x) => x.i).filter((x) => w.things[x].kind === 'event' && !keep.has(x) && !w.spared.has(w.things[x].name) && !(states[n].items[w.things[x].item] > 0));
        const needed = neededOf(w, states[n], i, broken, fresh);
        if (needed.length) {
            for (const x of needed) keep.add(x);
            n = row.findIndex((x) => needed.includes(x.i));
            continue;
        }
        const trip = w.mayRestart && walkTo(w, states[n], i, true);
        if (!trip) { end = n; break; }
        states[n + 1] = trip;
        n += 1;
    }
    // An obstacle that one added later made needless goes out again.
    const kept = () => row.slice(0, end).filter(({ i }) => w.things[i].kind !== 'event' || keep.has(i));
    let last = states[end];
    for (const { i } of kept().filter((x) => w.things[x.i].kind === 'event').reverse()) {
        if (timedOut || late()) break;
        const from = row.findIndex((x) => x.i === i);
        keep.delete(i);
        let walk = states[from];
        for (let n = from; n < end && walk; n += 1) {
            yield;
            if (w.things[row[n].i].kind !== 'event' || keep.has(row[n].i)) walk = walkTo(w, walk, row[n].i, row[n].fresh);
            if (walk && walk.restarts > last.restarts) walk = null;
        }
        if (walk) last = walk; else keep.add(i);
    }
    // What the walk expects at each entry, for the one who follows it.
    const entries = [];
    const legs = [];
    let walk = states[0];
    for (const { i } of kept()) {
        yield;
        const { kind, name, region } = w.things[i];
        const after = walkTo(w, walk, i, true);
        if (!after) break;
        entries.push({ kind, name });
        legs.push({ region, at: w.names[walk.at], items: walk.items, restart: after.restarts > walk.restarts });
        walk = after;
    }
    return { entries, legs, restarts: walk.restarts, steps: walk.steps, timedOut };
}

const startOf = (w) => ({ at: w.here, ...withAutos(w, { ...w.had }, new Set()), steps: 0, restarts: 0 });

/** The walk `from` goes to thing `i` by the bot's route planner and takes it; null when it does not get there. */
function walkTo(w, from, i, mayRestart) {
    const thing = w.things[i];
    const held = (items) => Object.keys(items).filter((n) => items[n] > 0);
    if (thing.kind === 'event' && from.items[thing.item] > 0) return from;
    const items = { ...from.items };
    let steps = from.steps;
    let restarts = from.restarts;
    if (thing.at !== from.at) {
        const open = openIn(w, items);
        const { route } = planRoute({
            from: w.names[from.at], to: thing.region, rules: null, restartTarget: w.names[w.home], mayRestart: mayRestart && w.mayRestart,
            findPath: (a, b) => shortestWalk(w, open, w.idOf.get(a), w.idOf.get(b)),
            eventPath: w.events.length === 0 ? null : (a, b) => planEventRoute({ from: a, to: b, regions: w.regions, events: w.events,
                held: held(items), ruleHolds: (rule, extra) => openIn(w, withAll(items, extra))(w.ruleId(rule)) }),
        });
        if (!route) return null;
        let at = w.names[from.at];
        for (const step of route.steps.slice(1)) {
            if (isBreakStep(step)) { items[step.event.item] = 1; continue; }
            steps += 1;
            if (isRestartStep(step)) restarts += 1;
            else if (w.events.length) {
                for (const e of creditsOfHop({ regions: w.regions, events: w.events, from: at, step, held: held(items) })) items[e.item] = 1;
            }
            at = step.region;
        }
    }
    if (!openIn(w, items)(thing.ruleId)) return null;
    if (thing.item) w.hold(items, thing.item, thing.kind);
    return { at: thing.at, ...withAutos(w, items, from.autos), steps, restarts };
}

const withAll = (items, extra) => {
    const more = { ...items };
    for (const n of extra) more[n] = Math.max(1, more[n] ?? 0);
    return more;
};

/** `id → does the rule hold with items`. */
function openIn(w, items) {
    const whole = w.onceKey(items);
    return (id) => w.verdict(id, items, whole);
}

/** `items` (changed) with what the world collects by itself added, and which things those were. */
function withAutos(w, items, had) {
    const autos = new Set(had);
    for (let grew = w.autos.length > autos.size; grew;) {
        grew = false;
        const open = openIn(w, { ...items });
        const reached = w.distances(w.home, Uint8Array.from(w.rules, (_r, id) => (open(id) ? 1 : 0)), w.out);
        for (const i of w.autos) {
            const { at, ruleId, item } = w.things[i];
            if (autos.has(i) || reached[at] < 0 || !open(ruleId)) continue;
            autos.add(i);
            if (item) w.hold(items, item, 'auto');
            grew = true;
        }
    }
    return { items, autos };
}

/** The path finder's shortest walk, in its own shape (`findPathWithExits`). */
function shortestWalk(w, open, a, b) {
    const from = new Map([[a, null]]);
    const queue = [a];
    for (let q = 0; q < queue.length && !from.has(b); q += 1) {
        for (const e of w.out[queue[q]]) if (!from.has(e.to) && open(e.rule)) { from.set(e.to, { at: queue[q], exit: e.name }); queue.push(e.to); }
    }
    if (!from.has(b)) return null;
    const steps = [];
    for (let r = b; r !== undefined;) {
        const came = from.get(r);
        steps.push({ region: w.names[r], exitUsed: came?.exit ?? null });
        r = came?.at;
    }
    return { steps: steps.reverse(), length: steps.length - 1 };
}

/** Which of the obstacles `broken` the way from `walk` to thing `i` cannot do without, as if they were broken now. */
function neededOf(w, walk, i, broken, fresh) {
    const thing = w.things[i];
    const reaches = (list) => {
        const open = openIn(w, withAll(walk.items, list.map((x) => w.things[x].item)));
        return open(thing.ruleId) && (shortestWalk(w, open, walk.at, thing.at) !== null
            || (fresh && w.mayRestart && shortestWalk(w, open, w.home, thing.at) !== null));
    };
    if (!broken.length || !reaches(broken)) return [];
    let needed = broken;
    for (const x of broken) {
        const less = needed.filter((y) => y !== x);
        if (reaches(less)) needed = less;
    }
    return needed;
}
