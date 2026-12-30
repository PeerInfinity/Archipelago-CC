/**
 * ⛓ DISCOVERY, FROM THE START in the real maze panel (⚖ the maintainer 2026-12-29, 3a7db6e3): the bot plays the committed Seedling
 * playthrough maze by Discovery from a room it has no way out of. Nothing is left there, so it restarts, once, and goes on from the start of
 * the world. The small rooms and the bounds: `playbackBot/discoveryRestart.test.js`; whole games: `playbackBot/discoveryRestartWorlds.test.js`.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { TARGET_SOURCES } from '../playbackBot/playbackBotUI.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { botInMaze, regionOf, staticDataOf } from './botInMaze.testkit.js';
import { doorInto, regions, rules } from './playthroughMaze.testkit.js';
import { NO_WAY_OUT } from './swapDoors.testkit.js';

let R = null;
afterEach(() => { R?.close(); R = null; closeRigs(); vi.restoreAllMocks(); });
const START = regions.Menu.exits[0];
const restart = (rig, go) => {
    go({ sourceRegion: rig.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null, fromReset: true });
    rig.p.endWalkForRestart();
    go({ sourceRegion: 'Menu', targetRegion: START.connected_region, exitName: START.name });
    return { mode: 'world', target: 'Menu' };
};

async function byDiscovery(view, { menu = true } = {}) {
    const world = structuredClone(rules), staticData = staticDataOf(world), found = new Set(['Menu', START.connected_region]);
    if (!menu) delete world.exporter['1'].return_to_menu;
    const discovery = { isActive: () => true, contentSettings: () => ({}),
        ruleHolds: (rule) => !rule || evaluateRule(rule, createSnapshotInterface(R.snap, staticData)) === true,
        state: () => ({ isRegionDiscovered: (r) => found.has(r), isExitDiscovered: (r) => found.has(r), isLocationDiscovered: (n) => found.has(regionOf(n)) }) };
    R = await botInMaze({ view, start: doorInto(NO_WAY_OUT).sourceRegion, world, goals: [], restart, discovery });
    await R.come(doorInto(NO_WAY_OUT));
    const { bot } = R, hear = bot.onRegionMove.bind(bot);
    bot.onRegionMove = (d) => { found.add(d.targetRegion); return hear(d); };
    found.add(NO_WAY_OUT);
    bot.setTargetSource(TARGET_SOURCES.discovery);
    void bot.instant();
    const over = () => /^(error|blocked|finished)/.test(bot.getStatus());
    await R.until(() => over() || R.snap.checkedLocations.length > 0, 200000);
}

it.each(['js', 'nes'])('%s view: one Restart, and on to a location it finds from the start', async (view) => {
    await byDiscovery(view);
    expect([R.snap.checkedLocations.length, R.bot.getRouteStats().restarts, R.errors]).toEqual([1, 1, []]);
    expect(R.way().slice(0, 2)).toEqual([`MOVE ${NO_WAY_OUT}>Menu reset`, `MOVE Menu>${START.connected_region}`]);
    expect(R.bot.getLog()).toContainEqual(expect.stringMatching(new RegExp(`^restarting \\(no walk from ${NO_WAY_OUT}\\) → "`)));
}, 240000);

it('a world without a way back to the menu: the end as ever, and the player has not moved', async () => {
    await byDiscovery('js', { menu: false });
    expect([R.way(), R.gs.getCurrentRegion(), R.bot.getRouteStats().restarts]).toEqual([[], NO_WAY_OUT, 0]);
    expect(R.bot.getStatus()).toMatch(/^finished — nothing reachable left in the discovered area: 0 locations checked, /);
}, 60000);

it('an exit in a part that is nothing but the stair out of it (Level 71, to 76): it ends', async () => {
    const world = structuredClone(rules), staticData = staticDataOf(world), all = Object.values(regions).flatMap((r) => r.locations), held = {};
    const STAIR = 'level_71__r16c19', exit = regions[STAIR].exits.find((e) => e.connected_region.startsWith('level_71')).name;
    for (const { item } of all) if (item) held[item.name] = (held[item.name] ?? 0) + 1;
    const discovery = { isActive: () => true, contentSettings: () => ({}),
        ruleHolds: (rule) => !rule || evaluateRule(rule, createSnapshotInterface(R.snap, staticData)) === true,
        state: () => ({ isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true }) };
    R = await botInMaze({ view: 'js', start: 'level_76', world, held, goals: [], restart, discovery });
    R.snap.checkedLocations.push(...all.map((l) => l.name));
    await R.enter('level_76');
    R.bot.setTargetSource(TARGET_SOURCES.discovery);
    for (const [name, region] of Object.entries(regions)) for (const e of region.exits) if (e.name !== exit) R.bot._takenExits.set(`${name}\0${e.name}`, e.connected_region);
    void R.bot.play();
    await R.until(() => /^(error|blocked|finished)/.test(R.bot.getStatus()), 2000000);
    expect(R.bot.getStatus()).toMatch(/^finished — .*; put aside: 1 exit$/);
    expect(R.bot.getPutAside()).toEqual([expect.objectContaining({ kind: 'exit', region: STAIR, name: exit, state: null })]);
    expect(R.bot.getLog().filter((l) => l.startsWith('restarting'))).toEqual([]); // a Restart can't help there (⚖ the maintainer 2026-12-30, d88f2199)
    expect(R.way().filter((m) => m.startsWith(`MOVE ${STAIR}>`))).toEqual(Array(2).fill(`MOVE ${STAIR}>level_76`));
}, 120000);
