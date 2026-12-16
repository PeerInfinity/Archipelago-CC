// node rig.mjs <tree> <asks.jsonl.gz> <budget> <name regexp> [list] : replays recorded page requests, one JSON row each.
// Switches come from the environment (SEEDLING_*=0|1). `page` is what the browser page answered at the time.
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ASKS, B, PICK, mode = 'run'] = process.argv;
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const pick = rows.filter((r) => new RegExp(PICK).test(r.request.name ?? JSON.stringify(r.request).match(/js-runtime-L\d+-\w+/)?.[0] ?? ''));
const inv = (r) => JSON.stringify(r.request.staging);
if (mode === 'list') { for (const r of pick) console.log(r.key.slice(-4), 'L' + r.request.staging.boot.level, 'clock', r.request.staging.seam?.time, 'pre', r.request.perTick.length, 'darkShield', /"hasDarkShield":true/.test(inv(r)), 'page', r.answer.ok, r.answer.kind ?? '', String(r.answer.message ?? '').replace(/\s+/g, ' ').slice(0, 90)); process.exit(); }
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
for (const r of pick) {
    let q = r.request; try { q = restoreRequest(q); } catch { /* already restored */ }
    const { passes = J.ANYTIME_PASSES, ...t } = q; t.perTick = t.perTick.map((k) => new Set(k)); const t0 = Date.now(); let x;
    try { x = J.solveAnytime({ ...t, budgetWork: +B, levelSource }, { passes }); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
    console.log(JSON.stringify({ key: r.key.slice(-4), budget: +B, page: r.answer.ok, ok: !!x.ok, ticks: x.plan?.solution?.length ?? null, hits: x.plan?.modelHits ?? null, work: x.work, sec: (Date.now() - t0) / 1000, msg: x.ok ? undefined : String(x.message).replace(/\s+/g, ' ').slice(0, 300) }));
}
