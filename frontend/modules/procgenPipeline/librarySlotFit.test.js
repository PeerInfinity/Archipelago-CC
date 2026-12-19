/**
 * Does a ready-made room suit a place in the sphere plan (⚖ the maintainer 2026-12-19)? The two sides, each alone: what the
 * plan says a player holds (`sphereSlot`), and which openings and places of a room serve (`placeInSlot`).
 * Whole worlds: `mazePackSphereWorld.test.js`.
 */
import { describe, expect, it } from 'vitest';
import { SLOT_MISS, firstWayThatFits, placeInSlot, sphereSlot } from './librarySlotFit.js';
import { sphereHeldItems } from './procgenPipelineEngine.js';

const has = (item, count) => ({ rule: 'Has', args: { item_name: item, ...(count ? { count } : {}) } });
const bag = (...items) => new Map(items.map((i) => [i, 1]));

describe('what the plan says', () => {
    const plan = { spheres: [{ sphere: 1, items: ['a', 'coin'] }, { sphere: 2, items: ['b', 'coin'] }, { sphere: 3, items: ['goal'] }] };
    const nodes = [
        { index: 0, parent: null, gate: [] },
        { index: 1, parent: 0, gate: ['a'] },
        { index: 2, parent: 1, gate: ['coin'], gateCounts: { coin: 2 } },
        { index: 3, parent: 1, gate: [] },
    ];
    const slot = (i, startingItems) => sphereSlot(plan, nodes[i], nodes, { startingItems, heldAt: (n) => sphereHeldItems(plan, n, nodes) });

    it('a player can have everything the spheres before the place hold, and surely carries only the locks on the way', () => {
        expect(slot(1).held).toEqual(new Map([['a', 1], ['coin', 1]]));
        expect(slot(1).sure).toEqual(bag('a'));
        expect(slot(2).sure).toEqual(new Map([['a', 1], ['coin', 2]]));
        expect(slot(2).held).toEqual(new Map([['a', 1], ['coin', 2], ['b', 1]]));
        expect(slot(0).held).toEqual(new Map());
    });
    it('a way on is judged by what the player has when the plan takes them there', () => {
        expect(slot(1).onward(nodes[2]).get('b')).toBe(1);
        expect(slot(1).onward(nodes[3]).has('b')).toBe(false);
    });
    it('starting items count everywhere, beside the same item in the plan', () => {
        const s = slot(1, ['key', 'coin']);
        for (const m of [s.held, s.sure, s.world, s.onward(nodes[3])]) expect(m.get('key')).toBe(1);
        expect(s.held.get('coin')).toBe(2);
        expect(s.world.get('coin')).toBe(3);
        expect(slot(1).world.has('key')).toBe(false);
    });
});

describe('which openings and places serve', () => {
    const base = {
        slot: { held: bag('red'), world: bag('red', 'blue') },
        nItems: 1,
        places: [has('blue'), null],
        exits: [{ id: 'n', side: 'N', need: has('blue') }, { id: 'e', side: 'E', need: null }],
        children: [{ side: 'E', held: bag('red') }, { side: 'S', held: bag('red', 'blue') }],
    };
    const fit = (over) => placeInSlot({ ...base, ...over });

    it('items go on the places that can be reached, children on openings they can open by then', () => {
        expect(fit()).toEqual({ exits: new Map([['e', 'E'], ['n', 'S']]), places: [1] });
        // a child's own wall is only a wish: the other child can't open n, so it gets e
        expect(fit({ children: [{ side: 'E', held: bag('red', 'blue') }, { side: 'S', held: bag('red') }] }).exits)
            .toEqual(new Map([['n', 'E'], ['e', 'S']]));
    });
    it.each([
        ['too few openings', { children: [...base.children, { side: 'W', held: new Map() }] }, SLOT_MISS.openings],
        ['too few places', { nItems: 3 }, SLOT_MISS.places],
        ['too few places reached', { nItems: 2 }, SLOT_MISS.reach(1, 2)],
        ['a place no item of the world opens', { places: [null, has('gold')] }, SLOT_MISS.missing(1)],
        ['a way on that stays shut', { children: base.children.map((c) => ({ ...c, held: bag('red') })) }, SLOT_MISS.onward(2)],
        ['a wall without an opening, when walls must match', { sameWall: true }, SLOT_MISS.wall],
        ['an opening on the right wall that stays shut, when walls must match',
            { sameWall: true, children: [{ side: 'N', held: bag('red') }] }, SLOT_MISS.onward(1)],
        ['a wall whose only opening is the way in, when walls must match', { sameWall: true, wayInSide: 'S' }, SLOT_MISS.openings],
    ])('%s', (_, over, miss) => { expect(fit(over)).toEqual({ miss }); });

    it('the words fit the numbers', () => {
        expect([[1, 2], [0, 2], [0, 1]].map(([n, all]) => SLOT_MISS.reach(n, all).reason.split(' be reached')[0]))
            .toEqual(['only 1 of its 2 item places can', 'none of its 2 item places can', "its item place can't"]);
        expect(SLOT_MISS.wall.reason).toBe('it has no opening on a wall that needs one ("Require same wall" is ticked)');
        expect(SLOT_MISS.missing(2).reason).toBe("2 item places need items this world doesn't have");
    });

    it('the first way in that suits is used; when none does, the one that came closest says why', () => {
        const tried = (answers) => firstWayThatFits(Object.keys(answers), (w) => answers[w]);
        expect(tried({ a: { miss: SLOT_MISS.back }, b: { places: [1] }, c: { places: [2] } })).toEqual({ places: [1], way: 'b' });
        expect(tried({ a: { miss: SLOT_MISS.back }, b: { miss: SLOT_MISS.onward(1) }, c: { miss: SLOT_MISS.reach(0, 1) } })).toEqual({ miss: SLOT_MISS.onward(1) });
        expect(tried({})).toEqual({ miss: SLOT_MISS.openings });
    });
});
