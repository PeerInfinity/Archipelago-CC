/**
 * The maze's console stands still exactly while the panel is covered (⚖ the maintainer 2026-12-27, "Cover it and stop it"), through the
 * registry's `standStill`; the player's own Pause stays the player's. Real: as in `nesMazeReplay.test.js`.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { has, mixedYard, otherKind } from '../nesRom/mixedWorld.testkit.js';
import { closeRigs, makeRig, plain, rooms, seq, withMana } from './loopModeRig.testkit.js';
import { setPanelInstance } from '../mazeRoom/index.js';

afterEach(() => { setPanelInstance(null); closeRigs(); _testOnly_clearAll(); });

const MAZE = { componentType: 'mazeRoomPanel' };
async function rig(active = MAZE) {
    const r = await makeRig(plain, { view: 'nes' });
    setPanelInstance(r.p);
    r.p._inactiveOverlay = { setVisible() {}, update() {} };
    r.p._activeSubstrate = active;
    const nes = () => r.views.at(-1), frames = () => nes().session.frames;
    /** Frames of the console in `ms`. */
    const ran = async (ms) => { const n = frames(); await r.run(ms); return frames() - n; };
    return Object.assign(r, { nes, ran, still: (on) => substrateRegistry.get('maze').standStill(on) });
}

it('covered it runs no frame, and then goes on with no time to catch up; told twice is told once', async () => {
    const r = await rig();
    await r.enter('A');
    await r.run(1500);
    expect(await r.ran(1000)).toBeGreaterThan(40);
    r.still(true); r.still(true);
    expect([await r.ran(5000), r.nes().running, r.nes().pauseButton.textContent]).toEqual([0, false, 'Pause']);
    r.still(false); r.still(false);
    expect(await r.ran(1000)).toBeLessThan(70);
    expect(r.nes().running).toBe(true);
});

it('paused by the player before the cover, or under it, it stays paused; Play under the cover waits for the end of it', async () => {
    const r = await rig();
    await r.enter('A');
    await r.run(1500);
    const press = () => r.nes().pauseButton.click();
    press(); r.still(true); r.still(false);
    expect([await r.ran(1000), r.nes().pauseButton.textContent]).toEqual([0, 'Play']);
    r.still(true); press();
    expect([await r.ran(1000), r.nes().pauseButton.textContent]).toEqual([0, 'Pause']);
    r.still(false);
    expect(await r.ran(1000)).toBeGreaterThan(40);
});

it('a console built under the cover does not start its clock; it starts when the cover goes', async () => {
    const r = await rig(null);
    await r.enter('A');
    await r.run(2500);
    expect([r.nes().session !== null, r.nes().running]).toEqual([true, false]);
    expect(await r.ran(2000)).toBe(0);
    r.still(false);
    expect(await r.ran(1000)).toBeGreaterThan(40);
});

it('covered and uncovered inside one frame (a move out of the maze and back): one loop goes on, at the same speed', async () => {
    const r = await rig();
    await r.enter('A');
    await r.run(1500);
    const { session } = r.nes(), { frame } = session;
    session.frame = function once() { session.frame = frame; frame.call(this); r.still(true); r.still(false); };
    await r.run(100);
    const n = await r.ran(2000);
    expect(n).toBeGreaterThan(110);
    expect(n).toBeLessThan(130);
});

it('covered inside a frame, no further frame runs', async () => {
    const r = await rig();
    await r.enter('A');
    await r.run(1500);
    const { session } = r.nes(), { frame } = session;
    let after = 0;
    r.nes().acc = 60; // four frames are due
    session.frame = function first() { session.frame = function more() { after += 1; frame.call(this); }; frame.call(this); r.still(true); };
    await r.run(500);
    expect([after, r.nes().running]).toEqual([0, false]);
});

/** A → B (a room of another kind) → D, a maze again: covered as the app covers it, with each move. */
const mixed = withMana(otherKind(rooms(), ['B']));
async function mixedRig(covers, { world = mixed, start = 'A', away = 'B' } = {}) {
    const r = await makeRig(world, { view: 'nes', start });
    setPanelInstance(r.p);
    r.told = [];
    r.ran = async (ms) => { const n = r.nes().session.frames; await r.run(ms); return r.nes().session.frames - n; };
    r.nes = () => r.views.at(-1);
    if (covers) r.gs.eventBus.subscribe('gameState:regionChanged', (d) => { r.told.push(d.newRegion); substrateRegistry.get('maze').standStill(d.newRegion === away || d.newRegion === 'Menu'); }, 'test');
    await r.enter(start);
    return r;
}

it('a queue that leaves the maze by an exit of the ROM into another game and comes back: the same payments, moves and end', async () => {
    const out = [];
    for (const covers of [false, true]) {
        const r = await mixedRig(covers);
        r.queue([{ check: 'Spot in A', in: 'A' }, ['A', 'B'], ['B', 'D']], 'bot', { mana: 5000 });
        await r.run(14000);
        if (covers) expect(r.told).toEqual(expect.arrayContaining(['B', 'D']));
        out.push(r.outcome());
        r.close();
    }
    expect(out[1]).toEqual(out[0]);
    expect(out[0].end[0]).toBe('D');
    expect(out[0].way.some((l) => l.startsWith('PAY'))).toBe(true);
});

