/**
 * The Playback Bot and a maze the player isn't in (⚖ the maintainer 2026-12-27: no play outside the game's regions; 8f8aab70). The real
 * bot, its module's own receivers and the real panel in the playthrough maze, both views: on the menu the bot gives the covered maze no
 * order, it takes the menu's exit; and a region set without a move (Trim Path) is news to it like a move.
 *
 * Mutants, each red here: the maze is the menu's controller again; the region that was set isn't told; an ordinary move is told twice.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { doorInto, regions } from './playthroughMaze.testkit.js';

const CHEST = 'Level 067 - Boss Key 4', DOOR = doorInto('level_67__r6c11'), OUT = regions.Menu.exits[0];
const FROM_THE_MENU = `MOVE Menu>${OUT.connected_region}`;
const rigs = [];
afterEach(() => { for (const r of rigs.splice(0)) r.close(); closeRigs(); });

async function inTheRoom(view) {
    const R = await botInMaze({ view, start: DOOR.sourceRegion, goals: [CHEST], held: allItems(), cover: true });
    rigs.push(R);
    await R.come(DOOR);
    R.toMenu = () => R.p.constructor.moduleApis.dispatcher.publish('user:regionMove', { sourceRegion: R.gs.getCurrentRegion(), targetRegion: 'Menu', exitName: null });
    /** Until the bot has left the menu; the places the maze's player stood at meanwhile. */
    R.leaveMenu = async () => {
        const stood = new Set([R.where()]);
        for (let t = 0; t < 4000 && R.gs.getCurrentRegion() === 'Menu'; t += 50) { await R.run(50); if (R.gs.getCurrentRegion() === 'Menu') stood.add(R.where()); }
        return stood.size;
    };
    return R;
}

describe.each(['js', 'nes'])('the bot and the covered maze, %s view', (view) => {
    it.each([['a move to the menu', (R) => R.toMenu()], ['the region set to the menu', (R) => R.gs.setCurrentRegion('Menu')]])('%s while it plays: nothing moves under the cover, and it goes on from the menu', async (_name, leave) => {
        const R = await inTheRoom(view);
        void R.bot.play(4);
        await R.run(1500);
        expect(R.sent).toEqual([`location ${CHEST}`]);
        [R.log.length, R.sent.length] = [0, 0];
        leave(R);
        expect(R.gs.getCurrentRegion()).toBe('Menu');
        expect(await R.leaveMenu()).toBe(1);
        expect(R.way().filter((l) => !l.endsWith('>Menu'))).toEqual([FROM_THE_MENU]);
        expect([R.bot.getCurrentRegion(), R.bot.getStatus()]).toEqual([OUT.connected_region, expect.not.stringContaining('error')]);
    }, 60000);

    it('Play on the menu, the maze still in the room of the next location: the menu\'s exit', async () => {
        const R = await inTheRoom(view);
        R.gs.setCurrentRegion('Menu');
        R.log.length = 0;
        void R.bot.play(4);
        expect(await R.leaveMenu()).toBe(1);
        expect(R.way()).toEqual([FROM_THE_MENU]);
    }, 60000);
});

describe('the region set without a move, as news', () => {
    it('an ordinary move is told once, with its exit; a set region once; a resync, and the reset at a load, plan nothing', async () => {
        const R = await inTheRoom('js'), told = vi.spyOn(R.bot, 'onRegionMove');
        R.toMenu();
        expect(told.mock.calls.map(([d]) => d.targetRegion)).toEqual(['Menu']);
        R.p.constructor.moduleApis.dispatcher.publish('user:regionMove', { sourceRegion: 'Menu', targetRegion: OUT.connected_region, exitName: OUT.name });
        expect(told.mock.calls.slice(1).map(([d]) => d.exitName)).toEqual([OUT.name]);
        R.gs.setCurrentRegion('Menu');
        expect(told.mock.calls.slice(2)).toEqual([[{ targetRegion: 'Menu' }]]);
        R.gs.setCurrentRegion(DOOR.sourceRegion, { resync: true });
        expect(told).toHaveBeenCalledTimes(3);
        R.bot.reset();
        R.gs.setCurrentRegion('Menu');
        expect([told.mock.calls.length, R.bot.getCurrentRegion()]).toEqual([3, null]);
    }, 60000);

    it('Overwrite path (the start is set, then the moves, in one turn): no order given at the start is left over', async () => {
        const R = await inTheRoom('js');
        void R.bot.play(4);
        await R.run(1500);
        R.log.length = 0;
        R.gs.setCurrentRegion('Menu');
        R.p.constructor.moduleApis.dispatcher.publish('user:regionMove', { sourceRegion: 'Menu', targetRegion: OUT.connected_region, exitName: OUT.name });
        await R.run(1500);
        expect(R.way().filter((l) => l.startsWith('MOVE Menu>'))).toEqual([FROM_THE_MENU]);
        expect(R.bot.getCurrentRegion()).toBe(R.gs.getCurrentRegion());
    }, 60000);
});
