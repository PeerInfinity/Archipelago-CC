/**
 * The maze's walk to an obstacle that has an event (⚖ the maintainer 2026-12-25 f933efc2, 2026-12-26 ea641170): the Playback
 * Bot's `walkTo` and a Loops block go to the obstacle and open it, and over a line into another part of the level; in the JS
 * view and in the NES view, on the committed Seedling playthrough maze (`nesMaze/loopModeRig.testkit.js`).
 *
 * Mutants, each red here: an obstacle's block that ends as done without its event; the walk's end that asks nothing; an
 * event of no obstacle here that ends without words; a line of the level that is no way for the Bot; of two exits into one part, only the one that the level names.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, keepRowsInsideLevels, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import { playthroughRules } from '../nesRom/sharedWorld.harness.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { obstacleWords } from './mazeObstacleEvents.js';
import { stepPrice } from './mazeStepCharge.js';
import { WAREHOUSE } from './tileArrival.fixture.js';

keepRowsInsideLevels();

afterEach(closeRigs);

const rules = playthroughRules(), regions = rules.regions['1'];
const placeOf = new Map(Object.entries(regions).flatMap(([region, r]) => (r.locations ?? [])
    .filter((l) => l.event_kind === 'game_state' && l.credit_of === undefined).map((l) => [l.name, { ...l, region }])));
const named = (start) => [...placeOf.values()].find((l) => l.name.startsWith(start));
/** One of each kind: [kind, its event, the region the walk starts in]. */
const KINDS = [
    ['a rope', named('L16 flag 0:')], ['a rock', named('L0 flag 4:')], ['a light pole', named('L63 flag 6:')],
    ['a lock, from its key side', named('L19 flag 1:')], ['a lock that is stepped onto', named('L18 flag 0:')],
    ['a button that stays down', named('L40 flag 12:')],
];
const all = (without) => Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal' && n !== without).map((n) => [n, rules.items['1'][n].max_count ?? 9]));

async function rigAt(view, place, { held = all(place.item.name), lost = false } = {}) {
    const R = await makeRig(rules, { view, start: place.region, held });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: placeOf, regions: new Map(Object.entries(regions)) }));
    if (lost) vi.spyOn(stateManager, 'checkLocation').mockImplementation(async (name) => { R.log.push(`LOST ${name}`); });
    await R.enter(place.region);
    expect(!!R.session()).toBe(view === 'nes');
    R.failed = [];
    R.p.constructor.moduleApis.eventBus.subscribe('playback:walkFailed', (d) => R.failed.push(d.reason));
    R.p.constructor.moduleApis.eventBus.subscribe('loopState:botWalkFailed', (d) => R.failed.push(d.reason));
    return R;
}
const HOW = {
    'the Bot walks to it': async (R, name) => { const c = R.p.getPlaybackController(); const taken = c.walkTo({ kind: 'location', name }); c.play(); await R.run(20000); return taken; },
    'a Loops block asks for it': async (R, name, region) => { R.queue([{ check: name, in: region }], 'bot'); await R.run(20000); return true; },
};
/** A cell `n` steps from the player, and the way there. */
function cellAt(walker, n) {
    const { x, y } = walker.getState().player_pos;
    for (let dx = -n; dx <= n; dx += 1) for (const dy of [Math.abs(dx) - n, n - Math.abs(dx)]) {
        const cell = { x: x + dx, y: y + dy }, way = walker.askWay(cell);
        if (way?.length === n) return { cell, way };
    }
    throw new Error(`no cell ${n} steps from ${x},${y}`);
}
const heard = (R, name) => R.log.filter((l) => l === `OPEN ${name}` || l === `LOST ${name}`);

