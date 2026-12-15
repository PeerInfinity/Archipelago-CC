// One scan cell (one process). usage, from the repo root:
//   node <dir>/cell.mjs <base> <k> <mode>[,<mode>...] [stride=1] [inputs.json]
// <base>  s1 (S1 37:8, L63) | l40b = ask 51 (the forced re-arrival, scan B: k idle ticks since the boot)
//         | l40c = ask 50 cut back to flag 7 (t1434; scan C: k idle ticks after the flag; ask 50 itself = C5)
//         (both need the decoded inputs path as the 5th arg)
// <k>     idle ticks appended to the request's perTick (the room ran k more no-input ticks before the ask)
// <mode>  page     PAGE (P1 as the env sets it) + the P2 arm inside each ask (stride)
//         pagep1   the same with HELD_RETRY_FULL_FIRST forced ON
//         big      ONE attempt at a budget no solve reaches (BIG) + the P2 arm ("uncapped")
//         full     the widest pass alone at BIG (what every P2 try asks; the stride table is built from these)
//         idle     standing still from k: the first idle tick with a hit / death / level change
// stride  an integer, or `p/<n>` = ceil(period / n)
import { PAGE_BUDGET, BIG, s1Tape, l40Tape, withIdle, pageAsk, solveOnce, summary, firstIdleStop, replayComposed, S } from './p2lib.mjs';

const [base, kArg, modes, strideArg = '1', inputs] = process.argv.slice(2);
const k = Number(kArg);
const stride = /^p\/\d+$/.test(strideArg) ? ((n) => (p) => Math.max(1, Math.ceil(p / n)))(Number(strideArg.slice(2))) : Number(strideArg);
let tape0;
if (base === 's1') tape0 = s1Tape();
else if (base === 'l40b') tape0 = await l40Tape(inputs, 51);
else if (base === 'l40c') {
    const t = await l40Tape(inputs, 50);
    tape0 = withIdle({ ...t, perTick: t.perTick.slice(0, t.perTick.length - 5) }, 0, true);
} else throw new Error(`unknown base ${base}`);
const tape = withIdle(tape0, k);
const p2 = { stride };
for (const mode of modes.split(',')) {
    const t0 = Date.now();
    const row = { base, k, mode, stride: strideArg, env: Object.fromEntries(Object.entries(process.env).filter(([n]) => n.startsWith('SEEDLING_'))) };
    try {
        if (mode === 'page' || mode === 'pagep1') {
            const { page, p2page } = pageAsk(tape, { p1: mode === 'pagep1' ? true : S.HELD_RETRY_FULL_FIRST.enabled, p2 });
            row.page = { ...summary(page.final), attempts: page.attempts };
            row.p2 = { ...summary(p2page.final), attempts: p2page.attempts };
            if (p2page.final.ok && p2page.final.plan.p2Wait) row.p2.replay = replayComposed(tape, p2page.final.plan);
        } else if (mode === 'big') {
            const one = solveOnce(tape, BIG, S.ANYTIME_PASSES, { p2 });
            row.uncapped = summary(one.base); // (rows written before this rename carry it as `base`, over the base name)
            row.p2 = { ...summary(one.out), row: one.p2 };
            if (one.out.ok && one.out.plan.p2Wait) row.p2.replay = replayComposed(tape, one.out.plan);
        } else if (mode === 'full') {
            row.full = summary(solveOnce(tape, BIG, [S.widestPass(S.ANYTIME_PASSES)]).base);
        } else if (mode === 'idle') {
            row.idleStop = firstIdleStop(tape, 200);
        } else throw new Error(`unknown mode ${mode}`);
    } catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
    row.ms = Date.now() - t0;
    console.log(JSON.stringify(row));
}
void PAGE_BUDGET;
