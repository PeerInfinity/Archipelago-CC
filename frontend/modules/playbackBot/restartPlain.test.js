/**
 * Where no walk leads on, the bot restarts in a world without rooms too, outside Loop mode (⚖ the maintainer 2026-12-30, 6b7562dd). The
 * real bot, route finder and Menu panel, in small worlds.
 */
import { describe, expect, it } from 'vitest';
import { WALK_ORDERS } from './walkOrder.js';
import { has, usePlainWorlds, world } from './plainWorld.testkit.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
usePlainWorlds();

/** The Pit's way out needs a Rope; every other way is a real one. */
const PIT = { Menu: [['Start', 'Field']], Field: [['Hole', 'Pit'], ['Gate', 'Yard']], Yard: [['Gate', 'Field']], Pit: [['Ladder', 'Field', has('Rope')]] };
const DOWN = ['Menu > Field by Start', 'Field > Pit by Hole'];
const AGAIN = ['Restart > Menu', 'Menu > Field by Start'];
const pit = (more = {}) => world({ exits: PIT, goals: ['Pit', 'Yard'], ...more });
const NO_PATH = 'error: no path from Pit to Yard';
const click = (w, region) => w.bot.sendByClick({ kind: 'location', name: `${region} chest`, regionName: region });

describe('a run', () => {
    it('restarts where no walk leads on, and goes on from the menu', async () => {
        const w = pit();
        expect(await w.play()).toMatch(/^finished/);
        expect([w.moves, w.checked, w.restarts, w.cleared]).toEqual([[...DOWN, ...AGAIN, 'Field > Yard by Gate'], ['Pit chest', 'Yard chest'], 1, 1]);
        expect(w.bot.getLog().filter((l) => /start/.test(l) && !/Start/.test(l))).toEqual([expect.stringMatching(/restarting \(no walk from Pit\) → Yard/)]);
    });

    it('walks where a walk exists, however long', async () => {
        const w = pit({ twoWay: false, exits: { ...PIT, Pit: [['Tunnel', 'Cellar']], Cellar: [['Tunnel 2', 'Attic']], Attic: [['Stairs', 'Yard']] } });
        expect(await w.play()).toMatch(/^finished/);
        expect([w.restarts, w.moves.slice(2)]).toEqual([0, ['Pit > Cellar by Tunnel', 'Cellar > Attic by Tunnel 2', 'Attic > Yard by Stairs']]);
    });

    it('says what it always said where the start has no way there either, or is where it stands', async () => {
        const shut = pit({ exits: { ...PIT, Field: [['Hole', 'Pit'], ['Gate', 'Yard', has('Key')]] } });
        expect([await shut.play(), shut.restarts, shut.moves]).toEqual([NO_PATH, 0, DOWN]);
        const atTheStart = world({ exits: { Menu: [['Start', 'Field', has('Key')]], Field: [['Back', 'Menu']] }, goals: ['Field'] });
        expect([await atTheStart.play(), atTheStart.restarts]).toEqual(['error: no path from Menu to Field', 0]);
    });

    it('goes on from a menu with several exits, and from a start that is no menu', async () => {
        const two = pit({ exits: { ...PIT, Menu: [['North', 'Hill'], ['South', 'Yard'], ['Start', 'Field']], Hill: [['Back', 'Menu']] } });
        expect([await two.play(), two.moves.slice(-2)]).toEqual([expect.stringMatching(/^finished/), ['Restart > Menu', 'Menu > Yard by South']]);
        const { Menu: _, ...noMenu } = PIT;
        const field = pit({ exits: noMenu, start: 'Field', here: 'Field' });
        expect([await field.play(), field.moves]).toEqual([expect.stringMatching(/^finished/), ['Field > Pit by Hole', 'Restart > Field', 'Field > Yard by Gate']]);
    });

    it('a Step that restarts is one step', async () => {
        const w = pit({ here: 'Pit', goals: ['Yard'] });
        await w.bot.step();
        await w.time();
        expect(w.moves).toEqual(['Restart > Menu']);
        await w.bot.step();
        await w.time();
        expect(w.moves).toEqual(AGAIN);
    });

    it('stopped at the Restart, it stays there', async () => {
        const w = pit({ here: 'Pit', goals: ['Yard'] });
        const { publish } = w;
        w.publish = (event, d) => { publish(event, d); if (d.fromReset) queueMicrotask(() => w.bot.stop()); };
        await w.play();
        expect([w.moves, w.here]).toEqual([['Restart > Menu'], 'Menu']);
    });

    it('not in a world with rooms, not even in its regions without one; there its own word decides', async () => {
        const w = pit({ rooms: ['Yard'], here: 'Pit', goals: ['Field'] });
        expect([await w.play(), w.restarts]).toEqual(['error: no path from Pit to Field', 0]);
        const said = pit({ rooms: ['Yard'], here: 'Pit', goals: ['Field'], flag: true });
        expect([await said.play(), said.restarts]).toEqual([expect.stringMatching(/^finished/), 1]);
    });

    it('not in Loop mode', async () => {
        const w = pit({ here: 'Pit', goals: ['Yard'], loop: true });
        expect([await w.play(), w.restarts, w.cleared]).toEqual([NO_PATH, 0, 0]);
    });

    it('not for a player who steers by hand meanwhile: a walk exists', async () => {
        const w = pit({ exits: { ...PIT, Hill: [['Down', 'Field']], Field: [...PIT.Field, ['Up', 'Hill']] }, goals: ['Yard'] });
        const { publish } = w;
        let byHand = 0;
        w.publish = (event, d) => {
            // Sent to the Gate, the player goes up the Hill, twice.
            if (d.exitName === 'Gate' && byHand < 2) { byHand += 1; publish('user:regionMove', { sourceRegion: 'Field', targetRegion: 'Hill', exitName: 'Up' }); return; }
            publish(event, d);
        };
        const status = await w.play();
        expect([byHand, w.restarts, status]).toEqual([2, 0, expect.stringMatching(/no way there from here/)]);
    });

    it.each(Object.values(WALK_ORDERS).filter((o) => o !== WALK_ORDERS.inOrder))('the order %s restarts too, and a place that needs one is not chosen before a place with a walk', async (order) => {
        const w = pit({ exits: { ...PIT, Pit: [...PIT.Pit, ['Crack', 'Cellar']], Cellar: [['Crack', 'Pit']] }, here: 'Pit', goals: ['Yard', 'Cellar'] });
        w.bot.setWalkOrder(order);
        expect(await w.play()).toMatch(/^finished/);
        expect([w.checked, w.restarts]).toEqual([['Cellar chest', 'Yard chest'], 1]);
    });
});

