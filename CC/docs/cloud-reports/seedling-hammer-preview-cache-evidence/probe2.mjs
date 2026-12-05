// measure: repeated deriveStrike walks across derivations, keyed on run.stateDigest()+cell+armed
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const ROOT = '/home/user/Archipelago-CC';
const { replayOnce } = await import(`${ROOT}/scripts/procgen/replay-seedling-solve-request.mjs`);
const SB = await import(`${ROOT}/frontend/modules/seedlingDemo/solverBot.js`);
const [f, id, i] = process.argv.slice(2);
const raw = f.endsWith('.gz') ? gunzipSync(readFileSync(f)).toString() : readFileSync(f, 'utf8');
const leg = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === Number(id));
const c = leg.requests.find((r) => r.i === Number(i));
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const seen = new Map(); const firstAt=new Map(); const runIds=new WeakMap(); let nr=0; const gaps=[]; const sameRun={same:0,diff:0}; const firstRun=new Map();
const C = { walks: 0, armed: 0, repeatKey: 0, repeatMismatch: 0, samples: 0, repeatSamples: 0, digestMs: 0, sameObjRepeat: 0 };
const lastRunKey = new WeakMap();
SB.STRIKE_WALK_TRACE.sink = ({ run, bodyId, cell, armed, out }) => {
  C.walks++; if (armed) C.armed++;
  const t = performance.now();
  const d = run.stateDigest();
  C.digestMs += performance.now() - t;
  const key = `${d}|${bodyId}|${cell.x},${cell.y}|${armed}`;
  const w = out.walk;
  const res = sha(JSON.stringify([w.truncated ?? null, w.samples.map((s) => [s.tick, s.x, s.y, s.held ? [...s.held] : null]), out.unsafe ? [out.unsafe.sm.tick] : null]));
  C.samples += w.samples.length;
  if(!runIds.has(run)) runIds.set(run, ++nr); if (seen.has(key)) { gaps.push(C.walks-firstAt.get(key)); if(firstRun.get(key)===runIds.get(run)) sameRun.same++; else sameRun.diff++; C.repeatKey++; C.repeatSamples += w.samples.length; if (seen.get(key) !== res) C.repeatMismatch++; }
  else { seen.set(key, res); firstAt.set(key, C.walks); firstRun.set(key, runIds.get(run)); }
};
const r = await replayOnce(c.request);
console.log(JSON.stringify({ answer: r.answer, work: r.work, ms: r.ms, trace: r.trace }), JSON.stringify({ ...C, distinct: seen.size }), JSON.stringify(SB.PREVIEW_METER_COUNTS));
gaps.sort((a,b)=>a-b); console.log('gaps min/med/max', gaps[0], gaps[gaps.length>>1], gaps[gaps.length-1], 'runs', nr, JSON.stringify(sameRun));
