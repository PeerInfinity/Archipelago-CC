/**
 * The maze's console stands still exactly while the panel is covered (⚖ the maintainer 2026-12-27, "Cover it and stop it"), through the
 * registry's `standStill`; the player's own Pause stays the player's. Real: as in `nesMazeReplay.test.js`.
 */
import { afterEach, expect, it } from 'vitest';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { closeRigs, makeRig, plain } from './loopModeRig.testkit.js';
import { setPanelInstance } from '../mazeRoom/index.js';

afterEach(() => { setPanelInstance(null); closeRigs(); });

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
