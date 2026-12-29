/**
 * ⛓ BREAK BEFORE FIRST USE, FOR POSITION-AWARE ROUTE PLANNERS — the `restartRoute.js` family.
 *
 * ⚖ The user (2026-10-05): persisted obstacles are *"break before first use"*. The rules carry one GAME-STATE
 * event per saved obstacle flag (`event_kind: 'game_state'`, `flashPanel/seedlingObstacleEvents.js`): an event
 * location in the region on the obstacle's OPEN side (`side`), its far side(s) in `across`, and every door whose
 * landing is inside the obstacle gated `And(…, Has(<event>))`. The state manager never auto-collects these
 * (`stateManager/core/eventKinds.js`); the runtime collects one when the GAME's flag turns set
 * (`flashPanel/seedlingEventCollector.js`). So the planner's snapshot holds an event only once the game broke it,
 * and a route through a gated landing needs the planner to know how the event gets met:
 *
 *   CROSSING CREDIT  a hop between the event's `side` and one of its `across` regions through an exit priced
 *                    exactly the event's own rule passes THROUGH the obstacle — in the game that crossing breaks
 *                    it. The hop credits the event for the rest of the route (the survey's `eventsBrokenOnPath`
 *                    rule). Not eager: the walk was going there anyway.
 *   GOAL FIRST       an unmet event the route NEEDS is a goal visited first (like fetching a key): a BREAK step
 *                    in the event's region with its rule held. Never eager: the search takes the fewest breaks
 *                    (then the fewest hops), so a break is in a route only because no route without it exists.
 *
 * The answer has `PathFinder.findPathWithExits`'s shape. A crossing that credits carries `credits: [<event>]`;
 * a BREAK step is `{region: <side>, exitUsed: null, event: {name, eventId, obstacle, action}}` — never an exit.
 *
 * FAIL-CLOSED. Only `event_kind: 'game_state'` is read here; a route that needs no event it does not already hold
 * is not this module's (the caller's graph walk answers it, so the two cannot disagree).
 */

import { eventsNeededFinder } from './eventsNeeded.js';

/** The one kind this planner reads (`seedlingObstacleEvents.OBSTACLE_EVENT_KIND`, restated: procgenCore imports no panel). */
export const GAME_STATE_EVENT_KIND = 'game_state';

/** A route's cost: a BREAK outweighs any number of hops (the fewest breaks first, then the shortest walk). */
const BREAK_COST = 1_000_000;

/**
 * How many entries (a region and the set of events broken so far) one search of `planEventRoute` takes from its waiting list
 * before it gives up. Every set met on the way is an entry of its own, so without a limit a world with 43 such events held up
 * the page for minutes. Measured 2026-12-26 in the committed Seedling playthrough maze over 601 asks without a plain walk: with
 * 1000, 282 reach the limit and the longest whole answer takes 61 ms in node (190 ms with 2000, 677 ms with 5000). None of the
 * three loses a route: at the limit the events are chosen first (`eventsNeeded.js`), and the route is searched over those alone.
 */
export const EVENT_ROUTE_ENTRIES = 1000;

/**
 * The slot's game-state events: `{name, item, region, rule, eventId, level, tag, obstacle, action, side, across}`
 * per event location whose `event_kind` is `'game_state'`. `region` is where the location sits (= `side`).
 */
export function gameStateEventsOf(rules, playerId = '1') {
    const out = [];
    for (const [region, reg] of Object.entries(rules?.regions?.[String(playerId)] ?? {})) {
        for (const loc of reg?.locations ?? []) {
            if (loc?.event_kind !== GAME_STATE_EVENT_KIND) continue;
            // ⛓ rules-near-side-fixes: an event's CREDIT (`credit_of`, a second place to earn the same flag) is not a second
            //   event. The route breaks the event at its own location, as before the credits; earning it from the credit's
            //   side in play is a later slice's question.
            if (loc.credit_of !== undefined) continue;
            out.push({
                name: loc.name,
                item: loc.item?.name ?? loc.name,
                region,
                rule: loc.access_rule ?? null,
                eventId: loc.event_id ?? null,
                level: loc.obstacle?.level ?? null,
                tag: loc.obstacle?.tag ?? null,
                obstacle: loc.obstacle ?? null,
                action: loc.action ?? null,
                side: loc.side ?? region,
                across: [...(loc.across ?? [])],
            });
        }
    }
    return out;
}

