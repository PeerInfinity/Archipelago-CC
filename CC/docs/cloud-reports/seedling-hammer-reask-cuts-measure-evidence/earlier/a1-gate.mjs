// A1 — the gate. usage: TREE=<root> node a1-gate.mjs <case> <out.jsonl>
// Cases (each one process; one JSON line each):
//   rig-proof      R1's continuation through the SHIPPED totemRig and through lib.pageRig, re-ask ON: equal asks?
//   r1-cont        R1: the continuation 5 idle ticks after flag 7, re-ask ON
//   r2-cont        R2: R1's continuation with R2's three staging changes, 6 idle ticks, re-ask ON
//   r1-rearr       R1's recorded re-arrival (fixture staging), re-ask ON
//   r1-rearr-rule  the re-arrival staging derived from R1's continuation run (re-ask OFF) vs the fixture's
//   arrival-r1 / arrival-r2   the arrival ask at R1's / R2's staging, played to flag 7
//   v-clock / v-seed / v-pers   R1 at 6 idle ticks with ONE of R2's changes, re-ask ON (all five asks)
//   p45-5 / p45-6 / p90-5     R1 with seam.time + 45 (+90) at 5 / 6 idle ticks, re-ask ON (the hammer period)
//   p1-5 / p1-6               R1 with seam.time + 1 at 5 / 6 idle ticks (a non-period shift, control)
import * as L from './lib.mjs';

const [which, file] = process.argv.slice(2);
const C = L.ASKS.continuation;
const R1 = C.staging;
const R2 = { ...structuredClone(R1), seam: { ...R1.seam, time: 86460 }, rng: { ...R1.rng, seed: 1141797028 },
    persistence: R1.persistence.filter((c) => !(c.level === 39 && c.tag === 3)) };
const keys = C.perTick.slice(0, C.planTicks);
const cap = C.capabilities;
const at = (t) => ({ ...structuredClone(R1), seam: { ...R1.seam, time: t } });
const t0 = Date.now();
let row = { case: which };
const cont = (staging, idle) => L.withSwitches({ reask: true }, () => L.continuation(staging, keys, C.equips, idle, cap).stage);
try {
    switch (which) {
        case 'rig-proof': {
            const shipped = L.withSwitches({ reask: true }, () => {
                const answers = [];
                const rig = L.R.totemRig({ ask: C, levelSource: L.levelSource, answer: (request) => {
                    const a = L.R.budgetedAnswer(request, L.levelSource); answers.push([request.perTick.length, request.budgetWork, a.result.work,
                        a.result.ok ? a.result.plan.solution.length : null, a.result.ok ? a.result.plan.modelHits.hits : null]); return a; } });
                rig.settle();
                return { answers, planning: rig.solver.planning, row: rig.solver.stats.idleReasks?.[0] ?? null };
            });
            const mine = cont(R1, 5);
            row.totemRig = shipped;
            row.pageRig = mine;
            const m = mine.asks.map((a) => [a.offset, a.budget, a.work, a.ticks, a.hits]);
            const s = shipped.answers.map((a) => [a[0] - shipped.answers[0][0], a[1], a[2], a[3], a[4]]);
            row.equal = JSON.stringify(m) === JSON.stringify(s);
            break;
        }
        case 'r1-cont': row.stage = cont(R1, 5); break;
        case 'r2-cont': row.stage = cont(R2, 6); break;
        case 'v-clock': row.stage = cont({ ...structuredClone(R1), seam: { ...R1.seam, time: 86460 } }, 6); break;
        case 'v-seed': row.stage = cont({ ...structuredClone(R1), rng: { ...R1.rng, seed: 1141797028 } }, 6); break;
        case 'v-pers': row.stage = cont({ ...structuredClone(R1), persistence: R2.persistence }, 6); break;
        case 'p45-5': row.stage = cont(at(86420 + 45), 5); break;
        case 'p45-6': row.stage = cont(at(86420 + 45), 6); break;
        case 'p90-5': row.stage = cont(at(86420 + 90), 5); break;
        case 'p1-5': row.stage = cont(at(86420 + 1), 5); break;
        case 'p1-6': row.stage = cont(at(86420 + 1), 6); break;
        case 'r1-rearr': row.stage = L.withSwitches({ reask: true }, () => L.freshTotem(L.ASKS.reArrival.staging, cap).stage); break;
        case 'r1-rearr-rule': {
            const { stage, rig } = L.withSwitches({ reask: false }, () => L.continuation(R1, keys, C.equips, 5, cap));
            row.stage = stage;
            const derived = L.reArrivalStaging(R1, rig.run);
            const want = L.ASKS.reArrival.staging;
            row.derived = { time: derived.seam.time, seed: derived.rng.seed, persistenceTail: derived.persistence.slice(R1.persistence.length) };
            row.want = { time: want.seam.time, seed: want.rng.seed };
            row.equal = JSON.stringify(derived) === JSON.stringify(want);
            if (!row.equal) {
                const diff = Object.keys({ ...derived, ...want }).filter((k) => JSON.stringify(derived[k]) !== JSON.stringify(want[k]));
                row.diffKeys = diff;
            }
            row.roomTicks = rig.session.perTick.length;
            break;
        }
        case 'arrival-r1': case 'arrival-r2': {
            const st = which === 'arrival-r1' ? R1 : R2;
            const a = L.withSwitches({ reask: true }, () => L.arrival(st, cap));
            row.stage = a.stage; row.flagAt = a.flagAt; row.planTicks = a.planTicks;
            if (a.flagAt !== null) {
                const k = a.keys.map((s) => [...s].sort().join('+'));
                const w = keys.map((s) => [...s].sort().join('+'));
                row.keysEqualR1 = JSON.stringify(k) === JSON.stringify(w);
                row.equips = [...a.equips];
                row.equipsEqualR1 = JSON.stringify([...a.equips]) === JSON.stringify([...C.equips]);
            }
            break;
        }
        default: throw new Error(`unknown case ${which}`);
    }
} catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
row.ms = Date.now() - t0;
L.out(file, row);
console.log(JSON.stringify(row).slice(0, 400));
