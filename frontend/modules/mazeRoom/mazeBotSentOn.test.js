/**
 * One click takes the player all the way to a chest in another room, in both views and with Instant on too (⚖ the maintainer
 * 2026-12-29, 3a7db6e3): in the NES view the player got into the chest's room and stood still. The real bot in the committed Seedling
 * playthrough maze. The small rooms: `playbackBot/sentOnAfterMove.test.js`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { doorInto, regions, rules } from './playthroughMaze.testkit.js';

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); });
const ROOM = 'level_17', GOAL = regions[ROOM].locations.find((l) => l.event_kind !== 'game_state').name;

async function sent(view, at, instant, send) {
    const R = await botInMaze({ view, start: doorInto(at).sourceRegion, held: allItems(), goals: [GOAL] });
    rigs.push(R);
    await R.come(doorInto(at));
    R.bot.setInstant(instant);
    expect(send(R.bot)).toEqual({ ok: true });
    return R;
}

describe.each(['js', 'nes'])('%s view', (view) => {
    describe.each([['Instant', true], ['its own speed', false]])('%s', (_name, instant) => {
        it.each([['one room away', 'level_16__r1c1'], ['two rooms away', 'level_15__r1c9']])('a click from %s: to the chest', async (_far, at) => {
            const R = await sent(view, at, instant, (bot) => bot.sendByClick({ kind: 'location', name: GOAL, regionName: ROOM }));
            await R.until(() => R.has(GOAL), 40000);
            expect([R.gs.getCurrentRegion(), R.has(GOAL), R.errors]).toEqual([ROOM, true, []]);
        }, 120000);
        it('the Manual walk-to to a tile in the next room: to the tile', async () => {
            const at = 'level_16__r1c1';
            // the chest's own cell, but asked for as a tile
            const { x, y } = rules.preset_sidecars['1'][ROOM].playable_payload.items.find((i) => i.locationName === GOAL);
            const R = await sent(view, at, instant, (bot) => { bot._syncCurrentRegion(); return bot.walkToTile(ROOM, x, y); }); // the rig put the player there: the bot did not hear it
            await R.until(() => R.has(GOAL), 40000);
            expect([R.has(GOAL), R.sent.at(-1)]).toEqual([true, `tile ${x},${y}`]);
        }, 120000);
    });
});
