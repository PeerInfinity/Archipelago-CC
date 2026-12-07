// replay a written tape through the engine model (createRunForStaging) and print the model's own verdict for it,
// so every played tape carries a model-vs-game pair even when its authoring log was not kept.
//   node remodel.mjs <dir> <name,...|ALL>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const W = await import('./l40w.mjs');
const { createRunForStaging } = await M('tapeRunner.js');
const { parseTape, heldKeysAt } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const [dir, which] = process.argv.slice(2);
const names = which === 'ALL' ? readdirSync(dir).filter((f) => f.endsWith('.tape.json')).map((f) => f.slice(0, -10)) : which.split(',');
for (const n of names) {
    const raw = JSON.parse(readFileSync(join(dir, `${n}.tape.json`), 'utf8'));
    const meta = JSON.parse(readFileSync(join(dir, `${n}.meta.json`), 'utf8'));
    const hold = n.split('.').find((p) => p in W.HOLD);
    const tape = parseTape(raw);
    const run = createRunForStaging({ ...W.stagingFor(hold, raw.boot, raw.persistence ?? []), equips: raw.equips ?? [] }, SOURCE);
    const eq = new Map((raw.equips ?? []).map((e) => [e.t, e.slot]));
    let firstHit = null;
    for (let t = 0; t < tape.tick_count; t++) {
        if (eq.has(t)) run.equipNow(eq.get(t));
        run.advance(new Set(heldKeysAt(tape, t)));
        if (!firstHit && run.playerHits.length) firstHit = { t, src: `${run.playerHits[0].source}:${run.playerHits[0].id ?? ''}` };
    }
    const inDst = run.level === 40 && (meta.dst ?? []).some(([cx, cy]) => Math.abs(run.state.x - (cx * 16 + 8)) <= 12 && Math.abs(run.state.y - (cy * 16 + 8)) <= 12);
    const atGoal = (meta.exitTo != null ? run.level === meta.exitTo : (meta.exitOk && run.level !== 40)) || inDst;
    console.log('REMODEL', JSON.stringify({ line: n, hold, ticks: tape.tick_count, hits: run.playerHits.length, firstHit, atGoal, verdict: !run.playerHits.length && atGoal ? 'MODEL-CLEAN' : run.playerHits.length ? 'MODEL-NO (hit)' : 'MODEL-NO (not at goal)', end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) } }));
}
