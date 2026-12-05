// one replay of one captured request (no instrumentation): answer, work, trace, ms, heap high-water
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const { replayOnce } = await import('/home/user/Archipelago-CC/scripts/procgen/replay-seedling-solve-request.mjs');
const [f, id, i] = process.argv.slice(2);
const leg = gunzipSync(readFileSync(f)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === Number(id));
let peak = 0; const t = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 50); t.unref();
const r = await replayOnce(leg.requests.find((q) => q.i === Number(i)).request);
console.log(JSON.stringify({ answer: r.answer, work: r.work, trace: r.trace, ms: r.ms, rssMB: Math.round(Math.max(peak, process.memoryUsage().rss) / 1048576) }));