/**
 * The names of every PLACE of a game-state event in one slot's `regions`: the events' own locations and their credits
 * (`credit_of`, a second place of the same event). None of them is a place to walk to for its own sake, so the
 * Playback Bot's queue and its offline twin (`scripts/procgen/routeOrders.js`) leave all of them out. For one row per
 * EVENT, use `gameStateEventsOf`.
 */
export function gameStatePlaceNames(regions) {
    const out = new Set();
    for (const reg of Object.values(regions ?? {})) {
        for (const loc of reg?.locations ?? []) if (loc?.event_kind === GAME_STATE_EVENT_KIND) out.add(loc.name);
    }
    return out;
}

/**
 * Could the hop `a → b` through `exit` pass through `event`'s obstacle at the event's own cost? A CANDIDATE only:
 * `hopCredits` decides whether the hop names it alone.
 */
export function hopCrosses(event, a, b, exit) {
    const crosses = (a === event.side && event.across.includes(b)) || (b === event.side && event.across.includes(a));
    return crosses && JSON.stringify(exit?.access_rule ?? null) === JSON.stringify(event.rule ?? null);
}

/**
 * The events the hop `a → b` through `exit` CREDITS, out of `events` (every game-state event of the slot, HELD ONES
 * INCLUDED): its one candidate (`hopCrosses`), or NONE.
 *
 * ⛔ FAIL-CLOSED ON AMBIGUITY. Two obstacles can share one (side, across, rule) — L12's paired locks
 * `bosslock@416,240` / `@432,240` (flags 4 and 5) both separate r0c19 from r0c37 at the Red Key — and the game clears
 * only the one the walk goes through. An AP exit is a region pair: it carries no tile to tell which (the obstacle's
 * `{x, y}` has nothing to be compared with), so such a hop credits NEITHER; the route meets the event goal-first or
 * waits for the game's flag (the collector). Held events count as candidates too: with flag 4 already collected, a
 * crossing may well walk through the OPEN lock 4 and clear nothing, so flag 5 is still not credited.
 */
export function hopCredits(events, a, b, exit) {
    const candidates = (events ?? []).filter((e) => hopCrosses(e, a, b, exit));
    return candidates.length === 1 ? candidates : [];
}

/**
 * Plan from `from` to `to`, meeting the game-state events the route needs.
 *
 * @param {object} args
 * @param {string} args.from
 * @param {string} args.to
 * @param {object} args.regions  the slot's regions (`rules.regions[p]`): `{name: {exits: [{name, connected_region, access_rule}]}}`
 * @param {Array} args.events  `gameStateEventsOf(rules, p)`
 * @param {(rule: object|null, credited: Set<string>) => boolean} args.ruleHolds  the caller's verdict on a rule
 *   with the credited event ITEMS added to what the player holds
 * @param {Set<string>|string[]} [args.held]  event items already held — never credited or broken again. ⚠ The
 *   caller's `ruleHolds` must count them held: the collected ones are in its snapshot; the ones its own earlier hops
 *   CREDITED (the game breaks the obstacle on the walk, the collector has not seen the flag yet) it adds itself
 * @param {boolean} [args.credit=true]  crossing credit (off = goal-first alone; a test knob)
 * @param {boolean} [args.breaks=true]  goal-first BREAK steps (off = crossing credit alone)
 * @param {number} [args.limit]  the entries one search may take (`EVENT_ROUTE_ENTRIES`)
 * @returns {{steps: Array<object>, length: number, breaks: Array<object>, credits: Array<object>}|null}
 *   null when no route was found, or when the route found uses NO event (the caller's graph walk owns that answer).
 *   A search that ends within the limit is exact: the fewest breaks, then the fewest hops, and null = no route. Past it the
 *   route is one over the events the way needs (`eventsNeeded.js`): it can be longer than the best, and null can also mean
 *   that no single walk breaks those, though one over others might exist.
 */
export function planEventRoute(args) {
    const { from, to, regions, events, ruleHolds, held = [], limit = EVENT_ROUTE_ENTRIES } = args;
    if (!from || !to || from === to || !regions?.[from]) return null;
    const heldSet = new Set(held);
    const pending = (events ?? []).filter((e) => !heldSet.has(e.item));
    if (pending.length === 0) return null;
    const best = searchEventRoute(args, pending, heldSet, limit);
    if (best !== GAVE_UP) return best;
    const needed = eventsNeededFinder(pending, ruleHolds)(regions, from, to);
    const route = needed.length ? searchEventRoute(args, needed, heldSet, limit) : null;
    return route === GAVE_UP ? null : route;
}