// Yard (Key) → Inn (another game) → Cave → Yard; the Key opens the Cave's way out. The last press in the Yard stays under way while the maze is covered.
it.each([['at normal speed', false], ['Instant', true]])('a recording whose last step leaves for another game, then the next maze room\'s: the same payments, moves and end, %s', async (_how, instant) => {
    const world = withMana(mixedYard({ lock: has('Key'), inn: { rule: 'True_' } })), way = (a, b) => [a, b, `${a} to ${b}`], out = [];
    for (const covers of [false, true]) {
        const r = await mixedRig(covers, { world, start: 'Yard', away: 'Inn' });
        r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'nes-still' };
        r.setMana(5000);
        r.queue([way('Yard', 'Inn'), way('Inn', 'Cave'), way('Cave', 'Yard')], 'record'); await r.run(400);
        for (const k of seq('N N E E E S')) await r.key(k);
        await r.run(600);
        r.move({ sourceRegion: 'Inn', targetRegion: 'Cave', exitName: 'Inn to Cave' }); await r.run(1000);
        for (const k of seq('S S S E E E E E E E')) await r.key(k);
        await r.run(600);
        const recorded = ['Yard', 'Cave'].map((at) => r.ls._lookupBoundRecording(r.ls.blockNameOf(at), 1)?.actions?.length ?? 0);
        // again from the start, without the Key
        Object.assign(r.snap, { inventory: {}, checkedLocations: [] });
        r.session().applySnapshot(structuredClone(r.snap));
        r.ls.setBlockMode(r.ls.blockNameOf('Inn'), 1, 'bot');
        if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
        r.setMana(1e6); r.log.length = 0; r.told.length = 0;
        r.ls.restartFromStart({ autoStart: true }); await r.run(15000);
        expect([r.gs.getCurrentRegion(), !!r.p._replayDriver]).toEqual(['Yard', false]);
        if (covers) expect(r.told).toEqual(expect.arrayContaining(['Inn', 'Cave', 'Yard']));
        const o = r.outcome();
        expect(o.errors).toEqual([]);
        out.push({ recorded, ...o });
        r.close();
        _testOnly_clearAll();
    }
    expect(out[1]).toEqual(out[0]);
    expect(Math.min(...out[0].recorded)).toBeGreaterThan(0);
    expect(out[0].told).toContain('CHECK Yard Key');
    expect(out[0].way.filter((l) => l.startsWith('MOVE')).slice(-3)).toEqual(['MOVE Yard>Inn', 'MOVE Inn>Cave', 'MOVE Cave>Yard']);
});

it.each([20, 60, 120, 200])('a step under way (%i ms after the key) when the player gets to another game: paid and told once, and the next walk works', async (ms) => {
    const out = [];
    for (const covers of [false, true]) {
        const r = await mixedRig(covers);
        r.setMana(5000);
        await r.key('N'); await r.key('E');
        r.p._handleKeydown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} }); // the step onto the check
        await r.run(ms);
        r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
        await r.run(2000);
        r.move({ sourceRegion: 'B', targetRegion: 'D', exitName: 'B -> D' });
        await r.run(3000);
        r.p._nesView.handleKey({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} }, false);
        await r.key('E');
        const o = r.outcome();
        expect(o.told.filter((l) => /CHECK|OPEN|AGAIN/.test(l)).length).toBeLessThan(2);
        out.push({ told: o.told, end: o.end, way: o.way });
        r.close();
    }
    expect(out[1]).toEqual(out[0]);
    expect(out[1].end.slice(0, 2)).toEqual(['D', 'D']);
});

it.each([100, 250, 400])('the Bot\'s walk ended under the cover in the middle of a step (after %i ms): no move of its own while covered or after, and the next walk arrives', async (ms) => {
    const r = await mixedRig(false);
    const c = r.p.getPlaybackController(), walk = (name) => { c.walkTo({ kind: 'exit', name }); c.play(); };
    walk('A -> B');
    await r.run(ms);
    substrateRegistry.get('maze').standStill(true);
    r.p.endWalkForRestart(); // what the panel's cover does to a Bot's walk
    c.stop(); // the Bot's own stop, which can come after the player has left
    const at = r.log.length;
    expect([await r.ran(3000), r.log.length]).toEqual([0, at]);
    substrateRegistry.get('maze').standStill(false);
    await r.run(3000);
    expect(r.log.slice(at).filter((l) => /MOVE|CHECK/.test(l))).toEqual([]);
    walk('A -> C');
    await r.run(6000);
    expect(r.log.filter((l) => l.startsWith('MOVE'))).toEqual(['MOVE A>C']);
});
