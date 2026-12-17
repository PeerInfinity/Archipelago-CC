// node chain.mjs <tree> <arm off|on> <arr.jsonl> : for each L74 arrival row of meas.mjs (cut kind) whose page-order
// answer ends in L75, the tape (cut prefix + L74 plan) is replayed and the L75 leg toward teleporter (64,224) -> L71 is
// asked, 640 then a held 2560 retry. Hits on a fresh replay of the whole tape. One JSON row per arrival.
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ARM, IN] = process.argv;
const ASKS = '/tmp/l74/l72-l74-asks.jsonl.gz';
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const BS = await M('bulbShove.js'); const AX = await M('axeHubHug.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const GOAL = { kind: 'reach-exit', exit: { x: 64, y: 224 } };
for (const line of fs.readFileSync(IN, 'utf8').trim().split('\n').filter(Boolean)) {
    const s = JSON.parse(line);
    const [key, sh, spec] = s.name.split('-');
    const last = s.tries.at(-1);
    const out = { name: s.name, arm: ARM, l74: { ok: last.ok, B: last.B, ticks: last.ticks ?? null, hits: last.hits ?? null, start: last.start }, tries: [] };
    if (!last.ok || last.level !== 75 || (last.start && (last.start.level !== 74 || last.start.hits > 0))) { out.skip = 'no L74 plan into L75'; console.log(JSON.stringify(out)); continue; }
    const r = rows.find((x) => x.key.endsWith(key));
    const req = JSON.parse(JSON.stringify(r.request));
    const cut = +spec.slice(1);
    req.perTick = req.perTick.slice(0, cut);
    req.staging.seam.items.hasDarkShield = sh === 'ds';
    if (sh === 'nods' && req.staging.deliveries) req.staging.deliveries = req.staging.deliveries.filter((x) => !(x.change?.property === 'hasDarkShield'));
    let q = req; try { q = restoreRequest(q); } catch { /* restored */ }
    const { passes = J.ANYTIME_PASSES, ...t } = q;
    const pre = t.perTick.map((k) => new Set(k));
    const plan = last.keys.map((k) => new Set(k ? k.split('+') : []));
    const equips = new Map([...(t.equips ?? new Map())]);
    for (const [k, slot] of last.equips ?? []) equips.set(pre.length + k, slot);
    const perTick = [...pre, ...plan];
    const rt = (pt) => J.replayTape({ staging: t.staging, perTick: pt, levelSource, scratchPersistence: t.scratchPersistence === true, equips, capabilities: t.capabilities ?? null });
    const r0 = rt(perTick);
    out.arrival = { level: r0.level, x: +r0.state.x.toFixed(2), y: +r0.state.y.toFixed(2), clock: perTick.length, hits: r0.playerHits.length };
    if (r0.level !== 75) { out.skip = 'the L74 plan does not end in L75 on replay'; console.log(JSON.stringify(out)); continue; }
    const tape = { ...t, perTick, equips, live: J.liveOf(r0), solverGoal: GOAL, name: 'js-runtime-L75-exit', levelSource };
    for (const B of [640, 2560]) {
        AX.resetAxeHubHugCounts(); BS.resetBulbShoveCounts();
        const t0 = Date.now(); let x;
        try { x = BS.withBulbShove(ARM !== 'off', () => J.solveAnytime({ ...tape, budgetWork: B }, { passes })); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
        const row = { B, ok: !!x.ok, work: x.work, sec: (Date.now() - t0) / 1000, shove: { asked: BS.BULB_SHOVE_COUNTS.asked, driven: BS.BULB_SHOVE_COUNTS.driven }, hug: AX.AXE_HUB_HUG_COUNTS.crossed };
        if (x.ok) {
            const run = rt(perTick); const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
            for (const [k, held] of x.plan.solution.entries()) { const sl = x.plan.equipsAt?.get(k); if (sl !== undefined) run.equipNow(sl); run.advance(held); }
            let h = 2166136261; for (const k of x.plan.solution) for (const c of [...k].sort().join('+') + '|') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
            Object.assign(row, { ticks: x.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level, plan: h.toString(16) });
        } else row.msg = String(x.message).replace(/\s+/g, ' ').slice(0, 200);
        out.tries.push(row);
        if (x.ok) break;
    }
    console.log(JSON.stringify(out));
}