/** `searchEventRoute`'s answer when it took more entries than it may. */
const GAVE_UP = Symbol('gave up');

/** One search over the events of `pending` alone: `planEventRoute`'s answer, or `GAVE_UP`. */
function searchEventRoute({ from, to, regions, events, ruleHolds, credit = true, breaks = true }, pending, heldSet, limit) {
    const bit = new Map(pending.map((e, i) => [e.item, 1n << BigInt(i)]));
    const creditedOf = (mask) => new Set(pending.filter((e) => (mask & bit.get(e.item)) !== 0n).map((e) => e.item));
    const holdsMemo = new Map();
    const holds = (rule, mask) => {
        if (!rule) return true;
        const key = `${mask}`;
        let m = holdsMemo.get(rule);
        if (!m) holdsMemo.set(rule, (m = new Map()));
        if (!m.has(key)) m.set(key, ruleHolds(rule, creditedOf(mask)) === true);
        return m.get(key);
    };

    // Dijkstra over (region, credited mask); cost = breaks × BREAK_COST + hops. The graph is small (one slot's regions).
    const start = { region: from, mask: 0n };
    const keyOf = (s) => `${s.region}\u0000${s.mask}`;
    const best = new Map([[keyOf(start), 0]]);
    const prev = new Map();
    const open = [];
    let added = 0;
    const wait = (s, cost) => pushFirst(open, { ...s, cost, n: added += 1 });
    wait(start, 0);
    const taken = new Map();  // region → the masks it was taken with, none of them within another
    let entries = 0;
    let goal = null;
    while (open.length) {
        const cur = popFirst(open);
        entries += 1;
        if (entries > limit) return GAVE_UP;
        const ck = keyOf(cur);
        if (cur.cost !== best.get(ck)) continue;
        // Taken before, no dearer, with at least these events broken: whatever this entry leads to, that one does too (rules
        // only gain by an event).
        const masks = taken.get(cur.region) ?? [];
        if (masks.some((m) => (m & cur.mask) === cur.mask)) continue;
        taken.set(cur.region, [...masks.filter((m) => (m & cur.mask) !== m), cur.mask]);
        if (cur.region === to) { goal = cur; break; }
        const relax = (next, cost, how) => {
            const nk = keyOf(next);
            if (best.has(nk) && best.get(nk) <= cost) return;
            best.set(nk, cost);
            prev.set(nk, { from: ck, how });
            wait(next, cost);
        };
        for (const exit of regions[cur.region]?.exits ?? []) {
            const v = exit.connected_region;
            if (!regions[v] || !holds(exit.access_rule ?? null, cur.mask)) continue;
            let mask = cur.mask;
            const credits = [];
            if (credit) {
                for (const e of hopCredits(events, cur.region, v, exit)) {
                    const b = bit.get(e.item);
                    if (b !== undefined && (mask & b) === 0n) { mask |= b; credits.push(e); }
                }
            }
            relax({ region: v, mask }, cur.cost + 1, { exit: exit.name, region: v, credits });
        }
        if (breaks) {
            for (const e of pending) {
                const b = bit.get(e.item);
                if ((cur.mask & b) !== 0n || e.region !== cur.region || !holds(e.rule, cur.mask)) continue;
                relax({ region: cur.region, mask: cur.mask | b }, cur.cost + BREAK_COST, { event: e, region: cur.region });
            }
        }
    }
    if (!goal) return null;
    const moves = [];
    for (let k = keyOf(goal); prev.has(k); k = prev.get(k).from) moves.push(prev.get(k).how);
    moves.reverse();
    const usedBreaks = moves.filter((m) => m.event).map((m) => m.event);
    const usedCredits = moves.flatMap((m) => m.credits ?? []);
    // A route that met no event is the plain graph walk's answer, never this module's (fail-closed) — unless it
    // crosses an exit gated on an event the caller holds only by its own credit (its graph walk cannot see that).
    const usesHeld = moves.some((m) => m.exit && namesAny(exitRule(regions, prevRegion(moves, m, from), m.exit), heldSet));
    if (usedBreaks.length === 0 && usedCredits.length === 0 && !usesHeld) return null;
    const steps = [{ region: from, exitUsed: null }];
    for (const m of moves) {
        if (m.event) {
            steps.push({ region: m.region, exitUsed: null, event: eventRef(m.event) });
        } else {
            steps.push({ region: m.region, exitUsed: m.exit, ...(m.credits.length ? { credits: m.credits.map(eventRef) } : {}) });
        }
    }
    return { steps, length: steps.length - 1, breaks: usedBreaks.map(eventRef), credits: usedCredits.map(eventRef) };
}

