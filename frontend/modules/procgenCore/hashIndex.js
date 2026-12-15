/**
 * procgenCore/hashIndex — **AN INDEX IN [0, n) FROM A STRING KEY**, with no rng draw (⛓ KPICK-1; lifted here from
 * `mazeRoom/mazeThings.js` by ⛓ TAPICK-1 so the maze and the text adventure share ONE formula).
 *
 * Every hash pick of a procgen room (the maze's things and tile kinds, the text adventure's place and things) keys a
 * string on what it is choosing and takes `hashIndex(key, n)`. ⛔ Not `hash32(key) % n`: FNV-1a's low bits follow its
 * last characters' low bits, so two keys that differ only in a constant tail agree `mod 2^k`, and keys that differ
 * in a trailing digit alternate (see `hashIndex`).
 *
 * ⛔ Node-importable, no imports beyond `contentIdentity.js` (no DOM, no engine).
 */

import { fnv1a32 } from './contentIdentity.js';

/** FNV-1a, 32-bit, as an unsigned integer (`contentIdentity.fnv1a32`'s hex). */
export const hash32 = (str) => parseInt(fnv1a32(str), 16);

/**
 * murmur3's 32-bit finaliser (`fmix32`): every input bit reaches every output bit. FNV-1a alone does not avalanche
 * its LAST character: a key's final char only enters the final multiply, so its low k bits follow the char's low k
 * bits (a fixed cycle as a trailing digit counts) and its high bits barely move (a digit step shifts h by ~Δ·2²⁴).
 */
export function fmix32(h) {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
}

/**
 * ⛓ KPICK-1 — **AN INDEX IN [0, n) FROM A KEY**: `floor(fmix32(hash32(key)) × n / 2³²)`, the high bits of the
 * finalised hash. ⚠ Not `hash32(key) % n` (keys that differ in a trailing counter, `…:kind:<i>`, cycle: measured
 * P(slot i+1 = slot i) 0.000 at n=2 and 4) nor the plain high bits (the same keys barely move them: 0.94/0.92/0.90 at
 * n=2/3/4). With the finaliser: 0.50/0.33/0.25.
 */
export function hashIndex(key, n) {
    return Math.floor((fmix32(hash32(key)) * n) / 2 ** 32);
}
