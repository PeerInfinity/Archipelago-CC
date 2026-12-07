import { play } from './cross.mjs';
const route = JSON.parse(process.argv[2]);
for (let s = 0; s < 60; s++) { const r = await play(route.map((w) => (w.stall ? { ...w, stallN: s } : w)), null); process.stdout.write(`${s}:${r.ok ? 'OK' : (r.why ?? 'L' + r.level).replace(/ @.*/, '').replace('hit ', '')}@${r.t} `); }
console.log();
