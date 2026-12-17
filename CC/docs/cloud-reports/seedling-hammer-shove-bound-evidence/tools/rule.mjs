// node rule.mjs <dir>... : over every traced preview, test candidate (a) rules. A rule "removes" a preview it would not
// run; it is SAFE only if it removes no kept program. Prints per rule: previews removed, kept removed, asks touched.
import fs from 'node:fs';
const KEY = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const dirOf = (p) => p.split('+').reduce((a, k) => [a[0] + KEY[k][0], a[1] + KEY[k][1]], [0, 0]);
const asks = [];
for (const d of process.argv.slice(2)) for (const f of fs.readdirSync(d).filter((f) => f.endsWith('.jsonl'))) {
    for (const l of fs.readFileSync(`${d}/${f}`, 'utf8').trim().split('\n').filter(Boolean)) {
        const r = JSON.parse(l);
        for (const t of r.tries) for (const a of t.trace ?? []) asks.push({ src: `${f}:${r.name}@${r.seam}:${t.B}`, ...a });
    }
}
const RULES = {
    // some killing tile's centre lies strictly ahead of the body along the push direction
    ahead: (a, p) => { const [dx, dy] = dirOf(p.program); return a.kill.some(([tx, ty]) => (tx * 16 + 8 - a.x) * dx + (ty * 16 + 8 - a.y) * dy > 0); },
    // ahead, with half a tile of slack (a tile the body overlaps counts)
    ahead8: (a, p) => { const [dx, dy] = dirOf(p.program); return a.kill.some(([tx, ty]) => (tx * 16 + 8 - a.x) * dx + (ty * 16 + 8 - a.y) * dy > -8); },
    // the stance (or the player) is behind the body: the push moves toward the body
    behind: (a, p) => { const [dx, dy] = dirOf(p.program); const sx = p.stance ? p.stance[0] : a.px; const sy = p.stance ? p.stance[1] : a.py; return (a.x - sx) * dx + (a.y - sy) * dy > 0; },
};
RULES.both = (a, p) => RULES.ahead(a, p) && RULES.behind(a, p);
let total = 0; let kept = 0;
for (const a of asks) for (const p of a.previews) { total += 1; if (p.kept) kept += 1; }
console.log(`asks ${asks.length}, previews ${total}, kept ${kept}, asks with a kept program ${asks.filter((a) => a.previews.some((p) => p.kept)).length}`);
for (const [name, ok] of Object.entries(RULES)) {
    let removed = 0; let keptRemoved = 0; const bad = [];
    for (const a of asks) for (const p of a.previews) {
        if (!a.kill) continue;
        if (!ok(a, p)) { removed += 1; if (p.kept) { keptRemoved += 1; if (bad.length < 5) bad.push(`${a.src} ${a.id} ${p.program} ${JSON.stringify(p.stance)}`); } }
    }
    console.log(name, 'removed', removed, 'of', total, `(${(100 * removed / total).toFixed(0)}%)`, 'KEPT REMOVED', keptRemoved, bad.join(' | '));
}
