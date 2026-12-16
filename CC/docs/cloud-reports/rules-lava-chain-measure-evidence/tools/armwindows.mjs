#!/usr/bin/env node
// rules-l72-chain-witness: per-tick arm state of a LavaChain over its cycle, from the repo's verbatim transcription
// (frontend/modules/seedlingDemo/lavaChain.js: worldFrame, the Spritemap step, LavaChain.update/reach/getRect).
//   node armwindows.mjs <oel> [cycles=3]   -> for each chain: reach rect, and the Game.time%90 ticks its rect is LIVE.
import { readFileSync } from 'node:fs';
const L = await import(new URL('../../../../../frontend/modules/seedlingDemo/lavaChain.js', import.meta.url).pathname);
const oel = readFileSync(process.argv[2], 'utf8');
const cycles = +(process.argv[3] ?? 3);
const period = L.TIME_PER_FRAME * L.LAVA_CHAIN.loops;
const st = L.createLavaChainState(); const live = [];
for (let t = 0; t < period * cycles; t++) live.push(L.stepLavaChain(st, t)); // every chain shares Game.time, so one clock serves all
const last = live.slice(period * (cycles - 1));
const runs = []; let a = null;
last.forEach((v, i) => { if (v && a === null) a = i; if (!v && a !== null) { runs.push([a, i - 1]); a = null; } }); if (a !== null) runs.push([a, period - 1]);
console.log(`period ${period} ticks; arm LIVE (reach() runs) at Game.time%${period} in ${JSON.stringify(runs)} = ${last.filter(Boolean).length} ticks; CLEAR the other ${period - last.filter(Boolean).length}`);
console.log('(reach() runs inside LavaChain.update BEFORE the player moves this tick: a player box touching the rect, edges INCLUSIVE, on a LIVE tick is hit.)');
for (const m of oel.matchAll(/<lavachain x="(\d+)" y="(\d+)" dir="(\d+)"\/>/g)) {
  const r = L.lavaChainRect(+m[1] + 8, +m[2] + 8, +m[3]);
  const cells = new Set(); for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) cells.add(`${Math.floor(x / 16)},${Math.floor(y / 16)}`);
  console.log(`lavachain@${m[1]},${m[2]} dir${m[3]}: base [${m[1]},${+m[1] + 16})x[${m[2]},${+m[2] + 16}) Solid always; arm rect [${r.x},${r.x + r.w}]x[${r.y},${r.y + r.h}] (inclusive) over cells ${[...cells].join(' ')}`);
}
