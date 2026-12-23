/** @own-argv  node l0-landings.mjs: every door that lands in L0 (raw map), its landing tile and its distance to the rock's new tile. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (p) => import(pathToFileURL(path.resolve(p)).href);
const { patchedMapDocument, SEEDLING_SET_PATCHES, PATCH_L0_ROCK_WEST } = await at('frontend/modules/seedlingDemo/seedlingSetPatches.js');
const doc = patchedMapDocument(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), SEEDLING_SET_PATCHES);
const rock = PATCH_L0_ROCK_WEST.to;
const rows = [];
for (const lv of doc.levels) for (const e of lv.entities ?? lv.objects ?? []) {
    const a = e.attrs ?? {};
    if (a.to === undefined || Number(a.to) !== 0 || a.playerx === undefined) continue;
    const [x, y] = [Number(a.playerx), Number(a.playery)];
    rows.push({ level: lv.level ?? lv.id, door: `${e.type}@${e.x},${e.y}`, x, y, inside: Math.abs(x - rock.x) < 16 && Math.abs(y - rock.y) < 16 });
}
for (const r of rows) console.log(`L${r.level} ${r.door} -> (${r.x},${r.y})${r.inside ? '  OVERLAPS the rock' : ''}`);
console.log(`${rows.length} landings, ${rows.filter((r) => r.inside).length} on the rock's new tile`);
const l0 = doc.levels.find((l) => (l.level ?? l.id) === 0);
console.log('L0 entities by type:', JSON.stringify((l0.entities ?? l0.objects).reduce((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {})));
