// Step 1 digest proof: the probe's re-derived `live` equals each captured request's own (S1 37:8 at k=0; ask 50 = C5
// rebuilt as "cut back to flag 7, then 5 idle ticks"; ask 51 = B0). usage (repo root): node prove-live.mjs <inputs.json>
import { readFileSync } from 'node:fs';
import { s1Tape, l40Tape, withIdle } from './p2lib.mjs';
const d = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const s1 = s1Tape();
console.log('S1 37:8 k=0 re-derived == captured:', withIdle(s1, 0, true).live.digest === s1.live.digest);
const t50 = await l40Tape(process.argv[2], 50);
const c5 = withIdle(withIdle({ ...t50, perTick: t50.perTick.slice(0, t50.perTick.length - 5) }, 0, true), 5);
console.log('C5 rebuilt == ask 50 live.digest:', c5.live.digest === d.asks['50'].live.digest);
const t51 = await l40Tape(process.argv[2], 51);
console.log('B0 re-derived == ask 51 live.digest:', withIdle(t51, 0, true).live.digest === d.asks['51'].live.digest);
