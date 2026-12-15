// Step 4: every captured solver request under frontend/modules/seedlingDemo/fixtures/ (.json, .json.gz, .jsonl,
// .jsonl.gz), found by shape (an object with `staging`, `perTick` and `solverGoal`), de-duplicated by its identity
// (staging, perTick, solverGoal, live digest, equips, persistence mode, capabilities). Writes one line per distinct
// request: {id, file, path, key, level, goal, budgetWork, records: where the room records ride}. usage (repo root): node enumerate.mjs > list.jsonl
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const root = process.cwd();
const dir = join(root, 'frontend/modules/seedlingDemo/fixtures');
const files = [];
(function walk(d) {
    for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(json|jsonl)(\.gz)?$/.test(n)) files.push(p);
    }
})(dir);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
const seen = new Map();
let parsed = 0, failed = 0;
function visit(o, file, path, ctxKey, parent = null) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x, i) => visit(x, file, `${path}[${i}]`, ctxKey, null)); return; }
    const key = typeof o.key === 'string' ? o.key : ctxKey;
    if (o.staging && Array.isArray(o.perTick) && o.solverGoal) {
        const id = sha(JSON.stringify([o.staging, o.perTick, o.solverGoal, o.live?.digest ?? null, o.equips ?? null,
            o.scratchPersistence ?? null, o.capabilities ?? null]));
        if (!seen.has(id)) {
            seen.set(id, { id, file: relative(root, file), path, key: key ?? null, name: o.name ?? null, level: o.staging?.boot?.level ?? null,
                goal: o.solverGoal?.kind ?? null, budgetWork: o.budgetWork ?? null, perTick: o.perTick.length,
                records: o.source?.records ? 'source' : parent?.records ? 'sibling' : null, copies: 1 });
        } else seen.get(id).copies += 1;
        return;
    }
    for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') visit(v, file, `${path}.${k}`, key, o);
}
for (const f of files) {
    let text;
    try { text = f.endsWith('.gz') ? gunzipSync(readFileSync(f)).toString() : readFileSync(f, 'utf8'); } catch { failed += 1; continue; }
    if (!/"solverGoal"/.test(text)) continue;
    const docs = /\.jsonl/.test(f) ? text.split('\n').filter(Boolean) : [text];
    docs.forEach((t, i) => { try { visit(JSON.parse(t), f, /\.jsonl/.test(f) ? `#${i}` : '$', null); parsed += 1; } catch { failed += 1; } });
}
for (const r of seen.values()) console.log(JSON.stringify(r));
console.error(`files ${files.length}, docs parsed ${parsed}, unreadable ${failed}, distinct requests ${seen.size}`);
