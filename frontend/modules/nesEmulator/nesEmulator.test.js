/**
 * The emulator adapter (nes-maze-rom S3a): (space, offset) memory access, the held-button
 * set, frames, and a save/load round trip that replays deterministically. The ROM is a real
 * one: the engine release (the nesRom/engine submodule) with procgen_maze/AP_1 written in.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUTTONS, createNesEmulator, loadJsnes, SPACE_CONSOLE_RAM, SPACE_PRG_RAM } from './nesEmulator.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

// jsnes is loaded once, asynchronously (nesEmulator.js: no static import, so a page can use the vendored copy).
await loadJsnes();

const ENGINE = fileURLToPath(new URL('../nesRom/engine/', import.meta.url));
const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const engine = new Uint8Array(readFileSync(`${ENGINE}engine.nes`));
const layout = JSON.parse(readFileSync(`${ENGINE}engine.layout.json`, 'utf8'));
const rules = JSON.parse(readFileSync(`${PRESETS}procgen_maze/AP_1/AP_1_rules.json`, 'utf8'));
const { bytes: ROM } = buildRomImage({ engine, layout, rules, art: nesArtSourcesSync(rules) });
const n = (v) => parseInt(v, 16);
const MB = n(layout.mailbox.offset);
const F = Object.fromEntries(Object.entries(layout.mailbox.fixed).map(([k, v]) => [k, n(v)]));
const D = Object.fromEntries(Object.entries(layout.debug_mirror.fields).map(([k, v]) => [k, n(v)]));
const DBG = n(layout.debug_mirror.offset);

/** Boot to PLAYING at the start entrance (the spec §6.1 host side, then ARRIVE). */
function bootToPlaying(emu) {
    const mb = (o) => emu.readMem(SPACE_PRG_RAM, MB + o);
    for (let i = 0; i < 30 && mb(F.rom_state) !== layout.rom_states.BOOT_WAIT; i++) emu.frame();
    expect(mb(F.rom_state)).toBe(layout.rom_states.BOOT_WAIT);
    emu.writeMem(SPACE_PRG_RAM, MB + F.host_ack, mb(F.boot_nonce));
    for (let i = 0; i < 5 && mb(F.rom_state) !== layout.rom_states.AWAIT_ARRIVAL; i++) emu.frame();
    const start = new DataView(ROM.buffer).getUint16(layout.image.data_slot_file_offset + 18, true);
    emu.writeMem(SPACE_PRG_RAM, MB + F.cmd_arg, start & 0xFF);
    emu.writeMem(SPACE_PRG_RAM, MB + F.cmd_arg + 1, start >> 8);
    emu.writeMem(SPACE_PRG_RAM, MB + F.cmd, 1);
    emu.writeMem(SPACE_PRG_RAM, MB + F.cmd_seq, 1);
    for (let i = 0; i < 10 && mb(F.cmd_ack) !== 1; i++) emu.frame();
    emu.frame(); // one quiet frame: the engine finishes the ARRIVE before it reads the pad
    expect(mb(F.rom_state)).toBe(layout.rom_states.PLAYING);
}
const inputs = (emu) => emu.readMem(SPACE_PRG_RAM, DBG + D.inputs) | (emu.readMem(SPACE_PRG_RAM, DBG + D.inputs + 1) << 8);
const press = (emu, b) => { emu.setButtons([b]); emu.frame(); emu.setButtons([]); emu.frame(); emu.frame(); };

describe('nesEmulator adapter', () => {
    it('maps the spec memory spaces: PRG-RAM holds the mailbox magic, console RAM is writable', () => {
        const emu = createNesEmulator(ROM);
        for (let i = 0; i < 12; i++) emu.frame();
        expect(emu.frames).toBe(12);
        const magic = [0, 1, 2, 3].map((i) => String.fromCharCode(emu.readMem(SPACE_PRG_RAM, MB + i))).join('');
        expect(magic).toBe('APMB');
        emu.writeMem(SPACE_CONSOLE_RAM, 0x7FF, 0xA5);
        expect(emu.readMem(SPACE_CONSOLE_RAM, 0x7FF)).toBe(0xA5);
        emu.writeMem(SPACE_PRG_RAM, 0x1FFF, 0x3C);
        expect(emu.readMem(SPACE_PRG_RAM, 0x1FFF)).toBe(0x3C);
    });

    it('refuses an unknown space, an offset outside the space, a non-byte and an unknown button', () => {
        const emu = createNesEmulator(ROM);
        expect(() => emu.readMem(2, 0)).toThrow(/unknown memory space 2/);
        expect(() => emu.readMem(SPACE_CONSOLE_RAM, 0x800)).toThrow(/outside space 0/);
        expect(() => emu.readMem(SPACE_PRG_RAM, 0x2000)).toThrow(/outside space 1/);
        expect(() => emu.writeMem(SPACE_PRG_RAM, 0, 256)).toThrow(/out of range/);
        expect(() => emu.setButtons(['TURBO'])).toThrow(/unknown button TURBO/);
        expect(() => createNesEmulator(new Uint8Array(4))).toThrow(/no ROM bytes/);
        expect(Object.keys(BUTTONS).sort()).toEqual(['A', 'B', 'DOWN', 'LEFT', 'RIGHT', 'SELECT', 'START', 'UP']);
    });

    it('setButtons reaches the game: each press is one input in the engine', () => {
        const emu = createNesEmulator(ROM);
        bootToPlaying(emu);
        const before = inputs(emu);
        press(emu, 'A');
        press(emu, 'UP');
        expect(inputs(emu)).toBe(before + 2);
        // holding a button is one press, not one per frame
        emu.setButtons(['LEFT']);
        for (let i = 0; i < 10; i++) emu.frame();
        emu.setButtons([]); emu.frame(); emu.frame();
        expect(inputs(emu)).toBe(before + 3);
    });

    it('saveState/loadState: a restored machine replays the same frames to the same memory', () => {
        const emu = createNesEmulator(ROM);
        bootToPlaying(emu);
        const snap = JSON.parse(JSON.stringify(emu.saveState())); // JSON-safe
        const run = () => {
            for (const b of ['RIGHT', 'DOWN', 'A', 'LEFT', 'UP']) press(emu, b);
            return [...Array(0x200)].map((_, i) => emu.readMem(SPACE_PRG_RAM, DBG + i));
        };
        const first = run();
        const framesAfter = emu.frames;
        emu.writeMem(SPACE_PRG_RAM, DBG, 0xEE);
        emu.loadState(snap);
        expect(emu.frames).toBe(snap.frames);
        expect(run()).toEqual(first);
        expect(emu.frames).toBe(framesAfter);
        expect(() => emu.loadState({ emulator: 'other' })).toThrow(/not a jsnes state/);
    });
});
