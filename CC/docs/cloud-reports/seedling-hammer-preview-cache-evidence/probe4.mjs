// measure: deriveStrike walk repeats, keyed strictly (allowDash included) and loosely (without)
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const ROOT = '/home/user/Archipelago-CC';
const { replayOnce } = await import(`${ROOT}/scripts/procgen/replay-seedling-solve-request.mjs`);
const SB = await import(`${ROOT}/frontend/modules/seedlingDemo/solverBot.js`);
const [f, id, i] = process.argv.slice(2);
const raw = gunzipSync(readFileSync(f)).toString();
const leg = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === Number(id));
const c = leg.requests.find((r) => r.i === Number(i));
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const strict = new Map(); const loose = new Map();
const W = { dashless: 0, touched: 0, diff: 0, touchedSamples: 0, cleanSamples: 0 };
const C = { walks: 0, armed: 0, samples: 0, strictHit: 0, strictSamples: 0, strictMismatch: 0, looseHit: 0, looseSamples: 0, looseMismatch: 0, dashTrue: 0, dashFalse: 0 };
SB.STRIKE_WALK_TRACE.sink = ({ run, bodyId, cell, armed, out }) => {
  C.walks++; if (armed) C.armed++;
  const ad = globalThis.__PW_ARMED?.strike?.allowDash;
  if (ad === false) { const cf = globalThis.__PW_CF; W.dashless++; if (cf.touched) W.touched++; if (cf.diff) W.diff++; if (cf.diff) W.touchedSamples += out.walk.samples.length; else W.cleanSamples += out.walk.samples.length; }
  if (ad === true) C.dashTrue++; else if (ad === false) C.dashFalse++;
  const base = `${run.stateDigest()}|${bodyId}|${cell.x},${cell.y}|${armed}`;
  const w = out.walk;
  const res = sha(JSON.stringify([w.truncated ?? null, w.samples.map((s) => [s.tick, s.x, s.y, s.held ? [...s.held] : null]), out.unsafe ? [out.unsafe.sm.tick] : null, w.previewStrikes ?? null]));
  const n = w.samples.length; C.samples += n;
  for (const [m, k, tag] of [[strict, `${base}|${ad}`, 'strict'], [loose, base, 'loose']]) {
    if (m.has(k)) { C[tag + 'Hit']++; C[tag + 'Samples'] += n; if (m.get(k) !== res) C[tag + 'Mismatch']++; } else m.set(k, res);
  }
};
const r = await replayOnce(c.request);
console.log(`${f.split('/').pop()} ${id}:${i}`, JSON.stringify({ answer: r.answer, work: r.work, ms: r.ms, trace: r.trace }), JSON.stringify(C), JSON.stringify(SB.PREVIEW_METER_COUNTS), JSON.stringify(W));
