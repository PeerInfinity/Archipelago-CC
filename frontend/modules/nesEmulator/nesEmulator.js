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
 * Pure: no DOM, no audio, no timers. Video frames are not kept (a later panel passes
 * `onFrame` to draw them). Runs in node and vitest.
 */
import { NES, Controller } from 'jsnes';

export const SPACE_CONSOLE_RAM = 0;
export const SPACE_PRG_RAM = 1;
const SPACES = {
    [SPACE_CONSOLE_RAM]: { base: 0x0000, size: 0x0800 },
    [SPACE_PRG_RAM]: { base: 0x6000, size: 0x2000 },
};
export const BUTTONS = Object.freeze({
    A: Controller.BUTTON_A, B: Controller.BUTTON_B, SELECT: Controller.BUTTON_SELECT, START: Controller.BUTTON_START,
    UP: Controller.BUTTON_UP, DOWN: Controller.BUTTON_DOWN, LEFT: Controller.BUTTON_LEFT, RIGHT: Controller.BUTTON_RIGHT,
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
 * @param {{ onFrame?: (frameBuffer: Uint32Array|number[]) => void }} [opts]
 */
export function createNesEmulator(romBytes, opts = {}) {
    if (!romBytes || romBytes.length < 16) throw new Error('nesEmulator: no ROM bytes');
    const nes = new NES({ onFrame: opts.onFrame || (() => {}), onAudioSample: null, emulateSound: false });
    nes.loadROM(romBytes instanceof Uint8Array ? romBytes : Uint8Array.from(romBytes));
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
