import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { canonicalJson, crc16CcittFalse, crc32, sha1, sha256, toHex, utf8 } from './hash.js';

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
    it('SHA-256 matches the FIPS 180 vectors and node:crypto across block boundaries', () => {
        expect(toHex(sha256('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
        expect(toHex(sha256(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
        expect(toHex(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))
            .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
        for (const n of [55, 56, 63, 64, 65, 1000, 40976]) {
            const b = Uint8Array.from({ length: n }, (_, i) => (i * 131 + 7) & 0xFF);
            expect(toHex(sha256(b))).toBe(createHash('sha256').update(b).digest('hex'));
        }
    });
    it('canonical JSON sorts keys at every depth and has no whitespace', () => {
        expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }], u: undefined })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
    });
});
