/**
 * The stand-in that walks Seedling by the arrow keys (content/seedling/startSeedling.js), on a fake game page: the Flash
 * Panel may take a held key back (flashPanel/gameInput.js). Once is what it does after ▶ Start, and the walk goes on; a
 * release that keeps coming back, or a player who never moves, fails the walk and says which.
 */
import { describe, expect, it } from 'vitest';
import { SEEDLING_START } from './content/seedling/startSeedling.js';

const { step } = SEEDLING_START.sections[0].blocks.find((b) => b.step.id === 'open-the-chest');

/** A room with the chest at the top: the player walks up while ArrowUp is down. `release(frame)` = the panel lets go. */
function page({ release = () => false, stuck = false } = {}) {
    const listeners = new Set();
    const down = new Set();
    let y = 40;
    let frame = 0;
    const send = (type, code) => {
        if (type === 'keydown') down.add(code);
        else down.delete(code);
        if (type === 'keyup') for (const fn of listeners) fn({ code });
    };
    const win = {
        KeyboardEvent: class { constructor(type, init) { Object.assign(this, init, { type }); } },
        addEventListener: (type, fn) => { if (type === 'keyup') listeners.add(fn); },
        removeEventListener: (type, fn) => listeners.delete(fn),
        requestAnimationFrame: (fn) => setTimeout(() => {
            frame += 1;
            if (!stuck && down.has('ArrowUp')) y -= 1;
            if (down.size > 0 && release(frame)) for (const code of [...down]) send('keyup', code);
            fn();
        }, 0),
        __swfBridge: { game: { botStatus: () => JSON.stringify({ level: 86, x: 56, y }) } },
    };
    const canvas = { ownerDocument: { defaultView: win }, focus() {}, dispatchEvent: (e) => send(e.type, e.code) };
    const ctx = {
        query: () => canvas,
        snapshot: () => ({ checkedLocations: y <= 25 ? ['Level 086 - Chest'] : [] }),
        async waitFor(fn) {
            for (;;) {
                if (await fn()) return true;
                await new Promise((r) => { setTimeout(r, 0); });
            }
        },
    };
    return { ctx, down, listeners };
}

describe('the Seedling stand-in', () => {
    it('presses the key again after the panel has taken it back once, and leaves nothing held or listening', async () => {
        const game = page({ release: (frame) => frame === 3 });
        await step.standIn(game.ctx);
        expect([game.down.size, game.listeners.size]).toEqual([0, 0]);
    });

    it('fails when the release keeps coming back, with its count', async () => {
        await expect(step.standIn(page({ release: () => true, stuck: true }).ctx)).rejects.toThrow(/a held key released 4 times/);
    });

    it('fails when the player never moves, with the frames it waited', async () => {
        await expect(step.standIn(page({ stuck: true }).ctx)).rejects.toThrow(/\(60\d frames without a step, a held key released 0 times\)/);
    });
});
