// The queue: every (case, arm) of one step, one `case.mjs` process each, up to JOBS at once; a case already in <out> is
// skipped, so a stopped run resumes. usage: MAIN=<tree> CUTS=<untracked tree> JOBS=4 node drive.mjs <l75|asks|fix> <out.jsonl>
// Arms: off and on run on MAIN, cuts on CUTS (case.mjs refuses a mismatch). Every arm runs on every case (no skip rule).
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';

const [step, out] = process.argv.slice(2);
const JOBS = Number(process.env.JOBS ?? 4);
const here = (p) => new URL(p, import.meta.url);
const asks = gunzipSync(readFileSync(here('../inputs/game-asks.jsonl.gz'))).toString().trim().split('\n').map((l) => JSON.parse(l));
const ARMS = ['off', 'on', 'cuts'];
const cases = [];
if (step === 'l75') {
    const id = asks.find((e) => e.request.staging.boot.level === 75).id;
    for (let k = 0; k < 60; k += 1) for (const arm of ARMS) cases.push(['game', id, arm, k]);
} else if (step === 'asks') {
    for (const e of asks) for (const arm of ARMS) cases.push(['game', e.id, arm, 0]);
} else if (step === 'fix') {
    const set = JSON.parse(readFileSync(here('../earlier/b-set.json'), 'utf8'));
    for (const fp of [...set.list.map((x) => x.fp), 'totem-cont', 'totem-rearr']) for (const arm of ARMS) cases.push(['fix', fp, arm, 0]);
} else throw new Error(`step ${step}?`);
const have = new Set((existsSync(out) ? readFileSync(out, 'utf8').trim().split('\n').filter(Boolean) : [])
    .map((l) => JSON.parse(l)).map((r) => `${r.src}:${r.id}:${r.arm}:${r.k}`));
const todo = cases.filter(([s, i, a, k]) => !have.has(`${s}:${i}:${a}:${k}`));
console.log(`${step}: ${cases.length} cases, ${todo.length} to run, ${JOBS} at once`);
let next = 0; let running = 0; let doneN = 0;
await new Promise((resolve) => {
    const launch = () => {
        while (running < JOBS && next < todo.length) {
            const [s, i, a, k] = todo[next++];
            running += 1;
            const p = spawn(process.execPath, [new URL('./case.mjs', import.meta.url).pathname, s, i, a, String(k), out],
                { env: { ...process.env, TREE: a === 'cuts' ? process.env.CUTS : process.env.MAIN }, stdio: ['ignore', 'pipe', 'pipe'] });
            let err = '';
            p.stderr.on('data', (d) => { err += d; });
            p.on('close', (code) => {
                running -= 1; doneN += 1;
                if (code !== 0) console.log(`EXIT ${code} ${s} ${i} ${a} ${k}: ${err.slice(-300)}`);
                if (doneN % 20 === 0 || doneN === todo.length) console.log(`${new Date().toISOString()} ${doneN}/${todo.length}`);
                if (doneN === todo.length) resolve(); else launch();
            });
        }
        if (todo.length === 0) resolve();
    };
    launch();
});
console.log('DRIVE DONE');
