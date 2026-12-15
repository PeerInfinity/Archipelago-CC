/**
 * nesEmulator: the ONE module that knows the NES emulator (jsnes 3.1.0, Apache-2.0).
 *
 * Everything else (the ROM differential, the AP host, a later panel) talks to an
 * emulator through this small interface, so swapping emulators is one file:
 *
 *   const emu = createNesEmulator(romBytes);
 *   emu.frame();                       // run one video frame (60 Hz clock)
 *   emu.readMem(space, offset)         // space 0 = console RAM (2 KiB), 1 = cartridge PRG-RAM
 *   emu.writeMem(space, offset, byte)  // (the mailbox spec's `mailbox_space` numbering, §2/§11)
 *   emu.setButtons(['UP', 'A'])        // the held buttons of pad 1 (a set; all others released)
 *   emu.saveState() / emu.loadState(s) // a JSON-safe snapshot of the whole machine
 *   emu.frames                         // frames run since load (restored by loadState)
 *
 * The host never goes through the cartridge's bank registers (spec §11): (space, offset)
 * maps straight to the emulator's backing arrays. In jsnes the console RAM is
 * `cpu.mem[0x0000..0x07FF]` and the cartridge RAM chip's bank 0 is `cpu.mem[0x6000..0x7FFF]`
 * (MMC3's $6000 window; jsnes keeps it in the CPU array, as S2 measured).
 *
 * Pure: no DOM, no audio, no timers. Video frames are not kept (the NES Maze panel passes
 * `onFrame` to draw them). Runs in node, vitest and a page.
 *
 * WHERE jsnes COMES FROM (S5, ⚖ the maintainer 2026-12-13 53308e3a Q1, "Vendor it in frontend/libs"):
 *   - node / vitest: the npm package `jsnes` (pinned 3.1.0 in package.json), loaded with a dynamic
 *     `import('jsnes')` (its ESM `src/`, exactly as before S5);
 *   - a page (the dev ES-module boot AND the bundled boot): the vendored build
 *     `frontend/libs/jsnes/jsnes.min.js` (byte-equal to the npm package's `dist/jsnes.min.js`,
 *     pinned by jsnesVendored.test.js), a UMD script injected once with a `<script>` tag and read
 *     off `window.jsnes`, the way `presets/loadJSZipBrowser.js` loads the vendored JSZip. The bundle
 *     marks `jsnes` external (scripts/build/bundle-frontend.js), so the node branch's import stays
 *     an unexecuted string there and nothing from node_modules is bundled.
 * There is no static import: a static `import 'jsnes'` cannot resolve in a page (a bare specifier),
 * and it would load 150 KB at boot for a panel most sessions never open. So the library is loaded
 * ONCE, asynchronously, with `loadJsnes()`, before the first `createNesEmulator` (which stays
 * synchronous). Node callers (the ROM differential, the tests) await it at their module top.
 */

/** Where a page reaches the vendored jsnes (relative to the app's index.html, as JSZip's). */
export const JSNES_SCRIPT = 'libs/jsnes/jsnes.min.js';
let jsnesLib = null;
let jsnesPending = null;
const isNode = () => typeof process !== 'undefined' && !!process.versions?.node;

/** Load jsnes once (node: the npm package; a page: the vendored script). Resolves to the library. */
export function loadJsnes({ src = JSNES_SCRIPT, doc = globalThis.document, scope = globalThis } = {}) {
    if (jsnesLib) return Promise.resolve(jsnesLib);
    if (jsnesPending) return jsnesPending;
    jsnesPending = (isNode() ? import('jsnes') : new Promise((resolve, reject) => {
        if (scope.jsnes?.NES) { resolve(scope.jsnes); return; }
        if (!doc?.createElement) { reject(new Error('nesEmulator: no document to load jsnes into')); return; }
        const script = doc.createElement('script');
        script.src = src;
        script.onload = () => (scope.jsnes?.NES ? resolve(scope.jsnes)
            : reject(new Error(`nesEmulator: ${src} loaded but defined no jsnes`)));
        script.onerror = () => reject(new Error(`nesEmulator: could not load ${src}`));
        doc.head.appendChild(script);
    })).then((lib) => {
        if (!lib?.NES || !lib?.Controller) throw new Error('nesEmulator: the loaded jsnes has no NES/Controller');
        jsnesLib = lib;
        return lib;
    }, (err) => { jsnesPending = null; throw err; }); // a failed load does not poison the page: the next call retries
    return jsnesPending;
}

