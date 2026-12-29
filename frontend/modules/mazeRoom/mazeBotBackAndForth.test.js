/**
 * ⛓ BACK AND FORTH in the real maze panel (⚖ the maintainer 2026-12-29, 3a7db6e3): the room lets the player out by another door than
 * the one the bot sent them to. The bot in the committed Seedling playthrough maze, from Level 5 over Level 4 to Level 3; the walker is
 * told the wrong door, for no room of the maze has one. The small rooms: `playbackBot/backAndForth.test.js`.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { regions, rules } from './playthroughMaze.testkit.js';

let R = null;
afterEach(() => { R?.close(); R = null; closeRigs(); vi.restoreAllMocks(); });
const START = regions.Menu.exits[0], X = 'level_4 -> level_3__r0c4', Y = 'level_4 -> level_5__r1c5';
const WRONG = 'MOVE level_4>level_5__r1c5';
const restart = (rig, go) => {
    go({ sourceRegion: rig.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null, fromReset: true });
    rig.p.endWalkForRestart();
    go({ sourceRegion: 'Menu', targetRegion: START.connected_region, exitName: START.name });
    return { mode: 'world', target: 'Menu' };
};
const goal = Object.entries(regions).filter(([r]) => /^level_(2|11|3)(__|$)/.test(r)).flatMap(([, d]) => d.locations)
    .find((l) => l.item?.name && l.event_kind !== 'game_state').name;

it.each([
    ['wrong once: on as ever', 1, true, [1, 0, true]],
    ['wrong ever: one Restart, and round from the start to the goal', Infinity, true, [2, 1, true]],
    ['wrong ever, no way back to the menu: the stop', Infinity, false, [2, 0, false]],
])('%s', async (_name, wrongFor, menu, [back, restarts, got]) => {
    const world = structuredClone(rules);
    if (!menu) delete world.exporter['1'].return_to_menu;
    R = await botInMaze({ view: 'js', start: 'level_6', world, held: allItems(), goals: [goal], restart: menu ? restart : null });
    await R.come({ sourceRegion: 'level_6', targetRegion: 'level_5__r1c5', exitName: 'level_6 -> level_5__r1c5' });
    let n = 0;
    const { controller } = R;
    R.bot._getActiveController = () => ({ ...controller, wayTo: undefined,
        walkTo: (t) => controller.walkTo(t.name === X && (n += 1) <= wrongFor ? { ...t, name: Y } : t) });
    void R.bot.instant();
    await R.until(() => R.has(goal) || R.way().length > 30 || /^(error|blocked|finished)/.test(R.bot.getStatus()), 120000);
    const way = R.way();
    expect([way.filter((l) => l === WRONG).length, R.bot.getRouteStats().restarts, R.has(goal)]).toEqual([back, restarts, got]);
    if (got) return;
    expect(R.bot.getStatus()).toBe(`error: level_4: the bot cannot walk to exit "${X}" — no way there from here`);
    await R.run(5000);
    expect(R.way()).toEqual(way); // and the walker stands still
}, 240000);
