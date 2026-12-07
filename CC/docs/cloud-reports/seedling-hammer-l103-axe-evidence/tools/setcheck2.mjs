// MEASURE-ONLY (l103): does the request's atlas record equal the delivered set's, ignoring the record's own `level` key?
import { load } from './lib.mjs';
const { l25Sets } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/fidelityL25ApItem.js');
const SETS = l25Sets('/home/user/Archipelago-CC/');
const { req } = load();
const d = SETS.delivered; const recs = req.source.records;
const get = (s, n) => (s instanceof Map ? s.get(n) : Array.isArray(s) ? (s.find?.((x) => x.level === n || x[0] === n)) : s[n]);
const strip = (o) => { if (!o) return o; const { level, ...r } = o; return JSON.stringify(r); };
for (const n of (process.env.LEVELS ?? '103,102').split(',').map(Number)) { const a = recs.get(n); const b0 = get(d, n); const b = Array.isArray(b0) ? b0[1] : b0; console.log(n, 'equal (ignoring level key)', strip(a) === strip(b), 'raw equal', JSON.stringify(a) === JSON.stringify(b)); }
