#!/usr/bin/env node
/**
 * rules-checker-leftovers: print one maze world (a compiled region's playable payload) as a character map, with its
 * obstacle library, entrance, exits, items and the game landings the certifier judges crossings on.
 * Run: node CC/docs/cloud-reports/rules-checker-leftovers-evidence/tools/mapprint.mjs --rules=<whole-game-rules.json> --region=level_63__r6c9 [--atlas=<atlas.json>]
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const T = (p) => resolve(REPO, p);
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const RULES = JSON.parse(readFileSync(arg('rules'), 'utf8'));
const ATLAS = JSON.parse(readFileSync(arg('atlas', T('frontend/modules/flashPanel/atlases/seedling-playthrough.json')), 'utf8'));
const { atlasLandings } = await import(pathToFileURL(T('frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js')).href);
const SC = RULES.preset_sidecars['1'];
const name = arg('region');
const own = SC[name];
const carrier = own.playable_payload ? own : Object.values(SC).find((s) => s.playable_payload && s.shared_world === own.shared_world);
const p = carrier.playable_payload;
const sw = p.shared_world;
console.log(`REGION ${name}  level ${p.level}  atlas ${p.atlas_region}  ${p.width}x${p.height}  origin ${JSON.stringify(p.origin)}`);
if (sw) console.log(`shared world ${sw.key}: members ${sw.regions.join(', ')}`);
const ent = sw?.entrances ?? null;
if (ent) console.log(`member entrances ${JSON.stringify(ent)}`);
console.log(`payload entrance ${JSON.stringify(p.entrance)}`);
const ob = new Map(p.obstacles.map((o) => [`${o.x},${o.y}`, o.id]));
const letters = new Map();
const ids = [...new Set(p.obstacles.map((o) => o.id))].filter((id) => !id.startsWith('atlas_gate'));
ids.forEach((id, i) => letters.set(id, String.fromCharCode(65 + (i % 26))));
const memberAt = new Map();
for (const [k, v] of Object.entries(sw?.cells ?? {})) memberAt.set(k, v);
const landings = atlasLandings(ATLAS, RULES);
const landHere = new Map();
for (const [from, r] of Object.entries(RULES.regions['1'])) {
    for (const e of r.exits) {
        const t = SC[e.connected_region];
        if (!t) continue;
        const tc = t.playable_payload ? t : Object.values(SC).find((s) => s.playable_payload && s.shared_world === t.shared_world);
        if (tc !== carrier) continue;
        const at = landings.get(e.name);
        if (at) landHere.set(`${at.x},${at.y}`, [...(landHere.get(`${at.x},${at.y}`) ?? []), `${from} → ${e.connected_region}`]);
    }
}
const exitAt = new Map(p.exits.map((e) => [`${e.x},${e.y}`, e]));
const itemAt = new Map((p.items ?? []).map((it) => [`${it.x},${it.y}`, it]));
const btnAt = new Map((p.buttons ?? []).map((b) => [`${b.x},${b.y}`, b]));
let hdr = '    ';
for (let x = 0; x < p.width; x++) hdr += x % 10;
console.log(hdr);
for (let y = 0; y < p.height; y++) {
    let row = `${String(y).padStart(3)} `;
    for (let x = 0; x < p.width; x++) {
        const k = `${x},${y}`;
        const t = p.tiles[y * p.width + x];
        let c = t === 0 ? '.' : '#'; // TILE_FLOOR = 0 (shared/procgen/mazeAlgorithms/gridTiles.js)
        if (ob.has(k)) c = ob.get(k).startsWith('atlas_gate') ? ob.get(k).slice(11) % 10 + '' : letters.get(ob.get(k));
        if (itemAt.has(k)) c = '$';
        if (btnAt.has(k)) c = 'o';
        if (exitAt.has(k)) c = 'X';
        if (landHere.has(k)) c = c === '.' ? 'L' : c.toLowerCase() === c ? c : c.toLowerCase();
        if (p.entrance.x === x && p.entrance.y === y) c = '@';
        row += c;
    }
    console.log(row);
}
console.log('legend: # wall, . floor, 0-9 atlas gate N (mod 10), A.. obstacle (lowercase = a landing on it), $ item cell, o button, X exit, L landing, @ payload entrance');
for (const id of ids) console.log(`  ${letters.get(id)} ${id}: ${JSON.stringify(p.obstacleLib[id])}`);
for (const g of [...new Set(p.obstacles.map((o) => o.id))].filter((id) => id.startsWith('atlas_gate'))) console.log(`  ${g.slice(11) % 10} ${g}: ${JSON.stringify(p.obstacleLib[g])}`);
for (const e of p.exits) console.log(`  X (${e.x},${e.y}) ${e.exitName ?? e.exit_id} → ${e.targetRegion}`);
for (const it of p.items ?? []) console.log(`  $ (${it.x},${it.y}) ${it.locationName}`);
for (const b of p.buttons ?? []) console.log(`  o (${b.x},${b.y}) ${JSON.stringify(b)} ${JSON.stringify(p.buttonLib?.[b.id])}`);
for (const [k, v] of landHere) console.log(`  landing (${k}) ← ${v.join(' | ')}`);
