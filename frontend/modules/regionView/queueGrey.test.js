/** What a map draws grey of the Loops queue: only where nothing of the way is drawn. */
import { describe, expect, it } from 'vitest';
import { greyOf } from './queueGrey.js';

const move = (text) => { const [sourceRegion, destinationRegion] = text.split('>'); return { type: 'regionMove', sourceRegion, destinationRegion }; };
const grey = (path, not, keyOf) => { const { rooms, lines } = greyOf({ path: path.map(move), grey: not.map(move) }, keyOf); return [[...rooms].join(' '), lines.map((l) => l.join('-')).join(' ')]; };

describe('greyOf', () => {
  it('a room and a line of the way are not grey, in whichever direction they are used', () => {
    expect(grey(['M>A', 'A>B'], ['B>A', 'B>C'])).toEqual(['C', 'B-C']);
  });
  it('the room the way begins in is on the way', () => { expect(grey(['M>A'], ['C>M'])).toEqual(['C', 'C-M']); });
  it('two grey moves that follow each other are joined by no line', () => { expect(grey([], ['A>B', 'C>D'])).toEqual(['A B C D', 'A-B C-D']); });
  it('a check or an Explore has its room and no line', () => {
    const { rooms, lines } = greyOf({ path: [], grey: [{ type: 'locationCheck', sourceRegion: 'A' }] });
    expect([[...rooms], lines]).toEqual([['A'], []]);
  });
  it('a level is one: grey only without a part on the way, and no line inside it', () => {
    const level = (n) => n.split('_')[0];
    expect(grey(['M>L_a'], ['L_a>L_b', 'K_a>K_b', 'K_b>L_b'], level)).toEqual(['K', 'K-L']);
  });
  it('nothing without a queue', () => { for (const x of [null, undefined, { path: [] }]) expect(greyOf(x)).toEqual({ rooms: new Set(), lines: [] }); });
});
