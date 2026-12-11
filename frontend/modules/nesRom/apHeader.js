/**
 * nesRom/apHeader — the 64-byte AP header in PRG ROM (mailbox spec §2), its
 * mailbox array layout (§5), and the host's header scan.
 *
 * The engine's facts (where the mailbox lives, ring size, capabilities) come
 * from a LAYOUT object. S1 has no engine, so `PLACEHOLDER_LAYOUT` carries the
 * spec's own choices (MMC3 PRG-RAM offset 0, 16 ring slots, 60 Hz); S2's
 * `engine.layout.json` replaces it. The counts come from the manifest.
 */
import { crc16CcittFalse } from './hash.js';

export const HEADER_MAGIC = 'APNESMBX';
export const HEADER_SIZE = 64;
export const HEADER_ALIGN = 16;
export const SPEC_MAJOR = 1;
export const SPEC_MINOR = 0;
export const MAILBOX_FIXED_BYTES = 64;
export const RING_SLOT_BYTES = 4;

export const CAP_ROM_RULES = 1 << 0;
export const CAP_HOST_GATES = 1 << 1;
export const CAP_VANILLA_FALLBACK = 1 << 2;
export const CAP_REALTIME = 1 << 3;
export const CAP_BATTERY_MAILBOX = 1 << 4;

/** S1's stand-in for S2's `engine.layout.json` (spec §2, §5, §11 choices). */
export const PLACEHOLDER_LAYOUT = Object.freeze({
    engine: 'placeholder (S1)',
    mailbox_space: 1, // cartridge PRG-RAM
    mailbox_offset: 0x0000,
    ring_slots: 16,
    tick_hz: 60,
    capabilities: CAP_ROM_RULES | CAP_HOST_GATES | CAP_VANILLA_FALLBACK,
});

const bitBytes = (n) => (n + 7) >> 3;

/**
 * The mailbox arrays packed in spec order after the 64-byte fixed block:
 * ring, loc_checked, loc_known, persist, gates. An array whose count is 0 has
 * offset 0 and no bytes (spec §2). Returns offsets, per-array sizes and the total.
 */
export function mailboxLayout(counts, layout = PLACEHOLDER_LAYOUT) {
    const slots = layout.ring_slots;
    if (!Number.isInteger(slots) || slots < 1 || slots > 64 || (slots & (slots - 1)) !== 0) {
        throw new Error(`apHeader: ring_slots ${slots} is not a power of two in 1..64`);
    }
    const arrays = [
        ['ring', slots * RING_SLOT_BYTES],
        ['loc_checked', bitBytes(counts.location_count)],
        ['loc_known', bitBytes(counts.location_count)],
        ['persist', bitBytes(counts.persist_bits)],
        ['gates', bitBytes(counts.gate_count)],
    ];
    let at = MAILBOX_FIXED_BYTES;
    const offsets = {};
    const sizes = { fixed: MAILBOX_FIXED_BYTES };
    for (const [name, size] of arrays) {
        offsets[name] = size > 0 ? at : 0;
        sizes[name] = size;
        at += size;
    }
    return { offsets, sizes, total: at };
}

/** The header's counts from a manifest (tombstones included: they keep their bits). */
export function headerCounts(manifest) {
    return {
        location_count: manifest.locations.length,
        exit_count: manifest.exits.length,
        entrance_count: manifest.entrances.length,
        item_count: manifest.items.length,
        gate_count: manifest.gates.length,
        persist_bits: manifest.persist.length,
    };
}

