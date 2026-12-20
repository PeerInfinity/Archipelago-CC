// leveltime: certify each level alone with walkIns on and off; print ms. node leveltime.mjs <repo> <rules.json> [levels,...]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [repo, rulesFile, only] = process.argv.slice(2);
const { certifyPlaythroughMaze } = await import(pathToFileURL(`${repo}/frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js`).href);
const HELPERS = JSON.parse(readFileSync(`${repo}/frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json`, 'utf8'));
const ATLAS = JSON.parse(readFileSync(`${repo}/frontend/modules/flashPanel/atlases/seedling-playthrough.json`, 'utf8'));
const RULES = JSON.parse(readFileSync(rulesFile, 'utf8'));
const names = Object.keys(RULES.preset_sidecars['1']);
const levels = only ? only.split(',') : [...new Set(names.map((n) => n.split('__')[0]))];
const rows = [];
for (const level of levels) {
    const regions = names.filter((n) => n.split('__')[0] === level);
    const t = {};
    for (const walkIns of [false, true]) {
        const t0 = Date.now();
        const out = certifyPlaythroughMaze(RULES, HELPERS, { native: true, atlas: ATLAS, regions, walkIns });
        t[walkIns] = { ms: Date.now() - t0, lines: out.lines.length, p: out.problems.length };
    }
    rows.push([level, t.false.ms, t.true.ms, t.true.ms - t.false.ms, t.false.lines, t.true.lines]);
}
rows.sort((a, b) => b[3] - a[3]);
for (const r of rows.slice(0, 25)) console.log(r.join('\t'));
console.log('TOTAL', rows.reduce((n, r) => n + r[1], 0), rows.reduce((n, r) => n + r[2], 0));
