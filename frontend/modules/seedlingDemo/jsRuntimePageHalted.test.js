/**
 * THE PAGE SAYS THAT IT STOPPED, AND WHY (⚖ the maintainer 2026-12-27, "Land now, message after").
 *
 * The real page (`mountJsRuntimePage`) in a stand-in window: the vanilla map, the content packs and the tape are the
 * committed files, `requestAnimationFrame` is stepped by hand, and the canvas records nothing but that it was drawn on.
 * A tape in level 104 that declares no `save.time` is refused at the beam tower's beam on its first tick
 * (`jsRuntimeAtlas.test.js`), which leaves a halted run WITH a room to draw. Under each painter the status line must
 * read `HALTED — <the reason's first line>`; a running room's line is the level and the tick, as before.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mountJsRuntimePage } from './jsRuntimePage.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const GAME = readJson('../flashPanel/games/seedling.json');
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const TAPE = readJson('./fixtures/tapes/collide-up-rock.json');
const TOWER_DOOR = MAP.levels.flatMap((l) => l.entities).find((e) => Number(e.attrs?.to) === 104
    && Number(e.attrs.playerx) === 16 && Number(e.attrs.playery) === 16);
const CLOCKLESS = { ...TAPE, boot: { level: 104, x: Number(TOWER_DOOR.attrs.playerx), y: Number(TOWER_DOOR.attrs.playery) },
    rng: { seed: 0, split: false, cosmetic: 0, fp: 0 } };

function standInWindow(query) {
    const drawn = { count: 0 };
    const makeCanvas = () => {
        const canvas = { width: 480, height: 480, addEventListener() {}, removeEventListener() {}, focus() {} };
        const ctx = new Proxy({ canvas }, {
            get: (t, k) => (k in t ? t[k] : (...args) => {
                if (k === 'fillRect' || k === 'drawImage') drawn.count += 1;
                if (k === 'getImageData') return { data: new Uint8ClampedArray(4 * args[2] * args[3]) };
                return {};
            }),
            set: (t, k, v) => { t[k] = v; return true; },
        });
        canvas.getContext = () => ctx;
        return canvas;
    };
    const status = { textContent: 'loading…' };
    const elements = { game: makeCanvas(), status };
    const frames = [];
    const painted = { tick: null };
    let now = 0;
    const win = {
        document: { getElementById: (id) => elements[id] ?? null, createElement: makeCanvas, addEventListener() {}, removeEventListener() {} },
        location: { href: new URL(`./jsRuntime.html${query}`, import.meta.url).href, search: query },
        performance: { now: () => now },
        console: { log() {}, warn() {}, error() {} },
        fetch: async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(fileURLToPath(url), 'utf8')) }),
        createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
        requestAnimationFrame: (fn) => { frames.push(fn); },
        setInterval: () => 0,
        addEventListener() {},
        removeEventListener() {},
        MessageChannel,
        setTimeout,
        clearTimeout,
    };
    /** One display frame, 1/30 s on, and what the page posted to later turns. */
    const step = async () => {
        now += 1000 / 30;
        for (const fn of frames.splice(0)) fn(now);
        painted.tick = win.__seedlingJsRuntime.ticks;   // a slot posted by this frame runs after its paint
        await new Promise((r) => { setImmediate(r); });
    };
    return { win, status, drawn, painted, step };
}

async function mounted(query) {
    const page = standInWindow(query);
    const rt = mountJsRuntimePage(page.win);
    page.win.__swfBridge.onStateChanged = () => {};
    for (let i = 0; i < 500 && !(rt.vanilla && page.win.__seedlingJsGraphics.status !== 'loading'); i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => { setImmediate(r); });
    }
    expect(rt.vanilla).toBeTruthy();
    expect(rt.game.configure(JSON.stringify({ classes: GAME.classes, state_properties: GAME.state_properties }))).toBe('ok');
    return { ...page, rt };
}
async function stepUntil(page, done, max = 200) {
    for (let i = 0; i < max && !done(); i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await page.step();
    }
}

describe.each([
    ['the rectangles', '', 'off'],
    ['the pack painter', '?graphics=seedling', 'ready'],
])('%s', (_name, query, graphicsStatus) => {
    it('a run that halts in a room says HALTED and the reason, over the room; a room that runs says its level and tick', async () => {
        const page = await mounted(query);
        const { rt, status, drawn, painted, win } = page;
        expect(win.__seedlingJsGraphics.status).toBe(graphicsStatus);
        await stepUntil(page, () => rt.run && status.textContent.startsWith('level '));
        // running: unchanged
        expect(rt.halted).toBeNull();
        const label = graphicsStatus === 'ready' ? ' · graphics seedling' : '';
        expect(status.textContent).toBe(`level ${rt.run.level} · tick ${painted.tick}${label}`);

        expect(rt.game.botLoadTape(JSON.stringify(CLOCKLESS))).toBe('ok');
        rt.game.botStart();
        await stepUntil(page, () => rt.halted);
        // the page goes on painting after the halting tick: every later frame draws the room and writes the line again
        for (let i = 0; i < 3; i += 1) {
            drawn.count = 0;
            status.textContent = '';
            // eslint-disable-next-line no-await-in-loop
            await page.step();
            expect(drawn.count).toBeGreaterThan(1);
            expect(status.textContent).toMatch(/^HALTED — /);
        }
        // halted WITH a room: the case that left a still picture and no message
        expect(rt.view()?.level).toBe(104);
        expect(rt.halted.message).toMatch(/beamtower@16,56/);
        expect(status.textContent).toBe(`HALTED — ${rt.halted.message.split('\n')[0]}`);
        // a reason of several lines: the first one only
        const [first] = rt.halted.message.split('\n');
        rt.halted.message = `${first}\nand a second line`;
        await page.step();
        expect(status.textContent).toBe(`HALTED — ${first}`);

        // a later boot clears the halt, and the line with it
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
        await stepUntil(page, () => !rt.halted && status.textContent.startsWith('level '));
        expect(status.textContent).toBe(`level 0 · tick ${painted.tick}${label}`);
    });

    it('a game that stands still says no HALTED; an item and an arrival sent meanwhile wait, and are there after it', async () => {
        const page = await mounted(query);
        const { rt, status, win } = page;
        await stepUntil(page, () => rt.ticks > 5 && status.textContent.startsWith('level '));
        const still = async (n) => { for (let i = 0; i < n; i += 1) await page.step(); }; // eslint-disable-line no-await-in-loop
        const sword = () => JSON.parse(rt.game.readState()).hasSword;
        win.__seedlingJsClock.standStill(true);
        await still(3); // a slot already posted has run
        const [ticks, level] = [rt.ticks, rt.run.level];
        expect(ticks).toBeGreaterThan(5);
        rt.queueItems([{ class: 'main', property: 'hasSword', value: true }, { invocation: 'new_instance', className: 'Game', args: [1, 48, 32] }]);
        await still(20);
        expect([rt.ticks, rt.run.level, sword(), rt.halted]).toEqual([ticks, level, false, null]);
        expect(status.textContent).toMatch(/^level /);
        win.__seedlingJsClock.standStill(false);
        await stepUntil(page, () => rt.run?.level === 1 && rt.ticks > 5);
        expect([rt.run.level, sword(), rt.halted]).toEqual([1, true, null]);
        expect(status.textContent).toMatch(/^level 1 /);
    });
});