/** Build the 64 header bytes for a packed world's manifest on a layout (rom_id is read from the manifest, never recomputed). */
export function buildHeader(manifest, layout = PLACEHOLDER_LAYOUT) {
    const h = new Uint8Array(HEADER_SIZE);
    const dv = new DataView(h.buffer);
    for (let i = 0; i < 8; i++) h[i] = HEADER_MAGIC.charCodeAt(i);
    h[0x08] = SPEC_MAJOR;
    h[0x09] = SPEC_MINOR;
    h[0x0A] = HEADER_SIZE;
    h[0x0B] = layout.capabilities & 0xFF;
    if (manifest.rom_id == null) throw new Error('buildHeader: manifest has no rom_id (packWorld sets it from the packed bytes)');
    dv.setUint32(0x0C, Number(manifest.rom_id) >>> 0, true);
    dv.setUint32(0x10, Number(manifest.data_version) >>> 0, true);
    h[0x14] = layout.mailbox_space;
    const counts = headerCounts(manifest);
    const mb = mailboxLayout(counts, layout);
    dv.setUint16(0x16, layout.mailbox_offset, true);
    dv.setUint16(0x18, mb.total, true);
    dv.setUint16(0x1A, counts.location_count, true);
    dv.setUint16(0x1C, counts.exit_count, true);
    dv.setUint16(0x1E, counts.entrance_count, true);
    dv.setUint16(0x20, counts.item_count, true);
    dv.setUint16(0x22, counts.gate_count, true);
    dv.setUint16(0x24, counts.persist_bits, true);
    h[0x26] = layout.ring_slots;
    h[0x27] = layout.tick_hz;
    dv.setUint16(0x28, mb.offsets.ring, true);
    dv.setUint16(0x2A, mb.offsets.loc_checked, true);
    dv.setUint16(0x2C, mb.offsets.loc_known, true);
    dv.setUint16(0x2E, mb.offsets.persist, true);
    dv.setUint16(0x30, mb.offsets.gates, true);
    dv.setUint16(0x32, 0, true); // off_ext: 0 in v1
    dv.setUint16(0x3E, crc16CcittFalse(h, 0, 0x3E), true);
    return h;
}

/** Parse 64 header bytes (CRC already checked by the scanner). */
export function parseHeader(h) {
    const dv = new DataView(h.buffer, h.byteOffset, HEADER_SIZE);
    return {
        spec_major: h[0x08], spec_minor: h[0x09], header_size: h[0x0A], capabilities: h[0x0B],
        rom_id: dv.getUint32(0x0C, true), data_version: dv.getUint32(0x10, true),
        mailbox_space: h[0x14], mailbox_offset: dv.getUint16(0x16, true), mailbox_size: dv.getUint16(0x18, true),
        location_count: dv.getUint16(0x1A, true), exit_count: dv.getUint16(0x1C, true),
        entrance_count: dv.getUint16(0x1E, true), item_count: dv.getUint16(0x20, true),
        gate_count: dv.getUint16(0x22, true), persist_bits: dv.getUint16(0x24, true),
        ring_slots: h[0x26], tick_hz: h[0x27],
        off_ring: dv.getUint16(0x28, true), off_loc_checked: dv.getUint16(0x2A, true),
        off_loc_known: dv.getUint16(0x2C, true), off_persist: dv.getUint16(0x2E, true),
        off_gates: dv.getUint16(0x30, true), off_ext: dv.getUint16(0x32, true),
        header_crc: dv.getUint16(0x3E, true),
    };
}

/**
 * THE HOST'S SCAN (spec §2): every 16-byte-aligned offset of the PRG data where
 * the 8-byte magic sits and the CRC at 0x3E holds. Exactly one is required; 0
 * or more than one is refused. A magic with a bad CRC is not a header (and is
 * reported in the refusal). A spec_major other than 1 is refused.
 * @returns {{ offset, header }}
 */
export function scanHeader(prg) {
    const valid = [];
    const badCrc = [];
    for (let o = 0; o + HEADER_SIZE <= prg.length; o += HEADER_ALIGN) {
        let match = true;
        for (let i = 0; i < 8; i++) if (prg[o + i] !== HEADER_MAGIC.charCodeAt(i)) { match = false; break; }
        if (!match) continue;
        const stored = prg[o + 0x3E] | (prg[o + 0x3F] << 8);
        if (crc16CcittFalse(prg, o, o + 0x3E) === stored) valid.push(o); else badCrc.push(o);
    }
    const hex = (o) => `0x${o.toString(16)}`;
    if (valid.length === 0) {
        throw new Error(`scanHeader: no valid ${HEADER_MAGIC} header`
            + (badCrc.length ? ` (magic with a bad CRC at ${badCrc.map(hex).join(', ')})` : ''));
    }
    if (valid.length > 1) throw new Error(`scanHeader: ${valid.length} valid headers (at ${valid.map(hex).join(', ')}); exactly one is allowed`);
    const header = parseHeader(prg.subarray(valid[0], valid[0] + HEADER_SIZE));
    if (header.spec_major !== SPEC_MAJOR) throw new Error(`scanHeader: spec_major ${header.spec_major} is not ${SPEC_MAJOR}`);
    return { offset: valid[0], header };
}
