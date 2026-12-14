/**
 * Feature check: the Maze panel's NES view and its pause menu (nes-maze-rom S6; ⚖ the maintainer 2026-12-13
 * b5a31623, "Also add a feature check tutorial that loads a NES maze world", and 6fe6f0b0 Q3 "topdown AP_1").
 *
 * procgen_topdown AP_1 in the Maze panel's NES view: the view setting set to nes (for this session only), the world
 * loaded (the region load builds the ROM in the browser and starts it), the player walked in the emulator to the
 * nearest item of the room it starts in, Enter (Start) opens the pause menu with the held item kinds, Enter closes
 * it, and the Build ROM button and the .nes download are pointed at. The last step puts the view setting back.
 *
 * ⛔ The walk READS and PLAYS; it changes no world. The room, the player's cell, the menu state and the held kinds
 * are read off the view's data-* mirrors (nesMazeView `_mirrorState`); the item it walks to is the nearest location
 * cell of that room in the loaded rules (never named here); the path avoids walls, gates and exits.
 * ⛔ Imports only content files.
 */
import { MAZE } from '../steps/procgen.js';

const VIEW_SETTING = 'moduleSettings.mazeRoom.view';
const GAME = 'procgen_topdown';
const SEED = 1;
const PLAYING = '3';
const view = { ...MAZE, selector: '.nes-maze-view' };
// ⛓ S6b (⚖ the maintainer 2026-12-14 f8763ea4): the screen is on top; Build ROM and the download sit in the panel's
// "NES ROM" section under it.
const ROM_SECTION = '.maze-room-panel > [data-section-id="nesRom"]';
const romHeader = { ...MAZE, selector: `${ROM_SECTION} > .maze-room-collapsible-header` };
const buildButton = { ...MAZE, selector: `${ROM_SECTION} .nes-maze-build` };
const download = { ...MAZE, selector: `${ROM_SECTION} a.nes-maze-download` };
/**
 * When a press counts. The ROM steps on a pad EDGE it polls in a frame, and a press made while it draws a room is no
 * input: its ARRIVE writes PLAYING to the mailbox, THEN draws the room with rendering off and re-reads the pad at the
 * end. The first tip read "playing" off the mailbox, so the walk could press during that draw; the held key never
 * became an edge (feature-checks batch, about 1 run in 4; measured in node: a key held from any of the first 6 frames
 * after the mailbox's PLAYING never steps, one held from the 7th on does). So a press waits until the ROM has
 * FINISHED a frame in PLAYING (the view's data-rom-ready, the debug mirror's rom_state), is held until the console
 * shows what it does, and is released for RELEASE_FRAMES console frames so the next press is a new edge.
 */
