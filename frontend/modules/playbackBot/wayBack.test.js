/**
 * The bot goes back the way its own route goes: through the way in of the region it stands in, where the world counts exits as both
 * ways and has no real exit back. The real bot, route finder and two-way detection, in small worlds without rooms.
 */
import { describe, expect, it } from 'vitest';
import { CAVE, has, usePlainWorlds, world } from './plainWorld.testkit.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
usePlainWorlds();

const IN = ['Menu > Field by Start', 'Field > Cave by Cave'];
const BACK = 'Cave > Field by Cave';
/** No walk leads on: the bot restarts. */
const FROM_THE_START = ['Restart > Menu', 'Menu > Field by Start'];
const NO_EXIT = 'error: Cave has no exit "Cave" in the static data';

describe('a run goes back the way it came', () => {
    it('where the shape of the world says that exits go both ways', async () => {
        const w = world();
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK]);
        expect(w.checked).toEqual(['Cave chest', 'Field chest']);
    });

    // Every region has a way out here, and most ways are listed in both directions: the shape alone would say no.
    const LISTED = { Menu: [['Start', 'Field']], Field: [['Cave', 'Cave'], ['Hill', 'Hill'], ['Menu', 'Menu']], Hill: [['Down', 'Field'], ['Slide', 'Cave']], Cave: [['Up', 'Hill']] };
    it('where the world says so itself, whatever its shape', async () => {
        const w = world({ exits: LISTED, twoWay: true });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK]);
        const byShape = world({ exits: LISTED });
        expect(await byShape.play()).toMatch(/^finished/);
        expect(byShape.moves).toEqual([...IN, 'Cave > Hill by Up', 'Hill > Field by Down']);
    });

    it('not where the world says that they do not', async () => {
        const w = world({ twoWay: false });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, ...FROM_THE_START]);
    });

    it('not through a way in that is closed by now', async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave', has('Lamp')]] }, held: ['Lamp'] });
        w.onCheck = () => w.held.delete('Lamp');
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, ...FROM_THE_START]);
    });

    it('by the real exit back where there is one, and only when its own rule allows it', async () => {
        const exits = { ...CAVE, Cave: [['Ladder', 'Field', has('Rope')]] };
        const shut = world({ exits, twoWay: true });
        expect(await shut.play()).toMatch(/^finished/);
        expect(shut.moves).toEqual([...IN, ...FROM_THE_START]);
        const open = world({ exits, twoWay: true, held: ['Rope'] });
        expect(await open.play()).toMatch(/^finished/);
        expect(open.moves).toEqual([...IN, 'Cave > Field by Ladder']);
    });

    it('to the region of the route, though an exit of the same name leads elsewhere', async () => {
        const w = world({ exits: { ...CAVE, Cave: [['Cave', 'Deep']], Deep: [] }, goals: ['Cave', 'Field', 'Deep'] });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK, 'Field > Cave by Cave', 'Cave > Deep by Cave']);
    });

    it('by the open one of two ways in from the same region', async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave', has('Lamp')], ['Hole', 'Cave']] } });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual(['Menu > Field by Start', 'Field > Cave by Hole', 'Cave > Field by Hole']);
    });
});

describe('who else goes there', () => {
    it('a click on a location does', async () => {
        const w = world({ here: 'Cave' });
        expect(w.bot.sendByClick({ kind: 'location', name: 'Field chest', regionName: 'Field' })).toEqual({ ok: true });
        await w.time();
        expect(w.moves).toEqual([BACK]);
        expect(w.checked).toEqual(['Field chest']);
    });

    it('a click on an exit goes by real exits only', () => {
        const w = world({ here: 'Cave' });
        expect(w.bot.sendByClick({ kind: 'exit', name: 'Cave', regionName: 'Cave' })).toEqual({ ok: false, reason: NO_EXIT });
        expect(w.moves).toEqual([]);
    });

    it('a Manual walk-to says that there is no exit', async () => {
        const w = world({ here: 'Cave' });
        w.bot.walkToLocation('Field chest');
        await w.time();
        expect(w.bot.getStatus()).toBe(NO_EXIT);
        expect(w.moves).toEqual([]);
    });

    it('nobody in Loop mode', async () => {
        const w = world({ here: 'Cave', goals: ['Field'], loop: true });
        expect(await w.play()).toBe('waiting: Cave is a plain region in loop mode — the bot does not play loop mode yet');
        expect(w.moves).toEqual([]);
    });

    it('not the bot itself in a room: its controller gets the target as ever, and its refusal stands', async () => {
        const w = world({ here: 'Cave', goals: ['Field'], rooms: ['Cave'] });
        expect(await w.play()).toBe('error: Cave has no tile for exit "Cave" — the router picked a target the substrate cannot reach');
        expect(w.told).toEqual([{ kind: 'exit', name: 'Cave' }]);
        expect(w.moves).toEqual([]);
    });
});

