/** Through the parts of a level without moves in the Loops queue (⚖ the maintainer 2026-12-30, 8c2c707a): which part is walked to next. */
import { describe, expect, it } from 'vitest';
import { exitsByTheRules, levelTrip, partsOnTheWay } from './mazeLevelLegs.js';

const level = (lines, open = () => true) => ({
    parts: ['a', 'b', 'c', 'd'],
    exitsOf: (part) => lines.filter(([from]) => from === part).map(([, to, rule]) => ({ to, ...(rule ? { rule } : {}) })),
    holds: open,
});
const LINES = [['a', 'd', 'key'], ['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'out'], ['out', 'd']];

describe('partsOnTheWay', () => {
    it('the fewest lines that are open now, `to` the last', () => {
        expect(partsOnTheWay('a', 'd', level(LINES))).toEqual(['d']);
        expect(partsOnTheWay('a', 'd', level(LINES, () => false))).toEqual(['b', 'c', 'd']);
    });
    it('no open way: as the level is built; never through another level', () => {
        expect(partsOnTheWay('a', 'd', level([['a', 'b', 'x'], ['b', 'd', 'x']], () => false))).toEqual(['b', 'd']);
        expect(partsOnTheWay('a', 'd', level([['a', 'out'], ['out', 'd']]))).toBeNull();
        expect(partsOnTheWay('d', 'a', level(LINES))).toBeNull();
        expect(partsOnTheWay('a', 'a', level(LINES))).toBeNull();
    });
    it('only what is open now, when that is asked', () => {
        expect(partsOnTheWay('a', 'd', level([['a', 'b', 'x'], ['b', 'd', 'x']], () => false), true)).toBeNull();
        expect(partsOnTheWay('a', 'd', level(LINES, () => false), true)).toEqual(['b', 'c', 'd']);
    });
    it('reads the exits of the static data', () => {
        const regions = new Map([['a', { exits: [{ name: 'x', connected_region: 'b', access_rule: { rule: 'Has' } }] }]]);
        expect(exitsByTheRules(regions, 'a')).toEqual([{ to: 'b', rule: { rule: 'Has' } }]);
        expect(exitsByTheRules(regions, 'zz')).toEqual([]);
        expect(exitsByTheRules(undefined, 'a')).toEqual([]);
    });
});

describe('levelTrip', () => {
    const check = { type: 'locationCheck', locationName: 'chest', sourceRegion: 'd' }, after = { type: 'regionMove', sourceRegion: 'd', destinationRegion: 'out' };
    const trip = (entry, more = {}) => levelTrip(entry, after, { inLevel: (r) => r.length === 1, partsTo: (from, to) => partsOnTheWay(from, to, level(LINES, () => false)), oneWalk: () => false, ...more });
    const legs = (t, ...at) => at.map((here) => { const { action, next, leg } = t.next(here); return leg ? [`>${action.destinationRegion}`, next.type === 'regionMove' ? `>${next.destinationRegion}` : next.locationName] : [action, next]; });

    it('part by part, each told what follows it, then the entry with the one behind it', () => {
        expect(legs(trip(check), 'a', 'b', 'c', 'd')).toEqual([['>b', '>c'], ['>c', '>d'], ['>d', 'chest'], [check, after]]);
    });
    it('one walk to a whole entry is taken, also after a part', () => {
        expect(legs(trip(check, { oneWalk: () => true }), 'a')).toEqual([[check, after]]);
        let n = 0;
        expect(legs(trip(check, { oneWalk: () => { n += 1; return n === 2; } }), 'a', 'b')).toEqual([['>b', '>c'], [check, after]]);
        expect(legs(trip(after, { oneWalk: () => true }), 'a')).toEqual([[after, after]]);
    });
    it('after a no, a move out goes only where the rules let it now; a check, and what is too long to tell, any way', () => {
        const asked = [], ask = (entry, one) => legs(trip(entry, { oneWalk: () => one, partsTo: (_f, _t, openOnly) => { asked.push(openOnly); return null; } }), 'a');
        ask(after, false); ask(after, undefined); ask(check, false); ask(check, undefined);
        expect(asked).toEqual([true, false, false, false]);
    });
    it('a part come to again ends the legs', () => {
        expect(legs(trip(check), 'a', 'b', 'a')).toEqual([['>b', '>c'], ['>c', '>d'], [check, after]]);
    });
    it('in its own part, from or in another level, without a way, and an Explore: the entry as it is', () => {
        const explore = { type: 'customAction', actionName: 'explore', sourceRegion: 'd' };
        expect(legs(trip(check), 'd')).toEqual([[check, after]]);
        expect(legs(trip(check), 'out')).toEqual([[check, after]]);
        expect(legs(trip({ ...check, sourceRegion: 'out' }), 'a')).toEqual([[{ ...check, sourceRegion: 'out' }, after]]);
        expect(legs(trip(check, { partsTo: () => null }), 'a')).toEqual([[check, after]]);
        expect(legs(trip(explore), 'a')).toEqual([[explore, after]]);
    });
});
