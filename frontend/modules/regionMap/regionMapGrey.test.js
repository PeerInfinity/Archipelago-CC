/** The Region Map outlines the rooms of the Loops queue that do not fit: dashed, and the way and the player over it. */
import { expect, it, vi } from 'vitest';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});
const { RegionMapUI } = await import('./regionMapUI.js');

it('dashed grey for `greyKeys`, solid blue for the way, white for the player\'s room last', () => {
    const drawn = [];
    const ctx = { dash: [], setLineDash(d) { this.dash = d; }, strokeRect(x) { drawn.push(`${x > 5 ? 'B' : 'A'} ${this.strokeStyle} ${this.dash.length ? 'dashed' : 'solid'}`); } };
    const frame = (key, x) => [key, { key, cell: { x, y: 0, w: 5, h: 5 } }];
    const map = Object.assign(Object.create(RegionMapUI.prototype), { frames: new Map([frame('A', 0), frame('B', 10)]), camera: { x: 0, y: 0, zoom: 1 }, vp: { w: 0, h: 0 }, hover: null, selected: null });
    map._visibilityOf = () => 'shown';
    map._drawMarkers(ctx, { path: [{ destinationRegion: 'a' }], regions: new Map([['a', { displayKey: 'A' }]]), greyKeys: ['B'], currentDisplayRegion: 'A' });
    expect(drawn).toEqual(['B #b8b8b8 dashed', 'A #4fc3f7 solid', 'A #ffffff solid']);
    drawn.length = 0;
    map._visibilityOf = (key) => (key === 'B' ? 'hidden' : 'shown');
    map._drawMarkers(ctx, { path: [], regions: new Map(), greyKeys: ['B'], currentDisplayRegion: null });
    expect(drawn).toEqual([]);
});
