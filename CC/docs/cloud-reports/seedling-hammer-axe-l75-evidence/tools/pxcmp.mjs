import { readFileSync } from 'node:fs';
import { load } from './walk.mjs';
const [name] = process.argv.slice(2);
const E = '/home/user/Archipelago-CC/CC/docs/cloud-reports/seedling-hammer-axe-l75-evidence/game/';
const g = JSON.parse(readFileSync(E + name + '.game1.json', 'utf8')).ticks;
const keys = JSON.parse(readFileSync('/tmp/claude-0/s/558417204513/scratchpad/game/' + name + '.keys.json', 'utf8'));
const { make } = load(); const run = make();
const m = [[run.level, run.state.x, run.state.y]];
for (const k of keys) { run.advance(new Set(k)); m.push([run.level, run.state.x, run.state.y]); }
let worst = 0, at = null, n = 0;
for (let i = 0; i < Math.min(g.length, m.length); i++) { if (g[i][0] !== m[i][0]) continue; n++; const d = Math.hypot(g[i][1] - m[i][1], g[i][2] - m[i][2]); if (d > worst) { worst = d; at = i; } }
console.log(name, 'game obs', g.length, 'model', m.length, 'compared', n, 'worst px', worst.toFixed(3), 'at', at, at !== null ? JSON.stringify([g[at], m[at]]) : '');
