/**
 * Seedling: start the original game and open the first chest (⚖ the maintainer 2026-12-24: the title, and every step's text
 * "Yes, as they stand"). The two steps in the game are the person's; the walk row's stand-ins press the arrow keys
 * instead, steered by where the game says the player is. Shape: ../../tutorialShape.js.
 *
 * ⛔ Imports only content (the guide generator imports it in node).
 */
import { FLASH, PAGE_UP, flashStatus } from '../steps/procgen.js';

const INVENTORY = { panel: 'inventoryPanel' };
const WORLD = Object.freeze({ game: 'seedling_playthrough', seed: 1 });

// ── the stand-ins: walking by the arrow keys ─────────────────────────────

const ARROWS = Object.freeze({
    left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
    right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
});
/** From where the game starts to below the first house's door, in the room's pixels (walked in a browser, 2026-12-24). */
const TO_THE_DOOR = Object.freeze([[88, 184], [168, 184], [168, 232], [200, 232], [200, 296], [168, 296]]);
const DOOR = Object.freeze([168, 250]);
/** The room behind that door: the game's own level number, as its chest's location name carries it. */
const HOUSE_LEVEL = 86;
const CHEST = 'Level 086 - Chest';
const BELOW_THE_CHEST = Object.freeze([56, 20]);
const NEAR_PX = 4;
/** Stuck: this many of the game's own frames without a step. Frames, not seconds: a busy computer draws few of them. */
const STUCK_FRAMES = 600;
/** The panel takes a held key back once after ▶ Start; a leg in which it does so more often than this is a fault. */
const MAX_RELEASES = 3;
/** The backstop for a game that draws no frames at all. */
const LEG_MS = 60000;
const TICK_MS = 16;

const chestOpened = (ctx) => (ctx.snapshot()?.checkedLocations ?? []).includes(CHEST);

/**
 * Hold the arrow keys toward [x, y] until `until(player)`; throws when the player stands still for
 * STUCK_FRAMES, or the key is taken back more than MAX_RELEASES times.
 * `held` is what the GAME still hears: the Flash Panel releases a held key itself when the canvas loses its focus
 * (flashPanel/gameInput.js), as it does once just after ▶ Start, when the game builds its room again. A real keyboard
 * repeats the key; here the next tick presses it again.
 */
async function walkTo(ctx, [x, y], until) {
    const canvas = ctx.query({ ...FLASH, frame: 'iframe', selector: 'canvas' });
    const win = canvas.ownerDocument.defaultView;
    const player = () => JSON.parse(win.__swfBridge.game.botStatus());
    const held = new Set();
    let releases = 0;      // held keys taken back by somebody else in this leg
    const hold = (want) => {
        for (const [name, key] of Object.entries(ARROWS)) {
            if (want.has(name) === held.has(name)) continue;
            if (want.has(name)) held.add(name);
            else held.delete(name);
            canvas.dispatchEvent(new win.KeyboardEvent(want.has(name) ? 'keydown' : 'keyup',
                { ...key, which: key.keyCode, bubbles: true, cancelable: true }));
        }
    };
    const onKeyUp = (e) => {
        for (const [name, key] of Object.entries(ARROWS)) if (key.code === e.code && held.delete(name)) releases += 1;
    };
    win.addEventListener('keyup', onKeyUp, true);
    let frames = 0;
    let walking = true;
    const countFrame = () => { frames += 1; if (walking) win.requestAnimationFrame(countFrame); };
    win.requestAnimationFrame(countFrame);
    let stoodAt = '';
    let stoodSince = 0;
    let arrived = false;
    canvas.focus({ preventScroll: true });
    try {
        await ctx.waitFor(() => {
            const p = player();
            arrived = !!until(p);
            if (arrived) return true;
            const at = `${p.level},${p.x},${p.y}`;
            if (at !== stoodAt) { stoodAt = at; stoodSince = frames; }
            if (frames - stoodSince > STUCK_FRAMES || releases > MAX_RELEASES) return true;
            const want = new Set();
            if (Math.abs(x - p.x) > NEAR_PX / 2) want.add(x > p.x ? 'right' : 'left');
            if (Math.abs(y - p.y) > NEAR_PX / 2) want.add(y > p.y ? 'down' : 'up');
            hold(want);
            return false;
        }, LEG_MS, TICK_MS);
        if (!arrived) {
            const p = player();
            throw new Error(`the walk to ${x},${y} stopped at ${p.x},${p.y} in level ${p.level} (${frames - stoodSince} frames without a step, `
                + `a held key released ${releases} times)`);
        }
    } finally {
        walking = false;
        hold(new Set());
        win.removeEventListener('keyup', onKeyUp, true);
    }
}

