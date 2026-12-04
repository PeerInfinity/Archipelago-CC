// node prof.mjs <dir|file> [topN]: self & inclusive ms per function (name file:line)
import { readFileSync, readdirSync, statSync } from 'node:fs';
let p = process.argv[2]; if (statSync(p).isDirectory()) p = p + '/' + readdirSync(p).find((f) => f.endsWith('.cpuprofile'));
const N = Number(process.argv[3] ?? 40);
const prof = JSON.parse(readFileSync(p, 'utf8'));
const byId = new Map(prof.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const dt = new Map(); const { samples, timeDeltas } = prof;
for (let i = 0; i < samples.length; i++) dt.set(samples[i], (dt.get(samples[i]) ?? 0) + (timeDeltas[i] ?? 0) / 1000);
const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
const self = new Map(), incl = new Map();
let total = 0;
for (const [id, ms] of dt) { total += ms; const n = byId.get(id); self.set(key(n), (self.get(key(n)) ?? 0) + ms);
  const seen = new Set(); let c = id; while (c !== undefined) { const k = key(byId.get(c)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + ms); } c = parent.get(c); } }
console.log('total ms', total.toFixed(0));
console.log('--- SELF'); for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, N)) console.log(v.toFixed(0).padStart(8), (100 * v / total).toFixed(1).padStart(5) + '%', k);
console.log('--- INCLUSIVE'); for (const [k, v] of [...incl].sort((a, b) => b[1] - a[1]).slice(0, N)) console.log(v.toFixed(0).padStart(8), (100 * v / total).toFixed(1).padStart(5) + '%', k);
// children inclusive of a named function (arg 4)
const target = process.argv[4];
if (target) {
  const ch = new Map();
  for (const [id, ms] of dt) { const path = []; let c = id; while (c !== undefined) { path.push(byId.get(c)); c = parent.get(c); }
    const idx = path.findIndex((n) => key(n).startsWith(target + ' ')); if (idx < 0) continue;
    const childK = idx === 0 ? '(self)' : key(path[idx - 1]) + (idx >= 2 ? ' > ' + key(path[idx - 2]) : '');
    ch.set(childK, (ch.get(childK) ?? 0) + ms); }
  console.log('--- CHILDREN of', target); for (const [k, v] of [...ch].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(v.toFixed(0).padStart(8), k);
}
