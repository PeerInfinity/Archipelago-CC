import { describe, expect, it } from 'vitest';
import { canonicalJson, crc16CcittFalse, crc32, sha1, toHex, utf8 } from './hash.js';

describe('nesRom hash', () => {
    it('CRC-32 has the standard check value', () => {
        expect(crc32('123456789')).toBe(0xCBF43926);
        expect(crc32('')).toBe(0);
    });
    it('CRC-16/CCITT-FALSE has the standard check value', () => {
        expect(crc16CcittFalse(utf8('123456789'))).toBe(0x29B1);
        expect(crc16CcittFalse(new Uint8Array(0))).toBe(0xFFFF);
    });
    it('SHA-1 matches the FIPS 180 vectors', () => {
        expect(toHex(sha1('abc'))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
        expect(toHex(sha1(''))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
        expect(toHex(sha1('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))
            .toBe('84983e441c3bd26ebaae4aa1f95129e5e54670f1');
        expect(toHex(sha1('a'.repeat(1000)))).toBe('291e9a6c66994949b57ba5e650361e98fc36b1ba');
    });
    it('canonical JSON sorts keys at every depth and has no whitespace', () => {
        expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }], u: undefined })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
    });
});
