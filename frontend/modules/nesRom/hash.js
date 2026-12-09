/**
 * nesRom/hash — the three checksums the NES ROM mailbox spec names, and the
 * canonical JSON they are taken over. Pure, synchronous and browser-safe (no
 * `crypto`, no Buffer), so the converter runs the same in node, vitest and a page.
 *
 *   crc32(bytes)          CRC-32 (IEEE 802.3, reflected, poly 0xEDB88320): `data_version`, spec §3.
 *   crc16CcittFalse(b)    CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, no xorout): `header_crc`, spec §2.
 *   sha1(bytes)           SHA-1, 20 bytes: `rom_id` = its first 4 bytes over game name ‖ 0x00 ‖ packed data (manifest.js `romIdFor`), spec §2.
 *   canonicalJson(value)  keys sorted at every depth, no whitespace (spec §3).
 */

const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();

/** UTF-8 bytes of a string (TextEncoder exists in node ≥ 11 and every browser). */
export function utf8(text) {
    return new TextEncoder().encode(String(text));
}

/** CRC-32 of `bytes` (Uint8Array or a string, read as UTF-8), as an unsigned 32-bit integer. */
export function crc32(bytes) {
    const b = typeof bytes === 'string' ? utf8(bytes) : bytes;
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC32_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

/** CRC-16/CCITT-FALSE of `bytes[start, end)`. Check value over "123456789" is 0x29B1. */
export function crc16CcittFalse(bytes, start = 0, end = bytes.length) {
    let c = 0xFFFF;
    for (let i = start; i < end; i++) {
        c ^= bytes[i] << 8;
        for (let k = 0; k < 8; k++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return c;
}

/** SHA-1 of `bytes` (Uint8Array or a string, read as UTF-8), as 20 bytes. */
export function sha1(bytes) {
    const msg = typeof bytes === 'string' ? utf8(bytes) : bytes;
    const bitLen = msg.length * 8;
    const padded = new Uint8Array(((msg.length + 9 + 63) >> 6) << 6);
    padded.set(msg);
    padded[msg.length] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(padded.length - 4, bitLen >>> 0);
    let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
    const w = new Uint32Array(80);
    for (let off = 0; off < padded.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
        for (let i = 16; i < 80; i++) {
            const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
            w[i] = (x << 1) | (x >>> 31);
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4;
        for (let i = 0; i < 80; i++) {
            let f, k;
            if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; }
            else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
            else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
            else { f = b ^ c ^ d; k = 0xCA62C1D6; }
            const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
            e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
        }
        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    const out = new Uint8Array(20);
    const ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4].forEach((h, i) => ov.setUint32(i * 4, h));
    return out;
}

/** Lower-case hex of bytes. */
export function toHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `value` with every object's keys sorted, recursively (arrays keep their order). */
function sortKeys(value) {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === 'object') {
        const out = {};
        for (const k of Object.keys(value).sort()) {
            if (value[k] !== undefined) out[k] = sortKeys(value[k]);
        }
        return out;
    }
    return value;
}

/** Canonical JSON: keys sorted at every depth, no whitespace. */
export function canonicalJson(value) {
    return JSON.stringify(sortKeys(value));
}