const PRESS_TIMEOUT_MS = 5000;
const RELEASE_FRAMES = 3;
const KEYS = Object.freeze({ N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' });
const STEP = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

const mirror = (ctx) => ctx.query(view)?.dataset ?? {};
const frames = (ctx) => Number(mirror(ctx).frames);
/** The ROM is in a room and takes input: PLAYING in the mailbox AND at the end of its last frame (data-rom-ready). */
const playing = (ctx) => {
    const m = mirror(ctx);
    return m.romState === PLAYING && m.romReady === PLAYING && Boolean(m.room) && m.running === '1';
};
/** Where the keys go: the Maze panel's focusable root that hosts the view (what a click on the NES screen focuses). */
const keyTarget = (ctx) => { const v = ctx.query(view); return v?.closest('[tabindex]') ?? v; };
const describe = (el) => (el ? `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? `.${el.className.split(' ')[0]}` : ''}` : 'none');

/**
 * Each press's record, for the cause of a lost press (nes-3 ask at S6's fix): `key held=<frames>f/<ms>ms
 * release=<frames>f/<ms>ms`, one `[nes-maze-press]` console line per step (the run log carries the page console).
 */
const pressLog = [];
const flushPresses = (step) => {
    if (pressLog.length) console.log(`[nes-maze-press] ${step}: ${pressLog.splice(0).join(', ')}`);
};

/** Give the Maze panel the key focus, as a click on the NES screen does: the row's own state, never inherited. */
function focusKeys(ctx) {
    const t = keyTarget(ctx);
    if (!t) throw new Error('the NES view is not on the page');
    t.focus?.();
}

/**
 * One press of `key`: keydown, held until `until()` holds (the console shows the press), keyup, then released for
 * RELEASE_FRAMES console frames. A press the console never shows fails, naming the frames it was held, the focus
 * and how many times the key target lost the focus meanwhile (a blur releases every held button).
 */
async function press(ctx, key, until, what) {
    const t = keyTarget(ctx);
    if (!t) throw new Error('the NES view is not on the page');
    if (!(await ctx.waitFor(() => playing(ctx), PRESS_TIMEOUT_MS))) {
        const m = mirror(ctx);
        throw new Error(`${what}: the ROM did not take input within ${PRESS_TIMEOUT_MS} ms (romState ${m.romState}, romReady ${m.romReady}, running ${m.running})`);
    }
    let blurs = 0;
    const onBlur = () => { blurs += 1; };
    t.addEventListener('blur', onBlur);
    const before = `${mirror(ctx).cycles}, ${mirror(ctx).romInputs}`;
    const from = frames(ctx);
    const t0 = performance.now();
    t.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
    let ok;
    try {
        ok = await ctx.waitFor(until, PRESS_TIMEOUT_MS);
    } finally {
        t.dispatchEvent(new KeyboardEvent('keyup', { key, code: key, bubbles: true, cancelable: true }));
        t.removeEventListener('blur', onBlur);
    }
    const held = `${key} held=${frames(ctx) - from}f/${Math.round(performance.now() - t0)}ms`;
    if (!ok) {
        pressLog.push(`${held} NOT SHOWN (before: ${before})`);
        const m = mirror(ctx);
        throw new Error(`${what}: not shown while ${key} was held for ${frames(ctx) - from} frames (${PRESS_TIMEOUT_MS} ms; `
            + `romState ${m.romState}, romReady ${m.romReady}, running ${m.running}, menu ${m.menuOpen}, held ${m.held || 'none'}, room ${m.room}, at ${m.x},${m.y}, `
            + `${m.cycles}, ${m.romInputs}, `
            + `views ${document.querySelectorAll('.nes-maze-view').length}, target ${describe(t)} hosts the view ${t.contains(ctx.query(view))}, `
            + `focus ${describe(document.activeElement)}, blurs ${blurs})`);
    }
    const released = frames(ctx);
    const t1 = performance.now();
    const rel = await ctx.waitFor(() => frames(ctx) >= released + RELEASE_FRAMES, PRESS_TIMEOUT_MS);
    pressLog.push(`${held} release=${frames(ctx) - released}f/${Math.round(performance.now() - t1)}ms`);
    if (!rel) {
        throw new Error(`${key} released: the console ran ${frames(ctx) - released} of ${RELEASE_FRAMES} frames in ${PRESS_TIMEOUT_MS} ms`);
    }
}

/**
 * The shortest path (N/E/S/W letters) in a maze payload from (x, y) to the nearest location cell, through floor
 * cells only (no wall, gate or exit on the way; a gate or exit on the target cell is not taken either). null: none.
 */
export function pathToNearestItem(payload, x, y) {
    const { width: w, height: h, tiles } = payload;
    const at = (cx, cy) => cy * w + cx;
    const blocked = new Set([...(payload.obstacles ?? []), ...(payload.exits ?? [])].map((o) => at(o.x, o.y)));
    const items = new Set((payload.items ?? []).filter((i) => !blocked.has(at(i.x, i.y))).map((i) => at(i.x, i.y)));
    const prev = new Map([[at(x, y), null]]);
    let frontier = [[x, y]];
    while (frontier.length) {
        const next = [];
        for (const [cx, cy] of frontier) {
            for (const [d, [dx, dy]] of Object.entries(STEP)) {
                const nx = cx + dx, ny = cy + dy, c = at(nx, ny);
                if (nx < 0 || ny < 0 || nx >= w || ny >= h || prev.has(c) || tiles[c] === 1 || blocked.has(c)) continue;
                prev.set(c, [at(cx, cy), d]);
                if (items.has(c)) {
                    const path = [];
                    for (let k = c; prev.get(k); k = prev.get(k)[0]) path.unshift(prev.get(k)[1]);
                    return path;
                }
                next.push([nx, ny]);
            }
        }
        frontier = next;
    }
    return null;
}

/** Walk the player to the nearest item of its room, one press at a time, each checked on the view's mirror. */
async function walkToItem(ctx) {
    const res = await fetch(ctx.rulesSource());
    const rules = await res.json();
    const m = mirror(ctx);
    const payload = rules.preset_sidecars?.['1']?.[m.room]?.playable_payload;
    if (!payload) throw new Error(`no maze payload for room ${m.room}`);
    const x = Number(m.x), y = Number(m.y);
    const path = pathToNearestItem(payload, x, y);
    if (!path) throw new Error(`no item reachable on foot in ${m.room} from (${x},${y})`);
    focusKeys(ctx);
    try {
        await walkPath(ctx, path, x, y);
    } finally {
        flushPresses('walk');
    }
}

async function walkPath(ctx, path, x, y) {
    for (const d of path) {
        const [dx, dy] = STEP[d];
        const tx = x + dx, ty = y + dy;
        await press(ctx, KEYS[d], () => Number(mirror(ctx).x) === tx && Number(mirror(ctx).y) === ty, `the step to (${tx},${ty})`);
        x = tx; y = ty;
    }
}

export const CHECK_NES_MAZE_VIEW = Object.freeze({
    id: 'nes-maze-view',
    title: 'NES maze view: play a maze world as an NES ROM, and its pause menu',
    summary: 'Switch the Maze panel to its NES view, load procgen_topdown AP_1 (the ROM is built in the browser), walk to an item in the emulator, open and close the pause menu, and find the Build ROM button and the .nes download.',
    status: 'ready',
    doc: null,
    intro: [
        { prose: 'The **Maze panel** can show a maze world as an **NES ROM** running in an emulator, instead of its own canvas. The ROM is built in the browser from the loaded world; its moves, checks and items go through the app as the maze\'s own do. Pressing **Start** (the **Enter** key) opens a **pause menu** that shows every item kind you hold. Press **Do it** one step at a time to see each view.' },
    ],
    sections: [
        {
            id: 'play',
            title: 'The NES view of procgen_topdown AP_1',
            blocks: [
                {
                    step: {
                        id: 'view-nes',
                        text: 'In the Maze panel, open the **Runtime** section (under the maze) and pick **NES** (the same setting as Settings ▸ `moduleSettings.mazeRoom.view`). The view changes at the next world load; until then a line under the panel\'s status says "NES view starts at the next region". **Do it** sets it for this session only; the last step puts it back.',
                        run: (ctx) => ctx.setSetting(VIEW_SETTING, 'nes'),
                        done: async (ctx) => (await ctx.getSetting(VIEW_SETTING, 'js')) === 'nes',
                    },
                },
                {
                    step: {
                        id: 'load',
                        text: `Load **procgen_topdown AP_1**: open the page with \`?game=${GAME}&seed=${SEED}\` (**Do it** loads it for you), then open the **Maze Room** tab. The panel builds the world's NES ROM in the browser and starts it: the emulator's screen replaces the maze canvas, and you stand in the world's first maze room.`,
                        run: (ctx) => ctx.loadPreset(GAME, SEED),
                        actions: [{ activate: MAZE }],
                        done: async (ctx) => ctx.rulesLoadedSinceStep() && await ctx.isPresetLoaded(GAME, SEED)
                            && ctx.isPanelShowing(MAZE) && playing(ctx),
                        doneTimeoutMs: 45000,
                    },
                },
                {
                    step: {
                        id: 'walk',
                        text: 'Click the NES screen, then walk with the **arrow keys** to the nearest item (a coloured square with a letter): stepping onto it checks that location, and the item it holds is sent to you. **Do it** walks the shortest way there.',
                        run: (ctx) => walkToItem(ctx),
                        done: (ctx) => playing(ctx) && Number(mirror(ctx).heldKinds) >= 1,
                        doneTimeoutMs: 20000,
                    },
                },
                {
                    step: {
                        id: 'menu-open',
                        text: 'Press **Enter** (the NES **Start** button): the **pause menu** fills the screen with every item kind you hold, one picture each, in item order, no counts. The arrows do nothing while it is open; items that arrive meanwhile still appear in it.',
                        run: (ctx) => { focusKeys(ctx); return press(ctx, 'Enter', () => mirror(ctx).menuOpen === '1', 'the menu opening').finally(() => flushPresses('menu-open')); },
                        done: (ctx) => mirror(ctx).menuOpen === '1' && Number(mirror(ctx).heldKinds) >= 1,
                        doneTimeoutMs: 10000,
                    },
                },
                {
                    step: {
                        id: 'menu-close',
                        text: 'Press **Enter** again: the menu closes and the room comes back as it was.',
                        run: (ctx) => { focusKeys(ctx); return press(ctx, 'Enter', () => mirror(ctx).menuOpen === '0', 'the menu closing').finally(() => flushPresses('menu-close')); },
                        done: (ctx) => mirror(ctx).menuOpen === '0' && playing(ctx),
                        doneTimeoutMs: 10000,
                    },
                },
                {
                    step: {
                        id: 'download',
                        text: 'Under the screen, in the **NES ROM** section (open unless you folded it): **Build ROM** builds the ROM again from the loaded world (and restarts it), and **Download .nes** saves the ROM file, named after the game and its ROM id, to play in any NES emulator. **Do it** opens the section if it is folded.',
                        run: (ctx) => { if (!ctx.exists(buildButton)) ctx.query(romHeader)?.click(); },
                        done: (ctx) => ctx.exists(buildButton) && ctx.query(download)?.hidden === false
                            && /\.nes$/.test(ctx.query(download)?.getAttribute('download') ?? ''),
                    },
                },
                {
                    step: {
                        id: 'restore',
                        text: 'Put the view setting back (**Do it**). The Maze panel shows its own canvas again from the next world load.',
                        run: (ctx) => ctx.restoreSettings(),
                        done: (ctx) => ctx.settingsRestored(),
                    },
                },
            ],
        },
    ],
    outro: null,
});
