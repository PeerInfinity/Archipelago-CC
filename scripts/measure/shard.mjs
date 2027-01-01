// shard.mjs <k> <n>: replays this shard's (request, arm) pairs, 4 at a time; writes out/<arm>/<key>.{out,err,json}
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, openSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const [k, n] = process.argv.slice(2).map(Number);
const dir = new URL('.', import.meta.url).pathname;
const { sources, reqs } = JSON.parse(gunzipSync(readFileSync(`${dir}requests.json.gz`)));
const arms = JSON.parse(readFileSync(`${dir}arms.json`));
const jobs = [];
for (const [arm, { env, only }] of Object.entries(arms)) for (const key of Object.keys(reqs)) if (new RegExp(only).test(key)) jobs.push({ arm, key, env });
const mine = jobs.filter((_, i) => i % n === k);
mkdirSync('out/tmp', { recursive: true });
const run = (j) => new Promise((done) => {
    const q = reqs[j.key]; const name = j.key.replace('/', '_'); const o = `out/${j.arm}`; mkdirSync(o, { recursive: true });
    const f = `out/tmp/${j.arm}-${name}.jsonl`;
    writeFileSync(f, JSON.stringify({ id: q.id, request: { ...q.r, source: sources[q.s] ?? undefined } }));
    const env = { ...process.env, DUMP: `${o}/${name}` }; for (const s of j.env) env[`SEEDLING_${s}`] = '1';
    const c = spawn('timeout', ['900', 'node', `${dir}dump.mjs`, `--requests=${f}`, `--id=${q.id}`, ...(q.args ?? []), '--first-ask-only', '--dry'],
        { env, stdio: ['ignore', openSync(`${o}/${name}.out`, 'w'), openSync(`${o}/${name}.err`, 'w')] });
    c.on('close', (code) => { if (code) console.log(j.arm, name, 'exit', code); done(); });
});
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = mine.shift(); j; j = mine.shift()) await run(j); }));
