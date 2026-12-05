// print a game page's per-tick samples: player, the watched chaser(s) (hits, hits_timer), shots
import { readFileSync } from 'node:fs';
const [file, from = 0, to = 1e9] = process.argv.slice(2);
const d = JSON.parse(readFileSync(file, 'utf8'));
for (const s of d.samples) {
  if (s.t < +from || s.t > +to) continue;
  const b = s.bodies.filter((b) => b.on_screen !== false || b.c !== 'LavaRunner').map((b) => b.c === 'LavaRunner' || b.c === 'Bulb'
    ? `${b.c[0]}(${b.x},${b.y} h${b.enemy?.hits} ht${b.enemy?.hits_timer}${b.destroy ? ' X' : ''} ${b.anim})`
    : `${b.c}(${b.x},${b.y})`).join(' ');
  console.log(`${s.t} L${s.level} P(${s.x},${s.y}) hits${s.hits} pht${s.ht} ${b}`);
}
