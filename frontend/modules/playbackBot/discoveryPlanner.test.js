import { describe, it, expect } from 'vitest';
import { planDiscoveryGoal, reachableArea } from './discoveryPlanner.js';

/**
 * A hand-built world. `regions[r] = { locations: [names], exits: [{name, to, needs?}] }`; `items` the bot holds;
 * `discovered` region names (their exits and locations are discovered: walk-to-reveal); `taken` "region/exit" keys.
 * The view hides an exit's destination unless it was taken or its destination region is discovered.
 */
function makeView({ regions, here, items = [], discovered = [here], taken = [], checked = [], locationNeeds = {} }) {
    const known = new Set(discovered);
    const takenSet = new Set(taken);
    const have = new Set(items);
    return {
        here,
        exitsOf: (r) => (regions[r]?.exits ?? []).map((e) => ({
            name: e.name,
            discovered: known.has(r),
            accessible: !e.needs || have.has(e.needs),
            to: takenSet.has(`${r}/${e.name}`) || known.has(e.to) ? e.to : null,
        })),
        locationsOf: (r) => regions[r]?.locations ?? [],
        isLocationDiscovered: (n) => Object.entries(regions).some(([r, v]) => known.has(r) && v.locations?.includes(n)),
        isLocationCheckable: (n) => !checked.includes(n) && (!locationNeeds[n] || have.has(locationNeeds[n])),
        isTaken: (r, e) => takenSet.has(`${r}/${e}`),
        checkedCount: checked.length,
        regionsFound: known.size,
    };
}

const LINE = {
    A: { locations: ['a1'], exits: [{ name: 'A>B', to: 'B' }] },
    B: { locations: ['b1', 'b2'], exits: [{ name: 'B>A', to: 'A' }, { name: 'B>C', to: 'C' }] },
    C: { locations: ['c1'], exits: [{ name: 'C>B', to: 'B' }] },
};

describe('planDiscoveryGoal — a: a reachable location comes first', () => {
    it('checks a location in the current region before taking any exit', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'A' }));
        expect(g).toMatchObject({ kind: 'location', locationName: 'a1', regionName: 'A', cost: 0, hops: [] });
    });

    it('walks back over KNOWN exits to the nearest unchecked location, with the hop list', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'C', discovered: ['A', 'B', 'C'], checked: ['c1'] }));
        expect(g).toMatchObject({ kind: 'location', locationName: 'b1', regionName: 'B', cost: 1 });
        expect(g.hops).toEqual([{ from: 'C', to: 'B', exit: 'C>B' }]);
    });

    it('skips a location whose rule needs an item the bot lacks', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'B', discovered: ['A', 'B'], locationNeeds: { b1: 'Key' } }));
        expect(g.locationName).toBe('b2');
        const withKey = planDiscoveryGoal(makeView({ regions: LINE, here: 'B', discovered: ['A', 'B'], items: ['Key'], locationNeeds: { b1: 'Key' } }));
        expect(withKey.locationName).toBe('b1');
    });

    it('never targets an undiscovered location, even one in reach by the rules', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'A', checked: ['a1'] }));
        expect(g.kind).toBe('exit');    // b1/b2 are in B, which is not discovered: no location goal
    });
});

