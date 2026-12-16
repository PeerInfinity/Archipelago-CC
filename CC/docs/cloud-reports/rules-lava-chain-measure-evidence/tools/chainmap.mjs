#!/usr/bin/env node
// rules-lava-chain-measure: an annotated PNG of one level for the lava-chain measure (brief step 7), from chainx.mjs's model.
//   node chainmap.mjs <level> <out.png> [--suit] [--scale=3] [--line=<game1.json>[,<game1.json>…]] [--txt=<ascii out>]
// Each pixel = one player ORIGIN (x, y) on the lattice (`--step`, default 0.5 → drawn at 1 px):
//   dark grey   the box overlaps a Solid (tile, grid wall, or a LavaChain BASE, which is drawn black)
//   dark red    the state tile is not enterable for the holding (lava without the suit; a gate the holding fails)
//   magenta     legal, but the box TOUCHES an arm rect (hit on a live tick)
//   colours     the arm-free PIECES (connected components of legal, arm-free origins); a thin white grid marks cells,
//               a coloured letter-free tint per partition sub-region is drawn as the cell's border colour
//   cyan        the played line(s), from a wl.mjs game1.json's per-tick samples (x, y)
// The holding is every weapon (Sword, Ghost Spear, Shield x2, Wand) without the suit, or with it (`--suit`).
import { writeFileSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const lv = +process.argv[2]; const outFile = process.argv[3];
const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const X = await import(new URL('./chainx.mjs', import.meta.url).pathname);
const M = X.levelModel(lv);
const flags = { hasSword: true, hasSpear: true, hasDarkShield: true, hasShield: true, hasWand: true, ...(process.argv.includes('--suit') ? { hasDarkSuit: true } : {}) };
const arm = X.labels(M, flags, true);
const F = X.flood(M, flags, { arms: false, seeds: [] });
const S = Number(arg('scale', '3'));
const step = M.W / M.NX;
const Wp = Math.round(M.W * S), Hp = Math.round(M.H * S);
const img = Buffer.alloc(Wp * Hp * 3);
const put = (x, y, [r, g, b]) => { if (x < 0 || y < 0 || x >= Wp || y >= Hp) return; const i = (y * Wp + x) * 3; img[i] = r; img[i + 1] = g; img[i + 2] = b; };
const PAL = [[86, 180, 233], [230, 159, 0], [0, 158, 115], [240, 228, 66], [0, 114, 178], [213, 94, 0], [204, 121, 167], [120, 200, 120], [180, 160, 255], [255, 180, 120]];
// piece colours ordered by size so the big ones are stable
const order = arm.size.map((n, i) => [n, i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i);
const colOf = new Map(order.map((l, k) => [l, PAL[k % PAL.length]]));
for (let py = 0; py < Hp; py++) for (let px = 0; px < Wp; px++) {
    const ix = Math.min(M.NX - 1, Math.floor(px / S / step)), iy = Math.min(M.NY - 1, Math.floor(py / S / step));
    let c;
    if (M.isBlocked(ix, iy)) c = [60, 60, 60];
    else if (!F.legal(ix, iy)) c = [110, 20, 20];
    else if (M.armAt(ix, iy) >= 0) c = [255, 0, 255];
    else c = colOf.get(arm.lab[iy * M.NX + ix]) ?? [255, 255, 255];
    put(px, py, c);
}
// chain bases (black) and arm rects (outlined white)
for (const ch of M.chains) {
    for (let y = ch.base.y * S; y < (ch.base.y + 16) * S; y++) for (let x = ch.base.x * S; x < (ch.base.x + 16) * S; x++) put(x, y, [0, 0, 0]);
    const a = ch.arm;
    for (let x = a.x * S; x <= (a.x + a.w) * S; x++) { put(x, a.y * S, [255, 255, 255]); put(x, (a.y + a.h) * S, [255, 255, 255]); }
    for (let y = a.y * S; y <= (a.y + a.h) * S; y++) { put(a.x * S, y, [255, 255, 255]); put((a.x + a.w) * S, y, [255, 255, 255]); }
}
// cell grid + sub-region borders
for (let cy = 0; cy * 16 < M.H; cy++) for (let cx = 0; cx * 16 < M.W; cx++) {
    const sub = M.subOfCell(cx, cy);
    for (let k = 0; k < 16 * S; k++) {
        const g = [200, 200, 200];
        put(cx * 16 * S + k, cy * 16 * S, g); put(cx * 16 * S, cy * 16 * S + k, g);
    }
    if (sub && sub !== 'whole') {
        // a 2-px inner border in a colour hashed from the sub-region name
        let h = 0; for (const ch of sub) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        const col = [(h & 255) | 64, ((h >> 8) & 255) | 64, ((h >> 16) & 255) | 64];
        for (let k = 2; k < 16 * S - 2; k++) for (const d of [2, 3]) {
            put(cx * 16 * S + k, cy * 16 * S + d, col); put(cx * 16 * S + k, (cy + 1) * 16 * S - d, col);
            put(cx * 16 * S + d, cy * 16 * S + k, col); put((cx + 1) * 16 * S - d, cy * 16 * S + k, col);
        }
    }
}
for (const f of (arg('line') ?? '').split(',').filter(Boolean)) {
    const g = JSON.parse(readFileSync(f, 'utf8'));
    for (const s of g.samples ?? []) if (s.level === lv) for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) put(Math.round(s.x * S) + d, Math.round(s.y * S) + e, s.ht > 0 ? [255, 0, 0] : [0, 255, 255]);
}
// PNG encode (RGB, filter 0)
const raw = Buffer.alloc((Wp * 3 + 1) * Hp);
for (let y = 0; y < Hp; y++) { raw[y * (Wp * 3 + 1)] = 0; img.copy(raw, y * (Wp * 3 + 1) + 1, y * Wp * 3, (y + 1) * Wp * 3); }
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(Wp, 0); ihdr.writeUInt32BE(Hp, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
writeFileSync(outFile, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`wrote ${outFile} ${Wp}x${Hp}; pieces ${arm.size.length} (sizes in lattice origins: ${order.slice(0, 12).map((l) => arm.size[l]).join(', ')})`);
