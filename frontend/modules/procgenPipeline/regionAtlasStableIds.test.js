/**
 * ⛓ tile-door-sink (ii) — `stableComponentIds`, the analyzer's naming rule, on synthetic grids. A piece's id is the id of
 * the component it lies in with its door sinks (`isDoorSink`) counted OPEN; a split keeps the parent id on its largest
 * piece (tie: the piece holding a door landing, then the least tile); every other piece takes its own least tile, skipping
 * ids already issued in the region. A grid with no door sink is named exactly as before. The real-data pins (every
 * playthrough level, with mutants) are `scripts/procgen/seedlingDoorSink.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { findComponents } from './regionAtlasAnalyzer.js';

/** A synthetic grid: `#` wall, `.` open, `D` door sink (was open), `G` door sink (was gated), `L` open landing (`doorLandings`). */
function synth(rows) {
    const cells = [];
    const doorLandings = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '#') cells.push({ kind: 'wall' });
        else if (ch === 'D') cells.push({ kind: 'sink', sunkFrom: 'open', labels: ['door'] });
        else if (ch === 'G') cells.push({ kind: 'sink', sunkFrom: 'gated', labels: ['door'] });
        else cells.push({ kind: 'open' });
        if (ch === 'L') doorLandings.push([x, y]);
    }));
    return { width: rows[0].length, height: rows.length, cells, doorLandings };
}
const ids = (rows) => findComponents(synth(rows)).components.map((c) => c.id);

describe('stableComponentIds — the naming rule, on synthetic grids', () => {
    it('a grid with no door sink names every piece by its own least tile, as before', () => {
        expect(ids(['..#..', '..#..'])).toEqual(['r0c0', 'r0c3']);
    });
    it('a door sink that splits a component: the LARGEST piece keeps the parent id, the other takes its own least tile', () => {
        expect(ids(['.....D..'])).toEqual(['r0c0', 'r0c6']);
        const comps = findComponents(synth(['..D.....'])).components;
        // the smaller piece's least tile IS the kept parent id, so it takes its next tile
        expect(comps.map((c) => [c.anchor, c.id])).toEqual([[[0, 0], 'r0c1'], [[3, 0], 'r0c0']]);
    });
    it('an id is a LABEL: a door on the least tile keeps the piece its old id, though the tile is not walkable', () => {
        expect(ids(['D....'])).toEqual(['r0c0']);
    });
    it('a door sunk from a GATED cell was never part of a component, so it names nothing', () => {
        expect(ids(['G....'])).toEqual(['r0c1']);
        expect(ids(['..G..'])).toEqual(['r0c0', 'r0c3']);
    });
    it('a one-tile piece whose tile IS the kept parent id takes the next free tile of its door-open component', () => {
        expect(ids(['.D...'])).toEqual(['r0c1', 'r0c0']);
    });
    it('a size tie goes to the piece holding a door landing, then to the least tile', () => {
        expect(ids(['..D..'])).toEqual(['r0c0', 'r0c3']);
        expect(ids(['..DL.'])).toEqual(['r0c1', 'r0c0']);
    });
    it('no id is issued twice in a region (several components, several splits)', () => {
        const all = ids(['.D..#..D.', '#####....', '.D.#.D...']);
        expect(new Set(all).size).toBe(all.length);
    });
});

