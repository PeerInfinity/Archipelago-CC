/**
 * ⚖ (the maintainer 2026-12-30, 3b634186) The Playback Bot in Loop mode puts an exit aside that its walk found no way to, and goes on with
 * another way, or it ends and says which exits bar it. The real runner, Loops queue and maze panel in the committed Seedling
 * playthrough maze: Level 84 is a hole of nine exits, and here whoever comes in stands on its middle (`staysOnLanding`: no pit, or they
 * would fall on at once). The rig gives the Bot every exit of the rules, also those shut in, which the app leaves out.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, regionOf } from './botInMaze.testkit.js';
import { RULES, STATIC, worldOf } from './mazeWalkForecast.testkit.js';
import { exitsTo, isShutIn, namedExit } from './mazeWalkGoals.js';
import { doorInto, regions, staysOnLanding } from './playthroughMaze.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const HOLE = 'level_84__r2c4', BELOW = 'level_85', START = doorInto(HOLE).sourceRegion;
const GOAL = 'Level 071 - Chest', STAYS = staysOnLanding(RULES, HOLE);
const DOWN = regions[HOLE].exits.filter((e) => e.connected_region === BELOW).map((e) => e.name);
const pitOf = (name) => namedExit(worldOf(HOLE), { sourceRegion: HOLE, destinationRegion: BELOW, exitUsed: name });
const shutIn = (name) => isShutIn(worldOf(HOLE), pitOf(name));

async function run(view, exitsOfHole = null, { start = START, goal = GOAL, held = allItems() } = {}) {
    const R = await makeRig(STAYS, { view, start, held });
    R.ls.stateManager.getStaticData = () => STATIC;
    await R.enter(start);
    R.gs.setLoopModeActive(true);
    R.setMana(1e6);
    const runner = R.makeBot(goal, regionOf(goal)).getLoopRunner(), said = [], tried = [];
    const { exitsOf } = runner._d;
    Object.assign(runner._d, { onStatus: (t) => said.push(t), exitsOf: (r) => exitsOf(r).filter((e) => !(r === HOLE && exitsOfHole) || exitsOfHole.includes(e.name)) });
    const { setPath } = R.gs;
    vi.spyOn(R.gs, 'setPath').mockImplementation(function noted(path, ...more) {
        tried.push(path.find((e) => e.sourceRegion === HOLE && e.destinationRegion === BELOW)?.exitUsed ?? null);
        return setPath.call(this, path, ...more);
    });
    const aside = [], put = runner._aside.put.bind(runner._aside); // noted as it comes: the list is empty once the run has ended
    vi.spyOn(runner._aside, 'put').mockImplementation((entry) => { aside.push(entry); put(entry); });
    runner.start();
    for (let t = 0; t < 120000 && runner.isActive(); t += 100) await R.run(100);
    return { R, said, tried, aside: aside.map((e) => e.name), states: new Set(aside.map((e) => `${e.name} ${e.state}`)).size, active: runner.isActive(), got: R.snap.checkedLocations.includes(goal) };
}

describe.each(['js', 'nes'])('%s view', (view) => {
    it('refused, put aside, and by another pit to the check: no pit is tried twice', async () => {
        const r = await run(view);
        expect(r.aside.length).toBeGreaterThan(0);
        expect([r.aside, r.got, r.active, r.R.errors]).toEqual([r.tried.slice(0, -1), true, false, []]);
        expect([new Set(r.tried).size, shutIn(r.tried.at(-1))]).toEqual([r.tried.length, false]);
        expect(r.said.at(-1)).toBe(`finished — ${r.tried.length} loops`);
    }, 120000);
    it('with no other way it ends after one try of each and names them', async () => {
        const shut = DOWN.filter(shutIn), r = await run(view, shut);
        expect(shut.length).toBeGreaterThan(1);
        expect([r.tried, r.aside, r.states, r.got, r.active]).toEqual([shut, shut, shut.length, false, false]);
        const names = shut.map((name) => [name, pitOf(name)]).map(([name, { x, y }]) => `${BELOW} (${x === 2 && y === 2 ? name : `pit r${y} c${x}`})`); // the middle is no pit here
        expect(r.said.at(-1)).toBe(`finished — ${shut.length} loops; put aside: ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
    }, 120000);
    it('the only exit to its place, still shut: one try, put aside and named, like one of several', async () => {
        const [start, goal] = ['level_56', 'Level 057 - Tentacled Beast'], only = regions[start].exits.filter((e) => e.connected_region === regionOf(goal));
        expect([only.length, exitsTo(worldOf(start), regionOf(goal)).length]).toEqual([1, 1]);
        const r = await run(view, null, { start, goal, held: {} });
        expect([r.aside, r.states, r.got, r.active, r.R.errors]).toEqual([[only[0].name], 1, false, false, []]);
        expect(r.said.filter((t) => t.includes('its walk failed')).length).toBe(1);
        expect(r.said.at(-1)).toMatch(/^finished — 1 loop; put aside: level_57( \(.+\))?$/);
    }, 120000);
});
