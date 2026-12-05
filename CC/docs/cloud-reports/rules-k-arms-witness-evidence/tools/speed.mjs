// rules-k-arms-witness: the player's steady walk speed (px/tick) on the model, floor and (Dark Suit) lava: boot on a
// tile, hold one direction for N ticks, report the mean speed over the last half (the production model, no level literal
// beyond the boot cell given on the command line).  node tools/speed.mjs <level> <x,y cell> <dir> [suit]
import { readFileSync } from 'node:fs'; import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname; const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js'); const { parseTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const [lv, cell, dir, suit] = process.argv.slice(2); const [cx, cy] = cell.split(',').map(Number);
const items = { ...BASE.seam.items, hasDarkSuit: !!suit };
const run = createRunForStaging({ ...BASE, boot: { level: +lv, x: cx * 16, y: cy * 16 }, seam: { ...BASE.seam, items } }, l25Sets(R).deliveredSource);
const xs = []; for (let t = 0; t < 40; t++) { run.advance(new Set([dir])); xs.push([run.state.x, run.state.y]); }
const v = xs.slice(1).map((p, i) => Math.hypot(p[0] - xs[i][0], p[1] - xs[i][1]));
console.log(JSON.stringify({ lv, cell, dir, suit: !!suit, v: v.map((x) => +x.toFixed(2)).join(' ') }));
