/**
 * Which loop a report of spent mana belongs to (⚖ the maintainer 2026-12-28): the app drops one of an older loop, and pays one of
 * the loop the game has begun by itself. The real bridge on the real engine; what it says goes through the app's real router.
 *
 * Mutants (each red): no count is sent; the count without the game's own restart.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { realRouter } from '../resourceChannels/realRouter.testkit.js';
import { realEngineRig, POOL } from './realEngineRig.js';

const DELTA = 'substrate:resourceDelta', RESET = 'substrate:resourceReset';
let h, app;
/** What the game has said reaches the app. */
const arrive = () => h.sent.splice(0).filter(([name]) => [DELTA, RESET].includes(name)).map(([name, data]) => { app.tell(name, data); return [name, data.amount]; });
const spent = (told) => -told.reduce((sum, [, amount]) => sum + (amount ?? 0), 0);
beforeEach(async () => {
    h = await realEngineRig();
    app = realRouter({ substrateId: 'omsi', pool: POOL, loop: 0 });
    h.manual('A#1');
    h.write(['Smash Pots', 50]);
    h.pressPlay();
    h.clock(5);
    h.sent.length = 0;
});

describe('Idle Loops', () => {
    it('spent before the app\'s new loop: the new loop is full', () => {
        h.clock(3);
        app.gs.triggerLoopReset();
        h.late = true;
        h.clock(2);
        expect(spent(arrive())).not.toBe(0); // the pots give mana too: a late gain is of the old loop as well
        expect(app.now()).toEqual([POOL, 1]);
        h.hear();
        h.newLoop();
        h.manual('A#1');
        h.pressPlay();
        h.sent.length = 0;
        h.clock(5);
        const used = spent(arrive());
        expect(used).not.toBe(0);
        expect(app.now()).toEqual([POOL - used, 1]);
    });
    it('no new loop (Loop mode off): what comes late is paid', () => {
        h.clock(3);
        const used = spent(arrive());
        expect(used).toBeGreaterThan(0);
        expect(app.now()).toEqual([POOL - used, 0]);
    });
    it('the game restarts itself and plays on before it hears the app\'s new loop: that is paid in the new loop', () => {
        h.late = true;
        h.gameRestart();
        h.pressPlay();
        h.clock(5);
        const told = arrive();
        expect(told.map(([name]) => name)).toEqual([RESET, ...told.slice(1).map(() => DELTA)]);
        expect(spent(told)).toBeGreaterThan(0);
        expect(app.now()).toEqual([POOL - spent(told), 1]);
    });
});
