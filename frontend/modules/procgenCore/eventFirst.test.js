/**
 * `planRoute`'s `eventFirst` (⚖ the maintainer 2026-12-29, 66902cd4): where neither a walk nor Restart and one walk leads to the goal,
 * the route goes to the first event that the way from the start needs, and ends with its BREAK step. A small graph, then the committed
 * Seedling maze with two staircases swapped in the copy.
 *
 * Mutants, each red here: asked although a route exists; asked without the flag; the last event for the first; the start not told from
 * the restart target; `avoid` not asked.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { makeRuleHolds, regionPathHops } from '../../../scripts/procgen/surveyRoute.js';
import { LOCK_FIRST, POCKET, swapDoors } from '../mazeRoom/swapDoors.testkit.js';
import { eventFirstFinder, eventPathFinder, gameStateEventsOf } from './eventRoute.js';
import { isRestartStep, planRoute } from './restartRoute.js';

const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const x = (name, to, rule = null) => ({ name, connected_region: to, ...(rule ? { access_rule: rule } : {}) });
const ev = (name, side) => ({ name, event: true, event_kind: 'game_state', event_id: `flag:${side}`, item: { name }, side, across: [], obstacle: { level: side, tag: 0 } });
/** Menu → Start → Cell (A, no way out) · Start → Shaft behind A (B, no way out) · Start → Vault behind A and B · Pit: no way out. */
const graph = ({ flag = true, menuEvent = false } = {}) => ({
    start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: flag } },
    regions: { 1: {
        Menu: { exits: [x('GameStart', 'Start')], locations: menuEvent ? [ev('A', 'Menu')] : [] },
        Start: { exits: [x('in', 'Cell'), x('deep', 'Shaft', has('A')), x('gate', 'Vault', { rule: 'And', children: [has('A'), has('B')] })], locations: [] },
        Cell: { exits: [], locations: menuEvent ? [] : [ev('A', 'Cell')] }, Shaft: { exits: [], locations: [ev('B', 'Shaft')] },
        Vault: { exits: [], locations: [] }, Pit: { exits: [], locations: [] }, Moon: { exits: [], locations: [] },
    } },
});
/** `planRoute` as the bot asks it; `asked`: how often for the first event. */
function ask(rules, inv, from, to, more = {}) {
    const regions = rules.regions['1'], rh = makeRuleHolds(rules);
    const ruleHolds = (rule, extra = []) => rh(rule, { ...inv, ...Object.fromEntries([...extra].map((n) => [n, 1])) });
    const given = { rules, playerId: '1', ruleHolds, held: () => Object.keys(inv) };
    const eventFirst = vi.fn(eventFirstFinder(given));
    const plain = { from, to, rules, eventPath: eventPathFinder(given), findPath: (a, b) => {
        const p = regionPathHops(regions, rh, a, b, inv);
        return p && { steps: p.path.map((region, i) => ({ region, exitUsed: i ? p.exits[i - 1] : null })), length: p.path.length - 1 };
    }, ...more };
    const t0 = performance.now();
    const now = planRoute({ ...plain, eventFirst });
    return { now, before: planRoute(plain), asked: eventFirst.mock.calls.length, ms: performance.now() - t0 };
}
const show = ({ route, kind }) => route && `${kind}: ${route.steps.map((s) => (s.restart ? 'RESTART' : s.event ? `BREAK ${s.event.name}` : s.exitUsed ?? s.region)).join(', ')}`;

