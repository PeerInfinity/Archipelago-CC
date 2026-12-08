// MEASURE-ONLY: prefix (axe partial) + leg0 (stall 0) + leg1 with stall S: print per-tick (x,y) of leg1 in the row and hits.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs'); const SB = await import(R + 'solverBot.js');
const D = Number(process.env.D ?? 0); const S = Number(process.env.S ?? 0);
const { req, make } = load(); const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const { solveAnytime, ANYTIME_PASSES } = await import(R + 'jsRuntimeSolver.js'); const PS = await import(R + 'axePartialStall.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js'); const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[1].request; raw.staging.seam.time += D; raw.budgetWork = 2560;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw); PS.resetAxePartialStallCounts();
PS.withAxePartialStall(true, () => solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes }));
const kept = PS.AXE_PARTIAL_STALL_COUNTS.rows[0]; const wps = JSON.parse(process.env.PLANNER).map(([x, y]) => ({ x, y }));
const first = SB.previewWalk(make(st), wps, 1, { stall: { at: kept.at, ticks: kept.ticks } });
let keys = first.samples.slice(0, kept.at + kept.ticks).map((s) => s.held);
const drive = (k) => { const r = make(st); for (const x of k) r.advance(new Set(x)); return r; };
const leg0 = SB.previewWalk(drive(keys), [[136,136],[104,136],[104,232]].map(([x, y]) => ({ x, y })), 1, {}); keys = [...keys, ...leg0.samples.map((s) => s.held)];
const LY = Number(process.env.LY ?? 248);
const leg1 = SB.previewWalk(drive(keys), [[104,LY],[200,LY],[200,232]].map(([x, y]) => ({ x, y })), 1, S ? { stall: { at: 0, ticks: S } } : {});
const r = drive(keys); const out = []; const t0 = r.ticksCompleted;
for (const sm of leg1.samples) { const h0 = r.playerHits.length; r.advance(new Set(sm.held)); const hit = r.playerHits.length > h0 ? ' HIT ' + r.playerHits.at(-1).id : ''; if (r.state.y > 238 || hit) out.push(`${r.ticksCompleted}:(${r.state.x.toFixed(1)},${r.state.y.toFixed(1)})${hit}`); }
console.log(`D=${D} S=${S} leg0 ends t${t0} at (${leg0.samples.at(-1).x.toFixed(1)},${leg0.samples.at(-1).y.toFixed(1)})`); console.log(out.filter((_, i) => i % 6 === 0 || out[i].includes('HIT')).join(' '));
