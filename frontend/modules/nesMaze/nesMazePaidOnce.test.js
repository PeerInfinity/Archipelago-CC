/**
 * A check stepped on again before Archipelago has answered costs an ordinary step (⚖ the maintainer 2026-12-25, 4cbeface "The maze
 * remembers that you have paid for a check as soon as you step on it"), in the JS view and on the ROM. The JS view tells the check
 * again at each step; the ROM's host reports it once for each console, before and after this. Real: as in `loopModeRig.testkit.js`;
 * the answer to a check is held back until a row gives it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { closeRigs, makeRig, plain, seq } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const SPOT = 'Spot in A', ROOM = [['A', 'B']], VIEWS = ['js', 'nes'];
const TILE = 'PAY 7 xp A', CHECK = 'PAY 11 xp A';
const publish = (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); };

/** From now on nobody hears an answer; the app's own list of checks is empty. */
function silent(r) {
    const known = { inventory: {}, checkedLocations: [] }, tell = eventBus.publish.bind(eventBus);
    r.snap.checkedLocations.length = 0;
    r.snap.inventory = {};
    for (const ask of ['getSnapshot', 'getLatestStateSnapshot']) vi.spyOn(stateManager, ask).mockImplementation(() => known);
    vi.spyOn(eventBus, 'publish').mockImplementation((e, ...rest) => (e === 'stateManager:snapshotUpdated' ? undefined : tell(e, ...rest)));
}
/** The player in A in `view`, in a block they play (`loop: false`: Loop mode off), with no answer to any check. */
async function begin(view, { mana, loop = true } = {}) {
    const r = await makeRig(plain, { view });
    await r.enter('A');
    silent(r);
    if (loop) { r.queue(ROOM, 'manual', { mana }); await r.run(400); } else r.setMana(1e6);
    expect(!!r.p._nesView).toBe(view === 'nes');
    /** What the steps `keys` paid. */
    r.pay = async (keys) => {
        const from = r.log.length;
        for (const k of seq(keys)) await r.key(k);
        return r.log.slice(from).filter((l) => l.startsWith('PAY'));
    };
    r.told = () => r.log.filter((l) => /^(CHECK|AGAIN)/.test(l)).length;
    return r;
}

describe.each(VIEWS)('%s view, by keys', (view) => {
    it('off the check and on again: an ordinary step', async () => {
        const r = await begin(view);
        expect(await r.pay('N E E')).toEqual([TILE, TILE, CHECK]);
        expect(await r.pay('W E W E')).toEqual(Array(4).fill(TILE));
        expect([r.told(), r.where()]).toEqual([view === 'js' ? 3 : 1, 'A 3,1']);
    });
    it('refused by Archipelago: the full price again', async () => {
        const r = await begin(view);
        await r.pay('N E E');
        publish('stateManager:locationCheckRejected', { locationName: SPOT, reason: 'not_accessible' });
        expect(await r.pay('W E W E')).toEqual([TILE, CHECK, TILE, TILE]);
        expect(r.told()).toBe(view === 'js' ? 3 : 1); // on the ROM a refused check is paid in full again, and told no second time
    });
    it.each([['a new loop', false], ['the connection closes: an ordinary step, and in the new loop', true]])('%s: the full price again', async (_what, closes) => {
        const r = await begin(view);
        await r.pay('N E E');
        if (closes) {
            publish('connection:close', {});
            expect(await r.pay('W E W E')).toEqual([TILE, TILE, TILE, TILE]);
        }
        r.ls.restartFromStart({ autoStart: true });
        await r.run(3000);
        expect(r.where()).toBe('A 1,2');
        expect(await r.pay('N E E')).toEqual([TILE, TILE, CHECK]);
    });
    it('the mana runs out at that very step: a new loop, and the full price in it', async () => {
        const r = await begin(view, { mana: 19 });
        r.ls.setAutoRestartQueue(true); // the block is the player's in the new loop too
        expect(await r.pay('N E E')).toEqual([TILE, TILE, CHECK]);
        await r.run(3000);
        expect([r.gs.loopResetCount, r.where()]).toEqual([1, 'A 1,2']);
        r.setMana(1e6);
        expect(await r.pay('N E E')).toEqual([TILE, TILE, CHECK]);
    });
    it('the mana runs out at the ordinary step onto it: a new loop, and the full price in it', async () => {
        const r = await begin(view, { mana: 33 }); // 1 is left for the last step
        r.ls.setAutoRestartQueue(true);
        expect(await r.pay('N E E W E')).toEqual([TILE, TILE, CHECK, TILE, TILE]);
        await r.run(3000);
        expect([r.gs.loopResetCount, r.where(), [...r.p._paidChecks]]).toEqual([1, 'A 1,2', []]);
        r.setMana(1e6);
        expect(await r.pay('N E E')).toEqual([TILE, TILE, CHECK]);
    });
    it('Loop mode off: each step onto it costs the full price, as ever', async () => {
        const r = await begin(view, { loop: false });
        expect(await r.pay('N E E W E')).toEqual([TILE, TILE, CHECK, TILE, CHECK]);
    });
    it('paid by the Playback Bot\'s walk, then by keys: an ordinary step', async () => {
        const r = await begin(view), c = r.p.getPlaybackController();
        c.walkTo({ kind: 'location', name: SPOT });
        c.play(100);
        await r.run(4000);
        c.stop();
        await r.run(300);
        expect([r.where(), r.log.filter((l) => l === CHECK).length]).toEqual(['A 3,1', 1]);
        expect(await r.pay('W E')).toEqual([TILE, TILE]);
    });
});

describe.each(VIEWS)('%s view, a recording', (view) => {
    it.each([['at normal speed', false], ['on Instant', true]])('%s: the check\'s price once', async (_how, instant) => {
        const r = await makeRig(plain, { view: 'js' });
        r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-paid-once' };
        r.p._cachedRulesData = r.ls._cachedRulesData;
        await r.enter('A');
        r.queue(ROOM, 'record');
        await r.run(400);
        for (const k of seq('N E E W E S E E E E E')) await r.key(k);
        await r.run(800);
        expect(r.ls.getBlockMode('A', 1)).toBe('playback');
        silent(r);
        r.view = view;
        if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
        r.setMana(1e6);
        r.gs.regionXP.clear(); // the visit's would make the steps cheaper
        r.ls.restartFromStart({ autoStart: true });
        r.log.length = 0;
        await r.run(9000);
        expect([!!r.p._nesView, r.gs.getCurrentRegion()]).toEqual([view === 'nes', 'B']);
        expect(r.log.filter((l) => /^PAY .* A$/.test(l))).toEqual([TILE, TILE, CHECK, ...Array(8).fill(TILE)]);
        expect(r.log.filter((l) => /^(CHECK|AGAIN)/.test(l))).toHaveLength(view === 'js' && !instant ? 2 : 1);
    });
});

// what is paid is the panel's to know: the console goes back to before the check, or starts again
describe('between the two steps, in the NES view', () => {
    it.each([['Load state', (v) => v.loadState(), 'A 2,1', 'E'], ['Reset', (v) => v.reset(), 'A 1,2', 'N E E']])('%s: an ordinary step all the same', async (_what, press, at, back) => {
        const r = await begin('nes');
        await r.pay('N E');
        r.p._nesView.saveState();
        expect(await r.pay('E')).toEqual([CHECK]);
        press(r.p._nesView);
        await r.run(3000);
        expect(r.where()).toBe(at);
        expect(await r.pay(back)).toEqual(seq(back).map(() => TILE));
        expect([r.where(), r.told()]).toEqual(['A 3,1', 1]);
    });
});
