/** The committed Seedling playthrough maze, for tests that move the player through its parts. */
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
