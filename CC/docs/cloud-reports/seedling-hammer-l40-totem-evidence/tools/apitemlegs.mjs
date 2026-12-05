import { readFileSync, writeFileSync } from 'node:fs';
const { atlasLevelSource } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/levelSource.js');
const src = atlasLevelSource();
const legs = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const out = []; const byKind = {};
for (const l of legs) {
    if (l.goal.kind !== 'location') continue;
    const m = /(\d+),(\d+)$/.exec(l.goal.name);
    let kind = 'flag/other';
    if (m) {
        const rec = src(l.goal.level);
        const e = (rec?.entities ?? []).find((x) => x.x === Number(m[1]) && x.y === Number(m[2]));
        kind = e ? e.type : 'none-at-xy';
    }
    byKind[kind] = (byKind[kind] ?? 0) + 1;
    if (kind === 'apitem') out.push({ id: l.id, key: l.key, level: l.goal.level, skip: l.skip ?? null });
}
console.log(JSON.stringify(byKind));
console.log('apitem legs', out.length, 'levels', [...new Set(out.map((o) => o.level))].length);
writeFileSync(process.argv[3], out.map((o) => JSON.stringify(o)).join('\n') + '\n');