describe('a small graph', () => {
    it('the first event, then the second, then the goal: a plan each', () => {
        const g = graph();
        expect(show(ask(g, {}, 'Start', 'Vault').now)).toBe('walk: Start, in, BREAK A');
        expect(show(ask(g, {}, 'Pit', 'Vault').now)).toBe('restart: Pit, RESTART, GameStart, in, BREAK A');
        expect(show(ask(g, { A: 1 }, 'Cell', 'Vault').now)).toBe('restart: Cell, RESTART, GameStart, deep, BREAK B');
        expect(show(ask(g, { A: 1, B: 1 }, 'Shaft', 'Vault').now)).toBe('restart: Shaft, RESTART, GameStart, gate');
    });
    it('the event where the player stands, on the restart target, or both', () => {
        expect(show(ask(graph(), {}, 'Cell', 'Vault').now)).toBe('walk: Cell, BREAK A');
        expect(show(ask(graph(), {}, 'Menu', 'Vault').now)).toBe('walk: Menu, GameStart, in, BREAK A');
        // B needs a Restart after it, so a walk from the menu alone does not do; the event of the menu is met on the way or first
        const m = graph({ menuEvent: true });
        expect(show(ask(m, {}, 'Pit', 'Vault').now)).toBe('restart: Pit, RESTART, BREAK A');
        expect(show(ask(m, {}, 'Menu', 'Vault').now)).toBe('walk: Menu, BREAK A');
    });
    it('the length counts the steps', () => {
        for (const from of ['Start', 'Pit', 'Cell']) {
            const { route } = ask(graph(), {}, from, 'Vault').now;
            expect(route.length).toBe(route.steps.length - 1);
        }
    });
    it('it is asked only with the flag, and only where there is no route; no event helps: today\'s refusal', () => {
        const bare = ask(graph({ flag: false }), {}, 'Start', 'Vault');
        expect([bare.asked, bare.now]).toEqual([0, { route: null, kind: null, why: 'no path from Start to Vault' }]);
        for (const [from, to, held] of [['Start', 'Cell', {}], ['Pit', 'Cell', {}], ['Start', 'Shaft', { A: 1 }], ['Cell', 'Shaft', { A: 1 }]]) {
            const r = ask(graph(), held, from, to);
            expect([r.asked, r.now, r.now.route !== null]).toEqual([0, r.before, true]);
        }
        for (const from of ['Start', 'Menu']) {
            const none = ask(graph(), {}, from, 'Moon');
            expect([none.asked, none.now, none.now.route]).toEqual([1, none.before, null]);
        }
    });
    it('the only door to the event landed in a solid: today\'s refusal', () => {
        const r = ask(graph(), {}, 'Start', 'Vault', { avoid: new Map([['in', []]]) });
        expect([r.asked, r.now]).toEqual([1, { route: null, kind: null, why: 'no path from Start to Vault, nor from the restart target Menu' }]);
    });
    it('a slot without such events has none to name', () => {
        const g = graph();
        for (const r of Object.values(g.regions[1])) r.locations = [];
        expect(eventFirstFinder({ rules: g, ruleHolds: () => true })).toBeNull();
    });
});

describe('the committed Seedling maze', () => {
    const load = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
    const rules = load(), events = gameStateEventsOf(rules), START = rules.regions['1'].Menu.exits[0].connected_region;
    const items = Object.fromEntries(Object.entries(rules.items['1']).filter(([n]) => n !== 'Goal' && !events.some((e) => e.item === n)).map(([n, i]) => [n, i.max_count ?? 9]));
    const LOCK = 'L20 flag 4: lock@32,80 cleared', { region: LOCK_AT } = events.find((e) => e.name === LOCK);

    it('two staircases swapped: Level 17 needs Level 20\'s lock, by a Restart where no walk leads there', () => {
        const world = swapDoors(load(), ...LOCK_FIRST);
        const first = ask(world, items, START, 'level_17');
        expect(first.before.why).toBe(`no path from ${START} to level_17, nor from the restart target Menu`);
        expect([first.now.kind, first.now.route.steps.at(-1).event.name, first.now.route.steps.at(-1).region]).toEqual(['walk', LOCK, LOCK_AT]);
        const stuck = ask(world, items, POCKET, 'level_17');
        expect(stuck.before.why).toBe(`no path from ${POCKET} to level_17, nor from the restart target Menu`);
        expect([stuck.now.kind, isRestartStep(stuck.now.route.steps[1]), stuck.now.route.steps.at(-1).event.name]).toEqual(['restart', true, LOCK]);
        const then = ask(world, { ...items, [LOCK]: 1 }, LOCK_AT, 'level_17');
        expect([then.asked, then.now.kind, then.now.route.steps.at(-1).region]).toEqual([0, 'restart', 'level_17']);
    });
    it('from the start and from the lock to every part of the committed world: wherever there was a route, the same one', () => {
        let routes = 0;
        for (const from of [START, LOCK_AT]) for (const to of Object.keys(rules.regions['1']).filter((_, i) => i % 5 === 0)) {
            if (from === to) continue;
            const { now, before, asked } = ask(rules, items, from, to);
            if (before.route) { routes += 1; expect([to, asked, now]).toEqual([to, 0, before]); }
        }
        expect(routes).toBeGreaterThan(0);
    });
});
