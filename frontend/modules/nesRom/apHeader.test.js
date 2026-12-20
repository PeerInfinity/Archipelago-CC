/** Acceptance 5 (S1 brief): build → scan finds exactly one valid header; a corrupt byte or a second header is refused. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildHeader, HEADER_SIZE, mailboxLayout, headerCounts, parseHeader, PLACEHOLDER_LAYOUT, scanHeader,
} from './apHeader.js';
import { crc16CcittFalse } from './hash.js';
import { packWorld } from './packWorld.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const { manifest } = packArt(load('procgen_maze/AP_3'));

/** A 32 KB PRG image of filler with the header at `at` (MMC3's fixed bank sits at the end). */
function prgWith(header, ...ats) {
    const prg = new Uint8Array(0x8000);
    for (let i = 0; i < prg.length; i++) prg[i] = (i * 37 + 11) & 0xFF;
    for (const at of ats) prg.set(header, at);
    return prg;
}

describe('apHeader (acceptance 5)', () => {
    const header = buildHeader(manifest);

    it('builds 64 bytes whose fields are the manifest and the placeholder layout, with a valid CRC', () => {
        expect(header.length).toBe(HEADER_SIZE);
        const h = parseHeader(header);
        expect(String.fromCharCode(...header.subarray(0, 8))).toBe('APNESMBX');
        expect([h.spec_major, h.spec_minor, h.header_size]).toEqual([1, 0, 64]);
        expect(h.rom_id).toBe(Number(manifest.rom_id));
        expect(h.data_version).toBe(Number(manifest.data_version));
        expect([h.location_count, h.exit_count, h.entrance_count, h.item_count, h.gate_count, h.persist_bits])
            .toEqual([...['locations', 'exits', 'entrances', 'items', 'gates'].map((t) => manifest[t].length), 0]);
        expect([h.mailbox_space, h.mailbox_offset, h.ring_slots, h.tick_hz]).toEqual([1, 0, 16, 60]);
        expect(h.capabilities).toBe(PLACEHOLDER_LAYOUT.capabilities);
        expect(h.header_crc).toBe(crc16CcittFalse(header, 0, 0x3E));
        // spec §5 order: ring, loc_checked, loc_known, persist (absent), gates
        expect([h.off_ring, h.off_loc_checked, h.off_loc_known, h.off_persist, h.off_gates]).toEqual([0x40, 0x80, 0x83, 0, 0x86]);
        expect(h.mailbox_size).toBe(64 + 64 + 3 + 3 + 0 + 1);
        expect(mailboxLayout(headerCounts(manifest)).total).toBe(h.mailbox_size);
    });

    it('the scan finds exactly one header at its 16-byte-aligned offset', () => {
        const { offset, header: h } = scanHeader(prgWith(header, 0x7F00));
        expect(offset).toBe(0x7F00);
        expect(h.data_version).toBe(Number(manifest.data_version));
    });

    it('a header off the 16-byte grid is not found', () => {
        expect(() => scanHeader(prgWith(header, 0x7F08))).toThrow(/no valid APNESMBX header/);
    });

    it('any corrupted byte of the header is refused', () => {
        for (let i = 0; i < HEADER_SIZE; i++) {
            const prg = prgWith(header, 0x4000);
            prg[0x4000 + i] ^= 0x01;
            expect(() => scanHeader(prg), `byte ${i}`).toThrow(/no valid APNESMBX header/);
        }
    });

    it('two valid headers are refused', () => {
        expect(() => scanHeader(prgWith(header, 0x1000, 0x7F00))).toThrow(/2 valid headers/);
    });

    it('a valid header of another spec major is refused', () => {
        const other = header.slice();
        other[0x08] = 2;
        other.set([crc16CcittFalse(other, 0, 0x3E) & 0xFF, crc16CcittFalse(other, 0, 0x3E) >> 8], 0x3E);
        expect(() => scanHeader(prgWith(other, 0x7F00))).toThrow(/spec_major 2/);
    });

    it('ring_slots must be a power of two in 1..64', () => {
        expect(() => mailboxLayout(headerCounts(manifest), { ...PLACEHOLDER_LAYOUT, ring_slots: 12 })).toThrow(/power of two/);
    });
});
