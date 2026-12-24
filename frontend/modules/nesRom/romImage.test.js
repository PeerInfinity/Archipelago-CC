/**
 * nes-maze-rom S3a acceptance 3: the ROM image builder. For procgen_maze AP_1, AP_3 and
 * procgen_topdown AP_1: the header scan finds exactly one valid header, at the layout's
 * slot, whose rom_id is packWorld's; building twice is byte-identical; the same world
 * given as an in-memory object (no preset path) gives the same bytes; the image differs
 * from the engine only inside the two slots. ⛔ No literal value computed from preset
 * bytes is pinned here (rom_id, sha, size): properties only. engine.nes's own sha256 is
 * checked against the release's release.json (the engine's identity, not a preset's).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildRomImage, checkEngineImage, checkEngineLayout, headerLayoutOf, KNOWN_ENGINE_LAYOUTS, prgOf,
} from './romImage.js';
import { packWorld } from './packWorld.js';
import { scanHeader } from './apHeader.js';
import { romIdFor, hex32 } from './manifest.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

// the submodule's release, or a local engine build (`NES_ENGINE_DIR`, engineRelease.mjs) before its gitlink moves
const ENGINE = process.env.NES_ENGINE_DIR ? `${process.env.NES_ENGINE_DIR}/` : fileURLToPath(new URL('./engine/', import.meta.url));
const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const engine = new Uint8Array(readFileSync(`${ENGINE}engine.nes`));
const layoutText = readFileSync(`${ENGINE}engine.layout.json`, 'utf8');
const layout = JSON.parse(layoutText);
const release = JSON.parse(readFileSync(`${ENGINE}release.json`, 'utf8'));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];
const n = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

describe('the engine release (nesRom/engine submodule)', () => {
    it('engine.nes and engine.layout.json are the files release.json names; the layout is a known one', () => {
        expect(sha256(engine)).toBe(release.files['engine.nes'].sha256);
        expect(engine.length).toBe(release.files['engine.nes'].size);
        expect(sha256(Buffer.from(layoutText))).toBe(release.files['engine.layout.json'].sha256);
        expect(layout.image.sha256).toBe(release.files['engine.nes'].sha256);
        expect(release.source.repo).toBe('PeerInfinity/ap-nes-maze-engine');
        expect(release.source.commit).toMatch(/^[0-9a-f]{40}$/);
        expect(() => checkEngineLayout(layout)).not.toThrow();
        expect(() => checkEngineImage(engine, layout)).not.toThrow();
        // the bare engine has no header (the slot is empty)
        expect(() => scanHeader(prgOf(engine, layout))).toThrow();
    });
});

describe('buildRomImage (acceptance 3)', () => {
    for (const p of WORLDS) {
        it(`${p}: one valid header at the slot, rom_id = packWorld's, deterministic, in-memory = preset`, () => {
            const rules = load(p);
            const a = buildRomImage({ engine, layout, rules, art: nesArtSourcesSync(rules) });
            // exactly one valid header (scanHeader throws on 0 or >1), at the layout's slot
            const scan = scanHeader(prgOf(a.bytes, layout));
            expect(scan.offset).toBe(n(layout.header_slot.prg_offset));
            // its rom_id is packWorld's (packed separately), and SHA-1(game ‖ 0 ‖ data)[0..4]
            const packed = packArt(load(p));
            expect(hex32(scan.header.rom_id)).toBe(packed.manifest.rom_id);
            expect(scan.header.rom_id).toBe(romIdFor(packed.manifest.game, packed.bytes));
            // the data slot holds exactly the packed bytes; the rest of the slot stays zero
            const ds = layout.image.data_slot_file_offset;
            expect(a.bytes.subarray(ds, ds + packed.bytes.length)).toEqual(packed.bytes);
            expect(a.bytes.subarray(ds + packed.bytes.length, ds + n(layout.data_slot.max_size)).every((b) => b === 0)).toBe(true);
            // byte-identical rebuild
            expect(sha256(buildRomImage({ engine, layout, rules: load(p), art: nesArtSourcesSync(load(p)) }).bytes)).toBe(sha256(a.bytes));
            // the same world as an in-memory object: a structured clone, built without a path
            const inMemory = structuredClone(rules);
            expect(sha256(buildRomImage({ engine: Uint8Array.from(engine), layout: structuredClone(layout), rules: inMemory, art: nesArtSourcesSync(inMemory) }).bytes))
                .toBe(sha256(a.bytes));
            // outside the two slots the image is the engine, byte for byte
            const hs = layout.image.header_slot_file_offset;
            const inSlot = (i) => (i >= ds && i < ds + n(layout.data_slot.max_size)) || (i >= hs && i < hs + n(layout.header_slot.size));
            let outside = 0;
            for (let i = 0; i < engine.length; i++) if (!inSlot(i) && a.bytes[i] !== engine[i]) outside++;
            expect(outside).toBe(0);
            expect(a.bytes.length).toBe(engine.length);
            // the header carries the layout's mailbox placement and capabilities
            const hl = headerLayoutOf(layout);
            expect(scan.header.mailbox_space).toBe(hl.mailbox_space);
            expect(scan.header.mailbox_offset).toBe(hl.mailbox_offset);
            expect(scan.header.capabilities).toBe(hl.capabilities);
        });
    }

    it('different worlds give different images and rom_ids', () => {
        const ids = WORLDS.map((p) => buildRomImage({ engine, layout, rules: load(p), art: nesArtSourcesSync(load(p)) }).manifest.rom_id);
        expect(new Set(ids).size).toBe(WORLDS.length);
    });
});

describe('refusals', () => {
    const rules = load('procgen_maze/AP_1');
    const withLayout = (patch) => { const l = structuredClone(layout); patch(l); return l; };
    it('a layout this converter does not know is refused by name', () => {
        expect(() => checkEngineLayout(withLayout((l) => { l.spec = '2.0'; }))).toThrow(/unknown spec "2.0"/);
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version += 1; }))).toThrow(new RegExp(`unknown data_format_version ${layout.data_format_version + 1}`));
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version = 1; }))).toThrow(/unknown data_format_version 1/); // S3b's format
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.2.0'; }))).toThrow(/unknown engine_version "0.2.0"/); // S3b's engine
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.3.0'; }))).toThrow(/unknown engine_version "0.3.0"/); // S3c's engine (no HUD)
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.4.0'; }))).toThrow(/unknown engine_version "0.4.0"/); // S3d's engine (a burst overruns the frame)
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.5.0'; }))).toThrow(/unknown engine_version "0.5.0"/); // S4b's engine (the hud strip, no pause menu)
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.6.0'; }))).toThrow(/unknown engine_version "0.6.0"/); // S6's engine (format 2, no item actions)
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version = 2; }))).toThrow(/unknown data_format_version 2/); // S6's format
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.7.0'; }))).toThrow(/unknown engine_version "0.7.0"/); // S7's engine (format 3, no blocks)
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version = 3; }))).toThrow(/unknown data_format_version 3/); // S7's format
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.8.0'; }))).toThrow(/unknown engine_version "0.8.0"/); // S8's engine (format 4, no shared worlds)
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version = 4; }))).toThrow(/unknown data_format_version 4/); // S8's format
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.9.0'; }))).toThrow(/unknown engine_version "0.9.0"/); // S9's engine (format 5, one screen)
        expect(() => checkEngineLayout(withLayout((l) => { l.data_format_version = 5; }))).toThrow(/unknown data_format_version 5/); // S9's format
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '0.15.0'; }))).toThrow(/unknown engine_version "0.15.0"/); // S20's engine (starting items ignored)
        expect(() => checkEngineLayout(withLayout((l) => { delete l.menu; }))).toThrow(/no menu/); // the pause menu's grid (S6) is read from the layout
        expect(() => checkEngineLayout(withLayout((l) => { l.engine_version = '9.9.9'; }))).toThrow(/unknown engine_version "9.9.9"/);
        expect(() => checkEngineLayout(withLayout((l) => { l.engine = 'other'; }))).toThrow(/engine "other"/);
        expect(() => checkEngineLayout(withLayout((l) => { l.board.mapper = 0; }))).toThrow(/mapper 0/);
        expect(() => checkEngineLayout(withLayout((l) => { delete l.image; }))).toThrow(/no image/);
        expect(() => buildRomImage({ engine, layout: withLayout((l) => { l.spec = '1.1'; }), rules, art: nesArtSourcesSync(rules) })).toThrow(/unknown spec/);
        expect(KNOWN_ENGINE_LAYOUTS.engine_version).toContain(layout.engine_version);
    });
    it('an engine image that is not the layout\'s, or has a filled slot, is refused', () => {
        const other = Uint8Array.from(engine); other[layout.image.file_size - 1] ^= 1;
        expect(() => buildRomImage({ engine: other, layout, rules, art: nesArtSourcesSync(rules) })).toThrow(/sha256/);
        expect(() => buildRomImage({ engine: engine.subarray(0, 100), layout, rules, art: nesArtSourcesSync(rules) })).toThrow(/100 bytes/);
        const built = buildRomImage({ engine, layout, rules, art: nesArtSourcesSync(rules) }).bytes;
        const filled = withLayout((l) => { l.image.sha256 = sha256(built); });
        expect(() => checkEngineImage(built, filled)).toThrow(/data slot not empty/);
    });
    it('a world larger than all the data banks together is refused, in the words a player reads', () => {
        expect(() => buildRomImage({ engine, layout: withLayout((l) => { l.data_slot.max_size = '0x0010'; }), rules, art: nesArtSourcesSync(rules) }))
            .toThrow(/^this world is too big for an NES ROM: it takes \d+ bytes \(at most 16\)$/);
    });
});
