// build a v8 tape from a fidelity fixture's tape + a solve's per-tick keys + the solve's equipsAt (solution index -> slot)
import { readFileSync, writeFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const [fxName, solvePath, out, name, slot0] = process.argv.slice(2);
const fx = JSON.parse(readFileSync(R + `fixtures/wandchaserhit-witness/${fxName}.json`, 'utf8'));
const solve = JSON.parse(readFileSync(solvePath, 'utf8'));
const keys = [[], ...solve.solution.map((s) => (s ? s.split('+') : []))];
const inputs = [];
const open = new Map();
for (let t = 0; t <= keys.length; t += 1) {
  const now = new Set(t < keys.length ? keys[t] : []);
  for (const [k, from] of [...open]) if (!now.has(k)) { inputs.push({ key: k, from, to: t }); open.delete(k); }
  for (const k of now) if (k && !open.has(k)) open.set(k, t);
}
inputs.sort((a, b) => a.from - b.from || (a.key < b.key ? -1 : 1));
const tape = { ...fx.tape, name, equips: [{ t: 0, slot: Number(slot0) }, ...solve.equipsAt.map(([i, slot]) => ({ t: i + 1, slot }))],
  tick_count: keys.length, inputs };
writeFileSync(out, JSON.stringify(tape, null, 1));
console.log(name, tape.tick_count, inputs.length, JSON.stringify(tape.equips));
