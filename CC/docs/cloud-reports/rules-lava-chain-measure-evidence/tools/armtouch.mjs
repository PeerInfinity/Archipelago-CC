#!/usr/bin/env node
// rules-lava-chain-measure: the brief's step-1 GAME check of the arm window. For each played run (wl.mjs <name>.game<N>.json)
// list the ticks at which the player's box (Player.as normalHitbox: [x-2,x+2) x [y-2,y+3)) TOUCHES an arm rect
// (lavaChain.js lavaChainRect + rectTouchesBox, inclusive) and the cycle phase of the update that tests it.
//   node armtouch.mjs <dir> [--boot-time=8607]
// Phase: the sample at status tick t is the position AFTER update t; LavaChain.update runs before the Player's (Game.as:2359 vs
// :2250), so the NEXT update (t+1) tests it, at Game.time = bootTime + t + 1 (bootTime = the staged boot's Game.time, read off
// the model: phases.mjs gameTimeAtBoot). LIVE = Game.time % 90 in [0,21] (armwindows.mjs). A hit line's first contact
// tick and phase are printed with it.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
const X = await import(new URL('./chainx.mjs', import.meta.url).pathname);
const { rectTouchesBox } = await import(new URL('../../../../../frontend/modules/seedlingDemo/lavaChain.js', import.meta.url).pathname);
const dir = process.argv[2];
const boot = Number(process.argv.find((a) => a.startsWith('--boot-time='))?.slice(12) ?? 8607);
const models = new Map();
for (const f of readdirSync(dir).filter((f) => /\.game\d+\.json(\.gz)?$/.test(f)).sort()) {
    const g = JSON.parse(f.endsWith('.gz') ? gunzipSync(readFileSync(join(dir, f))).toString() : readFileSync(join(dir, f), 'utf8'));
    const touches = [];
    for (const s of g.samples ?? []) {
        if (!models.has(s.level)) { try { models.set(s.level, X.levelModel(s.level)); } catch { models.set(s.level, null); } }
        const M = models.get(s.level); if (!M) continue;
        const box = { x: s.x - 2, y: s.y - 2, right: s.x + 2, bottom: s.y + 3 };
        for (const c of M.chains) if (rectTouchesBox(c.arm, box)) touches.push({ t: s.t, chain: c.id, phase: (boot + s.t + 1) % 90 });
    }
    const live = touches.filter((x) => x.phase <= 21);
    const phases = [...new Set(touches.map((x) => x.phase))].sort((a, b) => a - b);
    const fc = g.row.firstContact;
    console.log(`${f.padEnd(48)} ${g.row.verdict.padEnd(8)} hits ${g.row.maxHits} | box on an arm: ${touches.length} sample(s), phases ${phases.length ? `${phases[0]}..${phases.at(-1)}` : '-'}`
        + ` (${[...new Set(touches.map((x) => x.chain))].join(' ')}) | in the LIVE window: ${live.length}`
        + `${fc ? ` | first contact t${fc.t} at (${fc.x},${fc.y}), phase of update t: ${(boot + fc.t) % 90}` : ''}`);
}