async function walkIntoTheHouse(ctx) {
    for (const [x, y] of TO_THE_DOOR) {
        await walkTo(ctx, [x, y], (p) => Math.abs(x - p.x) < NEAR_PX && Math.abs(y - p.y) < NEAR_PX);
    }
    await walkTo(ctx, DOOR, (p) => p.level === HOUSE_LEVEL);
}

export const SEEDLING_START = Object.freeze({
    id: 'seedling-start',
    title: 'Flash: start Seedling',
    summary: 'Load Seedling, start the original game in the Flash Panel, and open your first chest.',
    modes: ['flash'],
    track: 'seedling',
    status: 'ready',
    doc: 'docs/json/user/tutorials/seedling-start.md',
    intro: [],
    sections: [{
        id: 'first-chest',
        title: 'To your first chest',
        blocks: [
            {
                step: {
                    id: 'load',
                    text: 'Load **Seedling Playthrough** (seed 1): the whole of Seedling as an Archipelago world.',
                    run: (ctx) => ctx.loadPreset(WORLD.game, WORLD.seed),
                    done: async (ctx) => ctx.rulesLoadedSinceStep() && ctx.isPresetLoaded(WORLD.game, WORLD.seed),
                    doneTimeoutMs: 30000,
                },
            },
            {
                step: {
                    id: 'open-flash',
                    text: 'Open the **Flash Panel** tab and wait until it says *click ▶ Start in the game*. The first time, the browser has to fetch the game.',
                    actions: [{ activate: FLASH }],
                    done: (ctx) => PAGE_UP.includes(ctx.text(flashStatus)),
                    doneTimeoutMs: 120000,
                },
            },
            {
                step: {
                    id: 'press-start',
                    text: 'Press **▶ Start** in the game. When the panel says *ready*, you can play.',
                    // `optional`: the JS runtime's page has no ▶ Start.
                    actions: [{ click: { ...FLASH, frame: 'iframe', selector: '#btn-start', optional: true } }],
                    done: (ctx) => ctx.text(flashStatus) === 'ready',
                    doneTimeoutMs: 60000,
                },
            },
            {
                step: {
                    id: 'walk-to-the-house',
                    text: 'Click the game, so that it hears your keys. Walk with the arrow keys: down the path, then right, and round to the front of the first house below you. Walk up into its door. *(by hand)*',
                    byHand: true,
                    standIn: walkIntoTheHouse,
                },
            },
            {
                step: {
                    id: 'open-the-chest',
                    text: 'Inside, walk up against the chest. It opens and shows what you found. *(by hand)*',
                    byHand: true,
                    standIn: (ctx) => walkTo(ctx, BELOW_THE_CHEST, () => chestOpened(ctx)),
                    done: chestOpened,
                },
            },
            {
                step: {
                    id: 'open-inventory',
                    text: 'Open the **Inventory** tab: the item is there. Every chest in Seedling is a location of this world.',
                    actions: [{ activate: INVENTORY }],
                    done: (ctx) => ctx.isPanelShowing(INVENTORY),
                },
            },
        ],
    }],
    outro: {
        title: 'At the end',
        blocks: [{ prose: 'On a phone or tablet, buttons for walking appear with the game. To see a bot play Seedling, use **Seedling: watch the bot play** in the default mode.' }],
    },
});
