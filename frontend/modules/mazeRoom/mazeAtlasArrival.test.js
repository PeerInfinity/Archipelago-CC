// maze-ledge-arrival (⚖ the maintainer 2026-12-22): a placed map room's arrival never takes a WIRED exit's last free
// tile. `arrivalClosingNoExit` picks the tile; `instantiateAtlasEntryForSpecs` asks it when the arrival becomes an exit.
//
// The rooms are drawn: `#` wall, `.` floor, `A` the projection's arrival, `1`..`9` the map's exits in payload order,
// `g` a gated floor tile, `i` an item. How many exits are wired is the number of child sides the slot asks for.
import { describe, it, expect } from 'vitest';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import './mazeRoomLibrary.js'; // registers maze (side effect on import)

const maze = substrateRegistry.get('maze');
const GATE = { id: 'gate', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Torch' } } };

function room(drawn) {
    const rows = drawn.length > 1 ? drawn : [...drawn, '#'.repeat(drawn[0].length)]; // a world has two rows or more
    const cells = rows.flatMap((row, y) => [...row].map((c, x) => ({ c, x, y })));
    const at = (c) => cells.filter((t) => t.c === c).map(({ x, y }) => ({ x, y }));
    const exits = cells.filter((t) => /\d/.test(t.c)).sort((a, b) => a.c.localeCompare(b.c))
        .map(({ c, x, y }) => ({ exit_id: `door_${c}`, exitName: `door_${c}`, x, y, side: null }));
    return {
        entry_id: 'toy__room', substrate: 'maze', exits: [], entrances: [], location_slots: at('i').length,
        payload: {
            width: rows[0].length, height: rows.length,
            tiles: cells.map((t) => (t.c === '#' ? 1 : 0)),
            entrance: at('A')[0], exits,
            obstacles: at('g').map((t) => ({ ...t, id: 'gate' })),
            items: at('i').map((t) => ({ ...t, id: 'Seal', locationName: 'Toy - Chest' })),
            obstacleLib: { gate: GATE },
        },
    };
}

const SIDES = ['N', 'E', 'S'];
function place(entry, wired, arrivalIsExit = true) {
    const { region, notes } = maze.instantiateAtlasEntryForSpecs(entry, {
        region_id: 'r', exitSides: ['W', ...SIDES.slice(0, wired)], locationSpecs: [], arrivalIsExit,
    });
    return { region, notes, at: [region.entrance.x, region.entrance.y] };
}
const noted = ({ notes }) => notes.some((n) => n.kind === 'arrival_closes_exit');

describe('a placed map room\'s arrival', () => {
    it('moves to the next tile when it is a wired exit\'s last free one', () => {
        const p = place(room(['1A..']), 1);
        expect(p.at).toEqual([2, 0]);
        expect(noted(p)).toBe(false);
    });

    it('stays when the exit has another free tile', () => {
        expect(place(room(['1A.', '...']), 1).at).toEqual([1, 0]);
    });

    it('stays when the exit beside it is not wired in this world', () => {
        expect(place(room(['1A..']), 0).at).toEqual([1, 0]);
    });

    it('stays when no back exit will stand on it', () => {
        expect(place(room(['1A..']), 1, false).at).toEqual([1, 0]);
    });

    it('a gated tile is not a free one beside the exit', () => {
        expect(place(room(['1A.', 'g#.']), 1).at).toEqual([2, 0]);
    });

    it('another wired exit is not a free tile beside the exit', () => {
        expect(place(room(['1A.', '2#.']), 2).at).toEqual([2, 0]);
        expect(place(room(['1A.', '2#.']), 1).at).toEqual([1, 0]); // 2 unwired: plain floor
    });

    it('takes the nearest tile, and of two equally near the first in row order', () => {
        expect(place(room(['1A.', '#..']), 1).at).toEqual([2, 0]); // right (row 0) before below (row 1)
        expect(place(room(['#.#', '1A.', '#.#']), 1).at).toEqual([1, 0]); // above, before right, before below
        // The first tile in row order is two steps away, the nearest is one.
        expect(place(room(['##..', '1A#.', '#...']), 1).at).toEqual([1, 2]);
    });

    it('passes over a tile that would close another wired exit', () => {
        expect(place(room(['1A.2', '##.#']), 2).at).toEqual([2, 1]);
    });

    it('never lands on an item or on a door this world does not use', () => {
        expect(place(room(['1Ai.']), 1).at).toEqual([3, 0]);
        expect(place(room(['1A2.']), 1).at).toEqual([3, 0]);
    });

    it('never crosses a gate or a wired exit to get there', () => {
        for (const p of [place(room(['1Ag.']), 1), place(room(['1A2.', '###.']), 2)]) {
            expect(p.at).toEqual([1, 0]);
            expect(noted(p)).toBe(true);
        }
    });

    it('a tile with an entry gate from any side is not free', () => {
        const entry = room(['1A..', '#..#']);
        entry.payload.entry_gates = [{ x: 2, y: 0, dir: 'W', gate: null }];
        expect(place(entry, 1).at).toEqual([1, 1]);
    });

    it('stays, with a note, when there is no other tile', () => {
        const p = place(room(['1A']), 1);
        expect(p.at).toEqual([1, 0]);
        expect(noted(p)).toBe(true);
    });

    it('the rules are taken from the tile the player really arrives on', () => {
        const p = place(room(['1A..']), 1);
        expect(p.region.extracted_rules.entrance).toEqual(p.region.entrance);
        expect(p.region.playable_payload.entrance).toEqual(p.region.entrance);
    });

    it('decides again from the exits wired NOW, and never changes the pool entry', () => {
        const entry = room(['1A..']);
        const before = JSON.stringify(entry);
        expect([0, 1, 0, 1].map((wired) => place(entry, wired).at[0])).toEqual([1, 2, 1, 2]);
        expect(JSON.stringify(entry)).toBe(before);
    });
});
