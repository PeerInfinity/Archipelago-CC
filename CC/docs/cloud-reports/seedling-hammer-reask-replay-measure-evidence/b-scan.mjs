// (b) the set: every distinct request in fixtures/**.json(.gz). usage: TREE=<root> node b-scan.mjs <out.json>
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { enumerate } from './enumerate.mjs';
const T = process.env.TREE ?? process.cwd();
const root = `${T}/frontend/modules/seedlingDemo/fixtures`;
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (statSync(p).isDirectory()) walk(p); else if (/\.jsonl?(\.gz)?$/.test(n)) files.push(p); } };
walk(root);
const seen = new Map();
let total = 0;
for (const f of files.sort()) {
  const b = readFileSync(f); const t = (f.endsWith('.gz') ? gunzipSync(b) : b).toString();
  for (const e of enumerate(t)) { total += 1; const rel = f.slice(T.length + 1);
    if (!seen.has(e.fp)) seen.set(e.fp, { fp: e.fp, file: rel, sel: e.sel, also: [] }); else seen.get(e.fp).also.push(`${rel}${e.sel}`); }
}
const list = [...seen.values()];
writeFileSync(process.argv[2], JSON.stringify({ files: files.length, total, distinct: list.length, list }, null, 1));
console.log(`files ${files.length}, requests ${total}, distinct ${list.length}`);