describe('planDiscoveryGoal — b: an untaken exit when no location is left', () => {
    it('takes the untaken exit; its destination is unknown (to: null) and it is the final hop', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'A', checked: ['a1'] }));
        expect(g).toMatchObject({ kind: 'exit', exitName: 'A>B', regionName: 'A', to: null, toKnown: false });
        expect(g.hops).toEqual([{ from: 'A', to: null, exit: 'A>B' }]);
    });

    it('ranks an exit into an UNDISCOVERED region before a nearer untaken exit into a discovered one', () => {
        // In B: B>A is untaken and leads to A (discovered, known); B>C leads to C (unknown). Both 1 hop.
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'B', discovered: ['A', 'B'], taken: ['A/A>B'], checked: ['a1', 'b1', 'b2'] }));
        expect(g).toMatchObject({ kind: 'exit', exitName: 'B>C', toKnown: false });
        // A farther unknown exit still beats a nearer known one.
        const far = {
            A: { locations: [], exits: [{ name: 'A>B', to: 'B' }, { name: 'A>H', to: 'H' }] },
            B: { locations: [], exits: [{ name: 'B>A', to: 'A' }, { name: 'B>X', to: 'X' }] },
            H: { locations: [], exits: [{ name: 'H>A', to: 'A' }] },
            X: { locations: [], exits: [] },
        };
        const g2 = planDiscoveryGoal(makeView({ regions: far, here: 'A', discovered: ['A', 'B', 'H'], taken: ['A/A>B'] }));
        expect(g2).toMatchObject({ kind: 'exit', exitName: 'B>X', regionName: 'B', toKnown: false });
        expect(g2.hops).toEqual([{ from: 'A', to: 'B', exit: 'A>B' }, { from: 'B', to: null, exit: 'B>X' }]);
    });

    it('takes an untaken exit into a known region when no unknown one is left', () => {
        const g = planDiscoveryGoal(makeView({ regions: LINE, here: 'B', discovered: ['A', 'B', 'C'], taken: ['A/A>B', 'B>C', 'B/B>C'], checked: ['a1', 'b1', 'b2', 'c1'] }));
        expect(g).toMatchObject({ kind: 'exit', exitName: 'B>A', to: 'A', toKnown: true });
    });

    it('skips an exit that needs an item until the item arrives', () => {
        const gated = {
            A: { locations: [], exits: [{ name: 'Door', to: 'V', needs: 'Key' }] },
            V: { locations: ['v1'], exits: [] },
        };
        expect(planDiscoveryGoal(makeView({ regions: gated, here: 'A' })).kind).toBe('stop');
        expect(planDiscoveryGoal(makeView({ regions: gated, here: 'A', items: ['Key'] })))
            .toMatchObject({ kind: 'exit', exitName: 'Door', to: null });
    });

    it('NO PEEKING: never routes THROUGH an exit whose destination is unknown, even when it is the shortest way', () => {
        // A —P→ M —Q→ T (2 hops through M, whose arrival A has never seen) vs A —L1→ L —L2→ L2 —L3→ T (known, 3 hops).
        // M is undiscovered, so A's exit P shows "???": the route to T's location must take the long known way.
        const topo = {
            A: { locations: [], exits: [{ name: 'P', to: 'M' }, { name: 'L1', to: 'L' }] },
            M: { locations: [], exits: [{ name: 'Q', to: 'T' }] },
            L: { locations: [], exits: [{ name: 'L2', to: 'L2' }] },
            L2: { locations: [], exits: [{ name: 'L3', to: 'T' }] },
            T: { locations: ['t1'], exits: [] },
        };
        const g = planDiscoveryGoal(makeView({ regions: topo, here: 'A', discovered: ['A', 'L', 'L2', 'T'] }));
        expect(g).toMatchObject({ kind: 'location', locationName: 't1', cost: 3 });
        expect(g.hops.map((h) => h.exit)).toEqual(['L1', 'L2', 'L3']);
        expect(reachableArea(makeView({ regions: topo, here: 'A', discovered: ['A', 'L', 'L2', 'T'] })).order).not.toContain('M');
        // Once P has been TAKEN, the bot knows where it leads.
        const after = planDiscoveryGoal(makeView({ regions: topo, here: 'A', discovered: ['A', 'L', 'L2', 'T'], taken: ['A/P'] }));
        expect(after.hops.map((h) => h.exit)).toEqual(['L1', 'L2', 'L3']);   // M itself is still undiscovered: Q is ???
    });

    it('an undiscovered exit is neither a route nor a goal', () => {
        const view = makeView({ regions: LINE, here: 'A', checked: ['a1'] });
        const hidden = { ...view, exitsOf: (r) => view.exitsOf(r).map((e) => ({ ...e, discovered: false })) };
        expect(planDiscoveryGoal(hidden).kind).toBe('stop');
    });

    it('a part known only by its level (`byLevel`): its exit goes before a known one, among the unknown ones by distance, and is a way', () => {
        const exits = { A: [['old', 'O'], ['part', 'P'], ['new', null]], P: [['further', null]], O: [] };
        const view = (taken, first = null) => ({ here: 'A', locationsOf: () => [], isLocationDiscovered: () => true, isLocationCheckable: () => true, isTaken: (_r, e) => taken.includes(e),
            exitsOf: (r) => [...exits[r]].sort((a, b) => (b[0] === first) - (a[0] === first)).map(([name, to]) => ({ name, to, discovered: true, accessible: true, byLevel: name === 'part' })) });
        const goal = (...a) => { const { exitName, to, toKnown } = planDiscoveryGoal(view(...a)); return [exitName, to, toKnown]; };
        expect(goal([])).toEqual(['part', 'P', true]);
        expect(goal([], 'new')).toEqual(['new', null, false]); // an unknown one as near keeps its place
        expect(goal(['new'])).toEqual(['part', 'P', true]);
        expect(goal(['new', 'part'])).toEqual(['further', null, false]);
        expect(goal(['new', 'part', 'further'])).toEqual(['old', 'O', true]);
    });
});

describe('planDiscoveryGoal — c: the stop state', () => {
    it('stops with the counts when every reachable location is checked and every exit taken', () => {
        const g = planDiscoveryGoal(makeView({
            regions: LINE, here: 'C', discovered: ['A', 'B', 'C'],
            taken: ['A/A>B', 'B/B>C', 'C/C>B', 'B/B>A'], checked: ['a1', 'b1', 'b2', 'c1'],
        }));
        expect(g).toEqual({
            kind: 'stop', checked: 4, regionsFound: 3,
            reason: 'nothing reachable left in the discovered area: 4 locations checked, 3 regions found',
        });
    });

    it('names the hint (a discovery setting that hides region contents) in the stop reason', () => {
        const view = makeView({ regions: { A: { locations: [], exits: [] } }, here: 'A' });
        const g = planDiscoveryGoal({ ...view, hint: 'autoDiscoverLocations is off' });
        expect(g.reason).toMatch(/\(autoDiscoverLocations is off\)$/);
    });
});

describe('planDiscoveryGoal — determinism', () => {
    it('the same view gives the same goal, and the result is plain data', () => {
        const view = () => makeView({ regions: LINE, here: 'B', discovered: ['A', 'B'], taken: ['A/A>B'], checked: ['a1'] });
        const a = planDiscoveryGoal(view());
        const b = planDiscoveryGoal(view());
        expect(a).toEqual(b);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    });
});