/** The waiting list's order: the cheapest entry first; of equals, the one that has waited longest. */
const comesBefore = (a, b) => a.cost < b.cost || (a.cost === b.cost && a.n < b.n);

/** Put `x` on the binary heap `heap`. */
function pushFirst(heap, x) {
    let i = heap.push(x) - 1;
    while (i > 0) {
        const up = (i - 1) >> 1;
        if (!comesBefore(x, heap[up])) break;
        heap[i] = heap[up];
        i = up;
    }
    heap[i] = x;
}

/** Take the first entry off the binary heap `heap`. */
function popFirst(heap) {
    const first = heap[0];
    const x = heap.pop();
    if (heap.length === 0) return first;
    let i = 0;
    for (let c = 1; c < heap.length; c = 2 * i + 1) {
        if (c + 1 < heap.length && comesBefore(heap[c + 1], heap[c])) c += 1;
        if (!comesBefore(heap[c], x)) break;
        heap[i] = heap[c];
        i = c;
    }
    heap[i] = x;
    return first;
}

/** The region a move left (the previous move's region, or `from`). */
function prevRegion(moves, m, from) {
    const i = moves.indexOf(m);
    return i > 0 ? moves[i - 1].region : from;
}

function exitRule(regions, region, exitName) {
    return (regions[region]?.exits ?? []).find((x) => x.name === exitName)?.access_rule ?? null;
}

/** Does `rule` name any of `items` (a `Has`-family argument anywhere in it)? */
function namesAny(rule, items) {
    if (!rule || items.size === 0) return false;
    const text = JSON.stringify(rule);
    return [...items].some((name) => text.includes(JSON.stringify(name)));
}

/**
 * The events a single hop CREDITS: `from → step.region` through `step.exitUsed`, for each pending event whose
 * obstacle that hop passes through at its own cost — the hop's ONE candidate, never an ambiguous pair (`hopCredits`). The caller remembers them (the game breaks the
 * obstacle on that walk) until the collector sees the flag.
 */
export function creditsOfHop({ regions, events, from, step, held = [] }) {
    if (!step?.exitUsed) return [];
    const exit = (regions?.[from]?.exits ?? []).find((x) => x.name === step.exitUsed);
    if (!exit) return [];
    const heldSet = new Set(held);
    return hopCredits(events, from, step.region, exit).filter((e) => !heldSet.has(e.item)).map(eventRef);
}

/**
 * `planRoute`'s `eventPath` for one slot: `(a, b) → planEventRoute(…)`, the events and regions read off `rules`.
 * `ruleHolds(rule, extra)` is the caller's verdict with `extra` (a Set of event items) added to what the player
 * holds; `held()` answers the event items held NOW (collected + credited by the caller's own hops). No game-state
 * event in the slot → null (no event path: the walks stay the graph's).
 */
export function eventPathFinder({ rules, playerId = '1', ruleHolds, held = () => [] }) {
    const events = gameStateEventsOf(rules, playerId);
    const regions = rules?.regions?.[String(playerId)] ?? null;
    if (events.length === 0 || !regions || typeof ruleHolds !== 'function') return null;
    return (from, to) => planEventRoute({ from, to, regions, events, ruleHolds, held: held() });
}

/**
 * `planRoute`'s `eventFirst` for one slot: `(a, b)` → the first event that the way `a` → `b` needs (`eventsNeeded.js`: it can be
 * broken now) and its place, or null: no event opens that way. The arguments are `eventPathFinder`'s.
 */
export function eventFirstFinder({ rules, playerId = '1', ruleHolds, held = () => [] }) {
    const events = gameStateEventsOf(rules, playerId);
    const regions = rules?.regions?.[String(playerId)] ?? null;
    if (events.length === 0 || !regions || typeof ruleHolds !== 'function') return null;
    return (a, b) => {
        const has = new Set(held());
        const [first] = eventsNeededFinder(events.filter((e) => !has.has(e.item)), ruleHolds)(regions, a, b);
        return first ? { region: first.region, event: eventRef(first) } : null;
    };
}

/** A route step's reference to an event (plain data). */
function eventRef(e) {
    return { name: e.name, item: e.item, eventId: e.eventId, obstacle: e.obstacle, action: e.action, side: e.side };
}

/** Is this route step a goal-first BREAK (walk to the event's obstacle and break it), never an exit crossing? */
export function isBreakStep(step) {
    return !!step?.event && !step.exitUsed;
}