describe.each(['js', 'nes'])('in the %s view', (view) => {
    describe.each(Object.entries(HOW))('%s', (how, go) => {
        it.each(KINDS)('%s: it opens, told once', async (_kind, place) => {
            const R = await rigAt(view, place);
            expect(await go(R, place.name, place.region)).not.toBe(false);
            expect([heard(R, place.name), R.failed, R.errors]).toEqual([[`OPEN ${place.name}`], [], []]);
            expect([R.snap.checkedLocations.includes(place.name), !!R.p._loopsDrivenAction]).toEqual([true, false]);
        }, 60000);
        it('opened, and the event is lost: one try, and it says that it did not open', async () => {
            const place = named('L16 flag 0:'), R = await rigAt(view, place, { lost: true });
            await go(R, place.name, place.region);
            await R.run(20000);
            expect([heard(R, place.name), R.failed, !!R.p._loopsDrivenAction]).toEqual([[`LOST ${place.name}`], ['rope@32,16 did not open'], false]);
        }, 60000);
    });
    it.each(KINDS)('%s, a Loops block walks there: every step is paid once, as an ordinary one', async (_kind, place) => {
        const R = await rigAt(view, place);
        const at = { world: R.p.world, region: place.region }, before = stepPrice(at), asCheck = stepPrice({ ...at, check: place.name });
        await HOW['a Loops block asks for it'](R, place.name, place.region);
        const pays = R.log.filter((l) => l.startsWith('PAY')).map((l) => Number(l.split(' ')[1]));
        expect([pays.length, pays[0]]).toEqual([R.p._visualizer.getState().turn, before]);
        expect(pays.every((p, i) => p <= (pays[i - 1] ?? before))).toBe(true); // it falls with the XP, and never rises
        expect(pays.at(-1)).toBeGreaterThanOrEqual(stepPrice(at));
        expect(asCheck).not.toBe(before); // a check's own price would be seen
    }, 60000);
    it('a Loops block for an obstacle that is open already: it is done, without a word', async () => {
        const place = named('L16 flag 0:'), R = await rigAt(view, place, { held: { ...all(place.item.name), [place.item.name]: 1 } });
        await HOW['a Loops block asks for it'](R, place.name, place.region);
        expect([R.failed, !!R.p._loopsDrivenAction, R.ls.isProcessing, R.log.filter((l) => l.startsWith('BANNER'))]).toEqual([[], false, false, []]);
    }, 60000);
    it('a Loops block for an obstacle that is not in this room, or that nothing held opens: the maze has no way to open it', async () => {
        const rope = named('L16 flag 0:'), R = await rigAt(view, rope, { held: {} });
        await HOW['a Loops block asks for it'](R, rope.name, rope.region);
        await HOW['a Loops block asks for it'](R, named('L19 flag 1:').name, rope.region);
        expect(R.failed).toEqual(['the maze has no way to open rope@32,16', 'the maze has no way to open bosslock@48,32']);
        expect(heard(R, rope.name)).toEqual([]);
    }, 60000);
    it('the same block begun again asks again, and an answer to the start before it is nobody\'s', async () => {
        const place = named('L16 flag 0:'), R = await rigAt(view, place, { lost: true }), pings = [];
        const done = [];
        R.p.constructor.moduleApis.eventBus.subscribe('loops:substrateActionCompleted', (d) => done.push(d.reason ?? d.completed));
        vi.spyOn(stateManager, 'pingWorker').mockImplementation(() => new Promise((resolve) => { pings.push(resolve); }));
        R.queue([{ check: place.name, in: place.region }], 'bot');
        await R.run(20000);
        const action = R.p._loopsDrivenAction;
        expect([pings.length, done, !!action]).toEqual([1, [], true]);
        R.p._endWalkOfTheOldLoop(); // a new loop
        R.p._onLoopsSubstrateActionBegan({ action }); // and the same object once more, the player on the cell
        await R.run(2000);
        expect([pings.length, done]).toEqual([2, []]);
        pings[0]();
        await R.run(100);
        expect([done, R.p._loopsDrivenAction === action]).toEqual([[], true]);
        pings[1]();
        await R.run(100);
        expect([done, R.p._loopsDrivenAction]).toEqual([['rope@32,16 did not open'], null]);
    }, 60000);
    it('a player\'s own block for it, in two loops running: it ends in both', async () => {
        const place = named('L16 flag 0:'), R = await rigAt(view, place, { lost: true }), go = HOW['a Loops block asks for it'];
        await go(R, place.name, place.region);
        await R.enter(place.region);
        await go(R, place.name, place.region);
        const why = 'rope@32,16 did not open';
        expect([R.failed, !!R.p._loopsDrivenAction, R.ls.isProcessing]).toEqual([[why, why], false, false]);
    }, 60000);
    // The late walk is the one made with the key held from the start. level_3 and level_5: the part is entered on an exit
    // cell, so the player goes on through it, and its first free cell is out of reach or there is none.
    // level_40: the part's entrance is out of reach too, so the walk must ask for its cell again when the answer comes.
    it.each([['level_15__r1c5', 'level_15__r1c9', 'Progressive Sword'], ['level_3__r0c4', 'level_3__r8c6', 'Progressive Sword'], ['level_5__r1c5', 'level_5__r1c1', 'Progressive Swim'],
        ['level_40__r36c35', 'level_40__r32c36', 'Fire', { 'Progressive Sword': 1 }]]
        .flatMap(([from, to, key, others = {}]) => [[from, to, key, 'the Bot', false, others], [from, to, key, 'a Loops block', true, others]]))('%s -> %s, and its key %s comes late: %s waits for it, and goes', async (from, to, key, _who, inLoops, others) => {
        const go = async (late) => {
            const R = await rigAt(view, { region: from, item: { name: null } }, { held: late ? others : { ...others, [key]: 1 } });
            if (late) R.p._visualizer._openChecks.add('the check with the key'); // sent, and not answered yet
            if (inLoops) R.queue([[from, to]], 'bot');
            else { const c = R.p.getPlaybackController(); expect(c.walkTo({ kind: 'exit', name: `${from} -> ${to}` })).not.toBe(false); c.play(); }
            await R.run(3000);
            if (late) {
                expect([R.log.filter((l) => l.startsWith('MOVE')), R.failed]).toEqual([[], []]);
                R.snap.inventory[key] = 1;
                R.p.constructor.moduleApis.eventBus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(R.snap) });
                await R.run(500);
                R.p._visualizer.settleCheck('the check with the key');
            }
            await R.run(15000);
            const end = [R.log.filter((l) => l.startsWith('MOVE')), R.failed, R.p.currentRegionId, !!R.p._loopsDrivenAction, R.where()];
            R.close();
            return end;
        };
        const inTime = await go(false);
        expect([inTime[0][0], inTime[1], inTime[3]]).toEqual([`MOVE ${from}>${to}`, [], false]);
        expect(await go(true)).toEqual(inTime);
    }, 60000);
    it('it stands on an exit cell with a rock before it: it strikes from there, and leaves by the asked exit only', async () => {
        const from = 'level_3__r8c6', to = 'level_3__r0c4', R = await rigAt(view, { region: from, item: { name: null } });
        expect(R.p.state.player_pos).toEqual({ x: 6, y: 8 });
        const c = R.p.getPlaybackController();
        expect(c.walkTo({ kind: 'exit', name: `${from} -> ${to}` })).not.toBe(false);
        c.play();
        await R.run(20000);
        expect([R.log.filter((l) => l.startsWith('MOVE')), R.failed, R.errors, R.p.state.broken]).toEqual([[`MOVE ${from}>${to}`], [], [], ['6,7']]);
    }, 60000);
    it('the Bot goes over a line of the level, and there the walk is over', async () => {
        const R = await rigAt(view, { region: 'level_15__r1c5', item: { name: null } });
        const c = R.p.getPlaybackController();
        expect(c.walkTo({ kind: 'exit', name: 'level_15__r1c5 -> level_15__r1c9' })).not.toBe(false);
        c.play();
        await R.run(15000);
        expect([R.log.filter((l) => l.startsWith('MOVE')), R.failed]).toEqual([['MOVE level_15__r1c5>level_15__r1c9'], []]);
        expect(R.where()).toMatch(/^level_15__r1c9 /);
    }, 60000);
});

