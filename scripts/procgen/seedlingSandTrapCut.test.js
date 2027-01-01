/**
 * rules-l8-weapon — the sand trap cut on hand-built rooms, then on the game's own map: the one way past a live trap costs
 * the kill arms for an entry with no other kill, and nothing anywhere else.
 */
import { describe, expect, it } from 'vitest';

import { drillWatches, sandTrapCuts, stampSandTrapCuts, withoutSandTrapCuts } from './seedlingSandTrapCut.js';
import { KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import {
    PLAYTHROUGH_MAP, playthroughGridFor, playthroughSandTrapCuts,
} from './make-seedling-playthrough-rules.mjs';

const ARMS = { flag: 'hasSword' };
/** `#` wall, `~` gated floor, anything else open; `S` trap, `D` drill, `b` button, `a` arrowtrap on floor. */
function room(rows, { shoot = '0', tset = '0' } = {}) {
    const entities = [];
    const cells = rows.flatMap((row, y) => [...row].map((c, x) => {
        const at = { x: x * 16, y: y * 16 };
        if (c === 'S') entities.push({ type: 'sandtrap', ...at, attrs: {} });
        if (c === 'D') entities.push({ type: 'drill', ...at, attrs: {} });
        if (c === 'b') entities.push({ type: 'button', ...at, attrs: { tset: '0' } });
        if (c === 'a') entities.push({ type: 'arrowtrap', ...at, attrs: { tset, shoot } });
        return { kind: c === '#' ? 'wall' : c === '~' ? 'gated' : 'open', conditions: c === '~' ? [{ flag: 'canSwim' }] : [] };
    }));
    return [{ level: 1, entities }, { width: rows[0].length, height: rows.length, origin: { x: 0, y: 0 }, cells }];
}
const gated = (rows, entries, { goals = [], ...opts } = {}) => sandTrapCuts(...room(rows, opts), { entries, goals }).map((c) => c.gated.sort());
const ENDS = [[1, 0], [1, 4]];

describe('the cut', () => {
    it('a trap in the only way costs both directions when nothing else kills it', () => {
        expect(gated(['#.#', '#.#', '#S#', '#.#', '#.#'], ENDS)).toEqual([['N', 'S']]);
    });
    it('a trap one can walk round costs nothing, over floor or over gated floor', () => {
        expect(gated(['#..', '#..', '#S.', '#..', '#..'], ENDS)).toEqual([]);
        expect(gated(['#..', '#..', '#S~', '#..', '#..'], ENDS)).toEqual([]);
    });
    it('a trap before a dead end with nothing in it costs nothing', () => {
        expect(gated(['#.#', '#.#', '#S#', '#.#', '#.#'], [[1, 0]])).toEqual([]);
    });
    it('a trap before a location costs the way in from the door only', () => {
        expect(gated(['#.#', '#.#', '#S#', '#.#', '#.#'], [[1, 0]], { goals: [[1, 4]] })).toEqual([['S']]);
    });
    it('a location entered only over the trap costs every way onto it, though the trap can be walked round', () => {
        const [level, grid] = room(['#...#', '#...#', '#.S.#', '#...#']);
        const at = { entries: [[2, 3]], goals: [[2, 1]] };
        expect(sandTrapCuts(level, grid, at)).toEqual([]);
        grid.cells[1 * 5 + 2] = { kind: 'directional', conditions: [], enter: { E: null, S: null, W: null } }; // a chest: from below
        expect(sandTrapCuts(level, grid, at).map((c) => c.gated.sort())).toEqual([['E', 'N', 'W']]);
    });
});

describe('the free kill', () => {
    it('the side whose button arms the lane is free, the other pays', () => {
        expect(gated(['#ab', '#..', '#S#', '#.#', '#.#'], ENDS)).toEqual([['N']]);
        expect(gated(['#a#', '#.#', '#S#', '#.b', '#.#'], ENDS)).toEqual([['S']]);
    });
    it('a button behind a gate, of another group, or a trap out of the lane does not help', () => {
        expect(gated(['#a~b', '#.##', '#S##', '#.##', '#.##'], ENDS)).toEqual([['N', 'S']]);
        expect(gated(['#ab', '#..', '#S#', '#.#', '#.#'], ENDS, { tset: '1' })).toEqual([['N', 'S']]);
        expect(gated(['#.b', '#.#', '#S#', '#a#', '#.#'], ENDS)).toEqual([['N', 'S']]);
    });
    it('a trap in the lane of an arrowtrap that always shoots is free from both sides', () => {
        expect(gated(['#a#', '#.#', '#S#', '#.#', '#.#'], ENDS, { shoot: '1' })).toEqual([[]]);
    });
});

describe('a drill (rules-l88-drill)', () => {
    const rows = (...args) => sandTrapCuts(...room(...args), { entries: [[1, 0], [1, 6]], goals: [] })
        .map((c) => [c.tile.join(), [...c.gated].sort().join('')]);
    it('in the only way, its own tile is charged from both sides', () => {
        expect(rows(['#.#', '#.#', '#.#', '#D#', '#.#', '#.#', '#.#'])).toEqual([['1,3', 'NS']]);
    });
    it('beside the only way, the nearest tile all ways share is charged from both sides', () => {
        expect(rows(['#.##', '#.##', '#.##', '#.D#', '#.##', '#.##', '#.##'])).toEqual([['1,3', 'NS']]);
    });
    it('up to 48 px off the way it still costs, farther it does not', () => {
        const at = (gap) => rows(Array.from({ length: 7 }, (_, y) => (y === 3 ? `#.${'.'.repeat(gap)}D#` : `#.${'#'.repeat(gap + 2)}`)));
        expect(at(2)).toEqual([['1,3', 'NS']]);
        expect(at(3)).toEqual([]);
    });
    it('a wall between the drill and the way costs nothing', () => {
        expect(rows(['#.###', '#.###', '#.###', '#.#D#', '#.###', '#.###', '#.###'])).toEqual([]);
    });
    it('a way with no single tile to share costs nothing', () => {
        expect(rows(['.....#', '.....#', '.....#', '....D#', '.....#', '.....#', '.....#'])).toEqual([]);
    });
    it('an arrow lane is no free kill: a drill moves', () => {
        expect(rows(['#.#', '#a#', '#.#', '#D#', '#.#', '#.#', '#.#'], { shoot: '1' })).toEqual([['1,3', 'NS']]);
    });
});

describe('the stamp', () => {
    it('charges the steps into the trap and nothing else', () => {
        const [level, grid] = room(['#ab', '#..', '#S#', '#.#', '#.#']);
        const out = stampSandTrapCuts(level, grid, sandTrapCuts(level, grid, { entries: ENDS, goals: [] }), ARMS);
        const moved = out.cells.map((c, i) => (c === grid.cells[i] ? null : i)).filter((i) => i !== null);
        expect(moved).toEqual([2 * 3 + 1]);
        expect(out.cells[7].enter).toEqual({ N: [ARMS] });
        expect(grid.cells[7].enter).toBeUndefined();
    });
    it('comes off again whole for the maze worlds', () => {
        const [level, grid] = room(['#ab', '#..', '#S#', '#.#', '#.#']);
        const out = stampSandTrapCuts(level, grid, sandTrapCuts(level, grid, { entries: ENDS, goals: [] }), ARMS);
        expect(withoutSandTrapCuts(out).cells).toEqual(grid.cells.map((c, i) => (i === 7 ? { ...c, labels: [] } : c)));
        expect(withoutSandTrapCuts(grid)).toBe(grid);
    });
    it('refuses a trap on a cell that is not plain floor', () => {
        const [level, grid] = room(['#.#', '#.#', '#S#', '#.#', '#.#']);
        grid.cells[7] = { kind: 'gated', conditions: [ARMS] };
        expect(() => stampSandTrapCuts(level, grid, sandTrapCuts(level, grid, { entries: ENDS, goals: [] }), ARMS)).toThrow(/sandtrap@16,32 stands on a gated cell/);
    });
});

describe('the game', () => {
    const rowsOf = (type) => {
        const levels = PLAYTHROUGH_MAP.levels.filter((l) => (l.entities ?? []).some((e) => e.type === type));
        return levels.flatMap((l) => {
            const grid = playthroughGridFor(l);
            return playthroughSandTrapCuts.get(l.level).filter((c) => c.trap.startsWith(`${type}@`)).map((c) => [l.level, c, grid]);
        });
    };
    const charged = (rows) => {
        for (const [, { tile: [x, y], gated: dirs }, grid] of rows) {
            expect(grid.cells[y * grid.width + x].enter).toEqual(Object.fromEntries(dirs.map((d) => [d, [KILL_ARM_CONDITION]])));
        }
    };
    it('two traps of the whole map are charged: L8 north onto the upper one, L36 the one under the chest, at the kill locks\' arms', () => {
        const rows = rowsOf('sandtrap');
        expect(rows.map(([level, c]) => [level, c.trap, [...c.gated].sort(), c.free])).toEqual([
            [8, 'sandtrap@96,80', ['N'], ['arrowtrap@96,16']],
            [36, 'sandtrap@64,64', ['E', 'N', 'W'], []],
        ]);
        const chest = PLAYTHROUGH_MAP.levels.find((l) => l.level === 36).entities.find((e) => /chest/.test(e.type));
        expect([chest.x, chest.y + 16], 'the trap stands right under the chest').toEqual([64, 64]);
        charged(rows);
    });
    it('the drills of L28, L88 and L91 are charged from both sides, each on the nearest tile all ways share', () => {
        const rows = rowsOf('drill');
        expect(rows.map(([level, c]) => [level, c.trap, c.tile])).toEqual([
            [28, 'drill@80,96', [3, 6]],
            [88, 'drill@128,160', [8, 9]],
            [91, 'drill@64,80', [4, 5]],
        ]);
        charged(rows);
    });
    it('one rope of the map hangs where a drill sees it: L28\'s, whose cut costs a weapon too', () => {
        const watched = PLAYTHROUGH_MAP.levels.flatMap((l) => (l.entities ?? [])
            .filter((e) => e.type === 'rope' && drillWatches(l, playthroughGridFor(l), e)).map(() => l.level));
        expect(watched).toEqual([28]);
    });
});
