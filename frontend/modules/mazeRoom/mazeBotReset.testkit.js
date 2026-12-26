/** The Playback Bot's Reset at every part of the committed Seedling playthrough maze (`mazeBotReset.test.js` and its slow half). */
import { makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { playthroughRules } from '../nesRom/sharedWorld.harness.testkit.js';

export const rules = playthroughRules();
export const regions = rules.regions['1'];
export const PARTS = Object.keys(rules.preset_sidecars['1']);
/** Panel, walker and (NES view) console, each `region x,y`. */
export const everyone = (R) => {
    const at = ({ x, y }) => `${x},${y}`;
    return [`${R.p.currentRegionId} ${at(R.p.state.player_pos)}`, `${R.p._visualizer.regionId} ${at(R.p._visualizer._state.player_pos)}`,
        ...(R.p._nesView ? [`${R.session().place().region} ${at(R.session().place())}`] : [])];
};
export const all = (R, place) => Array(R.p._nesView ? 3 : 2).fill(place);
export const botReset = (R) => R.p.getPlaybackController().reset();
/** The first exit from another level into `region`, or null. */
export const doorInto = (region) => {
    const world = (r) => r.split('__')[0];
    for (const [from, r] of Object.entries(regions)) {
        if (from === 'Menu' || world(from) === world(region)) continue;
        const exit = (r.exits ?? []).find((e) => e.connected_region === region);
        if (exit) return { sourceRegion: from, targetRegion: region, exitName: exit.name };
    }
    return null;
};

/** Into each of `parts`, with no door and by its first one, then the Bot's Reset: who stands wrong, and how often each kind of place was asked for. */
export async function resetEverywhere(view, parts) {
    const R = await makeRig(rules, { view, start: parts[0] });
    const out = { wrong: [], own: 0, byDoor: 0, errors: R.errors }, ms = view === 'nes' ? 700 : 20;
    for (const region of parts) {
        for (const door of [null, doorInto(region)].slice(0, doorInto(region) ? 2 : 1)) {
            R.move(door ?? { sourceRegion: null, targetRegion: region, exitName: null, fromReset: true });
            await R.run(R.views.length ? ms : 3000);
            const { levelEntrance, world } = R.p, part = world.sharedWorld?.entrances?.[region];
            const spot = levelEntrance ?? { region, ...(part ?? world.entrance) };
            if (levelEntrance) out.byDoor += 1;
            else if (part && (part.x !== world.entrance.x || part.y !== world.entrance.y)) out.own += 1;
            botReset(R);
            await R.run(ms);
            const seen = everyone(R), want = all(R, `${spot.region} ${spot.x},${spot.y}`);
            if (String(seen) !== String(want)) out.wrong.push({ region, door: door?.exitName ?? null, seen, want });
        }
    }
    return out;
}
