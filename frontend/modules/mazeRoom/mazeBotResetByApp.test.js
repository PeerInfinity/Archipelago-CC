/**
 * The app resets the Playback Bot by itself in two places: at a world load (`playbackBotPanel.js`, before the new rules are there, so
 * the player still stands in the old world) and at the Flash panel's checkpoint resume. Neither takes the player to another region:
 * the maze's walker starts over in the part it is in, and the visit's recording stays. Here the player has crossed a line inside a
 * level, where Reset Player would take them back over it.
 *
 * Not claimed: the cell inside the part. The panel's player goes to the part's entrance with the walker.
 *
 * Mutant, red here: the maze's controller answers a reset with Reset Player.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import appBus from '../../app/core/eventBus.js';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { PlaybackBotPanel } from '../playbackBot/playbackBotPanel.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { doorInto, regions, rules } from './playthroughMaze.testkit.js';

const LINE = { from: 'level_16__r1c1', to: 'level_16__r1c9' }, RAW = 'stateManager:rawJsonDataLoaded';
const HELD = Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal').map((n) => [n, rules.items['1'][n].max_count ?? 9]));
/** The same places as rooms of the Seedling game: `seedling_playthrough` has every region name of the maze world. */
const twin = { ...rules, preset_sidecars: { 1: Object.fromEntries(Object.entries(rules.preset_sidecars['1']).map(([r, s]) => [r, { ...s, substrate: 'flash_seedling' }])) } };

let panel = null;
afterEach(() => { for (const off of panel?._sphereDataSubscriptions ?? []) off(); panel = null; closeRigs(); });

/** The player beyond the line, the real bot in its panel's own wiring. */
async function beyondTheLine(view) {
    const R = await makeRig(rules, { view, start: LINE.from, held: HELD }), door = doorInto(LINE.from);
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: new Map(), regions: new Map(Object.entries(regions)) }));
    panel = Object.create(PlaybackBotPanel.prototype);
    Object.assign(panel, { rootElement: null, _sphereDataSubscriptions: [], _cachedRulesJson: rules, _cachedPlayerId: '1', _render() {}, _placeMiniExtras() {},
        _mountBot() { this._bot = new PlaybackBotUI({ getSphereData: () => [], getRulesJson: () => this._cachedRulesJson, getCurrentRegion: () => R.gs.getCurrentRegion() }); } });
    panel._initialize();
    await R.enter(door.sourceRegion);
    R.move(door);
    await R.run(1500);
    const c = R.p.getPlaybackController();
    c.walkTo({ kind: 'exit', name: regions[LINE.from].exits.find((e) => e.connected_region === LINE.to).name });
    c.play(20);
    await R.run(15000);
    c.stop();
    expect([R.gs.getCurrentRegion(), R.p.currentRegionId, R.p.levelEntrance?.region]).toEqual([LINE.to, LINE.to, LINE.from]);
    R.log.length = 0;
    return R;
}
const load = (R, rawJsonData) => {
    appBus.registerPublisher(RAW, 'test');
    appBus.publish(RAW, { source: 'test', rawJsonData, selectedPlayerInfo: { playerId: '1' } }, 'test');
};
/** The player's region for the app and the panel, the room they play in, and what is recorded of the visit. */
const seen = (R) => [R.gs.getCurrentRegion(), R.p.currentRegionId, R.p.state, R.p._visitRecording];

describe.each(['js', 'nes'])('the player beyond a line inside a level, %s view', (view) => {
    it.each([false, true])('a world is loaded, Loop mode %s: no region move, and the recording is as before', async (loop) => {
        const R = await beyondTheLine(view), reset = vi.spyOn(panel._bot, 'reset');
        if (loop) R.gs.setLoopModeActive(true);
        const before = seen(R), rows = structuredClone(before[3]?.rom ?? null), cut = [vi.spyOn(R.p, '_cutVisit'), vi.spyOn(R.p, '_visitAfterReset')];
        load(R, rules);
        await R.run(1500);
        expect(reset).toHaveBeenCalledTimes(1); // the panel heard the load
        const after = seen(R);
        expect(after.map((x, i) => x === before[i])).toEqual([true, true, true, true]);
        expect([after[3]?.rom ?? null, cut.map((s) => s.mock.calls.length), R.log.filter((l) => l.startsWith('MOVE')), R.errors]).toEqual([rows, [0, 0], [], []]);
    }, 60000);

    it('a checkpoint is resumed in the Seedling world loaded after it, in the region where the maze stood: no region move', async () => {
        const R = await beyondTheLine(view);
        load(R, twin);
        await R.run(500);
        // the maze still shows its room: the new world has a region of that name
        expect([R.p.currentRegionId, R.gs.getCurrentRegion()]).toEqual([LINE.to, LINE.to]);
        const before = seen(R);
        R.log.length = 0;
        panel._bot.stop();
        panel._bot.reset(); // as `flashPanelUI.js` calls it
        await R.run(1500);
        expect([seen(R).map((x, i) => x === before[i]), R.log, R.errors]).toEqual([[true, true, true, true], [], []]);
    }, 60000);
});