it('no price has a Restart: with no walk to any place, the nearest order goes to the first in the list, not to the nearest from the start', async () => {
    const w = pit({ exits: { ...PIT, Yard: [...PIT.Yard, ['Stairs', 'Attic']], Attic: [['Stairs', 'Yard']] }, here: 'Pit', goals: ['Attic', 'Yard'] });
    w.bot.setWalkOrder(WALK_ORDERS.sphereCheapest);
    expect(await w.play()).toMatch(/^finished/);
    expect([w.checked, w.restarts]).toEqual([['Attic chest', 'Yard chest'], 1]);
});

describe('a click that sends the bot to a location', () => {
    it('restarts too, and only for want of a walk', async () => {
        const w = pit({ here: 'Pit' });
        expect(click(w, 'Yard')).toEqual({ ok: true });
        await w.time();
        expect([w.moves, w.checked]).toEqual([[...AGAIN, 'Field > Yard by Gate'], ['Yard chest']]);
        expect(click(w, 'Field')).toEqual({ ok: true });
        await w.time();
        expect([w.restarts, w.here]).toEqual([1, 'Field']);
    });

    it('a second click at the Restart wins', async () => {
        const w = pit({ here: 'Pit' });
        const { publish } = w;
        w.publish = (event, d) => { publish(event, d); if (d.fromReset) queueMicrotask(() => click(w, 'Field')); };
        click(w, 'Yard');
        await w.time();
        expect([w.checked, w.here, w.restarts]).toEqual([['Field chest'], 'Field', 1]);
    });

    it('a Manual walk-to does not', async () => {
        const w = pit({ here: 'Pit' });
        w.bot.walkToLocation('Yard chest');
        await w.time();
        expect([w.bot.getStatus(), w.restarts, w.cleared, w.moves]).toEqual([NO_PATH, 0, 0, []]);
    });
});

describe('with Discovery as the source', () => {
    const found = () => new Set(['Menu']);

    it('restarts where no way it has found leads on, and says so', async () => {
        const w = pit({ found: found() });
        expect(await w.play()).toMatch(/^finished — nothing reachable left/);
        expect([w.moves, w.checked]).toEqual([[...DOWN, ...AGAIN, 'Field > Yard by Gate', 'Yard > Field by Gate'], ['Menu chest', 'Field chest', 'Pit chest', 'Yard chest']]);
        expect(w.bot.getLog()).toContainEqual(expect.stringMatching(/restarting \(no walk from Pit\) → "Gate"/));
    });

    it('also where the world has a walk by a region it never found', async () => {
        const w = pit({ found: found(), twoWay: true, exits: { ...PIT, Field: [...PIT.Field, ['Path', 'Hill']], Hill: [['Slide', 'Pit']] } });
        await w.play();
        expect(w.moves.slice(0, 4)).toEqual([...DOWN, ...AGAIN]);
    });

    it.each([
        ['the start leads nowhere new either', { exits: { ...PIT, Field: [['Hole', 'Pit'], ['Gate', 'Yard', has('Key')]] } }],
        ['the world has rooms', { rooms: ['Yard'] }],
        ['a world with rooms has only a way in', { rooms: ['Yard'], exits: { ...PIT, Pit: [] }, twoWay: true }],
    ])('ends in the dead end where %s', async (_name, more) => {
        const w = pit({ found: found(), ...more });
        expect(await w.play()).toMatch(/^finished — nothing reachable left/);
        expect([w.moves, w.restarts]).toEqual([DOWN, 0]);
    });
});
