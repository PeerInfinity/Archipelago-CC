/**
 * Reset and the path (⚖ the maintainer 2026-12-30, b870473e, 21ed31db): Reset Player and the ROM's own Reset put the player where the
 * path already leads, and cut it there. The real panel, ROM and gameState. The NES view has no Reset Player, only the ROM's Reset.
 */
import { afterEach, describe, expect, it } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, cross, makeRig, plain } from './loopModeRig.testkit.js';

const moves = (r) => r.gs.getPath().filter((e) => e.type === 'regionMove');
const way = (r) => moves(r).map((e) => `${e.sourceRegion}>${e.destinationRegion}`).join(' ');
/** Every step has an exit and starts where the one before ended, and the player is in the last region, also for the panel. */
function valid(r, start) {
    let at = start;
    for (const e of moves(r)) { expect(e.sourceRegion).toBe(at); expect(e.exitUsed).toBeTruthy(); at = e.destinationRegion; }
    expect([r.gs.getCurrentRegion(), r.p.currentRegionId]).toEqual([at, at]);
}
const go = async (r, from, to) => { r.move({ sourceRegion: from, targetRegion: to, exitName: `${from} -> ${to}` }); await r.run(1500); };

afterEach(() => closeRigs());

describe('Reset Player', () => {
    async function inTheLevel() {
        const r = await makeRig(cross, { view: 'js' });
        await r.enter('A');
        r.gs.setLoopModeActive(false);
        await go(r, 'A', 'B'); await go(r, 'B', 'Out'); await go(r, 'Out', 'B');
        return r;
    }

    it('Reset Player from another part: at the door, and the path ends with the step through it', async () => {
        const r = await inTheLevel();
        const door = r.where();
        await go(r, 'B', 'A');
        expect(way(r)).toBe('A>B B>Out Out>B B>A');
        r.p._onResetPlayerClick(); await r.run(1500);
        expect([r.where(), way(r), r.errors]).toEqual([door, 'A>B B>Out Out>B', []]);
        valid(r, 'A');
    });

    it('at the start of the game, in either part: the start of that part, and no step', async () => {
        for (const part of ['A', 'B']) {
            const r = await makeRig(cross, { view: 'js' });
            await r.enter('A');
            r.gs.setLoopModeActive(false);
            const own = r.p.world.sharedWorld.entrances[part];
            if (part === 'B') await go(r, 'A', 'B');
            const before = way(r);
            r.p._onResetPlayerClick(); await r.run(1500);
            expect([r.where(), way(r), r.errors]).toEqual([`${part} ${own.x},${own.y}`, before, []]);
            valid(r, 'A');
            r.close();
        }
    });

    it('Reset Player in Loop mode: the player stays in their part, and no step is made', async () => {
        const r = await inTheLevel();
        await go(r, 'B', 'A');
        r.gs.setLoopModeActive(true);
        const before = way(r);
        r.p._onResetPlayerClick(); await r.run(1500);
        expect([r.gs.getCurrentRegion(), way(r)]).toEqual(['A', before]);
    });
});

it('the ROM\'s own Reset: back to the last stay in the room it starts in, or to the beginning', async () => {
    for (const [walk, kept] of [[['B', 'D'], ''], [['B', 'A', 'B'], 'A>B B>A'], [[], '']]) {
        const r = await makeRig(plain, { view: 'nes' });
        await r.enter('A');
        let at = 'A';
        for (const to of walk) { await go(r, at, to); at = to; }
        const cuts = [], heard = (d) => cuts.push([d.path.length, d.cutTo ?? null]);
        eventBus.subscribe('gameState:pathUpdated', heard, 'test');
        r.p._nesView.reset(); await r.run(1500);
        eventBus.unsubscribe('gameState:pathUpdated', heard, 'test');
        // told once, with the room the game starts in where no step is left: the Regions panel draws that room alone
        expect(cuts).toEqual(walk.length ? [[moves(r).length, kept ? null : 'A']] : []);
        expect([way(r), r.gs.getCurrentRegion(), r.errors]).toEqual([kept, 'A', []]);
        valid(r, 'A');
        r.close();
    }
});
