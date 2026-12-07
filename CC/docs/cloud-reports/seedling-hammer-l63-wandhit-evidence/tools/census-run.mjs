// Drive census-leg.mjs over the Wand legs for one ARM (env) and one selection: N parallel children, a hard cap each.
//   node census-run.mjs --arm=<name> --sel=wand|default --out=<jsonl> [--ids=a,b] [--jobs=3] [--timeout=150]
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const C = join(HERE, '..');
const arg = (n, f) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? f;
const ARMS = {
    base: { SEEDLING_SPEAR_PRESS_GATE_WAIT: '1', SEEDLING_WAND_SHOT_CHASER_HIT: '1', SEEDLING_WAND_CHASER_WINDOW: '1' },
};
ARMS.ss = { ...ARMS.base, SEEDLING_STRIKE_SLOT: '1' };
ARMS.pgf = { ...ARMS.base, SEEDLING_PRESS_GLIDE_FOLLOW: '1' };
ARMS.both = { ...ARMS.base, SEEDLING_STRIKE_SLOT: '1', SEEDLING_PRESS_GLIDE_FOLLOW: '1' };
ARMS.new = { ...ARMS.base, ...(process.env.NEW_ENV ? Object.fromEntries(process.env.NEW_ENV.split(';').map((kv) => kv.split('='))) : {}) };
ARMS.newboth = { ...ARMS.both, ...(process.env.NEW_ENV ? Object.fromEntries(process.env.NEW_ENV.split(';').map((kv) => kv.split('='))) : {}) };
ARMS.off = {};
const arm = arg('arm');
const env = ARMS[arm];
const sel = arg('sel', 'wand');
const out = arg('out');
const legs = readFileSync(join(C, 'legs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((l) => (l.sphere?.inventory ?? []).includes('Wand'));
const want = arg('ids', '') ? new Set(arg('ids').split(',').map(Number)) : null;
const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);
const pick = legs.filter((l) => (!want || want.has(l.id)) && !done.has(l.id));
const jobs = Number(arg('jobs', '3'));
const cap = Number(arg('timeout', '150'));
let next = 0;
const one = (leg) => new Promise((resolve) => {
    const p = spawn(process.execPath, [join(HERE, 'census-leg.mjs'), `--legs=${join(C, 'legs.jsonl')}`,
        `--spheres=${join(C, 'sphere-items.jsonl')}`, `--dump=${join(C, 'dump.json')}`, `--id=${leg.id}`, `--sel=${sel}`],
    { env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SEEDLING_'))), ...env, REPO: process.cwd() },
        stdio: ['ignore', 'pipe', 'pipe'] });
    let so = ''; let se = '';
    p.stdout.on('data', (d) => { so += d; });
    p.stderr.on('data', (d) => { se += d; });
    const t = setTimeout(() => p.kill('SIGKILL'), cap * 1000);
    p.on('close', (code, sig) => {
        clearTimeout(t);
        const line = so.split('\n').filter((l) => l.startsWith('{')).at(-1);
        resolve(line ? JSON.parse(line) : { id: leg.id, key: leg.key, sel, outcome: sig ? 'timeout' : 'crash', err: se.slice(-200) });
    });
});
async function worker() {
    while (next < pick.length) {
        const leg = pick[next++];
        const row = { ...(await one(leg)), arm };
        appendFileSync(out, `${JSON.stringify(row)}\n`);
    }
}
await Promise.all(Array.from({ length: jobs }, worker));
console.log('DONE', arm, sel, pick.length);
