/**
 * A CHECK NOBODY ASKED FOR IS NOT PAID ON THE WAY. The shortest walk through a level of several parts can step on another check, which costs its
 * mana. Such a walk is not taken: the way goes part by part, and its price is made the same way. Level 43 with its Wand, Level 89 with its Feather;
 * the real queue, panel and ROM on the committed Seedling maze.
 *
 * Mutants, each red here: the condition out of the walk only; out of the price only; `checked` ignored; the goal's own cell counted; the walk
 * that isn't taken kept as the way found.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { HELD, RULES, STATIC, check, move, run, visit } from './mazeWalkForecast.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const WAND = 'Level 043 - Wand', FEATHER = 'Level 089 - Feather', TOTEM = 'Level 043 - Totem of Lacste';
// `through`: what every way there steps on
const L43 = { door: move('level_40__r26c13', 'level_43__r13c7'), through: [TOTEM], goal: move('level_43__r3c8', 'level_37__r0c18') };
const L89 = { door: move('level_91__r4c1', 'level_89__r1c10'), through: [], goal: move('level_89__r11c12', 'level_0__r2c13') };
const asQueued = (e) => (e.type === 'locationCheck' ? { check: e.locationName, in: e.sourceRegion } : [e.sourceRegion, e.destinationRegion, e.exitUsed]);
/** The locations each entry's planned walk steps on. */
const steppedOn = ({ door, checked = [] }, ...goals) => run(visit({ sourceRegion: door.sourceRegion, targetRegion: door.destinationRegion, exitName: door.exitUsed }, door.destinationRegion, goals, { checked }))
    .rows.map((steps) => steps?.flatMap((s) => s.location ?? []) ?? null);

/** The player in front of `door`, with `checked` already made. */
async function before({ door }, view, checked = []) {
    const R = await makeRig(RULES, { view, start: door.sourceRegion, held: HELD });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity });
    R.snap.checkedLocations.push(...checked);
    R.p.externalCheckedLocations = new Set(checked);
    await R.enter(door.sourceRegion);
    const asked = vi.spyOn(R.p, '_hasOneWalkFor');
    return { R, asked, play: (...goals) => R.rowPrices(() => R.queue([door, ...goals].map(asQueued), 'bot')) };
}
const same = ({ shown, paid }) => { expect(shown).not.toContain(null); shown.forEach((s, i) => expect(paid[i]).toBeCloseTo(s, 6)); };

describe.each(['js', 'nes'])('%s view', (view) => {
    it.each([['Level 43', L43], ['Level 89', L89]])('%s: the check beside the way stays, and what is shown is paid', async (_, L) => {
        const { R, asked, play } = await before(L, view);
        same(await play(L.goal));
        expect(asked.mock.results[0].value).toBeUndefined();
        expect([R.snap.checkedLocations, R.gs.getCurrentRegion(), R.errors]).toEqual([L.through, L.goal.destinationRegion, []]);
    }, 60000);

    it('one that is checked already is no reason: the one walk is taken, over its cell', async () => {
        const { R, asked, play } = await before(L43, view, [WAND, TOTEM]);
        same(await play(L43.goal));
        expect([asked.mock.results.map((r) => r.value), R.gs.getCurrentRegion()]).toEqual([[true], L43.goal.destinationRegion]);
    }, 60000);

    it('the goal itself is asked for', async () => {
        const { R, asked, play } = await before(L89, view);
        same(await play(check(FEATHER)));
        expect([asked.mock.results.map((r) => r.value), R.snap.checkedLocations]).toEqual([[true], [FEATHER]]);
    }, 60000);

    it('one that a later entry asks for is that entry\'s', async () => {
        const { R, play } = await before(L43, view), prices = await play(check(TOTEM), check(WAND));
        same(prices);
        expect(R.snap.checkedLocations).toEqual([TOTEM, WAND]);
    }, 60000);

    it('the walk that isn\'t taken is not kept for the walker', async () => {
        const { R } = await before(L43, view);
        R.move({ sourceRegion: L43.door.sourceRegion, targetRegion: L43.door.destinationRegion, exitName: L43.door.exitUsed });
        await R.run(3000);
        expect([R.p._trip = {}, R.p._hasOneWalkFor(L43.goal), R.p._visualizer._foundWay ?? null]).toEqual([{}, undefined, null]);
    }, 60000);
});

it('the price: open, checked, asked for, asked for later', () => {
    expect(steppedOn(L43, L43.goal)).toEqual([[TOTEM]]);
    expect(steppedOn({ ...L43, checked: [WAND, TOTEM] }, L43.goal)[0]).toContain(WAND);
    expect(steppedOn(L89, check(FEATHER))).toEqual([[FEATHER]]);
    expect(steppedOn(L43, check(TOTEM), check(WAND))).toEqual([[TOTEM], [WAND]]);
});
