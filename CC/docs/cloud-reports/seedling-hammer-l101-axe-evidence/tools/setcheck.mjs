import { load } from './lib.mjs';
const { l25Sets } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/fidelityL25ApItem.js');
const SETS = l25Sets('/home/user/Archipelago-CC/');
const { req } = load();
const d = SETS.delivered; const recs = req.source.records;
const get = (s, n) => (s instanceof Map ? s.get(n) : Array.isArray(s) ? (s.find?.((x) => x.level === n || x[0] === n)) : s[n]);
for (const n of [101, 102]) { const a = JSON.stringify(recs.get(n)); const b = get(d, n); console.log(n, 'req', a?.length, 'delivered', JSON.stringify(b)?.length, 'equal', a === JSON.stringify(b?.[1] ?? b)); }
console.log(typeof d, d?.constructor?.name, Array.isArray(d) ? JSON.stringify(d[0]).slice(0, 200) : Object.keys(d).slice(0, 5));