describe('with Discovery as the source', () => {
    const HALL = { ...CAVE, Field: [['Cave', 'Cave'], ['Gate', 'Yard']], Yard: [['Gate', 'Field']] };

    it('a run walks back out of the dead end, and on', async () => {
        const w = world({ exits: HALL, found: new Set(['Menu']) });
        expect(await w.play()).toMatch(/^finished — nothing reachable left/);
        expect([w.moves, w.checked, w.restarts]).toEqual([[...IN, BACK, 'Field > Yard by Gate', 'Yard > Field by Gate'], ['Menu chest', 'Field chest', 'Cave chest', 'Yard chest'], 0]);
        expect(w.bot.getTakenExits().map(([from, exit]) => `${from}: ${exit}`)).toEqual(['Menu: Start', 'Field: Cave', 'Field: Gate', 'Yard: Gate']);
    });

    it.each([['shown with both sides', ['Field', 'Cave'], [BACK, 'Field > Yard by Gate'], 0],
        ['not shown: that would tell where the exit leads', ['Cave', 'Menu'], FROM_THE_START, 1],
    ])('through a way in it did not take: %s', async (_name, found, moves, restarts) => {
        const w = world({ exits: HALL, here: 'Cave', found: new Set(found) });
        await w.play();
        expect([w.moves.slice(0, 2), w.restarts]).toEqual([moves.slice(0, 2), restarts]);
    });

    it.each([['the region behind it is not found', ['Cave', 'Menu']], ['the region it stands in is not found', ['Field', 'Menu']]])('not by a shown exit where %s: the panels show ??? there', async (_name, found) => {
        const w = world({ exits: HALL, here: 'Cave', found: new Set(found), exitsShown: () => true });
        await w.play();
        expect([w.moves[0], w.restarts]).toEqual(['Restart > Menu', 1]);
    });

    it('not once Loop mode is turned on during the run', async () => {
        const w = world({ exits: HALL, found: new Set(['Menu']) });
        w.onCheck = (n) => { if (n === 'Cave chest') w.loop = true; };
        expect(await w.play()).toMatch(/^finished — nothing reachable left/);
        expect([w.moves, w.restarts]).toEqual([IN, 0]);
    });

    it('by the way the player came, though the panels do not show that exit', async () => {
        const w = world({ exits: HALL, found: new Set(['Menu', 'Field', 'Cave']), exitsShown: (r) => r !== 'Field' });
        w.here = 'Cave';
        w.bot.onRegionMove({ sourceRegion: 'Field', targetRegion: 'Cave', exitName: 'Cave' });
        await w.play();
        expect(w.moves[0]).toBe(BACK);
    });

    it.each([
        ['the world says that exits go one way', { twoWay: false }],
        ['the way in has closed', { exits: { ...HALL, Field: [['Cave', 'Cave', has('Lamp')], ['Gate', 'Yard']] }, held: ['Lamp'], closes: true }],
        ['a real exit back is shut', { exits: { ...HALL, Cave: [['Door', 'Field', has('Key')]] }, twoWay: true }],
        ['an exit of the same name leads elsewhere', { exits: { ...HALL, Cave: [['Cave', 'Yard', has('Key')]] }, twoWay: true }],
    ])('no way back where %s: it restarts', async (_name, { closes = false, ...more }) => {
        const w = world({ exits: HALL, found: new Set(['Menu']), ...more });
        if (closes) w.onCheck = (n) => { if (n === 'Cave chest') w.held.clear(); };
        expect(await w.play()).toMatch(/^finished/);
        expect([w.moves.slice(0, 5), w.restarts]).toEqual([[...IN, ...FROM_THE_START, 'Field > Yard by Gate'], 1]);
    });

    it("a click's way back is no exit taken; a real exit is, though both sides have the same name", async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave'], ['Gate', 'Yard']], Yard: [['Gate', 'Field']] }, here: 'Cave', found: new Set(['Cave']) });
        w.bot.sendByClick({ kind: 'location', name: 'Yard chest', regionName: 'Yard' });
        await w.time();
        expect(w.moves).toEqual([BACK, 'Field > Yard by Gate']);
        expect(w.bot.getTakenExits()).toEqual([['Field', 'Gate', 'Yard']]);
    });

    it("the player's own way back counts as it did", () => {
        const w = world({ here: 'Cave', found: new Set(['Cave']) });
        w.here = 'Field';
        w.bot.onRegionMove({ sourceRegion: 'Cave', targetRegion: 'Field', exitName: 'Cave' });
        expect(w.bot.getTakenExits()).toEqual([['Cave', 'Cave', 'Field']]);
    });
});