/** The loaded jsnes, or a refusal naming the missing step. */
function lib() {
    if (!jsnesLib) throw new Error('nesEmulator: jsnes is not loaded: await loadJsnes() first');
    return jsnesLib;
}

export const SPACE_CONSOLE_RAM = 0;
export const SPACE_PRG_RAM = 1;
const SPACES = {
    [SPACE_CONSOLE_RAM]: { base: 0x0000, size: 0x0800 },
    [SPACE_PRG_RAM]: { base: 0x6000, size: 0x2000 },
};
/** jsnes's button numbers (its `Controller.BUTTON_*`, fixed by the NES pad's read order). */
export const BUTTONS = Object.freeze({
    A: 0, B: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7,
});
export const EMULATOR_NAME = 'jsnes';

function where(space, offset) {
    const s = SPACES[space];
    if (!s) throw new Error(`nesEmulator: unknown memory space ${space} (0 = console RAM, 1 = PRG-RAM)`);
    if (!Number.isInteger(offset) || offset < 0 || offset >= s.size) {
        throw new Error(`nesEmulator: offset ${offset} outside space ${space} (size 0x${s.size.toString(16)})`);
    }
    return s.base + offset;
}

/**
 * @param {Uint8Array|ArrayLike<number>} romBytes an iNES / NES 2.0 image
 * @param {{ onFrame?: (frameBuffer: Uint32Array|number[]) => void, clipToTvSize?: boolean }} [opts]
 * `clipToTvSize` (jsnes's own option, default true): blank the outer 8 px of each side and the top and bottom 8 lines of
 * the frame buffer, as most TVs hide them (the app keeps the default, ⚖ the maintainer 2026-12-13 2dd4e10a). false = the
 * frame buffer is the whole 256×240 the PPU drew (nes-maze-rom S6: romMenu.test.js checks every block of the screen).
 */
export function createNesEmulator(romBytes, opts = {}) {
    if (!romBytes || romBytes.length < 16) throw new Error('nesEmulator: no ROM bytes');
    const { NES } = lib();
    const nes = new NES({ onFrame: opts.onFrame || (() => {}), onAudioSample: null, emulateSound: false });
    nes.loadROM(romBytes instanceof Uint8Array ? romBytes : Uint8Array.from(romBytes));
    if (opts.clipToTvSize !== undefined) nes.ppu.clipToTvSize = !!opts.clipToTvSize;
    let held = new Set();
    let frames = 0;
    const api = {
        get frames() { return frames; },
        frame() { nes.frame(); frames += 1; },
        readMem(space, offset) { return nes.cpu.mem[where(space, offset)]; },
        writeMem(space, offset, value) {
            if (!Number.isInteger(value) || value < 0 || value > 0xFF) throw new Error(`nesEmulator: byte ${value} out of range`);
            nes.cpu.mem[where(space, offset)] = value;
        },
        /** The held buttons of pad 1: every name listed is pressed, every other button released. */
        setButtons(names) {
            const next = new Set(names);
            for (const n of next) if (!(n in BUTTONS)) throw new Error(`nesEmulator: unknown button ${n}`);
            for (const n of held) if (!next.has(n)) nes.buttonUp(1, BUTTONS[n]);
            for (const n of next) if (!held.has(n)) nes.buttonDown(1, BUTTONS[n]);
            held = next;
        },
        saveState() { return { emulator: EMULATOR_NAME, frames, held: [...held], machine: nes.toJSON() }; },
        loadState(state) {
            if (!state || state.emulator !== EMULATOR_NAME) throw new Error(`nesEmulator: not a ${EMULATOR_NAME} state`);
            nes.fromJSON(state.machine);
            frames = state.frames;
            held = new Set(state.held);
        },
    };
    return api;
}