describe('in either view', () => {
    it.each(['js', 'nes'])('%s: a level that changes while the walk waits ends the wait: the answer asks for no cell in the new one', async (view) => {
        const from = 'level_40__r36c35', R = await rigAt(view, { region: from, item: { name: null } }, { held: { 'Progressive Sword': 1 } });
        const walker = R.p._visualizer, c = R.p.getPlaybackController();
        walker._openChecks.add('the check with the key');
        expect(c.walkTo({ kind: 'exit', name: `${from} -> level_40__r32c36` })).not.toBe(false);
        expect([walker.isWaiting(), walker.getState().target?.kind]).toEqual([true, 'walkTo']);
        walker.setWorld(WAREHOUSE.get('level_15__r1c5').world, 'level_15__r1c5');
        const asked = vi.spyOn(R.p, '_nearestTileNotIn');
        walker.settleCheck('the check with the key');
        expect([walker.isWaiting(), walker.getState().target, asked.mock.calls.length]).toEqual([false, null, 0]);
    }, 60000);
    it('while the ROM is on its way, a walk handed over is not taken, and a question for one walk is answered, but not in the middle of a step', async () => {
        const R = await rigAt('nes', { region: 'level_8__r1c6', item: { name: null } }, { held: { 'Progressive Sword': 1 } }), walker = R.p._visualizer;
        const { cell, way } = cellAt(walker, 1);
        await R.run(0); // what is kept is kept for one turn
        const knows = vi.spyOn(walker._romWalk, 'knowsRoom').mockReturnValue(false);
        // as the JS view says it, yes and no; not kept: `walkToTile` plans anew once the ROM is there
        expect([walker.askWay(cell), walker._foundWay ?? null]).toEqual([way, null]);
        const find = vi.spyOn(walker, '_findWay').mockReturnValue(null);
        expect(walker.askWay(cell)).toBeNull();
        walker._searchGaveUp = true;
        expect(walker.askWay(cell)).toBeUndefined();
        walker._searchGaveUp = false;
        find.mockRestore();
        walker._romWalk.flight = { told: false };
        expect(walker.askWay(cell)).toBeUndefined();
        walker._romWalk.flight = null;
        walker.walkToTile({ ...cell, inputs: ['N', 'N', 'N'] });
        expect([walker._plan, walker.getState().target]).toMatchObject([[], cell]);
        knows.mockRestore();
        expect(walker.askWay(cell)).not.toBeUndefined();
    }, 60000);
    it.each(['js', 'nes'])('%s: a walk handed over, and the player has moved by hand since it was planned: planned anew from there', async (view) => {
        const R = await rigAt(view, { region: 'level_8__r1c6', item: { name: null } }, { held: { 'Progressive Sword': 1 } }), walker = R.p._visualizer;
        const { cell, way } = cellAt(walker, 2), was = walker.getState().player_pos;
        await R.key(way[0]);
        walker.walkToTile({ ...cell, inputs: way });
        expect([walker.getState().player_pos, walker._plan]).not.toEqual([was, way]);
        expect(walker._plan).toEqual(way.slice(1));
    }, 60000);
    it.each([['before the walk is planned', true], ['while the walk waits', false]])('the ROM is on its way when the Bot is sent over a line, and the key comes %s: it goes', async (_when, early) => {
        const from = 'level_40__r36c35', to = 'level_40__r32c36', R = await rigAt('nes', { region: from, item: { name: null } }, { held: { 'Progressive Sword': 1 } });
        const walker = R.p._visualizer, c = R.p.getPlaybackController();
        const key = async () => {
            R.snap.inventory.Fire = 1;
            R.p.constructor.moduleApis.eventBus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(R.snap) });
            await R.run(500);
            walker.settleCheck('the check with the key');
        };
        walker._openChecks.add('the check with the key');
        const knows = vi.spyOn(walker._romWalk, 'knowsRoom').mockReturnValueOnce(false);
        expect(c.walkTo({ kind: 'exit', name: `${from} -> ${to}` })).not.toBe(false);
        expect([knows.mock.calls.length > 0, walker.getState().target?.kind, walker.isWaiting()]).toEqual([true, 'walkTo', false]);
        if (early) await key();
        c.play();
        if (!early) { await R.run(3000); expect(walker.isWaiting()).toBe(true); await key(); }
        await R.run(15000);
        expect([R.log.filter((l) => l.startsWith('MOVE')), R.failed]).toEqual([[`MOVE ${from}>${to}`], []]);
    }, 60000);
    it('every exit between two parts of a level leads the Bot where it leads a Loops block, two exits into one part too', async () => {
        const R = await rigAt('js', { region: 'level_16__r1c1', item: { name: null } });
        const side = rules.preset_sidecars['1'];
        const told = { way: 0, none: 0, second: 0 }; // none: the maze finds no walk there, for either
        for (const [region, r] of Object.entries(regions)) {
            for (const exit of r.exits ?? []) {
                if (!side[exit.connected_region] || !side[region]) continue;
                if (region !== R.p.currentRegionId) await R.enter(region);
                if (!R.p._inThisWorld(exit.connected_region)) continue;
                const cell = R.p._resolveWalkToTile({ kind: 'exit', name: exit.name }, R.p.world);
                expect(cell, exit.name).toEqual(R.p._resolveLoopsActionTarget({ type: 'regionMove', sourceRegion: region, destinationRegion: exit.connected_region }));
                told[cell ? 'way' : 'none'] += 1;
                if (cell && !Object.values(R.p.world.sharedWorld.links).includes(exit.name)) told.second += 1;
            }
        }
        expect([told.way > 10 * told.none, told.second > 0]).toEqual([true, true]);
    }, 120000);
    it('the words: class and place; without static data, the name', () => {
        expect([obstacleWords('x', named('L16 flag 0:')), obstacleWords('x')]).toEqual(['rope@32,16', 'x']);
    });
});
